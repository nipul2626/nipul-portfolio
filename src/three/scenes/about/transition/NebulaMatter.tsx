"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ABOUT_REVEAL, NEBULA_MATTER } from "@/config/about";
import { CENTRE, PXU } from "@/config/arrival";
import { framing } from "@/three/scenes/arrival/interaction";
import { GUIDES, sampleGuide } from "../nebula/nebulaGuides";
import { useAboutQuality } from "../quality";
import { FIELD_GLSL } from "./fields";
import { story } from "./Storyboard";
import { prepared } from "../prepare/cache";

/**
 * 4C: Arrival's nebula reorganising into About's. Each grain leaves the brightest of a few places of Arrival's nebula (its light in the
 * storyboard's copies) when that place breaks up (arrivalBreak), and flies, curving about the forming face and swinging in depth, to a
 * place on one of About's nebula guides, arriving when About's light forms there (aboutForm, the field Nebula's composite reveals by),
 * where it is absorbed into the forming cloud. Its colour turns from Arrival's light to the guide's own (fire, magenta, violet).
 * Destinations are laid once on the CPU from the guides (deterministic); everything else is a pure function of the transition clock.
 */

const VERTEX = /* glsl */ `
${FIELD_GLSL}
attribute vec4 aDest;      // destination (design px), hue (0 fire .. 1 violet), heat
uniform float uT;          // the transition clock (s)
uniform vec4 uWindow;      // visible design window (x0, y0, w, h)
uniform sampler2D uCapFull, uCapPlain; uniform vec4 uCapFrame; uniform float uHasCap;
uniform vec2 uCentre; uniform float uPxu, uDepth, uSprite, uPx;
uniform vec3 uFlight;      // turns range, depth swing (design px)
varying vec3 vColour; varying float vAlpha;
float h1(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
vec2 capUv(vec2 d) { vec2 f = (d - uWindow.xy) / uWindow.zw; return vec2(f.x, 1.0 - f.y); }
vec2 capDesign(vec2 uv) { return vec2(uCapFrame.x + (uv.x - 0.5) * uCapFrame.z, uCapFrame.y + (0.5 - uv.y) * uCapFrame.w); }
vec3 nebulaAt(vec2 d) { vec2 uv = capUv(d); if (uHasCap < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  return max(textureLod(uCapFull, uv, 0.0).rgb - textureLod(uCapPlain, uv, 0.0).rgb, 0.0); }
vec3 world(vec2 p, float d) { return vec3((p.x - uCentre.x) * uPxu * d, -(p.y - uCentre.y) * uPxu * d, -d); }
vec3 guideColour(float hue, float heat) {
  vec3 fire = vec3(1.0, 0.36, 0.09), magenta = vec3(0.95, 0.18, 0.55), violet = vec3(0.56, 0.2, 0.95);
  vec3 c = hue < 0.5 ? mix(fire, magenta, hue * 2.0) : mix(magenta, violet, hue * 2.0 - 1.0);
  return c * (0.55 + 0.45 * clamp(heat, 0.0, 1.6));
}
void main() {
  const float TAU = 6.2831853;
  float seed = position.x;
  vAlpha = 0.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 0.0;
  float best = -1.0;
  vec2 S = uWindow.xy + uWindow.zw * 0.5; vec3 sc = vec3(0.0);
  for (int i = 0; i < ${NEBULA_MATTER.candidates}; i++) {
    vec2 q = uWindow.xy + vec2(h1(seed * 17.0 + float(i) * 1.9), h1(seed * 19.0 + float(i) * 2.7)) * uWindow.zw * vec2(1.0, 0.82);
    vec3 l = nebulaAt(q); float b = max(l.r, max(l.g, l.b)) + h1(seed * 3.0 + float(i)) * 0.015;
    if (b > best) { best = b; S = q; sc = l; }
  }
  if (uHasCap < 0.5 || best < 0.012) return;   // only matter that is there: dark places give none
  vec2 D = aDest.xy;
  float t0 = arrivalBreak(capDesign(capUv(S))) + (h1(seed * 5.3) - 0.5) * 0.2;
  float t1 = max(aboutForm(D) - ${(ABOUT_REVEAL.edge * 0.4).toFixed(3)}, t0 + 1.6);
  float u = (uT - t0) / (t1 - t0);
  if (u < 0.0 || u > 1.0 + 0.6 / (t1 - t0)) return;
  float uu = min(u, 1.0);
  vec2 F = vec2(387.0, 296.0);
  vec2 a0v = S - F, a1v = D - F;
  float a0 = atan(a0v.y, a0v.x), a1 = atan(a1v.y, a1v.x);
  float da = a1 - a0; da -= TAU * floor((da + 3.14159265) / TAU);
  float e = smoothstep(0.0, 1.0, uu);
  float ang = a0 + (da + mix(uFlight.x, uFlight.y, h1(seed * 2.1)) * TAU) * e;
  float r = mix(length(a0v), length(a1v), smoothstep(0.1, 1.0, uu)) * (1.0 + 0.25 * sin(3.14159265 * uu));
  vec2 p = F + vec2(cos(ang), sin(ang)) * r;
  float swing = sin(ang * 1.3 + h1(seed * 7.7) * TAU) * uFlight.z * sin(3.14159265 * uu);
  float d = uDepth - swing * uPxu * uDepth;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world(p, d), 1.0);
  vec3 dc = guideColour(aDest.z, aDest.w);
  vColour = mix(clamp(sc * 2.4, 0.0, 1.0) * (1.0 + 0.8 * (1.0 - smoothstep(0.0, 0.1, uu))), dc, smoothstep(0.3, 0.95, uu));
  // Absorbed into the cloud forming where it arrives.
  vAlpha = smoothstep(0.0, 0.03, uu) * (1.0 - clamp((u - 1.0) * (t1 - t0) / 0.6, 0.0, 1.0));
  gl_PointSize = max(1.0, uSprite * uPx * (uDepth / d) * mix(1.2, 1.0, uu));
}
`;

