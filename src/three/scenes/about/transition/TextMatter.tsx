"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { PANEL_IN, TEXT_MATTER } from "@/config/about";
import { CENTRE, PXU } from "@/config/arrival";
import { framing } from "@/three/scenes/arrival/interaction";
import { useAboutQuality } from "../quality";
import { aboutTransition } from "./clock";
import { readGlyphs } from "./glyphs";

/**
 * 4C: Arrival's text becomes About's (TEXT_MATTER). When Arrival to About starts, the hero's letters and the About panel's letters are
 * read as pixels from the page itself (glyphs.ts). Every grain leaves a pixel of an Arrival letter as the left-to-right break reaches
 * it (the hero's own text is masked away by the same sweep, so each letter is either text or matter), drifts off, joins the flow about
 * the forming portrait, swinging in depth, and settles on a pixel of an About letter. Each About block's real text then fades in over
 * its landed matter (PANEL_IN, on the same clock) while the matter hands over to it: the final text is the semantic, selectable DOM.
 * Positions are kept as fractions of the screen (like the storyboard's copies), so the matter stays on the letters in either layout.
 */

const VERTEX = /* glsl */ `
attribute vec4 aPath;      // from (screen fraction x, y), to (screen fraction x, y)
attribute vec4 aTime;      // break time, landing time (s), seed, block
attribute vec3 aFrom;      // Arrival's text colour
attribute vec3 aTo;        // About's text colour
uniform float uT;
uniform vec4 uWindow;      // visible design window (x0, y0, w, h)
uniform vec2 uCentre; uniform float uPxu, uPlane, uSprite, uPx;
uniform vec4 uOrbit;       // orbit radius range (design px), turns range
uniform float uSwing;      // depth swing (design px)
uniform vec2 uHand[4];     // each block's hand-over to its real text: start, length (s)
uniform vec3 uEmber, uViolet;
varying vec3 vColour; varying float vAlpha;
float h1(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
vec3 world(vec2 p, float d) { return vec3((p.x - uCentre.x) * uPxu * d, -(p.y - uCentre.y) * uPxu * d, -d); }
void main() {
  const float TAU = 6.2831853;
  vAlpha = 0.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 0.0;
  float tb = aTime.x, tl = aTime.y, seed = aTime.z;
  if (uT < tb) return;
  vec2 hand = uHand[int(aTime.w + 0.5)];
  float keep = 1.0 - clamp((uT - hand.x) / hand.y, 0.0, 1.0);
  if (keep <= 0.0) return;
  vec2 S = uWindow.xy + aPath.xy * uWindow.zw;
  vec2 T = uWindow.xy + aPath.zw * uWindow.zw;
  float u = clamp((uT - tb) / (tl - tb), 0.0, 1.0);
  vec2 F = vec2(387.0, 296.0);
  vec2 a0v = S - F, a1v = T - F;
  float a0 = atan(a0v.y, a0v.x), a1 = atan(a1v.y, a1v.x);
  float da = a1 - a0; da -= TAU * floor((da + 3.14159265) / TAU);
  float e = smoothstep(0.0, 1.0, u);
  float ang = a0 + (da + mix(uOrbit.z, uOrbit.w, h1(seed * 2.3)) * TAU) * e;
  float out_ = smoothstep(0.05, 0.4, u), settle = smoothstep(0.5, 1.0, u);
  float R = mix(uOrbit.x, uOrbit.y, h1(seed * 3.1));
  float r = mix(mix(length(a0v), R, out_), length(a1v), settle);
  vec2 p = F + vec2(cos(ang), sin(ang)) * r;
  // Breaking off its letter: a short drift up and away first.
  float off = smoothstep(0.0, 0.12, u) * (1.0 - out_);
  p += vec2(h1(seed * 5.0) - 0.35, -0.5 - h1(seed * 7.0)) * 30.0 * off;
  float swing = sin(ang * 1.7 + h1(seed * 9.1) * TAU) * uSwing * out_ * (1.0 - settle);
  float d = uPlane - swing * uPxu * uPlane;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world(p, d), 1.0);
  vec3 flight = mix(uEmber, uViolet, h1(seed * 11.0));
  vec3 c = mix(aFrom, flight, smoothstep(0.0, 0.25, u));
  vColour = mix(c, aTo, smoothstep(0.72, 1.0, u)) * mix(1.0, 0.85, out_ * (1.0 - settle));
  vAlpha = keep * smoothstep(0.0, 0.02, u);
  gl_PointSize = max(1.0, uSprite * uPx * (uPlane / d) * mix(1.0, 1.35, out_ * (1.0 - settle)));
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vColour; varying float vAlpha;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q);
  if (r2 > 1.0 || vAlpha <= 0.002) discard;
  gl_FragColor = vec4(vColour * exp(-r2 * 2.2) * vAlpha, 1.0);
}
`;

