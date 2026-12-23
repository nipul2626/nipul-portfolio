import * as THREE from "three";
import { STAR } from "@/config/projects";
import { ASSIGNMENTS, LOOKS, ORBITS, PRESENCE, WORLD_IDS, type ProjectsMode, type WorldId } from "@/config/projectWorlds";
import { PATHS } from "./motes";
import { ringPlane } from "./rings";
import { project, type Eye } from "./space";

/**
 * Projects: the planetary system as numbers. It joins the three tables of config/projectWorlds.ts and says, for any moment, where every
 * world, moon and path is, how far each has turned, and how much of the star's light has reached it. It draws nothing (rig.ts does) and
 * knows no particular world, so giving a project to a reserved world, or a new look to any, changes no code.
 */
const TAU = Math.PI * 2;
/** All paths round the star share one plane, as seen: height over width, and lean. */
const FLAT = 0.56;
const LEAN = -0.1;

export interface World {
    id: WorldId;
    look: (typeof LOOKS)[WorldId];
    orbit: (typeof ORBITS)[WorldId];
    presence: (typeof PRESENCE)["assigned"];
    /** View to body. */
    axis: THREE.Matrix3;
    toView: THREE.Matrix3;
    ring: ReturnType<typeof ringPlane> | null;
    /** Now: place on the screen (design px), radius, scale of its distance; turns (0..1); toward the light; how far it is lit (0..1). */
    x: number;
    y: number;
    r: number;
    ground: number;
    clouds: number;
    sun: THREE.Vector3;
    lit: number;
    /** How much of its ring has gathered, and of its crystals grown (0..1). */
    ringForm: number;
    grown: number;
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
    /** The paths' ellipses: half width, half height, lean, light. */
    readonly paths = Array.from({ length: PATHS }, () => new THREE.Vector4());

    constructor() {
        this.worlds = WORLD_IDS.map((id) => {
            const orbit = ORBITS[id];
            const look = LOOKS[id];
            const e = new THREE.Euler(orbit.spin.tilt, 0, -orbit.spin.roll, "ZXY");
            const toView = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(e));
            return {
                id, look, orbit, presence: PRESENCE[ASSIGNMENTS[id].status], toView, axis: toView.clone().transpose(),
                ring: look.ring ? ringPlane(look.ring) : null,
                x: 0, y: 0, r: 0, ground: 0, clouds: 0, sun: new THREE.Vector3(0, 0, 1), lit: 1, ringForm: 1, grown: 1,
            };
        });
        // Far to near: what is nearer is drawn over what is farther.
        this.worlds.sort((a, b) => b.orbit.depth - a.orbit.depth);
        this.moons = this.worlds.flatMap((host) => host.orbit.moons.map((spec) => ({ host, spec, x: 0, y: 0, r: 0, behind: false })));
    }

    /** The path through a place: its half width, and the direction of the place on it. */
    private path(x: number, y: number) {
        const c = Math.cos(LEAN);
        const s = Math.sin(LEAN);
        const dx = x - STAR.x;
        const dy = y - STAR.y;
        const u = c * dx + s * dy;
        const v = (-s * dx + c * dy) / FLAT;
        return { rx: Math.hypot(u, v), a: Math.atan2(v, u) };
    }

    private on(rx: number, a: number) {
        const c = Math.cos(LEAN);
        const s = Math.sin(LEAN);
        const u = rx * Math.cos(a);
        const v = rx * FLAT * Math.sin(a);
        return { x: STAR.x + c * u - s * v, y: STAR.y + s * u + c * v };
    }

    /** Everything for the moment `t` (s), seen from `eye`. */
    step(t: number, mode: ProjectsMode, eye: Eye, reveal: Reveal) {
        this.worlds.forEach((w, i) => {
            const { place, drift, spin, sway, depth } = w.orbit;
            const home = place[mode];
            const { rx, a } = this.path(home.x, home.y);
            const at = this.on(rx, a + (drift.reach / rx) * Math.sin((t / drift.period) * TAU + i * 1.9));
            this.paths[i].set(rx, rx * FLAT, LEAN, w.id === "planet-02" ? 0 : 0.8);
            project(eye, at.x, at.y, depth, spot);
            w.x = spot.x;
            w.y = spot.y;
            w.r = home.r * spot.k;
            const turn = sway ? (sway.reach * Math.sin((t / sway.period) * TAU)) / TAU : t / spin.ground;
            w.ground = (spin.start + turn) % 1;
            w.clouds = ((spin.sky ?? spin.start) + t / spin.clouds) % 1;
            // The star's side of it, a little toward the eye, so its face is seen (config: lift).
            const k = w.look.lift;
            w.sun.set(STAR.x - home.x, home.y - STAR.y, 0).normalize().multiplyScalar(Math.sqrt(1 - k * k));
            w.sun.z = k;
            w.lit = reveal.lit(w.id);
            w.ringForm = reveal.ring(w.id);
            w.grown = w.look.crystals ? reveal.grown : 0;
        });
        // A few more paths, for bodies too small or too far to see.
        const more = [[1.32, 0.45], [0.62, 0.35], [2.05, 0.5]] as const;
        const base = this.paths[0].x;
        for (let i = this.worlds.length; i < PATHS; i++) {
            const [k, light] = more[i - this.worlds.length] ?? [1, 0];
            this.paths[i].set(base * k * 1.35, base * k * 1.35 * FLAT, LEAN + (i % 2 ? 0.05 : -0.04), light);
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
