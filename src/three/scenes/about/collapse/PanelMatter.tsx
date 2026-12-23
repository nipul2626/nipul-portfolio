"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { TEXT_MATTER } from "@/config/about";
import { ABOUT_TO_SKILLS } from "@/config/aboutToSkills";
import { PXU } from "@/config/arrival";
import { transition, useExperience } from "@/state/experience";
import { framing } from "@/three/scenes/arrival/interaction";
import { POINT_FRAG } from "@/three/shared/singularity/singularity";
import { useAboutQuality } from "../quality";
import { readGlyphs } from "../transition/glyphs";
import { collapseUniforms, PARTICLE_GLSL, particleUniforms, SLOT_BASE } from "./dissolve";
import { seeded } from "./matter";

/**
 * S5: About's words come apart. Every grain stands on a lit pixel of the page's own text (transition/glyphs.ts, the way Arrival's words were
 * read) or on an icon's or a card's line. Each block goes from its side nearest the centre outward: a mask on the block follows the same
 * front, so a letter is either text or matter, and its grains fall like everything else (dissolve.ts).
 *
 * The page is read while About is at rest, at an idle moment, and again after the window or the scroll changes; nothing is read when the
 * fall begins unless something changed just then.
 */
const T = ABOUT_TO_SKILLS;
const BLOCKS = Object.keys(T.text) as (keyof typeof T.text)[];

const VERTEX = /* glsl */ `
${PARTICLE_GLSL}
attribute vec2 aTime;     // when it leaves (s), seed
attribute vec3 aColour;
uniform vec4 uWindow;     // the visible design window (x0, y0, w, h): places are kept as fractions of the screen
uniform float uPx, uShare;
varying vec3 vCol;
void main() {
  vCol = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
  float birth = aTime.x, seed = aTime.y;
  if (uCT < birth) return;
  float slot = slotOf(float(gl_VertexID), ${SLOT_BASE.text}.0, uShare), heat, u;
  vec2 d = uWindow.xy + position.xy * uWindow.zw;
  vec4 f = infall(vec3(d, ${TEXT_MATTER.plane.toFixed(1)}), birth, seed, slot, heat, u);
  if (f.w <= 0.003) return;
  vCol = heated(aColour, heat, seed, f.xy) * f.w;
  vec3 p = vec3((f.x - 688.0) * ${PXU.toFixed(8)} * f.z, -(f.y - 384.0) * ${PXU.toFixed(8)} * f.z, -f.z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(undolly(p), 1.0);
  gl_PointSize = max(1.0, mix(1.7, 1.5, heat) * uPx * ${TEXT_MATTER.plane.toFixed(1)} / f.z);
}
`;

/** Shared with the program warm-up (prepare/programs.ts). */
export const PANEL_MATTER_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: VERTEX,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
};

interface Read {
    key: string;
    geometry: THREE.BufferGeometry;
    /** Each block's element, and the front's way across it (px from its own left side). */
    blocks: { el: HTMLElement; x0: number; x1: number; window: readonly [number, number] }[];
}

const elementOf = (name: string) => document.querySelector<HTMLElement>(`.about-panel [data-panel-block="${name}"]`);

/** What the page looks like now: a reading holds for as long as this does. */
function pageKey(canvas: HTMLCanvasElement) {
    const top = document.querySelector(".hud-layer > .about-scroll")?.scrollTop ?? 0;
    return `${window.innerWidth}x${window.innerHeight}:${canvas.clientWidth}x${canvas.clientHeight}:${Math.round(top)}:${document.fonts?.status ?? ""}`;
}

