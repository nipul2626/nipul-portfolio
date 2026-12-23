import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BELT } from "@/config/projects";
import { WORLD_IDS } from "@/config/projectWorlds";
import { seeded } from "@/three/scenes/skills/points";
import { VIEW_GLSL } from "@/three/scenes/skills/shaders";
import { SPACE_GLSL } from "./space";

/**
 * Projects: what has hard edges. The asteroid belt (three shapes, instanced), the rocks in the foreground, and the crystals of the ringed
 * world. They are drawn into their own smoothed picture with real depth, which the rig lays over the worlds.
 */

/** A sphere struck by flat blows and then worn: facets with rounded edges, coarse and fine. */
export function rockShape(seed: number, detail: number, cuts: number, rough: number): THREE.BufferGeometry {
    const rnd = seeded(seed);
    const base = new THREE.IcosahedronGeometry(1, detail);
    base.deleteAttribute("uv");
    base.deleteAttribute("normal");
    const ball = mergeVertices(base, 1e-4);
    base.dispose();
    const pos = ball.getAttribute("position") as THREE.BufferAttribute;
    const P = pos.array as Float32Array;
    const blows = Array.from({ length: cuts }, () => {
        const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
        return { x: v.x, y: v.y, z: v.z, d: cuts > 40 ? 0.78 + rnd() * 0.16 : 0.6 + rnd() * 0.32 };
    });
    // Dents, as craters are.
    const pits = Array.from({ length: Math.round(cuts * 0.6) }, () => {
        const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
        return { x: v.x, y: v.y, z: v.z, r: 0.12 + 0.3 * rnd() ** 2 };
    });
    const waves = Array.from({ length: 5 }, (_, i) => ({ x: (rnd() - 0.5) * 9 * 1.7 ** i, y: (rnd() - 0.5) * 9 * 1.7 ** i, z: (rnd() - 0.5) * 9 * 1.7 ** i, p: rnd() * 6.28, a: 0.55 ** i }));
    for (let i = 0; i < pos.count; i++) {
        const x = P[i * 3];
        const y = P[i * 3 + 1];
        const z = P[i * 3 + 2];
        let r = 1;
        for (const c of blows) {
            const k = x * c.x + y * c.y + z * c.z;
            if (k <= 0) continue;
            const t = c.d / k;
            const h = Math.max(0, 0.06 - Math.abs(r - t)) / 0.06;
            r = Math.min(r, t) - h * h * 0.015;
        }
        for (const c of pits) {
            const q = Math.sqrt(Math.max(0, 2 - 2 * (x * c.x + y * c.y + z * c.z))) / c.r;
            if (q < 1.4) r += c.r * (q < 1 ? 0.2 * (q * q - 1) : 0) + c.r * 0.05 * Math.exp(-(((q - 1) / 0.2) ** 2));
        }
        let n = 0;
        for (const w of waves) {
            const s = Math.sin(x * w.x + y * w.y + z * w.z + w.p);
            // Large rocks are seen from near: ridges, not swells.
            n += (cuts > 40 ? 0.7 - 1.5 * Math.abs(s) : s) * w.a;
        }
        r *= 1 + rough * n;
        P[i * 3] = x * r;
        P[i * 3 + 1] = y * r;
        P[i * 3 + 2] = z * r;
    }
    ball.computeVertexNormals();
    return ball;
}

export const TURN_GLSL = /* glsl */ `
mat3 turn(vec3 ax, float a) {
  float c = cos(a), s = sin(a), k = 1.0 - c;
  return mat3(k*ax.x*ax.x+c, k*ax.x*ax.y+s*ax.z, k*ax.x*ax.z-s*ax.y, k*ax.x*ax.y-s*ax.z, k*ax.y*ax.y+c, k*ax.y*ax.z+s*ax.x, k*ax.x*ax.z+s*ax.y, k*ax.y*ax.z-s*ax.x, k*ax.z*ax.z+c);
}
`;

