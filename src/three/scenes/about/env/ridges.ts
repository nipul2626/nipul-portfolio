import * as THREE from "three";
import { DISSOLVE_GLSL, SURFACE_EDGE_GLSL } from "../collapse/dissolve";
import { ENVIRONMENT, RIDGES } from "@/config/about";
import { PXU, designToWorld } from "@/config/arrival";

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

/**
 * One ridge strip (blueprint section 5): a heightfield facing the camera, from its crest down below the drawn area. Every vertex is placed
 * with designToWorld, so the silhouette is exactly the traced crest (plus ridged roughness) at any screen size, while the depth varies
 * with ridged multifractal relief: the lower slopes come nearer and the surface has true parallax and shading.
 * Attributes: `aCrest` = design px below the crest line (for crest light and the cracks), `aV` = 0 at the crest to 1 at the bottom.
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
    for (let i = 0; i < cols; i++) {
        const x = area.x + (i / (cols - 1)) * area.width;
        // Jagged peaks: ridged noise along the crest, scaled by the strip's roughness.
        top[i] = crestAt(x) - strip.rough * (ridged(n, x * 0.012, 3.7, 5) * 1.6 - 0.4);
        // Keep clear of the content column (a soft maximum, so the crest flattens smoothly instead of being cut).
        const c = RIDGES.clear;
        const inside = THREE.MathUtils.smoothstep(x, c.x0 - 80, c.x0) * (1 - THREE.MathUtils.smoothstep(x, c.x1, c.x1 + 80));
        const floor = c.y * inside + -1e4 * (1 - inside);
        const k = 8;
        top[i] = top[i] > floor ? top[i] + k * Math.log1p(Math.exp((floor - top[i]) / k)) : floor + k * Math.log1p(Math.exp((top[i] - floor) / k));
    }
    for (let j = 0; j < rows; j++) {
        const v = j / (rows - 1);
        const ve = Math.pow(v, 1.7); // rows bunch up near the crest, where the detail is
        for (let i = 0; i < cols; i++) {
            const x = area.x + (i / (cols - 1)) * area.width;
            const y = top[i] + (RIDGES.bottom - top[i]) * ve;
            // Relief, in design px of depth: ridged spurs running down the slopes, and the lower slope leaning toward the camera.
            const relief = ridged(n, x * 0.009, y * 0.016 + 11, 5) * 46 + ridged(n, x * 0.03, y * 0.05 + 3, 3) * 12;
            const lean = ve * 120;
            const d = depth - (relief + lean) * PXU * depth * 0.9;
            const [wx, wy, wz] = designToWorld(x, y, d);
            const k = j * cols + i;
            pos.set([wx, wy, wz], k * 3);
            crest[k] = y - top[i];
            vv[k] = v;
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
    g.setIndex(index32);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
}

/** Triangles in all strips at a tier (blueprint: 108,544 at high). */
export function ridgeTriangles(tier: Tier) {
    return RIDGES.strips.reduce((s, st) => s + 2 * (st.grid[tier][0] - 1) * (st.grid[tier][1] - 1), 0);
}

/**
 * The ridge and rock surface (blueprint section 5): the rock scans Arrival already loads, projected from three directions and darkened
 * to charcoal; three analytic lights (the left horizon glow, the planet's orange, a faint violet sky); crests catching light; glowing
 * cracks from thresholded ridged noise pulsing on 9 to 17 s cycles; haze by depth, crimson low and violet toward the planet.
 */
export const GROUND_VERTEX = /* glsl */ `
attribute float aCrest, aV;
varying vec3 vP, vN, vO; varying float vCrest, vV;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vO=position;
  vCrest=aCrest; vV=aV;
  gl_Position=projectionMatrix*viewMatrix*w;
}
`;
/**
 * The ground's shading as a function, shared by its surfaces and (4B-5) by the particles they become, so a particle looks exactly like the
 * patch of rock it replaces. P is the world position before the collapse's push, N the world normal.
 */
export const GROUND_SHADE_GLSL = /* glsl */ `
uniform sampler2D tDiff; uniform float uTexScale, uTime, uHaze, uRock, uPxu, uCrackK;
uniform vec2 uCrackPeriod;
float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
vec3 triS(vec3 p, vec3 w){ return texture2D(tDiff,p.zy).rgb*w.x+texture2D(tDiff,p.xz).rgb*w.y+texture2D(tDiff,p.xy).rgb*w.z; }
vec2 groundDesign(vec3 P){ float depth=-P.z; return vec2(688.+P.x/(uPxu*depth), 384.-P.y/(uPxu*depth)); }
vec3 groundShade(vec3 P, vec3 N, float crestD, float vV){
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
`;

export const GROUND_FRAGMENT = /* glsl */ `
${GROUND_SHADE_GLSL}
${DISSOLVE_GLSL}
${SURFACE_EDGE_GLSL}
uniform float uOpacity;
uniform vec2 uWin;   // this surface's collapse window (4B-5)
varying vec3 vP, vN, vO; varying float vCrest, vV;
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
  vec3 col=groundShade(P, normalize(vN), vCrest, vV);
  col+=EMBER*ds.y*1.2;
  gl_FragColor=vec4(col*uOpacity, uOpacity);
}
`;
