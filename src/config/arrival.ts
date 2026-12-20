/**
 * Arrival chapter: the approved Round 6.3 composition expressed as numbers.
 *
 * The approved picture is 1376 x 768 "design pixels", seen by a camera at the origin looking down -Z
 * with a 30 degree vertical field of view. Every layer lives in that one space, so a design pixel
 * (x, y) at depth d (distance along -Z) sits at world ( (x - 688) * PXU * d, -(y - 384) * PXU * d, -d ).
 */

export const DESIGN = { width: 1376, height: 768 } as const;

/** World units per design pixel at depth 1 (vertical FOV 30 degrees over 768 pixels). */
export const PXU = (2 * Math.tan((15 * Math.PI) / 180)) / DESIGN.height;

/** Extra picture kept around the approved frame: 15% left and right, 12% above, 20% below. */
export const OVERSCAN = { left: 206, right: 206, top: 92, bottom: 154 } as const;

/** Design-pixel rectangle that the backdrop and terrain layers cover (1788 x 1014). */
export const RECT = {
    x: -OVERSCAN.left,
    y: -OVERSCAN.top,
    width: DESIGN.width + OVERSCAN.left + OVERSCAN.right,
    height: DESIGN.height + OVERSCAN.top + OVERSCAN.bottom,
} as const;

/** Approved camera. The target is far along -Z so the pointer parallax in SceneDirector moves the camera sideways instead of turning it. */
export const ARRIVAL_CAMERA = {
    position: [0, 0, 0] as [number, number, number],
    target: [0, 0, -1000] as [number, number, number],
    fov: 30,
};

/** Centre of the approved frame in design pixels. */
export const CENTRE = { x: DESIGN.width / 2, y: DESIGN.height / 2 } as const;

/** World position of a design pixel at a given depth. */
export function designToWorld(x: number, y: number, depth: number): [number, number, number] {
    return [(x - CENTRE.x) * PXU * depth, -(y - CENTRE.y) * PXU * depth, -depth];
}

export const ASSET_BASE = "/assets/arrival";

export const ASSETS = {
    planet: {
        day: `${ASSET_BASE}/planet/earth_day.jpg`,
        night: `${ASSET_BASE}/planet/earth_night.jpg`,
        pack: `${ASSET_BASE}/planet/earth_pack.jpg`,
        net: `${ASSET_BASE}/planet/earth_net.png`,
    },
    stars: `${ASSET_BASE}/stars/stars.json`,
    floaters: {
        glb: `${ASSET_BASE}/floaters/floaters.glb`,
        diffuse: `${ASSET_BASE}/floaters/rock_diff_1k.jpg`,
        normal: `${ASSET_BASE}/floaters/rock_nor_gl_1k.jpg`,
        arm: `${ASSET_BASE}/floaters/rock_arm_1k.jpg`,
    },
    astronaut: {
        glb: `${ASSET_BASE}/astronaut/astronaut.glb`,
        pose: `${ASSET_BASE}/astronaut/pose.json`,
    },
    terrain: {
        colour: `${ASSET_BASE}/terrain/terrain_color.webp`,
        depth: `${ASSET_BASE}/terrain/terrain_depth.png`,
    },
} as const;

/**
 * Where the baked terrain files sit in design pixels. The colour file is 2x the size of the depth file.
 * Depth decodes as distance from the camera = (R + G / 255) / 255 * DEPTH_RANGE (R and G as 0-255 bytes), alpha 255 = terrain.
 */
export const TERRAIN = {
    rect: { x: -206, y: 460, width: 1788, height: 462 },
    depthSize: { width: 1788, height: 462 },
    depthRange: 1500,
    /** Mesh vertex spacing in design pixels (1 = every depth texel). */
    step: 2,
} as const;

/** Planet render depth: far enough behind everything, inside the camera's far plane (2000). */
export const BACKDROP_DEPTH = 1600;
export const STARS_DEPTH = 1580;

/**
 * The approved astronaut. It was fitted so its bounding box fills design pixels (963, 252) to (1150, 552) at depth 12, turned 200 degrees about Y.
 * `scale` and `offset` are the result of that fit (offset re-centres the model on its own bounding box).
 */
