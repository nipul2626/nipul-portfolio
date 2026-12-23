import * as THREE from "three";
import { VIEW_GLSL } from "@/three/scenes/skills/shaders";

/**
 * Projects: one world. A quad shaded as a sphere, in the world's own radii: ground with relief, the light that comes from the ground, seas
 * that mirror the star, clouds that cast shadows, a ring's shadow, and its air, inside the limb and beyond it. What a world is made of
 * comes from its two maps and its look (config/projectWorlds.ts); nothing here knows which world it is.
 *
 * View space: x right, y up, z toward the eye. The maps are read in the body's own frame (uAxis), turned by uSpin.
 */
export const PLANET_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
uniform vec4 uPlace;     // centre (design px), radius, presence
uniform float uReachOut; // how far beyond the limb the quad goes (radii)
varying vec2 vQ; varying float vReach;
void main() {
  vReach = uReachOut;
  vQ = position.xy * uReachOut;
  gl_Position = uPlace.w > 0.001 ? toClip(uPlace.xy + vec2(vQ.x, -vQ.y) * uPlace.z) : vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uColour, uRelief, uWeave;
uniform vec4 uPlace;
uniform vec4 uSpin;        // turn of the ground, of the clouds (0..1), time, map texels across
uniform mat3 uAxis;        // view to body
uniform vec3 uSun;         // toward the light (view)
uniform vec3 uEmber, uAir, uCloud, uTone;
uniform vec4 uFault;       // a second light from the ground where the ground itself is that colour (faults), and 1 if there is one
uniform float uWake;       // the world answers a visitor: 0 at rest, 1 fully awake
uniform vec4 uA;           // ember gain, relief, gloss, sunlight
uniform vec4 uB;           // air depth (radii), air reach, cloud gain, aura
uniform vec4 uC;           // presence: glow, air, halo; how far it is lit (0..1, the star's light reaching it)
uniform vec4 uRing;        // the ring's normal (view), and 1 if there is one
uniform vec2 uRingR;
uniform float uPxR;        // screen px of one radius
varying vec2 vQ; varying float vReach;
const float PI = 3.14159265;
vec2 onMap(vec3 b) { return vec2(atan(b.z, b.x) / (2.0 * PI), acos(clamp(b.y, -1.0, 1.0)) / PI); }
vec4 readAt(sampler2D m, vec2 uv, vec2 gx, vec2 gy) { return textureGrad(m, uv, gx, gy); }
void main() {
  float d = length(vQ), aa = 1.0 / uPxR;
  float inside = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float lit = uC.w;
  vec3 col = vec3(0.0);
  vec2 dir = vQ / max(d, 1e-3);
  vec3 L = uSun;
  float toSun = dot(dir, normalize(L.xy + 1e-4));
  if (d < 1.0 + aa * 2.0) {
    vec2 q = vQ * min(1.0, 0.9995 / max(d, 1e-4));
    vec3 n = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
    vec3 b = uAxis * n, Lb = uAxis * L;
    vec2 uv = onMap(b);
    vec2 gx = dFdx(uv), gy = dFdy(uv);
    gx.x -= floor(gx.x + 0.5); gy.x -= floor(gy.x + 0.5);
    gx *= 0.8; gy *= 0.8;
    vec2 at = vec2(uv.x + uSpin.x, uv.y);
    vec3 raw = readAt(uColour, at, gx, gy).rgb, ground = raw * uTone;
    vec3 fire = mix(uEmber, uFault.rgb, uFault.w * smoothstep(0.015, 0.10, raw.r - raw.g));
    vec4 rel = readAt(uRelief, at, gx, gy);
    ground *= 0.72 + 0.9 * smoothstep(0.02, 0.35, dot(ground, vec3(0.34)));
    // Finer ground, from the same map read closer (only where there are pixels for it).
    vec2 fine = readAt(uRelief, at * vec2(7.0, 6.0) + 0.37, gx * 7.0, gy * 6.0).xy - 0.5;
    vec2 tn = ((rel.xy - 0.5) * 2.0 + fine * 0.42) * uA.y;
    // East and north on the body, and the ground's normal there.
    float l = max(length(b.xz), 1e-3);
    vec3 east = vec3(-b.z, 0.0, b.x) / l, north = vec3(-b.y * b.x / l, l, -b.y * b.z / l);
    vec3 m = normalize(b * sqrt(max(0.05, 1.0 - dot(tn, tn))) + east * tn.x + north * tn.y);
    float base = dot(b, Lb), day = smoothstep(-0.10, 0.22, base);
    float diff = max(0.0, dot(m, Lb)) * day;
    // Clouds, their relief toward the light, and their shadow on the ground.
    vec2 cat = vec2(uv.x + uSpin.y, uv.y);
    vec2 step_ = vec2(dot(Lb, east) / max(l, 0.2) / (2.0 * PI), -dot(Lb, north) / PI);
    float cloud = readAt(uRelief, cat, gx, gy).a;
    float ahead = readAt(uRelief, cat + step_ * 0.022, gx, gy).a;
    float over = readAt(uRelief, cat + step_ * 0.05, gx * 2.0, gy * 2.0).a * uB.z;
    float shade = 1.0 - 0.62 * smoothstep(0.1, 0.9, over);
    // The ring's shadow: the way to the light crosses the ring's plane.
    if (uRing.w > 0.5) {
      float k = -dot(n, uRing.xyz) / dot(L, uRing.xyz);
      if (k > 0.0) {
        float rr = length(n + L * k), x = (rr - uRingR.x) / (uRingR.y - uRingR.x);
        float band = smoothstep(0.0, 0.08, x) * (1.0 - smoothstep(0.92, 1.0, x));
        shade *= 1.0 - 0.6 * band * (0.7 + 0.3 * sin(x * 42.0));
      }
    }
    vec3 sun = vec3(1.0, 0.84, 0.88) * uA.w * lit;
    // The nebula lights the rest: rose from the star's side, violet from the depths.
    vec3 fill = mix(vec3(0.020, 0.010, 0.042), vec3(0.10, 0.026, 0.085), 0.5 + 0.5 * base) * lit;
    col = ground * (sun * diff * shade * 1.75 + fill * (0.6 + 0.4 * m.y));
    // Seas mirror the star.
    vec3 h = normalize(Lb + uAxis * vec3(0.0, 0.0, 1.0));
    float sea = smoothstep(0.12, 0.03, ground.r) * smoothstep(0.012, 0.05, ground.b);
    col += sun * vec3(1.0, 0.72, 0.95) * uA.z * sea * (pow(max(0.0, dot(normalize(mix(b, m, 0.35)), h)), 46.0) * 2.2 + pow(max(0.0, dot(b, h)), 14.0) * 0.05) * day * shade;
    // Light from the ground: hotter where there is more of it, never quite still.
    float w1 = textureLod(uWeave, vec2(at.x * 2.0 - uSpin.z * 0.0035, at.y * 1.3 + uSpin.z * 0.0021), 4.0).z;
    float beat = 0.62 + 0.9 * smoothstep(0.28, 0.72, w1);
    float g = rel.z * rel.z * 4.0;
    float soft = textureLod(uRelief, at, 5.0).z;
    float heat = g * beat * (1.0 - 0.25 * day * diff) * (1.0 - 0.8 * smoothstep(0.2, 0.8, cloud * uB.z));
    // Awake, its light runs along the ground in slow waves from pole to pole.
    float wave = 1.0 + uWake * (0.55 + 1.5 * pow(0.5 + 0.5 * sin(b.y * 7.0 - uSpin.z * 2.1 + rel.x * 2.0), 6.0));
    heat *= mix(1.0, wave, step(0.001, uWake));
    vec3 tint = pow(fire, vec3(1.0 / (0.42 + heat)));
    col += (tint * heat * heat * 3.4 + fire * heat * 0.16 + fire * soft * soft * 0.55 * beat) * uA.x * uC.x * smoothstep(0.0, 0.7, lit);
    // Clouds.
    float cover = smoothstep(0.22, 0.95, cloud) * min(1.0, uB.z);
    float form = clamp(base * 1.35 + 0.22 + (cloud - ahead) * 2.4, 0.0, 1.9);
    vec3 cc = uCloud * (form * vec3(1.0, 0.86, 0.95) * uA.w * 0.62 + 0.02) * lit + fire * soft * soft * 0.35 * uC.x;
    col = mix(col, cc, cover * 0.94);
    // Air, seen through at the limb.
    float limb = pow(1.0 - n.z, 2.6), thin = pow(1.0 - n.z, 7.0);
    float round_ = smoothstep(-uB.y - 0.25, 0.65, base);
    col = mix(col, uAir * 0.16 * round_ * lit, limb * 0.55);
    col += uAir * (limb * 0.55 + thin * 1.9) * mix(round_, 1.0, uWake * 0.5) * lit * uC.y * (1.0 + 0.7 * uWake);
  }
  // Beyond the limb: a thin bright shell, then a wide halo.
  float out_ = max(d - 1.0, 0.0);
  float side = smoothstep(-uB.y - 0.2, 0.85, toSun);
  float shell = exp(-out_ / uB.x) * 1.25 + exp(-out_ / (uB.x * 4.5)) * 0.26 * uC.z;
  shell *= 1.0 - smoothstep(0.55, 1.0, out_ / (vReach - 1.0));
  vec3 add = uAir * shell * mix(side, 1.0, uWake * 0.45) * lit * uC.y * (1.0 + 0.9 * uWake);
  if (uB.w > 0.0 && d < uReachEdge) {
    // Threads of light in the air: they wind round the world.
    float an = atan(vQ.y, vQ.x);
    vec4 W = textureLod(uWeave, vec2((an + 1.7 * log(d + 0.02)) * 0.3183 - uSpin.z * 0.004, log(max(d, 0.05)) * 0.55 + an * 0.1591 + uSpin.z * 0.003), 1.0);
    vec4 V = textureLod(uWeave, vec2((an + 0.9 * log(d + 0.02)) * 0.1591 + 0.4 + uSpin.z * 0.0025, log(max(d, 0.05)) * 0.35 + 0.2), 2.5);
    float veil = smoothstep(0.36, 0.7, V.z) * exp(-out_ / 0.34) * (1.0 - smoothstep(1.55, uReachEdge, d));
    add += uAir * (W.x * 0.9 + W.y * 1.3 + 0.10) * veil * 0.62 * uB.w * lit * uC.y;
  }
  gl_FragColor = vec4(col * inside + add * (1.0 - inside), inside) * uPlace.w;
}`.replace(/uReachEdge/g, "2.05"),
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
};

/**
 * Turns a world's relief file into its map. The file is one grey picture, four maps under one another (slope east, slope north, light from
 * the ground, clouds), so each keeps its full detail; here they become the four channels of one texture.
 */
export const ASSEMBLE_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uFile;
uniform float uRows;
float part(float k) { float y = clamp(vUv.y, 0.5 / uRows, 1.0 - 0.5 / uRows); return textureLod(uFile, vec2(vUv.x, (k + y) * 0.25), 0.0).r; }
void main() { gl_FragColor = vec4(part(0.0), part(1.0), part(2.0), part(3.0)); }`,
    depthTest: false,
    depthWrite: false,
};

