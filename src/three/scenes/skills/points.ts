import * as THREE from "three";
import { SKILLS } from "@/config/skills";
import type { Quality } from "@/state/experience";
import { VIEW_GLSL } from "./shaders";

/**
 * Skills: every free particle, in one buffer and one draw. Each belongs to one of six families (`aKind`), and its place is a pure function
 * of its own numbers and the clock, so nothing is simulated or uploaded per frame:
 *
 *   0 disc     matter on the accretion disc, faster toward the hole; the far half is seen bent up over the shadow
 *   1 sphere   light held on circular paths just outside the shadow: a shell, brighter at its limb, passing in front and behind
 *   2 ring     gold and magenta dust carried round the main orbit with the bodies
 *   3 streams  sparks running down the great streams toward the hole (streams.ts draws the streams themselves)
 *   4 dust     sparse far and near motes, almost still: the scale of the place
 *   5 beam     the thread of light between the hole and the selected technology
 *
 * The numbers come from a fixed seed, so the same tier always builds the same buffer.
 */
export const GUIDE_COUNT = 9;

/**
 * The great streams, as cubic curves (design px from the hole, first point far out, last nearest the hole): the reference's fiery arms.
 * x0, y0, x1, y1, x2, y2, x3, y3, then width, light, heat.
 */
export const GUIDES: readonly (readonly number[])[] = [
    [-440, -420, -330, -330, -400, -190, -236, -168, 46, 1.0, 0.95],
    [10, 366, -430, 420, -720, 120, -350, 12, 54, 1.15, 1.0],
    [1240, 60, 640, 190, 380, 306, 150, 286, 50, 1.1, 1.0],
    [1240, -470, 720, -350, 470, -276, 372, -190, 40, 0.75, 0.75],
    [210, -430, 322, -330, 356, -250, 296, -178, 34, 0.7, 0.8],
    [-470, 40, -420, 170, -330, 214, -214, 246, 30, 0.6, 0.7],
    [-1240, -420, -760, -270, -600, -300, -420, -236, 38, 0.5, 0.5],
    [-1100, 520, -420, 300, 60, 440, 330, 356, 40, 0.5, 0.45],
    [1240, 150, 700, -20, 540, 76, 404, 6, 34, 0.4, 0.4],
];

export const GUIDE_GLSL = /* glsl */ `
uniform vec4 uGuideA[${GUIDE_COUNT}];
uniform vec4 uGuideB[${GUIDE_COUNT}];
uniform vec3 uGuideC[${GUIDE_COUNT}];
uniform vec3 uGuideTurn;   // cos, sin, scale: the streams' placing in this composition
vec2 guideAt(int g, float t, out vec2 tangent) {
  vec2 a = uGuideA[g].xy, b = uGuideA[g].zw, c = uGuideB[g].xy, d = uGuideB[g].zw;
  float m = 1.0 - t;
  vec2 p = m * m * m * a + 3.0 * m * m * t * b + 3.0 * m * t * t * c + t * t * t * d;
  tangent = 3.0 * m * m * (b - a) + 6.0 * m * t * (c - b) + 3.0 * t * t * (d - c);
  mat2 R = mat2(uGuideTurn.x, uGuideTurn.y, -uGuideTurn.y, uGuideTurn.x);
  tangent = normalize(R * tangent);
  return R * p * uGuideTurn.z;
}
`;

