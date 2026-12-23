import * as THREE from "three";
import type { Quality } from "@/state/experience";
import { seeded } from "@/three/scenes/skills/points";
import { SCREEN_VERTEX, VIEW_GLSL } from "@/three/scenes/skills/shaders";

/**
 * Projects: what is loose on a visit to a world, and the air one comes through.
 *
 *   gather   grains drawn in by the world that wakes: they wind down to it from every side and are gone where they touch it
 *   pass     dust and splinters the eye flies through
 *   rise     warm dust over the platform, in the showcase
 *
 * One buffer, one draw, and nothing of it at all while nobody travels.
 */
export const SPARKS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
attribute vec4 aA;        // kind, three random numbers
attribute vec4 aB;        // size (design px), light, two random numbers
uniform vec4 uWorld;      // the world now: place, radius; how strongly it gathers
uniform vec4 uStand;
uniform vec4 uFlight;     // way travelled, how fast (0..1), the platform's light, 0
uniform vec2 uPivot;
uniform vec3 uGlowC, uSparkC;
uniform float uTime, uPx;
varying vec3 vCol;
void main() {
  vec2 p = vec2(0.0); float light = aB.y, size = aB.x, k = 1.0;
  if (aA.x < 0.5) {
    float t = fract(aA.y + uTime * (0.16 + 0.12 * aA.w));
    float R = mix(2.3 + 3.4 * aB.z, 0.98, pow(t, 0.62)), a = aA.z * 6.28318531 + 3.6 * pow(t, 1.5) + uTime * 0.05;
    // Each on a plane of its own; behind the world it is hidden.
    float lean = (aB.w - 0.5) * 2.6, z = sin(a) * R * cos(lean * 0.6);
    vec2 q = vec2(cos(a), sin(a) * (0.32 + 0.5 * abs(sin(lean * 2.0)))) * R;
    float c = cos(lean), s = sin(lean);
    q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    p = uWorld.xy + q * uWorld.z;
    light *= uWorld.w * smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.86, 1.0, t)) * (z < 0.0 ? smoothstep(0.96, 1.02, length(q)) : 1.0) * (0.35 + 1.4 * t);
    vCol = mix(uSparkC, uGlowC, smoothstep(0.2, 0.7, t));
    k = clamp(sqrt(uWorld.z / 90.0), 0.8, 1.8);
  } else if (aA.x < 1.5) {
    float z = fract(aA.y - uFlight.x * 2.6), a = aA.z * 6.28318531;
    p = uPivot + vec2(cos(a), sin(a)) * (70.0 + 260.0 * aA.w) / (0.10 + z * 1.6);
    k = 1.0 / (0.25 + z * 1.5);
    light *= uFlight.y * smoothstep(1.0, 0.7, z) * smoothstep(0.0, 0.08, z);
    vCol = mix(vec3(0.9, 0.62, 0.7), uGlowC, 0.35 + 0.5 * aB.w);
  } else {
    float t = fract(aA.y + uTime * (0.018 + 0.03 * aA.w)), a = aA.z * 6.28318531 + 0.3 * sin(uTime * 0.2 + aB.w * 20.0);
    float r = sqrt(aB.z) * 0.98;
    p = uStand.xy + vec2(cos(a) * r + 0.03 * sin(t * 9.0 + aB.w * 30.0), sin(a) * r * 0.19 - pow(t, 0.8) * (0.25 + 0.55 * aB.w)) * uStand.z;
    light *= uFlight.z * smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.4) * (0.55 + 0.45 * sin(uTime * (0.5 + aB.w) + aB.z * 40.0));
    vCol = mix(uGlowC, uSparkC, step(0.72, aB.w));
  }
  float s = size * k * uPx;
  vCol *= light * min(1.0, s * s / 1.44);
  gl_Position = light > 0.003 ? toClip(p) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = clamp(max(s, 1.2) * 1.7, 1.0, 60.0);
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
    premultipliedAlpha: true,
};

export function buildSparks(quality: Quality): THREE.BufferGeometry {
    const counts = { high: [1500, 460, 420], medium: [1000, 320, 300], low: [500, 180, 160] }[quality];
    const total = counts.reduce((a, b) => a + b, 0);
    const A = new Float32Array(total * 4);
    const B = new Float32Array(total * 4);
    const rnd = seeded(515);
    let i = 0;
    counts.forEach((n, kind) => {
        for (let j = 0; j < n; j++, i++) {
            A.set([kind, rnd(), rnd(), rnd()], i * 4);
            B.set([0.75 + (kind === 1 ? 2.4 : 1.7) * rnd() ** 5, 0.5 + rnd(), rnd(), rnd()], i * 4);
        }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute("aA", new THREE.BufferAttribute(A, 4));
    g.setAttribute("aB", new THREE.BufferAttribute(B, 4));
    return g;
}

/** The outer air: banks of it stream past from the point the eye is making for. And, in the showcase, the light that stands over the platform. */
export const AIR_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
${VIEW_GLSL}
uniform sampler2D uWeave;
uniform vec4 uWorld, uStand;
uniform vec4 uHaze;       // how thick, how long it has been passing (s), the platform's light, 0
uniform vec3 uAirC, uGlowC;
uniform vec2 uPivot;
void main() {
  vec2 p = fromUv(vUv);
  vec4 o = vec4(0.0);
  if (uHaze.x > 0.002) {
    vec2 d = p - mix(uPivot, uWorld.xy, 0.25);
    float r = length(d) + 40.0, a = atan(d.y, d.x) * 0.15915494, l = log(r);
    vec2 g = vec2(0.006);
    // Two banks, the nearer one quicker; the angle's seam is closed by whole turns.
    vec4 A = textureGrad(uWeave, vec2(a * 2.0 + l * 0.10, l * 0.34 - uHaze.y * 0.075), g, g);
    vec4 B = textureGrad(uWeave, vec2(a * 3.0 - l * 0.06 + 0.37, l * 0.22 - uHaze.y * 0.13 + 0.2), g * 2.0, g * 2.0);
    float bank = smoothstep(0.36, 0.70, A.z * 0.55 + B.z * 0.5), wisp = A.y * 0.5 + B.x * 0.3;
    float thick = uHaze.x * clamp(0.14 + 0.86 * bank + 0.25 * wisp, 0.0, 1.0);
    // Thinner toward where the light comes through: the world's own limb.
    float over = smoothstep(uWorld.z * 1.25, uWorld.z * 0.8, length(p - uWorld.xy));
    thick *= 0.78 + 0.22 * over;
    // Dark between the banks; their edges catch the light of the ground beneath.
    float edge = bank * (1.0 - bank) * 4.0;
    vec3 c = mix(uAirC * 0.10, uAirC * 0.62, bank * (0.45 + 0.75 * wisp)) + uGlowC * (0.12 * edge * edge * (0.2 + wisp) + 0.02 * over * bank);
    o = vec4(c * thick, thick * 0.93);
  }
  if (uHaze.z > 0.002) {
    vec2 q = (p - uStand.xy) / uStand.z;
    float pool = exp(-q.x * q.x * 1.5 - pow(q.y + 0.04, 2.0) * (q.y < 0.0 ? 9.0 : 34.0));
    o.rgb += uGlowC * pool * 0.055 * uHaze.z * (1.0 - o.a);
  }
  gl_FragColor = o;
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
};
