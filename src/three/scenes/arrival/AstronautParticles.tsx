"use client";

import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ASTRONAUT, CENTRE, INTERACTION, MOTION, PXU, designToWorld } from "@/config/arrival";
import { useExperience } from "@/state/experience";
import { cursorField, framing } from "./interaction";
import { motion } from "./motion";
import { TAU, bodyAt, createAstronautMotion, ease, hash01 as hash } from "./astronautMotion";

/** Where the particles are born: the approved pose's skinning matrices for the bones they are attached to, and the model's own offset. */
export interface ParticleAnchors {
    head: THREE.Matrix4;
    spine: THREE.Matrix4;
    p_shin: THREE.Matrix4;
    n_shin: THREE.Matrix4;
    /** The model's offset inside the astronaut group, and the x of the body's centre line in the model's own coordinates. */
    offset: THREE.Vector3;
    axisX: number;
}

const DEG = Math.PI / 180;
const P = MOTION.astronaut.particles;

/** Per-particle record kept between births (see `birth`): start point, start velocity, drift, and a few random numbers. */
const F = { x: 0, y: 1, z: 2, vx: 3, vy: 4, vz: 5, dx: 6, dy: 7, dz: 8, keep: 9, drag: 10, p11: 11, p12: 12, p13: 13, bright: 14, size: 15, count: 16 };

const VERTEX = /* glsl */ `
attribute vec3 aCol;
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying vec3 vC;
varying float vA;
void main() {
  vC = aCol;
  vA = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale;
}`;

const FRAGMENT = /* glsl */ `
varying vec3 vC;
varying float vA;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = dot(p, p);
  float a = exp(-d * 3.2) * vA * (1.0 - smoothstep(0.85, 1.0, d));
  gl_FragColor = vec4(vC * a, a);
}`;

/**
 * The astronaut's restrained particle effects, all closed-form in time (no state to drift out of step, any frame can be drawn on its own):
 *  - `trail`: gold motes born on the helmet, the backpack and the boots. Each keeps part of the body's speed at the moment of its birth, slows
 *    under drag and turns violet as it fades, so a short, soft wake stays behind the drifting body. Each lives 1.6 to 5 s, then rests.
 *  - `ambient`: faint dust in a window around the astronaut, drifting slowly and parting around the body.
 * Everything fades in with the motion, so the first frame is the approved still picture.
 * The cursor pushes nearby particles aside (a damped spring on top of the closed-form motion) and they settle back when it leaves; see `INTERACTION.particles`.
 */
