import { create } from "zustand";
import { chapterById, isChapterReady, type ChapterId } from "@/config/chapters";

export type Quality = "high" | "medium" | "low";

/** A short message for the visitor (an unfinished chapter was chosen, the resume file is missing). `id` changes with every message so the same text can be shown twice. */
export interface Notice {
    id: number;
    text: string;
}

interface ExperienceState {
    from: ChapterId;
    to: ChapterId;
    quality: Quality;
    reducedMotion: boolean;
    debug: boolean;
    notice: Notice | null;
    goTo: (id: ChapterId, instant?: boolean) => void;
    settle: () => void;
    announce: (text: string) => void;
    dismissNotice: () => void;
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
}));

/** 0..1 visibility of a chapter during a transition. */
export function chapterWeight(id: ChapterId): number {
    const { from, to } = useExperience.getState();
    if (id === to) return from === to ? 1 : transition.progress;
    if (id === from) return 1 - transition.progress;
    return 0;
}
