import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SkillsMode } from "@/config/skills";
import { seeded } from "./points";
import { VIEW_GLSL } from "./shaders";

/**
 * Skills: a few drifting rocks, almost still, for scale. One shape, instanced; each instance is stretched and turned its own way. They are
 * lit only by what is there: the disc's fire from the side of the hole, and a violet sky behind.
 */
export const ROCKS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
attribute vec4 iRock;    // place (share of the half window from its centre), radius (design px), seed
attribute vec3 iStretch;
uniform float uTime;
varying vec3 vN, vP; varying vec2 vAt; varying float vSeed;
mat3 turn(vec3 ax, float a) {
  float c = cos(a), s = sin(a), k = 1.0 - c;
  return mat3(k*ax.x*ax.x+c, k*ax.x*ax.y+s*ax.z, k*ax.x*ax.z-s*ax.y, k*ax.x*ax.y-s*ax.z, k*ax.y*ax.y+c, k*ax.y*ax.z+s*ax.x, k*ax.x*ax.z+s*ax.y, k*ax.y*ax.z-s*ax.x, k*ax.z*ax.z+c);
}
void main() {
  float sd = iRock.w;
  mat3 R = turn(normalize(vec3(sin(sd * 7.0), cos(sd * 11.0), sin(sd * 5.0 + 1.0))), sd * 6.0 + uTime * (0.010 + 0.014 * fract(sd * 3.7)));
  vec3 q = R * (position * iStretch);
  vN = normalize(R * (normal / iStretch));
  vP = position * (1.0 + sd);
  vSeed = sd;
  vec2 c = uView.xy + iRock.xy * 0.5 * uView.zw + vec2(sin(uTime * 0.06 + sd * 9.0), cos(uTime * 0.05 + sd * 5.0)) * 3.0;
  vAt = c;
  gl_Position = toClip(c + vec2(q.x, -q.y) * iRock.z);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform float uIn;
varying vec3 vN, vP; varying vec2 vAt; varying float vSeed;
float h(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float height(vec3 p) { return vn(p * 3.0) * 0.62 + vn(p * 7.0) * 0.26 + vn(p * 16.0) * 0.07; }
void main() {
  // Relief from the noise's own slope.
  float e = 0.03, m = height(vP);
  vec3 g = vec3(height(vP + vec3(e, 0, 0)) - m, height(vP + vec3(0, e, 0)) - m, height(vP + vec3(0, 0, e)) - m) / e;
  vec3 n = normalize(vN - 0.34 * (g - dot(g, vN) * vN));
  if (n.z < 0.0) n.z *= -0.2;
  vec2 to = -normalize(vAt);
  vec3 fire = normalize(vec3(to.x, -to.y, 0.12));
  float lit = pow(max(0.0, dot(n, fire)), 1.4);
  float sky = max(0.0, dot(n, normalize(vec3(-0.35, 0.75, 0.5))));
  float rim = pow(1.0 - max(0.0, n.z), 3.0);
  float cav = smoothstep(0.25, 0.7, m);
  float near = clamp(420.0 / length(vAt), 0.35, 1.0);
  vec3 c = vec3(0.021, 0.013, 0.032) * (0.4 + cav) * (0.3 + sky * 1.6);
  c += vec3(0.62, 0.17, 0.075) * lit * (0.25 + cav) * near * 0.62;
  c += vec3(0.22, 0.045, 0.40) * rim * sky * 0.55;
  gl_FragColor = vec4(c * uIn, uIn);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.FrontSide,
};

/** x, y (share of the half window), radius, per composition: clear of the words in each. */
const PLACES: Record<SkillsMode, readonly (readonly [number, number, number])[]> = {
    wide: [
        [-0.955, -0.02, 34], [-0.60, 0.95, 44], [0.94, 0.62, 40], [0.70, 0.86, 17], [-0.985, 0.55, 26],
        [0.62, -0.72, 11], [-0.50, -0.80, 9], [0.985, -0.66, 22], [-0.93, -0.70, 14],
    ],
    split: [
        [-0.95, -0.72, 30], [-0.93, 0.80, 44], [0.20, 0.90, 26], [0.22, -0.80, 12], [-0.62, 0.93, 12],
        [-0.70, -0.88, 9], [0.24, 0.05, 9], [-0.98, 0.1, 14], [0.0, 0.96, 8],
    ],
    stacked: [
        [-0.92, -0.62, 34], [0.95, -0.12, 42], [-0.96, 0.10, 26], [0.86, -0.66, 15], [0.70, 0.16, 12],
        [-0.70, 0.17, 10], [0.2, -0.68, 8], [-0.4, 0.2, 8], [0.9, 0.2, 9],
    ],
};

export function buildRocks(count: number): THREE.InstancedBufferGeometry {
    const rnd = seeded(77);
    // A sphere struck by a few flat blows, then worn: facets with rounded edges.
    const base = new THREE.IcosahedronGeometry(1, 11);
    base.deleteAttribute("uv");
    base.deleteAttribute("normal");
    const ball = mergeVertices(base, 1e-4);
    base.dispose();
    const pos = ball.getAttribute("position");
    const cuts = Array.from({ length: 16 }, () => {
        const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
        return { v, d: 0.66 + rnd() * 0.24 };
    });
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        let r = 1;
        for (const c of cuts) {
            const k = v.dot(c.v);
            if (k > 0) {
                const t = c.d / k;
                // Smooth minimum: the edge between two blows is worn round.
                const h = Math.max(0, 0.1 - Math.abs(r - t)) / 0.1;
                r = Math.min(r, t) - h * h * 0.025;
            }
        }
        r *= 1 + 0.035 * Math.sin(v.x * 9 + v.y * 7) * Math.sin(v.z * 8 + 1.3) + 0.02 * Math.sin(v.y * 19 + v.x * 13);
        v.multiplyScalar(r);
        pos.setXYZ(i, v.x, v.y, v.z);
    }
    ball.computeVertexNormals();
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", pos);
    g.setAttribute("normal", ball.getAttribute("normal"));
    g.setIndex(ball.getIndex());
    g.setAttribute("iRock", new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4));
    const stretch = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) stretch.set([0.72 + rnd() * 0.3, 0.95 + rnd() * 0.3, 0.8 + rnd() * 0.3], i * 3);
    g.setAttribute("iStretch", new THREE.InstancedBufferAttribute(stretch, 3));
    g.instanceCount = count;
    return g;
}

export function placeRocks(g: THREE.InstancedBufferGeometry, mode: SkillsMode) {
    const a = g.getAttribute("iRock") as THREE.InstancedBufferAttribute;
    for (let i = 0; i < a.count; i++) {
        const [x, y, r] = PLACES[mode][i];
        a.setXYZW(i, x, y, mode === "stacked" ? r * 1.2 : r, (i * 0.377 + 0.13) % 1);
    }
    a.needsUpdate = true;
}
