import * as THREE from "three";
import { ABOUT_TO_SKILLS } from "@/config/aboutToSkills";
import { ABOUT_PLANET, ENVIRONMENT } from "@/config/about";
import { PXU } from "@/config/arrival";
import type { Quality } from "@/state/experience";
import { POINT_FRAG } from "@/three/shared/singularity/singularity";
import { PLANET_GRADE_GLSL } from "../env/planetGrade";
import { GROUND_SHADE_GLSL } from "../env/ridges";
import { prepared } from "../prepare/cache";
import { DRAWN_GLSL, PARTICLE_GLSL, SLOT_BASE } from "./dissolve";

/**
 * S5: the matter About's surfaces turn into: points of each layer's own geometry, at their own depth and with the surface's own colour. Where
 * a point's patch comes apart on the surface, the point leaves (dissolve.ts: the same function of place and time on both sides), so nothing
 * is copied and nothing fades. Every place is a pure function of the clock, so the buffers are built once per session (prepare/cache.ts,
 * ahead of time) and never written again.
 *
 * The Earth leaves in pieces: PIECES draws every cell of the globe as one sprite that shows exactly its own part of the picture, then
 * lifts, turns and crumbles, while its dust (PLANET) streams off along the same way.
 */
const M = ABOUT_TO_SKILLS.matter;
const S = SLOT_BASE;