/** Rock: the photographed stone of Arrival's floating rocks, laid on from three sides, lit by the star. */
export const ROCK_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uStone, uStoneNormal, uVeins;
uniform float uTime;
uniform vec3 uShine, uMelt;   // what the near rocks catch, and the heat in their cracks
varying vec3 vN, vP, vLocalN, vSun; varying vec4 vLook;   // light, warmth, texture scale, veins
varying mat3 vTurn;
void main() {
  vec3 w = pow(abs(vLocalN), vec3(5.0)); w /= w.x + w.y + w.z;
  vec3 p = vP * vLook.z;
  vec3 stone = texture2D(uStone, p.yz).rgb * w.x + texture2D(uStone, p.zx).rgb * w.y + texture2D(uStone, p.xy).rgb * w.z;
  vec2 nx = texture2D(uStoneNormal, p.yz).xy - 0.5, ny = texture2D(uStoneNormal, p.zx).xy - 0.5, nz = texture2D(uStoneNormal, p.xy).xy - 0.5;
  vec3 bump = vec3(0.0, nx.x, nx.y) * w.x + vec3(ny.y, 0.0, ny.x) * w.y + vec3(nz.x, nz.y, 0.0) * w.z;
  vec3 n = normalize(vN + vTurn * bump * (vLook.w > 0.0 ? 3.4 : 2.2));
  float grey = dot(stone, vec3(0.3, 0.5, 0.2));
  grey *= 0.55 + 1.5 * grey;
  vec3 ground = mix(vec3(grey), stone, 0.30) * mix(vec3(0.74, 0.56, 0.72), vec3(1.0, 0.62, 0.46), vLook.y);
  if (vLook.w > 0.0) ground = vec3(0.30, 0.215, 0.27) * (0.25 + 1.5 * grey);
  vec3 L = normalize(vSun);
  float diff = max(0.0, dot(n, L)); diff *= 0.35 + 0.95 * diff;
  float wrap = max(0.0, dot(n, L) * 0.5 + 0.5);
  float rim = pow(1.0 - max(0.0, n.z), 3.0) * smoothstep(-0.2, 0.8, dot(n.xy, normalize(L.xy)));
  vec3 c = ground * (vec3(1.0, 0.66, 0.52) * diff * 2.3 + vec3(0.060, 0.014, 0.070) * wrap + vec3(0.008, 0.005, 0.018));
  c += vec3(1.0, 0.42, 0.55) * rim * 0.20 * (0.4 + grey);
  if (vLook.w > 0.0) {
    // Near the eye they stand almost in the dark; only what is turned to the star catches it.
    c = c * 0.36 + ground * uShine * pow(diff, 2.2) * 2.6 + uShine * vec3(1.0, 0.78, 0.73) * rim * 0.16;
    // Heat in the cracks.
    float v = texture2D(uVeins, p.xy * 0.24 + vec2(0.1, 0.5)).z * w.z + texture2D(uVeins, p.yz * 0.24 + vec2(0.1, 0.5)).z * w.x + texture2D(uVeins, p.zx * 0.24 + vec2(0.1, 0.5)).z * w.y;
    v = v * v * 4.0 * (0.75 + 0.25 * sin(uTime * 0.35 + vP.x * 3.0 + vP.y * 2.0)) * vLook.w;
    c += pow(uMelt, vec3(1.0 / (0.42 + v))) * v * v * 2.6 + uMelt * vec3(1.0, 0.7, 0.8) * v * 0.12;
  }
  gl_FragColor = vec4(c * vLook.x, 1.0);
}`;

export const BELT_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
${SPACE_GLSL}
${TURN_GLSL}
attribute vec4 iPath;    // where on the belt (rad), how far out (share), how far over it (design px), radius (design px)
attribute vec4 iForm;    // stretch, seed
uniform float uTime, uRate;
uniform vec4 uBelt;      // how much of it has formed, light, coming in from (share of the belt)
varying vec3 vN, vP, vLocalN, vSun; varying vec4 vLook; varying mat3 vTurn;
void main() {
  float sd = iForm.w;
  float a = mod(iPath.x + uTime * uRate * (1.0 - 0.35 * iPath.y) + 3.14159265, 6.28318531) - 3.14159265;
  float there = smoothstep(${(BELT.from - BELT.soft).toFixed(3)}, ${(BELT.from + BELT.soft).toFixed(3)}, a) * (1.0 - smoothstep(${(BELT.to - BELT.soft).toFixed(3)}, ${(BELT.to + BELT.soft).toFixed(3)}, a));
  // It forms from its thick end toward its thin one, each rock drawn in along the path.
  float form = smoothstep(0.0, 1.0, uBelt.x * 1.9 - 0.9 * fract(sd * 7.31));
  a -= (1.0 - form) * 0.55;
  float out_ = 1.0 + iPath.y * 0.17 + (1.0 - form) * 0.35;
  vec2 e = vec2(${BELT.rx.toFixed(1)} * cos(a), ${BELT.ry.toFixed(1)} * sin(a)) * out_;
  float c = cos(${BELT.roll.toFixed(4)}), s = sin(${BELT.roll.toFixed(4)});
  vec2 at = STAR + vec2(c * e.x - s * e.y, s * e.x + c * e.y) + vec2(0.0, iPath.z + 1.6 * sin(uTime * 0.11 + sd * 40.0));
  float depth = 1.0 - 0.42 * sin(a);
  vec3 v = seenAt(at, depth);
  float r = iPath.w * (1.05 + 0.45 * sin(a)) * smoothstep(0.0, 0.7, there) * smoothstep(0.0, 0.25, form) * v.z * (1.0 - smoothstep(3.0, 6.0, v.z));
  mat3 R = turn(normalize(vec3(sin(sd * 70.0), cos(sd * 110.0), sin(sd * 50.0 + 1.0))), sd * 60.0 + uTime * (0.02 + 0.05 * fract(sd * 37.0)));
  vec3 q = R * (position * iForm.xyz);
  vLocalN = normalize(normal / iForm.xyz);
  vN = normalize(R * vLocalN);
  vP = position + sd * 9.0;
  vTurn = R;
  vec2 to = STAR - at;
  vSun = normalize(vec3(to.x, -to.y, 210.0));
  vLook = vec4(uBelt.y * (0.55 + 0.45 * smoothstep(900.0, 420.0, length(to))), fract(sd * 13.7), 0.34, 0.0);
  gl_Position = r > 0.08 ? toClip(v.xy + vec2(q.x, -q.y) * r) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_Position.z = clamp(depth - q.z * r * 0.0009, 0.0, 2.0) - 1.0;
}`,
    fragmentShader: ROCK_FRAGMENT,
    side: THREE.FrontSide,
};

