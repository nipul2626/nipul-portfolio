import * as THREE from "three";
import { BELT, PROJECTS_SCENE } from "@/config/projects";
import type { Quality } from "@/state/experience";
import { seeded } from "@/three/scenes/skills/points";
import { VIEW_GLSL } from "@/three/scenes/skills/shaders";
import { SPACE_GLSL, TOUCH_GLSL } from "./space";

/**
 * Projects: every free grain of the place, in one buffer and one draw, and the lines of the orbits. A grain's place is a pure function of
 * its own numbers and the clock:
 *
 *   0 wind    plasma leaving the star on long spirals
 *   1 belt    the fine debris between the asteroids
 *   2 far     motes deep in the nebula, almost still: they give the place its size
 *   3 near    a few large, soft ones close to the eye
 *   4 orbit   matter strung along the worlds' paths
 */
export const PATHS = 9;

export const PATHS_GLSL = /* glsl */ `
uniform vec4 uPath[${PATHS}];   // the paths round the star: half width, half height, lean, how near they come
uniform float uPathLight[${PATHS}];
vec2 onPath(vec4 P, float a) {
  float c = cos(P.z), s = sin(P.z);
  vec2 e = vec2(P.x * cos(a), P.y * sin(a)) / (1.0 - P.w * sin(a));
  return STAR + vec2(c * e.x - s * e.y, s * e.x + c * e.y);
}
// Nearer to the eye below the star, farther above it.
float pathDepth(vec4 P, float a) { return 1.0 - P.w * sin(a); }
`;

export const MOTES_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
${SPACE_GLSL}
${TOUCH_GLSL}
${PATHS_GLSL}
uniform float uTime, uPx, uRate;
uniform vec4 uBelt;
uniform vec4 uIn;         // wind, far, near, orbits: 0..1
attribute float aKind;
attribute vec4 aA;
attribute vec4 aB;        // size (design px), light, two random numbers
varying vec3 vCol; varying float vSoft;
vec3 fire(float x) {
  vec3 c = mix(vec3(0.70, 0.05, 0.20), vec3(1.15, 0.24, 0.05), smoothstep(0.0, 0.4, x));
  c = mix(c, vec3(1.4, 0.62, 0.14), smoothstep(0.35, 0.75, x));
  return mix(c, vec3(1.8, 1.3, 0.75), smoothstep(0.75, 1.0, x));
}
vec3 violet(float x) {
  vec3 c = mix(vec3(0.36, 0.10, 0.98), vec3(1.0, 0.12, 0.74), smoothstep(0.1, 0.6, x));
  return mix(c, vec3(1.5, 0.75, 1.15), smoothstep(0.7, 1.0, x));
}
void main() {
  vec2 p = vec2(0.0);
  vec3 col = vec3(0.0);
  float light = aB.y, size = aB.x, k = 1.0, yield_ = 1.0;
  vSoft = 0.0;
  if (aKind < 0.5) {
    float t = fract(aA.x + uTime * aA.w);
    float r = 46.0 + aA.z * pow(t, 0.8);
    float a = aA.y + 2.6 * pow(t, 0.55) + uTime * 0.02 + 0.10 * sin(t * 12.0 + aB.z * 20.0);
    vec3 v = seenAt(STAR + vec2(cos(a), sin(a) * 0.86) * r, 1.0);
    p = v.xy; k = v.z;
    light *= smoothstep(0.0, 0.05, t) * pow(1.0 - t, 1.6) * uIn.x;
    col = mix(fire(1.0 - t * 1.1), violet(1.0 - t), smoothstep(0.1, 0.6, t + (aB.w - 0.5) * 0.7));
  } else if (aKind < 1.5) {
    float a = mod(aA.x + uTime * uRate * (1.0 - 0.3 * aA.y) + 3.14159265, 6.28318531) - 3.14159265;
    float there = smoothstep(${(BELT.from - 0.45).toFixed(3)}, ${(BELT.from + 0.4).toFixed(3)}, a) * (1.0 - smoothstep(${(BELT.to - 0.4).toFixed(3)}, ${(BELT.to + 0.4).toFixed(3)}, a));
    float form = smoothstep(0.0, 1.0, uBelt.x * 1.8 - 0.8 * aB.z);
    float o = 1.0 + aA.y * 0.20 + (1.0 - form) * 0.4;
    vec2 e = vec2(${BELT.rx.toFixed(1)} * cos(a), ${BELT.ry.toFixed(1)} * sin(a)) * o;
    float c = cos(${BELT.roll.toFixed(4)}), s = sin(${BELT.roll.toFixed(4)});
    vec3 v = seenAt(STAR + vec2(c * e.x - s * e.y, s * e.x + c * e.y) + vec2(0.0, aA.z), 1.0 - 0.42 * sin(a));
    p = v.xy; k = v.z;
    light *= there * form * uBelt.y * (0.6 + 0.4 * sin(uTime * (0.3 + aB.z) + aB.w * 6.28));
    col = mix(vec3(0.85, 0.42, 0.36), mix(fire(0.5 + 0.4 * aB.w), violet(0.75), step(0.6, aB.z)), step(0.55, aA.w));
  } else if (aKind < 2.5) {
    vec2 at = aA.xy + vec2(sin(uTime * 0.021 + aA.z), cos(uTime * 0.017 + aA.z * 1.7)) * 7.0;
    vec3 v = seenAt(at, 1.9 + aB.z);
    p = v.xy;
    light *= (0.55 + 0.45 * sin(uTime * (0.15 + 0.4 * aB.z) + aB.w * 6.28)) * uIn.y;
    col = aA.w > 0.5 ? fire(aA.w) : violet(aA.w * 2.0);
  } else if (aKind < 3.5) {
    float t = fract(aA.w + uTime * 0.0032 * (0.6 + aB.z));
    vec2 at = aA.xy + vec2(-150.0, 62.0) * (t - 0.5) + vec2(0.0, 16.0 * sin(t * 6.28 + aA.z));
    vec3 v = seenAt(at, 0.36 + 0.24 * aB.w);
    p = v.xy; k = v.z;
    light *= smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.8, 1.0, t)) * uIn.z;
    col = aB.z > 0.45 ? fire(0.35 + 0.5 * aB.w) : violet(0.4 + 0.5 * aB.w);
    vSoft = 1.0; yield_ = 1.5;
  } else {
    int i = int(aA.x + 0.5);
    float a = aA.y + uTime * 0.006 * (1.0 + 0.3 * aB.z);
    vec3 v = seenAt(onPath(uPath[i], a) + vec2(aA.z, aA.w), pathDepth(uPath[i], a));
    p = v.xy; k = v.z;
    float near = 0.5 + 0.5 * sin(a);
    light *= (0.25 + near) * uPathLight[i] * uIn.w * (0.6 + 0.4 * sin(uTime * (0.3 + aB.z) + aB.w * 6.28));
    col = fire(0.55 + 0.4 * aB.w);
  }
  p += touched(p, yield_);
  float s = size * k * uPx;
  vCol = col * light * min(1.0, s * s / 1.44);
  gl_Position = light > 0.002 ? toClip(p) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = clamp(max(s, 1.2) * 1.7, 1.0, 90.0);
}`,
    fragmentShader: /* glsl */ `
