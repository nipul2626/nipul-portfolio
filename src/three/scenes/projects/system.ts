import * as THREE from "three";
import { STAR } from "@/config/projects";
import { ASSIGNMENTS, LOOKS, ORBITS, PRESENCE, WORLD_IDS, type ProjectsMode, type WorldId } from "@/config/projectWorlds";
import { PATHS } from "./motes";
import { ringPlane, tipRing } from "./rings";
import { project, type Eye } from "./space";
import { apart, eyeFor, lightFor, part, poseAt, type VisitFrame } from "./visit";

/**
 * Projects: the planetary system as numbers. It joins the three tables of config/projectWorlds.ts and says, for any moment, where every
 * world, moon and path is, how far each has turned, and how much of the star's light has reached it. It draws nothing (rig.ts does) and
 * knows no particular world, so giving a project to a reserved world, or a new look to any, changes no code.
 */
const TAU = Math.PI * 2;
/** The chapter's clock when the worlds stand at their phases (config): the moment the page is first whole. */
const OPENS = 45;

export interface World {
    id: WorldId;
    look: (typeof LOOKS)[WorldId];
    orbit: (typeof ORBITS)[WorldId];
    presence: (typeof PRESENCE)["assigned"];
    /** View to body. */
    axis: THREE.Matrix3;
    toView: THREE.Matrix3;
    ring: ReturnType<typeof ringPlane> | null;
    /** Now, on the page itself: place on the screen (design px), radius, distance (the star's is 1), and its place among the others (0 the farthest). */
    home: { x: number; y: number; r: number; depth: number };
    rank: number;
    /** The same as the eye sees it now; its turns (0..1); toward the light; how far it is lit (0..1). */
    x: number;
    y: number;
    r: number;
    ground: number;
    clouds: number;
    sun: THREE.Vector3;
    lit: number;
    /** How much of its ring has gathered, and of its crystals grown (0..1); the light of the ring. */
    ringForm: number;
    grown: number;
    ringLight: number;
    /** How awake it is (0 at rest), and how much of it is there (a world the eye passes, or leaves far behind, thins away). */
    wake: number;
    there: number;
}

export interface Moon {
    host: World;
    spec: (typeof ORBITS)[WorldId]["moons"][number];
    x: number;
    y: number;
    r: number;
    behind: boolean;
}

/** What has been revealed (skillsToProjects.ts), all 1 on the finished page. */
export interface Reveal {
    lit: (id: WorldId) => number;
    ring: (id: WorldId) => number;
    grown: number;
}
export const WHOLE: Reveal = { lit: () => 1, ring: () => 1, grown: 1 };

const spot = { x: 0, y: 0, k: 1 };

export class System {
    readonly worlds: World[];
    readonly moons: Moon[];
    /** The paths round the star: half width, half height, lean, how near they come; and the light of each. */
    readonly paths = Array.from({ length: PATHS }, () => new THREE.Vector4());
    readonly pathLights = new Float32Array(PATHS);

