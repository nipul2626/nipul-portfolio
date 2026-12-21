/**
 * Phase 3 (D8): genuine loading progress for the boot screen.
 *
 * Nothing here loads anything. Arrival keeps loading its own files through R3F's useLoader, and every three.js loader reports each file
 * to THREE.DefaultLoadingManager when it ends (or fails). This module listens to that manager, weights each finished file by its real size
 * (config/opening.ts), and decides when Arrival is genuinely ready:
 *   - every Arrival file has finished or failed (no loader asks for byte progress, so progress moves one file at a time),
 *   - the Arrival scene has committed (the director's marker, markSceneCommitted),
 *   - the planet has been drawn (Backdrop sets data-arrival-backdrop="ready" on the canvas),
 *   - the effects report ready, or have had `effectsWaitSeconds` to do so (a device without float targets keeps the plain picture),
 *   - the fonts are loaded, and the boot screen has been up for `minBootSeconds`.
 * The number shown never runs ahead of what has arrived, and it only reaches 1 when all of the above are true.
 */
import { DefaultLoadingManager } from "three";
import { ARRIVAL_FILES, OPENING, type TrackedFile } from "@/config/opening";
import { useExperience } from "./experience";

const byPath = new Map<string, TrackedFile>(ARRIVAL_FILES.map((f) => [f.path, f]));
const TOTAL_BYTES = ARRIVAL_FILES.reduce((sum, f) => sum + f.bytes, 0);

const settled = new Set<string>();
const failed = new Set<string>();
let loadedBytes = 0;
let committed = false;
let installed = false;
let watching = false;

function trackedPath(url: string): string | undefined {
    if (byPath.has(url)) return url;
    try {
        const path = new URL(url, window.location.href).pathname;
        return byPath.has(path) ? path : undefined;
    } catch {
        return undefined;
    }
}

function publish() {
    const { loadState } = useExperience.getState();
    if (loadState !== "loading") return;
    // Until every readiness condition holds, the line stops just short of full even when all bytes are in.
    useExperience.setState({ loadedBytes, loadProgress: Math.min(loadedBytes / TOTAL_BYTES, 0.99) });
}

function itemEnded(url: string) {
    const path = trackedPath(url);
    if (process.env.NODE_ENV !== "production") {
        // Development check for the plan's last open item: which items the manager really sees (embedded GLB images appear as blob:).
        console.debug(`[opening] loading item ended: ${url}${path ? "" : " (not an Arrival file: counted as 0 bytes)"}`);
    }
    if (!path || settled.has(path)) return;
    settled.add(path);
    if (!failed.has(path)) loadedBytes += byPath.get(path)!.bytes;
    publish();
}

function itemFailed(url: string) {
    const path = trackedPath(url);
    if (!path || failed.has(path)) return;
    failed.add(path);
    const file = byPath.get(path)!;
    console.error(`[opening] ${file.essential ? "essential" : "optional"} Arrival file failed: ${path}`);
    if (file.essential) useExperience.getState().reportSceneFailure();
    else useExperience.setState({ optionalFailed: true });
}

/**
 * Starts listening to THREE.DefaultLoadingManager. Runs when this module is first evaluated in the browser, which is before the Stage
 * chunk and the lazy Arrival scene can start any request. Nothing else in the codebase sets the manager's callbacks; any that are set
 * later still get called first.
 */
function install() {
    if (installed || typeof window === "undefined") return;
    installed = true;
    const previousProgress = DefaultLoadingManager.onProgress;
    const previousError = DefaultLoadingManager.onError;
    DefaultLoadingManager.onProgress = (url, loaded, total) => {
        previousProgress?.(url, loaded, total);
        itemEnded(url);
    };
    // A failed file reports its error first, then ends.
    DefaultLoadingManager.onError = (url) => {
        previousError?.(url);
        itemFailed(url);
    };
    useExperience.setState({ totalBytes: TOTAL_BYTES });
}
install();

/** Called by the SceneDirector when a chapter scene's Suspense has resolved and its first tree is committed. */
export function markSceneCommitted(id: string) {
    if (id === "arrival") committed = true;
}

function supportsWebGL2() {
    try {
        const gl = document.createElement("canvas").getContext("webgl2");
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
        return Boolean(gl);
    } catch {
        return false;
    }
}

/**
 * Watches the readiness conditions until Arrival is ready or has failed, then sets loadState. Call once from the boot screen.
 * Returns a function that stops watching.
 */
export function watchReadiness(): () => void {
    if (watching || typeof window === "undefined") return () => {};
    watching = true;
    install();

    const started = performance.now();
    const noWebGL = !supportsWebGL2();
    let fontsReady = false;
    let planetAt = 0;
    let fx: { on: { value: number } } | null = null;
    let fxRequested = false;
    if (document.fonts) {
        void document.fonts.ready.then(() => {
            fontsReady = true;
        });
    } else fontsReady = true;

    const check = () => {
        const state = useExperience.getState();
        if (state.loadState !== "loading") return stop();
        const elapsed = (performance.now() - started) / 1000;
        if (!fontsReady || elapsed < OPENING.minBootSeconds) return;

        // No WebGL2: there is no scene to wait for; the Stage shows its own notice.
        if (noWebGL) {
            useExperience.setState({ loadState: "ready", loadProgress: 1 });
            return stop();
        }
        if (settled.size < ARRIVAL_FILES.length || !committed) return;

        const canvas = document.querySelector<HTMLCanvasElement>(".stage-layer canvas");
        if (canvas?.dataset.arrivalBackdrop !== "ready") return;
        if (!planetAt) planetAt = performance.now();

        // The effects bus is read only (same module instance as the scene's), loaded once the scene is in.
        if (!fxRequested) {
            fxRequested = true;
            void import("@/three/scenes/arrival/effects/fxBus").then((m) => (fx = m.fxBus));
        }
        const effectsIn = fx !== null && fx.on.value >= 0.5;
        const waited = (performance.now() - planetAt) / 1000 >= OPENING.effectsWaitSeconds;
        if (!effectsIn && !waited) return;

        useExperience.setState({ loadState: "ready", loadProgress: 1, loadedBytes });
        stop();
    };

    const timer = window.setInterval(check, 100);
    function stop() {
        window.clearInterval(timer);
        watching = false;
    }
    check();
    return stop;
}