const FRAGMENT = /* glsl */ `
uniform float uGain;
varying vec3 vColour; varying float vAlpha;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q);
  if (r2 > 1.0 || vAlpha <= 0.002) discard;
  gl_FragColor = vec4(vColour * exp(-r2 * 3.0) * vAlpha * uGain, 1.0);
}
`;

/** A small deterministic generator, so the same visit always lays the same destinations. */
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

/**
 * 4C perf: the matter's destinations for a tier, built once per session (and again only if the tier changes) instead of on every mount
 * of About. The same build from the same seed, so every grain keeps its destination.
 */
export function preparedNebulaMatter(tier: keyof typeof NEBULA_MATTER.count): THREE.BufferGeometry {
    return prepared("nebula-matter", tier, () => destinations(NEBULA_MATTER.count[tier]), (g) => g.dispose());
}

/** Destinations on About's guides, weighted by how much each guide shows near the portrait. */
function destinations(count: number) {
    const rand = mulberry32(0x4c);
    const samples = GUIDES.map((g) => sampleGuide(g));
    const weight = GUIDES.map((g, i) => g.gain * (g.near + 0.4 * g.far) * Math.max(1, (g.strands ?? 1) * 0.6) * samples[i].length);
    const total = weight.reduce((a, b) => a + b, 0);
    const seed = new Float32Array(count * 3);
    const dest = new Float32Array(count * 4);
    for (let k = 0; k < count; k++) {
        let pick = rand() * total;
        let gi = 0;
        while (gi < GUIDES.length - 1 && pick > weight[gi]) pick -= weight[gi++];
        const g = GUIDES[gi];
        const { data } = samples[gi];
        const n = data.length / 4;
        const s = rand();
        const i = Math.min(n - 2, Math.floor(s * (n - 1)));
        const f = s * (n - 1) - i;
        const x = data[i * 4] + (data[i * 4 + 4] - data[i * 4]) * f;
        const y = data[i * 4 + 1] + (data[i * 4 + 5] - data[i * 4 + 1]) * f;
        const tx = data[i * 4 + 4] - data[i * 4];
        const ty = data[i * 4 + 5] - data[i * 4 + 1];
        const tl = Math.hypot(tx, ty) || 1;
        const w = data[i * 4 + 3] * (rand() + rand() + rand() - 1.5) * 1.1;
        const third = (a: readonly [number, number, number]) => (s < 0.5 ? a[0] + (a[1] - a[0]) * s * 2 : a[1] + (a[2] - a[1]) * (s * 2 - 1));
        seed[k * 3] = rand();
        dest[k * 4] = x - (ty / tl) * w;
        dest[k * 4 + 1] = y + (tx / tl) * w;
        dest[k * 4 + 2] = third(g.hue);
        dest[k * 4 + 3] = third(g.heat);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(seed, 3));
    geometry.setAttribute("aDest", new THREE.BufferAttribute(dest, 4));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return geometry;
}