export function seeded(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const EMIT = /* glsl */ `
${PARTICLE_GLSL}
uniform float uPx, uShare;
attribute float aSeed;
varying vec3 vCol;
vec3 toWorld(vec4 f) { return vec3((f.x - 688.0) * ${PXU.toFixed(8)} * f.z, -(f.y - 384.0) * ${PXU.toFixed(8)} * f.z, -f.z); }
void nowhere() { vCol = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; }
// Born, and not yet over: anything else costs nothing more.
bool alive(float birth, float slot) { return uCT >= birth && (slot >= 0.0 ? uShow > 0.0 : uCT < uCatch.z + 0.1); }
void emit(vec3 at, float birth, float slot, vec3 colour, float size0) {
  float heat, u;
  vec4 f = infall(at, birth, aSeed, slot, heat, u);
  vCol = heated(colour, heat, aSeed, f.xy) * f.w;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(undolly(toWorld(f)), 1.0);
  gl_PointSize = f.w <= 0.003 ? 0.0 : max(1.0, mix(size0, 1.5, heat) * uPx * at.z / f.z);
}
`;

const RIDGE_VERT = /* glsl */ `
${GROUND_SHADE_GLSL}
${EMIT}
attribute vec3 aN;
attribute vec2 aCV;     // crest distance, depth fraction (the ridge shader's attributes)
attribute float aWin;   // strip
uniform vec2 uWins[3];
void main() {
  vec3 P = position;
  vec2 d = groundDesign(P);
  vec2 win = aWin < 0.5 ? uWins[0] : aWin < 1.5 ? uWins[1] : uWins[2];
  float birth = birthAt(vec3(d, -P.z), win, outsideIn(d));
  float slot = slotOf(float(gl_VertexID), ${S.ridges}.0, uShare);
  nowhere();
  if (!alive(birth, slot)) return;
  vec3 c = groundShade(P, normalize(aN), aCV.x, aCV.y);
  emit(vec3(d, -P.z), birth, slot, c * 1.5 + vec3(0.03, 0.012, 0.006), 1.6 + 2.2 * pow(iHash(aSeed * 3.3), 5.0));
}
`;

const ROCK_VERT = /* glsl */ `
${GROUND_SHADE_GLSL}
${EMIT}
attribute vec3 aN;
attribute float aRockI;
uniform mat4 uRockM[4];
uniform vec2 uRockWin[4];
void main() {
  int i = int(aRockI + 0.5);
  mat4 W = i == 0 ? uRockM[0] : i == 1 ? uRockM[1] : i == 2 ? uRockM[2] : uRockM[3];
  vec2 win = i == 0 ? uRockWin[0] : i == 1 ? uRockWin[1] : i == 2 ? uRockWin[2] : uRockWin[3];
  float birth = birthAt(position * 60.0, win, 0.5);
  float slot = slotOf(float(gl_VertexID), ${S.rocks}.0, uShare);
  nowhere();
  if (!alive(birth, slot)) return;
  vec3 P = (W * vec4(position, 1.0)).xyz - uDolly;
  vec2 d = groundDesign(P);
  emit(vec3(d, -P.z), birth, slot, groundShade(P, normalize(mat3(W) * aN), 0.0, 0.0) * 1.9 + vec3(0.03, 0.012, 0.004), 2.0);
}
`;

const PLANET_COMMON = /* glsl */ `
uniform sampler2D uPTex;
uniform vec4 uQuad;      // the design rectangle the planet's picture covers now, and where it ends in its texture
uniform vec2 uUvMax, uWin;
uniform vec3 uAP;        // the globe: centre and radius
${PLANET_GRADE_GLSL}
vec3 globe(vec2 p) {
  vec2 uv = vec2((p.x - uQuad.x) / uQuad.z, 1.0 - (p.y - uQuad.y) / uQuad.w);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  return planetGrade(textureLod(uPTex, uv * uUvMax, 0.0).rgb, (p - uAP.xy) / uAP.z);
}
float globeDepth(vec2 p) {
  float rho = min(length(p - uAP.xy) / uAP.z, 1.0);
  return ${ENVIRONMENT.depth.planet.toFixed(1)} * (1.0 - sqrt(1.0 - rho * rho) * uAP.z * ${PXU.toFixed(8)});
}
`;

const PLANET_VERT = /* glsl */ `
${EMIT}
${PLANET_COMMON}
void main() {
  vec2 cell = cellOf(position.xy);
  // Dust runs off each piece as it goes, some of it a while after.
  float birth = cellBirth(cellSite(cell), uWin, uAP) + 1.5 * pow(iHash(aSeed * 8.1), 2.0);
  float slot = slotOf(float(gl_VertexID), ${S.planet}.0, uShare);
  nowhere();
  if (!alive(birth, slot)) return;
  vec3 at = vec3(position.xy, globeDepth(position.xy));
  // Blue seas and city lights are the Earth's; on its way to the fire the blue gives way first.
  vec3 c = globe(position.xy) * 1.3 + vec3(0.05, 0.022, 0.012);
  c.b = min(c.b, max(c.r * 1.25, 0.16));
  emit(at, birth, slot, c, 1.7 + 2.4 * pow(iHash(aSeed * 3.3), 4.0));
}
`;

/** One cell of the globe, as one sprite. position.xy: its lattice place. */
const PIECE_VERT = /* glsl */ `
${EMIT}
${PLANET_COMMON}
varying vec2 vCell; varying vec4 vTurn; varying vec3 vState;
void main() {
  vec2 site = cellSite(position.xy);
  float birth = cellBirth(site, uWin, uAP);
  float slot = slotOf(float(gl_VertexID), ${S.shards}.0, uShare);
  vCell = position.xy; vTurn = vec4(1.0, 0.0, 1.0, 0.0); vState = vec3(0.0);
  nowhere();
  if (uCT < birth || length(site - uAP.xy) > uAP.z + CELL) return;
  float heat, u;
  vec4 f = infall(vec3(site, globeDepth(site)), birth, aSeed, slot, heat, u);
  float whole = ${ABOUT_TO_SKILLS.shards.whole.toFixed(2)} * mix(0.6, 1.0, iHash(aSeed * 2.9));
  float left = 1.0 - smoothstep(whole * 0.45, whole, u);
  if (left <= 0.01) return;
  float age = uCT - birth, k = smoothstep(0.0, 0.9, age);
  float a = (iHash(aSeed * 4.1) - 0.5) * 2.6 * age * k, t = (0.7 + 1.5 * iHash(aSeed * 6.7)) * age * k;
  vTurn = vec4(cos(a), sin(a), cos(t), CELL * 1.9);
  vState = vec3(heat, u, left);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(undolly(toWorld(f)), 1.0);
  gl_PointSize = CELL * 1.9 * uPx * mix(1.0, 0.45, smoothstep(0.1, whole, u));
}
`;
const PIECE_FRAG = /* glsl */ `
${PARTICLE_GLSL}
${PLANET_COMMON}
varying vec2 vCell; varying vec4 vTurn; varying vec3 vState;
void main() {
  // Back from the sprite to the piece's own place on the globe: turned, and tipped about its own axis.
  vec2 q = (gl_PointCoord - 0.5) * vTurn.w;
  q = vec2(vTurn.x * q.x + vTurn.y * q.y, -vTurn.y * q.x + vTurn.x * q.y);
  float tip = max(abs(vTurn.z), 0.16);
  q.x /= tip;
  vec2 p = cellSite(vCell) + q;
  if (distance(cellOf(p), vCell) > 0.5 || length(p - uAP.xy) > uAP.z) discard;
  // It crumbles from its edge: finer and finer grains let go.
  float crumb = dHash(vec3(floor(p / 1.6), 2.0)) * 0.7 + 0.3 * dNoise(vec3(p / 6.0, 1.0));
  if (crumb > vState.z * 1.05) discard;
  vec3 c = globe(p) * (0.75 + 0.25 * tip) * step(0.0, vTurn.z) + globe(p) * 0.35 * step(vTurn.z, 0.0);
  float rim = smoothstep(CELL * 0.18, CELL * 0.62, length(q));
  c += EMBER * rim * smoothstep(0.0, 0.05, vState.y) * (0.22 + 0.9 * vState.x);
  c = mix(c, matterFire(0.5 + 0.4 * crumb) * 0.8, vState.x * 0.75);
  gl_FragColor = vec4(c, 1.0);
}
`;

const CLOUD_VERT = /* glsl */ `
${EMIT}
${DRAWN_GLSL}
attribute vec2 aG;      // place in About's area (0..1)
uniform sampler2D uCloud, uLight, uBloom;
uniform vec4 uRect, uArea;
uniform vec2 uWin;
uniform float uLD, uNear, uExposure, uBloomK, uBase;
void main() {
  vec2 d = uArea.xy + aG * uArea.zw;
  vec3 at = vec3(d, uLD);
  // (each grain a little before its place has gone dark: the light thins out while they gather speed)
  float birth = max(cloudBirth(at, uWin) - CLOUD_FADE * iHash(aSeed * 5.3), 0.4);
  float slot = slotOf(float(gl_VertexID), uBase, uShare);
  nowhere();
  if (!alive(birth, slot)) return;
  float seen;
  vec2 uv = (drawnFrom(d, uRect, seen) - uRect.xy) / uRect.zw;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return;
  uv.y = 1.0 - uv.y;
  vec3 l = textureLod(uCloud, uv, 0.0).rgb;
  if (uNear > 0.5) l += textureLod(uLight, uv, 0.0).rgb + textureLod(uBloom, uv, 0.0).rgb * uBloomK;
  l *= uExposure * min(seen, 1.0);
  float peak = max(l.r, max(l.g, l.b));
  if (peak < 0.004) return;
  vec3 c = pow(max(l * ((1.0 - exp(-peak)) / max(peak, 1e-4)), 0.0), vec3(1.0 / 2.2));
  emit(at, birth, slot, c * 0.85, 2.2 + 5.0 * iHash(aSeed * 3.3) * (0.4 + 0.6 * uNear));
  vCol *= mix(0.35, 1.0, smoothstep(0.0, 0.25, peak));
}
`;

const POINTS = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false } satisfies THREE.ShaderMaterialParameters;

