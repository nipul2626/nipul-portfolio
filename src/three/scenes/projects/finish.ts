import type * as THREE from "three";
import { SCREEN_VERTEX } from "@/three/scenes/skills/shaders";

/** Lays the smoothed picture of the solid things over the worlds (premultiplied). */
export const LAY_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
uniform sampler2D uSolids;
uniform vec3 uFloor;      // in a showcase: from where down the worlds sink into the dark (uv, y up: from, to), and how deep
void main() {
  gl_FragColor = texture2D(uSolids, vUv);
  gl_FragColor.a = 1.0 - (1.0 - gl_FragColor.a) * (1.0 - uFloor.z * smoothstep(uFloor.x, uFloor.y, vUv.y));
}`,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
};

/**
 * Projects: from light to the picture, on the shared canvas. The same film response as Skills', so the two chapters belong to one world.
 * `uAlpha` is the share of the picture shown (a cross-fade). While the journey from Skills is still looking through the opening, the
 * picture is only added to what is there (`uAdd` 1): both are light on black, so nothing is ever cut.
 */
export const FINISH_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: SCREEN_VERTEX,
    fragmentShader: /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uMain, uGlow;
uniform vec4 uQuiet[3];   // the words' places on the screen: centre, half size (uv, y up)
uniform vec3 uQuietK;
uniform float uAlpha, uAdd, uAspect, uExposure;
uniform vec4 uMask;       // on the way here: the hole's mouth (uv, y up; radius in screen heights), how far it has opened; w < 0: none
uniform sampler2D uWeave;
float h1(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec3 c = texture2D(uMain, vUv).rgb + texture2D(uGlow, vUv).rgb * 0.050;
  float quiet = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 d = max(abs(vUv - uQuiet[i].xy) - uQuiet[i].zw, 0.0) * vec2(uAspect, 1.0);
    quiet = max(quiet, uQuietK[i] * (1.0 - smoothstep(0.0, 0.20, length(d))));
  }
  quiet = max(quiet, 0.66 * smoothstep(0.90, 0.985, vUv.y)); // the nav
  c *= 1.0 - quiet;
  vec2 v = (vUv - 0.5) * vec2(1.0, 0.9);
  c *= uExposure * (1.0 - 0.85 * dot(v, v));
  float peak = max(c.r, max(c.g, c.b));
  float mapped = 1.0 - exp(-peak * 0.95);
  vec3 col = c * (mapped / max(peak, 1e-4));
  col = mix(col, vec3(mapped), smoothstep(2.6, 10.0, peak) * 0.6);
  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.66);
  col += (h1(gl_FragCoord.xy) - 0.5) / 255.0;
  float open = 1.0;
  if (uMask.w >= 0.0) {
    // Only what is inside the shadow; its rim stays the hole's own. The dark opens from the middle, unevenly.
    vec2 q = (vUv - uMask.xy) * vec2(uAspect, 1.0);
    float r = length(q) / max(uMask.z, 1e-4), n = textureLod(uWeave, vec2(atan(q.y, q.x) * 0.3183099, r * 0.3), 4.0).z;
    open = (1.0 - smoothstep(0.84, 0.985, r)) * smoothstep(0.0, 0.45, uMask.w * 1.5 - 0.45 * r - 0.35 * (n - 0.3));
  }
  col *= open;
  float most = max(col.r, max(col.g, col.b));
  gl_FragColor = vec4(col * uAlpha, uAlpha * mix(1.0, most, uAdd));
}`,
    transparent: true,
    premultipliedAlpha: true,
    depthTest: false,
    depthWrite: false,
};