    constructor() {
        this.worlds = WORLD_IDS.map((id) => {
            const orbit = ORBITS[id];
            const look = LOOKS[id];
            const e = new THREE.Euler(orbit.spin.tilt, 0, -orbit.spin.roll, "ZXY");
            const toView = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(e));
            return {
                id, look, orbit, presence: PRESENCE[ASSIGNMENTS[id].status], toView, axis: toView.clone().transpose(),
                ring: look.ring ? ringPlane(look.ring) : null,
                home: { x: 0, y: 0, r: 0, depth: 1 }, rank: 0, x: 0, y: 0, r: 0, ground: 0, clouds: 0, sun: new THREE.Vector3(0, 0, 1), lit: 1, ringForm: 1, grown: 1, ringLight: 1, wake: 0, there: 1,
            };
        });
        // A few more paths, for bodies too small or too far to see.
        const more = [[1.32, 0.45], [0.62, 0.35], [2.05, 0.5]] as const;
        for (let i = this.worlds.length; i < PATHS; i++) {
            const [k, light] = more[i - this.worlds.length] ?? [1, 0];
            this.paths[i].set(430 * k, 430 * k * 0.5, i % 2 ? -0.05 : -0.16, 0.28);
            this.pathLights[i] = light;
        }
        this.moons = this.worlds.flatMap((host) => host.orbit.moons.map((spec) => ({ host, spec, x: 0, y: 0, r: 0, behind: false })));
    }

    /** Everything for the moment `t` (s), seen from `eye`; on a visit the eye is put where the chosen world is seen as the visit has it. `settle` may move a world once more (Contact). */
    step(t: number, mode: ProjectsMode, eye: Eye, reveal: Reveal, visit: VisitFrame | null, hovered: WorldId | null, dt: number, settle?: (w: World) => void) {
        this.worlds.forEach((w, i) => {
            const P = w.orbit.path[mode];
            const { spin, year } = w.orbit;
            const turn = P.phase + (((t - OPENS) / year) % 1) * TAU;
            const flat = Math.cos(P.inclination);
            this.paths[i].set(P.radius, P.radius * flat, P.lean, P.near);
            this.pathLights[i] = w.id === "planet-02" ? 0 : 0.8;
            const depth = 1 - P.near * Math.sin(turn);
            const u = (P.radius * Math.cos(turn)) / depth;
            const v = (P.radius * flat * Math.sin(turn)) / depth;
            const c = Math.cos(P.lean);
            const s = Math.sin(P.lean);
            const H = w.home;
            H.x = STAR.x + c * u - s * v;
            H.y = STAR.y + s * u + c * v;
            H.r = P.size / depth;
            H.depth = depth;
            w.ground = (spin.start + t / spin.ground) % 1;
            w.clouds = ((spin.sky ?? spin.start) + t / spin.clouds) % 1;
            // The star's side of it, a little toward the eye, so its face is seen (config: lift); more so beyond the star than before it.
            const k = Math.min(0.72, Math.max(0.08, w.look.lift + 0.45 * P.near * (Math.sin(P.phase) - Math.sin(turn))));
            w.sun.set(STAR.x - H.x, H.y - STAR.y, 0).normalize().multiplyScalar(Math.sqrt(1 - k * k));
            w.sun.z = k;
            w.lit = reveal.lit(w.id);
            w.ringForm = reveal.ring(w.id);
            w.grown = w.look.crystals ? reveal.grown : 0;
            w.there = 1;
            // It stirs when it is pointed at, softly up and softly down.
            const stir = !visit && hovered === w.id ? 0.42 : 0;
            w.wake += (stir - w.wake) * (1 - Math.exp(-dt * 5));
            const rest = w.look.ring?.rest ?? 1;
            w.ringLight = (w.look.ring?.light ?? 1) * (rest + (1 - rest) * Math.min(1, w.wake * 1.8));
        });
        const chosen = visit ? this.worlds.find((w) => w.id === visit.id)! : null;
        if (visit && chosen) eyeFor(eye, chosen.home, poseAt(visit, mode, chosen.home));
        for (const w of this.worlds) {
            const H = w.home;
            const depth = chosen && w !== chosen ? apart(H.depth, chosen.home.depth) : H.depth;
            project(eye, H.x, H.y, depth, spot);
            w.x = spot.x;
            w.y = spot.y;
            w.r = H.r * spot.k;
            settle?.(w);
            if (!visit || !chosen) continue;
            if (w !== chosen) {
                w.there = visit.others * (1 - part(spot.k, [2.2, 4.5]));
                w.grown *= w.there;
                continue;
            }
            w.wake = Math.max(w.wake, visit.wake);
            w.ground = (w.ground + visit.turn) % 1;
            w.clouds = (w.clouds + visit.turn * 1.08) % 1;
            const k = lightFor(visit, w.sun);
            const R = w.look.ring;
            if (R && w.ring) {
                const to = visit.stage.ring;
                tipRing(w.ring, R.tilt + (to.tilt - R.tilt) * k, R.roll + (to.roll - R.roll) * k);
                const rest = R.rest ?? 1;
                const now = R.light * (rest + (1 - rest) * Math.min(1, w.wake * 1.8));
                w.ringLight = now + (to.light - now) * k;
            }
        }
        // Far to near: what is nearer is drawn over what is farther.
        for (const w of this.worlds) {
            w.rank = 0;
            for (const o of this.worlds) if (o !== w && o.home.depth > w.home.depth) w.rank++;
        }
        for (const m of this.moons) {
            const { a, r, period, phase, tilt, roll } = m.spec;
            const at = phase + (t / period) * TAU;
            // A circle in a plane tipped back by `tilt`, then leaned by `roll`.
            const px = Math.cos(at) * a;
            const py = Math.sin(at) * a * Math.cos(tilt);
            const pz = Math.sin(at) * a * Math.sin(tilt);
            const c = Math.cos(-roll);
            const s = Math.sin(-roll);
            m.x = m.host.x + (c * px - s * py) * m.host.r;
            m.y = m.host.y + (s * px + c * py) * m.host.r;
            m.r = r * m.host.r * (1 + 0.08 * pz);
            m.behind = pz < 0;
        }
    }
}
