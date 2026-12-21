import { create } from "zustand";
import { chapterById, isChapterReady, type ChapterId } from "@/config/chapters";

export type Quality = "high" | "medium" | "low";

/** A short message for the visitor (an unfinished chapter was chosen, the resume file is missing). `id` changes with every message so the same text can be shown twice. */
export interface Notice {
    id: number;
    text: string;
}

/**
 * Phase 3 opening. `boot`: the boot screen is up (loading, then ENTER). `playing`: the cinematic runs. `reveal`: Arrival is being revealed
 * and its clock is running. `done`: the approved Arrival page, exactly as before Phase 3.
 */
export type IntroPhase = "boot" | "playing" | "reveal" | "done";
/** Which opening this visit gets: the first-visit cinematic, the shortened return-visit reveal, the reduced-motion cross-fade, or ENTER NOW. */
export type IntroKind = "full" | "short" | "reduced" | "direct";
/** `ready`: everything Arrival needs is in. `failed`: an essential file or the scene itself failed, so Arrival is never shown as loaded. */
export type LoadState = "loading" | "ready" | "failed";

interface ExperienceState {
    from: ChapterId;
    to: ChapterId;
    quality: Quality;
    reducedMotion: boolean;
    debug: boolean;
    notice: Notice | null;
    intro: IntroPhase;
    introKind: IntroKind | null;
    loadState: LoadState;
    /** 0..1, measured (never estimated) by state/loadProgress.ts. */
    loadProgress: number;
    loadedBytes: number;
    totalBytes: number;
    /** An optional Arrival layer (stars and effects, floating rocks) could not load; the rest of the scene is shown. */
    optionalFailed: boolean;
    /** The visitor's sound choice (ENTER, ENTER WITHOUT SOUND, the sound control). Phase 3C: audio/soundtrack.ts plays it. */
    soundOn: boolean;
    /** Phase 3C: false when this browser cannot play the soundtrack (no Web Audio, a missing or undecodable file). The visit is silent. */
    audioAvailable: boolean;
    /**
     * Holds Arrival's shared clock (motion.t) at 0 until the opening reveals the scene. True from the very first state, so it is already on
     * when the Arrival scene mounts. Cleared by releaseClock(), and always by setIntro("reveal") or setIntro("done").
     */
    clockHold: boolean;
    /** Phase 3B: the visitor skipped the cinematic (SKIP INTRO or Escape). The hero then appears with its own hero-in, without the 30% step. */
    introSkipped: boolean;
    goTo: (id: ChapterId, instant?: boolean) => void;
    settle: () => void;
    announce: (text: string) => void;
    dismissNotice: () => void;
    setIntro: (phase: IntroPhase) => void;
    releaseClock: () => void;
    setSound: (on: boolean) => void;
    reportSceneFailure: () => void;
}

let noticeCount = 0;

// Per-frame values live outside React state so they never trigger re-renders.
export const transition = { progress: 1 };
/**
 * `rawX`/`rawY` (-1..1, y up) are the cursor itself, `active` is true while a mouse or pen is over the page (touch never sets it).
 * `x`/`y` are the camera parallax input that the Phase 1 director reads. They are kept at 0 on purpose: the Arrival environment must not
 * move with the cursor. A later chapter that wants camera parallax would set them again (in state/useEnvironment.ts).
 */
export const pointer = { x: 0, y: 0, rawX: 0, rawY: 0, active: false };
export const stats = { fps: 0, calls: 0, triangles: 0 };

export const useExperience = create<ExperienceState>((set) => ({
    from: "arrival",
    to: "arrival",
    quality: "high",
    reducedMotion: false,
    debug: false,
    notice: null,
    intro: "boot",
    introKind: null,
    loadState: "loading",
    loadProgress: 0,
    loadedBytes: 0,
    totalBytes: 0,
    optionalFailed: false,
    soundOn: false,
    audioAvailable: true,
    clockHold: true,
    introSkipped: false,
    goTo: (id, instant = false) =>
        set((s) => {
            if (id === s.to) return s;
            if (!isChapterReady(id)) {
                return { notice: { id: ++noticeCount, text: `${chapterById[id].label} is not open yet. You are staying on ${chapterById[s.to].label}.` } };
            }
            const snap = instant || s.reducedMotion;
            transition.progress = snap ? 1 : 0;
            return { from: snap ? id : s.to, to: id };
        }),
    settle: () => set((s) => ({ from: s.to })),
    announce: (text) => set({ notice: { id: ++noticeCount, text } }),
    dismissNotice: () => set({ notice: null }),
    // Reaching the reveal or the end always lets Arrival's clock run, whichever path got there.
    setIntro: (phase) => set(phase === "reveal" || phase === "done" ? { intro: phase, clockHold: false } : { intro: phase }),
    releaseClock: () => set({ clockHold: false }),
    setSound: (on) => set({ soundOn: on }),
    reportSceneFailure: () => set({ loadState: "failed" }),
}));

/** 0..1 visibility of a chapter during a transition. */
export function chapterWeight(id: ChapterId): number {
    const { from, to } = useExperience.getState();
    if (id === to) return from === to ? 1 : transition.progress;
    if (id === from) return 1 - transition.progress;
    return 0;
}