/** The rocks nearest the eye: each its own place, size and turn. */
export const NEAR_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
${SPACE_GLSL}
attribute vec4 iPlace;   // centre (design px), radius, depth
attribute vec4 iTurn;    // turn about x, y, z; veins
attribute vec3 iStretch;
uniform float uTime;
uniform vec4 uBelt;
varying vec3 vN, vP, vLocalN, vSun; varying vec4 vLook; varying mat3 vTurn;
void main() {
  vec3 cs = cos(iTurn.xyz), sn = sin(iTurn.xyz);
  mat3 X = mat3(1.0, 0.0, 0.0, 0.0, cs.x, sn.x, 0.0, -sn.x, cs.x), Y = mat3(cs.y, 0.0, -sn.y, 0.0, 1.0, 0.0, sn.y, 0.0, cs.y), Z = mat3(cs.z, sn.z, 0.0, -sn.z, cs.z, 0.0, 0.0, 0.0, 1.0);
  mat3 R = Z * Y * X;
  vec3 q = R * (position * iStretch);
  vLocalN = normalize(normal / iStretch);
  vN = normalize(R * vLocalN); vP = position + iTurn.xyz; vTurn = R;
  vec2 at = iPlace.xy + vec2(sin(uTime * 0.05 + iTurn.x), cos(uTime * 0.043 + iTurn.y)) * 1.6;
  // On the way here they come into the frame from outside it, as the eye settles between them.
  at += normalize(iPlace.xy - uPivot) * uBelt.z * (260.0 + iPlace.z);
  // (On the way to Contact the eye draws back from them, too.)
  vec3 v = uBelt.w > 0.5 ? seenAt(at, iPlace.w * 6.0) : vec3(at, 1.0);
  vec2 here = at + vec2(q.x, -q.y) * iPlace.z, to = STAR - here;
  vSun = normalize(vec3(to.x, -to.y, 10.0));
  vLook = vec4(uBelt.y * 0.42, 0.45, 1.3, iTurn.w);
  gl_Position = toClip(v.xy + vec2(q.x, -q.y) * iPlace.z * v.z);
  gl_Position.z = clamp(iPlace.w - q.z * iPlace.z * 0.0006, 0.0, 2.0) - 1.0;
}`,
    fragmentShader: ROCK_FRAGMENT,
    side: THREE.FrontSide,
};

/** What a crystal looks like: `foot` and `tip` are the colours of the light held in it. */
const GEM_GLSL = /* glsl */ `
uniform sampler2D uWeave;
uniform float uTime;
varying vec3 vN; varying vec4 vGem;
vec3 gemLight(vec3 sun, vec3 foot, vec3 tip) {
  vec3 n = normalize(vN);
  if (n.z < 0.0) n = -n;
  float h = vGem.x, fres = pow(1.0 - n.z, 2.2), diff = max(0.0, dot(n, sun));
  // Light held inside: planes that shift as it turns, hotter at the foot.
  vec4 W = textureLod(uWeave, vec2(vGem.z * 0.5 + n.x * 0.35 + vGem.y, h * 0.6 + n.y * 0.4 + vGem.y * 3.0), 2.0);
  vec3 body = mix(foot, tip, smoothstep(0.05, 0.75, h)), pale = mix(tip, vec3(max(tip.r, max(tip.g, tip.b))), 0.5);
  // Each face holds the light differently: some almost dark, some clear.
  float facet = 0.5 + 0.5 * sin(floor(vGem.z * 6.0) * 2.4 + vGem.y * 37.0 + dot(n, vec3(3.1, 1.7, 2.3)));
  float inner = 0.10 + 0.55 * W.z * W.z + 0.9 * W.y * W.x;
  vec3 c = body * inner * (0.35 + 0.95 * facet) * (0.75 + 0.25 * sin(uTime * 0.3 + vGem.y * 20.0));
  c += foot * exp(-h * 5.0) * 0.30;
  c += body * diff * (0.14 + 0.42 * facet) + pale * 1.25 * pow(max(0.0, dot(reflect(-sun, n), vec3(0.0, 0.0, 1.0))), 14.0) * 1.8;
  c += tip * 1.35 * fres * 0.55;
  // Bright edges between the faces.
  float e = abs(fract(vGem.z * 6.0) - 0.5) * 2.0;
  return c + (0.5 * foot + pale * 0.9) * smoothstep(0.90, 1.0, e) * 0.55 * smoothstep(0.0, 0.2, h);
}
`;

/** Crystals: hexagonal, pointed, half clear. They stand on their world (its radii) and turn with its ground; it hides their feet. */
export const CRYSTALS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
attribute vec4 aGem;     // height along the crystal 0..1, its own number, share round it, size
uniform vec4 uPlace;
uniform mat3 uToView, uAxis;
uniform float uTurn, uGrow;
varying vec3 vN, vV; varying vec4 vGem; varying vec2 vAt;
void main() {
  float c = cos(uTurn), s = sin(uTurn);
  mat3 T = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  // They grow out of the ground, the large ones last.
  float g = smoothstep(0.0, 1.0, uGrow * 1.6 - 0.6 * aGem.y);
  vec3 foot = normalize(position) * 0.93;
  vec3 b = T * (uAxis * mix(foot, position, g));
  vV = uToView * b; vN = normalize(uToView * (T * (uAxis * normal))); vGem = aGem;
  vAt = uPlace.xy + vec2(vV.x, -vV.y) * uPlace.z;
  gl_Position = g > 0.002 && uPlace.w > 0.0 ? toClip(uPlace.xy + vec2(vV.x, -vV.y) * uPlace.z) : vec4(2.0, 2.0, 2.0, 1.0);
  gl_Position.z = clamp(-0.92 - vV.z * 0.02, -1.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform vec3 uSun;
uniform float uLit, uWake;
uniform vec3 uDeep;      // where they sink into the dark behind a platform: from, to (design px), how much
uniform vec3 uCover[${WORLD_IDS.length}];   // the worlds in front of theirs: place, radius (below 0: not in front)
varying vec3 vV; varying vec2 vAt;
${GEM_GLSL}
void main() {
  for (int i = 0; i < ${WORLD_IDS.length}; i++) if (distance(vAt, uCover[i].xy) < uCover[i].z) discard;
  float r = length(vV.xy);
  if (r < 1.0 && vV.z < sqrt(1.0 - r * r)) discard;
  // Where they leave the ground they stand in its shade.
  float out_ = smoothstep(0.985, 1.07, length(vV));
  gl_FragColor = vec4(gemLight(uSun, vec3(1.9, 0.46, 0.05), vec3(1.10, 0.15, 0.50)) * uLit * (0.22 + 0.78 * out_) * (1.0 + 0.5 * uWake), 1.0) * (1.0 - uDeep.z * smoothstep(uDeep.x, uDeep.y, vAt.y));
}`,
    side: THREE.DoubleSide,
};

