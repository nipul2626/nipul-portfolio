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

export interface WorldPlace {
    /** Centre and radius in design px (the 1376 x 768 frame; the star stands at STAR.x, STAR.y in both compositions). */
    x: number;
    y: number;
    r: number;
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
    place: Record<ProjectsMode, WorldPlace>;
    /** Distance from the eye; the star is at 1. It decides what passes in front of what, and the parallax of the journey here. */
    depth: number;
    /** It drifts along its path round the star: how far to each side (design px), and the seconds of one there and back. */
    drift: { reach: number; period: number };
    /** Seconds of one turn of the ground, and of the clouds over it; the axis (rad); where each starts (turns; the clouds with the ground if not given). */
    spin: { ground: number; clouds: number; tilt: number; roll: number; start: number; sky?: number };
    /** A world held by the star does not turn: it only rocks, this far to each side (rad), in so many seconds. Replaces `spin.ground`. */
    sway?: { reach: number; period: number };
    moons: readonly MoonSpec[];
}

export const ORBITS: Record<WorldId, WorldOrbit> = {
    "planet-01": {
        place: { wide: { x: 973, y: 178, r: 70 }, tall: { x: 926, y: 236, r: 56 } },
        depth: 1.22,
        drift: { reach: 7, period: 170 },
        spin: { ground: 420, clouds: 300, tilt: 0.28, roll: 0.3, start: 0.07 },
        sway: { reach: 0.2, period: 260 },
        moons: [],
    },
    "planet-02": {
        place: { wide: { x: 168, y: 803, r: 422 }, tall: { x: 470, y: 1100, r: 420 } },
        depth: 0.34,
        drift: { reach: 5, period: 260 },
        spin: { ground: 1500, clouds: 1050, tilt: 0.55, roll: -0.35, start: 0.79, sky: 0.27 },
        moons: [],
    },
    "planet-03": {
        place: { wide: { x: 1237, y: 346, r: 91 }, tall: { x: 984, y: 500, r: 70 } },
        depth: 0.86,
        drift: { reach: 7, period: 210 },
        spin: { ground: 520, clouds: 380, tilt: 0.12, roll: -0.18, start: 0.53 },
        moons: [{ a: 1.32, r: 0.165, period: 230, phase: 0.55, tilt: 1.12, roll: 0.2, tint: 1 }],
    },
    "planet-04": {
        place: { wide: { x: 500, y: 247, r: 86 }, tall: { x: 572, y: 316, r: 58 } },
        depth: 1.12,
        drift: { reach: 7, period: 190 },
        spin: { ground: 460, clouds: 330, tilt: 0.2, roll: 0.22, start: 0.42 },
        moons: [{ a: 1.36, r: 0.115, period: 260, phase: -0.42, tilt: 1.05, roll: -0.12, tint: 0 }],
    },
    "planet-05": {
        place: { wide: { x: 487, y: 401, r: 77 }, tall: { x: 536, y: 478, r: 70 } },
        depth: 0.94,
        drift: { reach: 6, period: 150 },
        spin: { ground: 380, clouds: 270, tilt: 0.1, roll: 0.12, start: 0.6 },
        moons: [{ a: 1.3, r: 0.155, period: 200, phase: 2.42, tilt: 1.0, roll: 0.35, tint: 2 }],
    },
    "planet-06": {
        place: { wide: { x: 900, y: 549, r: 119 }, tall: { x: 868, y: 650, r: 94 } },
        depth: 0.62,
        drift: { reach: 6, period: 230 },
        spin: { ground: 640, clouds: 480, tilt: 0.05, roll: -0.95, start: 0.96 },
        moons: [
            { a: 1.56, r: 0.235, period: 420, phase: 0.42, tilt: 1.22, roll: 0.3, tint: 1 },
            { a: 1.72, r: 0.085, period: 330, phase: -0.72, tilt: 1.2, roll: 0.14, tint: 0 },
            { a: 1.98, r: 0.075, period: 380, phase: 3.0, tilt: 1.25, roll: 0.1, tint: 0 },
            { a: 1.18, r: 0.08, period: 300, phase: 1.55, tilt: 0.86, roll: 0.0, tint: 0 },
        ],
    },
};

