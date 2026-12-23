import { ORBITS, SKILLS, type EllipseSpec, type SkillsMode } from "@/config/skills";
import { CATEGORIES, groupMembers, TECHNOLOGIES, type GroupId } from "@/config/skillsData";
import { useSkills } from "@/state/skills";

/**
 * Skills: where every body is. One small simulation, stepped once a frame, that both the 3D world (bodies.ts, labels.ts, points.ts) and the
 * interface (the buttons over the bodies) read, so they can never disagree.
 *
 * Every technology has a home slot on one of the two outer orbits, next to the others of its category and behind that category's label.
 * The view in focus brings its members to the main orbit, evenly spaced; their homes stay marked. All bodies of one orbit move at the
 * same speed along it, and the orbits do not cross, so bodies never meet; only a body changing orbit passes between others.
 */
const TAU = Math.PI * 2;
export const COUNT = TECHNOLOGIES.length;

/** Text widths of the category labels (design px), measured with the real font by labels.ts; these are the estimates used before that. */
export const labelWidths = CATEGORIES.map((c) => c.label.length * SKILLS.lane.labelSize * 0.98);

const wrap = (a: number) => {
    const x = (a + Math.PI) % TAU;
    return (x < 0 ? x + TAU : x) - Math.PI;
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const smooth = (x: number) => {
    const t = clamp01(x);
    return t * t * (3 - 2 * t);
};
/** Starts and lands gently: for bodies changing orbit. */
const travelEase = (x: number) => {
    const t = clamp01(x);
    return t * t * t * (t * (6 * t - 15) + 10);
};

/** An ellipse measured by distance along it, so bodies and letters keep even spacing all the way round. */
export class Track {
    readonly length: number;
    private readonly table: Float32Array;
    constructor(readonly spec: EllipseSpec) {
        const n = 720;
        this.table = new Float32Array(n + 1);
        let sum = 0;
        for (let i = 1; i <= n; i++) {
            const a = ((i - 0.5) / n) * TAU;
            sum += Math.hypot(spec.rx * Math.sin(a), spec.ry * Math.cos(a)) * (TAU / n);
            this.table[i] = sum;
        }
        this.length = sum;
    }
    /** The ellipse's own angle at a distance along it (px from the right end, clockwise on screen). */
    angleAt(distance: number): number {
        const n = this.table.length - 1;
        let d = distance % this.length;
        if (d < 0) d += this.length;
        let lo = 0;
        let hi = n;
        while (hi - lo > 1) {
            const m = (lo + hi) >> 1;
            if (this.table[m] <= d) lo = m;
            else hi = m;
        }
        const f = (d - this.table[lo]) / Math.max(1e-6, this.table[hi] - this.table[lo]);
        return ((lo + f) / n) * TAU;
    }
    distanceAt(angle: number): number {
        const n = this.table.length - 1;
        const a = ((((angle % TAU) + TAU) % TAU) / TAU) * n;
        const i = Math.min(n - 1, Math.floor(a));
        return this.table[i] + (this.table[i + 1] - this.table[i]) * (a - i);
    }
    /** The point at an ellipse angle, `grow` px outside the track (along its normal). */
    point(a: number, grow: number, out: { x: number; y: number; nx: number; ny: number }) {
        const { rx, ry, roll } = this.spec;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        let nx = ry * ca;
        let ny = rx * sa;
        const l = Math.hypot(nx, ny);
        nx /= l;
        ny /= l;
        const x = rx * ca + nx * grow;
        const y = ry * sa + ny * grow;
        const c = Math.cos(roll);
        const s = Math.sin(roll);
        out.x = c * x - s * y;
        out.y = s * x + c * y;
        out.nx = c * nx - s * ny;
        out.ny = s * nx + c * ny;
        return out;
    }
}

export interface LabelPlace {
    lane: 0 | 1;
    /** Distance of the label's centre along its lane at phase 0, and its half width. */
    centre: number;
    half: number;
}

interface Tracks {
    main: Track;
    lanes: [Track, Track];
    /** Home of each technology: its lane, and the distance along it at phase 0. */
    home: Float32Array;
    labels: LabelPlace[];
}

function buildTracks(mode: SkillsMode): Tracks {
    const o = ORBITS[mode];
    const main = new Track(o.main);
    const lanes: [Track, Track] = [new Track(o.lanes[0]), new Track(o.lanes[1])];
    const home = new Float32Array(COUNT);
    const labels: LabelPlace[] = CATEGORIES.map(() => ({ lane: 0, centre: 0, half: 0 }));
    const L = SKILLS.lane;
    for (const lane of [0, 1] as const) {
        const cats = CATEGORIES.map((c, i) => ({ c, i })).filter(({ c }) => c.lane === lane);
        const members = cats.map(({ c }) => TECHNOLOGIES.flatMap((t, i) => (t.category === c.id ? [i] : [])));
        // What the lane needs, then the same share of the room that is left goes to every gap.
        const need = cats.reduce((sum, { i }, k) => sum + labelWidths[i] + L.labelGap + (members[k].length - 1) * L.step + L.groupGap, 0);
        const gaps = cats.reduce((sum, _, k) => sum + members[k].length + 1.5, 0);
        const spare = (lanes[lane].length - need) / gaps;
        let at = 0;
        cats.forEach(({ i }, k) => {
            labels[i] = { lane, centre: at + labelWidths[i] / 2, half: labelWidths[i] / 2 };
            at += labelWidths[i] + L.labelGap + spare * 0.5;
            members[k].forEach((t, j) => {
                home[t] = at + j * (L.step + spare);
            });
            at += (members[k].length - 1) * (L.step + spare) + L.groupGap + spare * 2;
        });
    }
    return { main, lanes, home, labels };
}

export interface Bodies {
    /** Offset from the hole's centre (design px). */
    x: Float32Array;
    y: Float32Array;
    /** Radius (design px), with depth, hover and selection. */
    r: Float32Array;
    /** 0 on its home orbit, 1 on the main orbit. */
    focus: Float32Array;
    hover: Float32Array;
    selected: Float32Array;
    /** The selection wave, 0..1 (1 = over). */
    pulse: Float32Array;
    /** How present the body is (the entrance). */
    alpha: Float32Array;
    /** Its marked home (design px). */
    hx: Float32Array;
    hy: Float32Array;
}

const make = () => new Float32Array(COUNT);

class Orbits {
    mode: SkillsMode = "wide";
    tracks: Tracks = buildTracks("wide");
    readonly bodies: Bodies = {
        x: make(), y: make(), r: make(), focus: make(), hover: make(), selected: make(), pulse: make().fill(1), alpha: make(), hx: make(), hy: make(),
    };
    /** Distances turned so far: the main orbit (rad), the lanes (px). */
    turn = 0;
    readonly laneTurn: [number, number] = [0, 0];
    private pace = 1;
    private group: GroupId | null = null;
    private lastSelected = -1;
    /** Place on the main orbit (rad at turn 0), for bodies in focus. */
    private readonly slot = make();
    private readonly inFocus = new Uint8Array(COUNT);
    /** A body changing orbit: how far along it is (s; negative = waiting its turn) and what it left behind (polar offsets, size). */
    private readonly clock = make().fill(99);
    private readonly offAngle = make();
    private readonly offRadius = make();
    private readonly fromFocus = make();
    private readonly p = { x: 0, y: 0, nx: 0, ny: 0 };

    /** Back to the opening view (the chapter mounts). */
    reset(mode: SkillsMode) {
        this.mode = mode;
        this.tracks = buildTracks(mode);
        this.turn = 0;
        this.laneTurn[0] = 0;
        this.laneTurn[1] = this.tracks.lanes[1].length * 0.06;
        this.pace = 1;
        this.group = null;
        this.clock.fill(99);
        this.inFocus.fill(0);
        this.bodies.hover.fill(0);
        this.bodies.selected.fill(0);
        this.bodies.pulse.fill(1);
        this.lastSelected = useSkills.getState().selected;
        this.bodies.selected[this.lastSelected] = 1;
        this.focusOn(useSkills.getState().group, false);
        this.place();
    }

    /** Another composition, or the labels' real widths: the same moment on new tracks. */
    retrack(mode: SkillsMode) {
        const before = this.tracks.lanes.map((l) => l.length);
        this.mode = mode;
        this.tracks = buildTracks(mode);
        this.laneTurn[0] *= this.tracks.lanes[0].length / before[0];
        this.laneTurn[1] *= this.tracks.lanes[1].length / before[1];
        this.place();
    }

    private homeAngle(i: number) {
        const lane = categoryLane[i];
        const track = this.tracks.lanes[lane];
        return track.angleAt(this.tracks.home[i] + this.laneTurn[lane]);
    }

    private focusOn(group: GroupId, travel: boolean) {
        const members = groupMembers(group);
        const next = new Set(members);
        if (travel) for (let i = 0; i < COUNT; i++) if (next.has(i) || this.inFocus[i]) this.leave(i);
        // Evenly spaced round the main orbit, in reading order, turned so that the members travel as little as possible altogether.
        // The overview keeps the reference's places: its first technology at the top.
        const step = TAU / members.length;
        let phase = -Math.PI / 2 - this.turn;
        if (group !== "overview") {
            let sx = 0;
            let sy = 0;
            members.forEach((i, k) => {
                const a = (travel && this.inFocus[i] ? Math.atan2(this.bodies.y[i], this.bodies.x[i]) : this.homeAngle(i)) - k * step;
                sx += Math.cos(a);
                sy += Math.sin(a);
            });
            phase = Math.atan2(sy, sx) - this.turn;
        }
        this.inFocus.fill(0);
        members.forEach((i, k) => {
            this.slot[i] = phase + k * step;
            this.inFocus[i] = 1;
        });
        if (travel) {
            // What each traveller still differs by from where it is going: it shrinks to nothing, so it lands exactly.
            let order = 0;
            for (let i = 0; i < COUNT; i++) {
                if (this.clock[i] !== -99) continue;
                this.clock[i] = -SKILLS.travel.stagger * order++;
                const x = this.bodies.x[i];
                const y = this.bodies.y[i];
                this.target(i);
                this.offAngle[i] = wrap(Math.atan2(y, x) - Math.atan2(this.p.y, this.p.x));
                this.offRadius[i] = Math.hypot(x, y) - Math.hypot(this.p.x, this.p.y);
            }
        }
        this.group = group;
    }

    /** Marks a body as a traveller from where it is now. */
    private leave(i: number) {
        this.clock[i] = -99;
        this.fromFocus[i] = this.bodies.focus[i];
    }

    /** Where body i belongs now, into this.p. */
    private target(i: number) {
        if (this.inFocus[i]) this.tracks.main.point(this.slot[i] + this.turn, 0, this.p);
        else this.tracks.lanes[categoryLane[i]].point(this.homeAngle(i), 0, this.p);
    }

    step(dt: number, reduced: boolean) {
        const { selected, group, hovered } = useSkills.getState();
        const B = this.bodies;
        const E = SKILLS.ease;
        const to = (v: number, target: number, up: number, down: number) => {
            const next = v + (target - v) * (1 - Math.exp(-dt * (target > v ? up : down)));
            return Math.abs(next - target) < 1e-3 ? target : next;
        };
        this.pace = to(this.pace, hovered >= 0 ? SKILLS.hoverSlow : 1, E.slow, E.slow);
        const move = reduced ? 0 : dt * this.pace;
        const o = ORBITS[this.mode];
        this.turn = (this.turn + (TAU / o.main.period) * move) % TAU;
        for (const l of [0, 1] as const) this.laneTurn[l] = (this.laneTurn[l] + (this.tracks.lanes[l].length / o.lanes[l].period) * move) % this.tracks.lanes[l].length;

        if (group !== this.group) this.focusOn(group, !reduced);
        if (selected !== this.lastSelected) {
            this.lastSelected = selected;
            B.pulse[selected] = reduced ? 1 : 0;
        }
        for (let i = 0; i < COUNT; i++) {
            if (this.clock[i] < 90) this.clock[i] += dt;
            B.hover[i] = to(B.hover[i], i === hovered ? 1 : 0, E.hoverIn, E.hoverOut);
            B.selected[i] = to(B.selected[i], i === selected ? 1 : 0, E.selectIn, E.selectOut);
            if (B.pulse[i] < 1) B.pulse[i] = Math.min(1, B.pulse[i] + dt / SKILLS.pulse);
        }
        this.place();
    }

    /**
     * The entrance: every body comes out of the disc along the turn of the matter and settles on its orbit, the main orbit first, one after
     * another. Called after `step`, which has put everything in its final place for this moment.
     */
    emerge(e: number) {
        const { entrance: E } = SKILLS;
        const B = this.bodies;
        if (e >= E.end) {
            B.alpha.fill(1);
            return;
        }
        let first = 0;
        let later = 0;
        for (let i = 0; i < COUNT; i++) {
            const start = E.bodies[0] + (this.inFocus[i] ? first++ * E.bodyStagger : 0.9 + later++ * E.bodyStagger * 0.3);
            const k = 1 - Math.pow(1 - clamp01((e - start) / E.bodies[1]), 3);
            B.alpha[i] = smooth((e - start) / (E.bodies[1] * 0.55));
            const turn = -(1 - k) * 1.5;
            const near = 0.32 + 0.68 * k;
            const { x, y } = { x: B.x[i], y: B.y[i] };
            B.x[i] = (x * Math.cos(turn) - y * Math.sin(turn)) * near;
            B.y[i] = (x * Math.sin(turn) + y * Math.cos(turn)) * near;
            B.r[i] *= 0.35 + 0.65 * k;
        }
    }

    private place() {
        const B = this.bodies;
        const o = ORBITS[this.mode];
        const [back, front] = SKILLS.depthScale;
        for (let i = 0; i < COUNT; i++) {
            const lane = categoryLane[i];
            const home = this.tracks.lanes[lane].point(this.homeAngle(i), 0, this.p);
            B.hx[i] = home.x;
            B.hy[i] = home.y;
            this.target(i);
            let { x, y } = this.p;
            const goal = this.inFocus[i];
            const e = travelEase(this.clock[i] / SKILLS.travel.seconds);
            if (e < 1) {
                const left = 1 - e;
                const a = Math.atan2(y, x) + this.offAngle[i] * left;
                const r = Math.hypot(x, y) + this.offRadius[i] * left;
                x = Math.cos(a) * r;
                y = Math.sin(a) * r;
                B.focus[i] = goal + (this.fromFocus[i] - goal) * left;
            } else B.focus[i] = goal;
            B.x[i] = x;
            B.y[i] = y;
            const depth = back + (front - back) * (0.5 + 0.5 * Math.max(-1, Math.min(1, y / o.main.ry)));
            const size = o.lanes[lane].size + (o.main.size - o.lanes[lane].size) * B.focus[i];
            const lift = 1 + B.hover[i] * (0.05 + 0.4 * (1 - B.focus[i])) + B.selected[i] * (SKILLS.selectedScale - 1);
            B.r[i] = size * depth * lift;
        }
    }
}

const laneOf = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.lane]));
const categoryLane = TECHNOLOGIES.map((t) => laneOf[t.category] as 0 | 1);

export const orbits = new Orbits();
