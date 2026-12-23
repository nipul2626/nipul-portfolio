import type * as THREE from "three";
import type { Quality } from "@/state/experience";
import { orbits } from "./orbits";
import { SkillsRig } from "./rig";

/**
 * Skills: the session's one rig, prepared once (About's principle: Phase 4C). Building it solves the light paths, draws the marks and
 * labels and lays out every buffer; then all of its programs compile together, off the page's thread where the browser can, before the
 * first frame is drawn. The scene and the ahead-of-time preparer (SkillsPrepare.tsx) both ask here, so whichever comes first does the work
 * and the other one waits for the same promise.
 *
 * The rig is kept while anyone holds it. The preparer holds it for the whole session, so returning to Skills builds nothing again; when
 * the 3D view goes away, or the quality tier changes, it is freed.
 */
interface Held {
    rig: SkillsRig;
    gl: THREE.WebGLRenderer;
    ready: Promise<void>;
    users: number;
    freed: boolean;
}
let held: Held | null = null;

export const skillsPrepareReport = { state: "idle" as "idle" | "running" | "ready" | "failed", buildMs: 0, compileMs: 0, built: 0 };

function release(h: Held) {
    if (h.freed) return;
    h.freed = true;
    if (held === h) {
        held = null;
        skillsPrepareReport.state = "idle";
    }
    h.rig.dispose();
}

/** Takes the rig (building it if there is none for this renderer and tier). Call `done` once when finished with it. */
export function takeSkillsRig(gl: THREE.WebGLRenderer, quality: Quality, scene: THREE.Scene, camera: THREE.Camera) {
    if (held && (held.gl !== gl || held.rig.quality !== quality)) {
        // Whoever still shows the old one lets go of it in the same commit; it is freed with its last user.
        held = null;
    }
    if (!held) {
        const R = skillsPrepareReport;
        R.state = "running";
        R.built++;
        const t0 = performance.now();
        const rig = new SkillsRig(quality);
        // The labels were just measured in the real font: the outer orbits make room for exactly that.
        orbits.retrack(orbits.mode);
        const t1 = performance.now();
        R.buildMs = t1 - t0;
        const ready = rig.compile(gl, scene, camera).then(
            () => {
                R.state = "ready";
                R.compileMs = performance.now() - t1;
                console.debug(`[skills] prepared: built in ${R.buildMs.toFixed(0)} ms, programs ready after ${R.compileMs.toFixed(0)} ms`);
            },
            (error) => {
                // The programs then compile as they are first drawn.
                R.state = "failed";
                console.warn("[skills] ahead-of-time compilation failed; the chapter compiles as it opens", error);
            },
        );
        held = { rig, gl, ready, users: 0, freed: false };
    }
    const mine = held;
    mine.users++;
    let open = true;
    return {
        rig: mine.rig,
        ready: mine.ready,
        done() {
            if (!open) return;
            open = false;
            mine.users--;
            // Development remounts at once; a chapter or a canvas that is really gone does not.
            setTimeout(() => {
                if (mine.users === 0) release(mine);
            }, 0);
        },
    };
}

/** The fonts the labels are drawn with. */
export async function skillsFonts() {
    try {
        await Promise.race([document.fonts?.load('700 40px "Montserrat Variable"'), new Promise((r) => setTimeout(r, 2500))]);
    } catch {
        // The fallback font is drawn instead.
    }
}
