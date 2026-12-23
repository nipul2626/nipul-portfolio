"use client";

import { useEffect, useRef, useState } from "react";
import { arrivalShown, beginDirect, preloadSoundtrack, readSoundPreference, restoreSound, saveSoundPreference, unlock } from "@/audio/soundtrack";
import { OPENING } from "@/config/opening";
import { watchReadiness } from "@/state/loadProgress";
import { useExperience, type Notice } from "@/state/experience";
import { defaultKind, finishOpening, hasSeenOpening, skipOpening, startOpening } from "@/three/scenes/opening/timeline";

const SHOW_MS = 4200; // how long the Notice shows one message (ui/Notice.tsx)
const FAILURE_HOLD_MS = 2400; // the failure message stays on the boot screen this long before the page is shown behind it

const mb = (bytes: number) => (bytes / 1_000_000).toFixed(1);

/**
 * Phase 3 (3A): the boot screen. NR mark in four brackets, INITIALIZING UNIVERSE..., the headphone line and a line that fills with real
 * loading progress (state/loadProgress.ts). When Arrival is ready: ENTER and ENTER WITHOUT SOUND (D5); only these controls, or Enter or
 * Space, start the opening. A click anywhere else does nothing. Return visits start by themselves (D1, F1).
 *
 * Layers: `.boot` covers the whole page (above the nav) while it is up. `.boot-veil` covers only the 3D stage, below the nav and the hero,
 * and is used when the page must be shown before Arrival is (ENTER NOW, essential failure).
 *
 * 3B: while the cinematic plays (`data-cinema`, set to the kind), the boot layer turns see-through. In both the full and the short (return
 * visit) cinematic each element (the 100% line, the two lines, the brackets, the letters) hands its light to its own particles drawn on the
 * canvas, and the opening scene fades it on the opening's clock (three/scenes/opening). SKIP INTRO (bottom right) and Escape skip the first-visit cinematic (D2).
 *
 * 3C: ENTER (and Enter or Space) unlocks the audio inside the press, so the score can start; ENTER WITHOUT SOUND creates no audio at all.
 * Both remember the choice. When the visitor's last choice was no sound, the focus starts on ENTER WITHOUT SOUND, so Enter keeps it.
 */