export const POINTS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
${GUIDE_GLSL}
uniform float uTime, uTau, uInc, uRoll, uShadowR, uPx;
uniform float uDiscIn, uRingIn, uDustIn, uFieldIn;
uniform float uDrain;   // leaving for Projects: how far loose matter has been drawn in (0 at rest)
uniform vec4 uOrbit;    // main orbit: rx, ry, roll, turn
uniform vec4 uHover;    // the hovered body: place, radius, strength
uniform vec4 uSelect;   // the selected body: place, radius, strength of the beam
attribute float aKind;
attribute vec4 aA;
attribute vec4 aB;      // size (design px), light, two random numbers
varying vec3 vCol;
const float RS = 2.598076;
vec3 fire(float x) {
  vec3 c = mix(vec3(0.62, 0.03, 0.28), vec3(1.0, 0.14, 0.05), smoothstep(0.0, 0.35, x));
  c = mix(c, vec3(1.3, 0.52, 0.10), smoothstep(0.3, 0.7, x));
  return mix(c, vec3(1.8, 1.25, 0.62), smoothstep(0.7, 1.0, x));
}
vec3 violet(float x) {
  vec3 c = mix(vec3(0.34, 0.08, 0.95), vec3(0.95, 0.12, 0.62), smoothstep(0.1, 0.6, x));
  return mix(c, vec3(1.4, 0.62, 0.95), smoothstep(0.7, 1.0, x));
}
// A place round the hole (rs; x right, y up, z toward us) as it is seen: what is behind is bent outward. False: hidden.
bool seen(vec3 w, out vec2 p) {
  float r = length(w.xy);
  if (w.z < 0.0) {
    float ri = 0.5 * (r + sqrt(r * r - 8.0 * w.z));
    w.xy *= ri / max(r, 1e-3);
    if (ri < RS) return false;
  }
  float px = uShadowR / RS, c = cos(uRoll), s = sin(uRoll);
  vec2 q = vec2(w.x, -w.y) * px;
  p = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  return true;
}
void main() {
  vec2 p = vec2(0.0);
  vec3 col = vec3(0.0);
  float light = aB.y, size = aB.x;
  bool show = true;
  if (aKind < 0.5) {
    float R = aA.x, a = aA.y + uTau * 0.40 * pow(R / 2.38, -1.5);
    float wob = aA.z * (1.0 + 0.3 * sin(a * 3.0 + aB.z * 20.0));
    vec2 d = vec2(cos(a), sin(a)) * R;
    vec3 w = vec3(d.x, d.y * cos(uInc) + wob * sin(uInc), -d.y * sin(uInc) + wob * cos(uInc));
    show = seen(w, p) && uShadowR > 1.0;
    float x = (R - 2.38) / 6.9;
    float beam = 1.0 / (1.0 + 0.4 * sin(uInc) * cos(a) * pow(2.38 / R, 0.5));
    col = fire(clamp(1.05 - x * 1.15 + (aA.w - 0.5) * 0.4, 0.0, 1.0));
    light *= beam * beam * smoothstep(0.0, 0.25, uDiscIn * 1.3 - x) * (0.7 + 0.5 * sin(uTime * (0.6 + aB.w) + aB.z * 6.28));
  } else if (aKind < 1.5) {
    // A circular path with its own plane.
    float a = aA.z + uTime * (0.16 + 0.22 * aB.z) * (aB.w < 0.82 ? 1.0 : -1.0);
    float ci = cos(aA.x), si = sin(aA.x), cn = cos(aA.y), sn = sin(aA.y);
    vec3 o = vec3(cos(a), sin(a) * ci, sin(a) * si);
    vec3 w = vec3(cn * o.x - sn * o.y, sn * o.x + cn * o.y, o.z) * aA.w;
    show = seen(w, p) && uShadowR > 1.0;
    float limb = 1.0 - abs(w.z) / aA.w;
    float clump = 0.5 + 0.5 * sin(a * 2.0 + aA.y * 3.0 + aB.z * 1.5);
    light *= (0.012 + 1.25 * limb * limb * limb) * (0.25 + clump * clump) * uRingIn;
    col = aB.z > 0.62 ? fire(0.45 + 0.5 * clump) : violet(0.25 + 0.6 * clump);
  } else if (aKind < 2.5) {
    float a = aA.x + uOrbit.w * aA.z + 0.05 * sin(uTime * 0.21 + aB.z * 6.28);
    float off = aA.y * (1.0 + 0.22 * sin(uTime * 0.3 + aB.w * 6.28));
    float ca = cos(a), sa = sin(a);
    vec2 n = normalize(vec2(uOrbit.y * ca, uOrbit.x * sa));
    vec2 e = vec2(uOrbit.x * ca, uOrbit.y * sa) + n * off;
    float c = cos(uOrbit.z), s = sin(uOrbit.z);
    p = vec2(c * e.x - s * e.y, s * e.x + c * e.y);
    float along = a - uOrbit.w;
    float part = 0.5 + 0.5 * sin(along * 3.0 + 0.9);
    float knots = 0.30 + 0.9 * pow(0.5 + 0.5 * cos(along * 8.0 + 3.14159), 1.6) * (0.55 + 0.45 * sin(along * 5.0 + 2.0));
    col = mix(fire(0.62 + 0.36 * aA.w), violet(0.45 + 0.5 * aA.w), smoothstep(0.42, 0.62, part + (aB.w - 0.5) * 0.35));
    light *= knots * (0.75 + 0.35 * sin(uTime * (0.4 + aB.z) + aB.w * 6.28)) * uDustIn;
    // Matter near a touched body wakes and is drawn toward it a little.
    vec2 h = p - uHover.xy;
    float near = exp(-dot(h, h) / (uHover.z * uHover.z * 4.2)) * uHover.w;
    light *= 1.0 + 2.6 * near;
    p -= normalize(h + 1e-3) * near * 5.0;
  } else if (aKind < 3.5) {
    int g = int(aA.x + 0.5);
    float t = fract(aA.y + uTime * aA.w);
    float tt = t * 1.06 - 0.03;
    vec2 tan0;
    vec2 at = guideAt(g, tt, tan0);
    float wide = uGuideC[g].x * (1.15 - 0.55 * tt);
    float curl = 0.34 * sin(tt * 9.0 + aB.z * 6.28 + uTime * 0.12) + 0.2 * sin(tt * 21.0 + aB.w * 6.28);
    p = at + vec2(-tan0.y, tan0.x) * wide * (aA.z + curl * (0.3 + abs(aA.z)));
    float core = exp(-aA.z * aA.z * 2.4);
    light *= uGuideC[g].y * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.86, 1.0, t)) * (0.35 + core) * smoothstep(0.0, 0.6, uFieldIn * 1.6 - t) * smoothstep(0.0, 0.3, uFieldIn);
    col = mix(violet(0.55 + 0.4 * aB.z), fire(0.28 + 0.62 * core * aB.w + 0.15), smoothstep(0.1, 0.5, core * uGuideC[g].z + (aB.w - 0.5) * 0.3));
  } else if (aKind < 4.5) {
    float a = aA.y + uTime * 1.15 * pow(max(aA.x, 60.0) / 60.0, -1.5) * aA.z;
    p = vec2(cos(a), sin(a) * (0.86 + 0.14 * aB.z)) * aA.x * uGuideTurn.z;
    col = aA.w > 0.45 ? fire(aA.w) : violet(aA.w * 2.0);
    light *= (0.6 + 0.4 * sin(uTime * (0.2 + 0.5 * aB.z) + aB.w * 6.28)) * uFieldIn;
  } else {
    // From the disc's rim, along the turn of the matter, out to the body.
    float t = fract(aA.x + uTime * (0.10 + 0.07 * aB.z));
    float rEnd = length(uSelect.xy), aEnd = atan(uSelect.y, uSelect.x);
    float r0 = uShadowR * 1.55;
    float rr = mix(r0, rEnd - uSelect.z * 0.92, t);
    float ang = aEnd - 1.05 * pow(1.0 - t, 1.35) + aA.y * (0.035 + 0.055 * (1.0 - t));
    p = vec2(cos(ang), sin(ang)) * (rr + aA.z * 5.0 * (1.0 - 0.4 * t));
    light *= smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.93, 1.0, t)) * uSelect.w * (0.4 + 0.9 * t);
    col = mix(fire(0.8 + 0.2 * aA.w), violet(0.8), smoothstep(0.55, 1.0, t) * step(0.55, aA.w));
  }
  if (uDrain > 0.0 && aKind > 1.5) {
    // Drawn in: each grain in its turn, on a tightening spiral, brighter as it nears the disc.
    float r0 = length(p), k = clamp(uDrain * 1.55 - 0.55 * fract(aB.z * 3.3 + r0 / 900.0), 0.0, 1.0);
    float r1 = mix(r0, uShadowR * 0.9, k * k), turn = 1.5 * log(max(r0, 1.0) / max(r1, 1.0));
    float c = cos(turn), s2 = sin(turn);
    p = vec2(c * p.x - s2 * p.y, s2 * p.x + c * p.y) * r1 / max(r0, 1.0);
    light *= (1.0 + 1.6 * k) * (1.0 - smoothstep(0.86, 1.0, k));
  }
  float s = size * uPx;
  vCol = col * light * min(1.0, s * s / 1.44);
  gl_Position = show && light > 0.002 ? toClip(p) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = max(s, 1.2) * 1.7;
}`,
    fragmentShader: /* glsl */ `