/** The material options, shared with the program warm-up (prepare/programs.ts), so nothing compiles when About starts to fall. */
export const MATTER_MATERIALS: Record<"ridges" | "rocks" | "planet" | "pieces" | "clouds", THREE.ShaderMaterialParameters> = {
    ridges: { vertexShader: RIDGE_VERT, fragmentShader: POINT_FRAG, ...POINTS },
    rocks: { vertexShader: ROCK_VERT, fragmentShader: POINT_FRAG, ...POINTS },
    planet: { vertexShader: PLANET_VERT, fragmentShader: POINT_FRAG, ...POINTS },
    pieces: { vertexShader: PIECE_VERT, fragmentShader: PIECE_FRAG, transparent: true, depthWrite: false, toneMapped: false },
    clouds: { vertexShader: CLOUD_VERT, fragmentShader: POINT_FRAG, ...POINTS },
};

// ---------------------------------------------------------------- the buffers

function buffer(count: number, attrs: Record<string, [Float32Array, number]>, seed: number) {
    const g = new THREE.BufferGeometry();
    for (const [key, [data, size]] of Object.entries(attrs)) g.setAttribute(key, new THREE.BufferAttribute(data, size));
    const rand = seeded(seed);
    g.setAttribute("aSeed", new THREE.BufferAttribute(Float32Array.from({ length: count }, () => rand() * 1000), 1));
    return g;
}
const free = (g: THREE.BufferGeometry) => g.dispose();