const h = (x: number) => {
    const s = Math.sin(x * 12.9898) * 43758.5453;
    return s - Math.floor(s);
};

/** Picks `n` indices of `count`, evenly spread (deterministic). */
function spread(count: number, n: number, salt: number) {
    const out = new Uint32Array(n);
    for (let i = 0; i < n; i++) out[i] = Math.min(count - 1, Math.floor(((i + h(i * 1.7 + salt)) / n) * count));
    return out;
}

type Built = { geometry: THREE.BufferGeometry; heroBox: { x0: number; x1: number } } | null;

/** Reads the two texts and pairs their grains: the first to break with the first to land, so the text flows across in reading order. */
function build(canvas: HTMLCanvasElement, count: number): Built {
    const origin = canvas.getBoundingClientRect();
    if (origin.width < 1 || origin.height < 1) return null;
    const clip = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    const sourceGroups = TEXT_MATTER.sources.map((sel) => Array.from(document.querySelectorAll(`.hud-layer > .hero ${sel}`)));
    const targetGroups = TEXT_MATTER.targets.map((t) => Array.from(document.querySelectorAll(t.selector)));
    const from = readGlyphs([sourceGroups.flat()], origin, clip);
    const to = readGlyphs(targetGroups, origin, clip);
    if (from.count < 16 || to.count < 16) return null;
    const n = Math.min(count, Math.max(from.count, to.count) * 2);
    const si = spread(from.count, n, 3);
    const ti = spread(to.count, n, 7);
    const [b0, b1] = TEXT_MATTER.breakAt;
    const heroW = Math.max(1, from.box.x1 - from.box.x0);
    // break times (by x across the hero) and landing times (by block, then x across the block)
    const breakT = Float32Array.from(si, (i, k) => b0 + (b1 - b0) * ((from.x[i] - from.box.x0) / heroW) + (h(k * 3.3) - 0.5) * TEXT_MATTER.breakJitter);
    const blockBox = TEXT_MATTER.targets.map(() => ({ x0: Infinity, x1: -Infinity }));
    for (let i = 0; i < to.count; i++) {
        const b = blockBox[to.block[i]];
        b.x0 = Math.min(b.x0, to.x[i]);
        b.x1 = Math.max(b.x1, to.x[i]);
    }
    const landT = Float32Array.from(ti, (i, k) => {
        const t = TEXT_MATTER.targets[to.block[i]];
        const b = blockBox[to.block[i]];
        const x = (to.x[i] - b.x0) / Math.max(1, b.x1 - b.x0);
        return t.land[0] + (t.land[1] - t.land[0]) * Math.min(1, Math.max(0, 0.8 * x + 0.2 * h(k * 5.1)));
    });
    const so = Array.from(si.keys()).sort((a, b) => breakT[a] - breakT[b]);
    const to_ = Array.from(ti.keys()).sort((a, b) => landT[a] - landT[b]);
    const path = new Float32Array(n * 4);
    const time = new Float32Array(n * 4);
    const cFrom = new Float32Array(n * 3);
    const cTo = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
        const a = si[so[k]];
        const b = ti[to_[k]];
        path.set([from.x[a] / origin.width, from.y[a] / origin.height, to.x[b] / origin.width, to.y[b] / origin.height], k * 4);
        time.set([breakT[so[k]], Math.max(landT[to_[k]], breakT[so[k]] + 2.5), h(k * 0.731 + 0.17), to.block[b]], k * 4);
        cFrom.set([from.r[a], from.g[a], from.b[a]], k * 3);
        cTo.set([to.r[b], to.g[b], to.b[b]], k * 3);
    }
    const geometry = new THREE.BufferGeometry();
    // `position` is required for a draw; the shader places every grain itself.
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geometry.setAttribute("aPath", new THREE.BufferAttribute(path, 4));
    geometry.setAttribute("aTime", new THREE.BufferAttribute(time, 4));
    geometry.setAttribute("aFrom", new THREE.BufferAttribute(cFrom, 3));
    geometry.setAttribute("aTo", new THREE.BufferAttribute(cTo, 3));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return { geometry, heroBox: { x0: from.box.x0 + origin.left, x1: from.box.x1 + origin.left } };
}

