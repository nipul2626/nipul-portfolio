import type * as THREE from "three";
import { SCREEN_VERTEX, VIEW_GLSL } from "@/three/scenes/skills/shaders";

/**
 * The way from the black hole to the Planetary Archive: the inside of the hole, seen from its mouth. A round passage in true perspective
 * (a wall point `z` tunnel radii ahead is seen `RADIUS / z` from the middle), its walls made of the same plasma as everything else, wound
 * round and lit from the far end. There the new universe already stands: sky.ts draws it, and this pass only leaves it uncovered. As we
 * go, the walls stream by and their end comes nearer, until nothing of them is left in the frame.
 */
export const PASSAGE_RADIUS = 620;

export const PASSAGE_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
${VIEW_GLSL}
uniform sampler2D uWeave;
uniform float uTime;
uniform vec2 uPivot;
uniform vec4 uPass;       // how far we have come, how far its end still is (tunnel radii), light, 1 / RADIUS of one screen px
const float C = 0.15915494;
vec4 wall(float n, float along, float climb, float k, float th, float Z, vec2 dth, vec2 dz, float seed) {
  vec2 uv = vec2(Z * along + th * C * k + seed, th * C * n + Z * climb + seed * 1.7);
  vec2 du = dz * along + dth * C * k, dv = dth * C * n + dz * climb;
  return textureGrad(uWeave, uv, 1.4 * vec2(du.x, dv.x), 1.4 * vec2(du.y, dv.y));
}
vec3 plasma(float L, float warm) {
  vec3 a = vec3(0.92 * L, 0.05 * L + 0.20 * L * L / (1.0 + 0.3 * L), 1.05 * L);
  vec3 b = vec3(1.45 * L, 0.42 * L * L / (1.0 + 0.22 * L) + 0.10 * L, 0.10 * L + 0.10 * L * L * L / (1.0 + 0.2 * L * L));
  return mix(a, b, warm);
}
void main() {
  if (uPass.z <= 0.001 || uPass.y <= 0.001) discard;
  vec2 p = fromUv(vUv) - uPivot;
  float r = max(length(p), 0.5), th = atan(p.y, p.x);
  vec2 px = dFdx(p), py = dFdy(p), across = vec2(-p.y, p.x) / (r * r);
  vec2 dth = vec2(dot(across, px), dot(across, py)), dr = vec2(dot(p, px), dot(p, py)) / r;
  float z = ${PASSAGE_RADIUS.toFixed(1)} / r, Z = z + uPass.x;
  vec2 dz = -dr * z / r;
  // Everything on the walls winds one way, as the disc before them does, and bends as it goes.
  float bend = 0.42 * sin(Z * 0.42 + th * 2.0 + uTime * 0.13) + 0.24 * sin(Z * 0.9 - th * 3.0 + 1.3) + 0.12 * sin(Z * 1.7 + th * 5.0 - uTime * 0.2);
  float ts = th + 1.35 * log(z) + bend;
  vec2 dts = dth + 1.35 * dz / z + vec2(dFdx(bend), dFdy(bend));
  vec4 A = wall(4.0, 0.050, 0.060, 0.0, ts, Z, dts, dz, 0.13);
  vec4 B = wall(2.0, 0.032, 0.034, 1.0, ts - 0.5 * bend, Z, dts, dz, 0.57);
  vec4 D = textureGrad(uWeave, vec2(th * C + 0.2 * bend + 0.81, Z * 0.045 + th * C), vec2(0.02), vec2(0.02));
  // The end of the walls is torn into long, soft tongues, not cut.
  float end_ = uPass.y * (1.0 + 0.30 * sin(ts * 1.0 + 0.7) + 0.20 * sin(ts * 2.0 + 2.1) + 0.12 * (B.z - 0.5));
  // Very near walls rush past too quickly to be seen whole.
  float w = smoothstep(end_ * 1.25, end_ * 0.62, z) * smoothstep(0.55, 1.5, z);
  float clouds = smoothstep(0.36, 0.70, D.z * 0.55 + B.z * 0.50);
  float thread = A.x * 0.9 + B.x * 0.9 + A.y * 1.1 + B.y * 1.0;
  thread *= 0.10 + 1.15 * clouds;
  // Lit from the far end; by themselves only faintly, so the dark between them keeps its depth.
  float ahead = max(end_ - z, 0.0), lit = exp(-ahead / (0.26 * uPass.y + 0.35));
  float own = 0.42 * smoothstep(0.5, 2.6, z);
  float L = thread * thread * (0.95 * lit + 0.85 * own) + clouds * clouds * (0.26 * lit + 0.055 * own);
  // Thinning plasma cools through its own colours; it is not a white-hot thread turned down.
  L *= w;
  float warm = smoothstep(0.50, 0.68, D.z * 0.75 + A.z * 0.30 + 0.05 * lit);
  vec3 c = plasma(L * 1.15, warm);
  c += vec3(2.2, 1.5, 1.35) * (A.w + B.w) * (0.35 * own + 0.6 * lit) * clouds;
  // Where the light comes over the torn end it burns nearly white.
  c += vec3(1.7, 0.80, 1.25) * exp(-pow((z - end_ * 0.82) / (end_ * 0.20), 2.0)) * (0.05 + thread * thread * 0.9);
  gl_FragColor = vec4(c * w * uPass.z, w * 0.96);
}`,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
};