/** Moons: small rocky spheres on their own paths, one draw for all. Behind their world they are hidden by it. */
export const MOONS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
attribute vec4 iMoon;    // place (design px), radius, tint
attribute vec4 iHost;    // its world: place, radius (0: in front of it), light
attribute vec3 iSun;
uniform float uPx;
varying vec2 vQ, vAt; varying vec4 vHost; varying vec3 vSun; varying float vTint, vR;
void main() {
  float r = iMoon.z * (1.0 + 1.5 / max(iMoon.z * uPx, 0.5));
  vQ = position.xy * r / max(iMoon.z, 1e-3);
  vAt = iMoon.xy + vec2(vQ.x, -vQ.y) * iMoon.z;
  vHost = iHost; vSun = iSun; vTint = iMoon.w; vR = iMoon.z * uPx;
  gl_Position = iMoon.z > 0.05 ? toClip(vAt) : vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uRelief;
uniform float uTime, uPx;
varying vec2 vQ, vAt; varying vec4 vHost; varying vec3 vSun; varying float vTint, vR;
void main() {
  float d = length(vQ), aa = 1.0 / max(vR, 0.5);
  float a = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  if (vHost.z > 0.0) a *= smoothstep(-1.0, 1.0, (length(vAt - vHost.xy) - vHost.z) * uPx);
  if (a <= 0.002) discard;
  vec2 q = vQ * min(1.0, 0.999 / max(d, 1e-4));
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
  vec2 uv = vec2(asin(clamp(n.x / max(sqrt(1.0 - n.y * n.y), 1e-3), -0.999, 0.999)) * 0.16 + uTime * 0.0011 + vTint * 0.31, 0.5 - asin(n.y) * 0.3183);
  float lod = clamp(log2(520.0 / max(vR, 1.0)), 0.0, 7.0);
  vec4 rel = textureLod(uRelief, uv, lod);
  vec3 m = normalize(n + vec3((rel.xy - 0.5) * 2.2, 0.0));
  float base = dot(n, vSun), diff = max(0.0, dot(m, vSun)) * smoothstep(-0.05, 0.2, base);
  vec3 rock = vTint < 0.5 ? vec3(0.42, 0.33, 0.37) : vTint < 1.5 ? vec3(0.50, 0.28, 0.19) : vec3(0.16, 0.42, 0.42);
  rock *= 0.55 + 0.9 * smoothstep(0.3, 0.7, rel.x);
  vec3 c = rock * (vec3(1.0, 0.82, 0.86) * diff * 2.0 + vec3(0.032, 0.014, 0.045) * (1.0 + base));
  c += vec3(0.8, 0.4, 0.8) * pow(1.0 - n.z, 4.0) * smoothstep(-0.2, 0.8, base) * 0.5;
  gl_FragColor = vec4(c * vHost.w, 1.0) * a;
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
