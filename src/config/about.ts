/**
 * About chapter (Phase 4): text, layout, timings and switches in one place.
 *
 * About shares Arrival's coordinate system: the 1376 x 768 design frame, the camera at the origin looking down -Z with a 30 degree field
 * of view (ARRIVAL_CAMERA), and design pixels placed with designToWorld. The reference (1671 x 941) scales into the frame by 0.8235.
 * Every text below is exactly as approved; no fact is added here.
 */

export const ABOUT_TEXT = {
    index: "02",
    heading: "About me",
    intro: {
        before: "I’m ",
        name: "Nipul Rathod",
        after:
            ", a Computer Engineering student and Full Stack Developer passionate about engineering scalable applications, designing distributed backend systems, and building intelligent AI-powered solutions.",
    },
    interests: [
        { id: "code", lines: ["Full-stack", "development"] },
        { id: "layers", lines: ["Backend", "architecture"] },
        { id: "chip", lines: ["AI & system", "design"] },
    ],
    educationLabel: "Education",
    education: [
        {
            school: "Dr. Panjabrao Deshmukh Polytechnic",
            course: "Diploma / Computer Engineering",
            status: "Completed",
            state: "completed",
            place: "Amravati, Maharashtra",
        },
        {
            school: "G.H. Raisoni International Skill Tech University",
            course: "B.Tech / Computer Engineering",
            status: "Currently pursuing",
            state: "pursuing",
            place: "Pune, Maharashtra",
        },
    ],
    /** The reference's own label for this block. */
    highlightsLabel: "Academic highlights",
    highlights: [
        { value: "9.44", caption: "Current CGPA / 10" },
        { value: "7/9", caption: "Hackathon Wins / Participations" },
    ],
} as const;

/** Design-pixel layout of the content column (section 2 of the blueprint). */
export const ABOUT_LAYOUT = {
    column: { x: 630, width: 564 },
    index: 81,
    heading: 99,
    intro: 156,
    interests: 251,
    education: 346,
    highlights: 564,
} as const;

/**
 * Phase 4C: Arrival to About is a 12.5 s transformation (the storyboard below, STORY), on one clock shared with its score
 * (config/soundtrack.ts): the director advances it, and while the score plays it follows the audio clock. About to Arrival stays short.
 */
export const TRANSITION_SECONDS = {
    arrivalToAbout: 12.5,
    aboutToArrival: 1.6,
    /** Reduced motion: a cross-fade with no movement, both ways. */
    reduced: 0.6,
    /** Every other pair keeps the Phase 1 director's length. */
    fallback: 1.6,
} as const;

/**
 * 4C: a skip (Escape, or the Skip control during Arrival to About) hurries the rest of the transition so it finishes in this many seconds,
 * through every stage (nothing is cut); the score hands over to About's theme.
 */
export const TRANSITION_SKIP = { seconds: 1.2, label: "Skip" } as const;

/**
 * Panel entrance on the transition clock (seconds from the start of Arrival to About). 4C: the index, heading, intro and interests are
 * gathered by Arrival's text matter (TEXT_MATTER); the real text fades in exactly where that matter has landed (no slide, so the two
 * coincide), then education and highlights enter as the world settles.
 */
export const PANEL_IN = [
    { block: "index", start: 8.75, duration: 0.6, x: 0, y: 0 },
    { block: "heading", start: 9.5, duration: 0.7, x: 0, y: 0 },
    { block: "intro", start: 10.3, duration: 0.7, x: 0, y: 0 },
    { block: "interests", start: 10.7, duration: 0.7, x: 0, y: 0 },
    { block: "education", start: 11.0, duration: 0.7, x: 0, y: 12 },
    { block: "highlights", start: 11.6, duration: 0.7, x: 0, y: 12 },
] as const;

/**
 * 4C: Arrival's text becomes matter that gathers into About's text. Glyph shapes are read from the page itself (the hero's and the
 * panel's own fonts, sizes and layout, drawn into a 2D canvas once when the transition starts), so every grain leaves a pixel of an
 * Arrival letter and lands on a pixel of an About letter. Times are seconds of the Arrival-to-About clock.
 *  - `breakAt`: the hero breaks from left to right over this window (each grain within `breakJitter` of the sweep); the hero's own text
 *    is masked away by the same sweep, so a letter is either text or matter, never both.
 *  - `targets`: About's text, in the order it gathers, each with its landing window. Each block's real text then fades in over its
 *    landed matter (PANEL_IN), and the matter hands over in `handover` s.
 *  - Paths: each grain drifts off its letter, joins the flow about the forming portrait (`orbit` design px out, up to `turns` turns),
 *    swinging `depth` design px toward and away from the camera, then settles along a curve into its letter.
 */
