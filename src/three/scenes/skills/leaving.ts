import * as THREE from "three";
import { SKILLS } from "@/config/skills";
import { CATEGORIES, TECHNOLOGIES } from "@/config/skillsData";
import { SKILLS_TO_PROJECTS as J } from "@/config/skillsToProjects";
import type { Quality } from "@/state/experience";
import { readGlyphs } from "@/three/scenes/about/transition/glyphs";
import { skillsDom } from "@/ui/skills/dom";
import { ICON_GRID, LABEL_ROW, labelShare } from "./atlas";
import { startOf } from "./departure";
import type { SkillsLayout } from "./layout";
import { COUNT, orbits } from "./orbits";
import { seeded } from "./points";
import { VIEW_GLSL } from "./shaders";

/**
 * Skills, leaving for Projects: everything that is a thing (technologies, their labels, the words) comes apart into grains that spiral into
 * the hole. A thing is eaten away along a ragged front (`eroded`, bodies.ts and labels.ts read it too), and each grain is let go exactly
 * where and when the front passes it, so matter is never there twice and never missing. A grain's path is a pure function of the clock.
 */
export const ERODE_GLSL = /* glsl */ `
// When the front reaches a place of a body (q: in its radii): 0 first, 1 last. The side toward the hole goes first.
float eroded(vec2 q, vec2 toHole, float seed) {
  float n = textureLod(uWeave, q * 0.17 + vec2(seed, seed * 3.7), 2.0).z;
  return clamp(0.12 + 0.76 * smoothstep(0.25, 0.75, n) * 0.62 + 0.30 * (0.5 - 0.5 * dot(q, toHole)), 0.0, 1.0);
}
`;

const MATTER = Object.keys(J.words) as (keyof typeof J.words)[];

export const LEAVING_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
uniform sampler2D uWeave;
${VIEW_GLSL}
${ERODE_GLSL}
uniform float uClock, uShadowR, uInc, uRoll, uPx;
uniform vec3 uFall;                 // seconds of a fall: the first, the last; how tightly it winds
uniform vec4 uBody[${COUNT}];       // the bodies: place, radius, when each begins
attribute vec3 aLeave;              // a word's grain: when it leaves; or a body's: 0 mark, 1 rim, 2 inside. Then a number of its own, and the body (-1: a word)
attribute vec3 aColour;
varying vec3 vCol;
void main() {
  vCol = vec3(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;
  float seed = aLeave.y, birth = aLeave.x;
  vec2 from = position.xy;
  if (aLeave.z > -0.5) {
    vec4 B = uBody[int(aLeave.z + 0.5)];
    float big = smoothstep(17.0, 34.0, B.z);
    vec2 q = aLeave.x < 0.5 ? mix(from * 0.66, from * 0.44 + vec2(0.0, -0.2), big) : from;
    birth = B.w + ${J.bodies.lasts.toFixed(2)} * eroded(q, -normalize(B.xy), fract(aLeave.z * 0.61803));
    from = B.xy + q * B.z;
  }
  float age = uClock - birth;
  if (age < 0.0) return;
  float late = clamp((birth - 2.3) / 3.9, 0.0, 1.0);
  float far = length(from);
  float lasts = mix(uFall.x, uFall.y, late) * (0.80 + 0.4 * fract(seed * 7.13)) * (0.72 + far / 1100.0);
  float u = age / lasts;
  if (u >= 1.0) return;
  // It loosens, hangs for a moment, then goes faster and faster; the turn grows as the radius shrinks.
  float down = u * u * (0.35 + 0.65 * u);
  float r = mix(far, uShadowR * 0.72, down);
  float a = atan(from.y, from.x) + uFall.z * log(max(far, 1.0) / max(r, 1.0)) + 0.16 * down * sin(seed * 40.0);
  vec2 p = vec2(cos(a), sin(a)) * r;
  // Loose at first, in threads later.
  float loose = min(age * 1.6, 1.0) * (1.0 - down);
  p += loose * 15.0 * (0.4 + fract(seed * 3.7)) * vec2(sin(seed * 91.0 + age * 1.1), cos(seed * 57.0 + age * 0.9));
  // Near the hole it keeps to the disc's plane.
  float flat_ = smoothstep(uShadowR * 4.0, uShadowR * 1.6, r);
  float c = cos(uRoll), s = sin(uRoll);
  vec2 e = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  e.y *= mix(1.0, max(cos(uInc), 0.30), flat_ * 0.85);
  p = vec2(c * e.x - s * e.y, s * e.x + c * e.y);
  float heat = smoothstep(0.10, 0.95, down);
  vec3 hot = mix(vec3(1.0, 0.20, 0.42), vec3(1.7, 0.82, 0.30), fract(seed * 5.3));
  float light = (0.85 + 1.5 * heat) * smoothstep(0.0, 0.10, age + 0.05) * (1.0 - smoothstep(0.93, 1.0, u));
  // Behind the shadow's edge there is nothing to see.
  light *= smoothstep(uShadowR * 0.92, uShadowR * 1.12, length(p));
  float size = mix(1.25, 1.0, u) * (0.75 + 0.9 * pow(fract(seed * 11.7), 5.0) * 1.6);
  float px = size * uPx;
  vCol = mix(aColour, hot, clamp(heat * 1.3, 0.0, 0.92)) * light * min(1.0, px * px / 1.3);
  gl_Position = toClip(p);
  gl_PointSize = max(px, 1.15) * 1.7;
}`,
    fragmentShader: /* glsl */ `
varying vec3 vCol;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  if (d > 1.0) discard;
  gl_FragColor = vec4(vCol * exp(-d * 3.0) * (1.0 - d), 0.0);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    premultipliedAlpha: true,
};

