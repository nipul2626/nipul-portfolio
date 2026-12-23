import { DESIGN } from "@/config/arrival";
import { STAR } from "@/config/projects";
import type { ProjectsMode } from "@/config/projectWorlds";

/**
 * Projects: how the world sits on the screen. The world keeps one size (design px, the star in one place); each composition chooses which
 * window of it is seen. `wide` is the reference's frame; portrait screens get a taller window round the star with its own planet places.
 */
export interface ProjectsLayout {
    mode: ProjectsMode;
    /** Window (CSS px). */
    w: number;
    h: number;
    /** CSS px per design px. */
    s: number;
    /** The window's centre in design px: also the point everything far away runs together in. */
    cx: number;
    cy: number;
}

/** The portrait window: its size in design px, and how far the star stands above its centre. */
const TALL = { w: 560, h: 1180, below: 176 } as const;

export function projectsLayout(w: number, h: number): ProjectsLayout {
    if (w / Math.max(1, h) < 1) {
        const s = Math.max(w / TALL.w, h / TALL.h);
        return { mode: "tall", w, h, s: Math.min(s, w / 430), cx: STAR.x, cy: STAR.y + TALL.below };
    }
    return { mode: "wide", w, h, s: Math.min(w / DESIGN.width, h / DESIGN.height), cx: DESIGN.width / 2, cy: DESIGN.height / 2 };
}
