import type * as THREE from "three";
import { ACCRETION_GLSL } from "@/three/shared/singularity/accretion";

/**
 * Skills: the full-screen passes of the chapter's picture. Everything is placed in design px relative to the hole's centre, y down; VIEW
 * maps that to the screen (uView: the window's centre and size in those px). Light is linear until FINISH turns it into the picture.
 *
 *   field   the far sky, at reduced size: dust turning slowly into the hole, bent round it
 *   main    field + stars + the hole and its disc, then every body, stream and point added over it (rig.ts)
 *   glow    the light that spills: five halvings and back
 *   finish  exposure, glow, quiet places behind the text, film response, a trace of dither
 */
export const VIEW_GLSL = /* glsl */ `
uniform vec4 uView;
vec4 toClip(vec2 p) { return vec4((p.x - uView.x) / uView.z * 2.0, -(p.y - uView.y) / uView.w * 2.0, 0.0, 1.0); }
vec2 fromUv(vec2 uv) { return vec2(uView.x + (uv.x - 0.5) * uView.z, uView.y + (0.5 - uv.y) * uView.w); }
`;

export const SCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const HOLE_UNIFORMS = /* glsl */ `
uniform float uShadowR, uRoll;
`;

const flat = { depthTest: false, depthWrite: false } satisfies THREE.ShaderMaterialParameters;

export const FIELD_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
${VIEW_GLSL}
uniform sampler2D uWeave;
uniform float uTime, uIn, uShadowR;
// The dust, in spiral coordinates. One turn round climbs one whole weave outward, so its lines run into the hole and still close.
// turnBy, climb: how the angle and the log distance change to the next pixel (worked out from q, so the angle's seam never shows).
vec4 swirl(vec2 al, vec2 turnBy, vec2 climb, float wind, float reach, float turns, float speed, float seed) {
  const float C = 0.15915494;
  vec2 uv = vec2((al.x + wind * al.y - speed * uTime) * C * turns, al.y * reach + al.x * C + seed);
  vec2 du = (turnBy + wind * climb) * C * turns, dv = climb * reach + turnBy * C;
  return textureGrad(uWeave, uv, vec2(du.x, dv.x), vec2(du.y, dv.y));
}
void main() {
  vec2 p = fromUv(vUv);
  float r = length(p);
  // What is far behind is seen bent outward round the hole.
  float e = uShadowR * 1.5;
  float rs = r - e * e / max(r, 1.0) * smoothstep(0.0, 1.0, r / uShadowR);
  vec2 q = p / max(r, 1.0) * rs;
  float rr = max(abs(rs), 6.0);
  vec2 al = vec2(atan(q.y, q.x), log(rr / 100.0));
  vec2 dx = dFdx(q), dy = dFdy(q), across = vec2(-q.y, q.x) / (rr * rr), along = q / (rr * rr);
  vec2 turnBy = vec2(dot(across, dx), dot(across, dy)), climb = vec2(dot(along, dx), dot(along, dy));
  vec4 A = swirl(al, turnBy, climb, 1.15, 0.42, 1.0, 0.0105, 0.13);
  vec4 B = swirl(al, turnBy, climb, 1.5, 0.8, 2.0, 0.016, 0.57);
  vec4 C = swirl(al, turnBy, climb, 0.8, 0.3, 1.0, 0.006, 0.81);
  float far = smoothstep(120.0, 760.0, r);
  float body = smoothstep(0.42, 0.86, C.z * 0.6 + A.z * 0.55);
  float lanes = A.y * (0.35 + A.z) + 0.55 * B.y * B.z;
  float threads = (B.x * 0.8 + A.x * 0.6) * smoothstep(0.35, 0.8, A.z);
  // Violet far out, crimson and ember nearer: the disc is the only lamp.
  vec3 violet = vec3(0.080, 0.012, 0.19), wine = vec3(0.24, 0.010, 0.085), ember = vec3(0.60, 0.040, 0.035);
  float warm = clamp(exp(-r / 330.0) * 1.15 + (B.z - 0.5) * 0.75 * (1.0 - far * 0.35), 0.0, 1.0);
  vec3 dust = mix(violet, wine, smoothstep(0.12, 0.5, warm));
  dust = mix(dust, ember, smoothstep(0.42, 0.95, warm));
  float fall = 0.32 + 0.95 * exp(-r / 420.0);
  vec3 c = dust * (body * body * 0.10 + lanes * lanes * 0.36 + threads * threads * 0.22) * fall;
  c += vec3(0.0042, 0.0007, 0.0092) * (0.25 + body) + vec3(0.0009, 0.0003, 0.0020);
  // The disc's own light on the dust around it.
  c += vec3(0.30, 0.055, 0.03) * exp(-r / 105.0) * 0.16 + vec3(0.12, 0.012, 0.11) * exp(-r / 230.0) * 0.075;
  gl_FragColor = vec4(c * uIn, 1.0);
}`,
    ...flat,
};

export const MAIN_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
${VIEW_GLSL}
${HOLE_UNIFORMS}
${ACCRETION_GLSL}
uniform sampler2D uField;
uniform float uTime, uIn;
uniform float uFlare;      // leaving for Projects: extra light of the photon sphere (0 at rest)
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 stars(vec2 p, float cell, float keep, float size) {
  vec2 g = floor(p / cell), f = p / cell - g;
  float k = h1(g + 3.1);
  if (k > keep) return vec3(0.0);
  vec2 c = 0.2 + 0.6 * vec2(h1(g + 17.3), h1(g + 41.7));
  float d = length((f - c) * cell), m = h1(g + 73.9);
  float s = size * (0.6 + 0.8 * m);
  float tw = 0.8 + 0.2 * sin(uTime * (0.3 + m) + m * 40.0);
  return mix(vec3(1.0, 0.72, 0.5), vec3(0.86, 0.68, 1.0), h1(g + 9.7)) * exp(-d * d / (s * s)) * (0.25 + m * m) * tw;
}
void main() {
  vec2 p = fromUv(vUv);
  float r = length(p);
  vec3 c = texture2D(uField, vUv).rgb;
  float rs = uShadowR / SHADOW_RS;
  // Stars, through the same bent paths (the sky is taken to be a few disc radii behind the hole).
  float b = r / max(rs, 1e-3);
  float bent = uShadowR > 1.0 && b > SHADOW_RS ? tan(min(bending(b), 1.35)) * 7.0 * rs : 0.0;
  vec2 q = p / max(r, 1e-3) * (r - bent);
  c += (stars(q, 31.0, 0.17, 0.62) * 0.75 + stars(q + 511.0, 83.0, 0.22, 1.0) * 1.2) * uIn;
  float dark = 0.0;
  if (uShadowR > 0.5) {
    float co = cos(uRoll), si = sin(uRoll);
    vec2 u = vec2(co * p.x + si * p.y, -si * p.x + co * p.y) / rs;
    vec4 L = singularityLight(vec2(u.x, -u.y));
    if (uFlare > 0.0) {
      float off = length(u) - SHADOW_RS * 1.03;
      L.rgb *= 1.0 + uFlare * exp(-off * off * (off < 0.0 ? 40.0 : 5.0));
    }
    c = c * (1.0 - L.a) + L.rgb;
    dark = 1.0 - smoothstep(SHADOW_RS * 0.8, SHADOW_RS * 1.01, length(u));
    dark *= 1.0 - smoothstep(0.02, 0.5, max(L.r, L.g));
  }
  // Alpha keeps the shadow's place: FINISH lets little glow into it, so it stays black.
  gl_FragColor = vec4(c, 1.0 - dark);
}`,
    ...flat,
};

