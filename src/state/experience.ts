import { create } from "zustand";
import type { ChapterId } from "@/config/chapters";

export type Quality = "high" | "medium" | "low";

interface ExperienceState {
  from: ChapterId;
  to: ChapterId;
  quality: Quality;
  reducedMotion: boolean;
  debug: boolean;
  goTo: (id: ChapterId, instant?: boolean) => void;
  settle: () => void;
}

// Per-frame values live outside React state so they never trigger re-renders.
export const transition = { progress: 1 };
export const pointer = { x: 0, y: 0 };
export const stats = { fps: 0, calls: 0, triangles: 0 };

export const useExperience = create<ExperienceState>((set) => ({
  from: "arrival",
  to: "arrival",
  quality: "high",
  reducedMotion: false,
  debug: false,
  goTo: (id, instant = false) =>
    set((s) => {
      if (id === s.to) return s;
      const snap = instant || s.reducedMotion;
      transition.progress = snap ? 1 : 0;
      return { from: snap ? id : s.to, to: id };
    }),
  settle: () => set((s) => ({ from: s.to })),
}));

/** 0..1 visibility of a chapter during a transition. */
export function chapterWeight(id: ChapterId): number {
  const { from, to } = useExperience.getState();
  if (id === to) return from === to ? 1 : transition.progress;
  if (id === from) return 1 - transition.progress;
  return 0;
}
