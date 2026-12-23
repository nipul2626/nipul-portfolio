import type { WorldId } from "@/config/projectWorlds";
import { partOf, SKILLS_TO_PROJECTS as J } from "@/config/skillsToProjects";
import { SKILLS } from "@/config/skills";
import { departureAt, holeAt } from "@/three/scenes/skills/departure";
import { skillsLayout } from "@/three/scenes/skills/layout";
import type { SingularityState } from "@/three/shared/singularity/singularity";
import type { ProjectsLayout } from "./layout";
import type { FrameState } from "./rig";

/**
 * Projects, arrived at out of the black hole: the whole of its picture at moment `t` of the journey, as a pure function of the clock. The
 * star, the nebula and all worlds stand in their final places the whole time; only the eye moves, along one smooth way whose end is the
 * page's own view, and the star's light travels outward.
 */
export type ArrivalFrame = Pick<FrameState, "eye" | "nebula" | "star" | "stars" | "belt" | "near" | "motes" | "reveal" | "add" | "mask" | "passage" | "calm">;

const HOLE = { ...SKILLS.hole } as unknown as SingularityState;

/** How far back the eye is: it comes on at an almost even speed, and spends the last of it slowing down to rest. */
function backAt(t: number) {
    const { far, from, out, near, home } = J.eye;
    const slow = 2.35;
    if (t >= home) return 0;
    if (t >= out) return near * Math.pow(1 - (t - out) / (home - out), slow);
    const speed = (near * slow) / (home - out);
    const left = out - Math.max(t, from);
    const whole = out - from;
    return near + speed * left + (far - near - speed * whole) * (left / whole) ** 2;
}

export function arrivalAt(t: number, layout: ProjectsLayout): ArrivalFrame {
    // The hole as Skills has it on this screen: its mouth is the frame of everything here.
    const S = skillsLayout(layout.w, layout.h);
    holeAt(HOLE, t, 0);
    // At the last its edge slips past us, so that on every screen it has left the frame before Skills is gone.
    const mouth = HOLE.shadow * S.s * departureAt(t).zoom * (1 + 0.6 * partOf(t, [J.alone - 0.55, J.alone]));
    const back = backAt(t);
    const W = J.walls;
    const q = Math.min(1, Math.max(0, (t - W.from) / (W.end - W.from)));
    const end = W.length * Math.pow(1 - q, W.power);
    const drift = Math.min(1, Math.max(0, (t - J.walls.from) / (J.eye.home - J.walls.from)));
    // A thin edge of light on each, long before its day: they are there from the first glimpse.
    const first = 0.17 * partOf(t, [12.4, 15.6]);
    return {
        eye: {
            back,
            x: J.eye.side * Math.sin(Math.PI * drift) ** 2,
            y: -0.45 * J.eye.side * Math.sin(Math.PI * drift) ** 2,
            // Everything opens out of the hole's own centre.
            px: layout.cx + (S.hx - layout.w / 2) / layout.s,
            py: layout.cy + (S.hy - layout.h / 2) / layout.s,
        },
        nebula: { scale: 1 / (1 + back * 0.065), radius: Math.max(1, J.light.reach * partOf(t, J.light.at)), light: 1 },
        star: partOf(t, J.star),
        stars: partOf(t, J.stars),
        belt: { form: partOf(t, J.belt), light: partOf(t, J.belt) },
        near: partOf(t, J.near),
        motes: { wind: partOf(t, J.wind), far: partOf(t, J.dust), near: partOf(t, J.dust), orbits: partOf(t, J.orbits) },
        reveal: {
            lit: (id: WorldId) => Math.max(first, partOf(t, [J.worlds[id], J.worlds[id] + J.worldLasts])),
            ring: (id: WorldId) => partOf(t, [J.worlds[id] + J.rings.after, J.worlds[id] + J.rings.after + J.rings.lasts]),
            grown: partOf(t, J.crystals),
        },
        add: 1 - partOf(t, [J.alone - 0.7, J.alone]),
        mask: t < J.alone ? { x: S.hx, y: S.hy, r: mouth, k: partOf(t, J.open) } : null,
        passage: q < 1 ? { travelled: W.length - end, end, light: partOf(t, W.light) } : null,
        calm: partOf(t, J.calm),
    };
}