varying vec3 vCol; varying float vSoft;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  gl_FragColor = vec4(vCol * mix(exp(-d * 3.4), 0.7, vSoft * 0.6) * (1.0 - d), 0.0);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
};

export function buildMotes(quality: Quality): THREE.BufferGeometry {
    const n = PROJECTS_SCENE.dust[quality];
    const counts = [0.36, 0.26, 0.26, 0.012, 0.108].map((k) => Math.round(n * k));
    const total = counts.reduce((a, b) => a + b, 0);
    const kind = new Float32Array(total);
    const A = new Float32Array(total * 4);
    const B = new Float32Array(total * 4);
    const rnd = seeded(20261223);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(Math.PI * 2 * rnd());
    const grain = (fine: number, large: number) => fine + (large - fine) * rnd() ** 7;
    const TAU = Math.PI * 2;
    const more = Math.sqrt(26000 / n);
    let i = 0;
    const put = (k: number, a: readonly number[], size: number, light: number) => {
        kind[i] = k;
        A.set(a, i * 4);
        B.set([size, light, rnd(), rnd()], i * 4);
        i++;
    };
    for (let j = 0; j < counts[0]; j++) {
        // The wind leaves in strands.
        const arm = Math.floor(rnd() * 9);
        put(0, [rnd(), (arm / 9) * TAU + gauss() * 0.16, 170 + 250 * rnd(), 0.006 + 0.008 * rnd()], grain(0.65, 2.4), 0.85 * more * (0.3 + rnd()));
    }
    for (let j = 0; j < counts[1]; j++) put(1, [rnd() * TAU, gauss() * 0.75, gauss() * 9, rnd()], grain(0.55, 1.7), 0.5 * more * (0.3 + rnd()));
    for (let j = 0; j < counts[2]; j++) put(2, [688 + (rnd() - 0.5) * 2100, 424 + (rnd() - 0.5) * 1700, rnd() * TAU, rnd()], grain(0.6, 2.4), 0.55 * more * (0.2 + rnd() ** 2));
    for (let j = 0; j < counts[3]; j++) put(3, [688 + (rnd() - 0.5) * 1500, 440 + (rnd() - 0.5) * 1300, rnd() * TAU, rnd()], 2.2 + 5.5 * rnd() ** 3, 0.05 + 0.12 * rnd());
    for (let j = 0; j < counts[4]; j++) put(4, [Math.floor(rnd() * PATHS), rnd() * TAU, gauss() * 2.4, gauss() * 1.8], grain(0.6, 2.6), 0.6 * more * (0.2 + rnd()));
    const g = new THREE.BufferGeometry();
    // three.js needs a position attribute for the draw count; the shader places everything itself.
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute("aKind", new THREE.BufferAttribute(kind, 1));
    g.setAttribute("aA", new THREE.BufferAttribute(A, 4));
    g.setAttribute("aB", new THREE.BufferAttribute(B, 4));
    return g;
}

