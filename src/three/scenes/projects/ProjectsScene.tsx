"use client";

import { useEffect, useMemo, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PROJECTS_SCENE } from "@/config/projects";
import { SKILLS_TO_PROJECTS } from "@/config/skillsToProjects";
import { pointer, transition, useExperience } from "@/state/experience";
import { stageFor } from "@/config/projectStages";
import { projectsDom, resetVisit, stepVisit, useProjects, visitClock, watchContact, worldOf } from "@/state/projects";
import { chapterGroups, holdChapter, releaseChapter } from "@/three/chapterGroups";
import { reviewParams } from "@/three/scenes/arrival/review";
import { arrivalAt } from "./arrival";
import { projectsLayout, type ProjectsLayout } from "./layout";
import { projectsPrepareReport, takeProjectsRig } from "./prepare";
import { RESTING, type FrameState, type ProjectsRig } from "./rig";
import { makeVisit, visitAt, type VisitFrame } from "./visit";

/** The chapter's clock: `t` runs with the frames (each step capped, so a hidden tab pauses it), `entrance` from the first ready frame. */
export const projectsMotion = { t: 0, entrance: -1, frozen: false };

/** The pointer's local touch (rig.ts): Contact, which shows the same picture, goes on with it. */
const touch = { x: 0, y: 0, k: 0 };

/** It rises and dies away softly, and its place trails the pointer a little. */
export function stepTouch(layout: ProjectsLayout, width: number, height: number, dt: number, live: boolean) {
    const P = PROJECTS_SCENE.pointer;
    const over = pointer.active && live;
    const px = layout.cx + (pointer.rawX * width) / 2 / layout.s;
    const py = layout.cy - (pointer.rawY * height) / 2 / layout.s;
    if (touch.k < 0.02) {
        touch.x = px;
        touch.y = py;
    }
    const follow = 1 - Math.exp(-dt * P.follow);
    if (over) {
        touch.x += (px - touch.x) * follow;
        touch.y += (py - touch.y) * follow;
    }
    touch.k += ((over ? 1 : 0) - touch.k) * (1 - Math.exp(-dt * (over ? P.rise : P.settle)));
    return touch;
}

/** With reduced motion: seconds to darken, and again to lighten. */
const CUT = 0.35;

const smooth = (x: number) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

/**
 * The Projects chapter's world, "The Planetary Archive": the neutron star, its nebula, the worlds and the belt, as one picture (rig.ts)
 * shown by a single mesh. Out of Skills it is entered through the black hole (arrival.ts, config/skillsToProjects.ts): the same place, seen
 * from the far end of a passage, then from nearer and nearer, until every value is the page's own. When a world is chosen the eye travels
 * to it and back (visit.ts, config/projectStages.ts). Otherwise it never moves on its own and never follows the pointer; only gas and dust
 * near the pointer give way.
 */
