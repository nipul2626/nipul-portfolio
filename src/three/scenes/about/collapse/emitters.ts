import * as THREE from "three";
import { COLLAPSE, ENVIRONMENT } from "@/config/about";
import { PXU } from "@/config/arrival";
import type { Quality } from "@/state/experience";
import { POINT_FRAG } from "@/three/shared/singularity/singularity";
import { GROUND_SHADE_GLSL } from "../env/ridges";
import { absorbedSince, birthAt, outsideIn, PARTICLE_GLSL, particleUniforms } from "./dissolve";

/**
 * 4B-5: emitters made from each layer's own geometry (blueprint section 9). Each emitter's points are sorted by the moment their patch
 * dissolves, with its survivors (the matter that settles on the disc) after the rest, so each frame the CPU draws only the window that is
 * born and not yet absorbed, plus the survivors born so far. Births on the GPU use the same function as the surfaces (dissolve.ts); the CPU
 * keeps a float32 mirror of it to sort and to count.
 */
function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Upper bound: the number of sorted values <= x. */
function countAtMost(sorted: Float32Array, x: number) {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (sorted[m] <= x) lo = m + 1;
        else hi = m;
    }
    return lo;
}

const EMIT_COMMON = /* glsl */ `
${PARTICLE_GLSL}
uniform float uSurvStart, uSlotBase, uPx;
attribute float aSeed;
varying vec3 vCol;
// Places one particle of this emitter: S = (design x, y, depth) where its patch stood, its birth, its surface colour and size (design px).
void emit(vec3 S, float birth, vec3 colour, float size0) {
  float isS = float(gl_VertexID) >= uSurvStart ? 1.0 : 0.0;
  float slot = isS > 0.5 ? uSlotBase + float(gl_VertexID) - uSurvStart : -1.0;
  vCol = vec3(0.0);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 0.0;
  if (uCT < birth) return;
  float heat;
  vec4 f = infall(S, birth, aSeed, isS, slot, heat);
  vCol = heated(colour, heat, slot, aSeed) * f.w;
  vec3 p = vec3((f.x - 688.0) * ${PXU.toFixed(8)} * f.z, -(f.y - 384.0) * ${PXU.toFixed(8)} * f.z, -f.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(undolly(p), 1.0);
  gl_PointSize = max(1.0, mix(size0, 1.6, heat) * uPx * S.z / f.z);
}
`;

const RIDGE_VERT = /* glsl */ `
${GROUND_SHADE_GLSL}
${EMIT_COMMON}
attribute vec3 aN;
attribute vec2 aCV;     // crest distance, depth fraction (the ridge shader's attributes)
attribute float aWin;   // strip
uniform vec2 uWins[3];
void main() {
  vec3 P = position;
  vec2 d = groundDesign(P);
  vec2 win = aWin < 0.5 ? uWins[0] : aWin < 1.5 ? uWins[1] : uWins[2];
  float birth = birthAt(vec3(d, -P.z), win, outsideIn(d));
  vec3 c = groundShade(P, normalize(aN), aCV.x, aCV.y);
  emit(vec3(d, -P.z), birth, c * 1.6 + vec3(0.02, 0.008, 0.004), 2.0);
}
`;

const ROCK_VERT = /* glsl */ `
${GROUND_SHADE_GLSL}
${EMIT_COMMON}
attribute vec3 aN;
attribute float aRockI;
uniform mat4 uRockM[4];
uniform vec2 uRockWin[4];
void main() {
  int i = int(aRockI + 0.5);
  mat4 M = i == 0 ? uRockM[0] : i == 1 ? uRockM[1] : i == 2 ? uRockM[2] : uRockM[3];
  vec2 win = i == 0 ? uRockWin[0] : i == 1 ? uRockWin[1] : i == 2 ? uRockWin[2] : uRockWin[3];
  vec3 P = (M * vec4(position, 1.0)).xyz - uDolly;
  vec3 N = normalize(mat3(M) * aN);
  vec2 d = groundDesign(P);
  float birth = birthAt(position * 60.0, win, 0.5);
  emit(vec3(d, -P.z), birth, groundShade(P, N, 0.0, 0.0) * 2.0 + vec3(0.03, 0.012, 0.004), 2.2);
}
`;

