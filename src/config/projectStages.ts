import type { ProjectsMode, WorldId } from "./projectWorlds";
import { ASSIGNMENTS, LOOKS } from "./projectWorlds";
import type { ProjectId } from "./projectsData";

/**
 * Projects: the place a project is shown in, and the journey there and back, as data. The machinery (three/scenes/projects/visit.ts, the
 * platform, the showcase) is one for all projects and knows none of them; what makes each world its own stands here:
 *
 *   palette    the colours of the interface and of the platform's light
 *   enter      the journey's moments, in seconds of its own clock; `leave`, the way back
 *   way        how the eye comes: where the world is on the screen, and how large, on the way (two points that draw the path) and at the end
 *   light, sky the world's light and what stands behind it
 *   platform   which of the shapes (three/scenes/projects/platform.ts), and where
 *   ground     what grows and lies round it
 *
 * Positions and sizes are design px of the 1376 x 768 frame, as everywhere in this chapter; `tall` is the portrait frame.
 *
 * A project without an entry here is shown on a stage made from its world's own colours (stageFor), so a new one works with its data alone.
 */
type Rgb = readonly [number, number, number];
export interface Pose {
    /** The world's centre and radius on the screen. */
    x: number;
    y: number;
    r: number;
}
type Span = readonly [number, number];

export type PlatformStyle = "forge" | "atlas" | "lattice";
/** `crystals` on a ridge of dark rock, or `modules`: hexagonal columns that stand like basalt, lit in their joints. */
export type FormationKind = "crystals" | "modules";

export interface ProjectStage {
    palette: {
        /** CSS colours of the interface: the accent, a lighter and a darker one of its family, and the second colour. */
        accent: string;
        light: string;
        deep: string;
        second: string;
        /** The same two as light (linear), for the platform, the ground and the air. */
        glow: Rgb;
        spark: Rgb;
    };
    enter: {
        seconds: number;
        /** The world answers: its light, its ring, what gathers round it. */
        wake: Span;
        gather: Span;
        /** The eye travels. */
        travel: Span;
        /** The other worlds drift out of sight. */
        others: Span;
        /** Through the outer air: it thickens, and clears. */
        air: readonly [number, number, number];
        /** The platform comes up out of the haze; its lights come on. */
        platform: Span;
        lights: Span;
        ground: Span;
        /** The words and the screens may come in (the interface has its own stagger from here). */
        interface: number;
    };
    leave: { seconds: number; platform: Span; travel: Span; others: Span; air: readonly [number, number, number]; /** The archive's own words come back. */ interface: number };
    way: Record<ProjectsMode, { near: Pose; over: Pose; place: Pose }>;
    /** While the eye comes round it, the world turns under it by this much more (turns); the thickness of its air on the way. */
    round: number;
    haze: number;
    /** The colour its air takes on for one who is near (its own look is for the distance); and the haze one flies through. */
    air: Rgb;
    fog: Rgb;
    /** Toward the light, in the showcase (x right, y up, z toward the eye). */
    light: Rgb;
    /** The world's ring in the showcase: how far it is tipped, its lean, its light; and how awake the world stays. */
    ring: { tilt: number; roll: number; light: number };
    awake: number;
    /** The neutron star, far behind now: its place, size and light; the nebula's spread and light, and a wash of the world's own colour in it. */
    sky: { star: Record<ProjectsMode, { x: number; y: number; k: number }>; starLight: number; spread: number; nebula: number; wash: Rgb; washK: number };
    platform: { style: PlatformStyle; place: Record<ProjectsMode, Pose>; tilt: number };
    /** What stands at the foot of the page: what the rocks catch, the heat in their cracks, the crystals' two colours. */
    ground: { kind: FormationKind; rock: Rgb; vein: Rgb; foot: Rgb; tip: Rgb };
}

const ENTER = {
    seconds: 9.6,
    wake: [0, 1.5],
    gather: [0.15, 4.6],
    travel: [0.7, 8.4],
    others: [2.6, 5.4],
    air: [3.6, 5.5, 7.8],
    platform: [5.2, 8.5],
    lights: [5.9, 8.5],
    ground: [5.7, 8.9],
    interface: 7.5,
} as const satisfies ProjectStage["enter"];

