/**
 * Phase 3: the opening's one clock and its stage boundaries.
 *
 * `openingTime()` is the time since the visitor entered, in seconds. In 3A it is real time from the performance clock, minus any time the
 * tab was hidden (the opening pauses while hidden and continues where it was); 3C switches it to the audio clock when sound is on. It
 * does not depend on the frame rate, so a slow device keeps the same timing. The store's `intro`
 * phase is set here, and only at stage boundaries, so React re-renders a handful of times in total.
 *
 * Every path ends in setIntro("done"), and setIntro("reveal") / setIntro("done") always release Arrival's clock (state/experience.ts).
 *
 * 3B: the stage map lives in config/opening.ts. Besides the store's phase, this module answers two per-frame questions without causing
 * re-renders: what the opening's 3D layer should draw (`openingView`), and whether the chapter scenes are drawn (`chaptersVisible`).
 */
import { OPENING } from "@/config/opening";
import { useExperience, type IntroKind } from "@/state/experience";

let time = 0;
let started = 0;
let hiddenSince = 0;
let hiddenTotal = 0;
let frame = 0;
let running = false;
let revealAt = 0;
let doneAt = 0;
let kind: IntroKind = "full";
let skippedAt = -1;
let broken = false;

/** Seconds since the visitor entered (0 before that). */
export function openingTime() {
    return time;
}

function markSeen() {
    try {
        window.localStorage.setItem(OPENING.seenKey, "1");
    } catch {
        // Storage can be unavailable (private modes, blocked cookies): the visitor simply gets the full opening again next time.
    }
}

export function hasSeenOpening() {
    try {
        return window.localStorage.getItem(OPENING.seenKey) === "1";
    } catch {
        return false;
    }
}

function onVisibility() {
    const now = performance.now();
    if (document.hidden) hiddenSince = now;
    else if (hiddenSince) {
        hiddenTotal += now - hiddenSince;
        hiddenSince = 0;
    }
}

function tick(now: number) {
    if (hiddenSince) {
        frame = requestAnimationFrame(tick);
        return;
    }
    time = Math.max(0, (now - started - hiddenTotal) / 1000);
    const { intro, setIntro } = useExperience.getState();
    if (intro === "playing" && time >= revealAt) setIntro("reveal");
    if (time >= doneAt) {
        finishOpening();
        return;
    }
    frame = requestAnimationFrame(tick);
}

/** Starts the opening of the given kind. The sound choice is recorded for 3C; nothing plays in 3A. */
export function startOpening(as: IntroKind, sound: boolean) {
    if (running || useExperience.getState().intro !== "boot") return;
    running = true;
    // Without its 3D layer the cinematic cannot play: use the plain cross-fade instead.
    kind = broken && (as === "full" || as === "short") ? "reduced" : as;
    time = 0;
    skippedAt = -1;
    revealAt = OPENING.playSeconds[kind];
    doneAt = revealAt + OPENING.revealFor[kind];
    useExperience.setState({ introKind: kind, soundOn: sound, introSkipped: false });
    useExperience.getState().setIntro("playing");
    started = performance.now();
    hiddenTotal = 0;
    hiddenSince = document.hidden ? started : 0;
    document.addEventListener("visibilitychange", onVisibility);
    frame = requestAnimationFrame(tick);
}

/**
 * D2: SKIP INTRO or Escape while the first-visit cinematic plays (from Form until the climax). Arrival is shown at once under the opening's
 * layers, which fade out, and the page is done after the 1.2 s reveal. The hero then plays its own hero-in (no 30% step).
 */
export function skipOpening() {
    if (!running || kind !== "full" || useExperience.getState().intro !== "playing") return;
    skippedAt = time;
    revealAt = time;
    doneAt = time + OPENING.revealSeconds;
    useExperience.setState({ introSkipped: true });
}

/** The opening's 3D layer could not be built: show Arrival (held) and let the opening reach its reveal as planned, or skip if it can. */
export function reportOpeningFailure() {
    broken = true;
    skipOpening();
}

/** What the opening's 3D layer reads each frame: which opening, its time, and when it was skipped (-1 if not). */
export function openingView() {
    return { running, kind, time, skippedAt };
}

/**
 * Whether the chapter scenes (Arrival) are drawn this frame. They are drawn under the opaque boot screen (so they are compiled and ready),
 * hidden while the cinematic fills the screen (except on the frames the opening copies them, under its own opaque layers), and drawn
 * again from the handoff at the reveal. A skip shows them at once.
 */
let drawnForCopy = false;
/** The opening's world layer needs Arrival drawn this frame (hidden under the opening) to copy its frame (world.ts). */
export function drawChaptersForCopy(on: boolean) {
    drawnForCopy = on;
}

export function chaptersVisible() {
    if (!running || skippedAt >= 0 || broken || drawnForCopy) return true;
    if (kind === "full") return time >= OPENING.stages.full.arrivalVisible;
    if (kind === "short") return time >= OPENING.stages.short.arrivalVisible;
    return true;
}

/**
 * Ends the opening now: ENTER NOW, an essential failure, a lost graphics context, or the boot screen going away. Safe to call at any time
 * and more than once. Always leaves Arrival's clock released.
 */
export function finishOpening() {
    cancelAnimationFrame(frame);
    document.removeEventListener("visibilitychange", onVisibility);
    const wasRunning = running;
    running = false;
    const state = useExperience.getState();
    if (state.intro !== "done") state.setIntro("done");
    else if (state.clockHold) state.releaseClock();
    if (wasRunning && state.loadState !== "failed") markSeen();
}

/**
 * The kind of opening this visit gets (D1, D3): reduced motion always gets the plain cross-fade; otherwise return visitors get the short
 * version and first visits the full cinematic. (Whether the visit waits for ENTER is decided by hasSeenOpening, in the boot screen.)
 */
export function defaultKind(): IntroKind {
    if (useExperience.getState().reducedMotion) return "reduced";
    return hasSeenOpening() ? "short" : "full";
}

/** Which kind is running (for 3B and 3C). */
export function openingKind() {
    return kind;
}