export const TEXT_MATTER = {
    count: { high: 26_000, medium: 18_000, low: 11_000 },
    sources: [".hero-name span", ".hero-title span", ".hero-roles", ".hero-lede", ".hero-actions .btn"],
    hints: ".scroll-hint",
    breakAt: [2.0, 4.6] as const,
    breakJitter: 0.4,
    targets: [
        { block: "index", selector: ".about-index span", land: [8.0, 8.9] as const },
        { block: "heading", selector: ".about-title", land: [8.5, 9.7] as const },
        { block: "intro", selector: ".about-intro", land: [9.2, 10.5] as const },
        { block: "interests", selector: ".about-interest-label", land: [9.6, 10.9] as const },
    ],
    handover: 0.7,
    sprite: { high: 1.6, medium: 1.8, low: 2.1 },
    plane: 600,
    orbit: [140, 300] as const,
    turns: [0.35, 0.9] as const,
    depth: 160,
    /** The colours the matter passes through on its way (the nebula's warm light), display values. */
    ember: [1.0, 0.56, 0.26] as const,
    violet: [0.82, 0.36, 0.95] as const,
} as const;

/** About to Arrival: the panel leaves first. */
export const PANEL_OUT = { duration: 0.3, y: -8 } as const;

/** Chapter input (section 8): a scroll is a trigger, not a scrubber. */
export const INPUT = {
    wheel: { threshold: 60, window: 0.4, lockAfter: 0.6 },
    swipe: { distance: 48, time: 0.6 },
} as const;

/** About's own ambient clock: the same capped step as Arrival's. */
export const ABOUT_MOTION = { maxStep: 0.1, settle: 0.8 } as const;

/**
 * About planet rotation in absolute rad/s. Keys are seconds on the Arrival-to-About clock, smooth between keys. 4C: the turn starts at
 * Arrival's own rate (MOTION.earth.speed, 0.09 deg/s), so the planet that becomes About's never jumps, accelerates through the
 * reorganisation and slows to exactly `settled` as the transition ends. Arrival's own planet speed is never touched.
 */
export const PLANET_RATE = {
    keys: [
        [0.0, (0.09 * Math.PI) / 180],
        [2.0, 0.03],
        [6.5, 0.32],
        [12.5, 0.012566370614359172],
    ],
    settled: 0.012566370614359172,
} as const;

/** Assets that only About loads, through its own LoadingManager (never the boot screen's measurement). */
export const ABOUT_ASSET_BASE = "/assets/about";

/**
 * ?aboutPreview=1 in development builds or a build made with NEXT_PUBLIC_ARRIVAL_REVIEW=1. Before About opened it was the only way in;
 * since 4C-3 About is in READY_CHAPTERS (config/chapters.ts) and open to every visitor, and this switch only enables the development aids
 * that ask for it (?aboutCollapse=1, ?aboutPerf=1).
 */
export function aboutPreview(): boolean {
    if (typeof window === "undefined") return false;
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_ARRIVAL_REVIEW !== "1") return false;
    return new URLSearchParams(window.location.search).get("aboutPreview") === "1";
}

/**
 * The portrait (blueprint section 3), built only from the supplied photo by tools/portrait/prepare.py. Placement comes from that script's
 * portrait_meta.json: the eye line lands on design y 317, the chin on y 502, the nose bridge on x 387.
 */