/** The hero's own text, masked away by the break's sweep (CSS px, viewport). Cleared when the transition is over. */
function maskHero(t: number, box: { x0: number; x1: number } | null) {
    const hero = document.querySelector<HTMLElement>(".hud-layer > .hero");
    const hint = document.querySelector<HTMLElement>(`.hud-layer > ${TEXT_MATTER.hints}`);
    if (!hero) return;
    if (!box) {
        for (const el of [hero, hint]) {
            if (!el) continue;
            el.style.removeProperty("mask-image");
            el.style.removeProperty("-webkit-mask-image");
            el.style.removeProperty("opacity");
            el.style.removeProperty("transition");
        }
        return;
    }
    const [b0, b1] = TEXT_MATTER.breakAt;
    const r = hero.getBoundingClientRect();
    const sweep = box.x0 + ((t - b0) / (b1 - b0)) * (box.x1 - box.x0) - r.left;
    const feather = (TEXT_MATTER.breakJitter / (b1 - b0)) * (box.x1 - box.x0) * 0.5;
    const mask = `linear-gradient(90deg, transparent ${(sweep + feather).toFixed(1)}px, #000 ${(sweep + feather * 2 + 1).toFixed(1)}px)`;
    // The stylesheet's plain fade (reduced motion, no WebGL) is held off while the matter carries the text.
    hero.style.transition = "none";
    hero.style.opacity = "1";
    hero.style.setProperty("mask-image", mask);
    hero.style.setProperty("-webkit-mask-image", mask);
    if (hint) {
        hint.style.transition = "none";
        hint.style.opacity = String(1 - Math.min(1, Math.max(0, (t - b0) / 0.8)));
    }
}

/** 4C perf: the text matter's material options, shared with the program warm-up (prepare/programs.ts). */
export const TEXT_MATTER_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
};

export function TextMatter() {
    const quality = useAboutQuality();
    const gl = useThree((s) => s.gl);
    const material = useMemo(
        () =>
            new THREE.ShaderMaterial({
                ...TEXT_MATTER_MATERIAL,
                uniforms: {
                    uT: { value: 0 },
                    uWindow: { value: new THREE.Vector4(0, 0, 1376, 768) },
                    uCentre: { value: new THREE.Vector2(CENTRE.x, CENTRE.y) },
                    uPxu: { value: PXU },
                    uPlane: { value: TEXT_MATTER.plane },
                    uSprite: { value: TEXT_MATTER.sprite[quality] },
                    uPx: { value: 1 },
                    uOrbit: { value: new THREE.Vector4(TEXT_MATTER.orbit[0], TEXT_MATTER.orbit[1], TEXT_MATTER.turns[0], TEXT_MATTER.turns[1]) },
                    uSwing: { value: TEXT_MATTER.depth },
                    uHand: {
                        value: TEXT_MATTER.targets.map((t) => {
                            const p = PANEL_IN.find((b) => b.block === t.block);
                            return new THREE.Vector2(p ? p.start : t.land[1], (p ? p.duration : 0.5) + TEXT_MATTER.handover - 0.4);
                        }),
                    },
                    uEmber: { value: new THREE.Vector3(...TEXT_MATTER.ember) },
                    uViolet: { value: new THREE.Vector3(...TEXT_MATTER.violet) },
                },
            }),
        [quality],
    );
    const run = useRef({ key: "", built: null as Built });
    const points = useRef<THREE.Points>(null);

    useEffect(
        () => () => {
            run.current.built?.geometry.dispose();
            run.current.built = null;
            maskHero(0, null);
            material.dispose();
        },
        [material],
    );

    useFrame((state) => {
        const p = points.current;
        const { direction, other, elapsed, duration, reduced } = aboutTransition();
        const R = run.current;
        const key = direction === "in" && other === "arrival" && !reduced ? `in:${duration}` : "";
        if (key !== R.key) {
            R.key = key;
            R.built?.geometry.dispose();
            R.built = null;
            maskHero(0, null);
            // The page's text is read once, as the transition starts (both texts are laid out by then).
            if (key) R.built = build(gl.domElement, TEXT_MATTER.count[quality]);
            if (p) {
                if (R.built) p.geometry = R.built.geometry;
                p.visible = false;
            }
        }
        if (!p || !R.built || !key) return;
        maskHero(elapsed, R.built.heroBox);
        p.visible = elapsed >= TEXT_MATTER.breakAt[0] - TEXT_MATTER.breakJitter;
        const u = material.uniforms;
        u.uT.value = elapsed;
        (u.uWindow.value as THREE.Vector4).set(framing.cx - framing.wd / 2, framing.cy - framing.hd / 2, framing.wd, framing.hd);
        u.uPx.value = (state.size.height * gl.getPixelRatio()) / framing.hd;
    }, -47);

    return <points ref={points} name="about-text-matter" material={material} renderOrder={14} frustumCulled={false} visible={false} />;
}
