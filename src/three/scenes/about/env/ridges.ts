import * as THREE from "three";
import { DISSOLVE_GLSL, SURFACE_EDGE_GLSL } from "../collapse/dissolve";
import { ENVIRONMENT, RIDGES } from "@/config/about";
import { PXU, designToWorld } from "@/config/arrival";
import { prepared } from "../prepare/cache";

/** Seeded 2D value noise (smooth), 0..1. */
function makeNoise(seed: number) {
    const hash = (x: number, y: number) => {
        let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    return (x: number, y: number) => {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const fx = x - xi;
        const fy = y - yi;
        const sx = fx * fx * (3 - 2 * fx);
        const sy = fy * fy * (3 - 2 * fy);
        const a = hash(xi, yi);
        const b = hash(xi + 1, yi);
        const c = hash(xi, yi + 1);
        const d = hash(xi + 1, yi + 1);
        return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
}

/** Ridged multifractal: sharp crests where the noise crosses its middle, each octave weighted by the one before. */
function ridged(n: (x: number, y: number) => number, x: number, y: number, octaves: number) {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let weight = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
        let r = 1 - Math.abs(2 * n(x * freq + i * 17.3, y * freq + i * 9.1) - 1);
        r *= r;
        r *= weight;
        weight = Math.min(1, r * 2);
        sum += r * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2.03;
    }
    return sum / norm;
}

/** The crest profile at design x: a smooth curve through the traced points. */
function profile(points: readonly (readonly [number, number])[]) {
    const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const samples = curve.getSpacedPoints(512);
    return (x: number) => {
        let i = 0;
        while (i < samples.length - 2 && samples[i + 1].x < x) i++;
        const a = samples[i];
        const b = samples[i + 1];
        const t = b.x === a.x ? 0 : THREE.MathUtils.clamp((x - a.x) / (b.x - a.x), 0, 1);
        return a.y + (b.y - a.y) * t;
    };
}

export type Tier = "high" | "medium" | "low";

/** A mountain of a strip's silhouette: apex x, height (design px), left and right half-widths at the base line, side sharpness. */
interface Peak {
    x: number;
    h: number;
    wl: number;
    wr: number;
    e: number;
}

/** Piecewise-linear envelope through [x, k] points. */
function envelope(points: readonly (readonly [number, number])[], x: number) {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
        if (x <= points[i][0]) {
            const [x0, k0] = points[i - 1];
            const [x1, k1] = points[i];
            return k0 + ((k1 - k0) * (x - x0)) / (x1 - x0);
        }
    }
    return points[points.length - 1][1];
}

/**
 * Refinement 2: the strip's mountains. Apexes spread irregularly across the width (stratified, jittered), heights from a power law (many
 * small, a few dominant), asymmetric sides with concave flanks, so the silhouette is a range of distinct sharp peaks, never a repeated
 * sawtooth. Heights follow the strip's envelope: high on the left, low under the content column and toward the planet.
 */
function peaksOf(index: number): Peak[] {
    const P = RIDGES.peaks[index];
    const area = ENVIRONMENT.area;
    let a = (0x9e37 + index * 7919) >>> 0;
    const rand = () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const out: Peak[] = [];
    for (let i = 0; i < P.count; i++) {
        const x = area.x + ((i + 0.5 + (rand() - 0.5) * 0.9) * area.width) / P.count;
        const h = (P.height[0] + (P.height[1] - P.height[0]) * Math.pow(rand(), 1.8)) * envelope(P.envelope, x);
        const w = h * (P.spread[0] + (P.spread[1] - P.spread[0]) * rand()) + 10;
        out.push({ x, h, wl: w * (0.65 + 0.7 * rand()), wr: w * (0.65 + 0.7 * rand()), e: 1.25 + 0.7 * rand() });
    }
    return out;
}

/** The silhouette height of the strip's mountains at design x (design px above the base line). */
function peakHeight(peaks: Peak[], x: number) {
    let best = 0;
    for (const p of peaks) {
        const w = x < p.x ? p.wl : p.wr;
        const t = Math.abs(x - p.x) / w;
        if (t < 1) best = Math.max(best, p.h * Math.pow(1 - t, p.e));
    }
    return best;
}

