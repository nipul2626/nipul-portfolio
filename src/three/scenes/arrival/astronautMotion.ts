import { MOTION } from "@/config/arrival";

/**
 * Milestone 2C: the astronaut's zero-gravity motion. Plain numbers in, plain numbers out (no three.js, no React), so every value can be
 * evaluated for any time on its own, tested on its own, and read by the body, the lamps and the particles alike.
 *
 * How it is built (this is the approved Round 5 motion study, ported):
 *  - `noise` is smooth, endless and never repeats: a Catmull-Rom curve through pseudo-random keys. `fractal` layers three of them (the
 *    second and third run 2.7 and 7.7 times faster but much weaker), so a "9 second" term has no steady period.
 *  - The body drifts along a curved diagonal with some sideways wander and a slow move toward and away from the camera.
 *  - Yaw, pitch and roll are a gentle wander plus a response to how the body is moving, so it leans into the drift and banks with it.
 *  - Every limb axis is a damped spring chasing its own noise plus the body's turning rates: the limbs lag, overshoot a little and
 *    differ left from right. The springs are stepped at a fixed 1/120 s whatever the frame rate, so the motion is the same on every machine.
 *  - Everything eases in from the approved still frame over `MOTION.astronaut.easeIn` seconds, so t = 0 is exactly the approved picture.
 */
const A = MOTION.astronaut;
const TAU = Math.PI * 2;

/**
 * Where a later milestone (2E) attaches the cursor: -1..1 on each axis. It is zero in 2C and nothing here changes it. The terms it
 * feeds are the approved ones (`MOTION.astronaut.cursor`).
 */
export const astronautControl = { mouseX: 0, mouseY: 0 };

const hash = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};
const key = (seed: number, i: number) => hash(seed * 13.7 + i * 7.31) * 2 - 1;

/** Smooth noise in about -1..1 whose features are about `period` seconds long. Keys are generated on demand, so it never runs out. */
function noise(t: number, seed: number, period: number): number {
    const u = t / period + 80;
    const i = Math.floor(u);
    const f = u - i;
    const p0 = key(seed, i - 1);
    const p1 = key(seed, i);
    const p2 = key(seed, i + 1);
    const p3 = key(seed, i + 2);
    return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
}

/** Three octaves of `noise`: the main one, plus a faster and a much faster one with less weight. */
const fractal = (t: number, seed: number, period: number) =>
    0.7 * noise(t, seed, period) + 0.22 * noise(t, seed + 50, period * 0.37) + 0.08 * noise(t, seed + 90, period * 0.13);

const clamp = (x: number, limit: number) => Math.max(-limit, Math.min(limit, x));

/** 0 at t <= 0, easing to 1 at `easeIn` seconds, with no jump in speed at either end. */
export function ease(t: number): number {
    const x = Math.min(1, Math.max(0, t / A.easeIn));
    return x * x * (3 - 2 * x);
}

interface Vec3 {
    x: number;
    y: number;
    z: number;
}
interface Angles {
    yaw: number;
    pitch: number;
    roll: number;
}

// ---- the body, before easing in -------------------------------------------------------------------------------------------------

function driftRaw(t: number, o: Vec3) {
    const p = A.path;
    const along = p.along.amplitude * fractal(t, p.along.seed, p.along.period);
    const across = p.across.amplitude * fractal(t, p.across.seed, p.across.period);
    const wander = fractal(t, p.wander.seed, p.wander.period);
    o.x = p.alongAxis[0] * along + p.acrossAxis[0] * across + p.wander.x * wander;
    o.y = p.alongAxis[1] * along + p.acrossAxis[1] * across + p.wander.y * wander;
    o.z =
        p.depth.amplitude * fractal(t, p.depth.seed, p.depth.period) +
        p.depth.ripple.amplitude * fractal(t, p.depth.ripple.seed, p.depth.ripple.period);
}

const dA: Vec3 = { x: 0, y: 0, z: 0 };
const dB: Vec3 = { x: 0, y: 0, z: 0 };
const vel: Vec3 = { x: 0, y: 0, z: 0 };

/** Velocity (design px/s, world units/s) by central difference. */
function velocityRaw(t: number, o: Vec3) {
    const e = 0.08;
    driftRaw(t - e, dA);
    driftRaw(t + e, dB);
    o.x = (dB.x - dA.x) / (2 * e);
    o.y = (dB.y - dA.y) / (2 * e);
    o.z = (dB.z - dA.z) / (2 * e);
}

