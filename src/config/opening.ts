/**
 * Phase 3: the opening (boot screen, loading, reveal). All of its numbers and words live here.
 *
 * 3A built the boot screen, the loading measurement and a plain cross-fade onto Arrival. 3B adds the cinematic (Form, Enter, Transition,
 * Reveal, Loaded) and the shortened return-visit reveal; the soundtrack arrives in 3C. Times are seconds after ENTER (D9: 120 BPM, a beat
 * is 0.5 s, a bar 2.0 s, the climax on the downbeat of bar 4 at 6.0 s).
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
    /** Once the planet is drawn, wait at most this long for the effects to report ready (a device without float targets never does). */
    effectsWaitSeconds: 1.5,
    /** The plain cross-fade from the boot screen onto Arrival (D3, ENTER NOW, failures), and the reveal after a skip (D2). */
    revealSeconds: 1.2,
    /** When the reveal starts (Arrival's clock is released), per kind. Full: the climax at 6.0 s. Short: the 2.5 s return-visit reveal (D1). */
    playSeconds: { full: 6.0, short: 1.3, reduced: 0, direct: 0 },
    /** How long the reveal lasts before the page is done (hero-in), per kind. Full: Reveal 6.0 to 7.0 s, then Loaded. */
    revealFor: { full: 1.0, short: 1.2, reduced: 1.2, direct: 1.2 },
    /** After SKIP INTRO or Escape: the opening's own layers fade over this long, inside the 1.2 s reveal. */
    skipFadeSeconds: 0.6,
    /**
     * The cinematic's stage map (seconds after ENTER). Every visual in scenes/opening is a function of these and of the opening's clock.
     *  - form: particles ignite and wind into the spiral; the HTML mark hands over to the particle mark (markIn), which peels into the arms.
     *  - enter: the centre empties into a dark core, the accretion ring forms and the opening's world rushes toward the viewer (pull).
     *  - transition: radial streaks converge on a vanishing point that drifts to the sunrise; a flare grows there; Arrival is switched
     *    visible under the opaque passage layer (arrivalVisible), which opens from the flare outward (open .. opened).
     *  - reveal: the climax. Arrival's clock is released, the flare shrinks into the real sunrise, the streaks slow and fade.
     *  - loaded (= done): the hero rises to full, the opening scene unmounts.
     */
    stages: {
        full: {
            markIn: [0.35, 0.85],
            peel: [0.9, 1.9],
            emerge: [0.1, 1.8],
            enter: 2.0,
            core: [1.7, 3.2],
            ring: [1.6, 2.5],
            coreOut: [4.4, 5.0],
            transition: 4.0,
            drift: [4.0, 5.6],
            streaksIn: [3.8, 4.3],
            fieldOut: [4.5, 5.4],
            flare: [4.6, 6.0, 6.8],
            arrivalVisible: 5.0,
            open: [5.2, 6.8],
            streaksOut: [6.3, 7.0],
        },
        short: {
            markIn: [0.0, 0.45],
            rush: [0.45, 1.3],
            drift: [0.5, 1.1],
            streaksIn: [0.5, 0.8],
            flare: [0.7, 1.3, 1.9],
            arrivalVisible: 0.9,
            open: [1.0, 2.0],
            streaksOut: [1.6, 2.4],
        },
    },
    /** The sunrise in the approved 1376 x 768 design frame: the passage's vanishing point, so its flare becomes the real sun. */
    sunrise: { x: 860, y: 352 },
    /** Particles in the one Points draw, per quality tier (the first `markParticles` of them form the NR mark). Streaks per tier. */
    particles: { high: 60_000, medium: 36_000, low: 20_000 },
    markParticles: 4_000,
    streaks: { high: 1_800, medium: 1_200, low: 700 },
    /** The HTML mark shrinks to this scale while it hands over to the particle mark (storyboard frame 02). */
    markScale: 0.92,
    /** Design language colours (sRGB 0..1). */
    palette: {
        void: [3 / 255, 2 / 255, 6 / 255],
        ember: [1.0, 0.541, 0.165],
        gold: [1.0, 0.77, 0.42],
        pale: [1.0, 0.89, 0.66],
        violet: [0.545, 0.239, 1.0],
        magenta: [0.851, 0.231, 0.706],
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