/**
 * Relief (design px toward the camera) of the mountains' bodies at (x, y): each peak is a pyramid whose spine runs from the apex down the
 * slope and widens as it goes, so its two flanks face left and right and the side lights split them into lit and shadowed planes.
 */
function peakRelief(peaks: Peak[], base: number, x: number, y: number) {
    let best = 0;
    for (const p of peaks) {
        const apex = base - p.h;
        const dy = y - apex;
        if (dy <= 0) continue;
        const w = (x < p.x ? p.wl : p.wr) * (1 + (0.6 * dy) / Math.max(p.h, 8));
        const t = Math.abs(x - p.x) / w;
        if (t >= 1) continue;
        const fall = 1 - THREE.MathUtils.smoothstep(dy, p.h * 1.5, p.h * 3.5);
        best = Math.max(best, p.h * 0.9 * Math.pow(1 - t, 1.25) * fall * Math.min(1, dy / 6));
    }
    return best;
}

/**
 * One ridge strip (blueprint section 5; refinement 2): a heightfield facing the camera, from its crest down below the drawn area. Every
 * vertex is placed with designToWorld, so the silhouette is exactly the crest at any screen size, while the depth varies with the relief:
 * the mountains' pyramids, ridged spurs and rock masses, gullies, strata ledges, and the lower slopes leaning toward the camera, so the
 * surface has true parallax and shading.
 * Attributes: `aCrest` = design px below the crest line (for the cracks), `aV` = 0 at the crest to 1 at the bottom, `aShade` = baked
 * (cavity, left shadow, right shadow).
 */