export const PORTRAIT = {
    colour: `${ABOUT_ASSET_BASE}/portrait/portrait_colour.webp`,
    data: `${ABOUT_ASSET_BASE}/portrait/portrait_data.png`,
    /** Design px of the picture's top-left corner and its size (portrait_meta.json). */
    origin: [31.1, 94.8] as const,
    size: [534.0, 534.8] as const,
    /** Distance of the portrait's back plane from the camera (design depth units, as designToWorld's `depth`). */
    depth: 820,
    /** Total relief in design px (data G = 1 is this much nearer than the back plane). */
    relief: 40,
    /** Point counts by tier: base layer plus the additive sparkle layer. */
    points: { high: 150_000, medium: 100_000, low: 63_000 },
    sparkle: { high: 15_000, medium: 10_000, low: 7_000 },
    /** Sprite diameter in design px; low tier and phones get larger sprites so coverage holds with fewer points. */
    sprite: { high: 2.0, medium: 2.4, low: 2.9 },
    /** The dissolve band (data R below this) drifts outward and renews itself. */
    band: 0.55,
    bandCycle: [6, 14] as const,
    /** About's soft dark body behind the head, so the far nebula does not show through the face. */
    bodyAlpha: 0.7,
} as const;

/**
 * Refinement 4B-R1/R2: how About reads the cursor (three/scenes/about/cursor.tsx). The world never moves with it (no camera, layer or
 * framing parallax); only the portrait's points and the nebula's matter answer it, locally. `easeIn`/`easeOut`: rates (1/s) at which the
 * cursor's presence builds and lets go; `speedEase`: smoothing of its speed.
 */
export const CURSOR = { easeIn: 5, easeOut: 2.2, speedEase: 6 } as const;

/**
 * Refinement 4B-R1: the cursor's repulsion of the portrait's points (portrait/repel.ts). Distances in design px, z toward the camera.
 * The force is a Gaussian about the cursor, `strength` px/s^2 at its centre for a point of mass 1, exactly zero past `cut` radii; a damped
 * spring (`stiffness` rad/s, `damping` ratio) brings every point back to its own reference position. A cursor held still opens a soft
 * hollow, its points thinning from about 17 px (the heaviest grains) to 30 px (the lightest), not an empty hole; points never move further than `maxOffset`. The cursor floats `lift` px in front of the relief under it, so points are
 * pushed outward and, by `depthPush` of that, back into depth; `depthScale` is how far that depth shows, `depthDim` and `glow` how it reads.
 */
export const PORTRAIT_REPEL = {
    radius: 60,
    strength: 1500,
    cut: 1.6,
    maxOffset: 40,
    lift: 12,
    depthPush: 0.35,
    jitter: 8,
    stiffness: 6.5,
    damping: 0.72,
    mass: [0.6, 1.8] as const,
    /** A moving cursor pushes harder, up to (1 + speedBoost) at `speedRef` design px/s and above. */
    speedBoost: 0.5,
    speedRef: 900,
    depthScale: 2.5,
    depthDim: 0.22,
    glow: 0.1,
    /** Longest spring step (s), and how long after the force ends the simulation keeps running before it rests. */
    maxStep: 1 / 30,
    idleAfter: 2.5,
} as const;

/**
 * Refinement 4B-R2: the nebula's answer to the cursor (Nebula.tsx). The cursor leaves a short wake of places; near each, the matter swirls
 * (`swirl` px at most), is pushed aside (`push` px) and brightens (`brighten`, a share of its own light), more for a moving cursor; each
 * place fades over `life` s, so the effect builds and dissipates smoothly. Nothing past 2.5 radii changes. The far layer answers at
 * `farScale` of the near layer. A new place is kept every `spacing` design px of movement.
 */
export const NEBULA_WAKE = { swirl: 16, push: 6, brighten: 0.55, radius: [70, 115] as const, life: 0.75, spacing: 22, farScale: 0.3, speedRef: 700 } as const;

/**
 * About's view window on screens narrower than 16:9 (desktop uses Arrival's window unchanged). On phones the view pans to the face
 * (x 387) instead of the astronaut and lowers itself (centre y up to 452 within the drawn area), so the portrait fills the top of the screen.
 */
/**
 * 4C: the whole portrait forms from Arrival's nebula matter. Every point is a traveller: it leaves a bright place of Arrival's nebula
 * when that place breaks up (ARRIVAL_DISSOLVE, so the nebula visibly empties where matter leaves), takes the nebula's colour with it,
 * swings out into an orbit about the forming face (`orbit` design px, `turns` turns, the orbit's plane tilted by `tilt` so grains pass
 * in front of and behind the portrait by up to `depth` design px), and settles. Landing runs from the silhouette in (hair, shoulders),
 * through the face to the features (`rank`: weights of silhouette distance, feature weight and scatter). A landed grain still has to
 * resolve: it arrives `scatter` design px off its site with the photo's colour blurred over `blur` design px and comes into focus over
 * `resolve` s (features the longest), so the face sharpens progressively and hands over to the approved portrait exactly.
 * Times are seconds of the Arrival-to-About clock.
 */