const LEAVE = {
    seconds: 7.6,
    platform: [0.7, 3.4],
    travel: [0.9, 7.4],
    others: [3.0, 6.2],
    air: [1.6, 3.0, 4.8],
    interface: 5.6,
} as const satisfies ProjectStage["leave"];

const PLATFORM: Record<ProjectsMode, Pose> = { wide: { x: 944, y: 449, r: 350 }, tall: { x: 750, y: 700, r: 268 } };

export const STAGES: Partial<Record<ProjectId, ProjectStage>> = {
    /**
     * The dark world of plates and currents: electric blue and violet. Nothing here is round: hexagonal plates for a deck, columns for the
     * ground, a ring of short lit pieces, air in facets. The eye comes down more steeply, over the pole, and the world turns the most.
     */
    "ai-portfolio-generator": {
        palette: { accent: "#6f8dff", light: "#cdd8ff", deep: "#1b1f74", second: "#b45cff", glow: [0.13, 0.36, 1.55], spark: [0.72, 0.2, 1.5] },
        enter: { ...ENTER, seconds: 9.8, travel: [0.7, 8.6], air: [3.4, 5.2, 7.7], platform: [5.3, 8.7], lights: [6.1, 8.9], interface: 7.7 },
        leave: LEAVE,
        way: {
            wide: { near: { x: 1130, y: 400, r: 260 }, over: { x: 900, y: 1560, r: 2000 }, place: { x: 980, y: 318, r: 232 } },
            tall: { near: { x: 900, y: 500, r: 200 }, over: { x: 800, y: 1500, r: 1600 }, place: { x: 764, y: 420, r: 196 } },
        },
        round: 0.24,
        haze: 0.85,
        air: [0.2, 0.32, 1.5],
        fog: [0.045, 0.05, 0.3],
        light: [-0.5, 0.45, 0.74],
        ring: { tilt: 0.3, roll: -0.36, light: 1.15 },
        awake: 0.3,
        sky: { star: { wide: { x: 600, y: 90, k: 0.18 }, tall: { x: 560, y: 60, k: 0.18 } }, starLight: 0.35, spread: 1.5, nebula: 0.3, wash: [0.1, 0.09, 1.0], washK: 0.62 },
        platform: { style: "lattice", place: { wide: { x: 944, y: 446, r: 330 }, tall: { x: 750, y: 700, r: 262 } }, tilt: 0.19 },
        ground: { kind: "modules", rock: [0.3, 0.35, 1], vein: [0.2, 0.4, 1], foot: [0.15, 0.4, 1.6], tip: [0.7, 0.3, 1.4] },
    },
    /**
     * The great emerald world: the longest way in, through the thickest air, since it already fills the foreground when it is chosen. Its
     * deck is a map with pulses running along the streets; green crystals on dark rock, orange only in the faults.
     */
    civicpulse: {
        palette: { accent: "#25d36c", light: "#a6ffc6", deep: "#06421f", second: "#ff9a3c", glow: [0.05, 1.1, 0.3], spark: [1.25, 0.46, 0.06] },
        enter: { ...ENTER, seconds: 10.4, wake: [0, 1.7], gather: [0.15, 4.2], travel: [0.7, 9.1], others: [3.2, 5.6], air: [2.9, 5.3, 8.4], platform: [5.9, 9.2], lights: [6.4, 9.0], ground: [6.3, 9.6], interface: 8.2 },
        leave: { ...LEAVE, seconds: 8, travel: [0.9, 7.8], interface: 6 },
        way: {
            wide: { near: { x: 520, y: 700, r: 640 }, over: { x: 760, y: 1500, r: 1750 }, place: { x: 952, y: 372, r: 306 } },
            tall: { near: { x: 700, y: 900, r: 560 }, over: { x: 720, y: 1500, r: 1500 }, place: { x: 752, y: 470, r: 238 } },
        },
        round: 0.07,
        haze: 0.95,
        air: [0.05, 0.95, 0.36],
        fog: [0.015, 0.2, 0.085],
        light: [-0.55, 0.62, 0.56],
        ring: { tilt: 0.2, roll: -0.1, light: 1.1 },
        awake: 0.16,
        sky: { star: { wide: { x: 596, y: 92, k: 0.2 }, tall: { x: 560, y: 60, k: 0.2 } }, starLight: 0.4, spread: 1.25, nebula: 0.34, wash: [0.03, 0.42, 0.2], washK: 0.5 },
        platform: { style: "atlas", place: { wide: { x: 944, y: 449, r: 362 }, tall: { x: 750, y: 700, r: 272 } }, tilt: 0.145 },
        ground: { kind: "crystals", rock: [0.2, 0.5, 0.3], vein: [1, 0.36, 0.05], foot: [0.1, 1.5, 0.4], tip: [0.16, 0.95, 0.5] },
    },
    /** The ringed crystal world: a round forge of dark metal with molten channels; amber and rose crystals on lava rock. */
    skillsetu: {
        palette: { accent: "#ff8a2a", light: "#ffc27a", deep: "#7a2c06", second: "#e2559a", glow: [1.5, 0.46, 0.06], spark: [1.3, 0.22, 0.42] },
        enter: ENTER,
        leave: LEAVE,
        way: {
            wide: { near: { x: 930, y: 270, r: 300 }, over: { x: 430, y: 1330, r: 1900 }, place: { x: 972, y: 326, r: 246 } },
            tall: { near: { x: 800, y: 330, r: 200 }, over: { x: 600, y: 1360, r: 1500 }, place: { x: 768, y: 430, r: 205 } },
        },
        round: 0.16,
        haze: 0.8,
        air: [0.5, 0.2, 0.62],
        fog: [0.17, 0.035, 0.16],
        light: [-0.62, 0.5, 0.6],
        ring: { tilt: 0.17, roll: -0.17, light: 0.3 },
        awake: 0.12,
        sky: { star: { wide: { x: 590, y: 96, k: 0.24 }, tall: { x: 560, y: 60, k: 0.24 } }, starLight: 0.45, spread: 1.4, nebula: 0.3, wash: [0.5, 0.05, 0.95], washK: 0.4 },
        platform: { style: "forge", place: PLATFORM, tilt: 0.135 },
        ground: { kind: "crystals", rock: [0.72, 0.24, 0.13], vein: [1, 0.32, 0.05], foot: [1.9, 0.42, 0.04], tip: [0.95, 0.12, 0.62] },
    },
};