/** Orientation offsets in degrees from the approved orientation. */
function orientRaw(t: number, o: Angles) {
    const q = A.orient;
    velocityRaw(t, vel);
    o.yaw = q.yaw.amplitude * fractal(t, q.yaw.seed, q.yaw.period) + clamp(q.yaw.drift.gain * vel.x, q.yaw.drift.limit);
    o.pitch =
        q.pitch.amplitude * fractal(t, q.pitch.seed, q.pitch.period) +
        clamp(q.pitch.climb.gain * vel.y, q.pitch.climb.limit) +
        clamp(q.pitch.depth.gain * vel.z, q.pitch.depth.limit);
    o.roll = q.roll.amplitude * fractal(t, q.roll.seed, q.roll.period) + clamp(q.roll.bank.gain * vel.x, q.roll.bank.limit);
}

const oA: Angles = { yaw: 0, pitch: 0, roll: 0 };
const oB: Angles = { yaw: 0, pitch: 0, roll: 0 };
const rates: Angles = { yaw: 0, pitch: 0, roll: 0 };

/** Turning rates in degrees per second, by central difference. */
function ratesRaw(t: number, o: Angles) {
    const e = 0.1;
    orientRaw(t - e, oA);
    orientRaw(t + e, oB);
    o.yaw = (oB.yaw - oA.yaw) / (2 * e);
    o.pitch = (oB.pitch - oA.pitch) / (2 * e);
    o.roll = (oB.roll - oA.roll) / (2 * e);
}

// ---- the limbs ------------------------------------------------------------------------------------------------------------------

/** Bone order of the limb table; the same 11 bones the model is skinned to. */
export const LIMB_BONES: readonly string[] = Object.keys(A.limbs);
const AXES = LIMB_BONES.length * 3;

const spring = (() => {
    const make = () => new Float64Array(AXES);
    const s = { amp: make(), period: make(), seed: make(), omega: make(), zeta: make(), kPitch: make(), kYaw: make(), kRoll: make(), active: new Uint8Array(AXES) };
    LIMB_BONES.forEach((bone, b) => {
        for (let a = 0; a < 3; a++) {
            const row = A.limbs[bone][a];
            const j = b * 3 + a;
            [s.amp[j], s.period[j], s.seed[j], s.omega[j], s.zeta[j], s.kPitch[j], s.kYaw[j], s.kRoll[j]] = row;
            s.active[j] = s.amp[j] !== 0 || s.kPitch[j] !== 0 || s.kYaw[j] !== 0 || s.kRoll[j] !== 0 ? 1 : 0;
        }
    });
    return s;
})();

/** Fixed step for the springs; a long jump in time (a review aid) uses a coarser one, a spring this slow is still stable and accurate. */
const STEP = 1 / 120;
const COARSE_STEP = 1 / 60;
const COARSE_ABOVE = 2;

const sim = {
    tPrev: 0,
    tCur: 0,
    prev: new Float64Array(AXES),
    cur: new Float64Array(AXES),
    vel: new Float64Array(AXES),
};

/** Back to rest at t = 0. Called when the chapter is entered, and automatically if the clock ever goes backwards. */
export function resetAstronautMotion() {
    sim.tPrev = 0;
    sim.tCur = 0;
    sim.prev.fill(0);
    sim.cur.fill(0);
    sim.vel.fill(0);
}

function stepSim(dt: number) {
    const T = sim.tCur;
    sim.prev.set(sim.cur);
    const g = ease(T);
    if (g > 0) {
        ratesRaw(T, rates);
        for (let j = 0; j < AXES; j++) {
            if (!spring.active[j]) continue;
            let force = spring.amp[j] !== 0 ? spring.amp[j] * fractal(T, spring.seed[j], spring.period[j]) : 0;
            force += spring.kPitch[j] * rates.pitch + spring.kYaw[j] * rates.yaw + spring.kRoll[j] * rates.roll;
            force *= g;
            const w = spring.omega[j];
            sim.vel[j] += (w * w * (force - sim.cur[j]) - 2 * spring.zeta[j] * w * sim.vel[j]) * dt;
            sim.cur[j] += sim.vel[j] * dt;
        }
    }
    sim.tPrev = T;
    sim.tCur = T + dt;
}

function limbsAt(t: number, out: Float64Array) {
    if (t < sim.tPrev - 1e-9) resetAstronautMotion();
    while (sim.tCur < t) stepSim(t - sim.tCur > COARSE_ABOVE ? COARSE_STEP : STEP);
    const span = sim.tCur - sim.tPrev;
    const u = span > 0 ? Math.min(1, Math.max(0, (t - sim.tPrev) / span)) : 0;
    for (let j = 0; j < AXES; j++) out[j] = sim.prev[j] + (sim.cur[j] - sim.prev[j]) * u;
}

