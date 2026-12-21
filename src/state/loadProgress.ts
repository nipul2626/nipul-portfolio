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
 *
 * 3B rework: the bar is weighted by stage, so it keeps moving through the work that follows the last download (building the scene,
 * decoding images, compiling shaders) instead of waiting at 99%. Files are 85% of the bar (by their real sizes; a failed file counts as
 * finished, since its loading is over), and the scene commit, the first planet draw and the effects' first frame are 5% each. Every
 * share is added only when its event has happened. In development, each gate logs the moment it opened.
 *
 * 3C: on a first visit the opening's two audio files (fetched and decoded by audio/soundtrack.ts) join the file share by their real sizes.
 * They never hold the boot: once everything else is ready, the bar waits at most `decodeGraceSeconds` for them, then ENTER appears anyway
 * (and the opening starts silently, joining the music when it is decoded). A failed audio file counts as finished.
 */
import { DefaultLoadingManager } from "three";
import { ARRIVAL_FILES, OPENING, type TrackedFile } from "@/config/opening";
import { SOUNDTRACK } from "@/config/soundtrack";
import { useExperience } from "./experience";

const byPath = new Map<string, TrackedFile>(ARRIVAL_FILES.map((f) => [f.path, f]));
let totalBytes = ARRIVAL_FILES.reduce((sum, f) => sum + f.bytes, 0);
/** 3C: the audio files the boot is told about, and whether each has finished (decoded or failed). */
const audioFiles = new Map<string, { bytes: number; ended: boolean }>();

const settled = new Set<string>();
const failed = new Set<string>();
let loadedBytes = 0;
let settledBytes = 0;
/** The shares of the bar (they add up to 1). */
const SHARE = { files: 0.85, committed: 0.05, planet: 0.05, effects: 0.05 } as const;
const gates = { committed: false, planet: false, effects: false };
const bootStart = typeof performance !== "undefined" ? performance.now() : 0;

function logGate(name: string) {
    if (process.env.NODE_ENV !== "production") {
        console.info(`[opening] gate: ${name} at ${((performance.now() - bootStart) / 1000).toFixed(2)} s`);
    }
}

function progressNow() {
    return (
        SHARE.files * (settledBytes / totalBytes) +
        (gates.committed ? SHARE.committed : 0) +
        (gates.planet ? SHARE.planet : 0) +
        (gates.effects ? SHARE.effects : 0)
    );
}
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
    // Until every readiness condition holds (minimum time and fonts included), the line stays just short of full.
    useExperience.setState({ loadedBytes, loadProgress: Math.min(progressNow(), 0.995) });
}

function itemEnded(url: string) {
    const path = trackedPath(url);
    if (process.env.NODE_ENV !== "production") {
        // Development check for the plan's last open item: which items the manager really sees (embedded GLB images appear as blob:).
        console.debug(`[opening] loading item ended: ${url}${path ? "" : " (not an Arrival file: counted as 0 bytes)"}`);
    }
    if (!path || settled.has(path)) return;
    settled.add(path);
    const bytes = byPath.get(path)!.bytes;
    settledBytes += bytes;
    if (!failed.has(path)) loadedBytes += bytes;
    if (settled.size === ARRIVAL_FILES.length) logGate("all files finished");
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
    useExperience.setState({ totalBytes });
}
install();

/** 3C: an audio file the boot should count (audio/soundtrack.ts calls this before fetching it). */
export function expectAudioFile(path: string, bytes: number) {
    if (audioFiles.has(path)) return;
    audioFiles.set(path, { bytes, ended: false });
    totalBytes += bytes;
    if (useExperience.getState().loadState === "loading") useExperience.setState({ totalBytes });
}

/** 3C: an audio file finished: decoded (`ok`) or failed. Unknown paths (the bed, loaded after the reveal) are ignored. */
export function audioFileEnded(path: string, ok: boolean) {
    const file = audioFiles.get(path);
    if (!file || file.ended) return;
    file.ended = true;
    settledBytes += file.bytes;
    if (ok) loadedBytes += file.bytes;
    if (process.env.NODE_ENV !== "production") logGate(`audio ${ok ? "decoded" : "failed"}: ${path}`);
    publish();
}

/** Called by the SceneDirector when a chapter scene's Suspense has resolved and its first tree is committed. */
export function markSceneCommitted(id: string) {
    if (id !== "arrival" || committed) return;
    committed = true;
    gates.committed = true;
    logGate("Arrival scene committed");
    publish();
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
    let restReadyAt = 0;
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
        if (!planetAt) {
            planetAt = performance.now();
            gates.planet = true;
            logGate("planet drawn");
            publish();
        }

        // The effects bus is read only (same module instance as the scene's), loaded once the scene is in.
        if (!fxRequested) {
            fxRequested = true;
            void import("@/three/scenes/arrival/effects/fxBus").then((m) => (fx = m.fxBus));
        }
        const effectsIn = fx !== null && fx.on.value >= 0.5;
        const waited = (performance.now() - planetAt) / 1000 >= OPENING.effectsWaitSeconds;
        if (!effectsIn && !waited) return;
        if (!gates.effects) {
            gates.effects = true;
            logGate(effectsIn ? "effects ready" : "effects not ready in time: plain picture");
        }

        // 3C: the opening's audio, if it is still being fetched or decoded, gets a short grace and is then left to finish by itself.
        const audioPending = [...audioFiles.values()].some((f) => !f.ended);
        if (audioPending) {
            restReadyAt ||= performance.now();
            if ((performance.now() - restReadyAt) / 1000 < SOUNDTRACK.decodeGraceSeconds) return;
            logGate("audio not decoded in time: ENTER without waiting for it");
        }

        logGate("ready (100%)");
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
