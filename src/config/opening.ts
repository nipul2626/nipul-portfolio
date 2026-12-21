/**
 * Phase 3: the opening (boot screen, loading, reveal). All of its numbers and words live here.
 *
 * 3A built the boot screen, the loading measurement and a plain cross-fade onto Arrival. 3B is the cinematic: one continuous journey in which
 * the boot screen itself dissolves into the matter around a black hole, is pulled in with it, and arrives in Arrival. Times are seconds after
 * ENTER. The 3B rework (approved 2026-12-21) moved the reveal to 14.0 s (R1); 3C's climax moves with it, to bar 8 at 120 BPM (R2).
 */
import { ASSETS } from "./arrival";

/** Every Arrival file, with its exact size on disk in bytes (from the Phase 3 audit) and whether Arrival can be shown without it. */
export interface TrackedFile {
    path: string;
    bytes: number;
    essential: boolean;
}

export const ARRIVAL_FILES: readonly TrackedFile[] = [
    { path: ASSETS.planet.day, bytes: 6_273_669, essential: true },
    { path: ASSETS.planet.night, bytes: 2_562_828, essential: true },
    { path: ASSETS.planet.pack, bytes: 14_598_751, essential: true },
    { path: ASSETS.planet.net, bytes: 633_760, essential: true },
    { path: ASSETS.terrain.colour, bytes: 4_541_215, essential: true },
    { path: ASSETS.terrain.depth, bytes: 629_988, essential: true },
    { path: ASSETS.astronaut.glb, bytes: 10_078_796, essential: true },
    { path: ASSETS.astronaut.pose, bytes: 829, essential: true },
    // Optional: the stars file (read by the stars and by the effects) and the floating rocks.
    { path: ASSETS.stars, bytes: 123_051, essential: false },
    { path: ASSETS.floaters.glb, bytes: 245_196, essential: false },
    { path: ASSETS.floaters.diffuse, bytes: 2_216_124, essential: false },
    { path: ASSETS.floaters.normal, bytes: 2_543_403, essential: false },
    { path: ASSETS.floaters.arm, bytes: 2_166_964, essential: false },
];

