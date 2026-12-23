import * as THREE from "three";
import { LENS_GLSL } from "./lensing";

/**
 * The shared singularity seen close: the lensed accretion disc, its second, tilted stream, and the photon ring. A GLSL library
 * (ACCRETION_GLSL: `vec4 singularityLight(vec2 q)`) for the owner's own picture, plus the one texture its matter is woven from.
 *
 * The matter is one tileable weave of filaments, drawn once on the GPU: fine threads, strands, broad clumps and rare knots, each in its own
 * channel. Every structure reads it at its own scale and turns it at its own speed. The disc turns faster toward the hole, which would wind
 * any pattern up without end; so each layer is two copies of the pattern, each sheared for only one spell and cross-faded while the other
 * is renewed. Threads stretch and reform and never wind up.
 */
const WEAVE_W = 1024;
const WEAVE_H = 512;

export const WEAVE_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, per), b = mod(i + 1.0, per);
  return mix(mix(h21(a), h21(vec2(b.x, a.y)), u.x), mix(h21(vec2(a.x, b.y)), h21(b), u.x), u.y);
}
float fb(vec2 uv, vec2 f, float seed) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vn(uv * f + seed * f, f); f *= 2.0; a *= 0.5; }
  return s / 0.9375;
}
float ridge(float n) { return 1.0 - abs(2.0 * n - 1.0); }
void main() {
  vec2 w = vec2(fb(vUv, vec2(3.0, 5.0), 3.0), fb(vUv, vec2(4.0, 4.0), 11.0)) - 0.5;
  vec2 uv = vUv + w * vec2(0.05, 0.085);
  float fine = pow(ridge(vn(uv * vec2(9.0, 74.0), vec2(9.0, 74.0))), 3.0) * 0.6 + pow(ridge(vn(uv * vec2(14.0, 131.0) + 5.0, vec2(14.0, 131.0))), 3.5) * 0.5;
  fine *= 0.35 + 1.1 * fb(uv, vec2(7.0, 15.0), 7.0);
  float strand = pow(ridge(fb(uv, vec2(5.0, 21.0), 17.0)), 5.0);
  float clump = fb(uv, vec2(5.0, 9.0), 23.0);
  float knot = pow(vn(uv * vec2(23.0, 61.0), vec2(23.0, 61.0)), 9.0) * smoothstep(0.45, 0.75, clump);
  gl_FragColor = vec4(fine, strand, clump, knot);
}`,
    depthTest: false,
    depthWrite: false,
};

/** An empty target for the weave (its owner draws WEAVE_MATERIAL into it once). */
export function createWeaveTarget() {
    return new THREE.WebGLRenderTarget(WEAVE_W, WEAVE_H, {
        type: THREE.HalfFloatType, // eight bits would show as steps where the weave displaces something
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.RepeatWrapping,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: true,
        anisotropy: 4,
        depthBuffer: false,
    });
}

/**
 * Fire: light L in, its colour out. Dim fire is crimson, then orange, gold and white as it brightens, so nothing ever turns brown; `cool`
 * (0..1) leans the dim end toward magenta and violet.
 */
export const FIRE_GLSL = /* glsl */ `
vec3 fireLight(float L, float cool) {
  vec3 warm = vec3(1.55 * L, 0.48 * L * L / (1.0 + 0.19 * L), 0.085 * L * L * L / (1.0 + 0.16 * L * L) + 0.02 * L);
  vec3 dusk = vec3(1.05 * L, 0.10 * L * L, 0.62 * L);
  return mix(warm, dusk, cool * (1.0 - smoothstep(0.35, 1.5, L)));
}
`;

export const ACCRETION_GLSL = /* glsl */ `
${LENS_GLSL}
uniform sampler2D uWeave;
uniform float uInc, uTau;
uniform float uDiscIn;    // 0..1: the disc lights up from the inside out
uniform float uRingIn;    // 0..1: the photon ring
uniform float uRs;        // screen px of one Schwarzschild radius (for the ring's finest width)
const float R_IN = 2.38, R_OUT = 8.6;
vec4 weave(float a, float v, float turns) {
  // The angle's seam: take the gradient from whichever of two cuts is smooth here.
  float u = a * 0.15915494 * turns;
  float g = fract(u + 0.5);
  float du = abs(dFdx(u)) + abs(dFdy(u)), dg = abs(dFdx(g)) + abs(dFdy(g));
  float dv = abs(dFdx(v)) + abs(dFdy(v));
  float lod = log2(max(min(du, dg) * ${WEAVE_W}.0 * 0.4, dv * ${WEAVE_H}.0 * 0.62) + 1e-6);
  return textureLod(uWeave, vec2(u, v), clamp(lod, 0.0, 7.0));
}
${FIRE_GLSL}
// One sheet of matter. p: place on its plane; returns light, premultiplied, and how much it hides.
vec4 sheet(vec3 p, float seed, float bandIn, float bandOut, float turns, float rate) {
  float R = p.z;
  if (R > bandOut || R < bandIn * 0.94) return vec4(0.0);
  float a = atan(p.y, p.x);
  float x = (R - bandIn) / (bandOut - bandIn);
  float v = log(R) * 0.95 + seed;
  float omega = rate * pow(R / R_IN, -1.5);
  float mean = rate * 0.42;
  const float SPELL = 15.0;
  vec4 m = vec4(0.0);
  vec4 broad = vec4(0.0);
  for (int k = 0; k < 2; k++) {
    float s = uTau / SPELL + 0.5 * float(k) + seed;
    float ph = fract(s);
    float w = 1.0 - abs(2.0 * ph - 1.0);
    float aa = a - (omega - mean) * (ph - 0.5) * SPELL - mean * uTau + floor(s) * 2.399;
    m += w * weave(aa, v, turns);
    broad += w * weave(aa * 1.0 + 1.7, v * 0.47 + 0.31, turns);
  }
  float edge = smoothstep(-0.06, 0.05, x) * (1.0 - smoothstep(0.42, 1.0, x + (broad.z - 0.5) * 0.5));
  float dens = 0.20 * broad.z + 1.5 * m.x * (0.35 + broad.z) + 1.25 * m.y + 0.9 * broad.y;
  dens *= mix(1.0, smoothstep(0.30, 0.62, broad.z), 0.62);
  // The side turning toward us is brighter (gently: the whole disc should glow).
  float beam = 1.0 / (1.0 + 0.30 * sin(uInc) * pow(R_IN / R, 0.5) * p.x / R);
  beam *= beam * beam;
  dens *= smoothstep(0.0, 1.05, dens);
  float light = edge * (0.035 + dens) * (0.16 + 0.95 * pow(clamp(1.0 - x, 0.0, 1.0), 1.6)) * beam;
  float reveal = smoothstep(0.0, 0.25, uDiscIn * 1.3 - clamp(x, 0.0, 1.0));
  // Knots flare and fade, each in its own time.
  float knot = m.w * (0.5 + 0.5 * sin(uTau * 0.9 + a * 5.0 + R * 7.0)) * edge;
  vec3 c = fireLight(light * 1.36, smoothstep(0.25, 0.95, x + (broad.w + broad.z - 0.5) * 0.5)) + vec3(2.6, 1.5, 0.6) * knot * 1.6;
  return vec4(c, clamp(edge * (0.12 + dens * 0.75), 0.0, 0.92)) * reveal;
}
void over(inout vec4 acc, vec4 s) { acc += (1.0 - acc.a) * vec4(s.rgb, s.a); }
// S5: the photon ring lights up as light goes round it: first single points, then a bright arc that runs on until it closes. 1 everywhere at 1.
float ringLit(float an, float k) {
  if (k >= 1.0) return 1.0;
  float lap = fract((an + 2.5) * 0.15915494), front = k * 1.2;
  float lit = smoothstep(lap, lap + 0.18, front);
  float head = exp(-pow((front - 0.03 - lap) / 0.035, 2.0)) * smoothstep(0.0, 0.1, k) * (1.0 - k);
  float cell = floor(lap * 96.0), at = fract(lap * 96.0) - 0.5;
  float spark = step(0.80, fract(sin(cell * 12.9898) * 43758.5453)) * exp(-at * at * 14.0) * smoothstep(0.0, 0.12, k) * (0.6 + 0.4 * sin(uTau * 0.8 + cell));
  return lit * (0.5 + 0.5 * k) + (head * 2.4 + spark * 0.8) * (1.0 - lit * k);
}
// The hole's own light at q (rs, rolled, y up): rgb, and a = how much of what is behind is hidden.
vec4 singularityLight(vec2 q) {
  float b = length(q);
  if (b > 13.0) return vec4(0.0);
  vec4 acc = vec4(0.0);
  float phi = firstCrossing(q, uInc);
  // The second stream: a narrower sheet, tipped against the disc.
  float tip = 0.16, c2 = cos(tip), s2 = sin(tip);
  vec2 q2 = vec2(c2 * q.x + s2 * q.y, -s2 * q.x + c2 * q.y);
  float inc2 = uInc - 0.19;
  float phi2 = firstCrossing(q2, inc2);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec3 p = discCrossing(q, uInc, phi + fk * 3.14159265);
    over(acc, sheet(p, 0.0, R_IN, R_OUT, 2.0, 0.40));
    if (k < 2) {
      vec3 p2 = discCrossing(q2, inc2, phi2 + fk * 3.14159265);
      over(acc, sheet(p2, 0.37, 3.1, 6.4, 3.0, 0.34) * vec4(vec3(0.62, 0.50, 0.74), 0.55));
    }
  }
  float shadow = 1.0 - smoothstep(SHADOW_RS - 0.02, SHADOW_RS + 0.05, b);
  // The photon ring: light that went round. A hair-thin core with a soft shoulder, uneven along its length.
  float an = atan(q.y, q.x);
  float w = max(0.022, 0.9 / uRs);
  float d = b - SHADOW_RS * 1.012;
  vec4 wv = weave(an - uTau * 0.11, 0.21, 1.0);
  vec4 wv2 = weave(-an - uTau * 0.07, 0.68, 2.0);
  float uneven = 0.45 + 0.9 * smoothstep(0.3, 0.75, wv.z) + 1.2 * wv2.y;
  float ring = exp(-d * d / (w * w)) * 2.6 + exp(-abs(d) / 0.085) * 0.55 * step(0.0, d) + exp(-max(d, 0.0) / 0.42) * 0.12 * step(0.0, d);
  vec3 ringC = mix(vec3(1.7, 0.72, 0.24), vec3(1.5, 0.30, 0.95), smoothstep(0.35, 0.7, wv2.z + 0.16 * sin(an * 2.0 + 0.6)));
  acc.rgb += ringC * ring * uneven * ringLit(an, uRingIn) * (1.0 - acc.a * 0.97);
  acc.a = max(acc.a, shadow);
  return acc;
}
`;