/** A stage for a project that has none of its own yet: its world's colours on the round platform. */
function made(world: WorldId): ProjectStage {
    const look = LOOKS[world];
    const css = (c: readonly number[], k: number) => `rgb(${c.map((v) => Math.round(255 * Math.min(1, Math.max(0, v * k)) ** (1 / 2.2))).join(" ")})`;
    const base = STAGES.skillsetu!;
    return {
        ...base,
        palette: { accent: css(look.ember, 0.9), light: css(look.ember.map((v) => 0.35 + 0.65 * v), 1), deep: css(look.ember, 0.12), second: css(look.air, 0.8), glow: look.ember.map((v) => v * 1.4) as unknown as Rgb, spark: look.air },
        air: look.air,
        fog: look.air.map((v) => v * 0.35) as unknown as Rgb,
        ring: { tilt: look.ring?.tilt ?? 0.2, roll: look.ring?.roll ?? -0.2, light: 1.2 },
        sky: { ...base.sky, wash: look.air },
        ground: { kind: "crystals", rock: look.ember, vein: look.ember, foot: look.ember, tip: look.air },
    };
}

const made_ = new Map<ProjectId, ProjectStage>();
export function stageFor(project: ProjectId): ProjectStage {
    const own = STAGES[project];
    if (own) return own;
    let stage = made_.get(project);
    if (!stage) {
        const world = (Object.keys(ASSIGNMENTS) as WorldId[]).find((id) => ASSIGNMENTS[id].projectId === project);
        stage = made(world ?? "planet-04");
        made_.set(project, stage);
    }
    return stage;
}
