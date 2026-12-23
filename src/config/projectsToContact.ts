/**
 * Projects to Contact, "The Astronaut's Return": one long movement backwards. The eye that has been standing among the worlds draws away
 * from them until the whole archive is one small galaxy in a much larger sky, and on its way back it comes past the astronaut. Every time
 * of the journey is here, in seconds of its own clock (state/experience.ts `transition.elapsed`); the score (config/soundtrack.ts) is
 * written to the same moments and has the same length.
 *
 *    0.0 -  1.2  the page        Projects as it stands; its words go
 *    0.6 -  5.0  pulling away    worlds, orbits and nebula draw together; the great world in the foreground sinks out of the frame
 *    3.2 -  8.4  the universe    green and violet light stand round it; the archive's nebula has become a spiral galaxy
 *    7.6 - 11.0  the astronaut   comes into the frame from its right edge, close and dark at first, seen from behind
 *   12.0         the revelation  all of them is in view: the score's one high note
 *   14.2 - 18.0  Contact         the menu and the words; everything comes to rest
 *
 * There is one eye and one line it moves along (`distance`): what is far shrinks slowly, what is near passes quickly, and at the end every
 * value is the page's own, so nothing is exchanged and nothing jumps.
 */
export const PROJECTS_TO_CONTACT = {
    seconds: 18,
    /** The other ways in and out of Contact: a cross-fade. */
    fade: 1.6,
    /** How far the eye still has to go (distances to the star) at these moments; the way between them is smooth. */
    distance: [
        [0.4, 3.2], [2, 2.86], [4, 1.9], [6, 0.98], [8, 0.46], [9.5, 0.25], [11, 0.12], [12.5, 0.045], [14.5, 0.008], [16.5, 0],
    ] as readonly (readonly [number, number])[],
    /** The archive's own light: nebula and star give way to the galaxy they are the heart of. */
    nebula: [4.2, 8.6],
    star: [4.6, 9.0],
    galaxy: [3.0, 8.2],
    /** Its fine things: wind, dust, orbits, belt. */
    fine: [1.6, 6.4],
    orbits: [3.6, 9.6],
    belt: [2.4, 6.6],
    near: [0.5, 2.5],
    /** The worlds draw together a little more than distance alone would have it, and stand where Contact has them. */
    worlds: [2.6, 11.0],
    /** The larger sky. */
    sky: [1.8, 8.2],
    /** While it opens it is brighter than it will rest. */
    swell: { in: [3.6, 7.0], out: [10.5, 14.5], light: 0.45 },
    stars: [1.0, 6.0],
    motes: [2.4, 8.0],
    limb: [5.0, 9.5],
    /** The light on the astronaut: a dark shape first, then all of them. */
    astronaut: [7.4, 12.2],
    /** The menu and the words of Contact. */
    interface: 14.2,
    calm: [13.6, 15.8],
    /** The archive's own darkened places behind its words. */
    release: [0.2, 1.6],
} as const;

const D = PROJECTS_TO_CONTACT.distance;

/** Slopes of a curve through the points above that never overshoots them (Fritsch and Carlson). */
const slopes = (() => {
    const n = D.length;
    const step = Array.from({ length: n - 1 }, (_, i) => (D[i + 1][1] - D[i][1]) / (D[i + 1][0] - D[i][0]));
    return D.map((_, i) => {
        if (i === 0 || i === n - 1 || step[i - 1] * step[i] <= 0) return 0;
        const a = D[i][0] - D[i - 1][0];
        const b = D[i + 1][0] - D[i][0];
        return (3 * (a + b)) / ((2 * b + a) / step[i - 1] + (b + 2 * a) / step[i]);
    });
})();

/** How far the eye is from its final place at moment `t`. */
export function distanceAt(t: number): number {
    if (t <= D[0][0]) return D[0][1];
    const last = D.length - 1;
    if (t >= D[last][0]) return D[last][1];
    let i = 0;
    while (t > D[i + 1][0]) i++;
    const h = D[i + 1][0] - D[i][0];
    const x = (t - D[i][0]) / h;
    const y = x * x;
    const z = y * x;
    return D[i][1] * (2 * z - 3 * y + 1) + slopes[i] * h * (z - 2 * y + x) + D[i + 1][1] * (3 * y - 2 * z) + slopes[i + 1] * h * (z - y);
}