export const DOWN_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uFirst;
vec3 tap(vec2 o) {
  vec3 c = min(texture2D(uSrc, vUv + o * uTexel).rgb, vec3(24.0));
  // First halving: only what is bright spills, and single bright points are kept from flickering.
  if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.25, 2.2, l) / (1.0 + 0.10 * l); }
  return c;
}
void main() {
  vec3 c = tap(vec2(0.0)) * 4.0 + tap(vec2(-1.0)) + tap(vec2(1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, -1.0));
  gl_FragColor = vec4(c / 8.0, 1.0);
}`,
    ...flat,
};

export const UP_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSrc, uBase; uniform vec2 uTexel; uniform float uSpread;
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(uSrc, vUv + vec2(-2.0, 0.0) * uTexel).rgb + texture2D(uSrc, vUv + vec2(2.0, 0.0) * uTexel).rgb;
  c += texture2D(uSrc, vUv + vec2(0.0, -2.0) * uTexel).rgb + texture2D(uSrc, vUv + vec2(0.0, 2.0) * uTexel).rgb;
  c += 2.0 * (texture2D(uSrc, vUv + uTexel).rgb + texture2D(uSrc, vUv - uTexel).rgb + texture2D(uSrc, vUv + vec2(1.0, -1.0) * uTexel).rgb + texture2D(uSrc, vUv + vec2(-1.0, 1.0) * uTexel).rgb);
  gl_FragColor = vec4(texture2D(uBase, vUv).rgb + c / 12.0 * uSpread, 1.0);
}`,
    ...flat,
};

/** Drawn on the shared canvas, over the director's background. */
export const FINISH_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uMain, uGlow;
uniform vec4 uQuiet[3];   // the words' places on the screen: centre, half size (uv, y up)
uniform vec3 uQuietK;
uniform float uExposure, uAlpha, uAspect;
uniform float uCover;      // S5: 1 = the whole picture; 0 = only its light and the shadow, over a chapter that is still falling into it
float h1(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 m = texture2D(uMain, vUv);
  vec3 c = m.rgb + texture2D(uGlow, vUv).rgb * 0.052 * (0.12 + 0.88 * m.a);
  float quiet = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 d = max(abs(vUv - uQuiet[i].xy) - uQuiet[i].zw, 0.0) * vec2(uAspect, 1.0);
    quiet = max(quiet, uQuietK[i] * (1.0 - smoothstep(0.0, 0.17, length(d))));
  }
  quiet = max(quiet, 0.62 * smoothstep(0.90, 0.985, vUv.y)); // the nav
  c *= 1.0 - quiet;
  vec2 v = (vUv - 0.5) * vec2(1.0, 0.9);
  c *= uExposure * (1.0 - 0.95 * dot(v, v));
  // Film response on the brightest channel, so fire keeps its colour until it is truly white hot.
  float peak = max(c.r, max(c.g, c.b));
  float mapped = 1.0 - exp(-peak * 0.95);
  vec3 col = c * (mapped / max(peak, 1e-4));
  col = mix(col, vec3(mapped), smoothstep(2.0, 9.0, peak) * 0.55);
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col += (h1(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(col * uAlpha, uAlpha * mix(1.0 - m.a, 1.0, uCover));
}`,
    transparent: true,
    premultipliedAlpha: true,
    ...flat,
};
