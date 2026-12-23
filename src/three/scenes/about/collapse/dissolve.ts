import * as THREE from "three";
import { ABOUT_TO_SKILLS, type CollapseLayer } from "@/config/aboutToSkills";
import { ORBIT_GLSL, singularityUniforms } from "@/three/shared/singularity/singularity";

/**
 * 4B-5, S5: what every About surface and its particles share while About falls together (config/aboutToSkills.ts).
 *
 * The same dissolve. A point of the world is named by q = (design x, design y, depth), before the world's push. Each layer has a window
 * [t0, t1]; a point comes apart at birthAt(q) inside its layer's window, set by its place (outside in) and a 3D noise. The surface discards
 * its fragments once the clock has passed their birth (with a thin ember edge just before), and the particle that stands for that patch
 * leaves at that same moment, from the same place, with the surface's own colour. Surface and particle hand over without a copy.
 *
 * The clock is uCT (negative: About is whole). These uniforms are shared objects: Collapse.tsx writes them once a frame and every material
 * that spreads them reads the same values. Outside About to Skills nothing writes them.
 */
const C = ABOUT_TO_SKILLS;

export const collapseUniforms = {
    uCT: { value: -1 },
    /** The hole (About's design px x, y, depth): the centre everything falls to. */
    uCHole: { value: new THREE.Vector3(684, 378, 900) },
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
  return 0.5 * dNoise(q / vec3(90.0, 90.0, 160.0)) + 0.3 * dNoise(q / vec3(26.0, 26.0, 60.0) + 17.0) + 0.2 * dNoise(q / vec3(8.0, 8.0, 40.0) + 41.0);
}
// 0 at the world's outer edge (first to go), 1 at the hole.
float outsideIn(vec2 d) { return 1.0 - clamp(length(d - uCHole.xy) / 950.0, 0.0, 1.0); }
// The moment q comes apart, inside the window win, after an order term (0 = first, 1 = last).
float birthAt(vec3 q, vec2 win, float order) {
  return win.x + (win.y - win.x) * clamp(0.5 * order + 0.62 * dissolveNoise(q) - 0.06, 0.0, 1.0);
}
// The clouds keep closer to the order: the light that has wound round the centre is the last to go.
float cloudBirth(vec3 q, vec2 win) { return win.x + (win.y - win.x) * clamp(0.74 * outsideIn(q.xy) + 0.42 * dissolveNoise(q) - 0.08, 0.0, 1.0); }
const float EDGE = 0.12;
const vec3 EMBER = vec3(1.0, 0.42, 0.12);