export const OPENING = {
    /** The boot screen stays up at least this long, even when everything is cached (storyboard stage 01). */
    minBootSeconds: 0.8,
    /** D8: after this long without being ready, show how many megabytes have arrived. */
    slowSeconds: 12,
    /** D8: after this long, offer ENTER NOW (skip the opening; Arrival fades in when its essential files are ready). */
    enterNowSeconds: 25,
    /** At ready, the line takes this long to fill to 100% (its CSS transition), then stays full for `readyPauseSeconds` before ENTER. */
    readyFillSeconds: 0.5,
    readyPauseSeconds: 0.8,
    /** Once the planet is drawn, wait at most this long for the effects to report ready (a device without float targets never does). */
    effectsWaitSeconds: 1.5,
    /** The plain cross-fade from the boot screen onto Arrival (D3, ENTER NOW, failures), and the reveal after a skip (D2). */
    revealSeconds: 1.2,
    /** When the reveal starts (Arrival's clock is released), per kind. Full: 14.0 s (R1). Short: the return visit's 2.4 s. */
    playSeconds: { full: 14.0, short: 2.4, reduced: 0, direct: 0 },
    /** How long the reveal lasts before the page is done (hero-in), per kind. Full: Reveal 14.0 to 15.0 s, then Loaded. */
    revealFor: { full: 1.0, short: 0.8, reduced: 1.2, direct: 1.2 },
    /** After SKIP INTRO or Escape: the opening's own layers fade over this long, inside the 1.2 s reveal. */
    skipFadeSeconds: 0.6,
    /**
     * The cinematic's stage map (seconds after ENTER). Every visual in scenes/opening, and the fading of the boot screen's own elements, is a
     * function of these and of the opening's one clock (timeline.ts).
     *  - dissolve: each boot element hands over to its own particles (`handoff` seconds of cross-fade, ending at its release window's start),
     *    which then leave in the order of `release`: the 100% line first, the letters last, from the centre of NR outward.
     *  - birth: the black hole forms at the centre of NR and grows to its size; the letters fall into it or into its inner orbits.
     *  - form: the matter settles into filaments and knots orbiting the hole on a disc seen at `inclination[0]` degrees.
     *  - enter: the viewer is pulled in. The hole grows to fill the frame by `horizon`, the disc tilts toward face-on, its matter falls inward
     *    and turns faster.
     *  - journey: inside the horizon the same matter becomes the passage toward the sunrise; Arrival appears in the flare as a copy of its
     *    held frame (scenes/opening/world.ts), approaches, and emerges region by region while the matter settles into its nebula.
     *  - arrivalVisible: the handoff to the live Arrival, pixel for pixel, at the reveal.
     */
    stages: {
        full: {
            enterRowOut: [0.0, 0.3],
            handoff: 0.3,
            release: {
                line: [0.3, 0.8],
                headphones: [0.4, 0.95],
                initializing: [0.5, 1.1],
                brackets: [0.75, 1.45],
                letters: [1.0, 1.9],
            },
            /** How long a particle takes from its place on the boot screen into its orbit (s, shortest and longest). */
            travel: [1.1, 2.1],
            birth: [1.0, 2.6],
            form: [1.0, 4.8],
            enter: [4.8, 10.0],
            horizon: 10.0,
            journey: {
                /** The matter comes back inside the horizon as the passage: a helix of the same particles streaming toward a vanishing point. */
                tunnelIn: [10.0, 10.5],
                /** The vanishing point moves from the hole's centre to the sunrise. */
                drift: [10.1, 11.4],
                /** Speed along the passage (depth units per second) at these times; smooth in between. */
                speed: [[10.0, 0.2], [10.6, 1.6], [11.4, 1.0], [12.6, 0.15], [14.0, 0.05]],
                /** The flare at the vanishing point: grows, peaks, and shrinks into the real sunrise. */
                flare: [10.4, 11.3, 13.6],
                /**
                 * The way out (portal): a round mouth at the end of the passage opens in the flare (first two times), with the world seen
                 * through it while the world grows from `scale[2]` to full size (`scale`); then the mouth sweeps outward past the screen's
                 * edges as the viewer comes out into the world (last two times).
                 */
                portal: [11.0, 11.6, 13.2, 13.7],
                scale: [11.0, 13.2, 0.22],
                /** Arrival emerges: highlights first (Earth's limb, its atmosphere and the sunrise), then every tone. */
                tones: [11.1, 13.0],
                /** Then each region in its turn: its tones and its share of the effects' light (the nebula last). */
                terrain: [12.0, 12.9],
                /** The sunrise's glow, under the flare as it shrinks into it. */
                sunGlow: [12.7, 13.5],
                astronaut: [12.6, 13.3],
                nebula: [13.0, 14.0],
                /** The matter leaves the passage and settles into the nebula (each particle within this window, taking `settleFor`). */
                settle: [11.4, 12.6],
                settleFor: 1.0,
                /** The settled matter hands its light to the real nebula as it appears (the same window), so the light is never doubled. */
                matterOut: [13.0, 14.0],
                /** From here the held Arrival frame is copied every frame (drawn hidden under the opening), so the handoff is exact. */
                liveFrom: 12.5,
            },
            /** The handoff: Arrival is drawn again, the opening's world layer stops, and the clock is released (playSeconds). */
            arrivalVisible: 14.0,
        },
        /** The return visit (D1): the same matter and journey, shortened. The boot screen streams straight into the passage. */
        short: {
            handoff: 0.2,
            release: {
                line: [0.1, 0.3],
                headphones: [0.12, 0.32],
                initializing: [0.14, 0.34],
                brackets: [0.2, 0.4],
                letters: [0.22, 0.45],
            },
            travel: [0.5, 0.9],
            horizon: 0,
            journey: {
                tunnelIn: [0.0, 0.2],
                drift: [0.1, 0.8],
                speed: [[0.0, 0.3], [0.4, 1.8], [1.0, 1.2], [1.8, 0.15], [2.4, 0.05]],
                flare: [0.4, 0.95, 2.1],
                portal: [0.8, 1.1, 1.8, 2.2],
                scale: [0.8, 1.8, 0.35],
                tones: [0.85, 1.7],
                terrain: [1.2, 1.8],
                sunGlow: [1.5, 2.0],
                astronaut: [1.45, 2.0],
                nebula: [1.75, 2.35],
                settle: [1.0, 1.5],
                settleFor: 0.4,
                matterOut: [1.75, 2.35],
                liveFrom: 1.6,
            },
            arrivalVisible: 2.4,
        },
    },
    /**
     * The matter field (scenes/opening/matter.ts): one set of particles, each with one path from its pixel on the boot screen to its orbit
     * and on. Distances are in "field pixels": design pixels on a 1376 x 768 screen, scaled down on narrower windows.
     */
    matter: {
        /** Particles per quality tier; the first `sparks` of them are also drawn sharp, stretched along their motion. */
        particles: { high: 220_000, medium: 130_000, low: 66_000 },
        sparks: { high: 40_000, medium: 24_000, low: 12_000 },
        /** Share of the particles that are wide, faint haze: the clouds' volume. Drawn at quarter resolution, which costs little. */
        haze: 0.38,
        /** Filaments of the disc, and how many knots each has. Some filaments are warped out of the disc's plane, so the clouds lie in
         *  layers at different depths. */
        filaments: 64,
        knots: [3, 6],
        warp: 0.09,
        /** Share of the inner matter that keeps falling into the hole after it settles (field px per second, slowest and fastest). */
        feeding: 0.16,
        feedSpeed: [6, 22],
        /** The hole's shadow radius (field px) once grown, for the 128-px NR mark; it grows by `shadowGrowth` more during Form. */
        shadow: 34,
        shadowGrowth: 0.15,
        /** The disc's inner edge (times the shadow radius) and outer edge (field px). */
        inner: 1.7,
        outer: 540,
        /** Degrees from face-on: during Form, and at the horizon. Roll of the disc on screen, degrees. */
        inclination: [66, 22],
        roll: -7,
        /** The viewer's distance from the hole during Form (field px): sets how much depth the disc shows. */
        distance: 2200,
        /** Kepler rate (rad/s) at `reference` field px from the hole; inner matter turns faster, as r^-1.5. */
        orbit: 0.55,
        reference: 200,
        /** During Enter: the fraction of its radius the matter falls inward by the horizon, and the extra turning speed. */
        infall: 0.6,
        spinUp: 1.6,
        /** During Enter, the hole's apparent size grows as exp(log(total) * curve(progress)) with this curve's power: low enough that the
         *  growth is gradual from the start, high enough that the last second still carries the viewer in. */
        pull: 1.8,
        /** The gentle push toward the hole during Form (log scale per second), before Enter's pull. */
        drift: 0.045,
        /** Light bending: the Einstein radius in shadow radii. */
        lens: 1.15,
        /** Share of letter particles that fall straight into the hole. */
        swallowed: 0.12,
        /** Sharp particles: their longest streak (device px). */
        sparkMaxPx: 48,
        /** If frames take longer than this (ms) for `valveSeconds`, half of the sharp particles stop drawing. */
        valveMs: 22,
        valveSeconds: 1,
        /** Development aid (?trackMatter=1): this many particles drawn red, to follow them from the boot screen on. */
        tracked: 20,
    },
    /** The sunrise in the approved 1376 x 768 design frame: the passage's vanishing point, so its flare becomes the real sun. */
    sunrise: { x: 860, y: 352 },
    /** Design language colours (sRGB 0..1). */
    palette: {
        void: [3 / 255, 2 / 255, 6 / 255],
        ember: [1.0, 0.541, 0.165],
        gold: [1.0, 0.77, 0.42],
        pale: [1.0, 0.89, 0.66],
        violet: [0.545, 0.239, 1.0],
        magenta: [0.851, 0.231, 0.706],
        /**
         * The black hole's matter, in the colours of the approved Arrival nebula (its fire, rose, magenta and violet plasma, effects/fxShaders.ts),
         * as they show on screen: fiery orange and amber, gold and warm yellow, hot pink and magenta, violet and purple. A cycle: each colour
         * blends into its neighbours.
         */
        nebula: [
            [1.0, 0.36, 0.07],
            [1.0, 0.56, 0.13],
            [1.0, 0.75, 0.27],
            [1.0, 0.87, 0.47],
            [1.0, 0.38, 0.62],
            [0.93, 0.17, 0.6],
            [0.64, 0.3, 1.0],
            [0.43, 0.15, 0.86],
        ],
        ink: [0.969, 0.953, 0.933],
        bracket: [1.0, 0.698, 0.384],
    },
    /** Set after a visitor's first opening reaches the end; later visits get the short version (D1). */
    seenKey: "nr-portfolio:intro-seen",
    text: {
        initializing: "Initializing universe...",
        headphones: "Use headphones for the best experience",
        enter: "Enter",
        enterSilent: "Enter without sound",
        enterNow: "Enter now",
        skip: "Skip intro",
        /** D8, after `slowSeconds`. */
        loaded: (loadedMB: string, totalMB: string) => `${loadedMB} of ${totalMB} MB loaded`,
        /** F4, approved wording. */
        optionalFailure: "Some details of this scene could not load.",
        essentialFailure: "The universe could not load. Check your connection and try again.",
        reload: "Reload",
    },
} as const;
