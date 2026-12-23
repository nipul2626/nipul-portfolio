import * as THREE from "three";
import { CATEGORIES } from "@/config/skillsData";
import { FIRE_GLSL } from "@/three/shared/singularity/accretion";
import { GUIDE_COUNT, GUIDE_GLSL } from "./points";
import { VIEW_GLSL } from "./shaders";

/**
 * Skills: the great streams (soft fiery arms running into the hole) and the lines of the orbits. Both are ribbons whose vertices carry
 * only a place along and across; the shaders bend them along their curve, so neither buffer ever changes.
 */
const STREAM_SEGMENTS = 72;
const LANE_SEGMENTS = 320;

function ribbon(count: number, segments: number, name: string) {
    const g = new THREE.BufferGeometry();
    const v: number[] = [];
    const index: number[] = [];
    for (let k = 0; k < count; k++) {
        const base = v.length / 3;
        for (let i = 0; i <= segments; i++) v.push(i / segments, -1, k, i / segments, 1, k);
        for (let i = 0; i < segments; i++) {
            const a = base + i * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
    }
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(v), 3));
    g.setIndex(index);
    g.name = name;
    return g;
}
export const buildStreams = () => ribbon(GUIDE_COUNT, STREAM_SEGMENTS, "skills-streams");
export const buildLanes = () => ribbon(3, LANE_SEGMENTS, "skills-lanes");

const added = {
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
    side: THREE.DoubleSide,
} satisfies THREE.ShaderMaterialParameters;

export const STREAMS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
${GUIDE_GLSL}
varying vec2 vAt; varying vec3 vLook; varying float vId;
void main() {
  int g = int(position.z + 0.5);
  float t = position.x * 1.06 - 0.03;
  vec2 tan0;
  vec2 p = guideAt(g, t, tan0);
  float wide = uGuideC[g].x * (1.2 - 0.55 * t) * 1.7;
  p += vec2(-tan0.y, tan0.x) * position.y * wide;
  vAt = position.xy; vLook = uGuideC[g]; vId = position.z;
  gl_Position = toClip(p);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uWeave;
uniform float uTime, uIn, uDrain;   // uDrain: leaving for Projects, how much of them has run in (0 at rest)
varying vec2 vAt; varying vec3 vLook; varying float vId;
${FIRE_GLSL}
void main() {
  float t = vAt.x, seed = vId * 0.173;
  float flow = uTime * 0.0125;
  // Read softly (low mip levels), so no change along the stream is sudden.
  vec4 slow = textureLod(uWeave, vec2(t * 0.55 - flow * 0.6 + seed, vAt.y * 0.11 + seed * 3.1), 5.0);
  // The stream wanders (its centre follows the weave along its length only, so nothing folds), and in places it splits in two.
  vec4 path = textureLod(uWeave, vec2(t * 0.5 - flow * 0.5 + seed * 5.3, seed * 2.7 + 0.2), 6.0);
  float y = vAt.y + (path.z - 0.5) * 1.1 + 0.2 * sin(t * 7.0 + vId * 2.0 - uTime * 0.05);
  float split = abs(y) - 0.24 * smoothstep(0.45, 0.65, slow.z) * (0.5 + t);
  vec4 fine = texture2D(uWeave, vec2(t * 0.7 - flow + seed * 1.7, y * 0.22 + seed));
  vec4 fine2 = texture2D(uWeave, vec2(t * 1.2 - flow * 1.7 + seed * 2.3, y * 0.36 + 0.5 + seed));
  float core = exp(-split * split * 30.0), veil = exp(-y * y * 2.2);
  // It pours in from its far end (whole at uIn = 1).
  float poured = smoothstep(0.0, 0.6, uIn * 1.6 - t) * smoothstep(0.0, 0.3, uIn);
  float ends = smoothstep(0.0, 0.16, t) * (1.0 - smoothstep(0.72, 1.0, t)) * (1.0 - smoothstep(0.7, 1.0, abs(vAt.y)));
  float threads = max(fine.x, fine2.x * 0.9) * (0.4 + slow.z) + 0.6 * fine.y * fine2.x;
  float strands = threads * 1.5 + fine.y * 0.55 + fine2.y * 0.35;
  strands *= smoothstep(0.15, 1.0, strands);
  // It comes in gusts: dense knots of fire, thin places, gaps.
  float gust = smoothstep(0.28, 0.72, slow.z) * 0.85 + 0.15;
  float light = 1.12 * core * strands * gust * (0.5 + 1.5 * core * vLook.z) + veil * strands * 0.24 + veil * 0.022 + fine.w * core * 2.2;
  float cool = clamp(1.0 - core * 1.3 + (fine2.z - 0.5) * 1.2, 0.0, 1.0);
  gl_FragColor = vec4(fireLight(light * ends * vLook.y * 0.92, cool) * poured * (uDrain > 0.0 ? smoothstep(uDrain * 1.3 - 0.3, uDrain * 1.3, t) : 1.0), 0.0);
}`,
    ...added,
};

/** The orbits' own lines: hair-thin, brighter where matter has just passed, with light travelling along them. */
export const LANES_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
uniform vec4 uLane[3];     // rx, ry, roll, turn
uniform float uPx;
varying vec2 vAt; varying float vId, vA;
void main() {
  int k = int(position.z + 0.5);
  float a = position.x * 6.28318531;
  vec4 L = uLane[k];
  float ca = cos(a), sa = sin(a), c = cos(L.z), s = sin(L.z);
  float half_ = 1.6 / uPx + 0.4;
  vec2 e = vec2(L.x * ca, L.y * sa) + normalize(vec2(L.y * ca, L.x * sa)) * position.y * half_;
  vAt = vec2(a - L.w, position.y * half_ * uPx); vId = position.z; vA = a;
  gl_Position = toClip(vec2(c * e.x - s * e.y, s * e.x + c * e.y));
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform float uTime, uIn;
uniform vec3 uGap[${CATEGORIES.length}];    // the labels: orbit, angle, half angle
varying vec2 vAt; varying float vId, vA;
void main() {
  float a = vAt.x, clear = 1.0;
  for (int i = 0; i < ${CATEGORIES.length}; i++) {
    if (abs(uGap[i].x - vId) > 0.5 || uGap[i].z <= 0.0) continue;
    float d = abs(mod(vA - uGap[i].y + 3.14159265, 6.28318531) - 3.14159265);
    clear *= smoothstep(uGap[i].z, uGap[i].z + 0.03, d);
  }
  float line = exp(-vAt.y * vAt.y * 1.5);
  float around = 0.45 + 0.55 * sin(a * 2.0 + vId * 2.1) * sin(a * 3.0 + 1.0 + vId);
  // Travelling light: a few pulses per orbit, each with a fading tail behind it.
  float n = vId < 0.5 ? 2.0 : 3.0;
  float f = fract(a / 6.28318531 * n - uTime * (0.017 - 0.003 * vId) * n);
  float pulse = pow(f, 26.0) + 0.25 * pow(f, 7.0);
  float drawn = smoothstep(0.0, 0.08, uIn * 1.1 - fract(a / 6.28318531 + 0.25));
  vec3 c = mix(vec3(0.95, 0.38, 0.12), vec3(0.72, 0.16, 0.85), 0.5 + 0.5 * sin(a + vId * 2.4));
  c = c * (vId < 0.5 ? 0.16 : 0.12) * around + mix(c, vec3(1.6, 1.0, 0.55), 0.6) * pulse * 0.85;
  gl_FragColor = vec4(c * line * drawn * clear, 0.0);
}`,
    ...added,
};