export function BootScreen() {
    const intro = useExperience((s) => s.intro);
    const loadState = useExperience((s) => s.loadState);
    const progress = useExperience((s) => s.loadProgress);
    const loadedBytes = useExperience((s) => s.loadedBytes);
    const totalBytes = useExperience((s) => s.totalBytes);
    const introKind = useExperience((s) => s.introKind);
    const skipped = useExperience((s) => s.introSkipped);

    const [slow, setSlow] = useState(false);
    const [enterNow, setEnterNow] = useState(false);
    const [veil, setVeil] = useState<"none" | "on" | "leaving">("none");
    const [failureShown, setFailureShown] = useState(false);
    const [gone, setGone] = useState(false);
    const [peek, setPeek] = useState(false);
    const enterRef = useRef<HTMLButtonElement>(null);
    const quietRef = useRef<HTMLButtonElement>(null);
    const deferred = useRef<string[]>([]);

    // Loading measurement, and the D8 slow-loading steps.
    useEffect(() => {
        // 3C: a first visit fetches and decodes the opening's audio during the boot (it never holds the boot for long).
        preloadSoundtrack(!hasSeenOpening());
        const stop = watchReadiness();
        const slowTimer = window.setTimeout(() => setSlow(true), OPENING.slowSeconds * 1000);
        const nowTimer = window.setTimeout(() => setEnterNow(true), OPENING.enterNowSeconds * 1000);
        return () => {
            stop();
            window.clearTimeout(slowTimer);
            window.clearTimeout(nowTimer);
        };
    }, []);

    // Notices raised before the page is shown (a deep link to an unbuilt chapter) are kept and shown after the reveal.
    useEffect(
        () =>
            useExperience.subscribe((s, prev) => {
                if (s.intro === "done" || !s.notice || s.notice === prev.notice) return;
                deferred.current.push(s.notice.text);
                s.dismissNotice();
            }),
        [],
    );

    // Return visits (D1, F1): no ENTER step; the visitor's saved sound choice is restored (restoreSound), and the short reveal (or, with reduced motion, the cross-fade) starts as soon as
    // Arrival is ready. The kind is decided then, once the reduced-motion preference is known.
    const [seen, setSeen] = useState(false);
    useEffect(() => {
        setSeen(hasSeenOpening());
    }, []);
    // 3B rework: at ready the line fills to a real 100% and stays; after a deliberate pause, ENTER appears below it (or a return visit starts).
    const [settled, setSettled] = useState(false);
    useEffect(() => {
        if (loadState !== "ready") return;
        const timer = window.setTimeout(() => setSettled(true), (OPENING.readyFillSeconds + OPENING.readyPauseSeconds) * 1000);
        return () => window.clearTimeout(timer);
    }, [loadState]);
    useEffect(() => {
        if (!settled || loadState !== "ready" || intro !== "boot") return;
        if (seen) {
            // (The opening first: it starts a new musical grid, which the restored sound then joins.)
            startOpening(defaultKind(), false, true);
            restoreSound();
        } else (readSoundPreference() === false ? quietRef : enterRef).current?.focus({ preventScroll: true });
    }, [settled, loadState, intro, seen]);
    const seenRef = useRef(false);
    seenRef.current = seen;
    const settledRef = useRef(false);
    settledRef.current = settled;

    // ENTER NOW: the page now; Arrival fades in from behind the veil once it is ready.
    useEffect(() => {
        if (veil !== "on") return;
        if (loadState === "ready") {
            setVeil("leaving");
            arrivalShown();
        }
        if (loadState === "failed") setFailureShown(true);
    }, [veil, loadState]);

    // Essential failure (D8): say so on the boot screen, then show the page over the dark stage with the message kept at the bottom.
    useEffect(() => {
        if (loadState !== "failed" || intro === "done") return;
        const timer = window.setTimeout(() => {
            setVeil("on");
            setFailureShown(true);
            finishOpening();
        }, FAILURE_HOLD_MS);
        return () => window.clearTimeout(timer);
    }, [loadState, intro]);

    // After the reveal: deferred notices, then the optional-failure notice, one at a time.
    useEffect(() => {
        if (intro !== "done") return;
        const queue = [...deferred.current];
        deferred.current = [];
        const { optionalFailed, loadState: load, announce } = useExperience.getState();
        if (optionalFailed && load !== "failed") queue.push(OPENING.text.optionalFailure);
        const timers = queue.map((text, i) => window.setTimeout(() => announce(text), i * (SHOW_MS + 300)));
        const goneTimer = window.setTimeout(() => setGone(true), OPENING.revealSeconds * 1000);
        return () => {
            timers.forEach((t) => window.clearTimeout(t));
            window.clearTimeout(goneTimer);
        };
    }, [intro]);

    // A lost graphics context during the opening: go straight to the page.
    useEffect(() => {
        const canvas = document.querySelector(".stage-layer canvas");
        const onLost = () => finishOpening();
        canvas?.addEventListener("webglcontextlost", onLost);
        return () => canvas?.removeEventListener("webglcontextlost", onLost);
    }, [loadState]);

    // Both run inside the visitor's press, which is what lets the browser start audio.
    const enter = (sound: boolean) => {
        const { reducedMotion, intro: phase } = useExperience.getState();
        if (phase !== "boot") return;
        saveSoundPreference(sound);
        const audio = sound && unlock();
        startOpening(reducedMotion ? "reduced" : "full", audio);
    };
    const enterImmediately = () => {
        // ENTER NOW keeps the visitor's last choice (sound, unless they chose none before).
        const sound = readSoundPreference() !== false && unlock();
        useExperience.setState({ introKind: "direct", soundOn: sound });
        beginDirect(sound);
        setVeil("on");
        finishOpening();
    };

    // Keyboard (D5): Enter or Space start with sound, unless a control has focus (then that control acts). Escape skips (D2).
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const { intro: phase, loadState: load } = useExperience.getState();
            if (e.key === "Escape" && phase === "playing") skipOpening();
            if ((e.key === "Enter" || e.key === " ") && phase === "boot" && load === "ready" && settledRef.current && !seenRef.current) {
                if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
                e.preventDefault();
                enter(true);
            }
            // Development only: B shows the held Arrival through the boot screen.
            if (process.env.NODE_ENV !== "production" && e.key.toLowerCase() === "b") setPeek((v) => !v);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    const leaving = intro === "reveal" || intro === "done";
    const cinema = intro !== "boot" && (introKind === "full" || introKind === "short");
    const showPanel = !(intro === "done" && gone) && !(failureShown && gone);
    const ready = loadState === "ready";
    const failed = loadState === "failed";

    return (
        <>
            {veil !== "none" && (
                <div
                    className="boot-veil"
                    data-leaving={veil === "leaving" ? "" : undefined}
                    onTransitionEnd={() => veil === "leaving" && setVeil("none")}
                    aria-hidden
                />
            )}
            {showPanel && (
                <div
                    className="boot"
                    data-leaving={leaving ? "" : undefined}
                    data-cinema={cinema ? introKind : undefined}
                    data-peek={peek ? "" : undefined}
                    aria-hidden={leaving || cinema || undefined}
                >
                    <div className="boot-panel">
                        <div className="boot-mark" role="img" aria-label="Nipul Rathod">
                            <i />
                            <i />
                            <i />
                            <i />
                            <span aria-hidden>NR</span>
                        </div>
                        <div className="boot-info">
                            {failed ? (
                                <p className="boot-line" role="alert">
                                    {OPENING.text.essentialFailure}
                                </p>
                            ) : (
                                <>
                                    <p className="boot-line">{OPENING.text.initializing}</p>
                                    <p className="boot-hint">{OPENING.text.headphones}</p>
                                </>
                            )}
                            <div className="boot-slot">
                                {failed ? (
                                    <button type="button" className="boot-enter" onClick={() => window.location.reload()}>
                                        {OPENING.text.reload}
                                    </button>
                                ) : (
                                    <div
                                        className="boot-progress"
                                        role="progressbar"
                                        aria-label="Loading"
                                        aria-valuemin={0}
                                        aria-valuemax={100}
                                        aria-valuenow={Math.round(progress * 100)}
                                    >
                                        <i style={{ transform: `scaleX(${progress})` }} />
                                    </div>
                                )}
                            </div>
                            {/* Always takes its room, so nothing moves when ENTER appears. */}
                            <div className="boot-ready">
                                {ready && settled && !seen && (intro === "boot" || cinema) && (
                                    <div className="boot-actions">
                                        <button
                                            ref={enterRef}
                                            type="button"
                                            className="boot-enter"
                                            disabled={intro !== "boot"}
                                            onClick={() => enter(true)}
                                        >
                                            {OPENING.text.enter}
                                        </button>
                                        <button
                                            ref={quietRef}
                                            type="button"
                                            className="boot-quiet"
                                            disabled={intro !== "boot"}
                                            onClick={() => enter(false)}
                                        >
                                            {OPENING.text.enterSilent}
                                        </button>
                                    </div>
                                )}
                            </div>
                            <p className="boot-status" aria-live="polite">
                                {!ready && !failed && slow ? OPENING.text.loaded(mb(loadedBytes), mb(totalBytes)) : "\u00a0"}
                            </p>
                            {!ready && !failed && enterNow && intro === "boot" && (
                                <button type="button" className="boot-quiet boot-now" onClick={enterImmediately}>
                                    {OPENING.text.enterNow}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}
            {intro === "playing" && introKind === "full" && !skipped && (
                <button type="button" className="boot-skip" onClick={skipOpening}>
                    {OPENING.text.skip}
                </button>
            )}
            {failureShown && (
                <div className="boot-alert-region">
                    <p className="boot-alert" role="alert">
                        <span>{OPENING.text.essentialFailure}</span>
                        <button type="button" className="boot-enter boot-enter-small" onClick={() => window.location.reload()}>
                            {OPENING.text.reload}
                        </button>
                    </p>
                </div>
            )}
        </>
    );
}
