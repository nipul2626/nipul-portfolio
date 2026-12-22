import * as THREE from "three";
import { COLLAPSE } from "@/config/about";
import { ORBIT_GLSL, singularityUniforms } from "@/three/shared/singularity/singularity";

/**
 * 4B-5: what every About surface and its particles share for the collapse (blueprint section 9).
 *
 * The same dissolve. A point of the world is named by q = (design x, design y, depth), before the collapse's push. Each layer has a window
 * [t0, t1]; a point dissolves at birthAt(q) inside its layer's window, set by its place (outside in) and a 3D noise. The surface discards
 * its fragments once the collapse clock has passed their birth (with a thin ember edge just before), and the particle that stands for that
 * patch is born at that same moment, at the same place, with the surface's own colour. Surface and particle hand over without a copy.
 *
 * The collapse clock is uCT (negative: no collapse; every surface is whole). These uniforms are shared objects: the collapse writes them once
 * a frame and every material that spreads them reads the same values. Without ?aboutCollapse=1 nothing writes them.
 */
export const collapseUniforms = {
    uCT: { value: -1 },
    /** The hole (design px x, y, depth) and how far out the outside-in order reaches (design px). */
    uCHole: { value: new THREE.Vector3(COLLAPSE.hole.x, COLLAPSE.hole.y, COLLAPSE.hole.depth) },
    /** The push: the About group's translation in world units (surfaces subtract it to find their own q). */
    uDolly: { value: new THREE.Vector3() },
};

export const DISSOLVE_GLSL = /* glsl */ `
uniform float uCT;
uniform vec3 uCHole;
uniform vec3 uDolly;
float dHash(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float dNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1, 0, 0)), f.x), mix(dHash(i + vec3(0, 1, 0)), dHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0, 0, 1)), dHash(i + vec3(1, 0, 1)), f.x), mix(dHash(i + vec3(0, 1, 1)), dHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float dissolveNoise(vec3 q) {
  return 0.65 * dNoise(q / vec3(70.0, 70.0, 140.0)) + 0.35 * dNoise(q / vec3(23.0, 23.0, 60.0) + 17.0);
}
// 0 at the world's outer edge (first to go), 1 at the hole.
float outsideIn(vec2 d) { return 1.0 - clamp(length(d - uCHole.xy) / 950.0, 0.0, 1.0); }
// The moment q dissolves, inside the window win, after an order term (0 = first, 1 = last).
float birthAt(vec3 q, vec2 win, float order) {
  return win.x + (win.y - win.x) * clamp(0.55 * order + 0.45 * dissolveNoise(q), 0.0, 1.0);
}
// How a surface fragment shows: 1 whole, 0 gone; and its ember edge (0..1) just before it goes.
const float EDGE = 0.07;
vec2 dissolveState(float birth) {
  if (uCT < 0.0) return vec2(1.0, 0.0);
  float left = birth - uCT;
  return vec2(step(0.0, left), left >= 0.0 ? 1.0 - smoothstep(0.0, EDGE, left) : 0.0);
}
const vec3 EMBER = vec3(1.0, 0.42, 0.12);
`;

/**
 * Particles. From its birth, each falls into the hole along an inward spiral. Most are absorbed (they fade as they cross the shadow);
 * survivors settle on their orbit on the disc (singularity.ts orbitAt) and stay. Positions are design px and depth; colour runs from the
 * surface's to the disc's as the matter heats.
 */
/**
 * Fragment shaders only (after DISSOLVE_GLSL): a surface's ember rim, at most about 3 screen pixels wide. A rim measured in time alone
 * covers whole islands where the birth field is flat (around its peaks), which read as solid orange patches.
 */
export const SURFACE_EDGE_GLSL = /* glsl */ `
vec2 dissolveEdge(float birth) {
  if (uCT < 0.0) return vec2(1.0, 0.0);
  float left = birth - uCT;
  float w = min(max(fwidth(birth) * 3.0, 1e-4), EDGE);
  return vec2(step(0.0, left), left >= 0.0 ? 1.0 - smoothstep(0.0, w, left) : 0.0);
}
`;