function read(canvas: HTMLCanvasElement, limit: number): Read | null {
    const origin = canvas.getBoundingClientRect();
    if (origin.width < 1 || origin.height < 1) return null;
    const names = BLOCKS.filter((b) => elementOf(b));
    if (!names.length) return null;
    const clip = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
    const glyphs = readGlyphs(names.map((n) => [elementOf(n)!]), origin, clip);
    const rand = seeded(0x7e47);
    const x: number[] = [];
    const y: number[] = [];
    const block: number[] = [];
    const colour: number[] = [];
    const step = Math.max(1, glyphs.count / (limit * 0.86));
    for (let i = 0; i < glyphs.count; i += step) {
        const k = Math.floor(i);
        x.push(glyphs.x[k]);
        y.push(glyphs.y[k]);
        block.push(glyphs.block[k]);
        colour.push(glyphs.r[k], glyphs.g[k], glyphs.b[k]);
    }
    // The drawn marks and the cards' lines, in the chapter's ember.
    names.forEach((n, b) => {
        const el = elementOf(n)!;
        const put = (px: number, py: number) => {
            if (px < 0 || py < 0 || px > window.innerWidth || py > window.innerHeight) return;
            x.push(px - origin.left);
            y.push(py - origin.top);
            block.push(b);
            colour.push(1, 0.56, 0.24);
        };
        el.querySelectorAll("svg").forEach((s) => {
            const r = s.getBoundingClientRect();
            const count = Math.min(420, r.width * r.height * 0.4);
            for (let i = 0; i < count; i++) put(r.left + rand() * r.width, r.top + rand() * r.height);
        });
        el.querySelectorAll(".about-card, .about-entry-icon, .about-status").forEach((s) => {
            const r = s.getBoundingClientRect();
            const round = 2 * (r.width + r.height);
            for (let i = 0; i < round * 0.9; i++) {
                const at = rand() * round;
                if (at < r.width) put(r.left + at, r.top);
                else if (at < r.width * 2) put(r.left + at - r.width, r.bottom);
                else if (at < r.width * 2 + r.height) put(r.left, r.top + at - r.width * 2);
                else put(r.right, r.top + at - r.width * 2 - r.height);
            }
        });
    });
    const n = x.length;
    if (n < 16) return null;
    const box = names.map((name, b) => {
        const r = elementOf(name)!.getBoundingClientRect();
        let x0 = Infinity;
        let x1 = -Infinity;
        for (let i = 0; i < n; i++) {
            if (block[i] !== b) continue;
            x0 = Math.min(x0, x[i]);
            x1 = Math.max(x1, x[i]);
        }
        return { el: elementOf(name)!, left: r.left - origin.left, x0, x1, window: T.text[name] };
    });
    const pos = new Float32Array(n * 3);
    const time = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
        const b = box[block[i]];
        const [t0, t1] = b.window;
        const across = (x[i] - b.x0) / Math.max(1, b.x1 - b.x0);
        pos.set([x[i] / origin.width, y[i] / origin.height, 0], i * 3);
        time.set([t0 + (t1 - t0 - T.textEdge) * across + rand() * T.textEdge, rand() * 1000], i * 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("aTime", new THREE.BufferAttribute(time, 2));
    geometry.setAttribute("aColour", new THREE.BufferAttribute(Float32Array.from(colour), 3));
    return { key: pageKey(canvas), geometry, blocks: box.map((b) => ({ el: b.el, x0: b.x0 - b.left, x1: b.x1 - b.left, window: b.window })) };
}

/** Each block's own text gives way along the same front as its grains; `t` null: whole again. */
function maskBlocks(R: Read, t: number | null) {
    for (const b of R.blocks) {
        const style = b.el.style;
        if (t === null || t < b.window[0]) {
            if (style.maskImage) {
                style.removeProperty("mask-image");
                style.removeProperty("-webkit-mask-image");
            }
            if (style.visibility) style.removeProperty("visibility");
            continue;
        }
        if (t >= b.window[1]) {
            style.visibility = "hidden";
            continue;
        }
        const span = b.window[1] - b.window[0] - T.textEdge;
        const w = b.x1 - b.x0;
        const front = b.x0 + ((t - b.window[0]) / span) * w;
        const back = b.x0 + ((t - b.window[0] - T.textEdge) / span) * w;
        const mask = `linear-gradient(90deg, transparent ${back.toFixed(1)}px, #000 ${(front + 0.5).toFixed(1)}px)`;
        style.setProperty("mask-image", mask);
        style.setProperty("-webkit-mask-image", mask);
        if (style.visibility) style.removeProperty("visibility");
    }
}

export function PanelMatter() {
    const gl = useThree((s) => s.gl);
    const quality = useAboutQuality();
    const material = useMemo(
        () =>
            new THREE.ShaderMaterial({
                ...PANEL_MATTER_MATERIAL,
                uniforms: {
                    ...particleUniforms,
                    uStory: { value: new THREE.Vector3() },
                    uWindow: { value: new THREE.Vector4(0, 0, 1376, 768) },
                    uPx: { value: 1 },
                    uShare: { value: T.orbit.share },
                },
            }),
        [],
    );
    const points = useRef<THREE.Points>(null);
    const run = useRef({ read: null as Read | null, rest: 0, asked: false, falling: false });

    useEffect(() => {
        const R = run.current;
        return () => {
            if (R.read) maskBlocks(R.read, null);
            R.read?.geometry.dispose();
            R.read = null;
            material.dispose();
        };
    }, [material]);

    useFrame((state, delta) => {
        const R = run.current;
        const p = points.current;
        if (!p) return;
        const take = () => {
            R.read?.geometry.dispose();
            R.read = read(gl.domElement, T.matter.text[quality]);
            if (R.read) p.geometry = R.read.geometry;
        };
        const falling = collapseUniforms.uCT.value >= 0;
        if (!falling) {
            if (R.falling && R.read) maskBlocks(R.read, null);
            R.falling = false;
            p.visible = false;
            // At rest for a moment: read the page, when the browser has time, if it is not the page that was read last.
            const { from, to } = useExperience.getState();
            R.rest = from === "about" && to === "about" ? R.rest + delta : 0;
            if (R.rest < 0.8 || R.asked || R.read?.key === pageKey(gl.domElement)) return;
            R.asked = true;
            R.rest = 0;
            const now = () => {
                R.asked = false;
                if (points.current && collapseUniforms.uCT.value < 0 && !document.hidden) take();
            };
            if ("requestIdleCallback" in window) window.requestIdleCallback(now, { timeout: 1500 });
            else setTimeout(now, 60);
            return;
        }
        if (!R.falling) {
            R.falling = true;
            if (!R.read || R.read.key !== pageKey(gl.domElement)) take();
        }
        if (!R.read) return;
        const t = transition.elapsed;
        maskBlocks(R.read, t);
        p.visible = t >= 1.5 && t < T.orbit.handOver[1] + 0.1;
        const u = material.uniforms;
        (u.uWindow.value as THREE.Vector4).set(framing.cx - framing.wd / 2, framing.cy - framing.hd / 2, framing.wd, framing.hd);
        u.uPx.value = (state.size.height * gl.getPixelRatio()) / framing.hd;
    }, -44);

    return <points ref={points} name="about-panel-matter" material={material} renderOrder={31} frustumCulled={false} visible={false} />;
}