export function ridgeGeometry(index: number, tier: Tier) {
    const strip = RIDGES.strips[index];
    const [cols, rows] = strip.grid[tier];
    const area = ENVIRONMENT.area;
    const crestAt = profile(strip.crest);
    const n = makeNoise(0x51d + index * 101);
    const depth = strip.depth;
    const pos = new Float32Array(cols * rows * 3);
    const crest = new Float32Array(cols * rows);
    const vv = new Float32Array(cols * rows);
    const top = new Float32Array(cols);
    const baseY = new Float32Array(cols);
    const n2 = makeNoise(0x7a3 + index * 37);
    const peaks = peaksOf(index);
    for (let i = 0; i < cols; i++) {
        const x = area.x + (i / (cols - 1)) * area.width;
        baseY[i] = crestAt(x);
        // The mountains, then broken rocky detail scaled by how high the rock stands there (rough on the peaks, calmer in the valleys):
        // small knuckles, occasional spires, flat-topped shoulders that end in short drops.
        const ph = peakHeight(peaks, x);
        const k = 0.35 + 0.65 * Math.min(1, ph / 40);
        const jag = strip.rough * 0.55 * (ridged(n, x * 0.03, 3.7, 4) - 0.3) * k;
        const knuckles = strip.rough * 0.4 * (ridged(n2, x * 0.07, 1.3, 3) - 0.35) * k;
        const spire = strip.rough * 0.9 * Math.pow(ridged(n2, x * 0.021, 7.9, 2), 5) * k;
        const shelf = strip.rough * 0.45 * (THREE.MathUtils.smoothstep(n2(x * 0.008, 4.4), 0.45, 0.55) - 0.5);
        top[i] = baseY[i] - ph - jag - knuckles - spire - shelf;
        // Keep clear of the content column (a soft maximum, so the crest flattens smoothly instead of being cut).
        const c = RIDGES.clear;
        const inside = THREE.MathUtils.smoothstep(x, c.x0 - 80, c.x0) * (1 - THREE.MathUtils.smoothstep(x, c.x1, c.x1 + 80));
        const floor = c.y * inside + -1e4 * (1 - inside);
        const kk = 8;
        top[i] = top[i] > floor ? top[i] + kk * Math.log1p(Math.exp((floor - top[i]) / kk)) : floor + kk * Math.log1p(Math.exp((top[i] - floor) / kk));
    }
    // Relief toward the camera (design px), kept for the shading bake below.
    const R = new Float32Array(cols * rows);
    const strata = RIDGES.strata;
    for (let j = 0; j < rows; j++) {
        const v = j / (rows - 1);
        const ve = Math.pow(v, 1.7); // rows bunch up near the crest, where the detail is
        for (let i = 0; i < cols; i++) {
            const x = area.x + (i / (cols - 1)) * area.width;
            const y = top[i] + (RIDGES.bottom - top[i]) * ve;
            // Relief, in design px of depth: ridged spurs running down the slopes, and the lower slope leaning toward the camera.
            let relief = ridged(n, x * 0.009, y * 0.016 + 11, 5) * 36 + ridged(n, x * 0.03, y * 0.05 + 3, 3) * 12;
            // refinement 2: the mountains' own bodies (pyramids under each peak)
            relief += peakRelief(peaks, baseY[i], x, y) * RIDGES.peakRelief;
            // 4B-R3: big rock masses (buttresses and boulders tens of px across), so the light finds whole lit and shadowed faces
            relief += ridged(n2, x * 0.0045 + 3.3, y * 0.007 + 5.1, 3) * RIDGES.masses[index];
            // 4B-R3: gullies cut down the slopes, and strata: the slope steps forward in ledges (flat faces, then a lip that catches the
            // light), their lines tilted and broken by noise, as in Arrival's terrain.
            relief -= Math.pow(ridged(n2, x * 0.026 + y * 0.004, 2.1, 2), 3) * 16 * Math.min(1, ve * 4);
            const warp = (n2(x * 0.006, y * 0.004 + 2.2) - 0.5) * strata.warp + x * strata.tilt[index];
            const k0 = (y + warp) / strata.period[index];
            const step = Math.floor(k0) + THREE.MathUtils.smoothstep(k0 - Math.floor(k0), 0.72, 1.0);
            const ledges = (step - k0) * strata.depth[index] * THREE.MathUtils.smoothstep(n2(x * 0.004, Math.floor(k0) * 0.7), 0.25, 0.6);
            const lean = ve * 120 + ledges * Math.min(1, ve * 6);
            const d = depth - (relief + lean) * PXU * depth * 0.9;
            const [wx, wy, wz] = designToWorld(x, y, d);
            const k = j * cols + i;
            pos.set([wx, wy, wz], k * 3);
            crest[k] = y - top[i];
            vv[k] = v;
            R[k] = relief + lean;
        }
    }
    // 4B-R3: shading baked once from the relief: cavities (darker where the rock is lower than around it) and the shadows the rock casts
    // across itself for the light from the left (the horizon glow) and from the right (the planet and the cool expanse).
    const shade = new Float32Array(cols * rows * 3);
    const dx = area.width / (cols - 1);
    const tanL = RIDGES.shadow.tan;
    const reach = Math.ceil(RIDGES.shadow.reach / dx);
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const k = j * cols + i;
            const r0 = R[k];
            let sum = 0;
            let cnt = 0;
            for (let b = -2; b <= 2; b++) {
                for (let a = -3; a <= 3; a++) {
                    const jj = Math.min(rows - 1, Math.max(0, j + b));
                    const ii = Math.min(cols - 1, Math.max(0, i + a));
                    sum += R[jj * cols + ii];
                    cnt++;
                }
            }
            const cavity = THREE.MathUtils.clamp(1 - (sum / cnt - r0) / 10, 0.25, 1);
            let left = 0;
            let right = 0;
            for (let a = 1; a <= reach; a++) {
                if (i - a >= 0) left = Math.max(left, R[k - a] - r0 - a * dx * tanL);
                if (i + a < cols) right = Math.max(right, R[k + a] - r0 - a * dx * tanL);
            }
            shade[k * 3] = cavity;
            shade[k * 3 + 1] = 1 - THREE.MathUtils.smoothstep(left, 0, 7);
            shade[k * 3 + 2] = 1 - THREE.MathUtils.smoothstep(right, 0, 7);
        }
    }
    const index32: number[] = [];
    for (let j = 0; j < rows - 1; j++) {
        for (let i = 0; i < cols - 1; i++) {
            const a = j * cols + i;
            const b = a + 1;
            const c = a + cols;
            const d = c + 1;
            index32.push(a, c, b, b, c, d);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aCrest", new THREE.BufferAttribute(crest, 1));
    g.setAttribute("aV", new THREE.BufferAttribute(vv, 1));
    g.setAttribute("aShade", new THREE.BufferAttribute(shade, 3));
    g.setIndex(index32);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
}

/** Triangles in all strips at a tier (blueprint: 108,544 at high; 4B-R3: 120,832 with the finer distant crest). */
export function ridgeTriangles(tier: Tier) {
    return RIDGES.strips.reduce((s, st) => s + 2 * (st.grid[tier][0] - 1) * (st.grid[tier][1] - 1), 0);
}

/**
 * The ground's surfaces (blueprint section 5; refinement 4B-R3 for the ridges).
 *
 * Rocks (the hero rock and the asteroids, uRock = 1) keep their approved shading exactly: `rockShade` is unchanged.
 *
 * Ridges: Arrival's own rock scans (colour, normal and AO/roughness maps, loaded once and shared, read only) projected from three directions
 * at two scales, with Arrival's baked terrain picture as the rock's structure; the relief's mountains, strata, gullies and cavities, and the
 * shadows it casts across itself, baked per vertex (aShade). Refinement 2: lit only by the warm nebula around it (the fire behind the left
 * rocks as a raking key that falls in pools, magenta from above the portrait, crimson from the upper right, the planet's orange limb from
 * behind on the right), so whole faces catch strong light while others stay dark; edges glow only where the rock itself turns toward a
 * light behind it (no drawn outline). Faint heat in the crevices. Haze by depth in the nebula's dark crimson, plum and wine.
 */
export const GROUND_VERTEX = /* glsl */ `
attribute float aCrest, aV;
attribute vec3 aShade;
varying vec3 vP, vN, vO, vShade; varying float vCrest, vV;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vO=position;
  vCrest=aCrest; vV=aV; vShade=aShade;
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;
/**
 * The ground's shading as a function, shared by its surfaces and (4B-5) by the particles they become, so a particle looks like the patch of
 * rock it replaces. P is the world position before the collapse's push, N the world normal; `shade` the baked (cavity, left shadow, right
 * shadow), 1 where unknown.
 */
export const GROUND_SHADE_GLSL = /* glsl */ `
uniform sampler2D tDiff, tNor, tArm; uniform float uTexScale, uTime, uHaze, uRock, uPxu, uCrackK;
// 4B-R3: Arrival's baked terrain picture, read only: its rock (strata, cliffs, fissures) is the ridges' surface detail.
uniform sampler2D tTerr; uniform vec4 uTerrRect; uniform vec2 uTerrSize; uniform float uTerrK;
uniform vec2 uCrackPeriod;
float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
vec3 triS(vec3 p, vec3 w){ return texture2D(tDiff,p.zy).rgb*w.x+texture2D(tDiff,p.xz).rgb*w.y+texture2D(tDiff,p.xy).rgb*w.z; }
vec3 triT(sampler2D t, vec3 p, vec3 w){ return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xz).rgb*w.y+texture2D(t,p.xy).rgb*w.z; }
vec2 groundDesign(vec3 P){ float depth=-P.z; return vec2(688.+P.x/(uPxu*depth), 384.-P.y/(uPxu*depth)); }
// The approved rock shading (hero rock and asteroids), unchanged.
vec3 rockShade(vec3 P, vec3 N, float crestD, float vV){
  float depth=-P.z;
  vec2 d=groundDesign(P);      // design px
  vec3 wt=pow(abs(N),vec3(4.)); wt/=(wt.x+wt.y+wt.z);
  vec3 tp=P/uTexScale;
  vec3 scan=mix(triS(tp,wt), triS(tp*2.7+vec3(3.1,7.7,1.3),wt), 0.4);
  float lum=dot(scan,vec3(0.3,0.59,0.11));
  vec3 alb=mix(vec3(0.004,0.0035,0.0045), vec3(0.026,0.02,0.022), smoothstep(0.05,0.55,lum));
  // three lights (directions toward the light, in view space; the camera does not turn)
  vec3 L1=normalize(vec3(-0.85,0.30,-0.45)), L2=normalize(vec3(0.80,0.25,-0.50)), L3=normalize(vec3(0.0,1.0,0.25));
  float left=1.-smoothstep(150.,900.,d.x), right=smoothstep(700.,1300.,d.x);
  vec3 c1=vec3(1.0,0.40,0.12)*(0.35+1.25*left), c2=vec3(1.0,0.46,0.16)*(0.30+1.10*right), c3=vec3(0.22,0.12,0.40)*0.35;
  float w1=max(dot(N,L1),0.), w2=max(dot(N,L2),0.), w3=max(dot(N,L3)*0.5+0.5,0.);
  vec3 col=alb*(c1*w1*1.4+c2*w2*1.4+c3*w3+vec3(0.01,0.008,0.015));
  // crests catch the light by height and slope
  if(uRock<0.5){
    float crest=exp(-crestD/3.2)+0.14*exp(-crestD/14.);
    float slope=1.-abs(N.y);
    vec3 cc=mix(vec3(1.0,0.48,0.16), vec3(1.0,0.36,0.10), right);
    col*=mix(1.,0.2,smoothstep(0.03,0.5,vV));
    col+=cc*crest*(0.25+0.6*max(left,right))*(0.6+0.4*slope)*mix(1.0,0.35,uHaze)*(0.5+0.5*lum);
  } else {
    // rocks: dark, with an orange edge only on the side facing the nearer glow
    float rim=pow(1.-max(N.z,0.),4.0)*max(max(dot(N,L1),0.)*left, max(dot(N,L2),0.)*right);
    col+=vec3(1.0,0.42,0.12)*rim*0.35;
  }
  // glowing cracks: thresholded ridged noise, short fissures just under the crests, each stretch of ridge pulsing on its own
  // 9 to 17 s cycle (70 to 100%)
  vec2 cp=d*0.034;
  float r1=1.-abs(2.*vn(cp)-1.);
  float line=smoothstep(0.972,0.995,r1);
  float cell=h2(vec2(floor(d.x/120.),3.));
  float per=mix(uCrackPeriod.x,uCrackPeriod.y,cell);
  float pulse=0.85+0.15*sin(6.2832*uTime/per+cell*40.);
  float zone=(uRock<0.5? smoothstep(3.,8.,crestD)*(1.-smoothstep(14.,30.,crestD)) : 0.0)*smoothstep(0.4,0.7,vn(vec2(d.x*0.008,1.7)));
  col+=vec3(1.0,0.34,0.06)*line*zone*pulse*uCrackK;
  // the crest light itself breathes with the same cycle
  if(uRock<0.5) col*=mix(1.,pulse,exp(-crestD/4.));
  // haze by depth: crimson low, violet toward the planet
  vec3 fogC=mix(vec3(0.016,0.003,0.006), vec3(0.012,0.005,0.022), smoothstep(800.,1300.,d.x));
  col=mix(col, fogC, uHaze*(0.55+0.45*(1.-vV)));
  return pow(max(col,0.),vec3(1./2.2));
}
// Whiteout-blended triplanar normal map (Arrival's rockMaterial pattern).
vec3 triN(vec3 p, vec3 N0, vec3 wt, float k){
  vec3 tx=texture2D(tNor,p.zy).xyz*2.-1., ty=texture2D(tNor,p.xz).xyz*2.-1., tz=texture2D(tNor,p.xy).xyz*2.-1.;
  tx=vec3(tx.xy*k+N0.zy, abs(tx.z)*N0.x); ty=vec3(ty.xy*k+N0.xz, abs(ty.z)*N0.y); tz=vec3(tz.xy*k+N0.xy, abs(tz.z)*N0.z);
  return normalize(tx.zyx*wt.x+ty.xzy*wt.y+tz.xyz*wt.z);
}
// The rock of Arrival's terrain picture at design point d: mirrored tiles of its rocky part (uTerrRect, in uv), uTerrK picture px per
// design px, the tiling warped so it never repeats visibly. Linear light.
vec3 terrainRock(vec2 d){
  vec2 w=d+40.*vec2(vn(d*0.0031+1.7)-0.5, vn(d*0.0029+8.3)-0.5);
  vec2 span=(uTerrRect.zw-uTerrRect.xy)*uTerrSize;
  vec2 q=w*uTerrK/span;
  q=1.-abs(mod(q,2.)-1.);                     // mirrored
  vec2 uv=uTerrRect.xy+q*(uTerrRect.zw-uTerrRect.xy);
  return pow(texture2D(tTerr,uv).rgb,vec3(2.2));
}
float terrainLum(vec2 d){ return dot(terrainRock(d),vec3(0.3,0.59,0.11)); }
// bump: the gradient of the rock picture's brightness per design px (from the fragment shader; 0 where there are no derivatives)
vec3 ridgeShadeB(vec3 P, vec3 N0, float crestD, float vV, vec3 shade, vec2 bump){
  vec2 d=groundDesign(P);
  float depth=-P.z;
  float far=uHaze;                               // 0.12 near, 0.34 mid, 0.62 distant
  vec3 wt=pow(abs(N0),vec3(4.)); wt/=(wt.x+wt.y+wt.z);
  vec3 pA=P/uTexScale, pB=P/(uTexScale*0.3)+vec3(3.1,7.7,1.3);
  // surface detail fades with distance (the far strips stay calm, not noisy)
  float detail=mix(1.0,0.6,far);
  vec3 N=normalize(mix(triN(pA,N0,wt,0.8*detail), triN(pB,N0,wt,0.8*detail), 0.5));
  // the rock picture's relief: brighter is nearer the light in Arrival's render, so its gradient tilts the normal
  N=normalize(N-vec3(bump*detail,0.));
  vec3 scan=mix(triS(pA,wt), triS(pB,wt), 0.5);
  vec3 arm=mix(triT(tArm,pA,wt), triT(tArm,pB,wt), 0.4);
  float lum=dot(scan,vec3(0.3,0.59,0.11));
  // material: dark basalt and a warmer, iron-red weathered stone, banded with the strata and broken by noise; whole faces differ
  float band=vn(vec2(d.x*0.004, d.y*0.09+vn(d*0.01)*3.));
  vec3 stone=mix(vec3(0.08,0.066,0.064), vec3(0.15,0.105,0.085), smoothstep(0.35,0.75,band));
  float kind=smoothstep(0.35,0.7,vn(d*0.006+vec2(5.3,1.1)));
  stone*=mix(vec3(0.92,0.9,0.92), vec3(1.12,0.9,0.76), kind);
  vec3 rock=terrainRock(d);
  float rl=dot(rock,vec3(0.3,0.59,0.11));
  // Arrival's rock gives the structure and its hue; the scans add grain
  vec3 alb=stone*(0.25+1.5*lum)*(0.35+6.0*rl)+rock*0.6;
  float up=smoothstep(0.35,0.85,N.y);
  alb=mix(alb, vec3(0.16,0.12,0.11)*(0.7+0.6*lum), up*0.3*(1.-far));
  float ao=mix(1.,arm.r,0.8)*mix(1.0,shade.x,0.85);
  float rough=clamp(0.5+arm.g*0.5,0.45,1.0);
  // Refinement 2: lit by the nebula around it, all warm: the fire low behind the left rocks (the key: amber and molten orange, from the
  // upper left and in front, so the faces turned toward it blaze and the others fall dark), magenta and violet from above the portrait, crimson and raspberry from the upper right, and the
  // planet's orange limb low behind on the right. The key falls in pools along the ranges, so some stretches catch strong light and
  // others stay dark, as in the reference.
  float left=1.-smoothstep(150.,900.,d.x), mid=smoothstep(150.,450.,d.x)*(1.-smoothstep(650.,1050.,d.x)), right=smoothstep(800.,1300.,d.x);
  float planet=smoothstep(1050.,1450.,d.x);
  float pool=smoothstep(0.32,0.72,vn(vec2(d.x*0.0045+3.1, 1.7)))*0.85+0.15;
  float pool2=smoothstep(0.4,0.75,vn(vec2(d.x*0.006+8.3, 4.1)));
  vec3 V=vec3(0.,0.,1.);
  vec3 L1=normalize(vec3(-0.75,0.4,0.5)), L2=normalize(vec3(-0.1,0.9,0.15)), L3=normalize(vec3(0.7,0.45,0.45)), L4=normalize(vec3(0.9,0.12,-0.3));
  vec3 c1=vec3(1.0,0.42,0.1)*(0.04+3.4*left*pool);
  vec3 c2=vec3(1.0,0.34,0.16)*(0.03+1.8*(0.35+0.65*mid)*pool2);
  vec3 c3=vec3(0.9,0.2,0.16)*(0.03+0.9*right*pool);
  vec3 c4=vec3(1.0,0.42,0.14)*2.8*planet;
  // hard falloffs: only the faces turned toward a light catch it, the rest stay in deep shadow; the light from above finds the tops of
  // the ridges and ledges only
  float w1=pow(max(dot(N,L1),0.),2.6)*shade.y, w2=pow(max(dot(N,L2),0.),5.), w3=pow(max(dot(N,L3),0.),2.5)*shade.z, w4=pow(max(dot(N,L4),0.),2.)*shade.z;
  // sky (dark plum above, almost nothing below) and the faintest fill from the viewer's side, so faces toward us are dark but legible
  vec3 sky=mix(vec3(0.003,0.002,0.003), vec3(0.03,0.016,0.028), N.y*0.5+0.5);
  vec3 diffuse=c1*w1+c2*w2+c3*w3+c4*w4;
  vec3 col=alb*(diffuse*ao+sky*ao+vec3(0.01,0.007,0.009)*ao);
  // ledge lips and the tops of the strata catch the dim sky
  col+=alb*smoothstep(0.7,0.95,N.y)*vec3(0.08,0.05,0.06)*ao*(1.-far);
  // a little sheen where the rock is smoother, toward the strongest lights
  float gloss=pow(2./rough-1.,2.)*4.;
  vec3 H1=normalize(L1+V), H4=normalize(L4+V);
  col+=(c1*pow(max(dot(N,H1),0.),gloss)*shade.y+c4*pow(max(dot(N,H4),0.),gloss)*shade.z)*0.05*(1.-rough)*ao;
  // faces turned away from us toward a light behind them glow at their edges (the rim follows the rock's own form, never a drawn line)
  float rimF=pow(1.-max(N.z,0.),2.5)*smoothstep(0.3,0.7,lum+0.25*vn(d*0.07));
  col+=alb*(c1*max(dot(N,L1),0.)*shade.y+c4*max(dot(N,L4),0.)*shade.z)*rimF*1.2*(1.-far*0.5);
  // the lower slopes fall into shadow (the content and the page's bottom stay calm); the foreground stays darkest
  col*=mix(1.,0.25,smoothstep(25.,200.,crestD)*smoothstep(0.02,0.3,vV));
  // faint glowing cracks: heat in the rock's own crevices (the baked cavities of its gullies and ledges), in short broken pieces, each
  // stretch pulsing on its own 9 to 17 s cycle; never a drawn line
  float cell=h2(vec2(floor(d.x/120.),3.));
  float per=mix(uCrackPeriod.x,uCrackPeriod.y,cell);
  float pulse=0.8+0.2*sin(6.2832*uTime/per+cell*40.);
  float crevice=pow(1.-smoothstep(0.35,0.85,shade.x),2.)*(1.-smoothstep(0.3,0.7,arm.r));
  float pieces=smoothstep(0.55,0.75,vn(d*0.03+7.7))*smoothstep(0.4,0.7,vn(vec2(d.x*0.008,1.7)));
  float zone=smoothstep(4.,12.,crestD)*(1.-smoothstep(60.,140.,crestD))*(1.-far);
  col+=vec3(1.0,0.24,0.04)*crevice*pieces*zone*pulse*uCrackK*0.3*(0.3+0.7*left);
  // aerial perspective in the nebula's own dark colours (crimson low on the left, plum in the middle, a warm wine toward the planet): the
  // far ranges are softer and lighter than the near rock, never lavender or grey; a slow mist drifts in the far valleys
  vec3 fogC=mix(mix(vec3(0.032,0.008,0.009), vec3(0.026,0.008,0.016), smoothstep(250.,700.,d.x)), vec3(0.034,0.009,0.011), smoothstep(900.,1350.,d.x));
  float mist=smoothstep(0.08,0.4,vV)*smoothstep(0.35,0.7,vn(vec2(d.x*0.004+uTime*0.006, d.y*0.01)))*far;
  col=mix(col, fogC, clamp(far*far*0.75*(0.6+0.4*(1.-vV))+mist*0.25,0.,1.));
  return pow(max(col,0.),vec3(1./2.2));
}
vec3 ridgeShade(vec3 P, vec3 N0, float crestD, float vV, vec3 shade){ return ridgeShadeB(P, N0, crestD, vV, shade, vec2(0.)); }
vec3 groundShade(vec3 P, vec3 N, float crestD, float vV){
  return uRock>0.5 ? rockShade(P,N,crestD,vV) : ridgeShade(P,N,crestD,vV,vec3(1.));
}
`;

export const GROUND_FRAGMENT = /* glsl */ `
#define RIDGE_BUMP ${RIDGES.bump.toFixed(3)}
${GROUND_SHADE_GLSL}
${DISSOLVE_GLSL}
${SURFACE_EDGE_GLSL}
uniform float uOpacity;
uniform vec2 uWin;   // this surface's collapse window (4B-5)
varying vec3 vP, vN, vO, vShade; varying float vCrest, vV;
// Rocks turn, so they dissolve by their own (object) coordinates; the ridges by where they stand, outside in.
float groundBirth(vec3 P){
  if(uRock>0.5) return birthAt(vO*60., uWin, 0.5);
  vec2 d=groundDesign(P);
  return birthAt(vec3(d,-P.z), uWin, outsideIn(d));
}
void main(){
  vec3 P=vP-uDolly;
  vec2 ds=dissolveEdge(groundBirth(P));
  if(ds.x<0.5) discard;
  vec3 col;
  if(uRock>0.5) col=rockShade(P, normalize(vN), vCrest, vV);
  else {
    // 4B-R3: bump from the rock picture's brightness, by central differences over one design px (y up, as the normal)
    vec2 d=groundDesign(P);
    float gx=terrainLum(d+vec2(1.,0.))-terrainLum(d-vec2(1.,0.));
    float gy=terrainLum(d-vec2(0.,1.))-terrainLum(d+vec2(0.,1.));
    col=ridgeShadeB(P, normalize(vN), vCrest, vV, vShade, clamp(vec2(gx,gy)*4.*RIDGE_BUMP, -1.5, 1.5));
  }
  col+=EMBER*ds.y*0.4;
  gl_FragColor=vec4(col*uOpacity, uOpacity);
}
`;

/**
 * 4C perf: the three ridge strips for a tier, built once per session (and again only if the tier changes) instead of on every mount of
 * About. The same ridgeGeometry calls, in the same order, so the terrain is identical.
 */
export function preparedRidges(tier: Tier): THREE.BufferGeometry[] {
    return prepared(
        "ridges",
        tier,
        () => RIDGES.strips.map((_, i) => ridgeGeometry(i, tier)),
        (list) => list.forEach((g) => g.dispose()),
    );
}