/** The orbits' lines: hair-thin, fading behind the star, with a few lights travelling on each. */
export const ORBITS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
${SPACE_GLSL}
${PATHS_GLSL}
uniform float uPx;
varying vec2 vAt; varying float vId, vLight, vWide;
void main() {
  int i = int(position.z + 0.5);
  float a = position.x * 6.28318531;
  vec4 P = uPath[i];
  vec3 v = seenAt(onPath(P, a), pathDepth(P, a)), w = seenAt(onPath(P, a + 0.004), pathDepth(P, a + 0.004));
  vec2 t = normalize(w.xy - v.xy + 1e-5);
  vWide = 7.0 / uPx + 2.0;
  vAt = vec2(a, position.y * vWide); vId = position.z; vLight = uPathLight[i];
  gl_Position = vLight > 0.0 ? toClip(v.xy + vec2(-t.y, t.x) * position.y * vWide) : vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform float uTime, uPx;
uniform vec4 uIn;
varying vec2 vAt; varying float vId, vLight, vWide;
void main() {
  float a = vAt.x, near = 0.5 + 0.5 * sin(a);
  float y = vAt.y * uPx;
  float line = exp(-y * y * 1.4);
  float around = 0.35 + 0.65 * sin(a * 2.0 + vId * 2.1) * sin(a * 3.0 + 1.0 + vId * 1.7);
  float n = 3.0 + mod(vId, 3.0);
  float f = fract(a / 6.28318531 * n - uTime * (0.0032 + 0.0011 * mod(vId, 4.0)) * n + vId * 0.37);
  float tail = pow(f, 14.0), along = min(f, 1.0 - f) * 6.28318531 / n * 420.0;
  float star = exp(-(along * along * 0.25 + vAt.y * vAt.y * 0.4)) + 0.12 * exp(-(along * along * 0.02 + vAt.y * vAt.y * 0.06));
  float drawn = smoothstep(0.0, 0.10, uIn.w * 1.12 - abs(fract(a / 6.28318531 + 0.25) - 0.5) * 2.0);
  vec3 ember = mix(vec3(1.15, 0.40, 0.10), vec3(0.95, 0.22, 0.45), 0.5 + 0.5 * sin(a + vId * 2.4));
  vec3 c = ember * line * (0.16 + 0.30 * max(around, 0.0) + tail * 1.5) + vec3(2.4, 1.1, 0.36) * star * 2.4;
  float edge = 1.0 - smoothstep(0.75, 1.0, abs(vAt.y) / vWide);
  gl_FragColor = vec4(c * (0.18 + 0.95 * near) * vLight * drawn * edge, 0.0);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    side: THREE.DoubleSide,
};

export function buildOrbitLines(): THREE.BufferGeometry {
    const SEGMENTS = 260;
    const v: number[] = [];
    const index: number[] = [];
    for (let k = 0; k < PATHS; k++) {
        const base = v.length / 3;
        for (let i = 0; i <= SEGMENTS; i++) v.push(i / SEGMENTS, -1, k, i / SEGMENTS, 1, k);
        for (let i = 0; i < SEGMENTS; i++) {
            const a = base + i * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3));
    g.setIndex(index);
    return g;
}