export const FORMATION = {
    travellerShare: 1,
    land: [7.4, 10.8],
    rank: [0.62, 0.16, 0.22] as const,
    resolve: [0.5, 1.5] as const,
    scatter: 9,
    blur: 7,
    flight: [0.45, 0.7],
    bud: [0.15, 0.35],
    orbit: [170, 380] as const,
    turns: [0.6, 1.7] as const,
    tilt: 0.55,
    depth: 220,
    /** Places of Arrival's nebula tried for each grain; the brightest is its source. */
    candidates: 6,
    /** The circular flow's sense (positive: counter-clockwise on screen) and the old shares (4B-4), kept for the matter shader's inputs. */
    swirl: 0.32,
    sources: { nebula: 1, hero: 0, dust: 0 },
    heroFallback: [100, 220, 500, 150],
} as const;

/**
 * 4C: how Arrival's nebula (its light in the copies, Arrival itself untouched) is disturbed and then breaks into matter.
 *  - `flow`: from 0 s the light streams along its own filaments, from `speed[0]` to `speed[1]` design px/s by `flow.until`, each
 *    filament sampled `length` design px upstream and downstream (two phases, so the stream never jumps).
 *  - `pulse`: bright pulses run along the filaments, rising over `pulse.rise` and gone by `pulse.end`.
 *  - `window`: every place breaks at its own moment in this window, nearest the face first, then outward, with `noise` of scatter;
 *    `edge` s before it goes it flares (`ember`) and turns to grain.
 */
export const ARRIVAL_DISSOLVE = {
    flow: { speed: [5, 38] as const, until: 2.4, length: 28 },
    pulse: { gain: 1.5, rise: [0.3, 2.0] as const, end: 5.5 },
    window: [2.0, 5.6] as const,
    noise: 0.45,
    edge: 0.45,
    ember: 1.1,
} as const;

/**
 * 4C: About's nebula forms out of the same matter. A share of Arrival's nebula (NEBULA_MATTER) flies to About's brightest places; About's
 * light appears where and when its matter arrives (`window`, from the face outward with `noise` scatter, each place over `edge` s, with
 * a warm flare as it forms), not as a cross-fade of the whole layer.
 */
export const ABOUT_REVEAL = { window: [5.0, 11.2] as const, noise: 0.5, edge: 0.9, flare: 0.8 } as const;
export const NEBULA_MATTER = {
    count: { high: 60_000, medium: 40_000, low: 24_000 },
    candidates: 6,
    sprite: { high: 1.5, medium: 1.7, low: 2.0 },
    turns: [0.25, 0.8] as const,
    depth: 260,
    gain: 0.55,
} as const;

/**
 * The storyboard (blueprint section 7; 4C: retimed to the 12.5 s transformation). Seconds of the Arrival-to-About clock. Arrival itself is
 * never changed: its picture is copied on the first frames (all of it, without its effects, and its backdrop alone) and the copies zoom
 * out, part and break up while About forms.
 *   0-2 disturbance (the nebula streams and pulses), 2-5 disintegration (nebula and text break into matter; the astronaut drifts up out
 *   of focus), 5-8 reorganisation (matter orbits; About's nebula and sky gather), 8-11 the portrait and About's text form, 11-12.5 the
 *   world settles (terrain, planet, education, highlights).
 * About to Arrival is a short return on its own 1.6 s clock: About recedes over `rewind` s while Arrival's copies come back, then they
 * hand over to the live Arrival frame.
 */