export interface RingSpec {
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
    "planet-01": {
        surface: "crystal", tone: [0.98, 0.72, 0.86], ember: [1, 0.44, 0.1], emberGain: 1.25, air: [1.0, 0.5, 0.95], airDepth: 0.05, airReach: 0.35,
        cloud: [0.66, 0.5, 0.86], cloudGain: 0.9, relief: 1, gloss: 0.08, sun: 0.95, lift: 0.5, aura: 0, crystals: true,
        ring: { inner: 1.42, outer: 2.32, tilt: 0.24, roll: -0.3, period: 240, inside: [1.05, 0.62, 0.78], outside: [0.72, 0.4, 0.86], body: 0.62, light: 1.0, seed: 3 },
    },
    "planet-02": {
        surface: "civic", tone: [0.42, 0.52, 0.9], ember: [1, 0.42, 0.085], emberGain: 2.1, air: [0.42, 0.42, 1.5], airDepth: 0.02, airReach: 0.3,
        cloud: [0.62, 0.5, 0.84], cloudGain: 0.62, relief: 1.15, gloss: 0.5, sun: 0.72, lift: 0.1, aura: 0, crystals: false, ring: null,
    },
    "planet-03": {
        surface: "electric", tone: [0.62, 0.62, 0.78], ember: [0.07, 0.36, 1], emberGain: 1.7, air: [0.2, 0.46, 1.6], airDepth: 0.045, airReach: 0.55,
        cloud: [0.42, 0.36, 0.55], cloudGain: 0.7, relief: 1.1, gloss: 0.05, sun: 0.7, lift: 0.18, aura: 0, crystals: false, ring: null,
    },
    "planet-04": {
        surface: "rust", tone: [1, 0.68, 0.52], ember: [1, 0.4, 0.07], emberGain: 1.35, air: [0.8, 0.52, 1.1], airDepth: 0.04, airReach: 0.3,
        cloud: [0.85, 0.6, 0.72], cloudGain: 0.9, relief: 1, gloss: 0.06, sun: 0.85, lift: 0.36, aura: 0, crystals: false, ring: null,
    },
    "planet-05": {
        surface: "green", tone: [0.8, 0.95, 0.7], ember: [1, 0.62, 0.06], emberGain: 1.35, air: [0.1, 1.05, 0.38], airDepth: 0.06, airReach: 0.65,
        cloud: [0.72, 0.46, 0.66], cloudGain: 0.95, relief: 1, gloss: 0.06, sun: 0.9, lift: 0.36, aura: 1, crystals: false, ring: null,
    },
    "planet-06": {
        surface: "volcanic", tone: [0.95, 0.42, 0.28], ember: [1, 0.34, 0.045], emberGain: 2.4, air: [1.0, 0.36, 0.5], airDepth: 0.03, airReach: 0.3,
        cloud: [0.5, 0.36, 0.42], cloudGain: 0.5, relief: 1.1, gloss: 0.04, sun: 0.85, lift: 0.3, aura: 0, crystals: false,
        ring: { inner: 1.3, outer: 2.28, tilt: 0.235, roll: -0.235, period: 300, inside: [1.5, 0.62, 0.16], outside: [1.15, 0.3, 0.2], body: 0.42, light: 1.15, seed: 8 },
    },
};

export const WORLD_IDS = Object.keys(ASSIGNMENTS) as WorldId[];

/** The worlds that carry a project, in reading order. */
export const assignedWorlds = () => WORLD_IDS.flatMap((id) => (ASSIGNMENTS[id].status === "assigned" ? [{ id, projectId: ASSIGNMENTS[id].projectId as ProjectId }] : []));
