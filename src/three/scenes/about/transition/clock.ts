import type { ChapterId } from "@/config/chapters";
import { transition, useExperience } from "@/state/experience";
import { reviewParams } from "@/three/scenes/arrival/review";

/**
 * The transition clock as About's layers and panel read it. The SceneDirector is its only writer (state `transition.elapsed`, advanced by
 * each rendered frame's delta capped at 1/30 s; 4C: while Arrival to About's score plays, it follows the score's audio clock, and a skip
 * hurries it); this only names the running direction.
 */
export type AboutDirection = "in" | "out" | null;

/** `other`: the chapter About is coming from or going to. S5: only with Arrival does the storyboard play. */
export function aboutTransition(): { direction: AboutDirection; other: ChapterId; elapsed: number; duration: number; reduced: boolean } {
    const { from, to, reducedMotion } = useExperience.getState();
    let direction: AboutDirection = null;
    if (from !== to && to === "about") direction = "in";
    else if (from !== to && from === "about") direction = "out";
    return { direction, other: direction === "in" ? from : to, elapsed: transition.elapsed, duration: transition.duration, reduced: reducedMotion };
}

declare global {
    interface Window {
        /** Review builds only: the transition clock, read by the panel-sync and hidden-tab tests. */
        __chapterTransition?: typeof transition;
    }
}

if (typeof window !== "undefined" && reviewParams()) window.__chapterTransition = transition;
