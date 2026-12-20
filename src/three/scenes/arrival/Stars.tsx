"use client";

import { useEffect, useMemo } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import * as THREE from "three";
import { ASSETS, CENTRE, MOTION, PXU, STARS_DEPTH } from "@/config/arrival";
import { motion } from "./motion";

interface StarFile {
    cell: number;
    columns: string[];
    stars: number[][];
}

// 2B: aTw = twinkle (cycles 1, phase 1, cycles 2, phase 2), aAm = twinkle depth, aLy = (depth layer, share of the layer's drift this star takes).
const VERT = /* glsl */ `
attribute vec2 aPos; attribute vec3 aS; attribute vec3 aC; attribute vec3 aK;
attribute vec4 aTw; attribute float aAm; attribute vec2 aLy;
uniform float uDepth; uniform float uPxu; uniform vec2 uCentre; uniform float uCell;
uniform float uTw; uniform float uWrap; uniform vec2 uLayer[3];
varying vec2 vLocal; varying vec3 vS; varying vec3 vC; varying vec3 vK;
void main() {
  vLocal = position.xy * uCell;                       // design pixels from the star's centre
  // Two sines per star, each a whole number of cycles per wrap period; the value at t = 0 is subtracted, so the approved brightness is the starting point.
  float k = 6.28318531 * uTw / uWrap;
  float tw = 0.65 * (sin(aTw.x * k + aTw.y) - sin(aTw.y)) + 0.35 * (sin(aTw.z * k + aTw.w) - sin(aTw.w));
  vS = aS * (1.0 + aAm * tw); vC = aC; vK = aK;
  vec2 p = aPos + uLayer[int(aLy.x + 0.5)] * aLy.y + vLocal;
  vec3 w = vec3((p.x - uCentre.x) * uPxu * uDepth, -(p.y - uCentre.y) * uPxu * uDepth, -uDepth);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(w, 1.0);
}`;

// Same tone curve as the planet shader, so a star adds exactly what it added when it was drawn inside that shader.
const FRAG = /* glsl */ `
varying vec2 vLocal; varying vec3 vS; varying vec3 vC; varying vec3 vK;
vec3 aces(vec3 c) { return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
vec3 tone(vec3 c) { return pow(max(aces(c), 1e-6), vec3(1.0 / 2.2)); }
void main() {
  float f = smoothstep(1.3, 0.0, length(vLocal));
  gl_FragColor = vec4((tone(vC + vS * f) - tone(vC)) * vK, 1.0);
}`;

/** Small deterministic generator: the same star always twinkles the same way, on every machine and every run. */
function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

/**
 * The star field as its own layer: one small sprite per star, added on top of the planet backdrop.
 * The list was extracted from the approved picture, so the pattern is identical on every graphics card
 * (the original drew stars from a hash that depends on how a card rounds sin()).
 */
