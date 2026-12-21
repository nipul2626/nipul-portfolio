/**
 * Phase 3: the opening (boot screen, loading, reveal). All of its numbers and words live here.
 *
 * 3A built the boot screen, the loading measurement and a plain cross-fade onto Arrival. 3B is the cinematic: one continuous journey in which
 * the boot screen itself dissolves into the matter around a black hole, is pulled in with it, and arrives in Arrival. Times are seconds after
 * ENTER. The 3B rework (approved 2026-12-21) moved the reveal to 14.0 s (R1); the final Passage and Emergence refinements (2026-12-21) give
 * the journey more time and move it to 18.4 s, and 3C's climax with it (R2 was 14.0 s).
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
    /** When the reveal starts (Arrival's clock is released), per kind. Full: 18.4 s. Short: the return visit's 2.4 s. */
    playSeconds: { full: 18.4, short: 2.4, reduced: 0, direct: 0 },
    /** How long the reveal lasts before the page is done (hero-in), per kind. Full: Reveal 18.4 to 19.4 s, then Loaded. */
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
     *  - journey: the same matter becomes the passage, first seen inside the hole as the viewer nears it, then all around; the whole
     *    Earth appears far ahead at the passage's end (its sunrise at the vanishing point) and is approached; the stars, the sunrise's glow,
     *    the terrain rising from below and the astronaut emerge (scenes/opening/world.ts), while the matter settles into the nebula.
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
                /** The passage lights up inside the hole's shadow while the viewer is still approaching it (dim and small at first). */
                interior: [8.0, 9.6],
                /**
                 * The matter crosses from the disc into the passage, spiralling inward: the innermost filaments start first (first start,
                 * last start, and how long each particle takes). Matter that reaches the shadow from `interior` on crosses at once.
                 */
                cross: [8.3, 10.2, 0.8],
                /** The vanishing point moves from the hole's centre to the sunrise. */
                drift: [10.2, 11.6],
                /** Speed along the passage (depth units per second) at these times; smooth in between. */
                speed: [[8.0, 0.1], [9.6, 0.5], [10.6, 1.5], [12.0, 1.2], [14.0, 0.6], [16.0, 0.2], [18.4, 0.05]],
                /** The flare at the vanishing point: grows, peaks, and shrinks into the real sunrise. */
                flare: [10.8, 12.2, 15.6],
                /** The whole Earth appears far ahead, at the end of the passage, its sunrise at the vanishing point. */
                planet: [11.8, 13.0],
                /** The approach: the Earth grows about its sunrise from `approach[2]` of its size to its size in Arrival. */
                approach: [12.0, 17.6, 0.1],
                /** The Earth, drawn here at lower resolution for the approach, hands over to Arrival's own picture of it. */
                backIn: [16.6, 17.6],
                /** The stars of Arrival's sky. */
                stars: [14.0, 16.0],
                /** The sunrise's glow, under the flare as it shrinks into it. */
                sunGlow: [14.6, 16.0],
                /** The lunar terrain rises into view from below and settles into place, its tones resolving from the sunlit rims down. */
                terrain: [15.2, 17.6],
                /** The astronaut, standing on the terrain, appears in its place. */
                astronaut: [16.8, 17.8],
                /** The effects' light on the terrain and the astronaut. */
                foregroundLight: [16.8, 17.8],
                /** The real nebula appears where the matter has settled. */
                nebula: [16.8, 18.0],
                /** The matter leaves the passage and settles into the nebula (each particle within this window, taking `settleFor`). */
                settle: [13.4, 15.6],
                settleFor: 1.6,
                /** The settled matter hands its light to the real nebula as it appears (the same window), so the light is never doubled. */
                matterOut: [16.8, 18.0],
                /** The opening's composed world cross-fades into the copy of Arrival's live frame, which it then shows exactly. */
                final: [17.9, 18.3],
                /** From here the held Arrival frame is copied every frame (drawn hidden under the opening), so the handoff is exact. */
                liveFrom: 17.0,
            },
            /** The handoff: Arrival is drawn again, the opening's world layer stops, and the clock is released (playSeconds). */
            arrivalVisible: 18.4,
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
                interior: [0.0, 0.25],
                cross: [-10, -10, 0.01],
                drift: [0.1, 0.6],
                speed: [[0.0, 0.4], [0.4, 1.8], [1.0, 1.0], [1.8, 0.15], [2.4, 0.05]],
                flare: [0.3, 0.75, 1.7],
                planet: [0.6, 1.0],
                approach: [0.6, 2.0, 0.25],
                backIn: [1.7, 2.05],
                stars: [1.1, 1.7],
                sunGlow: [1.2, 1.7],
                terrain: [1.3, 2.05],
                astronaut: [1.6, 2.05],
                foregroundLight: [1.8, 2.1],
                nebula: [1.8, 2.25],
                settle: [0.8, 1.3],
                settleFor: 0.45,
                matterOut: [1.8, 2.25],
                final: [2.15, 2.35],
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
