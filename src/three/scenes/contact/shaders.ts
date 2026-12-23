import * as THREE from "three";
import { COSMOS } from "@/config/contact";
import { SCREEN_VERTEX, VIEW_GLSL } from "@/three/scenes/skills/shaders";
import { ROCK_FRAGMENT, TURN_GLSL } from "@/three/scenes/projects/solids";
import { TOUCH_GLSL } from "@/three/scenes/projects/space";

/**
 * Contact: the larger sky. Green, violet and gold light in clouds, drawn from maps (traced once from millions of paths, as Projects'
 * nebula was) that move along the currents they were traced from; stars; and the spiral galaxy that the Planetary Archive is, seen from
 * here: one map, tipped and slowly turning. All of it is added to what is behind, so the archive's own sky can hand over to it.
 */
export const COSMOS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
${VIEW_GLSL}
${TOUCH_GLSL}
uniform sampler2D uStrands, uGas, uFlow, uGalaxy, uWeave;
uniform float uTime;
uniform vec2 uPivot;
uniform vec4 uSky;       // how far the maps are moved (design px), their scale, their light
uniform float uStarsIn;
uniform vec4 uGal;       // the galaxy: place now (design px), radius, light
uniform vec4 uGalTurn;   // cosine and sine of its lean, height to width, its turn (rad)
const vec4 MAP = vec4(${COSMOS.x.toFixed(1)}, ${COSMOS.y.toFixed(1)}, ${COSMOS.w.toFixed(1)}, ${COSMOS.h.toFixed(1)});
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 stars(vec2 p, float cell, float keep, float size) {
  vec2 g = floor(p / cell), f = p / cell - g;
  float k = h1(g + 5.3);
  if (k > keep) return vec3(0.0);
  vec2 c = 0.2 + 0.6 * vec2(h1(g + 19.1), h1(g + 47.9));
  float d = length((f - c) * cell), m = h1(g + 71.3), s = size * (0.6 + 0.8 * m);
  float tw = 0.8 + 0.2 * sin(uTime * (0.2 + 0.5 * m) + m * 40.0), hue = h1(g + 11.7);
  vec3 tint = hue < 0.42 ? vec3(0.86, 0.88, 1.0) : hue < 0.72 ? vec3(1.0, 0.58, 0.26) : vec3(0.92, 0.46, 1.0);
  float near = exp(-d * d / (s * s));
  return tint * (near + 0.10 * m * m * m * exp(-d / (size * 3.0))) * (0.20 + 1.7 * m * m * m * m) * tw;
}
void main() {
  vec2 p = fromUv(vUv);
  vec2 give = touched(p, 1.0);
  vec2 n = uPivot + (p - uSky.xy - uPivot) / uSky.z - give;
  vec2 uv = (n - MAP.xy) / MAP.zw;
  vec3 F = texture2D(uFlow, uv).rgb;
  vec2 v = (F.xy * 2.0 - 1.0) * ${COSMOS.flow.reach.toFixed(1)} / MAP.zw;
  float spell = uTime / ${COSMOS.flow.seconds.toFixed(1)} + F.z * 0.9;
  float a = fract(spell), b = fract(spell + 0.5), w = abs(2.0 * a - 1.0);
  // The maps hold square roots: 0..1 for 0..8 and 0..2.
  vec3 s0 = texture2D(uStrands, uv - v * (a - 0.5)).rgb, s1 = texture2D(uStrands, uv - v * (b - 0.5)).rgb;
  vec3 strands = mix(s0 * s0, s1 * s1, w) * 8.0;
  vec3 g0 = texture2D(uGas, uv - v * (a - 0.5) * 1.6).rgb, g1 = texture2D(uGas, uv - v * (b - 0.5) * 1.6).rgb;
  vec3 gas = mix(g0 * g0, g1 * g1, w) * 2.0;
  // The currents stand in darkness: what is dim between them falls away, and only their hearts are bright.
  float bright = max(strands.r, max(strands.g, strands.b));
  strands *= 0.08 + 0.92 * smoothstep(0.10, 3.0, bright);
  strands *= mix(vec3(1.0), vec3(0.62, 0.40, 0.66), smoothstep(0.5, 0.9, strands.b / (strands.r + strands.g + 1e-3)));
  strands *= mix(vec3(1.0), vec3(0.66, 0.60, 0.60), smoothstep(0.45, 0.85, strands.r / (strands.g + strands.b * 3.0 + strands.r * 0.5 + 1e-3)));
  vec4 W = texture2D(uWeave, n * vec2(0.00061, 0.00078) + vec2(uTime * 0.0011, -uTime * 0.0007), 2.0);
  float swell = 0.62 + 0.95 * smoothstep(0.3, 0.75, W.z);
  vec2 e = max(abs(uv - 0.5) - 0.46, 0.0);
  float edge = exp(-dot(e, e) * 60.0);
  vec3 c = (strands * ${COSMOS.strands.toFixed(2)} * swell + gas * gas * ${COSMOS.gas.toFixed(2)} + gas * 0.020) * uSky.w * edge;
  c += vec3(0.0008, 0.0016, 0.0016) * uSky.w;
  float veil = 1.0 / (1.0 + 2.4 * max(c.r, max(c.g, c.b)));
  vec2 q = uPivot + (p - uSky.xy - uPivot) / mix(1.0, uSky.z, 0.5) - give * 0.5;
  c += (stars(q, 29.0, 0.17, 0.52) * 0.55 + stars(q + 311.0, 83.0, 0.30, 0.95) * 1.2) * veil * uStarsIn;

  // The galaxy.
  vec2 d = p - uGal.xy - give * 0.6;
  float R = max(uGal.z, 1e-3), far = length(d) / R;
  if (uGal.w > 0.001 && far < 1.25) {
    vec2 f = vec2(uGalTurn.x * d.x + uGalTurn.y * d.y, (uGalTurn.x * d.y - uGalTurn.y * d.x) / uGalTurn.z) / R;
    float r = length(f), ct = cos(uGalTurn.w), st = sin(uGalTurn.w);
    vec2 at = vec2(ct * f.x + st * f.y, ct * f.y - st * f.x);
    vec3 m = texture2D(uGalaxy, at * 0.5 + 0.5).rgb * step(r, 0.995);
    float warm = m.r * m.r * 6.0, cool = m.g * m.g * 6.0;
    // Light runs slowly outward along the arms.
    float run = 0.80 + 0.40 * sin(atan(f.y, f.x) * 2.0 - 6.6 * log(r + 0.06) - uTime * 0.21);
    warm = warm * warm / (0.55 + warm) * run;
    cool = cool * cool / (0.75 + cool) * run;
    vec3 l = vec3(1.75, 0.46, 0.075) * warm + vec3(0.55, 0.62, 0.34) * warm * warm / (1.0 + 0.6 * warm);
    l += vec3(0.62, 0.07, 0.86) * cool * 0.75;
    // Its heart: a small round glow that is not tipped.
    l += vec3(2.7, 1.35, 0.55) * exp(-pow(far / 0.075, 1.35)) + vec3(1.4, 0.40, 0.09) * exp(-far / 0.13) * 0.55;
    float dark = m.b * smoothstep(1.0, 0.3, r) * 0.6;
    c = c * (1.0 - (dark + 0.35 * smoothstep(0.9, 0.2, r)) * uGal.w) + l * uGal.w * 0.86;
  }
  gl_FragColor = vec4(c, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
};

/**
 * The fire of the world below, seen from the side: its near edge burns, the ground behind the edge catches it, and the haze over the
 * bottom of the picture carries it to the rocks. Teal air takes over where the edge turns away from the fire.
 */
export const HEARTH_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
${VIEW_GLSL}
uniform sampler2D uWeave;
uniform float uTime;
uniform vec4 uPlace;     // the world: centre (design px), radius, light
uniform vec2 uFloor;     // where the haze lies: height (design px), and how far it reaches up
void main() {
  vec2 p = fromUv(vUv);
  vec2 d = (p - uPlace.xy) / uPlace.z;
  float r = length(d), a = atan(d.x, -d.y);                    // 0 at the top, negative to the left
  float fire = smoothstep(-0.05, -0.62, a) * smoothstep(-2.2, -1.2, a);
  vec4 W = texture2D(uWeave, p * vec2(0.0011, 0.0016) + vec2(uTime * 0.0016, uTime * 0.0009), 1.0);
  float stir = 0.45 + 1.1 * smoothstep(0.25, 0.75, W.z);
  float e = (r - 1.0) * uPlace.z;                              // px outside the edge
  vec3 hot = vec3(1.9, 0.66, 0.17), warm = vec3(1.25, 0.29, 0.05), deep = vec3(0.62, 0.085, 0.03);
  vec3 c = hot * exp(-e * e / 9.0) * 0.55;
  c += e > 0.0 ? warm * exp(-e / 9.0) * 0.34 + deep * exp(-e / 46.0) * 0.26 * stir : warm * exp(e / 26.0) * 0.34 * stir + deep * exp(e / 120.0) * 0.30 * stir;
  c *= fire;
  float low = max(uFloor.x - p.y, 0.0) / uFloor.y, side = exp(-pow((p.x - uPlace.x + uPlace.z * 0.98) / 470.0, 2.0));
  vec4 V = texture2D(uWeave, p * vec2(0.0013, 0.0017) + W.xy * 0.10 + vec2(-uTime * 0.0021, 0.0), 1.0);
  float cloud = smoothstep(0.2, 0.85, V.z) * (0.4 + 0.6 * smoothstep(0.25, 0.75, W.z));
  c += (deep * (0.05 + 0.30 * side) + warm * 0.10 * side * cloud) * exp(-low * 2.6) * (0.25 + 0.85 * cloud) * smoothstep(-3.0, 2.0, e);
  gl_FragColor = vec4(c * uPlace.w, 1.0);
}`,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
};

/** Where something near stands while the eye still has uFore.x to go: xy the place, z the scale (0: it is still behind the eye). */
const FORE_GLSL = /* glsl */ `
uniform vec2 uPivot;
uniform vec4 uFore;      // the distance left, how far the eye still is to the side (design px at the star's depth), light
vec3 foreAt(vec2 p, float depth) {
  float d = depth - uFore.x;
  return vec3(uPivot + ((p - uPivot) * depth + uFore.yz) / max(d, 0.001), d > 0.05 * depth ? depth / d : 0.0);
}
`;

/**
 * Loose light. Kind 0 lies in the clouds themselves (its places were taken from the maps) and moves with them; kind 1 floats between them
 * and the eye, and streams past as the eye draws back.
 */
export const EMBERS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
${TOUCH_GLSL}
${FORE_GLSL}
uniform float uTime, uPx;
uniform vec4 uSky;
attribute vec4 aAt;      // place (design px), depth (0: in the clouds), hue (0 gold, 1 green, 2 violet)
attribute vec4 aHow;     // size (design px), light, two random numbers
varying vec3 vCol; varying float vSoft;
void main() {
  float far = step(aAt.z, 0.001);
  vec2 drift = vec2(sin(uTime * (0.03 + 0.05 * aHow.z) + aHow.w * 6.28), cos(uTime * (0.026 + 0.05 * aHow.w) + aHow.z * 6.28));
  vec3 v = far > 0.5 ? vec3(uPivot + (aAt.xy + drift * 3.0 - uPivot) * uSky.z + uSky.xy, uSky.z)
                     : foreAt(aAt.xy + drift * (10.0 + 14.0 * aHow.z), aAt.z);
  vec2 p = v.xy + touched(v.xy, mix(1.7, 1.0, far));
  float s = aHow.x * min(v.z, 6.0) * uPx;
  float tw = 0.62 + 0.38 * sin(uTime * (0.25 + 0.7 * aHow.z) + aHow.w * 6.28);
  float light = aHow.y * tw * uFore.w * min(1.0, s * s / 1.44) * (1.0 - smoothstep(2.2, 6.0, v.z));
  vec3 gold = mix(vec3(1.3, 0.30, 0.04), vec3(1.7, 0.85, 0.30), aHow.z * aHow.z);
  vec3 col = aAt.w < 0.5 ? gold : aAt.w < 1.5 ? vec3(0.12, 1.15, 0.52) : vec3(0.95, 0.28, 1.25);
  vCol = col * light; vSoft = smoothstep(5.0, 12.0, s);
  gl_Position = light > 0.002 && v.z > 0.0 ? toClip(p) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = clamp(max(s, 1.2) * 2.2, 1.0, 64.0);
}`,
    fragmentShader: /* glsl */ `
varying vec3 vCol; varying float vSoft;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  float l = sqrt(d);
  gl_FragColor = vec4(vCol * mix(exp(-d * 7.0) + 0.16 * exp(-l * 3.0), 0.55 * (1.0 - l), vSoft) * (1.0 - d), 0.0);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
};

/** The floating rocks: Projects' stone, lit from the galaxy and, from below, by the burning world. */
export const ROCKS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
${FORE_GLSL}
${TURN_GLSL}
attribute vec4 iPlace;   // centre (design px), radius, depth
attribute vec4 iTurn;    // turn about x, y, z; veins
attribute vec4 iStretch; // and how fast it turns (rad/s)
uniform float uTime;
varying vec3 vN, vP, vLocalN, vSun; varying vec4 vLook; varying mat3 vTurn;
void main() {
  vec3 cs = cos(iTurn.xyz), sn = sin(iTurn.xyz);
  mat3 X = mat3(1.0, 0.0, 0.0, 0.0, cs.x, sn.x, 0.0, -sn.x, cs.x), Y = mat3(cs.y, 0.0, -sn.y, 0.0, 1.0, 0.0, sn.y, 0.0, cs.y), Z = mat3(cs.z, sn.z, 0.0, -sn.z, cs.z, 0.0, 0.0, 0.0, 1.0);
  // The large ones only stir; the small ones tumble.
  float at = abs(iStretch.w) > 0.02 ? uTime * iStretch.w : 0.10 * sin(uTime * 0.045 + iTurn.x * 3.0);
  mat3 R = Z * turn(normalize(vec3(0.35, 1.0, 0.22)), at) * Y * X;
  vec3 q = R * (position * iStretch.xyz);
  vLocalN = normalize(normal / iStretch.xyz);
  vN = normalize(R * vLocalN); vP = position + iTurn.xyz; vTurn = R;
  vec2 sway = vec2(sin(uTime * 0.071 + iTurn.x * 2.0), cos(uTime * 0.059 + iTurn.y * 2.0)) * min(5.0, 90.0 / iPlace.z);
  vec3 v = foreAt(iPlace.xy + sway, iPlace.w);
  vSun = normalize(vec3(0.90, 0.32, 0.06));
  vLook = vec4(0.50 * uFore.w, 1.0, 1.3, max(iTurn.w, 0.02));
  gl_Position = v.z > 0.0 ? toClip(v.xy + vec2(q.x, -q.y) * iPlace.z * v.z) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_Position.z = v.z > 0.0 ? clamp(iPlace.w - q.z * iPlace.z * 0.0006, 0.0, 2.0) - 1.0 : 2.0;
}`,
    fragmentShader: ROCK_FRAGMENT,
    side: THREE.FrontSide,
};