/** Points on the ridges: their mesh's own vertices, then more inside its triangles, up to the tier's count. */
export function preparedRidgeMatter(ridges: THREE.BufferGeometry[], quality: Quality) {
    return prepared("collapse-ridges", quality, () => {
        const target = M.ridges[quality];
        const total = ridges.reduce((n, r) => n + r.getAttribute("position").count, 0);
        const rand = seeded(0xc011);
        const pos = new Float32Array(target * 3);
        const nor = new Float32Array(target * 3);
        const cv = new Float32Array(target * 2);
        const win = new Float32Array(target);
        let n = 0;
        ridges.forEach((g, strip) => {
            const P = g.getAttribute("position");
            const N = g.getAttribute("normal");
            const C = g.getAttribute("aCrest");
            const V = g.getAttribute("aV");
            const I = g.getIndex()!;
            const put = (a: number, b: number, c: number, wa: number, wb: number, wc: number) => {
                if (n >= target) return;
                pos[n * 3] = P.getX(a) * wa + P.getX(b) * wb + P.getX(c) * wc;
                pos[n * 3 + 1] = P.getY(a) * wa + P.getY(b) * wb + P.getY(c) * wc;
                pos[n * 3 + 2] = P.getZ(a) * wa + P.getZ(b) * wb + P.getZ(c) * wc;
                nor[n * 3] = N.getX(a) * wa + N.getX(b) * wb + N.getX(c) * wc;
                nor[n * 3 + 1] = N.getY(a) * wa + N.getY(b) * wb + N.getY(c) * wc;
                nor[n * 3 + 2] = N.getZ(a) * wa + N.getZ(b) * wb + N.getZ(c) * wc;
                cv[n * 2] = C.getX(a) * wa + C.getX(b) * wb + C.getX(c) * wc;
                cv[n * 2 + 1] = V.getX(a) * wa + V.getX(b) * wb + V.getX(c) * wc;
                win[n++] = strip;
            };
            const share = Math.round((target * P.count) / total);
            const verts = Math.min(P.count, Math.round(share * 0.6));
            for (let k = 0; k < verts; k++) {
                const i = Math.floor((k * P.count) / verts);
                put(i, i, i, 1, 0, 0);
            }
            const tris = I.count / 3;
            for (let k = verts; k < share; k++) {
                const t = Math.floor(rand() * tris) * 3;
                let u = rand();
                let v = rand();
                if (u + v > 1) {
                    u = 1 - u;
                    v = 1 - v;
                }
                put(I.getX(t), I.getX(t + 1), I.getX(t + 2), 1 - u - v, u, v);
            }
        });
        return buffer(n, { position: [pos.subarray(0, n * 3), 3], aN: [nor.subarray(0, n * 3), 3], aCV: [cv.subarray(0, n * 2), 2], aWin: [win.subarray(0, n), 1] }, 0x51d6);
    }, free);
}

