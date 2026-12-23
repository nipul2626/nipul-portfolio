import type { ProjectId } from "./projectsData";

/**
 * Projects, "The Planetary Archive": the worlds as data, in three separate tables that share one stable id.
 *
 *   ASSIGNMENTS   which project a world carries, if any
 *   ORBITS        where it stands and how it moves
 *   LOOKS         what it is made of
 *
 * The scene (three/scenes/projects) only reads them. To give a new project a home:
 *   1. add the project to PROJECTS (projectsData.ts);
 *   2. set one reserved world here to { status: "assigned", projectId: "<its id>" }.
 * Nothing else changes: an assigned world gets its clearer air, stronger light and its place in the chapter's list from its status
 * (PRESENCE), and keeps its own surface, orbit, moons and rings.
 */
export type WorldId = "planet-01" | "planet-02" | "planet-03" | "planet-04" | "planet-05" | "planet-06";

export type WorldAssignment = { status: "assigned"; projectId: ProjectId } | { status: "reserved"; projectId: null };

export const ASSIGNMENTS: Record<WorldId, WorldAssignment> = {
    /** The ringed crystal world. */
    "planet-01": { status: "assigned", projectId: "skillsetu" },
    /** The great world in the foreground: settlements joined into one network. */
    "planet-02": { status: "assigned", projectId: "civicpulse" },
    /** The dark world lit by its own currents. */
    "planet-03": { status: "assigned", projectId: "ai-portfolio-generator" },
    /** The rust world. */
    "planet-04": { status: "reserved", projectId: null },
    /** The green world, nearest the star. */
    "planet-05": { status: "reserved", projectId: null },
    /** The volcanic ringed world. */
    "planet-06": { status: "reserved", projectId: null },
};

/** How strongly a world stands out, by status: its own light, its air, its halo. Reserved worlds are complete, only quieter. */
export const PRESENCE: Record<WorldAssignment["status"], { glow: number; air: number; halo: number }> = {
    assigned: { glow: 1, air: 1, halo: 1 },
    reserved: { glow: 0.78, air: 0.72, halo: 0.5 },
};

/** The two compositions: `wide`, the reference; `tall`, portrait screens. */
export type ProjectsMode = "wide" | "tall";

/**
 * A world's way round the neutron star: a circle in a plane of its own, seen in perspective. For the direction `a` on it, the star at 0,
 *
 *   distance  d = 1 - near * sin(a)          (1 is the star's; what is nearer is larger, wider of the star and drawn in front)
 *   place     (radius * cos(a), radius * cos(inclination) * sin(a)) / d, leaned by `lean`
 *   size      size / d
 *
 * The phases are the chapter's composition: the worlds stand there when it opens, and move on from there.
 */
export interface OrbitPath {
    /** Radius of the orbit (design px of the 1376 x 768 frame; the star stands at STAR.x, STAR.y in both compositions). */
    radius: number;
    /** How far its plane is tipped away from the eye (rad): 0, a full circle; 1.57, seen from the edge. Its lean on the screen. */
    inclination: number;
    lean: number;
    /** How much nearer than the star it comes at its nearest (share of the star's distance). */
    near: number;
    /** Where the world stands on it when the chapter opens (rad, clockwise from the right). */
    phase: number;
    /** The world's radius at the star's distance (design px). */
    size: number;
}

export interface MoonSpec {
    /** Distance and radius in the world's radii; seconds for a turn; where it starts (rad); the tilt and roll of its path. */
    a: number;
    r: number;
    period: number;
    phase: number;
    tilt: number;
    roll: number;
    /** Its rock: 0 grey, 1 warm, 2 teal. */
    tint: number;
}

export interface WorldOrbit {
    path: Record<ProjectsMode, OrbitPath>;
    /** Seconds of one revolution round the star. Inner worlds are quicker. All go the same way. */
    year: number;
    /**
     * Its own turning: seconds of one turn of the ground, and of the clouds over it (never the same); the axis (rad); where each starts
     * (turns; the clouds with the ground if not given).
     */
    spin: { ground: number; clouds: number; tilt: number; roll: number; start: number; sky?: number };
    moons: readonly MoonSpec[];
}

/**
 * The orbits are chosen so that no world ever passes over the chapter's words, in either composition, and none comes so near the star
 * that it is lost in its light. The great foreground world is the exception in one thing only: its year is ten hours, so that it stays
 * the page's foreground for as long as anyone looks.
 */
