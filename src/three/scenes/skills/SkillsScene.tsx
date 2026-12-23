"use client";

import { useEffect, useMemo, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { ABOUT_TO_SKILLS, smoothPart } from "@/config/aboutToSkills";
import { SKILLS } from "@/config/skills";
import { CATEGORIES } from "@/config/skillsData";
import { partOf, SKILLS_TO_PROJECTS } from "@/config/skillsToProjects";
import { transition, useExperience } from "@/state/experience";
import { useSkills } from "@/state/skills";
import { chapterGroups, holdChapter, releaseChapter } from "@/three/chapterGroups";
import { reviewParams } from "@/three/scenes/arrival/review";
import { claimSingularity, releaseSingularity, singularity } from "@/three/shared/singularity/singularity";
import { skillsDom } from "@/ui/skills/dom";
import { departureAt, holeAt } from "./departure";
import { labelPlaces } from "./labels";
import { skillsLayout } from "./layout";
import { orbits, smooth } from "./orbits";
import { skillsFonts, skillsPrepareReport, takeSkillsRig } from "./prepare";
import { CATEGORY_COUNT, type FrameState, type SkillsRig } from "./rig";

const OWNER = "skills";

/** The chapter's clock: `t` runs with the frames (each step capped, so a hidden tab pauses it), `entrance` from the first ready frame. */
export const skillsMotion = { t: 0, entrance: -1, frozen: false };

const part = (t: number, [start, length]: readonly [number, number]) => smooth((t - start) / length);

/**
 * The Skills chapter's world. One component, because it is one physical system: the hole at its centre (the shared singularity, owned by
 * Skills while the chapter is up), the bodies in orbit, and one picture of them all (rig.ts), drawn offscreen and shown by a single mesh.
 *
 * S5, from About: About's matter falls together and becomes the hole. This scene mounts as that begins, draws the shared singularity from
 * its first moment (while About still owns and grows it) under About's falling matter, and takes it over, as it stands, once About offers
 * it. Its entrance then runs on the transition's clock (config/aboutToSkills.ts), so nothing here is replaced, moved or started again.
 * From any other chapter, and in the review preview, the hole starts from nothing and grows while the picture cross-fades in.
 *
 * To Projects: the hole takes everything round it, grows, turns to face us and is passed through (departure.ts, leaving.ts). It stays this
 * chapter's own hole to the end; Projects draws only what is seen inside it, and is all there is once its edge has left the frame.
 */
export default function SkillsScene() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const quality = useExperience((s) => s.quality);
    const [rig, setRig] = useState<SkillsRig | null>(null);
    const run = useMemo(
        () => ({
            owned: false,
            from: { ...singularity.state, shadow: 0, ring: 0, disc: 0 },
            beam: { index: useSkills.getState().selected, k: 0 },
            hover: { index: -1, k: 0 },
            glow: new Float32Array(CATEGORY_COUNT),
            started: false,
            key: "",
            /** S5: arriving out of About's fall; its clock (s of the transformation, running on after it), and whether the rig has drawn. */
            falling: false,
            fall: 0,
            primed: false,
            /** Opened with no chapter before it (the review preview). */
            direct: false,
            /** Leaving for Projects: the orbital time at which it began (null: not leaving). */
            leftAt: null as number | null,
        }),
        [],
    );

    // The hole is Skills' from the first commit on.
    useEffect(() => {
        const H = SKILLS.hole;
        const { from, to } = useExperience.getState();
        run.direct = from === to;
        run.owned = claimSingularity(OWNER);
        // About owns it: it is falling together right now, and the hole is still to come.
        run.falling = !run.owned;
        if (run.falling) return () => releaseSingularity(OWNER);
        run.from = { ...singularity.state, x: H.x, y: H.y, depth: H.depth, inc: H.inc - 0.3, roll: H.roll - 0.22, lens: H.lens, shadow: 0, ring: 0, disc: 0, tau: 0, intensity: 1 };
        Object.assign(singularity.state, run.from);
        return () => releaseSingularity(OWNER);
    }, [run]);

    useEffect(() => {
        skillsMotion.t = 0;
        skillsMotion.entrance = -1;
        skillsMotion.frozen = false;
        useSkills.setState({ entered: false, hovered: -1 });
        orbits.reset(skillsLayout(window.innerWidth, window.innerHeight).mode);
        const query = reviewParams();
        const at = Number(query?.get("skillsTime") ?? NaN);
        if (Number.isFinite(at)) {
            skillsMotion.frozen = true;
            skillsMotion.t = at;
        }
        if (query) {
            window.__skills = {
                motion: skillsMotion,
                orbits,
                labels: labelPlaces,
                state: useSkills,
                hole: singularity,
                prepare: skillsPrepareReport,
                /** Runs the clock on by some seconds in small steps (frozen clock only). */
                advance: (seconds) => {
                    const n = Math.max(1, Math.round(seconds * 30));
                    for (let i = 0; i < n; i++) step(seconds / n);
                },
            };
        }
        return () => {
            delete window.__skills;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // The picture's rig: the session's own, or built now.
    useEffect(() => {
        let alive = true;
        let taken: ReturnType<typeof takeSkillsRig> | null = null;
        holdChapter("skills", "picture");
        void skillsFonts().then(async () => {
            if (!alive) return;
            taken = takeSkillsRig(gl, quality, scene, camera);
            await Promise.race([taken.ready, new Promise((r) => setTimeout(r, SKILLS.warmWait * 1000))]);
            if (!alive) return;
            setRig(taken.rig);
            releaseChapter("skills", "picture");
        });
        const canvas = gl.domElement;
        const lost = () => taken?.rig.contextLost();
        canvas.addEventListener("webglcontextlost", lost);
        return () => {
            alive = false;
            canvas.removeEventListener("webglcontextlost", lost);
            releaseChapter("skills", "picture");
            setRig(null);
            taken?.rig.stay();
            taken?.rig.releaseTargets();
            taken?.done();
        };
    }, [gl, scene, camera, quality]);

    /** Everything that moves, by one step. */
    const step = (dt: number) => {
        const { reducedMotion } = useExperience.getState();
        const { selected, hovered, group } = useSkills.getState();
        const M = skillsMotion;
        const E = SKILLS.entrance;
        if (run.falling) {
            const { from, to } = useExperience.getState();
            run.fall = from !== to ? Math.max(run.fall, transition.elapsed) : run.fall + dt;
            M.entrance = run.fall - ABOUT_TO_SKILLS.entrance;
            // After a skip the words come in promptly too (app/skills.css).
            if (from !== to && transition.rush > 1) document.querySelector(".skills")?.setAttribute("data-hurry", "");
            // The hole is stable: from here on it is Skills' own, at exactly the state it is in.
            if (!run.owned && (singularity.offered || singularity.owner === null)) run.owned = claimSingularity(OWNER);
        } else M.entrance = M.entrance < 0 ? 0 : M.entrance + dt;
        if (!reducedMotion) M.t += dt;
        const e = reducedMotion ? E.end : M.entrance;
        if (!run.started && (reducedMotion || (run.falling ? run.fall >= ABOUT_TO_SKILLS.interface : M.entrance >= E.interface))) {
            run.started = true;
            useSkills.setState({ entered: true });
        }

        // The hole: from where it was handed over (or from nothing) to its place here.
        const H = SKILLS.hole;
        const s = singularity.state;
        const k = part(e, E.hole);
        const mix = (a: number, b: number) => a + (b - a) * k;
        if (run.owned && run.falling) {
            Object.assign(s, H, { shadowFinal: H.shadow, disc: 1, ring: 1, intensity: 1 });
            if (!reducedMotion) s.tau += dt * SKILLS.tauRate;
        } else if (run.owned) {
            s.x = mix(run.from.x, H.x);
            s.y = mix(run.from.y, H.y);
            s.depth = mix(run.from.depth, H.depth);
            s.shadow = mix(run.from.shadow, H.shadow);
            s.shadowFinal = H.shadow;
            s.inc = mix(run.from.inc, H.inc);
            s.roll = mix(run.from.roll, H.roll);
            s.lens = mix(run.from.lens, H.lens);
            s.disc = Math.max(run.from.disc, part(e, E.disc));
            s.ring = Math.max(run.from.ring, k);
            s.intensity = mix(run.from.intensity, 1);
            if (!reducedMotion) s.tau += dt * SKILLS.tauRate;
        }

        // Leaving for Projects: from here on the journey's clock says what the hole does.
        const way = useExperience.getState();
        if (way.from === "skills" && way.to === "projects" && !reducedMotion) {
            run.leftAt ??= s.tau;
            holeAt(s, transition.elapsed, run.leftAt);
        } else run.leftAt = null;

        orbits.step(dt, reducedMotion);
        orbits.emerge(e);

        // The beam lets go of the last body before it reaches for the next.
        const beam = run.beam;
        const reach = part(e, [E.bodies[0] + 2, 2]);
        if (beam.index !== selected) {
            beam.k -= dt / 0.45;
            if (beam.k <= 0) {
                beam.k = 0;
                beam.index = selected;
            }
        } else beam.k += (reach - beam.k) * (1 - Math.exp(-dt * 1.8));
        const h = run.hover;
        if (hovered >= 0 && (h.index === hovered || h.k < 0.05)) {
            h.index = hovered;
            h.k += (1 - h.k) * (1 - Math.exp(-dt * SKILLS.ease.hoverIn));
        } else h.k *= Math.exp(-dt * SKILLS.ease.hoverIn);
        CATEGORIES.forEach((c, i) => {
            const goal = group === c.id ? 1 : skillsDom.label === i ? 0.7 : 0;
            run.glow[i] += (goal - run.glow[i]) * (1 - Math.exp(-dt * 4));
        });
    };

    useFrame((state, delta) => {
        if (!rig) return;
        const { reducedMotion, from, to } = useExperience.getState();
        const { width, height } = state.size;
        const layout = skillsLayout(width, height);
        if (layout.mode !== orbits.mode) orbits.retrack(layout.mode);
        const M = skillsMotion;
        const E = SKILLS.entrance;
        if (!M.frozen || M.entrance < 0) step(M.frozen ? 0 : Math.min(delta, SKILLS.maxStep));
        const e = reducedMotion ? E.end : M.entrance;
        const dpr = gl.getPixelRatio();
        const F = ABOUT_TO_SKILLS;
        const falling = run.falling && !reducedMotion && to === "skills";
        const leaving = from === "skills" && to === "projects" && !reducedMotion ? departureAt(transition.elapsed) : null;
        // A cross-fade with the other chapter, over it; out of About's fall, under About's last matter.
        const changing = from !== to;
        if (!changing) {
            // The change is over, but React takes the leaving chapter out only after this frame: it is not drawn again, on either side.
            if (to !== "skills") {
                rig.screen.visible = false;
                return;
            }
            for (const [id, group] of Object.entries(chapterGroups)) if (id !== "skills" && group) group.visible = false;
        }
        const way = changing ? smooth(transition.elapsed / Math.max(1e-3, transition.duration)) : 1;
        const alpha = changing && !falling && !leaving ? (to === "skills" ? way : 1 - way) : run.direct && reducedMotion ? Math.min(1, M.entrance / SKILLS.entranceReduced) : 1;
        rig.screen.renderOrder = changing && !falling && !leaving ? 40 : 10;
        rig.screen.visible = leaving ? leaving.t < SKILLS_TO_PROJECTS.alone : !falling || run.fall >= F.draw;
        // Nothing of Skills is to be seen yet. (The very first frame is drawn all the same, unseen: its targets and textures are then in place.)
        if (!rig.screen.visible && run.primed) return;
        run.primed = true;
        // A frozen clock (review) draws again only when something changed.
        const { selected, hovered, group } = useSkills.getState();
        const key = M.frozen ? [alpha, M.t, M.entrance, selected, hovered, group, width, height, dpr, skillsDom.quiet.length].join() : "";
        if (!M.frozen || key !== run.key) {
            run.key = key;
            const sky = leaving ? leaving.sky : 1;
            const frame: FrameState = {
                layout: leaving ? { ...layout, s: layout.s * leaving.zoom } : layout,
                dpr,
                time: reducedMotion ? 24 : M.t,
                field: (falling ? smoothPart(run.fall, F.field) : part(e, E.field)) * sky,
                disc: singularity.state.disc,
                ring: singularity.state.ring,
                dust: falling ? smoothPart(run.fall, F.dust) : part(e, E.dust),
                lanes: part(e, E.lanes) * (leaving ? leaving.lanes : 1),
                labels: part(e, E.labels),
                beam: leaving ? { index: run.beam.index, k: run.beam.k * leaving.beam } : run.beam,
                hover: run.hover,
                glow: run.glow,
                alpha,
                cover: falling ? smoothPart(run.fall, F.cover) : 1,
                calm: falling ? smoothPart(run.fall, [F.interface, F.interface + 2.6]) : leaving ? 1 - partOf(leaving.t, SKILLS_TO_PROJECTS.words.panel) : 1,
                quiet: skillsDom.quiet,
                leaving,
            };
            rig.draw(gl, frame);
            placeInterface(layout, frame.labels);
        }
    }, -40);

    if (!rig) return null;
    return (
        <group name="skills">
            <primitive object={rig.screen} />
        </group>
    );
}

/** Moves the interface's buttons onto their bodies and labels. */
function placeInterface(layout: ReturnType<typeof skillsLayout>, labels: number) {
    const B = orbits.bodies;
    const { hx, hy, s } = layout;
    skillsDom.bodies.forEach((el, i) => {
        if (!el) return;
        el.style.transform = `translate(${(hx + B.x[i] * s).toFixed(2)}px, ${(hy + B.y[i] * s).toFixed(2)}px)`;
        const main = B.focus[i] > 0.62;
        if ((el.dataset.main === "") !== main) {
            if (main) el.dataset.main = "";
            else delete el.dataset.main;
        }
        const shown = B.alpha[i] > 0.6;
        if ((el.dataset.shown === "") !== shown) {
            if (shown) el.dataset.shown = "";
            else delete el.dataset.shown;
        }
    });
    skillsDom.labels.forEach((el, i) => {
        if (!el) return;
        const p = labelPlaces[i];
        el.style.transform = `translate(${(hx + p.x * s).toFixed(2)}px, ${(hy + p.y * s).toFixed(2)}px) rotate(${p.turn.toFixed(4)}rad)`;
        el.style.width = `${(p.width * s).toFixed(1)}px`;
        el.style.pointerEvents = labels > 0.5 && p.light > 0.3 ? "auto" : "none";
    });
}

declare global {
    interface Window {
        /** Review and development builds only: the chapter's state for the checks. */
        __skills?: {
            motion: typeof skillsMotion;
            orbits: typeof orbits;
            labels: typeof labelPlaces;
            state: typeof useSkills;
            hole: typeof singularity;
            prepare: typeof skillsPrepareReport;
            advance: (seconds: number) => void;
        };
    }
}