export const ASTRONAUT = {
    // The fitted box is centred on (1056.5, 402). The approved frame was captured with the simulated cursor at 0.6 * sin(1) = 0.505 of
    // its vertical range, which moves the astronaut 4 px per unit down: 402 + 2.02 = 404.02. The project reproduces the approved frame.
    centre: { x: (963 + 1150) / 2, y: (252 + 552) / 2 + 4 * 0.6 * Math.sin(1) },
    depth: 12,
    yawDeg: 200,
    scale: 1.4337504713706788,
    offset: [0.5110036730766296, -0.014976143836975098, 0.16464737057685852] as [number, number, number],
    envIntensity: 0.22,
    visorEnvIntensity: 0.1,
    glow: { size: 30, opacity: 0.38 },
    spill: { colour: "#ff8030", intensity: 0.0045, distance: 1.2, offset: 0.07 },
} as const;

/**
 * The three floating rocks. `px` is the rock's centre in design pixels, `size` its width in design pixels, `seed` the shape seed it was
 * built from (the meshes in floaters.glb are in this order). The rocks sway slowly; the approved frame caught each one
 * 5 * sin(seed) px across and 4 * sin(2 * seed) px up from `px` (applied in Floaters.tsx).
 */
export const FLOATERS = [
    { name: "floater_a", px: [636, 545], depth: 14, size: 62, seed: 3 },
    { name: "floater_b", px: [717, 462], depth: 16, size: 28, seed: 8 },
    { name: "floater_c", px: [1318, 412], depth: 13, size: 84, seed: 5 },
] as const;

/** Rock proportions and look, as approved. */
export const FLOATER_LOOK = {
    squash: 0.8, // vertical scale relative to width
    rotation: [0.5, 1.2, 0.3] as [number, number, number], // radians, order XYZ
    textureScale: 2.2,
    tint: "#8a7683",
    dust: "#a58f93",
    envIntensity: 0.8 * 0.95,
} as const;

/**
 * Milestone 2B: environmental motion. Every motion term is a sine that is exactly zero at t = 0 (or, for the rocks' sway, starts from the
 * approved frame's phase), so the first frame after loading is the approved 2A picture and every sweep stays centred on it.
 * A wave is a list of [amplitude, period in seconds] terms with different periods, so the sum never settles into an obvious loop.
 */
type Wave = readonly (readonly [number, number])[];