// ---- the Earth's pieces: a jittered lattice of cells, each one leaving whole (the globe, its shards and its dust all ask here).
const float CELL = ${C.shards.size.toFixed(1)};
vec2 cellSite(vec2 g) { return (g + 0.12 + 0.76 * vec2(dHash(vec3(g, 3.7)), dHash(vec3(g, 11.3)))) * CELL; }
// The cell p stands in: its lattice place.
vec2 cellOf(vec2 p) {
  vec2 g = floor(p / CELL), best = g;
  float d = 1e9;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = g + vec2(i, j);
    vec2 v = cellSite(c) - p;
    float l = dot(v, v);
    if (l < d) { d = l; best = c; }
  }
  return best;
}
// The limb nearest the hole is torn off first, the rest follows from there; ap: the globe (centre, radius).
float cellBirth(vec2 site, vec2 win, vec3 ap) {
  float near = length(ap.xy - uCHole.xy) - ap.z;
  float order = clamp((length(site - uCHole.xy) - near) / 420.0, 0.0, 1.0);
  return win.x + (win.y - win.x) * clamp(0.72 * order + 0.34 * dNoise(vec3(site / 46.0, 5.0)) - 0.03, 0.0, 1.0);
}
`;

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

/**
 * The clouds fall as light before they come apart: the place whose light is seen at p while everything is drawn to the centre. It is the
 * flow of matter that keeps its density (r^2 now = r^2 before - reach^2), winding as the particles' own paths do, so the filaments lean at
 * first, then wrap round the centre and run into it. seen: 0 where what would be here came from outside the picture; above 1 near the centre.
 */
export const DRAWN_GLSL = /* glsl */ `
uniform vec2 uDrawn;   // reach (design px): how far away the light now at the centre began; winding (rad per e-fold)
const float CLOUD_FADE = 2.2;
vec2 drawnFrom(vec2 p, vec4 rect, out float seen) {
  seen = 1.0;
  if (uCT < 0.0) return p;
  vec2 q = p - uCHole.xy;
  float r = max(length(q), 1.0);
  float r0 = sqrt(r * r + uDrawn.x * uDrawn.x);
  float grown = log(r0 / r);
  float a = -uDrawn.y * grown;                      // where it came from is behind it on its turn (screen y runs down)
  float c = cos(a), s = sin(a);
  vec2 from = uCHole.xy + vec2(c * q.x + s * q.y, -s * q.x + c * q.y) * (r0 / r);
  // Past the picture's edge there is more nebula, though nobody has seen it: the picture's own, mirrored, thinning out.
  vec2 lo = rect.xy, hi = rect.xy + rect.zw;
  vec2 inside = lo + rect.zw - abs(mod(from - lo, 2.0 * rect.zw) - rect.zw);
  float edge = smoothstep(0.01, 0.2, grown);
  vec2 past = max(lo - from, from - hi);
  seen = (1.0 - smoothstep(-250.0 * edge, 130.0 - 185.0 * edge, max(past.x, past.y))) * (1.0 + 0.9 * smoothstep(0.2, 1.6, grown)) * smoothstep(0.0, 30.0, r);
  return inside;
}
`;

export const INFALL_GLSL = /* glsl */ `
uniform vec4 uFall;     // seconds of the first and of the last falls, winding, gathering into streams (now)
uniform vec3 uCatch;    // seconds to an orbit: first, last; when every fall has ended
uniform vec3 uSpin;     // orbital time: boost, from, to
uniform vec2 uLean;     // stage A: lean toward the centre (design px), now and its later growth
uniform float uShow;    // the caught matter's light (it hands over to the disc's own)
uniform float uPlane;   // 0..1: how much falling matter keeps to the disc's plane near the hole
uniform vec3 uStory;    // the offset of this layer's own group (phones: it answers the scroll), world units; w/o it 0
float iHash(float n) { return fract(sin(n * 78.233 + 1.7) * 43758.5453); }
// How far a particle has gone from its world into the hole's frame (0..1, set by infall). About's world is pushed toward the hole
// (uDolly, the group's offset) but the hole is not: undolly() takes that push back off as the matter settles.
float gSettle = 0.0;
vec3 undolly(vec3 p) { return p - (uDolly + uStory) * gSettle; }
float tauAt(float t) {
  if (t <= uSpin.y) return t * (1.0 + uSpin.x);
  float x = min(t, uSpin.z) - uSpin.y;
  return t + uSpin.x * (uSpin.y + x - x * x / (2.0 * (uSpin.z - uSpin.y)));
}
// Stage A: how far a place leans toward the centre before it leaves (and where it leaves from). give: 0 (held) .. 1 (loose).
vec2 lean(vec2 d, float t, float give) {
  vec2 v = uCHole.xy - d;
  float r = max(length(v), 1.0);
  v /= r;
  float a = (uLean.x * smoothstep(0.0, ${C.lean.until.toFixed(2)}, t) + uLean.y * pow(max(t, 0.0) / 9.0, 2.0)) * give * smoothstep(20.0, 200.0, r);
  return (v + 0.45 * vec2(v.y, -v.x)) * a;
}
// The place of a particle now: (x, y, depth, light). S: where it stood; slot >= 0: it is caught (its orbit); out: heat 0..1, and u, how
// far along its way it is.
vec4 infall(vec3 S, float birth, float seed, float slot, out float heat, out float u) {
  heat = 0.0; u = 0.0; gSettle = 0.0;
  float age = uCT - birth;
  if (age < 0.0) return vec4(S, 0.0);
  float late = clamp((birth - 1.5) / 7.5, 0.0, 1.0);
  vec2 s = S.xy - uHole.xy;
  float r0 = max(length(s), 1.0);
  float a0 = atan(-s.y, s.x);                       // y up, as the disc's plane
  float wide = 1.0 + (uDiscR.z - 1.0) * (0.1 + 1.15 * iHash(seed * 11.3));   // a loose crowd at first, no edge
  if (slot >= 0.0) {
    // Caught: along a widening turn onto its own orbit, then round with the disc while the orbit draws in.
    float life = mix(uCatch.x, uCatch.y, late) * mix(0.85, 1.15, iHash(seed * 3.1));
    u = clamp(age / life, 0.0, 1.0);
    float e = u * u * (3.0 - 2.0 * u);
    gSettle = e;
    vec4 o = orbitOf(slot);
    float w = orbitRate(o.x);
    float tb = tauAt(birth);
    float da = mod(o.y + w * tb - a0, 6.2831853);
    float ang = a0 + e * (da + w * (uTau - tb)) + 6.2831853 * step(0.6, iHash(seed * 5.7)) * e;
    float R = mix(r0 / uShadowF, o.x * wide, 1.0 - pow(1.0 - e, 1.35));
    vec3 dp = discPoint(R, ang, o.z * e);
    float inPlane = smoothstep(0.15, 0.95, e);
    vec2 scr = mix(vec2(cos(ang), -sin(ang)) * R * uShadowF, dp.xy, inPlane);
    float behind = dp.z * inPlane;
    float depth = mix(S.z, uHole.z + dp.z, e);
    heat = smoothstep(0.1, 0.85, u);
    scr = lensed(scr, max(behind, 0.0));
    float hidden = behind > 0.0 ? smoothstep(uShadowR * 0.94, uShadowR * 1.04, length(scr)) : 1.0;
    float keep = clamp(uShow * 1.7 - 0.7 * iHash(seed * 9.7), 0.0, 1.0);
    return vec4(uHole.xy + scr, depth, hidden * keep * smoothstep(0.0, 0.02, u));
  }
  // Falling: slow to leave, then ever faster, winding round as it nears; paths draw together into streams.
  float life = min(mix(uFall.x, uFall.y, late) * mix(0.72, 1.12, iHash(seed * 1.3)) * mix(0.62, 1.0, clamp(r0 / 800.0, 0.0, 1.0)), max(uCatch.z - birth, 0.8));
  u = clamp(age / life, 0.0, 1.0);
  float rEnd = min(uShadowF * 0.12, r0);
  float r = mix(rEnd, r0, pow(max(1.0 - pow(u, 1.6), 0.0), 0.8));
  float gone = log(r0 / r);
  float way = a0 + uFall.z * log(r0 / uShadowF);     // the same for all matter of one stream
  float g = uFall.w * smoothstep(0.02, 0.6, u);
  float shift = -g * (0.30 * sin(3.0 * way + 0.7) + 0.13 * sin(7.0 * way + 2.1));
  float ang = a0 + uFall.z * gone + shift;
  vec2 scr = vec2(cos(ang), -sin(ang)) * r;
  // Most of it keeps to the disc's plane near the hole; the rest falls over the poles.
  float R = r / uShadowF;
  float flat_ = uPlane * smoothstep(6.5, 1.8, R) * (iHash(seed * 7.9) < 0.72 ? 1.0 : 0.15);
  vec3 dp = discPoint(R, ang, (iHash(seed * 4.3) - 0.5) * 0.2 * R);
  scr = mix(scr, dp.xy, flat_);
  float behind = dp.z * flat_;
  float e = 1.0 - pow(r / r0, 0.8);
  gSettle = e;
  float depth = mix(S.z, uHole.z + dp.z * flat_, e);
  scr = lensed(scr, max(behind, 0.0));
  heat = smoothstep(0.08, 0.72, u);
  float rs = length(scr);
  float light = smoothstep(0.0, 0.02, u) * (1.0 - smoothstep(0.93, 1.0, u)) * (uShadowR > 0.5 ? smoothstep(uShadowR * 0.82, uShadowR * 1.12, rs) : 1.0);
  return vec4(uHole.xy + scr, depth, light);
}
// From the surface's own colour to fire; pulses of light run down the streams with the beat (two a second).
vec3 heated(vec3 c, float heat, float seed, vec2 at) {
  float r = max(length(at - uHole.xy), 1.0);
  float near = clamp(1.12 - 0.36 * log(1.0 + r / uShadowF * 1.6), 0.0, 1.0);
  vec3 hot = matterFire(clamp(near + (iHash(seed * 2.3) - 0.5) * 0.42, 0.0, 1.0));
  float wave = 0.5 + 0.5 * cos(6.2831853 * (uCT + log(r / uShadowF) * 1.15));
  float pulse = 1.0 + 0.9 * heat * uFall.w + 1.1 * uFall.w * heat * pow(wave, 6.0);
  return mix(c, hot * (0.55 + 0.45 * iHash(seed * 6.1)), heat) * pulse;
}
`;

export function windowOf(name: CollapseLayer) {
    return new THREE.Vector2(...C.windows[name]);
}

/** Uniforms of every particle shader: the dissolve's, the singularity's, and the infall's. */
export const particleUniforms = {
    ...collapseUniforms,
    ...singularityUniforms,
    uFall: { value: new THREE.Vector4(C.fall.early, C.fall.late, C.fall.wind, 0) },
    uCatch: { value: new THREE.Vector3(C.orbit.early, C.orbit.late, C.fall.gone) },
    uSpin: { value: new THREE.Vector3(C.spin.boost, C.spin.from, C.spin.to) },
    uLean: { value: new THREE.Vector2(C.lean.near, C.lean.late) },
    uShow: { value: 1 },
    uPlane: { value: 0 },
};
/** The clouds' turn and draw, shared by the nebula's layers and their matter. */
export const drawnUniforms = { uDrawn: { value: new THREE.Vector2() } };

/** Everything a particle shader needs (dissolve, orbits, infall), and which particles are caught: an even share of any population. */
export const PARTICLE_GLSL = /* glsl */ `
${DISSOLVE_GLSL}
${ORBIT_GLSL}
${INFALL_GLSL}
// The orbit of particle i of the population that starts at base, or -1 if it falls. share: how many are caught.
float slotOf(float i, float base, float share) { return sHash(i * 1.913 + base * 0.37 + 5.1) < share ? base + i : -1.0; }
`;

/** The layers' own bases for slotOf, so no two populations share orbits. */
export const SLOT_BASE = { ridges: 0, rocks: 100_000, planet: 140_000, shards: 180_000, farClouds: 190_000, nearClouds: 220_000, sky: 250_000, portrait: 270_000, text: 440_000 } as const;