export const INFALL_GLSL = /* glsl */ `
uniform vec2 uLife, uSettle;   // absorbed: seconds to the hole; survivors: the longest settling time
uniform float uCEnd;           // the collapse's length (survivors are all on the disc by then)
uniform float uHandoff;        // 1 once the singularity's own buffer draws the survivors (they are not drawn here then)
float iHash(float n) { return fract(sin(n * 78.233 + 1.7) * 43758.5453); }
// How far a particle has gone from its world into the hole's frame (0..1, set by infall). About's world is pushed toward the hole
// (uDolly, the group's offset) but the hole is not: undolly() takes that push back off as the matter settles.
float gSettle = 0.0;
vec3 undolly(vec3 p) { return p - uDolly * gSettle; }
// Returns (x, y, depth, alpha); heat 0..1 out.
vec4 infall(vec3 S, float birth, float seed, float survivor, float slot, out float heat) {
  heat = 0.0;
  gSettle = 0.0;
  float age = uCT - birth;
  if (age < 0.0 || (survivor > 0.5 && uHandoff > 0.5)) return vec4(S, 0.0);
  // absorbed matter is gone by the end of the collapse (late births fall faster); survivors are on the disc by then
  float life = survivor > 0.5 ? clamp(uCEnd - birth, uSettle.x, uSettle.y) * mix(0.85, 1.0, iHash(seed * 3.1))
                              : min(mix(uLife.x, uLife.y, iHash(seed * 1.3)), max(uCEnd - birth, 0.45));
  float u = clamp(age / life, 0.0, 1.0);
  float e = u * u * (3.0 - 2.0 * u);
  gSettle = e;
  vec2 s = S.xy - uHole.xy;
  float r0 = max(length(s), 1.0);
  float a0 = atan(s.y, s.x);
  float tb = uTau - age;                 // orbital time at birth
  float turns = 0.5 + iHash(seed * 5.7);
  if (survivor > 0.5) {
    vec4 o = orbitOf(slot);
    float w = orbitRate(o.x);
    float thetaB = o.y + w * tb;
    float da = mod(thetaB - a0, 6.2831853);
    float ang = a0 + e * (da + turns * 6.2831853 + w * age);
    float R = mix(r0 / max(uShadowF, 1.0), o.x, e);
    vec3 dp = discPoint(R, ang, o.z * e);
    // the screen offset comes from the disc's geometry only once settled; before, the matter is still in front or behind as it was
    vec2 scr = mix(vec2(cos(ang), sin(ang)) * R * uShadowF, dp.xy, e);
    float depth = mix(S.z, uHole.z + dp.z, e);
    heat = smoothstep(0.25, 1.0, u);
    scr = lensed(scr, max(depth - uHole.z, 0.0));
    return vec4(uHole.xy + scr, depth, 1.0);
  }
  float ang = a0 + e * (turns * 6.2831853 + 2.0);
  float r = mix(r0, uShadowR * 0.6, e * e);
  vec2 scr = vec2(cos(ang), sin(ang)) * r;
  float depth = mix(S.z, uHole.z, e);
  heat = smoothstep(0.2, 0.9, u);
  float alpha = (1.0 - smoothstep(0.75, 1.0, u)) * (uShadowR > 0.5 ? smoothstep(uShadowR * 0.9, uShadowR * 1.4, r) : 1.0);
  scr = lensed(scr, max(depth - uHole.z, 0.0));
  return vec4(uHole.xy + scr, depth, alpha);
}
vec3 heated(vec3 c, float heat, float slot, float seed) {
  vec3 hot = orbitColour(slot >= 0.0 ? slot : seed * 4096.0);
  return mix(c, hot, heat) * (1.0 + heat * 0.6);
}
`;

// JS mirror of the dissolve noise (float32 at each step, as the GPU computes it), for sorting emitters by birth and counting live matter.
const f = Math.fround;
function fract(x: number) {
    return f(x - Math.floor(x));
}
function dHash(x: number, y: number, z: number) {
    let a = fract(f(x * f(0.1031)));
    let b = fract(f(y * f(0.1031)));
    let c = fract(f(z * f(0.1031)));
    const d = f(f(f(a * f(c + f(31.32))) + f(b * f(b + f(31.32)))) + f(c * f(a + f(31.32))));
    a = f(a + d);
    b = f(b + d);
    c = f(c + d);
    return fract(f(f(a + b) * c));
}
function dNoise(x: number, y: number, z: number) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    fz = fz * fz * (3 - 2 * fz);
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    const h = (dx: number, dy: number, dz: number) => dHash(ix + dx, iy + dy, iz + dz);
    return l(
        l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy),
        l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy),
        fz,
    );
}
export function dissolveNoise(x: number, y: number, depth: number) {
    return 0.65 * dNoise(x / 70, y / 70, depth / 140) + 0.35 * dNoise(x / 23 + 17, y / 23 + 17, depth / 60 + 17);
}
export function outsideIn(x: number, y: number) {
    return 1 - Math.min(1, Math.max(0, Math.hypot(x - COLLAPSE.hole.x, y - COLLAPSE.hole.y) / 950));
}
export function birthAt(x: number, y: number, depth: number, win: readonly number[], order: number) {
    return win[0] + (win[1] - win[0]) * Math.min(1, Math.max(0, 0.55 * order + 0.45 * dissolveNoise(x, y, depth)));
}
export function windowOf(name: keyof typeof COLLAPSE.windows) {
    return new THREE.Vector2(...COLLAPSE.windows[name]);
}

/** Uniforms of every particle shader: the dissolve's, the singularity's, and the infall's constants. */
export const particleUniforms = {
    ...collapseUniforms,
    ...singularityUniforms,
    uLife: { value: new THREE.Vector2(...COLLAPSE.life) },
    uSettle: { value: new THREE.Vector2(...COLLAPSE.settle) },
    uCEnd: { value: COLLAPSE.duration },
    uHandoff: { value: 0 },
};

/**
 * Everything a particle shader needs (dissolve, orbits, infall), plus survivor slots for populations that turn into particles in place
 * (stars, dust, the portrait): every k-th point survives, up to `count`, at slots base + i / k (uSurv = k, count, base; k = 0: none).
 */
export const PARTICLE_GLSL = /* glsl */ `
${DISSOLVE_GLSL}
${ORBIT_GLSL}
${INFALL_GLSL}
uniform vec3 uSurv;
float survivorSlot() {
  float i = float(gl_VertexID);
  if (uSurv.x < 0.5) return -1.0;
  float j = floor(i / uSurv.x);
  return (mod(i, uSurv.x) < 0.5 && j < uSurv.y) ? uSurv.z + j : -1.0;
}
`;

/** The earliest birth whose absorbed matter is still in flight at collapse time t (it mirrors infall's life, which ends with the collapse). */
export function absorbedSince(t: number) {
    return t >= COLLAPSE.duration ? t - 0.45 : t - COLLAPSE.life[1];
}