export const STORY = {
    /** How far each copy has zoomed out by `zoomEnd` (1 = Arrival's framing; the camera itself never moves). */
    zoom: { back: 0.96, nebula: 1, terrain: 0.92, astronaut: 0.9 },
    zoomEnd: 7.0,
    astronaut: { from: 2.0, to: 5.4, rise: 110, blur: 10 },
    /** Arrival's backdrop under About's planet (which starts exactly over Arrival's): it hands over to About's sky. */
    back: { fade: [4.5, 9.5] },
    sky: [4.0, 10.0],
    /** The terrain sinks and warms, cross-fading with About's ridges rising into place. */
    terrain: { sink: 30, warm: 0.4, warmIn: [2.0, 8.0], fade: [8.0, 11.4] },
    ground: { rise: 110, in: [8.6, 12.3] },
    planet: { glide: [2.0, 12.3], grade: [4.0, 11.5] },
    /** About to Arrival: About recedes over `rewind` s, then the copies hand over to the live frame over the rest of the clock. */
    rewind: 1.35,
    /**
     * The About planet cross-fades with Arrival's copied one while they still coincide (before the glide), and the copy's globe is left
     * out once About's is opaque over it (forward times; read backward going back).
     */
    planetIn: [0.02, 0.3],
    globeCut: [0.22, 0.32],
    /** Arrival freshly mounted (About to Arrival) is copied once its effects are on and it has drawn this many frames, or after `wait`. */
    arrivalFrames: 3,
    arrivalWait: 0.6,
} as const;

/**
 * 4B-5: the collapse into the black hole and the hold (blueprint section 9). Development only, behind ?aboutCollapse=1 (aboutCollapse()):
 * SKILLS keeps its notice. Seconds of the collapse clock; every window is [start, end] in which a layer's surface dissolves (outside in,
 * with the shared dissolve noise), each dissolved patch becoming particles at its own depth that spiral into the hole.
 */
export const COLLAPSE = {
    duration: 4.4,
    /** The dev switch: wait at rest, play, hold the black hole, then reform About backward. */
    dev: { wait: 1.0, hold: 3.0 },
    panelOut: 0.5,
    reduced: 0.8,
    /** The hole: centre (design px; Skills will set its own, measured from its reference), depth, final shadow radius (design px). */
    hole: { x: 688, y: 384, depth: 900, shadow: 44 },
    /** Disc: inclination and roll (rad), Einstein radius in shadow radii, survivors' orbit radii in shadow radii, Kepler rate at 2 radii. */
    disc: { inc: 1.22, roll: -0.12, lens: 1.15, rMin: 1.6, rMax: 6.2, rate: 2.2 },
    /** The hole forms: shadow, ring, hot inner disc (start, end). */
    shadow: [2.6, 4.4],
    ring: [3.0, 4.4],
    innerDisc: [3.2, 4.4],
    /** Every surface's push toward the hole: the world's scale at the hole's depth at the end (the camera never moves). */
    push: 1.05,
    windows: {
        gather: [0.0, 0.4],
        stars: [0.3, 1.5],
        dust: [0.3, 1.5],
        farClouds: [0.3, 1.5],
        nearClouds: [0.6, 2.0],
        distant: [0.8, 1.8],
        mid: [1.1, 2.1],
        near: [1.4, 2.4],
        planet: [0.8, 2.4],
        asteroids: [1.0, 2.2],
        hero: [1.4, 2.4],
        portrait: [1.8, 3.4],
    },
    /** Seconds from a particle's birth to the hole (those that are absorbed), and the longest a survivor takes to reach its orbit. */
    life: [0.8, 1.4],
    settle: [0.9, 1.8],
    /** Emitter sizes per tier (points); low is about 40% of high. */
    emit: {
        ridges: { high: 85000, medium: 56000, low: 34000 },
        planet: { high: 30000, medium: 20000, low: 12000 },
        clouds: { high: [192, 108], medium: [160, 90], low: [120, 68] },
    },
    /** Survivors (they settle on the disc and stay), and the cap on live particles at the peak (born, not yet absorbed). */
    survivors: { high: 120000, medium: 70000, low: 36000 },
    liveCap: { high: 260000, medium: 170000, low: 95000 },
} as const;

/** The collapse's development switch (review and development builds only): ?aboutCollapse=1 together with ?aboutPreview=1. */
export function aboutCollapse(): boolean {
    if (!aboutPreview()) return false;
    return new URLSearchParams(window.location.search).get("aboutCollapse") === "1";
}

export const ABOUT_FRAMING = { focusX: 387, focusY: 452 } as const;

/**
 * 4B-6, the phone story: while About's content scrolls (phones and portrait screens), the portrait rises at `portraitRise` of the scroll
 * speed for the first `riseUntil` screen heights and dims by up to `dim` over `dimUntil` screen heights; from `floorFrom` of the way down,
 * the ridges rise by up to `floorRise` screen heights, as the content's floor.
 */
