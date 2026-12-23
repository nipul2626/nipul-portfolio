import * as THREE from "three";
import type { RingSpec } from "@/config/projectWorlds";
import { seeded } from "@/three/scenes/skills/points";
import { VIEW_GLSL } from "@/three/scenes/skills/shaders";

/**
 * Projects: ring systems. A ring lies in its world's plane and turns with it: many fine ringlets of different thickness (a profile from
 * the ring's own seed), clumps and thin places along them, and single grains that catch the light. The world hides its far side and casts
 * its shadow over it. It is one quad; the shader finds where each pixel's sight meets the plane.
 */
const PROFILE = 1024;

/** Ringlets from the inner edge (0) to the outer (1): R how thick, G how bright, B warm or cool. */
export function ringProfile(seed: number): THREE.DataTexture {
    const rnd = seeded(9000 + seed * 131);
    const body = new Float32Array(PROFILE);
    const light = new Float32Array(PROFILE);
    const tone = new Float32Array(PROFILE);
    const put = (x: number, w: number, b: number, l: number, t: number) => {
        const from = Math.max(0, Math.floor((x - w * 3) * PROFILE));
        const to = Math.min(PROFILE - 1, Math.ceil((x + w * 3) * PROFILE));
        for (let i = from; i <= to; i++) {
            const k = Math.exp(-(((i / PROFILE - x) / w) ** 2));
            body[i] += b * k;
            light[i] += l * k;
            tone[i] += t * k;
        }
    };
    // Broad bands, then ringlets, then hair-thin lines.
    for (let i = 0; i < 6; i++) put(0.06 + 0.88 * rnd(), 0.04 + 0.08 * rnd(), 0.25 + 0.35 * rnd(), 0.16 + 0.2 * rnd(), rnd() - 0.5);
    for (let i = 0; i < 26; i++) put(rnd(), 0.004 + 0.012 * rnd(), 0.35 * rnd(), 0.5 * rnd() ** 2, rnd() - 0.5);
    for (let i = 0; i < 70; i++) put(rnd(), 0.0012 + 0.002 * rnd(), 0.3 * rnd(), 0.95 * rnd() ** 3, rnd() - 0.5);
    // Two clear gaps.
    const gaps = [0.3 + 0.12 * rnd(), 0.68 + 0.14 * rnd()];
    const data = new Uint8Array(PROFILE * 4);
    for (let i = 0; i < PROFILE; i++) {
        const x = i / PROFILE;
        let k = Math.min(1, x / 0.05) * Math.min(1, (1 - x) / 0.09);
        for (const g of gaps) k *= 1 - 0.93 * Math.exp(-(((x - g) / 0.016) ** 2));
        data.set([Math.min(1, body[i] * k) * 255, Math.min(1, light[i] * k * 0.8) * 255, Math.min(1, Math.max(0, 0.5 + tone[i])) * 255, 255], i * 4);
    }
    const t = new THREE.DataTexture(data, PROFILE, 1, THREE.RGBAFormat);
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
}

/** The ring's plane in view space (x right, y up, z toward the eye): its normal and two directions in it. */
export function ringPlane(spec: RingSpec) {
    return tipRing({ n: new THREE.Vector3(), u: new THREE.Vector3(), v: new THREE.Vector3() }, spec.tilt, spec.roll);
}

/** The same, written into a plane that is already in use. */
export function tipRing(to: { n: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3 }, tilt: number, roll: number) {
    const c = Math.cos(-roll);
    const s = Math.sin(-roll);
    // Tipped toward the eye: its near half is seen below the world's middle.
    to.n.set(-Math.cos(tilt) * s, Math.cos(tilt) * c, Math.sin(tilt));
    to.v.set(Math.sin(tilt) * s, -Math.sin(tilt) * c, Math.cos(tilt));
    to.u.set(c, s, 0);
    return to;
}