export const MOTION = {
    /** Longest time step the clock accepts, so a stalled or hidden tab does not jump the scene. */
    maxStep: 0.1,
    /** Time constant (s) with which the clock slows to a stop, or restarts, when reduced motion is switched. */
    settle: 0.8,

    earth: {
        /**
         * How much faster the Earth's sweep runs than the original 2B timing: 2 = twice as fast. The periods below are divided by this, so the
         * sweep still stays within the same angles (the approved city-light composition does not drift further) but is noticeable within
         * 10-15 seconds. The clouds use the same factor, so their slide over the surface keeps its proportion. It runs from the shared clock.
         */
        speed: 0.09,
        /**
         * Degrees of turn about the globe's own axis, as a limited sweep centred on the approved orientation (about 12-14 px of surface
         * travel per degree, so at most roughly 30 px). Negative turns the surface toward the sunrise first, the way the real Earth turns.
         */
        surface: [[-1.8, 240], [-0.35, 97]] as Wave,
        /** The cloud layer turns about the same axis, on average about 40% faster and on different periods, so it slowly slides over the surface (usually in the same direction). */
        cloud: [[-2.4, 229], [-0.42, 89]] as Wave,
    },

    /** Fractional gain changes. The three scatter terms are red, green and blue, each on its own period, so the air shifts hue a little instead of pulsing. */
    atmosphere: {
        scatter: [[[0.08, 131]], [[0.07, 157]], [[0.09, 109]]] as readonly Wave[],
        rim: [[0.05, 173], [0.02, 61]] as Wave,
    },

    /** Fractional gain of the glow around the sunrise. The bright core is not animated. */
    sunrise: {
        halo: [[0.09, 89], [0.03, 41]] as Wave,
        fan: [[0.06, 127]] as Wave,
        bloom: [[0.045, 103]] as Wave,
        band: [[0.045, 149]] as Wave,
    },

    /** How the planet picture is refreshed. The ray-marched shader is expensive, so each refresh is spread over several frames, one horizontal band per frame. */
    planet: {
        /** Full refreshes per second. Surface travel is about 1 px/s, so each refresh moves the picture about a tenth of a pixel. */
        refreshHz: 10,
        /** Bands per refresh at the normal and the 2x render scale; the count rises if frames get slow, never above `maxBands`. */
        bands: { 1: 4, 2: 8 } as Record<number, number>,
        maxBands: 16,
        slowFrame: 0.026,
        fastFrame: 0.0175,
    },

    stars: {
        /** Twinkle cycles are whole numbers per this many seconds, so the shader can use a wrapped clock without a jump. */
        wrap: 600,
        /** Share of stars that do not twinkle. */
        steady: 0.42,
        /** Faint stars twinkle up to this fraction of their brightness, the brightest much less. */
        amplitude: [0.1, 0.3] as const,
        /** Twinkle cycles per wrap period: 2.6 to 8 seconds per cycle. */
        cycles: [75, 230] as const,
        /** Brightness bounds of a star relative to its approved brightness. */
        limits: [0.5, 1.3] as const,
        /** Depth layers, far to near: drift amplitude in design pixels and period in seconds. Direction is shared. */
        layers: [
            { amplitude: 3, period: 430 },
            { amplitude: 6.5, period: 330 },
            { amplitude: 11, period: 250 },
        ] as const,
        /** Share of stars in each layer (far, middle, near); the brighter the star, the nearer its layer. */
        layerShare: [0.55, 0.3, 0.15] as const,
        directionDeg: -8,
        /** Stars within this many design pixels of the globe's edge do not drift (fully free beyond `limbFree`). */
        limbFixed: 12,
        limbFree: 48,
    },

    /** One entry per rock, in FLOATERS order. Rates are degrees per second about `axis`; wander is a slow drift in design pixels. */
    floaters: [
        { axis: [0.35, 1, 0.2], rate: 1.0, wander: { x: [8, 97], y: [6, 131] } },
        { axis: [1, 0.45, -0.3], rate: -1.6, wander: { x: [7, 113], y: [5, 89] } },
        { axis: [-0.25, 1, 0.5], rate: 0.7, wander: { x: [8, 127], y: [6, 103] } },
    ] as const,

    /**
     * Milestone 2C: the astronaut's zero-gravity motion, ported from the approved Round 5 motion study (the 20-second review clip).
     * Everything is a smooth, never-repeating noise path (`astronautMotion.ts` explains how it is built). The motion eases in from the
     * approved still frame, so the first frame after loading is exactly the approved 2A picture.
     */
    astronaut: {
        /** Seconds the motion takes to ease in (smoothstep) from the approved still frame. Particles and trails fade in over the same time. */
        easeIn: 6,

        /**
         * The body's drift. x and y are design pixels from the approved position (+x right, +y down); z is world units toward the camera
         * (perspective alone makes the astronaut smaller or larger, its physical size never changes). A long diagonal sweep runs up-right and
         * down-left (`alongAxis`), a smaller one crosses it (`acrossAxis`), and a slow sideways wander is added. Each term is
         * { amplitude, seed, period in seconds }; the noise inside is fractal, so the real periods vary around these.
         */
        path: {
            alongAxis: [0.82, -0.57] as const,
            acrossAxis: [0.57, 0.82] as const,
            along: { amplitude: 46, seed: 1, period: 9 },
            across: { amplitude: 20, seed: 2, period: 11.5 },
            wander: { x: 9, y: -6, seed: 7, period: 17 },
            depth: { amplitude: 1.9, seed: 3, period: 13, ripple: { amplitude: 0.5, seed: 8, period: 6 } },
        },

        /**
         * Slow coordinated turns of the whole body, in degrees, around the approved orientation: a gentle wander of its own plus a response
         * to how the body is moving (it leans into the drift and banks with sideways speed). `gain` converts design px/s (or world units/s for
         * the depth term) into degrees; each response is limited to `limit` degrees.
         */
        orient: {
            yaw: { amplitude: 6.5, seed: 4, period: 14, drift: { gain: 0.22, limit: 7 } },
            pitch: { amplitude: 3.6, seed: 5, period: 15, climb: { gain: -0.16, limit: 5 }, depth: { gain: 2.2, limit: 3 } },
            roll: { amplitude: 4.5, seed: 6, period: 12.5, bank: { gain: -0.26, limit: 7 } },
        },

        /**
         * The cliff. The approved still frame leaves the lowest boot only about 10 px above the foreground rock, and an unconstrained drift
         * would put the boots behind it about a third of the time, so two things keep the astronaut floating clear of it:
         *  - the whole drift is shifted `bias` design px (negative = up), so it is centred slightly above the approved position, and
         *  - whenever the boots would come within `margin` px of the rock's top edge, the downward part of the drift is eased off
         *    (never stopped dead: the excess is squeezed toward `knee` px). It does nothing at all while the boots are well clear.
         * `boot` is how the lowest point of the boots moves on screen with the body (px per px of drift, per degree of pitch and of roll,
         * per world unit toward the camera), measured by posing the real model. `cliff` is the rock's top edge in design pixels, [x, y],
         * measured from the final terrain at 1376 x 768, and `restBoot` is where the lowest boot point sits in the approved still frame.
         */
        ground: {
            bias: -12,
            boot: { dy: 0.974, pitch: 0.748, roll: 0.865, dz: 13.116 },
            restBoot: { x: 1074.3, y: 565.6 },
            cliff: [[880, 598], [950, 602], [1000, 602], [1030, 588], [1050, 582], [1080, 575], [1110, 573], [1140, 567], [1180, 561], [1230, 552], [1300, 542]] as readonly (readonly [number, number])[],
            margin: 11,
            knee: 3,
        },

        /** How far the whole body leans toward the cursor (2E only; the control is zero in 2C). */
        cursor: { x: 7, y: 4, yaw: 2, pitch: 1.8, rootPitch: 1, rootYaw: 1.2, headPitch: 1, headYaw: 2 },

        /**
         * Limbs. Every joint axis (rotation about x, y, z, in degrees, added to the approved pose) is a damped spring pulled toward its own slow
         * noise plus the body's turning rates, so the limbs lag behind the body, overshoot a little and differ left from right.
         * Per bone, per axis: [noise amplitude (deg), noise period (s), noise seed, spring frequency (rad/s), damping ratio,
         * response to pitch rate, to yaw rate, to roll rate (deg per deg/s)].
         */
        limbs: {
            root: [[1.2, 17, 21, 1.6, 0.6, 0, 0, 0], [1.6, 19, 22, 1.6, 0.6, 0, 0, 0], [1.6, 15, 23, 1.6, 0.6, 0, 0, 0]],
            spine: [[1.5, 13, 31, 2.0, 0.5, -0.1, 0, 0], [2.0, 16, 32, 2.0, 0.5, 0, -0.12, 0], [1.4, 12, 33, 2.0, 0.5, 0, 0, -0.1]],
            head: [[2.4, 9, 41, 2.4, 0.45, -0.18, 0, 0], [4.2, 12, 42, 2.4, 0.45, 0, -0.3, 0], [1.6, 11, 43, 2.4, 0.45, 0, 0, -0.15]],
            p_arm: [[3.6, 8.3, 51, 2.2, 0.32, 0.3, 0, 0], [2.4, 10, 52, 2.2, 0.32, 0, 0.1, 0], [3.2, 9.1, 53, 2.2, 0.32, 0, 0, 0.28]],
            p_fore: [[5.0, 7.2, 54, 2.6, 0.3, 0.35, 0, 0], [0, 1, 55, 2.6, 0.3, 0, 0, 0], [0, 1, 56, 2.6, 0.3, 0, 0, 0]],
            n_arm: [[3.2, 9.6, 61, 2.0, 0.34, 0.3, 0, 0], [2.6, 11, 62, 2.0, 0.34, 0, 0.1, 0], [3.4, 8.4, 63, 2.0, 0.34, 0, 0, 0.28]],
            n_fore: [[4.4, 8.1, 64, 2.4, 0.3, 0.35, 0, 0], [0, 1, 65, 2.4, 0.3, 0, 0, 0], [0, 1, 66, 2.4, 0.3, 0, 0, 0]],
            p_thigh: [[3.6, 11, 71, 1.8, 0.4, -0.22, 0, 0], [1.8, 13, 72, 1.8, 0.4, 0, 0, 0], [2.0, 12, 73, 1.8, 0.4, 0, 0, 0.1]],
            p_shin: [[5.4, 8.6, 74, 2.2, 0.36, -0.25, 0, 0], [0, 1, 75, 2.2, 0.3, 0, 0, 0], [0, 1, 76, 2.2, 0.3, 0, 0, 0]],
            n_thigh: [[3.9, 12, 81, 1.7, 0.4, -0.22, 0, 0], [1.7, 14, 82, 1.7, 0.4, 0, 0, 0], [2.2, 10.5, 83, 1.7, 0.4, 0, 0, -0.1]],
            n_shin: [[5.8, 9.5, 84, 2.0, 0.36, -0.25, 0, 0], [0, 1, 85, 2.0, 0.3, 0, 0, 0], [0, 1, 86, 2.0, 0.3, 0, 0, 0]],
        } as Record<string, readonly (readonly number[])[]>,

        /** The lamps' slow pulse, as approved (6.3 s per cycle, each lamp on its own phase). */
        lampPeriod: 6.3,

        /**
         * Restrained, short-lived particles: gold motes shed from the helmet, backpack and boots that keep a little of the body's speed, slow
         * under drag and turn violet as they fade (`trail`), plus faint dust drifting in a window around the astronaut (`ambient`).
         * Total points: trail + ambient.
         */
        particles: {
            trail: 64,
            ambient: 70,
            /** Share (%) of trail particles born at the helmet and at the backpack; the rest come from the boots. */
            helmetPct: 22,
            packPct: 40,
            /** Particle sizes below are in design pixels; they scale with the picture like everything else. */
            sizeScale: 1.4,
            gain: 1.5,
            gold: [1, 0.74, 0.42] as const,
            violet: [0.62, 0.46, 1] as const,
            /** The ambient window, in design pixels, centred on the astronaut's approved position. */
            window: { width: 520, height: 420, fade: 60 },
        },
    },
} as const;