export function AstronautParticles({ anchors }: { anchors: ParticleAnchors }) {
    const NT = P.trail;
    const N = P.trail + P.ambient;

    const rig = useMemo(() => {
        const position = new Float32Array(N * 3);
        const colour = new Float32Array(N * 3);
        const size = new Float32Array(N);
        const alpha = new Float32Array(N);
        const geometry = new THREE.BufferGeometry();
        const attrs = {
            position: new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage),
            aCol: new THREE.BufferAttribute(colour, 3).setUsage(THREE.DynamicDrawUsage),
            aSize: new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage),
            aAlpha: new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage),
        };
        geometry.setAttribute("position", attrs.position);
        geometry.setAttribute("aCol", attrs.aCol);
        geometry.setAttribute("aSize", attrs.aSize);
        geometry.setAttribute("aAlpha", attrs.aAlpha);
        const material = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: { uScale: { value: 1 } },
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
        });
        const points = new THREE.Points(geometry, material);
        points.name = "astronaut-particles";
        points.frustumCulled = false;
        points.renderOrder = 5;

        // Trail particles: class (0 helmet, 1 backpack, 2 boots), and a life cycle of `life` seconds alive then `gap` seconds at rest.
        const cls = new Uint8Array(NT);
        const life = new Float64Array(NT);
        const period = new Float64Array(NT);
        const phase = new Float64Array(NT);
        for (let i = 0; i < NT; i++) {
            const pct = i % 100;
            cls[i] = pct < P.helmetPct ? 0 : pct < P.helmetPct + P.packPct ? 1 : 2;
            const boot = cls[i] === 2;
            const h0 = hash(i * 1.7 + 0.3);
            const h1 = hash(i * 2.9 + 1.1);
            const h2 = hash(i * 4.3 + 2.2);
            life[i] = (boot ? 1.6 : 2.6) + h1 * (boot ? 1.4 : 2.4);
            period[i] = life[i] + 0.6 + h2 * (boot ? 1.2 : 3.4);
            phase[i] = h0 * period[i];
        }
        const record = new Float64Array(NT * F.count);
        const cycle = new Float64Array(NT).fill(Number.NaN);

        // Ambient dust: colours never change.
        for (let j = 0; j < P.ambient; j++) {
            const i = NT + j;
            const s1 = hash(j * 9.1);
            const warm = 0.35 + 0.4 * s1;
            colour[i * 3] = 0.85 * (0.6 + warm * 0.4) + 0.1;
            colour[i * 3 + 1] = 0.62;
            colour[i * 3 + 2] = 0.75 + 0.25 * (1 - warm);
        }
        // Cursor displacement per particle: x, y (design pixels) and their velocities. All zeros when the cursor is away.
        const off = new Float32Array(N * 4);
        return { position, colour, size, alpha, attrs, material, geometry, points, cls, life, period, phase, record, cycle, off };
    }, [N, NT]);

    const scratch = useMemo(
        () => ({
            body: createAstronautMotion(),
            body2: createAstronautMotion(),
            v: new THREE.Vector3(),
            quat: new THREE.Quaternion(),
            euler: new THREE.Euler(0, 0, 0, "YXZ"),
            scale: new THREE.Vector3(ASTRONAUT.scale, ASTRONAUT.scale, ASTRONAUT.scale),
            pos: new THREE.Vector3(),
            g: new THREE.Matrix4(),
            p0: new THREE.Vector3(),
            p1: new THREE.Vector3(),
            p2: new THREE.Vector3(),
            size2: new THREE.Vector2(),
            lastT: Number.NaN,
            lastScale: Number.NaN,
            displaced: false,
        }),
        [],
    );

    useEffect(
        () => () => {
            rig.geometry.dispose();
            rig.material.dispose();
        },
        [rig],
    );

    useFrame(({ gl, camera }, delta) => {
        const t = motion.t;
        // Particle sizes are in design pixels; convert to device pixels for the real canvas from its height and the camera's field of view.
        gl.getDrawingBufferSize(scratch.size2);
        // Device pixels per design pixel: the drawing buffer's height over the stretch of the design frame that is on screen.
        const pxScale = scratch.size2.y / framing.hd;
        const reduced = useExperience.getState().reducedMotion;
        const interacting = cursorField.presence > 1e-3 || scratch.displaced;
        if (t === scratch.lastT && pxScale === scratch.lastScale && !interacting) return;
        scratch.lastT = t;
        scratch.lastScale = pxScale;
        rig.material.uniforms.uScale.value = pxScale;

        const fade = ease(t);
        const { position, colour, size, alpha, record, cycle, cls, life, period, phase } = rig;
        const body = bodyAt(t, scratch.body);

        /** Position of a point fixed to `matrix`'s bone (in the model's own coordinates) at time `time`, in world space. */
        const anchorAt = (time: number, matrix: THREE.Matrix4, lx: number, ly: number, lz: number, out: THREE.Vector3) => {
            const b = bodyAt(time, scratch.body2);
            const p = designToWorld(ASTRONAUT.centre.x + b.dx, ASTRONAUT.centre.y + b.dy, ASTRONAUT.depth - b.dz);
            scratch.pos.set(p[0], p[1], p[2]);
            scratch.euler.set(b.pitch * DEG, (ASTRONAUT.yawDeg + b.yaw) * DEG, b.roll * DEG, "YXZ");
            scratch.quat.setFromEuler(scratch.euler);
            scratch.g.compose(scratch.pos, scratch.quat, scratch.scale);
            return out.set(lx, ly, lz).applyMatrix4(matrix).add(anchors.offset).applyMatrix4(scratch.g);
        };

        /** A new life begins: fix where it starts, how fast the body was moving there, and the random numbers it needs. */
        const birth = (i: number, k: number) => {
            const r = (n: number) => hash((i * 31.7 + k * 17.3) * 0.37 + n * 5.11);
            const te = k * period[i] + phase[i];
            const XC = anchors.axisX;
            let matrix = anchors.spine;
            let lx: number;
            let ly: number;
            let lz: number;
            if (cls[i] === 0) {
                const a = r(1) * TAU;
                const e = Math.acos(0.15 + 0.85 * r(2));
                matrix = anchors.head;
                lx = XC + 0.25 * Math.sin(e) * Math.cos(a);
                ly = 0.78 + 0.22 * Math.cos(e) + 0.03;
                lz = 0.01 + 0.25 * Math.sin(e) * Math.sin(a);
            } else if (cls[i] === 1) {
                lx = XC + (r(1) - 0.5) * 0.66;
                ly = -0.02 + r(2) * 0.66;
                lz = -0.56;
            } else {
                const p = r(1) < 0.5;
                matrix = p ? anchors.p_shin : anchors.n_shin;
                lx = XC + (p ? 0.125 : -0.125) + (r(2) - 0.5) * 0.1;
                ly = -0.93 + (r(3) - 0.5) * 0.12;
                lz = 0.03 + (r(4) - 0.5) * 0.12;
            }
            const { p0, p1, p2 } = scratch;
            anchorAt(te, matrix, lx, ly, lz, p0);
            anchorAt(te + 0.06, matrix, lx, ly, lz, p1);
            anchorAt(te - 0.06, matrix, lx, ly, lz, p2);
            const o = i * F.count;
            record[o + F.x] = p0.x;
            record[o + F.y] = p0.y;
            record[o + F.z] = p0.z;
            record[o + F.vx] = (p1.x - p2.x) / 0.12;
            record[o + F.vy] = (p1.y - p2.y) / 0.12;
            record[o + F.vz] = (p1.z - p2.z) / 0.12;
            const speed = (0.05 + 0.09 * r(5)) * PXU * ASTRONAUT.depth * 60;
            const dx = r(8) - 0.5;
            const dy = r(9) - 0.5;
            const dz = (r(10) - 0.5) * 0.8;
            const norm = Math.hypot(dx, dy, dz) || 1;
            const drift = (speed * 0.14) / norm;
            record[o + F.dx] = dx * drift;
            record[o + F.dy] = dy * drift;
            record[o + F.dz] = dz * drift;
            record[o + F.keep] = (cls[i] === 2 ? 0.55 : 0.35) + 0.4 * r(6);
            record[o + F.drag] = 0.55 + 0.9 * r(7);
            record[o + F.p11] = r(11);
            record[o + F.p12] = r(12);
            record[o + F.p13] = r(13);
            record[o + F.bright] = 0.3 + 0.7 * r(14);
            record[o + F.size] = r(15);
            cycle[i] = k;
        };

        const gold = P.gold;
        const violet = P.violet;
        for (let i = 0; i < NT; i++) {
            const k = Math.floor((t - phase[i]) / period[i]);
            const age = t - (k * period[i] + phase[i]);
            if (age > life[i]) {
                alpha[i] = 0;
                continue;
            }
            if (cycle[i] !== k) birth(i, k);
            const o = i * F.count;
            const keep = record[o + F.keep];
            const drag = record[o + F.drag];
            const gk = (1 - Math.exp(-drag * age)) / drag;
            position[i * 3] = record[o + F.x] + (record[o + F.vx] * keep + record[o + F.dx]) * gk + 0.012 * Math.sin(age * 0.9 + record[o + F.p11] * 6.28) * (1 + age);
            position[i * 3 + 1] = record[o + F.y] + (record[o + F.vy] * keep + record[o + F.dy]) * gk + 0.01 * Math.cos(age * 0.8 + record[o + F.p12] * 6.28) * (1 + age);
            position[i * 3 + 2] = record[o + F.z] + (record[o + F.vz] * keep + record[o + F.dz]) * gk;
            const u = age / life[i];
            const fin = Math.min(1, age / 0.3);
            const fout = Math.pow(Math.max(0, 1 - u), 1.35);
            const twinkle = 0.8 + 0.2 * Math.sin(age * 5 + record[o + F.p13] * 6.28);
            const bright = record[o + F.bright];
            alpha[i] = fade * P.gain * 0.9 * fin * fout * bright * twinkle;
            size[i] = (1.7 + 3.8 * record[o + F.size] * (0.5 + bright)) * (1 - 0.4 * u) * P.sizeScale;
            const m = Math.min(1, u * 1.2);
            colour[i * 3] = gold[0] * (1 - m) + violet[0] * m;
            colour[i * 3 + 1] = gold[1] * (1 - m) + violet[1] * m;
            colour[i * 3 + 2] = gold[2] * (1 - m) + violet[2] * m;
        }

        // Ambient dust. Positions are in design pixels around the astronaut's approved centre, wrapped into a window, pushed aside near the body.
        const cx = ASTRONAUT.centre.x;
        const cy = ASTRONAUT.centre.y;
        const { width: Wd, height: Hd, fade: edgeFade } = P.window;
        const px0 = cx + body.dx;
        const py0 = cy + body.dy;
        const depth = ASTRONAUT.depth - body.dz;
        const osc = (a: number, p: number, ph: number) => a * Math.sin((TAU * t) / p + ph);
        for (let j = 0; j < P.ambient; j++) {
            const i = NT + j;
            const s1 = hash(j * 9.1);
            const s2 = hash(j * 4.7);
            const s3 = hash(j * 6.3);
            const s4 = hash(j * 2.9);
            const a0 = s1 * TAU;
            const rad = 40 + Math.sqrt(s2) * 230;
            let X = cx + Math.cos(a0) * rad * 1.1 + osc(6 + 6 * s3, 9 + 9 * s4, s1 * 6) + t * (-1 - s3 * 1.5);
            let Y = cy + Math.sin(a0) * rad * 0.85 + osc(5 + 5 * s4, 11 + 8 * s2, s2 * 6) + t * (0.6 * s4);
            X = cx - Wd / 2 + ((((X - cx + Wd / 2) % Wd) + Wd) % Wd);
            Y = cy - Hd / 2 + ((((Y - cy + Hd / 2) % Hd) + Hd) % Hd);
            const dx = X - px0;
            const dy = Y - py0;
            const dd = Math.hypot(dx, dy) + 1e-3;
            const push = 30 * Math.exp((-dd * dd) / (2 * 70 * 70));
            X += (dx / dd) * push;
            Y += (dy / dd) * push;
            const edge = Math.min(1, Math.min(X - (cx - Wd / 2), cx + Wd / 2 - X) / edgeFade, Math.min(Y - (cy - Hd / 2), cy + Hd / 2 - Y) / edgeFade);
            const z = depth + (s3 - 0.5) * 2.5;
            const w = designToWorld(X, Y, depth);
            position[i * 3] = w[0];
            position[i * 3 + 1] = w[1];
            position[i * 3 + 2] = -z;
            alpha[i] = fade * Math.max(0, edge) * P.gain * (0.18 + 0.24 * s2) * (0.7 + 0.3 * Math.sin((TAU * t) / (4 + 4 * s1) + s3 * 6.28));
            size[i] = (1.3 + 2.4 * s4) * P.sizeScale;
        }

        // The cursor: a soft push on every particle near it, with a spring so they swell away and settle back without snapping.
        {
            const { sigma, push, freq, damping, glow } = INTERACTION.particles;
            const dt = Math.min(Math.max(delta, 0), 0.05);
            const presence = reduced ? 0 : cursorField.presence;
            const kSpring = freq * freq;
            const cDamp = 2 * damping * freq;
            const { off } = rig;
            let moving = false;
            for (let i = 0; i < N; i++) {
                const o = i * 4;
                if (alpha[i] <= 0) {
                    off[o] = off[o + 1] = off[o + 2] = off[o + 3] = 0;
                    continue;
                }
                const depthW = -position[i * 3 + 2];
                if (depthW <= 0) continue;
                const k = 1 / (PXU * depthW);
                const X = CENTRE.x + position[i * 3] * k;
                const Y = CENTRE.y - position[i * 3 + 1] * k;
                // The cursor on screen, expressed on this particle's plane (the camera has moved sideways, near planes shift more).
                const dx = X - (cursorField.x + cursorField.camX * k);
                const dy = Y - (cursorField.y - cursorField.camY * k);
                const dd = Math.hypot(dx, dy) + 1e-3;
                const f = presence * Math.exp((-dd * dd) / (2 * sigma * sigma));
                const tx = (dx / dd) * push * f;
                const ty = (dy / dd) * push * f;
                if (reduced) {
                    off[o] = off[o + 1] = off[o + 2] = off[o + 3] = 0;
                } else {
                    off[o + 2] += (kSpring * (tx - off[o]) - cDamp * off[o + 2]) * dt;
                    off[o + 3] += (kSpring * (ty - off[o + 1]) - cDamp * off[o + 3]) * dt;
                    off[o] += off[o + 2] * dt;
                    off[o + 1] += off[o + 3] * dt;
                    if (Math.abs(off[o]) + Math.abs(off[o + 1]) + Math.abs(off[o + 2]) + Math.abs(off[o + 3]) < 0.01 && f < 1e-3) {
                        off[o] = off[o + 1] = off[o + 2] = off[o + 3] = 0;
                    } else {
                        moving = true;
                    }
                }
                position[i * 3] += off[o] * PXU * depthW;
                position[i * 3 + 1] -= off[o + 1] * PXU * depthW;
                alpha[i] *= 1 + glow * f;
            }
            scratch.displaced = moving;
        }

        rig.attrs.position.needsUpdate = true;
        rig.attrs.aCol.needsUpdate = true;
        rig.attrs.aSize.needsUpdate = true;
        rig.attrs.aAlpha.needsUpdate = true;
    });

    return <primitive object={rig.points} />;
}