const PLANET_VERT = /* glsl */ `
${EMIT_COMMON}
uniform sampler2D uPTex;
uniform vec4 uQuad;
uniform vec2 uUvMax, uWin;
uniform vec3 uAP;
void main() {
  vec3 S = position;
  float rho = length(S.xy - uAP.xy) / uAP.z;
  float birth = birthAt(S, uWin, 1.0 - min(rho, 1.0));
  vec2 uv = vec2((S.x - uQuad.x) / uQuad.z, 1.0 - (S.y - uQuad.y) / uQuad.w);
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec3 c = textureLod(uPTex, clamp(uv, 0.0, 1.0) * uUvMax, 0.0).rgb * inside;
  emit(S, birth, c * 1.25, 2.4);
}
`;

const CLOUD_VERT = /* glsl */ `
${EMIT_COMMON}
attribute vec2 aG;      // grid place (0..1, y down)
uniform sampler2D uCloud, uLight, uBloom;
uniform vec4 uRect;
uniform vec2 uWin;
uniform float uLD, uNear, uExposure, uBloomK, uCell;
void main() {
  vec2 d = uRect.xy + aG * uRect.zw;
  vec3 S = vec3(d, uLD);
  float birth = birthAt(S, uWin, outsideIn(d));
  vec2 uv = vec2(aG.x, 1.0 - aG.y);
  vec3 l = textureLod(uCloud, uv, 0.0).rgb;
  if (uNear > 0.5) l += textureLod(uLight, uv, 0.0).rgb + textureLod(uBloom, uv, 0.0).rgb * uBloomK;
  l *= uExposure;
  float peak = max(l.r, max(l.g, l.b));
  vec3 c = l * ((1.0 - exp(-peak)) / max(peak, 1e-4));
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  emit(S, birth, c * 0.9, uCell * 1.4);
}
`;

export interface Emitter {
    name: string;
    group: THREE.Group;
    material: THREE.ShaderMaterial;
    /** Points of this emitter, and how many survive. */
    count: number;
    survivors: number;
    /** Sets this frame's draw windows; returns the live count (born, not yet absorbed; survivors born). */
    update: (t: number) => number;
    dispose: () => void;
}

interface Built {
    attrs: Record<string, { data: Float32Array; size: number }>;
    birth: Float32Array;
}

/** Orders the points (absorbed matter by birth, then survivors by birth) and makes the two draws. */
function makeEmitter(name: string, built: Built, survivors: number, slotBase: number, material: THREE.ShaderMaterial, seed: number): Emitter {
    const n = built.birth.length;
    const rand = mulberry32(seed);
    const isSurv = new Uint8Array(n);
    // An even random subset survives.
    const idx = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    for (let k = 0; k < Math.min(survivors, n); k++) isSurv[idx[k]] = 1;
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => isSurv[a] - isSurv[b] || built.birth[a] - built.birth[b]);
    const g = new THREE.BufferGeometry();
    for (const [key, { data, size }] of Object.entries(built.attrs)) {
        const out = new Float32Array(n * size);
        order.forEach((src, dst) => out.set(data.subarray(src * size, src * size + size), dst * size));
        g.setAttribute(key, new THREE.BufferAttribute(out, size));
    }
    const seeds = new Float32Array(n);
    for (let i = 0; i < n; i++) seeds[i] = rand() * 1000;
    g.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    const S = Math.min(survivors, n);
    const N = n - S;
    const nsBirth = new Float32Array(N);
    const sBirth = new Float32Array(S);
    order.forEach((src, dst) => (dst < N ? (nsBirth[dst] = built.birth[src]) : (sBirth[dst - N] = built.birth[src])));
    // Two draws of the same attributes: the window of absorbed matter, and the survivors.
    const gs = new THREE.BufferGeometry();
    for (const key of Object.keys(g.attributes)) gs.setAttribute(key, g.getAttribute(key));
    material.uniforms.uSurvStart.value = N;
    material.uniforms.uSlotBase.value = slotBase;
    const a = new THREE.Points(g, material);
    const b = new THREE.Points(gs, material);
    const group = new THREE.Group();
    group.name = `collapse-${name}`;
    for (const p of [a, b]) {
        p.frustumCulled = false;
        p.renderOrder = 30;
        group.add(p);
    }
    const margin = 0.05;
    return {
        name,
        group,
        material,
        count: n,
        survivors: S,
        update(t) {
            if (t < 0) {
                group.visible = false;
                return 0;
            }
            group.visible = true;
            const from = countAtMost(nsBirth, absorbedSince(t) - margin);
            const to = countAtMost(nsBirth, t + margin);
            g.setDrawRange(from, Math.max(0, to - from));
            const born = countAtMost(sBirth, t + margin);
            gs.setDrawRange(N, born);
            b.visible = material.uniforms.uHandoff.value < 0.5;
            const absorbed = countAtMost(nsBirth, t) - countAtMost(nsBirth, absorbedSince(t));
            return b.visible ? absorbed + countAtMost(sBirth, t) : absorbed;
        },
        dispose() {
            g.dispose();
            gs.dispose();
            material.dispose();
        },
    };
}