export const PHONE_STORY = { portraitRise: 0.35, riseUntil: 0.6, dim: 0.3, dimUntil: 0.45, floorFrom: 0.5, floorRise: 0.1 } as const;

/**
 * 4B-3: About's environment (blueprint sections 4 and 5). Depths are distances from the camera in world units, as in Arrival; every
 * layer is placed in design pixels with designToWorld, so it lines up with the reference at 1376 x 768 and shows true parallax.
 * Counts and resolutions are per quality tier. Frame costs are targets until measured on the GTX 1650.
 */
export const ENVIRONMENT = {
    depth: { stars: 1900, farNebula: 1750, planet: 1650, distant: 1150, nearNebula: 824, dust: [1000, 700, 430], mid: 720, near: 380, hero: 220 },
    /** Design-pixel area the layers are built over: the drawn area plus a margin (the layers never move with the cursor). */
    area: { x: -260, y: -140, width: 1900, height: 1130 },
    /** Offscreen passes are drawn at this fraction of the screen's resolution. */
    nebulaScale: { high: 0.5, medium: 0.5, low: 0.34 },
    /** Clouds refresh this many times a second (far and near layers alternate). They move under 2 px/s, so this is not visible. */
    cloudHz: 15,
    /**
     * Refinement 2: the light target (strands, knots, embers, portrait glow) is drawn finer than the clouds, so the fine strands stay crisp.
     * Fraction of the screen's resolution per tier.
     */
    lightScale: { high: 0.75, medium: 0.6, low: 0.4 },
    /**
     * Refinement 2: bundled strands along the guides (after Arrival's plasma strands): how many per tier (plus a few spokes at every knot),
     * segments per strand, their gain, how strongly the knots' travelling pulses brighten them, how far up the plasma ramp their brightness
     * reaches (`heat`), and the knots' own glow.
     */
    strands: { count: { high: 1400, medium: 950, low: 520 }, segments: 32, gain: 0.42, pulse: 1.6, heat: 1.0, knotGain: 0.55 },
    embers: { high: 25000, medium: 17000, low: 9000 },
    dust: { high: 6000, medium: 4200, low: 2400 },
    stars: 1800,
    /** Readability: inside the content rectangle (with a 40 px falloff) the near layer drops to 22% and the far layer to 40% (refinement 2: darker). */
    readability: { near: 0.22, far: 0.4, falloff: 40 },
    /** Bloom: levels of the down-up blur over the half-resolution light target. */
    bloomLevels: 4,
    bloom: 0.28,
    exposure: 0.85,
    /** Gain of the far (broad) and near (fibrous) cloud layers. */
    cloudGain: { far: 0.28, near: 0.72 },
} as const;

/** The planet in About (Arrival's own planet, drawn with its own shader and textures at a new place). Rates are in PLANET_RATE. */
export const ABOUT_PLANET = {
    /** Arrival's globe in its own design pixels (planet.glsl.ts constants). */
    arrival: { x: 1404, y: 1045.8, r: 875.4 },
    /** Where About shows it (blueprint section 5). */
    about: { x: 1606, y: 1029, r: 550 },
    /** The atmosphere and limb glow are kept out to this multiple of the radius. */
    halo: 1.22,
    /** About grade, in the composite only: shadow side darker, orange limb stronger, sunrise core softened. */
    grade: { shadow: 0.55, limb: 1.45, sunrise: 0.4 },
    /** Device pixels per texel of the planet pass (2 = half resolution). */
    texelStep: 2,
} as const;

