import type { Quality } from "@/state/experience";

/**
 * Skills: every number of the chapter's world. Positions and sizes are design px of the 1376 x 768 frame, relative to the black hole's
 * centre, y down (as Arrival and About place things); times are seconds; angles are radians, 0 to the right, clockwise on screen.
 */

/** The three compositions. `wide`: the reference. `split`: tablets on their side and sideways phones. `stacked`: portrait screens. */
export type SkillsMode = "wide" | "split" | "stacked";

export interface EllipseSpec {
    rx: number;
    ry: number;
    /** Tilt of the orbit's long axis on screen. */
    roll: number;
    /** Body radius on this orbit. */
    size: number;
    /** Seconds for one revolution. All orbits turn the same way; outer ones are slower, as orbits are. */
    period: number;
}

/** The main orbit carries the view in focus; the two outer orbits carry everything else, grouped by category. */
export const ORBITS: Record<SkillsMode, { main: EllipseSpec; lanes: readonly [EllipseSpec, EllipseSpec] }> = {
    wide: {
        main: { rx: 276, ry: 204, roll: -0.05, size: 45, period: 230 },
        lanes: [
            { rx: 347, ry: 274, roll: -0.02, size: 12, period: 330 },
            { rx: 389, ry: 311, roll: 0.02, size: 12, period: 430 },
        ],
    },
    split: {
        main: { rx: 276, ry: 212, roll: -0.05, size: 46, period: 230 },
        lanes: [
            { rx: 347, ry: 284, roll: -0.02, size: 12, period: 330 },
            { rx: 389, ry: 322, roll: 0.02, size: 12, period: 430 },
        ],
    },
    stacked: {
        main: { rx: 282, ry: 262, roll: -0.04, size: 50, period: 230 },
        lanes: [
            { rx: 352, ry: 352, roll: -0.02, size: 9, period: 330 },
            { rx: 392, ry: 398, roll: 0.02, size: 9, period: 430 },
        ],
    },
};

export const SKILLS = {
    /** The hole at rest in the 1376 x 768 frame, its shadow radius, and the disc: inclination (0 = face on) and roll. */
    hole: { x: 684, y: 378, depth: 900, shadow: 84, inc: 1.33, roll: -0.2, lens: 1.15 },
    /** Orbital time of the disc per second. */
    tauRate: 1,
    /** Body scale at the back (top) and the front (bottom) of an orbit. */
    depthScale: [0.93, 1.07] as const,
    selectedScale: 1.08,
    /** Distances along the outer orbits (design px): between bodies, around a category label, between categories. Label size. */
    lane: { step: 43, labelGap: 26, groupGap: 40, labelSize: 9.6 },
    /** A body changing orbit: how long, and the delay between one body and the next. */
    travel: { seconds: 1.9, stagger: 0.07 },
    /** While a body is hovered the orbits slow to this share of their speed (they never stop). */
    hoverSlow: 0.4,
    /** Response rates (1/s): hover in and out, selection in and out, the orbits' slowing. */
    ease: { hoverIn: 7, hoverOut: 3.2, selectIn: 3.4, selectOut: 2.6, slow: 2.5 },
    /** The selection wave: seconds. */
    pulse: 2.2,
    /** The entrance: start and length of each part (s after the world is ready). */
    entrance: {
        field: [0.0, 3.4],
        hole: [0.2, 2.6],
        disc: [0.8, 3.6],
        dust: [2.0, 3.0],
        bodies: [1.9, 2.4],
        bodyStagger: 0.1,
        lanes: [3.0, 2.6],
        labels: [4.0, 1.8],
        /** The interface starts to arrive here (app/skills.css has its own delays from then on). */
        interface: 1.2,
        end: 7.5,
    },
    entranceReduced: 0.6,
    maxStep: 1 / 20,
    /** Seconds the entrance waits for the shaders at most. */
    warmWait: 12,
    points: {
        disc: { high: 30000, medium: 20000, low: 10000 },
        sphere: { high: 11000, medium: 7000, low: 3600 },
        ring: { high: 17000, medium: 11000, low: 5500 },
        streams: { high: 26000, medium: 17000, low: 8000 },
        dust: { high: 5200, medium: 3400, low: 1800 },
        beam: { high: 1500, medium: 1000, low: 600 },
    } satisfies Record<string, Record<Quality, number>>,
    rocks: { high: 9, medium: 9, low: 6 } satisfies Record<Quality, number>,
    /** The picture is drawn at most this many pixels, then shown at the screen's size. */
    maxPixels: { high: 3_000_000, medium: 1_900_000, low: 1_100_000 } satisfies Record<Quality, number>,
    /** Height of the background field's picture as a share of the main picture. */
    fieldScale: { high: 0.6, medium: 0.5, low: 0.42 } satisfies Record<Quality, number>,
} as const;

/** `?skillsPreview=1`, only in development builds or a build made with NEXT_PUBLIC_ARRIVAL_REVIEW=1: see state/skillsPreview.ts. */
export function skillsPreview(): boolean {
    if (typeof window === "undefined") return false;
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_ARRIVAL_REVIEW !== "1") return false;
    return new URLSearchParams(window.location.search).get("skillsPreview") === "1";
}

export const SKILLS_TEXT = {
    index: "03",
    heading: "Skills",
    intro: "The technologies and tools I use to design, build and scale real-world solutions.",
    overview: "Overview",
    explore: "Explore by field",
    select: "Select a technology",
    used: "How I've used it",
    fits: "Where it fits",
    projects: "Seen in",
    next: "Scroll to projects",
} as const;