/** The hero rock and the asteroids: their mesh vertices, carried by their own (moving) transforms. */
export function preparedRockMatter(meshes: THREE.BufferGeometry[]) {
    return prepared("collapse-rocks", "all", () => {
        const list = meshes.slice(0, 4);
        const n = list.reduce((s, g) => s + g.getAttribute("position").count, 0);
        const pos = new Float32Array(n * 3);
        const nor = new Float32Array(n * 3);
        const which = new Float32Array(n);
        let k = 0;
        list.forEach((g, i) => {
            const P = g.getAttribute("position");
            const N = g.getAttribute("normal");
            for (let j = 0; j < P.count; j++, k++) {
                pos.set([P.getX(j), P.getY(j), P.getZ(j)], k * 3);
                nor.set([N.getX(j), N.getY(j), N.getZ(j)], k * 3);
                which[k] = i;
            }
        });
        return buffer(n, { position: [pos, 3], aN: [nor, 3], aRockI: [which, 1] }, 0x40c5);
    }, free);
}

/** The visible part of the globe in About's design px. */
const onGlobe = (x: number, y: number, margin: number) => {
    const A = ABOUT_PLANET.about;
    const E = ENVIRONMENT.area;
    return Math.hypot(x - A.x, y - A.y) <= A.r + margin && x > E.x && y > E.y && x < E.x + E.width && y < E.y + E.height;
};

/** The Earth's dust: points over the part of the globe a window can show. */
export function preparedPlanetMatter(quality: Quality) {
    return prepared("collapse-planet", quality, () => {
        const n = M.planet[quality];
        const rand = seeded(0x91a7);
        const A = ABOUT_PLANET.about;
        const pos = new Float32Array(n * 3);
        let k = 0;
        for (let guard = 0; k < n && guard < n * 60; guard++) {
            const x = A.x + (rand() * 2 - 1) * A.r;
            const y = A.y + (rand() * 2 - 1) * A.r;
            if (onGlobe(x, y, -1)) pos.set([x, y, 0], k++ * 3);
        }
        return buffer(k, { position: [pos.subarray(0, k * 3), 3] }, 0x9a11);
    }, free);
}

/** The Earth's pieces: one point for every cell of the lattice that touches the visible globe. */
export function preparedPieces() {
    return prepared("collapse-pieces", "all", () => {
        const c = ABOUT_TO_SKILLS.shards.size;
        const E = ENVIRONMENT.area;
        const out: number[] = [];
        for (let j = Math.floor(E.y / c); j <= Math.ceil((E.y + E.height) / c); j++) {
            for (let i = Math.floor(E.x / c); i <= Math.ceil((E.x + E.width) / c); i++) if (onGlobe((i + 0.5) * c, (j + 0.5) * c, c * 1.5)) out.push(i, j, 0);
        }
        return buffer(out.length / 3, { position: [Float32Array.from(out), 3] }, 0x9a12);
    }, free);
}

/** The clouds' matter: a jittered grid over About's area; each point reads the layer's own light where it stands. */
export function preparedCloudMatter(quality: Quality) {
    return prepared("collapse-clouds", quality, () => {
        const [w, h] = M.clouds[quality];
        const n = w * h;
        const rand = seeded(0xc10d);
        const grid = new Float32Array(n * 2);
        for (let k = 0; k < n; k++) grid.set([((k % w) + rand()) / w, (Math.floor(k / w) + rand()) / h], k * 2);
        // (three.js needs a position for the draw count; the grid place is what the shader reads.)
        return buffer(n, { position: [new Float32Array(n * 3), 3], aG: [grid, 2] }, 0x7e11);
    }, free);
}