varying vec3 vCol;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  gl_FragColor = vec4(vCol * exp(-d * 3.4) * (1.0 - d), 0.0);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true, // the light is added as it is (source factor ONE)
};

/** Mulberry32: small, fast, and the same everywhere. */
export function seeded(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function buildPoints(quality: Quality): THREE.BufferGeometry {
    const N = SKILLS.points;
    const counts = [N.disc[quality], N.sphere[quality], N.ring[quality], N.streams[quality], N.dust[quality], N.beam[quality]];
    const total = counts.reduce((a, b) => a + b, 0);
    const kind = new Float32Array(total);
    const A = new Float32Array(total * 4);
    const B = new Float32Array(total * 4);
    const rnd = seeded(20261222);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(Math.PI * 2 * rnd());
    const TAU = Math.PI * 2;
    // Streams get their share by width and light.
    const weights = GUIDES.map((g) => g[8] * g[9]);
    const sum = weights.reduce((a, b) => a + b, 0);
    const guide = () => {
        let x = rnd() * sum;
        for (let i = 0; i < weights.length; i++) if ((x -= weights[i]) <= 0) return i;
        return weights.length - 1;
    };
    let i = 0;
    const put = (k: number, a: readonly number[], size: number, light: number) => {
        kind[i] = k;
        A.set(a, i * 4);
        B.set([size, light, rnd(), rnd()], i * 4);
        i++;
    };
    /** Mostly fine grains, a few large ones. */
    const grain = (fine: number, large: number) => fine + (large - fine) * Math.pow(rnd(), 7);
    const share = (k: number) => Math.sqrt(26000 / Math.max(1, counts[k]));
    for (let n = 0; n < counts[0]; n++) {
        const R = 2.42 + 7.2 * Math.pow(rnd(), 1.35);
        put(0, [R, rnd() * TAU, gauss() * 0.035 * R, rnd()], grain(0.75, 2.3), 0.34 * share(0) * (0.4 + rnd()));
    }
    for (let n = 0; n < counts[1]; n++) {
        // Planes cluster in a few families, so the shell reads as woven strands rather than noise.
        const family = Math.floor(rnd() * 5);
        const inc = 0.35 + family * 0.52 + gauss() * 0.1;
        const node = family * 1.23 + gauss() * 0.16;
        put(1, [inc, node, rnd() * TAU, 2.68 + Math.abs(gauss()) * 0.26], grain(0.65, 1.6), 0.5 * share(1) * (0.4 + rnd()));
    }
    for (let n = 0; n < counts[2]; n++) {
        const wide = rnd() < 0.22;
        put(2, [rnd() * TAU, gauss() * (wide ? 19 : 6.5), 1, rnd()], grain(0.7, 2.6), 0.62 * share(2) * (0.35 + rnd()) * (wide ? 0.6 : 1));
    }
    for (let n = 0; n < counts[3]; n++) {
        put(3, [guide(), rnd(), gauss() * (rnd() < 0.3 ? 1.1 : 0.42), 0.006 + 0.012 * rnd()], grain(0.7, 2.8), 0.85 * share(3) * (0.35 + rnd()));
    }
    for (let n = 0; n < counts[4]; n++) {
        put(4, [130 + 760 * Math.sqrt(rnd()), rnd() * TAU, 0.6 + 0.8 * rnd(), rnd()], grain(0.7, 3.2), 0.36 * (0.3 + rnd()));
    }
    for (let n = 0; n < counts[5]; n++) {
        put(5, [rnd(), gauss(), gauss(), rnd()], grain(0.8, 2.2), 1.2 * Math.sqrt(1500 / counts[5]) * (0.4 + rnd()));
    }
    const g = new THREE.BufferGeometry();
    // three.js needs a position attribute for the draw count; the shader places everything itself.
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute("aKind", new THREE.BufferAttribute(kind, 1));
    g.setAttribute("aA", new THREE.BufferAttribute(A, 4));
    g.setAttribute("aB", new THREE.BufferAttribute(B, 4));
    return g;
}