function emitterMaterial(vertexShader: string, extra: Record<string, THREE.IUniform>) {
    return new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: POINT_FRAG,
        uniforms: {
            ...particleUniforms,
            uSurv: { value: new THREE.Vector3() },
            uSurvStart: { value: 0 },
            uSlotBase: { value: 0 },
            uPx: { value: 1 },
            ...extra,
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
}

const W = COLLAPSE.windows;
const STRIPS = ["distant", "mid", "near"] as const;

/** The ridges: their mesh vertices, then points sampled inside their triangles, up to the tier's count. */
export function ridgeEmitter(
    ridges: { geometry: THREE.BufferGeometry; name: (typeof STRIPS)[number] }[],
    groundUniforms: Record<string, THREE.IUniform>,
    quality: Quality,
    survivors: number,
    slotBase: number,
) {
    const target = COLLAPSE.emit.ridges[quality];
    const totalVerts = ridges.reduce((s, r) => s + r.geometry.getAttribute("position").count, 0);
    const rand = mulberry32(0xc011);
    const pos: number[] = [];
    const nor: number[] = [];
    const cv: number[] = [];
    const win: number[] = [];
    const births: number[] = [];
    const push = (si: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, c: number, v: number) => {
        pos.push(x, y, z);
        nor.push(nx, ny, nz);
        cv.push(c, v);
        win.push(si);
        const depth = -z;
        const dx = 688 + x / (PXU * depth);
        const dy = 384 - y / (PXU * depth);
        births.push(birthAt(dx, dy, depth, W[ridges[si].name], outsideIn(dx, dy)));
    };
    ridges.forEach((r, si) => {
        const g = r.geometry;
        const P = g.getAttribute("position");
        const Nn = g.getAttribute("normal");
        const C = g.getAttribute("aCrest");
        const V = g.getAttribute("aV");
        const I = g.getIndex()!;
        const share = P.count / totalVerts;
        const verts = Math.min(P.count, Math.round(target * share * 0.6));
        const step = P.count / verts;
        for (let k = 0; k < verts; k++) {
            const i = Math.floor(k * step);
            push(si, P.getX(i), P.getY(i), P.getZ(i), Nn.getX(i), Nn.getY(i), Nn.getZ(i), C.getX(i), V.getX(i));
        }
        const samples = Math.round(target * share) - verts;
        const tris = I.count / 3;
        for (let k = 0; k < samples; k++) {
            const t = Math.floor(rand() * tris) * 3;
            const [a, b, c] = [I.getX(t), I.getX(t + 1), I.getX(t + 2)];
            let u = rand();
            let v = rand();
            if (u + v > 1) {
                u = 1 - u;
                v = 1 - v;
            }
            const w = 1 - u - v;
            const L = (A: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, f: "getX" | "getY" | "getZ") => A[f](a) * w + A[f](b) * u + A[f](c) * v;
            push(si, L(P, "getX"), L(P, "getY"), L(P, "getZ"), L(Nn, "getX"), L(Nn, "getY"), L(Nn, "getZ"), L(C, "getX"), L(V, "getX"));
        }
    });
    const material = emitterMaterial(RIDGE_VERT, {
        tDiff: groundUniforms.tDiff,
        tNor: groundUniforms.tNor,
        tArm: groundUniforms.tArm,
        tTerr: groundUniforms.tTerr,
        uTerrRect: groundUniforms.uTerrRect,
        uTerrSize: groundUniforms.uTerrSize,
        uTerrK: groundUniforms.uTerrK,
        uTexScale: groundUniforms.uTexScale,
        uTime: groundUniforms.uTime,
        uHaze: { value: 0.3 },
        uRock: { value: 0 },
        uPxu: { value: PXU },
        uCrackK: { value: 1 },
        uCrackPeriod: groundUniforms.uCrackPeriod,
        uWins: { value: STRIPS.map((s) => new THREE.Vector2(...W[s])) },
    });
    return makeEmitter(
        "ridges",
        {
            attrs: {
                position: { data: new Float32Array(pos), size: 3 },
                aN: { data: new Float32Array(nor), size: 3 },
                aCV: { data: new Float32Array(cv), size: 2 },
                aWin: { data: new Float32Array(win), size: 1 },
            },
            birth: new Float32Array(births),
        },
        survivors,
        slotBase,
        material,
        0x51d6,
    );
}

/** The hero rock and the asteroids: their mesh vertices, carried by their own (moving) transforms. */
export function rockEmitter(rocks: { mesh: THREE.Mesh; hero: boolean }[], groundUniforms: Record<string, THREE.IUniform>, survivors: number, slotBase: number) {
    const pos: number[] = [];
    const nor: number[] = [];
    const ri: number[] = [];
    const births: number[] = [];
    rocks.slice(0, 4).forEach((r, i) => {
        const P = r.mesh.geometry.getAttribute("position");
        const Nn = r.mesh.geometry.getAttribute("normal");
        const w = W[r.hero ? "hero" : "asteroids"];
        for (let k = 0; k < P.count; k++) {
            pos.push(P.getX(k), P.getY(k), P.getZ(k));
            nor.push(Nn.getX(k), Nn.getY(k), Nn.getZ(k));
            ri.push(i);
            births.push(birthAt(P.getX(k) * 60, P.getY(k) * 60, P.getZ(k) * 60, w, 0.5));
        }
    });
    const mats = rocks.slice(0, 4).map((r) => r.mesh.matrixWorld);
    while (mats.length < 4) mats.push(new THREE.Matrix4());
    const material = emitterMaterial(ROCK_VERT, {
        tDiff: groundUniforms.tDiff,
        tNor: groundUniforms.tNor,
        tArm: groundUniforms.tArm,
        tTerr: groundUniforms.tTerr,
        uTerrRect: groundUniforms.uTerrRect,
        uTerrSize: groundUniforms.uTerrSize,
        uTerrK: groundUniforms.uTerrK,
        uTexScale: groundUniforms.uTexScale,
        uTime: groundUniforms.uTime,
        uHaze: { value: 0.05 },
        uRock: { value: 1 },
        uPxu: { value: PXU },
        uCrackK: { value: 0.4 },
        uCrackPeriod: groundUniforms.uCrackPeriod,
        uRockM: { value: mats },
        uRockWin: { value: [0, 1, 2, 3].map((i) => new THREE.Vector2(...W[rocks[i]?.hero ? "hero" : "asteroids"])) },
    });
    return makeEmitter(
        "rocks",
        {
            attrs: {
                position: { data: new Float32Array(pos), size: 3 },
                aN: { data: new Float32Array(nor), size: 3 },
                aRockI: { data: new Float32Array(ri), size: 1 },
            },
            birth: new Float32Array(births),
        },
        survivors,
        slotBase,
        material,
        0x40c5,
    );
}

/** The planet: points on the visible part of the globe, each at the sphere's own depth; colour from the planet's own pass. */
export function planetEmitter(planet: { x: number; y: number; r: number }, view: { texture: THREE.Texture | null; quad: THREE.Vector4; uvMax: THREE.Vector2 }, quality: Quality, survivors: number, slotBase: number) {
    const n = COLLAPSE.emit.planet[quality];
    const rand = mulberry32(0x91a7);
    const a = ENVIRONMENT.area;
    const pos = new Float32Array(n * 3);
    const births = new Float32Array(n);
    const D = ENVIRONMENT.depth.planet;
    let k = 0;
    for (let guard = 0; k < n && guard < n * 50; guard++) {
        const ang = rand() * Math.PI * 2;
        const rho = Math.sqrt(rand());
        const x = planet.x + Math.cos(ang) * rho * planet.r;
        const y = planet.y + Math.sin(ang) * rho * planet.r;
        if (x < a.x || y < a.y || x > a.x + a.width || y > a.y + a.height) continue;
        const depth = D - Math.sqrt(Math.max(0, 1 - rho * rho)) * planet.r * PXU * D;
        pos.set([x, y, depth], k * 3);
        births[k] = birthAt(x, y, depth, W.planet, 1 - rho);
        k++;
    }
    const material = emitterMaterial(PLANET_VERT, {
        uPTex: { value: view.texture },
        uQuad: { value: view.quad },
        uUvMax: { value: view.uvMax },
        uAP: { value: new THREE.Vector3(planet.x, planet.y, planet.r) },
        uWin: { value: new THREE.Vector2(...W.planet) },
    });
    return makeEmitter("planet", { attrs: { position: { data: pos.subarray(0, k * 3), size: 3 } }, birth: births.subarray(0, k) }, survivors, slotBase, material, 0x9a11);
}

/** A cloud layer: a grid at the layer's depth, reading the layer's own light there. */
export function cloudEmitter(
    near: boolean,
    rig: { far: THREE.WebGLRenderTarget; near: THREE.WebGLRenderTarget; light: THREE.WebGLRenderTarget; bloom: THREE.Texture; rect: THREE.Vector4 },
    quality: Quality,
    survivors: number,
    slotBase: number,
) {
    const [gw, gh] = COLLAPSE.emit.clouds[quality];
    const n = gw * gh;
    const rand = mulberry32(near ? 0xc10d : 0xfa20);
    const grid = new Float32Array(n * 2);
    const births = new Float32Array(n);
    const depth = near ? ENVIRONMENT.depth.nearNebula : ENVIRONMENT.depth.farNebula;
    const w = W[near ? "nearClouds" : "farClouds"];
    const r = rig.rect;
    for (let j = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++) {
            const k = j * gw + i;
            const u = (i + 0.2 + 0.6 * rand()) / gw;
            const v = (j + 0.2 + 0.6 * rand()) / gh;
            grid.set([u, v], k * 2);
            const dx = r.x + u * r.z;
            const dy = r.y + v * r.w;
            births[k] = birthAt(dx, dy, depth, w, outsideIn(dx, dy));
        }
    }
    // A position attribute is needed for the draw count; the grid place is what the shader reads.
    const position = new Float32Array(n * 3);
    const material = emitterMaterial(CLOUD_VERT, {
        uCloud: { value: (near ? rig.near : rig.far).texture },
        uLight: { value: rig.light.texture },
        uBloom: { value: rig.bloom },
        uRect: { value: rig.rect },
        uWin: { value: new THREE.Vector2(...w) },
        uLD: { value: depth },
        uNear: { value: near ? 1 : 0 },
        uExposure: { value: ENVIRONMENT.exposure },
        uBloomK: { value: ENVIRONMENT.bloom },
        uCell: { value: r.z / gw },
    });
    return makeEmitter(
        near ? "near-clouds" : "far-clouds",
        { attrs: { position: { data: position, size: 3 }, aG: { data: grid, size: 2 } }, birth: births },
        survivors,
        slotBase,
        material,
        near ? 0x7e11 : 0x7e12,
    );
}