/**
 * Milestone 2D: the approved Round 6.3 cosmic effects (plasma nebula, travelling pulses and knots, blue-white terrain luminescence, haze, selective bloom).
 * Everything is in design pixels. `tune` holds the values the approved effects renderer was accepted with.
 */
export const EFFECTS = {
    /** The globe's disc (centre and radius in design pixels): plasma and the sunrise bloom are weaker over it. */
    planet: { x: 1404, y: 1045.8, r: 875.4 },
    sun: { x: 860, y: 352 },
    tune: {
        plasmaGain: 1.0,
        blueGain: 1.0,
        bloomPlasma: 0.62,
        bloomBlue: 0.55,
        bloomSun: 0.6,
        bloomSmall: 1.0,
        cloudGain: 0.5,
        pulseGain: 1.6,
        hazeBlue: 1.0,
        sunGlow: 1.0,
    },
    /** Effects time = 2B clock + this (seconds), so that the opening frame already shows developed plasma and haze rather than their very first moment. */
    timeOffset: 0,
    /** Rectangles drawn into textures, [x, y, width, height]. The bloom ones add a margin around their sources for the widest glow. */
    rects: {
        sky: [-206, -92, 1788, 1014],
        ground: [-160, 440, 880, 400],
        nebula: [0, 0, 1240, 470],
        normals: [-206, 460, 930, 402],
        bloomPlasma: [-150, -150, 1676, 820],
        bloomBlue: [-330, 270, 1220, 740],
        bloomSun: [530, 22, 660, 660],
    },
    /** Bloom: weight of each pyramid level (tight to broad) for each class: plasma, blue, sunrise, small lights. */
    bloomWeights: [
        [0.38, 0.3, 0.14, 0.05, 0.02, 0.0],
        [0.0, 0.08, 0.26, 0.38, 0.3, 0.18],
        [0.04, 0.18, 0.34, 0.42, 0.34, 0.22],
        [0.55, 0.4, 0.14, 0.0, 0.0, 0.0],
    ] as readonly (readonly number[])[],
    /** Strength of the highlight sources that feed the bloom. */
    sources: { star: 0.45, rock: 0.22, sun: 0.55 },
    /** The backpack lamps' halos: design-pixel rest positions (to match each lens to its strength), their relative strength, and the lit-pixel energy of the strongest. */
    lamps: { rest: [[1107, 332, 1.0], [1063, 361, 0.94], [1066, 398, 0.92], [1114, 367, 0.59]] as readonly (readonly [number, number, number])[], energy: [5.16, 2.75, 0.52] as const },
    /**
     * Quality tiers. `scale` is the resolution of the plasma and terrain-glow textures relative to the design pixel grid (it is also capped by the
     * screen's own pixel density), `dynamicBloom` whether the plasma and blue glows get their own animated bloom (the sunrise, star and rock-edge
     * bloom is baked once and always on). The effects also step `scale` down by themselves when frames run long.
     */
    tiers: {
        high: { scale: 1.0, dynamicBloom: true },
        medium: { scale: 0.75, dynamicBloom: true },
        low: { scale: 0.5, dynamicBloom: false },
    } as Record<"high" | "medium" | "low", { scale: number; dynamicBloom: boolean }>,
    adapt: { slowMs: 38, frames: 45, step: 0.85, minScale: 0.5 },
} as const;