export function Stars() {
    const file = useLoader(THREE.FileLoader, ASSETS.stars) as string;

    const { geometry, material } = useMemo(() => {
        const data = JSON.parse(file) as StarFile;
        const n = data.stars.length;
        const pos = new Float32Array(n * 2);
        const s = new Float32Array(n * 3);
        const c = new Float32Array(n * 3);
        const k = new Float32Array(n * 3);
        const tw = new Float32Array(n * 4);
        const am = new Float32Array(n);
        const ly = new Float32Array(n * 2);

        // Brightness rank decides the depth layer: the brighter the star, the nearer, so the more it drifts.
        const energy = data.stars.map((r) => Math.max(r[2], r[3], r[4]));
        const order = energy.map((_, i) => i).sort((a, b) => energy[a] - energy[b]);
        const layerOf = new Array<number>(n);
        const [far, mid] = MOTION.stars.layerShare;
        order.forEach((idx, rank) => (layerOf[idx] = rank < far * n ? 0 : rank < (far + mid) * n ? 1 : 2));
        const C = { x: 1404, y: 1045.8, r: 875.4 }; // the globe, as in the planet shader

        data.stars.forEach((r, i) => {
            pos.set([r[0], r[1]], i * 2);
            s.set([r[2], r[3], r[4]], i * 3);
            c.set([r[5], r[6], r[7]], i * 3);
            k.set([r[8], r[9], r[10]], i * 3);

            const rnd = mulberry32(Math.imul(i + 1, 0x9e3779b1) ^ 0x2b1c4d);
            const [lo, hi] = MOTION.stars.amplitude;
            const [kLo, kHi] = MOTION.stars.cycles;
            const [minF, maxF] = MOTION.stars.limits;
            const steady = rnd() < MOTION.stars.steady;
            const k1 = Math.round(kLo + rnd() * (kHi - kLo));
            const k2 = Math.round(kLo + rnd() * (kHi - kLo));
            const p1 = rnd() * Math.PI * 2;
            const p2 = rnd() * Math.PI * 2;
            let depth = lo + rnd() * (hi - lo);
            depth *= 1 - 0.55 * smooth(0.3, 1.1, energy[i]); // the brightest stars twinkle least
            // Keep the star between its limits, wherever on its cycle the approved frame caught it.
            const offset = 0.65 * Math.sin(p1) + 0.35 * Math.sin(p2);
            const up = 1 - offset;
            const down = 1 + offset;
            depth = Math.min(depth, (maxF - 1) / up, (1 - minF) / down);
            tw.set([k1, p1, k2, p2], i * 4);
            am[i] = steady ? 0 : depth;

            const limb = Math.hypot(r[0] - C.x, r[1] - C.y) - C.r;
            ly.set([layerOf[i], smooth(MOTION.stars.limbFixed, MOTION.stars.limbFree, limb)], i * 2);
        });
        const g = new THREE.InstancedBufferGeometry();
        const quad = new THREE.PlaneGeometry(1, 1);
        g.index = quad.index;
        g.setAttribute("position", quad.getAttribute("position"));
        g.setAttribute("aPos", new THREE.InstancedBufferAttribute(pos, 2));
        g.setAttribute("aS", new THREE.InstancedBufferAttribute(s, 3));
        g.setAttribute("aC", new THREE.InstancedBufferAttribute(c, 3));
        g.setAttribute("aK", new THREE.InstancedBufferAttribute(k, 3));
        g.setAttribute("aTw", new THREE.InstancedBufferAttribute(tw, 4));
        g.setAttribute("aAm", new THREE.InstancedBufferAttribute(am, 1));
        g.setAttribute("aLy", new THREE.InstancedBufferAttribute(ly, 2));
        g.instanceCount = n;
        const m = new THREE.ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            transparent: true,
            side: THREE.DoubleSide, // design pixels run downwards, so the quads are wound the other way round
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            depthTest: true,
            toneMapped: false,
            uniforms: {
                uDepth: { value: STARS_DEPTH },
                uPxu: { value: PXU },
                uCentre: { value: new THREE.Vector2(CENTRE.x, CENTRE.y) },
                uCell: { value: data.cell },
                uTw: { value: 0 },
                uWrap: { value: MOTION.stars.wrap },
                uLayer: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
            },
        });
        return { geometry: g, material: m };
    }, [file]);

    // Twinkle runs on a wrapped clock; the layers' bounded drift is worked out here, in double precision, and handed over as three offsets.
    useFrame(() => {
        const t = motion.t;
        const u = material.uniforms;
        u.uTw.value = ((t % MOTION.stars.wrap) + MOTION.stars.wrap) % MOTION.stars.wrap;
        const a = (MOTION.stars.directionDeg * Math.PI) / 180;
        const layers = u.uLayer.value as THREE.Vector2[];
        MOTION.stars.layers.forEach((l, i) => {
            const d = l.amplitude * Math.sin((2 * Math.PI * t) / l.period);
            layers[i].set(Math.cos(a) * d, Math.sin(a) * d);
        });
    });

    useEffect(
        () => () => {
            geometry.dispose();
            material.dispose();
        },
        [geometry, material],
    );

    return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-25} />;
}
