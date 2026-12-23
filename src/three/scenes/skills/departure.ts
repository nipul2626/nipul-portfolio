import { SKILLS } from "@/config/skills";
import { partOf, SKILLS_TO_PROJECTS as J } from "@/config/skillsToProjects";
import type { SingularityState } from "@/three/shared/singularity/singularity";

/**
 * Skills, leaving for Projects: what the hole and everything round it does at each moment of the journey, as a pure function of its clock.
 * At `t` = 0 every value is the resting chapter's own.
 */
export interface Departure {
    /** The journey's clock (s). */
    t: number;
    /** Scale of the whole world round the hole's centre as it comes toward us. */
    zoom: number;
    /** Extra light of the photon sphere. */
    flare: number;
    /** How far loose matter has been drawn in, 0..1. */
    drain: number;
    /** Shares of the resting picture that are left. */
    beam: number;
    lanes: number;
    sky: number;
}

/** Orbital time gained so far: the integral of the extra speed, which rises evenly to `boost` and stays there. */
function gained(t: number) {
    const [a, b] = J.spin.at;
    const x = Math.max(0, t - a);
    const w = b - a;
    return J.spin.boost * (x < w ? (x * x) / (2 * w) : x - w / 2);
}

export function departureAt(t: number): Departure {
    const [a, b] = J.approach.at;
    const near = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return {
        t,
        // Even in scale at first, then rushing: an exponential, as an approach at steady speed is.
        zoom: Math.exp(Math.log(J.approach.to) * Math.pow(near, J.approach.power)),
        flare: J.flare.light * partOf(t, J.flare.at),
        drain: Math.pow(Math.min(1, Math.max(0, (t - J.drain[0]) / (J.drain[1] - J.drain[0]))), 1.5),
        beam: 1 - partOf(t, J.beam),
        lanes: 1 - partOf(t, J.lanes),
        sky: 1 - partOf(t, J.sky),
    };
}

/** The hole, from its resting state. `tau0` is the orbital time at which the journey began. */
export function holeAt(s: SingularityState, t: number, tau0: number) {
    const H = SKILLS.hole;
    const grow = partOf(t, J.shadow.at);
    const face = partOf(t, J.face.at);
    s.shadow = H.shadow * (1 + (J.shadow.to - 1) * grow);
    s.inc = H.inc + (J.face.inc - H.inc) * face;
    s.roll = H.roll + (J.face.roll - H.roll) * face;
    s.intensity = 1 - (1 - J.yields.to) * partOf(t, J.yields.at);
    s.tau = tau0 + t * SKILLS.tauRate + gained(t);
}

/** When body or label `i` of `n` (in its order of leaving) begins to come apart. */
export const startOf = (w: { from: number; to: number }, i: number, n: number) => w.from + (w.to - w.from) * (n > 1 ? i / (n - 1) : 0);