export const ORBITS: Record<WorldId, WorldOrbit> = {
    "planet-01": {
        path: {
            wide: { radius: 337.7, inclination: 0.993, lean: -0.3, near: 0.15, phase: -0.5746, size: 75.7 },
            tall: { radius: 251.2, inclination: 1.2, lean: -0.36, near: 0.2, phase: -0.4888, size: 61.3 },
        },
        year: 2100,
        spin: { ground: 190, clouds: 140, tilt: 0.28, roll: 0.3, start: 0.07 },
        moons: [],
    },
    "planet-02": {
        path: {
            wide: { radius: 461.5, inclination: 1.28, lean: -0.3, near: 0.75, phase: 2.2105, size: 168.1 },
            tall: { radius: 635, inclination: 1.28, lean: -0.2, near: 0.75, phase: 1.7466, size: 109.9 },
        },
        year: 36000,
        spin: { ground: 900, clouds: 640, tilt: 0.55, roll: -0.35, start: 0.79, sky: 0.27 },
        moons: [],
    },
    "planet-03": {
        path: {
            wide: { radius: 485.5, inclination: 1.232, lean: -0.3, near: 0.35, phase: 0.7568, size: 69.1 },
            tall: { radius: 225.6, inclination: 0.85, lean: -0.05, near: 0.45, phase: 0.8435, size: 46.5 },
        },
        year: 3300,
        spin: { ground: 230, clouds: 165, tilt: 0.12, roll: -0.18, start: 0.53 },
        moons: [{ a: 1.32, r: 0.165, period: 170, phase: 0.55, tilt: 1.12, roll: 0.2, tint: 1 }],
    },
    "planet-04": {
        path: {
            wide: { radius: 267, inclination: 0.95, lean: 0.4, near: 0.1, phase: 3.09, size: 85.6 },
            tall: { radius: 205.7, inclination: 0.993, lean: -0.05, near: 0.25, phase: -2.7761, size: 63.2 },
        },
        year: 1500,
        spin: { ground: 210, clouds: 150, tilt: 0.2, roll: 0.22, start: 0.42 },
        moons: [{ a: 1.36, r: 0.115, period: 190, phase: -0.42, tilt: 1.05, roll: -0.12, tint: 0 }],
    },
    "planet-05": {
        path: {
            wide: { radius: 264.8, inclination: 0.993, lean: -0.1, near: 0.15, phase: 2.936, size: 74.6 },
            tall: { radius: 228.1, inclination: 0.898, lean: 0, near: 0.35, phase: 2.3538, size: 52.6 },
        },
        year: 1620,
        spin: { ground: 170, clouds: 120, tilt: 0.1, roll: 0.12, start: 0.6 },
        moons: [{ a: 1.3, r: 0.155, period: 150, phase: 2.42, tilt: 1.0, roll: 0.35, tint: 2 }],
    },
    "planet-06": {
        path: {
            wide: { radius: 280.7, inclination: 0.993, lean: -0.1, near: 0.35, phase: 1.26, size: 79.3 },
            tall: { radius: 236.1, inclination: 0.7, lean: -0.2, near: 0.45, phase: 1.442, size: 52.05 },
        },
        year: 1740,
        spin: { ground: 260, clouds: 195, tilt: 0.05, roll: -0.95, start: 0.96 },
        moons: [
            { a: 1.56, r: 0.235, period: 300, phase: 0.42, tilt: 1.22, roll: 0.3, tint: 1 },
            { a: 1.72, r: 0.085, period: 240, phase: -0.72, tilt: 1.2, roll: 0.14, tint: 0 },
            { a: 1.98, r: 0.075, period: 280, phase: 3.0, tilt: 1.25, roll: 0.1, tint: 0 },
            { a: 1.18, r: 0.08, period: 210, phase: 1.55, tilt: 0.86, roll: 0.0, tint: 0 },
        ],
    },
};

export interface RingSpec {
    /** What it is made of: `dust` (the default), a few fine `lines` along which pulses run, or `modules`, short lit pieces in lanes. */
    kind?: "dust" | "lines" | "modules";
    /** The share of its light it has while nobody is near (the default is all of it). */
    rest?: number;
    /** Inner and outer edge in the world's radii. */
    inner: number;
    outer: number;
    /** How far the ring is tipped from edge-on (rad), and its lean on screen. */
    tilt: number;
    roll: number;
    /** Seconds for a turn (it turns with its world). */
    period: number;
    /** Colours, inner to outer (linear light), and how solid it is. */
    inside: readonly [number, number, number];
    outside: readonly [number, number, number];
    body: number;
    light: number;
    seed: number;
}

export interface WorldLook {
    /** Its surface maps: public/assets/projects/planets/<name>_colour.webp and <name>_relief.webp. */
    surface: "rust" | "green" | "crystal" | "volcanic" | "electric" | "civic";
    /** A tint over its ground. */
    tone: readonly [number, number, number];
    /** The light that comes from the ground (lava, currents, settlements): its colour at medium heat, and how much there is. */
    ember: readonly [number, number, number];
    emberGain: number;
    /** A second colour for that light, where the ground itself is orange (faults through a green world). */
    fault?: readonly [number, number, number];
    /** Air: its colour, thickness (radii), and how far round the limb it shines. */
    air: readonly [number, number, number];
    airDepth: number;
    airReach: number;
    /** Clouds: colour and share. */
    cloud: readonly [number, number, number];
    cloudGain: number;
    /** Relief strength, how much it mirrors the star (seas), the light it stands in. */
    relief: number;
    gloss: number;
    sun: number;
    /** The light's way toward the eye: 0, straight from the side of the star; 1, from the front. */
    lift: number;
    /** Threads of light in the air round it (0 none). */
    aura: number;
    /** Crystals grow from it. */
    crystals: boolean;
    ring: RingSpec | null;
}