/** The belt's rocks: many small, few large; `count` over three shapes. */
export function beltInstances(shape: THREE.BufferGeometry, count: number, part: number): THREE.InstancedBufferGeometry {
    const rnd = seeded(4100 + part * 17);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(Math.PI * 2 * rnd());
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", shape.getAttribute("position"));
    g.setAttribute("normal", shape.getAttribute("normal"));
    g.setIndex(shape.getIndex());
    const path = new Float32Array(count * 4);
    const form = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        // Clusters: rocks keep company, with thinner stretches between.
        const a = rnd() * Math.PI * 2;
        const lump = 0.09 * Math.sin(a * 7 + 1) + 0.05 * Math.sin(a * 17);
        const size = 1.1 + 3 * rnd() ** 2 + 20 * rnd() ** 5.4;
        path.set([a + lump, gauss() * (size > 6 ? 0.42 : 0.62), gauss() * 7, size], i * 4);
        form.set([0.7 + rnd() * 0.4, 0.8 + rnd() * 0.4, 0.7 + rnd() * 0.4, rnd()], i * 4);
    }
    g.setAttribute("iPath", new THREE.InstancedBufferAttribute(path, 4));
    g.setAttribute("iForm", new THREE.InstancedBufferAttribute(form, 4));
    g.instanceCount = count;
    return g;
}

