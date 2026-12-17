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
} as const;