/** 4C perf: the matter's material options, shared with the program warm-up (prepare/programs.ts). */
export const NEBULA_MATTER_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
};

export function NebulaMatter() {
    const quality = useAboutQuality();
    const gl = useThree((s) => s.gl);
    // 4C perf: built ahead of the transition and kept for the session (prepare/cache.ts), which frees it.
    const geometry = useMemo(() => preparedNebulaMatter(quality), [quality]);
    const material = useMemo(
        () =>
            new THREE.ShaderMaterial({
                ...NEBULA_MATTER_MATERIAL,
                uniforms: {
                    uT: { value: 99 },
                    uWindow: { value: new THREE.Vector4(0, 0, 1376, 768) },
                    uCapFull: { value: null },
                    uCapPlain: { value: null },
                    uCapFrame: { value: new THREE.Vector4(688, 384, 1376, 768) },
                    uHasCap: { value: 0 },
                    uCentre: { value: new THREE.Vector2(CENTRE.x, CENTRE.y) },
                    uPxu: { value: PXU },
                    uDepth: { value: 700 },
                    uSprite: { value: NEBULA_MATTER.sprite[quality] },
                    uPx: { value: 1 },
                    uFlight: { value: new THREE.Vector3(NEBULA_MATTER.turns[0], NEBULA_MATTER.turns[1], NEBULA_MATTER.depth) },
                    uGain: { value: NEBULA_MATTER.gain },
                },
            }),
        [quality],
    );
    useEffect(() => () => material.dispose(), [material]);

    const points = useRef<THREE.Points>(null);
    useFrame((state) => {
        const p = points.current;
        if (!p) return;
        const c = story.copies;
        const on = story.phase === "play" && story.tau < ABOUT_REVEAL.window[1] + 1 && c !== null && c.uniforms.uHas.value > 0;
        p.visible = on;
        if (!on || !c) return;
        const u = material.uniforms;
        u.uT.value = story.tau;
        u.uHasCap.value = c.uniforms.uHas.value;
        u.uCapFull.value = c.uniforms.uFull.value;
        u.uCapPlain.value = c.uniforms.uPlain.value;
        (u.uCapFrame.value as THREE.Vector4).copy(c.uniforms.uCap.value as THREE.Vector4);
        (u.uWindow.value as THREE.Vector4).set(framing.cx - framing.wd / 2, framing.cy - framing.hd / 2, framing.wd, framing.hd);
        u.uPx.value = (state.size.height * gl.getPixelRatio()) / framing.hd;
    }, -48);

    return <points ref={points} name="about-nebula-matter" geometry={geometry} material={material} renderOrder={5} frustumCulled={false} visible={false} />;
}
