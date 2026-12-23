import type * as THREE from "three";
import type { Quality } from "@/state/experience";
import { loadPictures } from "./assets";
import { ProjectsRig, rockShapes } from "./rig";

/**
 * Projects: the session's one rig, prepared once (the principle of About's and Skills' prepare). The pictures decode off the page's
 * thread; the shapes and the uploads are done in small pieces between frames; all programs compile together. The scene and the
 * ahead-of-time preparer both ask here: whichever comes first does the work and the other waits for the same promise. The rig is kept
 * while anyone holds it, and the preparer holds it for the whole session, so coming back to Projects builds nothing again.
 */
interface Held {
    gl: THREE.WebGLRenderer;
    quality: Quality;
    ready: Promise<ProjectsRig>;
    rig: ProjectsRig | null;
    users: number;
    freed: boolean;
}
let held: Held | null = null;

export const projectsPrepareReport = { state: "idle" as "idle" | "running" | "ready" | "failed", loadMs: 0, buildMs: 0, uploadMs: 0, compileMs: 0, longest: 0, built: 0 };

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

/** Runs a piecewise job with a breath between its pieces. */
async function pieces<T>(job: Generator<void, T>): Promise<T> {
    for (;;) {
        const t = performance.now();
        const step = job.next();
        projectsPrepareReport.longest = Math.max(projectsPrepareReport.longest, performance.now() - t);
        if (step.done) return step.value;
        await nextFrame();
    }
}

async function build(gl: THREE.WebGLRenderer, quality: Quality, scene: THREE.Scene, camera: THREE.Camera, mine: { freed: boolean }): Promise<ProjectsRig> {
    const R = projectsPrepareReport;
    R.state = "running";
    R.built++;
    const t0 = performance.now();
    const pictures = await loadPictures(quality);
    const t1 = performance.now();
    R.loadMs = t1 - t0;
    const shapes = await pieces(rockShapes(quality));
    await nextFrame();
    const rig = new ProjectsRig(quality, pictures, shapes.belt, shapes.boulder);
    const t2 = performance.now();
    R.buildMs = t2 - t1;
    await nextFrame();
    if (mine.freed) {
        rig.dispose();
        throw new Error("no longer needed");
    }
    // The programs first: the uploads end by running two of them.
    await rig.compile(gl, scene, camera).catch((error) => console.warn("[projects] ahead-of-time compilation failed; the chapter compiles as it opens", error));
    const t3 = performance.now();
    R.compileMs = t3 - t2;
    if (!mine.freed) await pieces(rig.upload(gl));
    if (mine.freed) {
        rig.dispose();
        throw new Error("no longer needed");
    }
    R.uploadMs = performance.now() - t3;
    R.state = "ready";
    console.debug(`[projects] prepared: files ${R.loadMs.toFixed(0)} ms, shapes ${R.buildMs.toFixed(0)} ms, programs ${R.compileMs.toFixed(0)} ms, textures ${R.uploadMs.toFixed(0)} ms, longest piece ${R.longest.toFixed(0)} ms`);
    return rig;
}

function release(h: Held) {
    if (h.freed) return;
    h.freed = true;
    if (held === h) {
        held = null;
        projectsPrepareReport.state = "idle";
    }
    h.rig?.dispose();
}

/** Takes the rig (building it if there is none for this renderer and tier). Call `done` once when finished with it. */
export function takeProjectsRig(gl: THREE.WebGLRenderer, quality: Quality, scene: THREE.Scene, camera: THREE.Camera) {
    if (held && (held.gl !== gl || held.quality !== quality)) held = null;
    if (!held) {
        const h: Held = { gl, quality, rig: null, users: 0, freed: false, ready: null as unknown as Promise<ProjectsRig> };
        h.ready = build(gl, quality, scene, camera, h).then(
            (rig) => (h.rig = rig),
            (error) => {
                if (!h.freed) {
                    projectsPrepareReport.state = "failed";
                    // The next one to ask tries again.
                    if (held === h) held = null;
                }
                throw error;
            },
        );
        held = h;
    }
    const mine = held;
    mine.users++;
    let open = true;
    return {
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