/**
 * 2E: how the picture answers the cursor. The ENVIRONMENT does not move with the cursor at all (no camera or layer parallax; the director's
 * pointer input in `state/experience.ts` stays at 0). Only three things answer it: the astronaut's small lean, the astronaut's particles,
 * and the plasma nebula's own light and flow (`nebula`).
 */
export const INTERACTION = {
    /**
     * Framing on screens narrower than the 16:9 picture. The Phase 1 director keeps the picture's full width in view, which on a phone leaves
     * the picture as a thin band between black bars. Here the view instead stays on the picture's height and crops the sides, panned toward
     * the astronaut and the sunrise as the screen gets narrower; on screens wider than the drawn area (about 2.33:1) it crops top and bottom instead (`drawnWidth` = the widest stretch shown). `maxHeight`: tallest stretch of the design frame shown (the drawn area has
     * 92 px above and 154 px below the 768 px picture); `panFrom` / `panSpan`: aspect ratio where panning starts and how far it takes to reach
     * full pan; `focusX`: design x the view is centred on at full pan.
     */
    framing: { maxHeight: 940, panFrom: 1.15, panSpan: 0.55, focusX: 975, drawnWidth: 1786 },
    /** Gentle follow-rate (1/s) of the smoothed cursor that drives the astronaut's lean. */
    follow: 5,
    /** Cursor fields on the astronaut's particles (design pixels): reach (gaussian sigma), push distance, spring frequency (rad/s) and damping ratio. */
    particles: { sigma: 58, push: 44, freq: 7, damping: 0.6, glow: 0.55 },
    /** Presence of the cursor eases in at `in` and out at `out` (1/s), so the particles recover calmly after the cursor leaves. */
    presence: { in: 6, out: 1.6 },
    /**
     * The plasma nebula's answer to the cursor. It is local and made of light and flow, not movement of the picture: within `sigma` design
     * pixels of the cursor the cloud map is gently swirled (`swirl` radians at the cursor, plus `wobble` px of slow turbulence), the strands
     * bend with it, and the clouds and strands brighten a little (`cloudGain`, `strandGain` as fractions). `in` / `out` (1/s) are how quickly
     * the response builds and fades, `follow` (1/s) how quickly it glides after the cursor. With the cursor away everything is exactly the
     * approved nebula.
     */
    nebula: { sigma: 120, swirl: 0.16, wobble: 9, cloudGain: 0.3, strandGain: 0.45, in: 2.6, out: 1.1, follow: 4 },
} as const;
