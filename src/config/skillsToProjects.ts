/**
 * Skills to Projects: the black hole takes everything Skills is made of, opens, and becomes the way into the Planetary Archive. Every time
 * of the journey is here, in seconds of its own clock (state/experience.ts `transition.elapsed`); nothing else in the code holds a moment
 * of it. The storyboard's shares are kept; the whole is a little longer than suggested, so that the score has eleven whole bars.
 *
 *    0.0 -  2.6  acceleration      the disc turns faster, the photon sphere brightens, dust and streams begin to be drawn in
 *    2.3 -  6.6  collapse          every technology, label and word comes apart into grains that spiral into the hole, the farthest last
 *    5.2 -  9.4  expansion         the shadow grows, the ring of light round it with it; the disc turns to face us
 *    9.0 - 12.9  portal            the dark inside gains depth: filaments wind into it, lit from a far end where the new star already burns
 *   12.4 - 15.6  traversal         through it: the mouth passes behind us, the walls stream by, the far opening grows to everything there is
 *   15.0 - 18.2  new universe      the neutron star ahead, its light spreading outward through the nebula
 *   17.4 - 20.9  reveal            world after world is reached by that light; rings gather, crystals grow, the belt forms
 *   20.4 - 22.0  established       the eye comes to rest at the page's own view; the words arrive
 *
 * It is one place and one movement: the same star seen from the far end of the passage is the star of the page, and at the end every value
 * is the page's own (`eye.back` 0), so nothing is exchanged and nothing jumps.
 */
import type { WorldId } from "./projectWorlds";

export const SKILLS_TO_PROJECTS = {
    seconds: 22,
    /** The other ways in and out of Projects: a cross-fade. */
    fade: 1.6,

    /* ---------- Skills, leaving (three/scenes/skills/departure.ts) ---------- */
    /** The disc's orbital time runs up to this much faster, reached between these moments. */
    spin: { boost: 7, at: [0.2, 7.0] },
    /** The photon sphere's extra light. */
    flare: { at: [0.3, 8.4], light: 1.7 },
    /** Loose matter (dust, the ring's grains, the streams) is drawn in. */
    drain: [0.7, 7.4],
    /** The beam to the chosen technology lets go. */
    beam: [0.6, 2.2],
    /** Each technology comes apart: the first and the last begin, how long one takes; the category labels; the orbits' lines. */
    bodies: { from: 2.3, to: 5.0, lasts: 1.15 },
    labels: { from: 2.6, to: 4.3, lasts: 0.9 },
    lanes: [2.4, 5.2],
    /** The words, block by block, each from its side nearest the hole outward. */
    words: { panel: [2.5, 4.6], intro: [2.7, 4.4], views: [3.0, 4.8], next: [2.4, 3.3] },
    textEdge: 0.4,
    /** A grain's fall: seconds for the first and for the last, and how tightly its path winds. */
    fall: { early: 2.7, late: 1.7, wind: 1.55 },
    /** The hole: how much its shadow grows in place, how the disc turns to face us, and its lean. */
    shadow: { at: [5.0, 9.6], to: 1.9 },
    face: { at: [4.8, 9.6], inc: 0.34, roll: -0.05 },
    /** Then it comes toward us: its scale, from here to the moment its mouth has left the frame. */
    approach: { at: [8.2, 15.0], to: 9.5, power: 2.6 },
    /** The disc gives way to what is inside it. */
    yields: { at: [9.6, 13.6], to: 0.5 },
    /** Skills' own sky dims as we go in. */
    sky: [8.6, 12.4],

    /* ---------- The passage (three/scenes/projects/passage.ts) ---------- */
    /** Projects' picture is drawn from here, inside the shadow only, and is all there is from `alone` on. */
    open: [8.8, 11.4],
    alone: 14.9,
    /** The walls: their light, and how far along the passage we are (its length in tunnel radii; `end`: the last of it passes). */
    walls: { light: [9.0, 11.6], length: 46, from: 9.4, end: 15.7, power: 1.75 },

    /* ---------- Projects, arriving (three/scenes/projects/arrival.ts) ---------- */
    /** How far behind its final place the eye is (distances to the star): at the passage's start, its end, and home. */
    eye: { far: 15, from: 9.0, out: 15.6, near: 3.1, home: 20.6, side: 70 },
    /** The star's light reaches outward through the nebula. */
    light: { at: [12.6, 18.4], reach: 1900 },
    /** The star itself: seen first as a point, then in its strength. */
    star: [9.4, 13.4],
    stars: [13.6, 17.4],
    /** Every world is there, dark, until the star's light reaches it: when, in the order of its distance. */
    worlds: {
        "planet-05": 17.0,
        "planet-04": 17.35,
        "planet-01": 17.8,
        "planet-03": 18.25,
        "planet-06": 18.5,
        "planet-02": 18.9,
    } satisfies Record<WorldId, number>,
    worldLasts: 1.7,
    /** Rings gather this long after their world is lit, over so many seconds. */
    rings: { after: 0.35, lasts: 1.9 },
    crystals: [18.5, 20.6],
    orbits: [17.6, 20.4],
    belt: [17.9, 20.8],
    /** The nearest rocks come into the frame from its corners. */
    near: [18.2, 21.0],
    wind: [15.4, 18.6],
    dust: [15.0, 18.6],
    /** The words. */
    interface: 20.4,
    calm: [19.6, 21.6],

    /** Grains for everything that comes apart. */
    matter: { high: 62_000, medium: 40_000, low: 20_000 },
} as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** 0 before the span, 1 after it, smooth between. */
export const partOf = (t: number, [a, b]: readonly [number, number] | readonly number[]) => {
    const x = clamp01((t - a) / (b - a));
    return x * x * (3 - 2 * x);
};