export default function ProjectsScene() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const quality = useExperience((s) => s.quality);
    const [rig, setRig] = useState<ProjectsRig | null>(null);
    const run = useMemo(() => ({ key: "", direct: false, primed: false, visit: null as VisitFrame | null, way: 0, calm: 1, lift: 0 }), []);

    useEffect(() => {
        const { from, to } = useExperience.getState();
        run.direct = from === to;
        projectsMotion.t = 0;
        projectsMotion.entrance = -1;
        projectsMotion.frozen = false;
        useProjects.setState({ entered: false });
        resetVisit();
        const query = reviewParams();
        const at = Number(query?.get("projectsTime") ?? NaN);
        if (Number.isFinite(at)) {
            projectsMotion.frozen = true;
            projectsMotion.t = at;
        }
        if (query) window.__projects = { motion: projectsMotion, prepare: projectsPrepareReport, visit: visitClock, state: useProjects };
        return () => {
            delete window.__projects;
        };
    }, [run]);

    useEffect(watchContact, []);

    // The picture's rig: the session's own, or built now.
    useEffect(() => {
        let alive = true;
        const taken = takeProjectsRig(gl, quality, scene, camera);
        holdChapter("projects", "picture");
        let mine: ProjectsRig | null = null;
        const wait = setTimeout(() => releaseChapter("projects", "picture"), PROJECTS_SCENE.warmWait * 1000);
        taken.ready
            .then((r) => {
                if (!alive) return;
                mine = r;
                r.use("projects");
                if (process.env.NODE_ENV !== "production" && window.__projects) window.__projects.rig = r;
                setRig(r);
                releaseChapter("projects", "picture");
            })
            .catch((error) => {
                if (!alive) return;
                console.warn("[projects] the world could not be built", error);
                releaseChapter("projects", "picture");
                // The words stand without it.
                useProjects.setState({ entered: true });
            });
        const canvas = gl.domElement;
        const restored = () => mine?.contextRestored(gl);
        canvas.addEventListener("webglcontextrestored", restored);
        return () => {
            alive = false;
            clearTimeout(wait);
            canvas.removeEventListener("webglcontextrestored", restored);
            releaseChapter("projects", "picture");
            setRig(null);
            mine?.leave("projects");
            taken.done();
        };
    }, [gl, scene, camera, quality]);

    useFrame((state, delta) => {
        if (!rig) return;
        const { reducedMotion, from, to } = useExperience.getState();
        const { width, height } = state.size;
        const layout = projectsLayout(width, height);
        const M = projectsMotion;
        const dt = Math.min(delta, PROJECTS_SCENE.maxStep);
        const changing = from !== to;
        // On the way to Contact that chapter draws this picture on, from the very next frame (three/scenes/contact).
        if (changing && to === "contact") return;
        if (!changing) {
            // The change is over, but React takes the leaving chapter out only after this frame: it is not drawn again, on either side.
            if (to !== "projects") {
                rig.screen.visible = false;
                return;
            }
            for (const [id, group] of Object.entries(chapterGroups)) if (id !== "projects" && group) group.visible = false;
        }
        M.entrance = M.entrance < 0 ? 0 : M.entrance + dt;
        if (!M.frozen && !reducedMotion) M.t += dt;
        // Out of the hole: the journey's clock; it has run out by the time the change is over.
        const journey = from === "skills" && to === "projects" && !reducedMotion ? transition.elapsed : null;
        if (!useProjects.getState().entered && (journey !== null ? journey >= SKILLS_TO_PROJECTS.interface : M.entrance >= PROJECTS_SCENE.entrance.interface)) useProjects.setState({ entered: true });

        const T = stepTouch(layout, width, height, dt, !reducedMotion && !M.frozen);

        // A plain cross-fade with the other chapter. Skills keeps the fade on its own side (its picture lies over this one).
        const other = from === "projects" ? to : from;
        const way = changing ? smooth(transition.elapsed / Math.max(1e-3, transition.duration)) : 1;
        // (Contact keeps a picture of itself over this one, and that fades.)
        const fades = changing && other !== "skills" && other !== "contact";
        const alpha = fades ? (to === "projects" ? way : 1 - way) : run.direct ? smooth(M.entrance / 0.9) : 1;
        rig.screen.renderOrder = fades ? 40 : journey !== null ? 20 : 10;
        rig.screen.visible = journey === null || journey >= SKILLS_TO_PROJECTS.open[0];
        // Not to be seen yet. (The very first frame is drawn all the same, unseen: its targets are then in place.)
        if (!rig.screen.visible && run.primed) return;
        run.primed = true;
        const dpr = gl.getPixelRatio();

        // A visit to a world: its clock runs with the frames. With reduced motion nobody travels; the picture darkens and is the other one.
        if (!reducedMotion) stepVisit(dt);
        let dark = 0;
        if (reducedMotion && (useProjects.getState().phase === "entering" || useProjects.getState().phase === "leaving")) {
            visitClock.t += dt;
            dark = smooth(visitClock.t / CUT);
            if (visitClock.t >= CUT) useProjects.setState(useProjects.getState().phase === "entering" ? { phase: "inside", words: "showcase" } : { phase: "archive", project: null, words: "archive" });
            run.lift = dark;
        } else if (run.lift > 0) dark = run.lift = Math.max(0, run.lift - dt / CUT);
        const { phase, project, words, hovered } = useProjects.getState();
        const world = worldOf(project);
        let speed = 0;
        if (project && world && phase !== "archive") {
            if (run.visit?.id !== world) run.visit = makeVisit(world, stageFor(project));
            const V = run.visit;
            visitAt(V, reducedMotion ? (phase === "entering" ? "entering" : "inside") : phase, reducedMotion ? 0 : visitClock.t);
            // (On the way back the page has gone already: the way starts from where it stood, and leaves that behind by itself.)
            if (phase !== "leaving") {
                V.scroll = projectsDom.scroll / layout.s;
                V.lower = projectsDom.stand === null ? 0 : layout.cy + (projectsDom.stand - height / 2) / layout.s - V.stage.platform.place[layout.mode].y;
            }
            speed = dt > 0 ? Math.min(1, Math.abs(V.way - run.way) / dt / 0.22) : 0;
            run.way = V.way;
        } else {
            run.visit = null;
            run.way = 0;
        }
        // The picture gives way behind words only while there are any.
        run.calm += ((words === "none" ? 0 : 1) - run.calm) * (1 - Math.exp(-dt * 3));
        // A frozen clock (review) draws again only when something changed.
        const key = M.frozen ? [alpha, M.t, width, height, dpr, projectsDom.quiet.length, phase, visitClock.t, hovered, run.calm.toFixed(3)].join() : "";
        if (M.frozen && key === run.key) return;
        run.key = key;
        const frame: FrameState = {
            ...RESTING,
            layout,
            dpr,
            time: reducedMotion ? 30 : 30 + M.t,
            eye: { back: 0, x: 0, y: 0, px: layout.cx, py: layout.cy },
            touch: T,
            alpha,
            calm: run.calm,
            quiet: projectsDom.quiet,
            exposure: 1 - dark,
            visit: run.visit,
            speed,
            hovered,
            dt,
            ...(journey !== null ? arrivalAt(journey, layout) : null),
        };
        rig.draw(gl, frame);

        // The buttons over the worlds go with them.
        if (phase === "archive") {
            for (const w of rig.system.worlds) {
                const el = projectsDom.targets.get(w.id);
                if (!el) continue;
                const x = width / 2 + (w.x - layout.cx) * layout.s;
                const y = height / 2 + (w.y - layout.cy) * layout.s;
                const r = w.r * layout.s;
                el.style.transform = `translate(${(x - r).toFixed(1)}px, ${(y - r).toFixed(1)}px)`;
                el.style.width = el.style.height = `${(r * 2).toFixed(1)}px`;
                el.style.zIndex = String(w.rank);
                el.style.setProperty("--bx", `${(x - r).toFixed(1)}px`);
                // Where its name goes: in the middle of what is seen of it.
                const left = Math.max(x - r, 0);
                const right = Math.min(x + r, width);
                const foot = Math.min(y + r, height - 92);
                el.style.setProperty("--nx", `${((left + right) / 2 - x + r).toFixed(1)}px`);
                el.style.setProperty("--ny", `${(foot - y + r).toFixed(1)}px`);
            }
        }
    }, -40);

    if (!rig) return null;
    return (
        <group name="projects">
            <primitive object={rig.screen} />
        </group>
    );
}

declare global {
    interface Window {
        /** Review and development builds only: the chapter's state for the checks. */
        __projects?: { motion: typeof projectsMotion; prepare: typeof projectsPrepareReport; visit: typeof visitClock; state: typeof useProjects; rig?: ProjectsRig };
    }
}
