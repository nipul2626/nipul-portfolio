import type * as THREE from "three";
import { NEBULA, STAR } from "@/config/projects";
import { SCREEN_VERTEX, VIEW_GLSL } from "@/three/scenes/skills/shaders";
import { SPACE_GLSL, TOUCH_GLSL } from "./space";

/**
 * Projects: everything behind the worlds, in one full-screen pass.
 *
 *   gas       a wide, dim body of violet and magenta, far behind the star
 *   strands   the bright currents. Both are maps (drawn once from millions of traced paths) that move along the very currents they were
 *             traced from: each is shown twice, half a spell apart, so it flows without end and never jumps
 *   stars     two sizes, almost still
 *   the star  a white heart, plasma wound round it in three sheets that turn at their own speeds, arcs, and slow breaths of light
 */
export const SKY_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
${VIEW_GLSL}
${SPACE_GLSL}
${TOUCH_GLSL}
uniform sampler2D uStrands, uGas, uFlow, uWeave;
uniform float uTime;
uniform vec4 uNeb;       // the maps' scale round the star now, light of the strands, light of the gas, radius lit so far (design px)
uniform vec4 uStar;      // place now (design px), scale, light
uniform float uStarsIn;
uniform vec4 uWash;      // the light of a world one is visiting, in the gas: colour, how much
const vec4 MAP = vec4(${NEBULA.x.toFixed(1)}, ${NEBULA.y.toFixed(1)}, ${NEBULA.w.toFixed(1)}, ${NEBULA.h.toFixed(1)});
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 stars(vec2 p, float cell, float keep, float size) {
  vec2 g = floor(p / cell), f = p / cell - g;
  float k = h1(g + 3.1);
  if (k > keep) return vec3(0.0);
  vec2 c = 0.2 + 0.6 * vec2(h1(g + 17.3), h1(g + 41.7));
  float d = length((f - c) * cell), m = h1(g + 73.9), s = size * (0.6 + 0.8 * m);
  float tw = 0.82 + 0.18 * sin(uTime * (0.2 + 0.5 * m) + m * 40.0);
  vec3 tint = mix(vec3(1.0, 0.66, 0.42), vec3(0.82, 0.66, 1.0), smoothstep(0.25, 0.6, h1(g + 9.7)));
  return tint * exp(-d * d / (s * s)) * (0.22 + 1.5 * m * m * m * m) * tw;
}
// Plasma round the star: the weave in spiral coordinates. \`al\`: angle, log of the distance.
vec4 wound(vec2 al, vec2 turnBy, vec2 climb, float wind, float reach, float turns, float arms, float speed, float seed) {
  const float C = 0.15915494;
  vec2 uv = vec2((al.x + wind * al.y - speed * uTime) * C * turns, al.y * reach + al.x * C * arms + seed);
  vec2 du = (turnBy + wind * climb) * C * turns, dv = climb * reach + turnBy * C * arms;
  return textureGrad(uWeave, uv, 1.6 * vec2(du.x, dv.x), 1.6 * vec2(du.y, dv.y));
}
vec3 heat(float L, float cool) {
  // Violet when dim, then magenta, rose and gold as it brightens; \`cool\` 0 goes by crimson, orange and amber instead.
  float hot = L * L / (1.0 + 0.45 * L);
  vec3 a = mix(vec3(0.46, 0.03, 1.10), vec3(1.25, 0.07, 0.70), smoothstep(0.15, 1.0, L)) * L + vec3(0.35, 0.30, 0.10) * hot;
  vec3 b = mix(vec3(1.10, 0.05, 0.10), vec3(1.55, 0.34, 0.03), smoothstep(0.10, 0.9, L)) * L + vec3(0.35, 0.42, 0.13) * hot;
  return mix(b, a, cool);
}
void main() {
  vec2 p = fromUv(vUv);
  // The nebula, a great way behind: it grows more slowly than the worlds as one comes near.
  vec2 n = STAR + (p - uStar.xy) / uNeb.x;
  vec2 give = touched(p, 1.0);
  n -= give;
  vec2 uv = (n - MAP.xy) / MAP.zw;
  vec2 fuv = vec2(uv.x, uv.y);
  vec3 F = texture2D(uFlow, fuv).rgb;
  vec2 v = (F.xy * 2.0 - 1.0) * ${NEBULA.flow.reach.toFixed(1)} / MAP.zw;
  float far = length(n - STAR);
  float spell = uTime / ${NEBULA.flow.seconds.toFixed(1)} + F.z * 0.9;
  float a = fract(spell), b = fract(spell + 0.5), w = abs(2.0 * a - 1.0);
  vec3 s0 = texture2D(uStrands, uv - v * (a - 0.5)).rgb, s1 = texture2D(uStrands, uv - v * (b - 0.5) ).rgb;
  // The maps hold square roots: 0..1 for 0..8 and 0..2.
  vec3 strands = mix(s0 * s0, s1 * s1, w) * 8.0;
  // Deeper between the currents, so they stand in darkness and not in fog.
  float bright = max(strands.r, max(strands.g, strands.b));
  strands *= smoothstep(0.05, 1.7, bright) * 1.08;
  vec3 g0 = texture2D(uGas, uv - v * (a - 0.5) * 1.6).rgb, g1 = texture2D(uGas, uv - v * (b - 0.5) * 1.6).rgb;
  vec3 gas = mix(g0 * g0, g1 * g1, w) * 2.0;
  // Light runs along the currents: a slow swell that travels outward.
  vec4 W = texture2D(uWeave, vec2(atan(n.y - STAR.y, n.x - STAR.x) * 0.3183099, log(far + 40.0) * 0.42 - uTime * 0.011));
  // Its colours stand apart: whole regions lean to crimson and ember, others to deep violet; between them, magenta. None turns to pale pink.
  float pink = smoothstep(0.35, 0.85, strands.b / (strands.r + 1e-3)), lum = dot(strands, vec3(0.45, 0.15, 0.4));
  vec4 Z = texture2D(uWeave, (n - STAR) * vec2(0.00052, 0.00074) + vec2(0.31, 0.62), 4.0);
  float region = Z.z + 0.16 * smoothstep(120.0, 620.0, far) * sin(atan(n.y - STAR.y, n.x - STAR.x) * 2.0 + 0.9);
  vec3 violet = lum * vec3(0.52, 0.045, 1.35), magenta = lum * vec3(1.25, 0.06, 0.72), ember = lum * vec3(1.65, 0.22 + 0.30 * smoothstep(0.4, 2.0, lum), 0.05);
  vec3 toned = mix(violet, magenta, smoothstep(0.30, 0.46, region));
  toned = mix(toned, ember, smoothstep(0.44, 0.58, region));
  strands = mix(strands, toned, pink * 0.92) * (1.0 - 0.42 * exp(-far * far / 90000.0));
  float swell = 0.74 + 0.62 * smoothstep(0.3, 0.75, W.z);
  float lit = smoothstep(uNeb.w, uNeb.w * 0.72 - 1.0, far);
  float front = exp(-pow((far - uNeb.w * 0.9) / 70.0, 2.0)) * step(uNeb.w, 1600.0);
  // Beyond the maps' edges they are mirrored: they fall away there, sooner while the whole of them is seen from afar.
  vec2 e = max(abs(uv - 0.5) - 0.42, 0.0);
  float edge = exp(-dot(e, e) * mix(26.0, 240.0, smoothstep(1.0, 0.86, uNeb.x)));
  gas *= vec3(0.95, 0.62, 0.85);
  vec3 c = (strands * swell * uNeb.y * (1.0 + 1.3 * front) + gas * gas * 1.5 * uNeb.z + gas * 0.035 * uNeb.z) * lit * edge;
  float body_ = dot(gas, vec3(0.4)) + dot(strands, vec3(0.05));
  c = mix(c, uWash.rgb * (body_ * body_ * 0.55 + body_ * 0.06), uWash.w);
  c += vec3(0.0012, 0.0003, 0.0026) * lit;
  vec2 q = STAR + (p - uStar.xy) / mix(1.0, uStar.z, 0.35);
  float veil = 1.0 / (1.0 + 2.2 * max(c.r, c.b));
  c += (stars(q, 27.0, 0.2, 0.55) * 0.55 + stars(q + 511.0, 71.0, 0.26, 0.95) * 1.1) * veil * uStarsIn;

  // The neutron star.
  vec2 d = (p - uStar.xy) / max(uStar.z, 1e-3) - give * 0.35;
  float r = length(d), R = ${STAR.r.toFixed(1)};
  if (r < 420.0 && uStar.w > 0.0) {
    float rr = max(r, 1.0);
    vec2 al = vec2(atan(d.y, d.x), log(rr / 100.0));
    vec2 dx = dFdx(d), dy = dFdy(d), across = vec2(-d.y, d.x) / (rr * rr), along = d / (rr * rr);
    vec2 turnBy = vec2(dot(across, dx), dot(across, dy)), climb = vec2(dot(along, dx), dot(along, dy));
    // The plasma does not wind evenly: slow bends run through it.
    float lr = al.y, T = uTime;
    vec2 bend = vec2(0.20 * sin(al.x * 2.0 + lr * 3.1 + T * 0.050) + 0.13 * sin(al.x * 3.0 - lr * 5.3 - T * 0.071 + 1.7) + 0.07 * sin(al.x * 5.0 + lr * 9.0 + T * 0.09 + 0.6),
                     0.10 * sin(al.x * 1.0 - lr * 2.3 + T * 0.043 + 2.2) + 0.085 * sin(al.x * 4.0 + lr * 4.1 - T * 0.06) + 0.04 * sin(al.x * 7.0 - lr * 8.0 + 4.0));
    al += bend * smoothstep(10.0, 90.0, r) * 1.25;
    vec4 A = wound(al, turnBy, climb, -1.0, 0.62, 1.0, 3.0, 0.060, 0.11);
    vec4 B = wound(al, turnBy, climb, -0.8, 1.10, 2.0, 4.0, 0.085, 0.53);
    vec4 C = wound(al, turnBy, climb, -1.2, 0.30, 1.0, 1.0, 0.038, 0.79);
    float breath = 1.0 + 0.045 * sin(uTime * 0.45) + 0.03 * sin(uTime * 0.27 + 1.0);
    // The heart: white, its edge eaten and thrown out by the plasma.
    float rag = r + (C.z - 0.5) * 34.0 + (B.z - 0.5) * 18.0 - A.y * 12.0;
    float heart = 1.0 - smoothstep(R * 0.05, R * 0.92, rag);
    float body = exp(-max(r - R * 0.6, 0.0) / 28.0);
    float sheet = exp(-r / 46.0), out_ = exp(-r / 100.0);
    float thread = A.x * 1.1 + B.x * 1.0 + A.y * 1.5 + B.y * 1.0;
    thread *= 0.25 + 1.3 * smoothstep(0.32, 0.72, C.z);
    float arms = smoothstep(0.30, 0.72, 0.5 * A.z + 0.5 * C.z);
    float L = thread * thread * (1.5 * sheet + 0.5 * out_ * arms) + arms * sheet * 0.35;
    L *= L / (0.95 + L) * 0.95;
    float knot = (A.w + B.w) * (0.5 + 0.5 * sin(uTime * 0.7 + al.x * 4.0 + al.y * 9.0));
    vec3 pl = heat(L * 1.05 * breath, smoothstep(0.40, 0.66, B.z * 0.6 + C.z * 0.5 + r / 1100.0));
    pl += vec3(2.6, 1.6, 0.8) * knot * out_ * 1.1;
    vec3 core = vec3(3.6, 3.0, 2.7) * heart * 1.9 + vec3(2.7, 1.30, 0.62) * body * body * 0.9 * (0.4 + thread) + vec3(1.6, 0.42, 0.16) * body * 0.5;
    // Arcs: thin loops of light standing off the heart.
    float ax = r / R - (1.75 + 0.22 * sin(al.x * 3.0 + uTime * 0.16) + 0.16 * sin(al.x * 5.0 - uTime * 0.11 + 2.0));
    float arc = exp(-pow(ax / 0.035, 2.0)) * smoothstep(0.45, 0.8, C.z) * 0.9;
    pl += vec3(2.2, 1.0, 0.42) * arc;
    // A breath of light that leaves it now and then, thinning as it goes.
    float ph = fract(uTime / 11.0), shell = exp(-pow((r - 60.0 - 330.0 * ph) / (14.0 + 40.0 * ph), 2.0)) * (1.0 - ph) * smoothstep(0.0, 0.12, ph);
    pl += vec3(0.85, 0.20, 0.30) * shell * (0.25 + thread) * 0.5;
    pl *= 1.0 - smoothstep(150.0, 400.0, r);
    c = c * (1.0 - 0.75 * heart) * (0.42 + 0.58 * smoothstep(60.0, 260.0, r)) + (pl + core * breath) * uStar.w;
  }
  gl_FragColor = vec4(c, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
};