export const RING_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
uniform vec4 uPlace;
uniform vec2 uRingR;
varying vec2 vQ;
void main() {
  vQ = position.xy * uRingR.y * 1.02;
  gl_Position = uPlace.w > 0.001 ? toClip(uPlace.xy + vec2(vQ.x, -vQ.y) * uPlace.z) : vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uProfile, uWeave;
uniform vec4 uPlace;
uniform vec3 uN, uU, uV, uSun, uIn, uOut;
uniform vec2 uRingR;
uniform vec4 uD;          // body, light, turn (rad), seed
uniform vec2 uForm;       // how much of it has gathered (0..1), the light on it
uniform float uPxR, uTime, uKind;   // 0 dust, 1 lines, 2 modules
varying vec2 vQ;
float hair(float d, float w) { float f = fwidth(d) + 1e-5; return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, w * 2.0 / f); }
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 P = vec3(vQ, -(uN.x * vQ.x + uN.y * vQ.y) / uN.z);
  float R = length(P), x = (R - uRingR.x) / (uRingR.y - uRingR.x);
  if (x < -0.02 || x > 1.02) discard;
  float an = atan(dot(P, uV), dot(P, uU));
  float turned = an - uD.z;
  // Along the ring: clumps and thin places, sheared a little, so it is matter and not a disc.
  float lap = turned * 0.15915494;
  float g0 = fwidth(lap), g1 = fwidth(fract(lap + 0.5)), lod = clamp(log2(max(min(g0, g1) * 1024.0, fwidth(x) * 220.0)), 0.0, 7.0);
  vec4 W = textureLod(uWeave, vec2(lap * 3.0 + x * 0.4, x * 0.42 + uD.w * 0.173), lod);
  vec4 Z = textureLod(uWeave, vec2(lap * 1.0 - x * 0.2, x * 0.16 + uD.w * 0.31), max(lod, 3.0));
  vec4 p = texture2D(uProfile, vec2(x, 0.5));
  float clump = 0.45 + 1.1 * smoothstep(0.28, 0.72, Z.z), thread = 0.72 + 0.8 * W.x + 0.5 * W.y;
  float dens = p.r * clump * thread * uD.x;
  float shine = (p.g * 1.5 * clump + p.r * 0.35) * thread;
  // Grains: cells along each ringlet, a few of them bright.
  vec2 cell = vec2(floor(x * 64.0), 0.0);
  cell.y = floor(lap * 420.0 + h1(cell) * 9.0);
  vec2 f = vec2(fract(x * 64.0), fract(lap * 420.0 + h1(vec2(cell.x, 0.0)) * 9.0)) - 0.5;
  float grain = step(0.90, h1(cell + uD.w)) * exp(-dot(f, f) * 18.0) * smoothstep(0.02, 0.2, p.r) * smoothstep(60.0, 150.0, uPxR);
  // The world's shadow, and the light through the ring: brightest toward the star.
  float along = dot(P, uSun), off = length(P - uSun * along);
  float shadow = along < 0.0 ? smoothstep(0.90, 1.06, off) : 1.0;
  float phase = 0.62 + 0.75 * pow(0.5 + 0.5 * dot(normalize(P), uSun), 2.0);
  vec3 c = mix(uIn, uOut, smoothstep(0.1, 0.9, x + (p.b - 0.5) * 0.5));
  vec3 light = c * (shine * phase * uD.y + grain * 2.4) * (0.10 + 0.90 * shadow) + c * c * pow(shine, 3.0) * 0.9 * shadow;
  if (uKind > 0.5) {
    float L = 0.0, mist = 0.0; dens = 0.0;
    for (int i = 0; i < 5; i++) {
      float k = float(i), at = 0.06 + 0.22 * k + 0.05 * sin(k * 5.3), d = x - at, n = 2.0 + mod(k * 2.0, 3.0), dir = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
      if (uKind < 1.5) {
        // A line, and pulses that run along it, each with a long tail.
        float run = pow(fract(dir * lap * n + uTime * (0.030 + 0.008 * k) + k * 0.37), 11.0);
        L += hair(d, 0.0045) * (0.30 + 2.6 * run); mist += exp(-d * d * 1300.0) * (0.05 + 0.30 * run);
      } else {
        // Lanes of short pieces: some long, some missing, whole groups of them bright in turn.
        float c = lap * (22.0 + 9.0 * k) + k * 3.7, id = floor(c), h = h1(vec2(id, k + uD.w)), f = fract(c);
        float piece = smoothstep(0.06, 0.06 + fwidth(c), f) * (1.0 - smoothstep(0.58 + 0.34 * h, 0.58 + 0.34 * h + fwidth(c), f)) * step(0.32, h);
        float on = 0.35 + 1.5 * pow(0.5 + 0.5 * sin(uTime * (0.5 + 0.3 * h) + id * 0.7 + k * 2.0), 5.0);
        L += (hair(d, 0.030 - 0.004 * k) - 0.72 * hair(d, 0.020 - 0.003 * k)) * piece * on + hair(d - 0.1, 0.002) * 0.25; mist += exp(-d * d * 420.0) * piece * on * 0.06;
      }
    }
    light = c * (L * 1.5 + mist) * uD.y * (0.35 + 0.65 * shadow) + vec3(1.0) * max(L - 1.4, 0.0) * 0.4 * uD.y;
  }
  // It gathers from one side round to the other, thin first.
  float round_ = fract((an + 1.9) * 0.15915494), sweep = uForm.x * 1.35 - round_ * 0.95 - (1.0 - uForm.x) * 0.3 * h1(cell + 5.0);
  float rim = smoothstep(0.0, 1.5 * fwidth(x) + 0.004, x) * (1.0 - smoothstep(1.0 - 1.5 * fwidth(x) - 0.004, 1.0, x));
  float there = uForm.x >= 1.0 ? 1.0 : smoothstep(0.0, 0.3, sweep);
  float head = uForm.x >= 1.0 ? 0.0 : exp(-pow((sweep - 0.12) / 0.09, 2.0)) * smoothstep(0.0, 0.1, uForm.x);
  // Behind the world it is hidden.
  float d = length(vQ), aa = 1.0 / uPxR;
  float seen = P.z < 0.0 ? smoothstep(1.0 - aa, 1.0 + aa, d) : 1.0;
  float a = clamp(dens * 0.85, 0.0, 0.9) * there * rim * seen * uPlace.w;
  gl_FragColor = vec4(light * (there + 1.6 * head) * uForm.y * rim * seen * uPlace.w, a);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
};
