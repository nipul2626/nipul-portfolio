import type { Quality } from "@/state/experience";

/**
 * Projects: the numbers of the chapter's place, apart from its worlds (projectWorlds.ts) and the journey there (skillsToProjects.ts).
 * Positions and sizes are design px of the 1376 x 768 frame, y down; times are seconds.
 */
export const PROJECTS_TEXT = {
    index: "04",
    heading: "Projects",
    lede: "The Planetary Archive",
    next: "Scroll to contact",
} as const;

/** The neutron star: where it stands (both compositions), and the radius of its white heart. */
export const STAR = { x: 750, y: 344, r: 50 } as const;

/** The nebula's maps cover this window (design px); beyond it they are mirrored. */
export const NEBULA = {
    x: -172,
    y: -100,
    w: 1720,
    h: 968,
    /** Light of the strands and of the gas between them. */
    strands: 0.66,
    gas: 0.4,
    /** How far the gas moves along its own currents before it is renewed (design px), and in how many seconds. */
    flow: { reach: 15, seconds: 17 },
} as const;

/** The asteroid belt: an ellipse round the star, thickest where it passes in front (lower right), and ending before the words at the foot of the page. */
export const BELT = {
    rx: 716,
    ry: 404,
    roll: -0.01,
    /** Seconds for a turn. */
    period: 1500,
    /** Directions between which there are rocks (rad, clockwise from the right), and how softly it ends. */
    from: -0.32,
    to: 1.32,
    soft: 0.22,
    rocks: { high: 460, medium: 320, low: 160 } satisfies Record<Quality, number>,
} as const;

export const PROJECTS_SCENE = {
    dust: { high: 26000, medium: 17000, low: 8000 } satisfies Record<Quality, number>,
    maxPixels: { high: 3_000_000, medium: 1_900_000, low: 1_100_000 } satisfies Record<Quality, number>,
    /** Edge smoothing of the rocks and crystals. */
    samples: { high: 4, medium: 4, low: 0 } satisfies Record<Quality, number>,
    /** Size of the surface maps. */
    maps: { high: 1, medium: 0.75, low: 0.5 } satisfies Record<Quality, number>,
    maxStep: 1 / 20,
    /** The pointer: how far round it the gas gives way (design px), how much, and how quickly it answers and settles (1/s). */
    pointer: { reach: 118, push: 20, rise: 3.2, settle: 1.6, follow: 7 },
    /** The entrance from anywhere but Skills: the cross-fade, then the words. */
    entrance: { interface: 0.7 },
    /** Seconds the entrance waits for the world at most. */
    warmWait: 12,
} as const;

/** `?projectsPreview=1`, only in development builds or a build made with NEXT_PUBLIC_ARRIVAL_REVIEW=1: see state/projectsPreview.ts. */
export function projectsPreview(): boolean {
    if (typeof window === "undefined") return false;
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_ARRIVAL_REVIEW !== "1") return false;
    return new URLSearchParams(window.location.search).get("projectsPreview") === "1";
}
