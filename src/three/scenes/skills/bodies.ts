import * as THREE from "three";
import { TECHNOLOGIES } from "@/config/skillsData";
import { ICON_GRID } from "./atlas";
import { COUNT, orbits } from "./orbits";
import { ERODE_GLSL } from "./leaving";
import { VIEW_GLSL } from "./shaders";

/**
 * Skills: the technologies as bodies. One instanced quad each, shaded as a sphere of dark glass with its own atmosphere: a violet interior
 * that turns slowly, a rim lit by the disc on the side facing the hole and by the far sky on the other, the mark glowing inside. A second
 * set of instances marks the empty home of every body that is away on the main orbit. One draw call for all of them.
 */
export const BODIES_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
attribute vec4 iPlace;   // x, y, radius, presence
attribute vec4 iState;   // on the main orbit (-1: an empty home), hover, selected, wave
attribute vec3 iCell;    // the mark's cell, a number of its own
attribute float iGone;   // leaving for Projects: how far it is eaten away (0 at rest)
uniform float uPx;
varying vec2 vQ; varying vec4 vPlace, vState; varying vec3 vCell; varying float vR, vGone;
void main() {
  float pad = iState.x < -0.5 ? 1.8 : 2.5 + 0.9 * iState.z * step(iState.w, 0.999);
  vQ = position.xy * pad;
  vPlace = iPlace; vState = iState; vCell = iCell; vR = iPlace.z * uPx; vGone = iGone;
  gl_Position = iPlace.w > 0.003 && iGone < 1.0 ? toClip(iPlace.xy + vQ * iPlace.z) : vec4(2.0, 2.0, 2.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uIcons, uWeave;
uniform float uTime;
uniform float uNamed;    // 1: the name is set inside the body (wide, split), 0: below it (stacked)
varying vec2 vQ; varying vec4 vPlace, vState; varying vec3 vCell; varying float vR, vGone;
${ERODE_GLSL}
const vec3 GOLD = vec3(1.35, 0.66, 0.17), VIOLET = vec3(0.50, 0.12, 1.05), PINK = vec3(1.25, 0.20, 0.82), EMBER = vec3(1.45, 0.42, 0.10);
void main() {
  float d = length(vQ), aa = 1.3 / vR;
  if (vState.x < -0.5) {
    // An empty home: a fine ring and a spark, waiting.
    float ring = exp(-pow((d - 0.62) * vR / 0.75, 2.0));
    float dot_ = exp(-d * d * 22.0);
    gl_FragColor = vec4((mix(EMBER, PINK, 0.45) * ring * 0.30 + GOLD * dot_ * 0.34) * vPlace.w, 0.0);
    return;
  }
  float big = vState.x, hov = vState.y, sel = vState.z, wave = vState.w;
  float act = max(hov * 0.75, sel);
  vec2 toHole = -normalize(vPlace.xy);
  vec2 dir = vQ / max(d, 1e-3);
  float side = dot(dir, toHole);                         // 1 on the rim facing the hole
  float inside = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float z = sqrt(max(0.0, 1.0 - d * d));
  vec3 n = vec3(vQ, z);

  // Atmosphere: the weave wrapped on the sphere, turning; clearer in the middle, where the mark is.
  vec2 sp = vec2(asin(clamp(n.x / max(sqrt(1.0 - n.y * n.y), 1e-3), -0.999, 0.999)) * 0.159, n.y * 0.17);
  vec4 w = texture2D(uWeave, sp * vec2(1.4, 1.0) + vec2(uTime * 0.008 + vCell.z, vCell.z * 3.7));
  float fres = pow(1.0 - z, 2.2);
  vec3 body = vec3(0.010, 0.003, 0.018) + vec3(0.10, 0.012, 0.15) * (0.10 + fres) * (0.6 + 0.8 * w.z);
  body += mix(VIOLET, PINK, w.z) * w.y * (0.05 + 0.32 * fres) * (1.0 + act);
  body += EMBER * pow(max(0.0, dot(n, normalize(vec3(toHole * 0.93, 0.30)))), 3.0) * (0.07 + 0.10 * act) * smoothstep(0.3, 1.0, d);

  // The rim: warm toward the hole, violet and pink away from it, uneven like a held current.
  float a = atan(vQ.y, vQ.x);
  float live = 0.72 + 0.28 * sin(a * 2.0 + uTime * 0.35 + vCell.z * 40.0) + 0.18 * sin(a * 5.0 - uTime * 0.5 + vCell.z * 9.0);
  vec3 rimC = mix(mix(VIOLET, PINK, 0.35 + 0.35 * live), EMBER, smoothstep(0.05, 0.95, side));
  rimC = mix(rimC, mix(PINK, vec3(1.7, 0.72, 0.34), smoothstep(-0.4, 0.9, side)), sel * 0.8);
  float thick = max(0.028, 1.05 / vR) * (1.0 + 0.5 * act);
  float rim = exp(-pow((d - 0.985) / thick, 2.0));
  float inner = exp(-(1.0 - d) / (0.075 + 0.05 * act)) * inside;
  float power = mix(0.62, 0.95, big) * (1.0 + 0.7 * hov + 1.15 * sel);
  vec3 c = body + rimC * live * power * (rim * 1.25 + inner * 0.42);

  // Highlights: a soft window of light high on the glass, a spark on the leading rim.
  vec2 hq = vQ - vec2(-0.42, -0.60);
  c += vec3(0.95, 0.70, 1.0) * exp(-dot(hq, hq) * 26.0) * 0.16 * inside * big;
  vec2 lead = normalize(vec2(-vPlace.y, vPlace.x)) * 0.92 + toHole * 0.28;
  float sp2 = length(vQ - lead);
  vec3 spark = vec3(1.9, 1.05, 0.5) * (exp(-sp2 * sp2 * 150.0) * 1.5 + exp(-sp2 * 9.0) * 0.30) * (0.45 + 0.55 * big) * (0.7 + 0.5 * act);

  // The mark.
  float up = big * uNamed;
  float scale = mix(0.66, mix(0.60, 0.415, uNamed), big);
  vec2 iq = (vQ - vec2(0.0, -0.27 * up)) / scale;
  float mark = 0.0, soft = 0.0;
  vec2 grid = vec2(${ICON_GRID.cols}.0, ${ICON_GRID.rows}.0);
  vec2 iuv = clamp(iq * 0.5 + 0.5, 0.004, 0.996);
  vec2 cell = (vCell.xy + iuv) / grid;
  if (max(abs(iq.x), abs(iq.y)) < 1.0) {
    mark = texture2D(uIcons, cell).r;
    soft = textureLod(uIcons, cell, 4.0).r;
  }
  vec3 markC = mix(vec3(1.15, 0.52, 0.12), vec3(1.45, 0.90, 0.38), clamp(0.5 - iq.y * 0.5, 0.0, 1.0));
  markC = mix(markC, vec3(1.75, 1.15, 0.62), act * 0.65);
  c = mix(c, c * 0.35, soft * 0.5 * inside);
  c = mix(c, markC * mix(0.86, 1.0, big), mark * inside);
  c += markC * soft * (0.05 + 0.13 * act) * inside;

  // Outside: a close glow, and for the chosen one a wave that leaves it once.
  float out_ = max(0.0, d - 1.0);
  float glow = exp(-out_ * mix(8.5, 5.2, act)) * (1.0 - inside) * (0.17 + 0.34 * act) * (0.7 + 0.3 * live);
  vec3 add = rimC * (glow + rim * (1.0 - inside) * power) + spark;
  float gone = 1.0 - pow(1.0 - wave, 2.4);
  float wr = 1.0 + 1.9 * gone;
  add += mix(EMBER, PINK, 0.4) * exp(-pow((d - wr) / (0.035 + 0.10 * gone), 2.0)) * (1.0 - wave) * (1.0 - wave) * 0.9 * step(wave, 0.999);
  float edge = 1.0 - smoothstep(2.2, 2.5 + 0.8 * sel, d);
  gl_FragColor = vec4(c * inside + add * edge, inside * 0.965) * vPlace.w;
  if (vGone > 0.0) {
    float at = eroded(vQ * min(1.0, 1.0 / max(d, 1e-3)), toHole, vCell.z), keep = smoothstep(vGone - 0.02, vGone + 0.05, at);
    float front = exp(-pow((at - vGone - 0.05) / 0.045, 2.0)) * inside * smoothstep(0.0, 0.08, vGone);
    gl_FragColor = gl_FragColor * keep * mix(1.0, 1.0 - vGone, 1.0 - inside) + vec4(vec3(1.7, 0.62, 0.22) * front * 0.9 * vPlace.w, 0.0);
  }
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
};

export function buildBodies(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const n = COUNT * 2;
    const place = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    const state = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    place.setUsage(THREE.DynamicDrawUsage);
    state.setUsage(THREE.DynamicDrawUsage);
    const gone = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    gone.setUsage(THREE.DynamicDrawUsage);
    const cell = new Float32Array(n * 3);
    TECHNOLOGIES.forEach((_, i) => {
        for (const k of [i, i + COUNT]) cell.set([i % ICON_GRID.cols, Math.floor(i / ICON_GRID.cols), (i * 0.61803) % 1], k * 3);
    });
    g.setAttribute("iPlace", place);
    g.setAttribute("iState", state);
    g.setAttribute("iGone", gone);
    g.setAttribute("iCell", new THREE.InstancedBufferAttribute(cell, 3));
    g.instanceCount = n;
    return g;
}

/** Leaving for Projects: how far each body is eaten away; null: whole. */
export function writeGone(g: THREE.InstancedBufferGeometry, gone: Float32Array | null) {
    const a = g.getAttribute("iGone") as THREE.InstancedBufferAttribute;
    const G = a.array as Float32Array;
    for (let i = 0; i < COUNT; i++) G[i + COUNT] = gone ? gone[i] : 0;
    a.needsUpdate = true;
}

/** This frame's bodies into the buffer: homes first (behind), then the bodies. `quiet`: how present the bodies on the outer orbits are. */
export function writeBodies(g: THREE.InstancedBufferGeometry, homes: number, quiet: number) {
    const place = g.getAttribute("iPlace") as THREE.InstancedBufferAttribute;
    const state = g.getAttribute("iState") as THREE.InstancedBufferAttribute;
    const P = place.array as Float32Array;
    const S = state.array as Float32Array;
    const B = orbits.bodies;
    const size = orbits.tracks.lanes[0].spec.size;
    for (let i = 0; i < COUNT; i++) {
        const h = i * 4;
        P[h] = B.hx[i];
        P[h + 1] = B.hy[i];
        P[h + 2] = size;
        P[h + 3] = B.focus[i] * homes;
        S[h] = -1;
        const b = (i + COUNT) * 4;
        P[b] = B.x[i];
        P[b + 1] = B.y[i];
        P[b + 2] = B.r[i];
        P[b + 3] = B.alpha[i] * (quiet + (1 - quiet) * Math.max(B.focus[i], B.hover[i]));
        S[b] = B.focus[i];
        S[b + 1] = B.hover[i];
        S[b + 2] = B.selected[i];
        S[b + 3] = B.pulse[i];
    }
    place.needsUpdate = true;
    state.needsUpdate = true;
}
