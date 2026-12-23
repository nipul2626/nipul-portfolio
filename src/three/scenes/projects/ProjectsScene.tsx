"use client";

import { useEffect, useMemo, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PROJECTS_SCENE } from "@/config/projects";
import { SKILLS_TO_PROJECTS } from "@/config/skillsToProjects";
import { pointer, transition, useExperience } from "@/state/experience";
import { projectsDom, useProjects } from "@/state/projects";
import { chapterGroups, holdChapter, releaseChapter } from "@/three/chapterGroups";
import { reviewParams } from "@/three/scenes/arrival/review";
import { arrivalAt } from "./arrival";
import { projectsLayout } from "./layout";
import { projectsPrepareReport, takeProjectsRig } from "./prepare";
import { RESTING, type FrameState, type ProjectsRig } from "./rig";

/** The chapter's clock: `t` runs with the frames (each step capped, so a hidden tab pauses it), `entrance` from the first ready frame. */
export const projectsMotion = { t: 0, entrance: -1, frozen: false };

const smooth = (x: number) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

/**
 * The Projects chapter's world, "The Planetary Archive": the neutron star, its nebula, the worlds and the belt, as one picture (rig.ts)
 * shown by a single mesh. Out of Skills it is entered through the black hole (arrival.ts, config/skillsToProjects.ts): the same place, seen
 * from the far end of a passage, then from nearer and nearer, until every value is the page's own. Otherwise the camera never moves on its own and never follows the pointer; only gas and dust near the pointer give way.
 */
export default function ProjectsScene() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const quality = useExperience((s) => s.quality);
    const [rig, setRig] = useState<ProjectsRig | null>(null);
    const run = useMemo(() => ({ touch: { x: 0, y: 0, k: 0 }, key: "", direct: false, primed: false }), []);

    useEffect(() => {
        const { from, to } = useExperience.getState();
        run.direct = from === to;
        projectsMotion.t = 0;
        projectsMotion.entrance = -1;
        projectsMotion.frozen = false;
        useProjects.setState({ entered: false });
        const query = reviewParams();
        const at = Number(query?.get("projectsTime") ?? NaN);
        if (Number.isFinite(at)) {
            projectsMotion.frozen = true;
            projectsMotion.t = at;
        }
        if (query) window.__projects = { motion: projectsMotion, prepare: projectsPrepareReport };
        return () => {
            delete window.__projects;
        };
    }, [run]);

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
            mine?.releaseTargets();
            taken.done();
        };
    }, [gl, scene, camera, quality]);

    useFrame((state, delta) => {
        if (!rig) return;
        const { reducedMotion, from, to } = useExperience.getState();
        const { width, height } = state.size;
        const layout = projectsLayout(width, height);
        const M = projectsMotion;
        const P = PROJECTS_SCENE.pointer;
        const dt = Math.min(delta, PROJECTS_SCENE.maxStep);
        const changing = from !== to;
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

        // The pointer's local touch: it rises and dies away softly, and its place trails the pointer a little.
        const T = run.touch;
        const over = pointer.active && !reducedMotion && !M.frozen;
        const px = layout.cx + (pointer.rawX * width) / 2 / layout.s;
        const py = layout.cy - (pointer.rawY * height) / 2 / layout.s;
        if (T.k < 0.02) {
            T.x = px;
            T.y = py;
        }
        const follow = 1 - Math.exp(-dt * P.follow);
        if (over) {
            T.x += (px - T.x) * follow;
            T.y += (py - T.y) * follow;
        }
        T.k += ((over ? 1 : 0) - T.k) * (1 - Math.exp(-dt * (over ? P.rise : P.settle)));

        // A plain cross-fade with the other chapter. Skills keeps the fade on its own side (its picture lies over this one).
        const other = from === "projects" ? to : from;
        const way = changing ? smooth(transition.elapsed / Math.max(1e-3, transition.duration)) : 1;
        const fades = changing && other !== "skills";
        const alpha = fades ? (to === "projects" ? way : 1 - way) : run.direct ? smooth(M.entrance / 0.9) : 1;
        rig.screen.renderOrder = fades ? 40 : journey !== null ? 20 : 10;
        rig.screen.visible = journey === null || journey >= SKILLS_TO_PROJECTS.open[0];
        // Not to be seen yet. (The very first frame is drawn all the same, unseen: its targets are then in place.)
        if (!rig.screen.visible && run.primed) return;
        run.primed = true;
        const dpr = gl.getPixelRatio();
        // A frozen clock (review) draws again only when something changed.
        const key = M.frozen ? [alpha, M.t, width, height, dpr, projectsDom.quiet.length].join() : "";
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
            calm: 1,
            quiet: projectsDom.quiet,
            ...(journey !== null ? arrivalAt(journey, layout) : null),
        };
        rig.draw(gl, frame);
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
        __projects?: { motion: typeof projectsMotion; prepare: typeof projectsPrepareReport; rig?: ProjectsRig };
    }
}