/** The foreground, per composition: x, y, radius, depth, turns, veins, stretch. Clear of the words, and of the worlds' faces. */
const NEAR = {
    wide: [
        [-34, 742, 168, 0.2, 0.5, 0.3, 0.16, 1, 1.25, 0.66, 1], [128, 822, 150, 0.19, 1.9, 0.8, 0.34, 0.85, 1.5, 0.6, 1], [286, 850, 96, 0.18, 2.6, 1.7, 0.5, 0.7, 1.3, 0.72, 1],
        [1322, 800, 172, 0.2, 0.9, 2.2, -0.42, 0.32, 1.35, 0.72, 1], [1424, 716, 118, 0.22, 2.1, 0.4, -0.7, 0.22, 1, 0.9, 1],
    ],
    tall: [
        [452, 1112, 150, 0.2, 0.5, 0.3, 0.2, 1, 1.3, 0.7, 1], [640, 1150, 110, 0.19, 1.9, 0.8, 0.3, 0.85, 1.5, 0.6, 1], [780, 1166, 80, 0.18, 2.6, 1.7, 0.4, 0.7, 1.3, 0.7, 1],
        [1050, 1090, 150, 0.2, 0.9, 2.2, -0.5, 0.3, 1.2, 0.8, 1], [1120, 990, 70, 0.22, 2.1, 0.4, -0.7, 0.2, 1, 0.9, 1],
    ],
} as const;