// ---- public ---------------------------------------------------------------------------------------------------------------------

export interface AstronautMotion {
    /** Design pixels from the approved position (+x right, +y down). */
    dx: number;
    dy: number;
    /** World units toward the camera; perspective alone changes the astronaut's apparent size. */
    dz: number;
    /** Degrees, added to the approved orientation. */
    yaw: number;
    pitch: number;
    roll: number;
    /** Degrees added to the approved pose: three values (x, y, z) per bone, in `LIMB_BONES` order. */
    limbs: Float64Array;
}

export function createAstronautMotion(): AstronautMotion {
    return { dx: 0, dy: 0, dz: 0, yaw: 0, pitch: 0, roll: 0, limbs: new Float64Array(AXES) };
}

/** Height of the rock's top edge (design px) under screen position x, from the measured outline; flat beyond its ends. */
function cliffAt(x: number): number {
    const c = A.ground.cliff;
    if (x <= c[0][0]) return c[0][1];
    for (let i = 1; i < c.length; i++) {
        if (x <= c[i][0]) {
            const u = (x - c[i - 1][0]) / (c[i][0] - c[i - 1][0]);
            return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * u;
        }
    }
    return c[c.length - 1][1];
}

/**
 * How far the downward drift must be eased so the boots stay clear of the cliff: zero while they are further than `margin` from the rock's
 * top edge, then growing smoothly (value and slope both start at zero) so the excess is squeezed toward `knee`.
 */
function groundLift(dx: number, dy: number, dz: number, pitch: number, roll: number): number {
    const G = A.ground;
    const lowest = G.boot.dy * dy + G.boot.pitch * pitch + G.boot.roll * roll + G.boot.dz * dz; // px the lowest boot point has moved down
    const allowed = cliffAt(G.restBoot.x + dx) - G.restBoot.y - G.margin;
    const over = lowest - allowed;
    return over > 0 ? (over * over) / (over + G.knee) : 0;
}

const bodyDrift: Vec3 = { x: 0, y: 0, z: 0 };
const bodyAngles: Angles = { yaw: 0, pitch: 0, roll: 0 };

/** The body alone (position and orientation), for any time: no history is needed, so particles can ask for the moment they were born. */
export function bodyAt(t: number, out: AstronautMotion): AstronautMotion {
    const time = Number.isFinite(t) ? t : 0;
    const g = ease(time);
    const c = A.cursor;
    const mx = astronautControl.mouseX;
    const my = astronautControl.mouseY;
    if (g === 0) {
        out.dx = mx * c.x;
        out.dy = my * c.y;
        out.dz = 0;
        out.yaw = mx * c.yaw;
        out.pitch = my * c.pitch;
        out.roll = 0;
        return out;
    }
    driftRaw(time, bodyDrift);
    orientRaw(time, bodyAngles);
    const dx = g * bodyDrift.x;
    const dy = g * (bodyDrift.y + A.ground.bias);
    const dz = g * bodyDrift.z;
    const pitch = g * bodyAngles.pitch;
    const roll = g * bodyAngles.roll;
    out.dx = dx + mx * c.x;
    out.dy = dy - groundLift(dx, dy, dz, pitch, roll) + my * c.y;
    out.dz = dz;
    out.yaw = g * bodyAngles.yaw + mx * c.yaw;
    out.pitch = pitch + my * c.pitch;
    out.roll = roll;
    return out;
}

/** Body and limbs at time `t` (the chapter clock). Call with non-decreasing times; going backwards restarts the limbs from rest. */
export function sampleAstronaut(t: number, out: AstronautMotion): AstronautMotion {
    const time = Number.isFinite(t) ? t : 0;
    bodyAt(time, out);
    limbsAt(time, out.limbs);
    const c = A.cursor;
    const root = LIMB_BONES.indexOf("root") * 3;
    const head = LIMB_BONES.indexOf("head") * 3;
    if (root >= 0) {
        out.limbs[root] += astronautControl.mouseY * c.rootPitch;
        out.limbs[root + 1] += astronautControl.mouseX * c.rootYaw;
    }
    if (head >= 0) {
        out.limbs[head] += astronautControl.mouseY * c.headPitch;
        out.limbs[head + 1] += astronautControl.mouseX * c.headYaw;
    }
    return out;
}

/** Cheap deterministic hash in 0..1, shared with the particles. */
export const hash01 = hash;
export { TAU };
