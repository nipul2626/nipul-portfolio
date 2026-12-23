/**
 * About to Skills (S5): About's whole universe falls together and becomes the black hole. Every time of the transformation is here, in
 * seconds of its own clock (state/experience.ts `transition.elapsed`); nothing else in the code holds a moment of it.
 *
 *    0.0 -  2.6  A  disturbance      motes and stars drift inward, the nebula's filaments turn, the portrait's edge leans toward the centre
 *    1.9 -  9.6  B  disintegration   portrait, words, sky and terrain come apart where they stand and leave, matter by matter; the nebula
 *                                    winds round the centre and is the last to go (12.6)
 *    3.8 - 11.0  C  the Earth        breaks into pieces of its own surface: some are caught in orbit, others fall straight into the dark
 *    0.0 - 12.6  D  acceleration     the pull grows on one curve (`pull`); falls get shorter, paths tighter, streams denser
 *    7.4 - 12.6  E  the hole         a dark place where the matter meets, then a shadow, then the disc turning about it
 *   10.4 - 13.8  F  photon sphere    first points of light, then an arc that runs round until the ring closes
 *   12.4 - 18.4  G  Skills           the technologies come out of the disc; labels, then the words
 *
 * The clock ends at `seconds`; the last words finish arriving just after it, on Skills' own time, without a seam.
 */
export const ABOUT_TO_SKILLS = {
    seconds: 18,

    /** D: how strongly everything is drawn, 0..1: slow at first, then steep (a power of the time between start and full). */
    pull: { from: 0, full: 12.0, power: 2.2 },

    /**
     * A: what moves before anything breaks, in design px. `lean`: how far the portrait and the sky's points lean toward the centre by the end
     * of the disturbance and by the time they leave. `nebula`: how far out the light that has reached the centre began, by the time the last
     * clouds go (it grows as a power of the clock), and how tightly their filaments wind round it.
     */
    lean: { until: 2.6, near: 5, late: 26 },
    nebula: { reach: 1100, power: 2.4, wind: 1.5 },

    /** B, C: when each layer comes apart [first patch, last patch]. */
    windows: {
        dust: [0.5, 6.0],
        stars: [1.2, 9.0],
        nearClouds: [4.4, 12.6],
        farClouds: [4.8, 12.6],
        portrait: [1.9, 9.5],
        asteroids: [3.2, 7.0],
        distant: [3.4, 8.2],
        planet: [3.8, 9.6],
        mid: [4.2, 9.0],
        near: [4.8, 9.6],
        hero: [4.8, 9.0],
    },
    /** The words, block by block; each block goes from the side nearest the centre outward. */
    text: {
        index: [1.9, 2.9],
        heading: [2.1, 4.2],
        intro: [2.7, 5.2],
        interests: [3.5, 5.8],
        education: [4.0, 7.0],
        highlights: [5.0, 7.8],
    },
    /** Width of a word's edge while it comes apart (s). */
    textEdge: 0.45,

    /**
     * A particle's fall into the dark: seconds from leaving to vanishing for the first ones and for the last (stage D), how tightly the paths
     * wind (rad per e-fold of the radius), and how strongly they gather into streams. All of them are gone at `gone`.
     */
    fall: { early: 6.2, late: 2.7, wind: 1.3, gather: 0.85, gone: 12.9 },
    /**
     * The other path: matter that is caught. It takes `early` to `late` s to reach its orbit, first wide (`wide` times its final radius), and
     * drifts inward while the disc settles (`settle`). Once the disc's own light is up, it hands over to it (`handOver`).
     * Radii are in shadow radii.
     */
    orbit: { early: 6.0, late: 3.0, inner: 1.12, outer: 3.3, wide: 2.3, settle: [8.6, 14.0], handOver: [11.2, 15.8], share: 0.42 },
    /** Orbital time runs this much faster while the disc feeds, and eases to Skills' own pace. */
    spin: { boost: 5.5, from: 9.0, to: 14.4 },

    /** C: the Earth's pieces: their size (design px), and how long one stays whole after it has torn off (share of its fall). */
    shards: { size: 21, whole: 0.72 },

    /** D: falling matter draws together into streams, and near the hole it keeps to the disc's plane. */
    streams: [2.0, 8.5],
    plane: [6.5, 10.5],

    /** E: the hole: its shadow, then the disc's own light. */
    shadow: [7.5, 12.8],
    disc: [9.2, 14.2],
    /** The disc's plane: it begins as a loose whirl facing us and tips to Skills' own tilt, its far half rising over the shadow. */
    tilt: { from: 0.42, at: [7.0, 13.2] },
    /** F: the ring of light. */
    ring: [10.3, 13.9],
    /** G: the far field and its streams, then dust; Skills' entrance clock reads 0 at `entrance` (its bodies come 1.9 s after that). */
    field: [8.4, 16.2],
    dust: [13.0, 16.4],
    entrance: 10.9,
    interface: 13.0,
    /** Skills' picture is drawn from here on, and covers the frame (it is then all there is) over `cover`. */
    draw: 6.9,
    cover: [13.0, 14.6],
    /** The hole is stable: About offers it, Skills takes it. */
    offer: 14.4,

    /** The world is carried a little toward the hole while it falls. */
    push: 1.06,

    /** How much matter there is. */
    matter: {
        ridges: { high: 78_000, medium: 50_000, low: 26_000 },
        planet: { high: 34_000, medium: 22_000, low: 12_000 },
        clouds: { high: [208, 117], medium: [168, 94], low: [120, 68] },
        text: { high: 44_000, medium: 30_000, low: 16_000 },
    },

    /** Other ways in and out of Skills: a cross-fade while its own entrance plays (from Arrival), or while the other chapter returns. */
    fade: 1.6,
} as const;

export type CollapseLayer = keyof typeof ABOUT_TO_SKILLS.windows;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smoothPart = (t: number, [a, b]: readonly [number, number] | readonly number[]) => {
    const x = clamp01((t - a) / (b - a));
    return x * x * (3 - 2 * x);
};

/** D: the pull at time t. */
export function pullAt(t: number) {
    const P = ABOUT_TO_SKILLS.pull;
    return Math.pow(clamp01((t - P.from) / (P.full - P.from)), P.power);
}

/** The disc's orbital time at transition time t: 1 + boost times real time until `from`, easing evenly to real time at `to`. */
export function orbitalTime(t: number) {
    const { boost: B, from: a, to: b } = ABOUT_TO_SKILLS.spin;
    if (t <= a) return t * (1 + B);
    const x = Math.min(t, b) - a;
    return t + B * (a + x - (x * x) / (2 * (b - a)));
}