function pack(pos: number[], leave: number[], colour: number[]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(pos), 3));
    g.setAttribute("aLeave", new THREE.BufferAttribute(Float32Array.from(leave), 3));
    g.setAttribute("aColour", new THREE.BufferAttribute(Float32Array.from(colour), 3));
    return g;
}

/** The technologies' grains: on their marks, their rims and in their glass. The same for every departure, so they are built with the rig. */
export function buildBodyGrains(quality: Quality, icons: THREE.DataTexture): THREE.BufferGeometry {
    const rnd = seeded(777);
    const each = Math.floor((J.matter[quality] * 0.52) / COUNT);
    const { data, width, height } = icons.image as { data: Uint8Array; width: number; height: number };
    const cw = width / ICON_GRID.cols;
    const ch = height / ICON_GRID.rows;
    const pos: number[] = [];
    const leave: number[] = [];
    const colour: number[] = [];
    for (let i = 0; i < COUNT; i++) {
        const cx = (i % ICON_GRID.cols) * cw;
        const cy = Math.floor(i / ICON_GRID.cols) * ch;
        for (let n = 0; n < each; n++) {
            const k = n / each;
            if (k < 0.46) {
                let u = 0.5;
                let v = 0.5;
                for (let tries = 0; tries < 24; tries++) {
                    u = rnd();
                    v = rnd();
                    if (data[Math.floor(cy + v * ch) * width + Math.floor(cx + u * cw)] > 110) break;
                }
                pos.push(u * 2 - 1, v * 2 - 1, 0);
                leave.push(0, rnd(), i);
                colour.push(1.3, 0.66 + 0.2 * rnd(), 0.2);
            } else {
                const a = rnd() * Math.PI * 2;
                const rim = k < 0.74;
                const r = rim ? 0.95 + 0.06 * rnd() : Math.sqrt(rnd()) * 0.95;
                pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
                leave.push(rim ? 1 : 2, rnd(), i);
                if (rim) colour.push(0.95, 0.26 + 0.2 * rnd(), 0.65);
                else colour.push(0.42, 0.10, 0.62);
            }
        }
    }
    return pack(pos, leave, colour);
}

interface Block {
    el: HTMLElement;
    window: readonly [number, number];
    /** The lit part (px from the element's own left side), and whether its right side goes first. */
    x0: number;
    x1: number;
    fromRight: boolean;
}

const elementOf = (name: string) => document.querySelector<HTMLElement>(`.skills .skills-${name}`);

/**
 * One departure: it reads the words' own pixels in the first moments of the journey, one block a frame, and hands each its front (a mask on
 * the element, so a letter is either text or matter). `bodies` are taken where they are when their time comes.
 */
export class Leaving {
    readonly bodies = Array.from({ length: COUNT }, () => new THREE.Vector4(0, 0, 1, 1e6));
    /** How far each technology and each label is eaten away, 0..1. */
    readonly gone = new Float32Array(COUNT);
    readonly labelGone = new Float32Array(CATEGORIES.length);
    geometry: THREE.BufferGeometry | null = null;
    private order: number[] | null = null;
    private readonly blocks: Block[] = [];
    private readonly pos: number[] = [];
    private readonly leave: number[] = [];
    private readonly colour: number[] = [];
    private next = 0;

    constructor(
        private readonly quality: Quality,
        private readonly text: THREE.DataTexture,
    ) {}

    step(t: number, canvas: HTMLCanvasElement, layout: SkillsLayout) {
        if (!this.order) {
            // The nearest go first.
            const B = orbits.bodies;
            this.order = Array.from({ length: COUNT }, (_, i) => i).sort((a, b) => Math.hypot(B.x[a], B.y[a]) - Math.hypot(B.x[b], B.y[b]) + ((a * 37) % 11) - ((b * 37) % 11));
        }
        // The words: one block a frame while the disc is still only gathering speed; all that is left at once if there is no more time.
        const hurry = t > J.words.next[0] - 0.4;
        while (this.next <= MATTER.length && !this.geometry) {
            if (this.next < MATTER.length) this.read(MATTER[this.next], canvas, layout);
            else {
                this.labels(t);
                this.geometry = pack(this.pos, this.leave, this.colour);
            }
            this.next++;
            if (!hurry) break;
        }
        const B = orbits.bodies;
        this.order.forEach((i, k) => {
            const birth = startOf(J.bodies, k, COUNT);
            const v = this.bodies[i];
            if (t < birth || v.w > 1e5) v.set(B.x[i], B.y[i], B.r[i], birth);
            this.gone[i] = Math.min(1, Math.max(0, (t - birth) / J.bodies.lasts));
            const el = skillsDom.bodies[i];
            if (el) el.style.opacity = this.gone[i] > 0 ? String(Math.max(0, 1 - this.gone[i] * 1.6)) : "";
        });
        for (let k = 0; k < this.labelGone.length; k++) this.labelGone[k] = Math.min(1, Math.max(0, (t - startOf(J.labels, k, this.labelGone.length)) / J.labels.lasts));
        for (const b of this.blocks) mask(b, t);
    }