/** Ridges (blueprint section 5): crest profiles traced from the reference in design px [x, crestY], one strip per depth. */
export const RIDGES = {
    strips: [
        {
            name: "distant",
            depth: 1150,
            grid: { high: [385, 49], medium: [289, 37], low: [193, 25] },
            crest: [[-260, 700], [0, 694], [200, 698], [400, 706], [600, 708], [800, 704], [1000, 702], [1200, 708], [1376, 714], [1640, 710]],
            rough: 16,
            haze: 0.62,
        },
        {
            name: "mid",
            depth: 720,
            grid: { high: [321, 65], medium: [241, 49], low: [161, 33] },
            crest: [[-260, 712], [0, 708], [200, 716], [420, 726], [600, 732], [800, 730], [1000, 728], [1200, 736], [1376, 744], [1640, 740]],
            rough: 14,
            haze: 0.34,
        },
        {
            name: "near",
            depth: 380,
            grid: { high: [337, 65], medium: [253, 49], low: [169, 33] },
            crest: [[-260, 650], [-60, 654], [60, 662], [160, 672], [260, 702], [360, 730], [500, 750], [700, 758], [900, 756], [1100, 758], [1300, 762], [1640, 762]],
            rough: 12,
            haze: 0.12,
        },
    ],
    /**
     * Refinement 2: each strip's mountains (distant, mid, near): how many, their heights (design px; a power law, so a few dominate), base
     * half-width per px of height, and an envelope [x, k] on the height across the width: high on the left, low under the content column,
     * lower toward the planet so it stays clear.
     */
    peaks: [
        { count: 30, height: [10, 58], spread: [1.3, 2.6], envelope: [[-260, 1.0], [380, 1.0], [560, 0.6], [700, 0.42], [1150, 0.42], [1260, 0.62], [1640, 0.6]] },
        { count: 22, height: [12, 66], spread: [1.2, 2.4], envelope: [[-260, 1.0], [300, 1.0], [520, 0.65], [680, 0.4], [1150, 0.42], [1300, 0.55], [1640, 0.55]] },
        { count: 15, height: [16, 86], spread: [1.1, 2.2], envelope: [[-260, 1.0], [220, 1.0], [420, 0.55], [640, 0.3], [1150, 0.3], [1300, 0.35], [1640, 0.35]] },
    ],
    /** Refinement 2: how far the mountains' pyramids come toward the camera, per px of their height. */
    peakRelief: 1.8,
    /** Bottom of every strip, below the drawn area. */
    bottom: 1000,
    /** No crest rises above `y` between x0 and x1 (the content column ends about y 668 at 1376 x 768): the ridges stay clear of the text. */
    clear: { x0: 600, x1: 1200, y: 680 },
    /**
     * 4B-R3: strata (per strip: distant, mid, near): the slope steps forward in ledges every `period` design px, `depth` px deep, their
     * lines tilted by `tilt` and warped by up to `warp` px.
     */
    strata: { period: [12, 18, 26], depth: [5, 8, 12], tilt: [0.02, -0.03, 0.04], warp: 14 },
    /**
     * 4B-R3: the ridges' surface detail is the rock of Arrival's own baked terrain picture (read only, the same loaded texture): its rocky
     * part `rect` (uv x0, y0, x1, y1), tiled with mirroring, `scale` picture px per design px on each strip (distant, mid, near: farther is
     * finer), and how strongly its brightness tilts the lighting (`bump`).
     */
    terrain: { rect: [0.6, 0.3, 1.0, 1.0] as const, scale: [3.0, 2.0, 1.25] as const },
    bump: 6,
    /** 4B-R3: the rock scans repeat every this many design px on the ridges (a second layer at 0.37 of it). */
    texturePeriod: 170,
    /** 4B-R3: depth (design px) of the big rock masses on each strip (distant, mid, near). */
    masses: [30, 55, 80],
    /** 4B-R3: baked self-shadowing: the side lights' slope (rise per px across) and how far a ledge's shadow reaches, design px. */
    shadow: { tan: 0.32, reach: 60 },
    /** Glowing cracks pulse between 80 and 100% on 9 to 17 s cycles (4B-R3: only deep in the crevices, and far fainter). */
    crackPeriod: [9, 17],
} as const;

/** The rocks from floaters.glb that About reuses: a large one rising from the bottom-left corner and three small asteroids. */
export const ABOUT_ROCKS = [
    { mesh: "floater_c", px: [10, 760], depth: 220, size: 300, spin: 0, sway: 0, hero: true },
    { mesh: "floater_b", px: [52, 96], depth: 640, size: 26, spin: 1 / 120, sway: 4, hero: false },
    { mesh: "floater_a", px: [1312, 312], depth: 560, size: 46, spin: 1 / 100, sway: 5, hero: false },
    { mesh: "floater_c", px: [34, 598], depth: 520, size: 40, spin: 1 / 136, sway: 6, hero: false },
] as const;