export function nearInstances(shape: THREE.BufferGeometry): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", shape.getAttribute("position"));
    g.setAttribute("normal", shape.getAttribute("normal"));
    g.setIndex(shape.getIndex());
    const n = NEAR.wide.length;
    g.setAttribute("iPlace", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute("iTurn", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    g.setAttribute("iStretch", new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    g.instanceCount = n;
    return g;
}

export function placeNear(g: THREE.InstancedBufferGeometry, mode: "wide" | "tall") {
    const [place, turn, stretch] = ["iPlace", "iTurn", "iStretch"].map((k) => g.getAttribute(k) as THREE.InstancedBufferAttribute);
    NEAR[mode].forEach((v, i) => {
        place.setXYZW(i, v[0], v[1], v[2], v[3]);
        turn.setXYZW(i, v[4], v[5], v[6], v[7]);
        stretch.setXYZ(i, v[8], v[9], v[10]);
    });
    for (const a of [place, turn, stretch]) a.needsUpdate = true;
}

/** Makes crystals: `add` one (foot, the way it leans, height, radius, its own number 0..1), then `build` them all as one shape. */
function gems() {
    const pos: number[] = [];
    const nor: number[] = [];
    const gem: number[] = [];
    const up = new THREE.Vector3();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const add = (foot: THREE.Vector3, lean: THREE.Vector3, h: number, r: number, id: number) => {
        up.copy(lean).normalize();
        a.set(0.31, 0.2, 0.93).cross(up).normalize();
        b.copy(up).cross(a);
        const ring = (k: number, y: number, w: number, o: THREE.Vector3) => {
            const t = (k / 6) * Math.PI * 2 + id * 5;
            const uneven = 1 + 0.16 * Math.sin(k * 2.4 + id * 30);
            return o.copy(foot).addScaledVector(up, y).addScaledVector(a, Math.cos(t) * w * uneven).addScaledVector(b, Math.sin(t) * w * uneven);
        };
        const face = (v: THREE.Vector3[], y: number[], s: number[]) => {
            e1.copy(v[1]).sub(v[0]);
            e2.copy(v[2]).sub(v[0]);
            const n = e1.cross(e2).normalize();
            v.forEach((q, i) => {
                pos.push(q.x, q.y, q.z);
                nor.push(n.x, n.y, n.z);
                gem.push(y[i], id, s[i], h);
            });
        };
        const neck = h * 0.8;
        const slant = (k: number) => h * 0.05 * Math.sin(k * 1.9 + id * 17);
        for (let k = 0; k < 6; k++) {
            const [q0, q1, q2, q3] = p;
            ring(k, -0.1, r * 1.1, q0);
            ring(k + 1, -0.1, r * 1.1, q1);
            ring(k + 1, neck + slant((k + 1) % 6), r * 0.82, q2);
            ring(k, neck + slant(k), r * 0.82, q3);
            const s0 = k / 6;
            const s1 = (k + 1) / 6;
            face([q0, q1, q2], [0, 0, 0.8], [s0, s1, s1]);
            face([q0, q2, q3], [0, 0.8, 0.8], [s0, s1, s0]);
            const tip = q0.copy(foot).addScaledVector(up, h).addScaledVector(a, r * 0.25);
            face([q3, q2, tip], [0.8, 0.8, 1], [s0, s1, (s0 + s1) / 2]);
        }
    };
    const build = () => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(pos), 3));
        g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(nor), 3));
        g.setAttribute("aGem", new THREE.BufferAttribute(Float32Array.from(gem), 4));
        return g;
    };
    return { add, build };
}

/** The crystals of the ringed world, as they stand at rest (view frame, radii): a few great ones, a crowd of small ones, some on the far side. */
export function crystalShapes(): THREE.BufferGeometry {
    const rnd = seeded(31);
    const { add, build } = gems();
    const cluster = (dir: THREE.Vector3, spread: number, large: number, small: number, scale: number) => {
        const t1 = new THREE.Vector3(0.2, 0.9, 0.1).cross(dir).normalize();
        const t2 = dir.clone().cross(t1);
        for (let i = 0; i < large + small; i++) {
            const big = i < large;
            const an = rnd() * Math.PI * 2;
            const d = spread * (big ? 0.42 * rnd() : 0.25 + 0.95 * rnd());
            const foot = dir.clone().addScaledVector(t1, Math.cos(an) * d).addScaledVector(t2, Math.sin(an) * d * 1.5).normalize();
            const lean = foot.clone().addScaledVector(t1, Math.cos(an) * (0.25 + 0.4 * rnd())).addScaledVector(t2, Math.sin(an) * (0.25 + 0.4 * rnd()));
            const h = scale * (big ? 0.34 + 0.3 * rnd() : 0.07 + 0.15 * rnd());
            add(foot.multiplyScalar(0.985), lean, h, h * (big ? 0.16 + 0.05 * rnd() : 0.2 + 0.08 * rnd()), rnd());
        }
    };
    cluster(new THREE.Vector3(0.72, 0.52, 0.42).normalize(), 0.34, 5, 26, 1);
    cluster(new THREE.Vector3(-0.86, -0.24, 0.3).normalize(), 0.22, 1, 14, 0.62);
    cluster(new THREE.Vector3(0.88, -0.02, 0.42).normalize(), 0.2, 0, 12, 0.7);
    // And round the rest of it, so that some always stand on its edge as it turns.
    cluster(new THREE.Vector3(-0.35, 0.6, -0.72).normalize(), 0.32, 4, 22, 0.9);
    cluster(new THREE.Vector3(0.45, -0.3, -0.84).normalize(), 0.24, 2, 16, 0.7);
    cluster(new THREE.Vector3(-0.3, 0.5, 0.81).normalize(), 0.22, 2, 16, 0.55);
    return build();
}