    private read(name: keyof typeof J.words, canvas: HTMLCanvasElement, layout: SkillsLayout) {
        const el = elementOf(name);
        if (!el || el.offsetParent === null) return;
        const origin = canvas.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        const screen = new DOMRect(0, 0, window.innerWidth, window.innerHeight);
        const clip = new DOMRect(Math.max(0, box.left - 4), Math.max(0, box.top - 4), 0, 0);
        clip.width = Math.min(screen.right, box.right + 60) - clip.x;
        clip.height = Math.min(screen.bottom, box.bottom + 4) - clip.y;
        const g = readGlyphs([[el]], origin, clip);
        if (!g.count) return;
        const rnd = seeded(name.length * 1000 + 7);
        const { x0, x1 } = g.box;
        const w = J.words[name];
        const fromRight = (x0 + x1) / 2 < layout.hx;
        const share = { panel: 0.2, intro: 0.1, views: 0.06, next: 0.02 }[name];
        const step = Math.max(1, g.count / (J.matter[this.quality] * share));
        for (let i = 0; i < g.count; i += step) {
            const k = Math.floor(i);
            const across = (fromRight ? x1 - g.x[k] : g.x[k] - x0) / Math.max(1, x1 - x0);
            this.pos.push((g.x[k] - layout.hx) / layout.s, (g.y[k] - layout.hy) / layout.s, 0);
            this.leave.push(w[0] + (w[1] - w[0] - J.textEdge) * across + rnd() * J.textEdge, rnd(), -1);
            this.colour.push(g.r[k] * 0.95, g.g[k] * 0.9, g.b[k] * 0.85);
        }
        const left = box.left - origin.left;
        this.blocks.push({ el, window: w, x0: x0 - left, x1: x1 - left, fromRight });
    }

    /** The category labels: grains on their letters, where each will be when its time comes. */
    private labels(t: number) {
        const { data, width } = this.text.image as { data: Uint8Array; width: number };
        const rnd = seeded(4242);
        const each = Math.floor((J.matter[this.quality] * 0.1) / CATEGORIES.length);
        const height = (LABEL_ROW / 40) * SKILLS.lane.labelSize;
        const p = { x: 0, y: 0, nx: 0, ny: 0 };
        orbits.tracks.labels.forEach((label, k) => {
            const track = orbits.tracks.lanes[label.lane];
            const birth = startOf(J.labels, k, CATEGORIES.length);
            const speed = track.length / track.spec.period;
            const centre = label.centre + orbits.laneTurn[label.lane] + speed * Math.max(0, birth + J.labels.lasts / 2 - t);
            track.point(track.angleAt(centre), 0, p);
            const way = p.y < 0 ? 1 : -1;
            for (let n = 0; n < each; n++) {
                let u = 0.5;
                let v = 0.5;
                for (let tries = 0; tries < 24; tries++) {
                    u = rnd();
                    v = rnd();
                    if (data[(k * LABEL_ROW + Math.floor(v * LABEL_ROW)) * width + Math.floor(u * labelShare[k] * width)] > 110) break;
                }
                track.point(track.angleAt(centre + way * (u - 0.5) * 2 * label.half), (0.5 - v) * way * height, p);
                this.pos.push(p.x, p.y, 0);
                this.leave.push(birth + J.labels.lasts * u, rnd(), -1);
                this.colour.push(1.0, 0.58, 0.8);
            }
        });
    }

    dispose() {
        this.geometry?.dispose();
        for (const b of this.blocks) {
            for (const name of ["mask-image", "-webkit-mask-image", "visibility"]) b.el.style.removeProperty(name);
        }
        for (const el of skillsDom.bodies) if (el) el.style.opacity = "";
    }
}

/** A block gives way along the same front as its grains. */
function mask(b: Block, t: number) {
    const [t0, t1] = b.window;
    const style = b.el.style;
    if (t < t0) return;
    if (t >= t1) {
        style.visibility = "hidden";
        return;
    }
    const span = t1 - t0 - J.textEdge;
    const w = b.x1 - b.x0;
    const at = (k: number) => (b.fromRight ? b.x1 - k * w : b.x0 + k * w);
    const front = at((t - t0) / span);
    const back = at((t - t0 - J.textEdge) / span);
    const lo = b.fromRight ? `#000 ${front.toFixed(1)}px, transparent ${back.toFixed(1)}px` : `transparent ${back.toFixed(1)}px, #000 ${front.toFixed(1)}px`;
    const image = `linear-gradient(90deg, ${lo})`;
    style.setProperty("mask-image", image);
    style.setProperty("-webkit-mask-image", image);
}
