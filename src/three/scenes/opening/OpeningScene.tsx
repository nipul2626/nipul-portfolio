"use client";

import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OPENING } from "@/config/opening";
import { useExperience } from "@/state/experience";
import { framing } from "../arrival/interaction";
import { sampleMark } from "./markPoints";
import { createPassage, type Passage } from "./passage";
import { openingView } from "./timeline";
import { createVortex, type Vortex } from "./vortex";

/**
 * Phase 3B: the opening's 3D layer. Mounted by the director (in the one Canvas) while the opening is not done, and unmounted at the end,
 * which frees everything it created.
 *
 * It never touches the camera, FramingRig or anything of Arrival's. The journey is the opening's own world moving toward the fixed
 * camera (vortex.ts), then the passage (passage.ts) opening onto the real Arrival scene, which the director shows and hides
 * (timeline.ts, chaptersVisible). Every value here is a function of the opening's clock and the stage map in config/opening.ts, read once
 * per frame at priority -5: after Arrival's clock (-100), FramingRig (-95) and effects (-60), and never positive, so R3F keeps rendering.
 *
 * Draw order (all after Arrival, no depth test): passage overlay, core and ring, particles, streaks, flare.
 */

const ORDER = { overlay: 9000, disc: 9001, points: 9002, streaks: 9003, flare: 9004 };
/** Frames drawn (invisibly) right after mounting under the boot screen, so the shaders are compiled before ENTER. */
const WARM_FRAMES = 3;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (t: number, a: number, b: number) => {
    const x = clamp01((t - a) / (b - a));
    return x * x * (3 - 2 * x);
};
/** Close to the CSS curve cubic-bezier(0.2, 0.7, 0.2, 1) that shrinks the HTML mark. */
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);

/** The streaks' speed (relative depth per second) and the distance travelled, integrated so the motion stays continuous. */
function speedAt(kind: "full" | "short", t: number) {
    if (kind === "full") {
        if (t < 4.0) return 0.3;
        if (t < 6.0) return 0.3 + 2.3 * Math.pow((t - 4.0) / 2.0, 2);
        return 0.15 + 2.45 * Math.pow(1 - clamp01((t - 6.0) / 1.0), 2);
    }
    if (t < 0.5) return 0.4;
    if (t < 1.3) return 0.4 + 2.0 * Math.pow((t - 0.5) / 0.8, 2);
    return 0.2 + 2.2 * Math.pow(1 - clamp01((t - 1.3) / 1.1), 2);
}
function travelAt(kind: "full" | "short", t: number) {
    const n = 96;
    const h = Math.max(t, 0) / n;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += speedAt(kind, (i + 0.5) * h) * h;
    return sum;
}

interface Parts {
    vortex: Vortex;
    passage: Passage;
}

