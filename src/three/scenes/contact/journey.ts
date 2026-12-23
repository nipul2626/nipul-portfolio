import { CONTACT_BACK, CONTACT_PLACES, CONTACT_SCENE, COSMOS, type Foreground } from "@/config/contact";
import { STAR } from "@/config/projects";
import { distanceAt, PROJECTS_TO_CONTACT as J } from "@/config/projectsToContact";
import { partOf } from "@/config/skillsToProjects";
import type { ProjectsLayout } from "@/three/scenes/projects/layout";
import { RESTING, type FrameState } from "@/three/scenes/projects/rig";

/** What the cosmos (cosmos.ts) shows at one moment. */
export interface CosmosFrame {
    mode: ProjectsLayout["mode"];
    /** How far the eye still has to go, and to the side (design px at the star's depth). 0 on the page. */
    left: number;
    side: { x: number; y: number };
    sky: { x: number; y: number; scale: number; light: number };
    stars: number;
    galaxy: { x: number; y: number; r: number; light: number; turn: number };
    /** How far Projects' worlds have come to their places here. */
    worlds: number;
    limb: number;
    /** Light of what is near: loose light, rocks. */
    motes: number;
}

export type ContactFrame = Pick<FrameState, "eye" | "nebula" | "star" | "stars" | "belt" | "near" | "motes"> & { cosmos: CosmosFrame };

const END = 1e3;

/**
 * Contact's whole picture at moment `t` of the journey from Projects, as a pure function of the clock: at 0 it is Projects' own page,
 * exactly; from the end of the journey on (and on every other way in) it is Contact's. `time` is the chapter's clock.
 */
export function contactAt(t: number | null, layout: ProjectsLayout, time: number): ContactFrame {
    const at = t ?? END;
    const P = CONTACT_PLACES[layout.mode];
    const W = CONTACT_PLACES.wide.galaxy;
    const { cx, cy } = layout;
    const left = distanceAt(at);
    const back = CONTACT_BACK - left;
    const home = back / CONTACT_BACK;
    // Where the eye ends to the side: there, the star stands where the galaxy's heart is on the page.
    const ex = STAR.x - cx - (P.galaxy.x - cx) * (1 + CONTACT_BACK);
    const ey = STAR.y - cy - (P.galaxy.y - cy) * (1 + CONTACT_BACK);
    const near = 1 / (1 + back);
    const far = COSMOS.depth / (COSMOS.depth - left);
    const rest = { x: P.galaxy.x - W.x, y: P.galaxy.y - W.y };
    const away = 1 - partOf(at, J.nebula);
    return {
        eye: { back, x: ex * home, y: ey * home, px: cx, py: cy },
        nebula: { scale: Math.pow(near, 0.92), radius: RESTING.nebula.radius, light: away },
        star: 1 - partOf(at, J.star),
        stars: 1 - partOf(at, J.stars),
        belt: { form: 1, light: 1 - partOf(at, J.belt) },
        near: 1 - partOf(at, J.near),
        motes: { wind: 1 - partOf(at, J.fine), far: 1 - partOf(at, J.fine), near: 1 - partOf(at, J.fine), orbits: 1 - partOf(at, J.orbits) },
        cosmos: {
            mode: layout.mode,
            left,
            side: { x: (ex * left) / CONTACT_BACK, y: (ey * left) / CONTACT_BACK },
            sky: { x: rest.x + (ex * left) / CONTACT_BACK / COSMOS.depth, y: rest.y + (ey * left) / CONTACT_BACK / COSMOS.depth, scale: far, light: partOf(at, J.sky) * (1 + J.swell.light * partOf(at, J.swell.in) * (1 - partOf(at, J.swell.out))) },
            stars: partOf(at, J.stars),
            galaxy: { x: cx + (STAR.x - cx - ex * home) * near, y: cy + (STAR.y - cy - ey * home) * near, r: P.galaxy.r * near * (1 + CONTACT_BACK), light: partOf(at, J.galaxy), turn: (time / CONTACT_SCENE.galaxy.period) * Math.PI * 2 },
            worlds: partOf(at, J.worlds),
            limb: partOf(at, J.limb),
            motes: partOf(at, J.motes),
        },
    };
}

const seen = { x: 0, y: 0, k: 0 };

/** Where something near is seen now; `k` its scale, 0 while it is still behind the eye. */
export function foreground(f: CosmosFrame, layout: ProjectsLayout, p: Pick<Foreground, "x" | "y" | "depth">) {
    const d = p.depth - f.left;
    const D = Math.max(d, 1e-3);
    seen.x = layout.cx + ((p.x - layout.cx) * p.depth + f.side.x) / D;
    seen.y = layout.cy + ((p.y - layout.cy) * p.depth + f.side.y) / D;
    seen.k = d > 0.05 * p.depth ? p.depth / d : 0;
    return seen;
}