export const LOOKS: Record<WorldId, WorldLook> = {
    /** Cold slate crust over molten amber; rose crystals; a ring of pink and gold. */
    "planet-01": {
        surface: "crystal", tone: [1.05, 0.88, 0.95], ember: [1, 0.36, 0.05], emberGain: 1.7, air: [1.15, 0.42, 0.5], airDepth: 0.042, airReach: 0.35,
        cloud: [0.62, 0.42, 0.62], cloudGain: 0.7, relief: 1.05, gloss: 0.04, sun: 0.92, lift: 0.46, aura: 0, crystals: true,
        ring: { inner: 1.42, outer: 2.32, tilt: 0.24, roll: -0.3, period: 190, inside: [1.25, 0.5, 0.3], outside: [0.85, 0.3, 0.72], body: 0.58, light: 1.0, seed: 3 },
    },
    /** Emerald continents joined by one bright network, orange faults beneath, pale storms; a fine green ring. */
    "planet-02": {
        surface: "civic", tone: [0.85, 1, 0.85], ember: [0.1, 1, 0.3], emberGain: 1.35, fault: [1, 0.36, 0.045], air: [0.06, 1.0, 0.34], airDepth: 0.02, airReach: 0.3,
        cloud: [0.5, 0.6, 0.5], cloudGain: 0.62, relief: 1.2, gloss: 0.3, sun: 0.78, lift: 0.1, aura: 0, crystals: false,
        ring: { kind: "lines", rest: 0.3, inner: 1.12, outer: 1.62, tilt: 0.3, roll: 0.12, period: 420, inside: [0.12, 1.3, 0.42], outside: [0.5, 1.2, 0.3], body: 0, light: 1, seed: 5 },
    },
    /** Dark plates of blue and violet with currents in their joints. */
    "planet-03": {
        surface: "electric", tone: [0.95, 0.92, 1.1], ember: [0.08, 0.34, 1], emberGain: 2.1, air: [0.22, 0.34, 1.6], airDepth: 0.045, airReach: 0.55,
        cloud: [0.32, 0.28, 0.55], cloudGain: 0.5, relief: 1.15, gloss: 0.05, sun: 0.85, lift: 0.22, aura: 0, crystals: false,
        ring: { kind: "modules", rest: 0.4, inner: 1.36, outer: 1.86, tilt: 0.36, roll: 0.3, period: 340, inside: [0.18, 0.5, 1.5], outside: [0.62, 0.22, 1.4], body: 0, light: 0.9, seed: 6 },
    },
    "planet-04": {
        surface: "rust", tone: [0.92, 0.55, 0.4], ember: [1, 0.34, 0.05], emberGain: 1.2, air: [0.75, 0.3, 0.7], airDepth: 0.035, airReach: 0.3,
        cloud: [0.6, 0.36, 0.42], cloudGain: 0.8, relief: 1, gloss: 0.04, sun: 0.8, lift: 0.36, aura: 0, crystals: false, ring: null,
    },
    /** Moss and old gold: the quieter green, beside the emerald world. */
    "planet-05": {
        surface: "green", tone: [0.95, 0.85, 0.42], ember: [1, 0.6, 0.06], emberGain: 1.1, air: [0.42, 0.75, 0.14], airDepth: 0.045, airReach: 0.5,
        cloud: [0.5, 0.42, 0.36], cloudGain: 0.85, relief: 1, gloss: 0.04, sun: 0.8, lift: 0.36, aura: 0.45, crystals: false, ring: null,
    },
    "planet-06": {
        surface: "volcanic", tone: [0.85, 0.34, 0.2], ember: [1, 0.3, 0.035], emberGain: 2.3, air: [1.0, 0.26, 0.22], airDepth: 0.03, airReach: 0.3,
        cloud: [0.4, 0.24, 0.24], cloudGain: 0.5, relief: 1.1, gloss: 0.04, sun: 0.8, lift: 0.3, aura: 0, crystals: false,
        ring: { inner: 1.3, outer: 2.28, tilt: 0.235, roll: -0.235, period: 260, inside: [1.5, 0.52, 0.1], outside: [1.05, 0.2, 0.12], body: 0.42, light: 1.05, seed: 8 },
    },
};

export const WORLD_IDS = Object.keys(ASSIGNMENTS) as WorldId[];

/** The worlds that carry a project, in reading order. */
export const assignedWorlds = () => WORLD_IDS.flatMap((id) => (ASSIGNMENTS[id].status === "assigned" ? [{ id, projectId: ASSIGNMENTS[id].projectId as ProjectId }] : []));