export default function OpeningScene() {
    const gl = useThree((s) => s.gl);
    const group = useRef<THREE.Group>(null);
    const [parts, setParts] = useState<Parts | null>(null);
    const mark = useRef({ cx: 0, cy: 0, sampled: false });
    const frames = useRef(0);
    const res = useRef(new THREE.Vector2());

    // Built and disposed by the same effect (so React's development replay of effects cannot leave disposed objects in use).
    useEffect(() => {
        const quality = useExperience.getState().quality;
        const vortex = createVortex(OPENING.particles[quality], OPENING.markParticles);
        const passage = createPassage(OPENING.streaks[quality]);
        passage.overlay.renderOrder = ORDER.overlay;
        vortex.disc.renderOrder = ORDER.disc;
        vortex.points.renderOrder = ORDER.points;
        passage.streaks.renderOrder = ORDER.streaks;
        passage.flare.renderOrder = ORDER.flare;
        frames.current = 0;
        setParts({ vortex, passage });
        return () => {
            vortex.dispose();
            passage.dispose();
        };
    }, []);

    // At ENTER, read the boot screen's mark as it is on screen, so the particle mark lands exactly on it.
    useEffect(() => {
        if (!parts) return;
        const take = () => {
            if (mark.current.sampled) return;
            const el = document.querySelector(".boot-mark");
            const canvas = document.querySelector(".stage-layer canvas");
            const sample = el && canvas ? sampleMark(el, canvas, OPENING.markParticles) : null;
            mark.current.sampled = true;
            if (!sample) return;
            mark.current.cx = sample.cx;
            mark.current.cy = sample.cy;
            parts.vortex.setMark(sample.points, sample.count);
        };
        if (useExperience.getState().intro === "playing") take();
        return useExperience.subscribe((s, prev) => {
            if (s.intro === "playing" && prev.intro !== "playing") take();
        });
    }, [parts]);

    useFrame(() => {
        const g = group.current;
        if (!g || !parts) return;
        const { vortex, passage } = parts;
        const view = openingView();
        const intro = useExperience.getState().intro;
        const cinematic = view.kind === "full" || view.kind === "short";

        // Under the boot screen: a few invisible frames to compile, then nothing until ENTER. Kinds without a cinematic draw nothing.
        if (intro === "boot" || !view.running || !cinematic) {
            const warm = intro === "boot" && frames.current < WARM_FRAMES;
            frames.current++;
            g.visible = warm;
            if (warm) {
                vortex.uniforms.uFade.value = 0;
                passage.overlayUniforms.uAlpha.value = 0;
                passage.streakUniforms.uAlpha.value = 0;
                passage.flareUniforms.uFlare.value = 0;
            }
            return;
        }
        g.visible = true;

        const kind = view.kind === "full" ? "full" : "short";
        const t = view.time;
        gl.getDrawingBufferSize(res.current);
        const pxPerDesign = res.current.y / Math.max(framing.hd, 1);
        const centre = { x: framing.cx, y: framing.cy };
        const sun = OPENING.sunrise;
        const half = { x: framing.wd / 2, y: framing.hd / 2 };

        let axisK: number;
        let pull: number;
        let markIn: number;
        let markAlpha = 1;
        let field = 0;
        let core = 0;
        let coreAlpha = 0;
        let ring = 0;
        let spin = t;
        let streakAlpha: number;
        let flare: number;
        let flareSize: number;
        let open: number;
        let rim: number;
        let peel: [number, number] = [1e4, 1e4];

        if (kind === "full") {
            const S = OPENING.stages.full;
            markIn = smooth(t, S.markIn[0], S.markIn[1]);
            peel = [S.peel[0], S.peel[1]];
            field = 1 - smooth(t, S.fieldOut[0], S.fieldOut[1]);
            markAlpha = field;
            const e = Math.max(0, t - S.enter);
            spin = t + 0.55 * e * e;
            pull = 0.94 * (1 - Math.exp(-1.1 * e * e));
            core = 80 * smooth(t, S.core[0], S.core[1]);
            coreAlpha = 1 - smooth(t, S.coreOut[0], S.coreOut[1]);
            ring = smooth(t, S.ring[0], S.ring[1]) * (1 - smooth(t, 3.8, 4.6));
            axisK = smooth(t, S.drift[0], S.drift[1]);
            streakAlpha = smooth(t, S.streaksIn[0], S.streaksIn[1]) * (1 - smooth(t, S.streaksOut[0], S.streaksOut[1]));
            const [f0, f1, f2] = S.flare;
            flare = t < f1 ? Math.pow(smooth(t, f0, f1), 2) : 1 - smooth(t, f1, f2);
            flareSize = t < f1 ? 40 + 180 * smooth(t, f0, f1) : 220 - 190 * smooth(t, f1, f2);
            open = smooth(t, S.open[0], S.open[1]);
            rim = smooth(t, S.open[0], S.open[0] + 0.4) * (1 - smooth(t, S.open[1] - 0.6, S.open[1]));
        } else {
            const S = OPENING.stages.short;
            markIn = smooth(t, S.markIn[0], S.markIn[1]);
            const r = smooth(t, S.rush[0], S.rush[1]);
            pull = 0.97 * r * r;
            markAlpha = 1 - smooth(t, S.rush[1] - 0.2, S.rush[1] + 0.3);
            axisK = smooth(t, S.drift[0], S.drift[1]);
            streakAlpha = smooth(t, S.streaksIn[0], S.streaksIn[1]) * (1 - smooth(t, S.streaksOut[0], S.streaksOut[1]));
            const [f0, f1, f2] = S.flare;
            flare = t < f1 ? Math.pow(smooth(t, f0, f1), 2) : 1 - smooth(t, f1, f2);
            flareSize = t < f1 ? 30 + 150 * smooth(t, f0, f1) : 180 - 150 * smooth(t, f1, f2);
            open = smooth(t, S.open[0], S.open[1]);
            rim = smooth(t, S.open[0], S.open[0] + 0.3) * (1 - smooth(t, S.open[1] - 0.5, S.open[1]));
        }

        // A skip (D2): the opening's layers fade quickly and the passage layer fades over the 1.2 s reveal, onto Arrival.
        let fade = 1;
        let overlayAlpha = 1;
        if (view.skippedAt >= 0) {
            const k = t - view.skippedAt;
            fade = 1 - smooth(k, 0, OPENING.skipFadeSeconds);
            overlayAlpha = 1 - smooth(k, 0, OPENING.revealSeconds);
        }

        const axis = { x: centre.x + (sun.x - centre.x) * axisK, y: centre.y + (sun.y - centre.y) * axisK };
        // The passage is fully open once its edge has passed the farthest corner of the visible window.
        const soft = 140;
        const far = Math.max(
            Math.hypot(framing.cx - half.x - axis.x, framing.cy - half.y - axis.y),
            Math.hypot(framing.cx + half.x - axis.x, framing.cy - half.y - axis.y),
            Math.hypot(framing.cx - half.x - axis.x, framing.cy + half.y - axis.y),
            Math.hypot(framing.cx + half.x - axis.x, framing.cy + half.y - axis.y),
        );
        const radius = (far + soft * 1.1) * Math.pow(open, 1.6);

        const u = vortex.uniforms;
        (u.uAxis.value as THREE.Vector2).set(axis.x, axis.y);
        (u.uCentre.value as THREE.Vector2).set(centre.x, centre.y);
        (u.uMarkCentre.value as THREE.Vector2).set(mark.current.cx || centre.x, mark.current.cy || centre.y);
        u.uMarkScale.value = 1 - (1 - OPENING.markScale) * easeOut(t / 0.8);
        u.uMarkIn.value = mark.current.cx ? markIn : 0;
        (u.uPeel.value as THREE.Vector2).set(peel[0], peel[1]);
        const emerge = OPENING.stages.full.emerge;
        (u.uEmerge.value as THREE.Vector2).set(emerge[0], emerge[1]);
        u.uField.value = field;
        u.uMarkAlpha.value = markAlpha;
        u.uPull.value = pull;
        u.uTime.value = t;
        u.uSpin.value = spin;
        u.uCore.value = core;
        u.uPxPerDesign.value = pxPerDesign;
        u.uFade.value = fade;
        vortex.ringUniforms.uExtent.value = Math.max(core, 1) * 3.4;
        vortex.ringUniforms.uCoreAlpha.value = coreAlpha;
        vortex.ringUniforms.uRing.value = ring;

        passage.screen.uRes.value.copy(res.current);
        passage.screen.uFrame.value.set(framing.cx, framing.cy, framing.wd, framing.hd);
        passage.screen.uAxis.value.set(axis.x, axis.y);
        passage.streakUniforms.uTravel.value = travelAt(kind, t);
        passage.streakUniforms.uSpeed.value = speedAt(kind, t);
        passage.streakUniforms.uAlpha.value = streakAlpha * fade;
        passage.flareUniforms.uFlare.value = flare * fade;
        passage.flareUniforms.uSize.value = flareSize;
        passage.overlayUniforms.uOpen.value = radius;
        passage.overlayUniforms.uSoft.value = soft;
        passage.overlayUniforms.uAlpha.value = overlayAlpha;
        passage.overlayUniforms.uRim.value = rim;

        // Layers with nothing to show are not drawn at all; once the passage is open the frame is Arrival's own.
        vortex.points.visible = fade > 0 && (field > 0 || (markIn > 0 && markAlpha > 0));
        vortex.disc.visible = fade > 0 && (coreAlpha > 0 || ring > 0) && core > 0.5;
        passage.streaks.visible = streakAlpha * fade > 0;
        passage.flare.visible = flare * fade > 0;
        passage.overlay.visible = overlayAlpha > 0 && open < 1;
    }, -5);

    if (!parts) return null;
    return (
        <group ref={group} name="opening" visible={false}>
            <primitive object={parts.passage.overlay} />
            <primitive object={parts.vortex.disc} />
            <primitive object={parts.vortex.points} />
            <primitive object={parts.passage.streaks} />
            <primitive object={parts.passage.flare} />
        </group>
    );
}