/** What stands and lies at the foot of a showcase (config/projectStages.ts `ground`): boulders in a ridge that is highest at the sides. */
const RIDGE = [
    [-150, 712, 150, 0.6, 1.2, 0.2, 3.04, 1.5, 0.8], [18, 778, 142, 1.9, 0.8, 0.12, 2.66, 1.7, 0.56], [214, 806, 118, 2.6, 2.7, 0.1, 2.28, 1.7, 0.5], [420, 826, 104, 0.4, 0.2, -0.06, 1.71, 1.9, 0.46],
    [640, 838, 108, 3.6, 1.1, 0.05, 1.52, 2.1, 0.4], [880, 834, 108, 5.1, 2.2, -0.05, 1.52, 2, 0.44], [1110, 808, 116, 1.4, 0.5, -0.1, 2.09, 1.8, 0.52], [1312, 768, 144, 0.9, 2.2, -0.2, 2.66, 1.5, 0.62], [1486, 700, 156, 2.1, 0.4, -0.4, 3.04, 1.4, 0.8],
] as const;

export function ridgeInstances(shape: THREE.BufferGeometry): THREE.InstancedBufferGeometry {
    const g = nearInstances(shape);
    const n = RIDGE.length;
    const [place, turn, stretch] = [new Float32Array(n * 4), new Float32Array(n * 4), new Float32Array(n * 3)];
    RIDGE.forEach(([x, y, r, tx, ty, tz, veins, wide, high], i) => {
        place.set([x, y, r, 0.1 + i * 0.002], i * 4);
        turn.set([tx, ty, tz, veins], i * 4);
        stretch.set([wide, high, 1], i * 3);
    });
    g.setAttribute("iPlace", new THREE.InstancedBufferAttribute(place, 4));
    g.setAttribute("iTurn", new THREE.InstancedBufferAttribute(turn, 4));
    g.setAttribute("iStretch", new THREE.InstancedBufferAttribute(stretch, 3));
    g.instanceCount = n;
    return g;
}

/** Crystals on that ridge (design px, y up): clusters at both sides, a few lost ones between. */
export function ridgeCrystals(seed: number): THREE.BufferGeometry {
    const rnd = seeded(700 + seed);
    const { add, build } = gems();
    const cluster = (x: number, y: number, large: number, small: number, tall: number, spread: number) => {
        for (let i = 0; i < large + small; i++) {
            const big = i < large;
            const o = (big ? 0.55 : 1) * spread * (rnd() * 2 - 1);
            const h = tall * (big ? 0.62 + 0.38 * rnd() : 0.16 + 0.3 * rnd());
            add(new THREE.Vector3(x + o, -y - 0.12 * Math.abs(o) - 4, big ? 0 : 14 * rnd()), new THREE.Vector3((o / spread) * 0.55 + (rnd() - 0.5) * 0.35, 1, 0.3 * rnd()), h, h * (0.13 + 0.05 * rnd()), rnd());
        }
    };
    cluster(6, 712, 4, 12, 92, 50);
    cluster(-108, 664, 3, 8, 110, 46);
    cluster(236, 760, 2, 8, 44, 30);
    cluster(1352, 700, 4, 13, 104, 52);
    cluster(1466, 650, 3, 8, 116, 46);
    cluster(1150, 762, 2, 9, 40, 34);
    cluster(866, 800, 0, 5, 40, 24);
    return build();
}

/** The same crystals as the ringed world's, standing free: in a stage's own colours. */
export const RIDGE_CRYSTALS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
attribute vec4 aGem;
uniform vec4 uBelt;       // as for the rocks: light at y, slid out at z
uniform vec2 uPivot;
varying vec3 vN; varying vec4 vGem;
void main() {
  vN = normal; vGem = aGem;
  vec2 at = vec2(position.x, -position.y);
  at += normalize(vec2(at.x, 760.0) - uPivot) * uBelt.z * 420.0;
  gl_Position = toClip(at);
  gl_Position.z = clamp(-0.93 - position.z * 0.0004, -0.948, -0.9);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform vec4 uBelt;
uniform vec3 uFootC, uTipC;
${GEM_GLSL}
void main() { gl_FragColor = vec4(gemLight(normalize(vec3(0.2, 0.75, 0.62)), uFootC, uTipC) * uBelt.y, 1.0); }`,
    side: THREE.DoubleSide,
};
