import * as THREE from "three";
import type { PlatformStyle } from "@/config/projectStages";
import { seeded } from "@/three/scenes/skills/points";
import { VIEW_GLSL } from "@/three/scenes/skills/shaders";

/**
 * Projects: the platform a project is shown on. One material, and a shape for every style (config/projectStages.ts chooses):
 *
 *   forge     a round deck of dark metal with molten channels, a heavy rim with light bars, clamps
 *   atlas     a deck that is a map: streets that carry pulses outward, and a crown of separate plates round it
 *   lattice   no single deck at all: hexagonal plates at their own heights, joined by straight currents
 *
 * A shape is made of a few turned, bent and stamped parts, in units of the platform's radius (x right, y up, z toward the eye). Every
 * vertex carries its part: what it is, where on it (two numbers), and how fast it goes round.
 */
const DECK = 0;
const WALL = 1;
const METAL = 2;
const LAMP = 3;
const PLATE = 4;

class Shape {
    readonly pos: number[] = [];
    readonly nor: number[] = [];
    readonly part: number[] = [];
    private face(v: readonly (readonly number[])[], n: readonly (readonly number[])[], p: readonly (readonly number[])[]) {
        for (const i of [0, 1, 2, 0, 2, 3]) {
            this.pos.push(...v[i]);
            this.nor.push(...(n[i] ?? n[0]));
            this.part.push(...p[i]);
        }
    }
    /** A profile (radius, height, what the stretch up to here is) turned round the middle; few sides stay flat. */
    turned(profile: readonly (readonly [number, number, number])[], sides: number, spin = 0, at: readonly [number, number] = [0, 0], from = 0) {
        const flat = sides < 24;
        for (let j = 1; j < profile.length; j++) {
            const [r0, y0] = profile[j - 1];
            const [r1, y1, kind] = profile[j];
            const l = Math.hypot(r1 - r0, y1 - y0) || 1;
            const nr = -(y1 - y0) / l;
            const ny = (r1 - r0) / l;
            for (let i = 0; i < sides; i++) {
                const a = [(i / sides) * Math.PI * 2 + from, ((i + 1) / sides) * Math.PI * 2 + from];
                const p = (r: number, y: number, k: number) => [at[0] + Math.cos(a[k]) * r, y, at[1] + Math.sin(a[k]) * r];
                const n = (k: number) => {
                    const b = flat ? (a[0] + a[1]) / 2 : a[k];
                    return [Math.cos(b) * nr, ny, Math.sin(b) * nr];
                };
                const u = [i / sides, (i + 1) / sides];
                this.face([p(r0, y0, 0), p(r0, y0, 1), p(r1, y1, 1), p(r1, y1, 0)], [n(0), n(1), n(1), n(0)], [[kind, u[0], 0, spin], [kind, u[1], 0, spin], [kind, u[1], 1, spin], [kind, u[0], 1, spin]]);
            }
        }
    }
    /** A block bent round the middle. */
    bent(a0: number, a1: number, r0: number, r1: number, y0: number, y1: number, top: number, side: number, spin = 0) {
        const n = Math.max(2, Math.ceil((a1 - a0) / 0.09));
        const p = (a: number, r: number, y: number) => [Math.cos(a) * r, y, Math.sin(a) * r];
        for (let i = 0; i < n; i++) {
            const a = a0 + ((a1 - a0) * i) / n;
            const b = a0 + ((a1 - a0) * (i + 1)) / n;
            const u = [i / n, (i + 1) / n];
            const q = (k: number): number[][] => [[k, u[0], 0, spin], [k, u[1], 0, spin], [k, u[1], 1, spin], [k, u[0], 1, spin]];
            const out = [[Math.cos(a), 0, Math.sin(a)], [Math.cos(b), 0, Math.sin(b)], [Math.cos(b), 0, Math.sin(b)], [Math.cos(a), 0, Math.sin(a)]];
            this.face([p(a, r0, y1), p(b, r0, y1), p(b, r1, y1), p(a, r1, y1)], [[0, 1, 0]], q(top));
            this.face([p(a, r1, y0), p(b, r1, y0), p(b, r1, y1), p(a, r1, y1)], out, q(side));
            this.face([p(a, r0, y0), p(b, r0, y0), p(b, r0, y1), p(a, r0, y1)], out.map((v) => v.map((x) => -x)), q(METAL));
        }
        for (const [a, s] of [[a0, -1], [a1, 1]] as const) {
            const normal = [-Math.sin(a) * s, 0, Math.cos(a) * s];
            this.face([p(a, r0, y0), p(a, r1, y0), p(a, r1, y1), p(a, r0, y1)], [normal], [[METAL, 0, 0, spin], [METAL, 1, 0, spin], [METAL, 1, 1, spin], [METAL, 0, 1, spin]]);
        }
    }
    build() {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(this.pos), 3));
        g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(this.nor), 3));
        g.setAttribute("aPart", new THREE.BufferAttribute(Float32Array.from(this.part), 4));
        return g;
    }
}

const TAU = Math.PI * 2;
const SHAPES: Record<PlatformStyle, () => THREE.BufferGeometry> = {
    forge() {
        const s = new Shape();
        s.turned([[0, 0, DECK], [0.8, 0, DECK], [0.808, 0.011, METAL], [0.9, 0.011, PLATE], [0.912, -0.002, METAL], [0.985, -0.002, PLATE], [1, -0.012, METAL], [1, -0.05, WALL], [0.985, -0.058, METAL], [0.975, -0.068, LAMP], [0.955, -0.078, METAL], [0.93, -0.112, WALL], [0.8, -0.14, METAL], [0.62, -0.165, WALL], [0.5, -0.18, METAL], [0.34, -0.196, METAL], [0.32, -0.22, LAMP], [0, -0.25, METAL]], 144);
        // Clamps round the rim, and slim fins between them.
        for (let i = 0; i < 10; i++) {
            const a = (i / 10) * TAU + 0.17;
            s.bent(a - 0.1, a + 0.1, 0.925, 1.022, -0.062, 0.013, PLATE, WALL);
            s.bent(a + 0.24, a + 0.27, 0.97, 1.012, -0.085, 0.004, METAL, METAL);
            s.bent(a + 0.36, a + 0.39, 0.97, 1.012, -0.085, 0.004, METAL, METAL);
        }
        return s.build();
    },
    atlas() {
        const s = new Shape();
        s.turned([[0, 0, DECK], [0.79, 0, DECK], [0.8, -0.012, METAL], [0.8, -0.05, LAMP], [0.77, -0.075, METAL], [0.56, -0.13, WALL], [0.3, -0.17, METAL], [0, -0.18, METAL]], 144);
        // The crown: plates of unequal length, each at its own height, going slowly round.
        let a = 0;
        const steps = [0.62, 0.36, 0.8, 0.28, 0.5, 0.7, 0.33, 0.58, 0.44, 0.76, 0.3, 0.6];
        const whole = steps.reduce((x, y) => x + y, 0);
        steps.forEach((w, i) => {
            const b = a + (w / whole) * TAU;
            const y = 0.012 * Math.sin(i * 2.4) - 0.012;
            s.bent(a + 0.022, b - 0.022, 0.845, 0.955 + 0.045 * (i % 3 === 0 ? 1 : 0.4), y - 0.05, y, PLATE, WALL, 0.012);
            if (i % 2) s.bent(a + 0.05, b - 0.05, 1.04, 1.085, y - 0.034, y - 0.006, LAMP, METAL, -0.02);
            a = b;
        });
        s.turned([[0.86, -0.1, METAL], [0.93, -0.1, METAL], [0.94, -0.13, LAMP], [0.88, -0.15, METAL]], 96);
        return s.build();
    },
    lattice() {
        const s = new Shape();
        const hex = (x: number, z: number, y: number, r: number, tall: number) =>
            s.turned([[0, y, DECK], [r * 0.9, y, DECK], [r * 0.955, y - 0.014, LAMP], [r * 0.955, y - tall, WALL], [r * 0.8, y - tall - 0.02, LAMP], [0, y - tall - 0.03, METAL]], 6, 0, [x, z], Math.PI / 6);
        const R = 0.335;
        const W = R * Math.sqrt(3);
        hex(0, 0, 0.02, R, 0.09);
        const heights = [-0.012, 0.012, -0.02, 0.006, -0.006, 0.016];
        for (let i = 0; i < 6; i++) hex(Math.cos((i / 6) * TAU) * W, Math.sin((i / 6) * TAU) * W, heights[i], R, 0.07 + 0.03 * (i % 2));
        // Smaller ones that have come loose, or not yet arrived.
        const loose = [[1.0, 0.42, -0.06, 0.13], [1.13, 0.1, 0.05, 0.085], [0.98, -0.48, 0.03, 0.11], [-1.02, 0.4, 0.02, 0.1], [-1.14, 0.06, -0.07, 0.13], [-0.96, -0.5, 0.07, 0.085], [0.52, 1.02, -0.09, 0.09], [-0.56, 1.0, -0.05, 0.075], [1.32, 0.34, 0.12, 0.05], [-1.33, 0.3, 0.1, 0.055]] as const;
        for (const [x, z, y, r] of loose) hex(x, z, y, r, 0.03 + r * 0.25);
        return s.build();
    },
};
export const platformShape = (style: PlatformStyle) => SHAPES[style]();

/** Hexagonal columns for the foot of the page, highest at its corners, in the platform's own material (the unit is half the design frame). */
export function columnsShape() {
    const s = new Shape();
    const rnd = seeded(83);
    const r = 0.062;
    const W = r * Math.sqrt(3);
    for (let j = 0; j < 4; j++) {
        for (let i = -13; i <= 13; i++) {
            const x = (i + (j % 2) / 2) * W * 1.03;
            const z = 0.12 - j * r * 1.545;
            const side = Math.max(0, Math.abs(x) - 0.42);
            const y = side * side * 0.62 * (0.75 + 0.5 * rnd()) + 0.05 * rnd() * side + 0.012 * rnd() + j * 0.012;
            if (rnd() < 0.12) continue;
            s.turned([[0, y, METAL], [r * 0.84, y, METAL], [r * 0.9, y - 0.006, rnd() < 0.45 ? LAMP : METAL], [r * 0.95, y - 0.018, METAL], [r * 0.95, y - 0.34, METAL]], 6, 0, [x, z], Math.PI / 6);
        }
    }
    // A few that stand free of the rest.
    for (const [x, z, y, k] of [[-1.13, 0.02, 0.42, 0.8], [-0.93, -0.1, 0.34, 0.5], [1.1, 0, 0.45, 0.85], [0.9, -0.12, 0.33, 0.55], [1.24, -0.15, 0.56, 0.6]] as const)
        s.turned([[0, y - 0.05, METAL], [r * k * 0.2, y, METAL], [r * k * 0.86, y, METAL], [r * k * 0.95, y - 0.012, LAMP], [r * k * 0.95, y - 0.07, WALL], [r * k * 0.8, y - 0.085, LAMP], [0, y - 0.13, METAL]], 6, 0, [x, z], Math.PI / 6);
    return s.build();
}
export const PLATFORM_STYLES: Record<PlatformStyle, number> = { forge: 0, atlas: 1, lattice: 2 };

export const PLATFORM_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
attribute vec4 aPart;     // what it is, where on it (u, v), how fast it goes round (rad/s)
uniform vec4 uStand;      // place (design px), radius, how far it is tipped toward the eye
uniform vec2 uRise;       // 0..1: how far it has come up; its lights
uniform float uTime;
varying vec3 vP, vN, vL; varying vec4 vPart; varying float vNear;
void main() {
  float a = aPart.w * uTime, ca = cos(a), sa = sin(a);
  mat3 T = mat3(ca, 0.0, sa, 0.0, 1.0, 0.0, -sa, 0.0, ca);
  vec3 p = T * position; vL = T * normal; vPart = aPart; vP = position;
  float c = cos(uStand.w), s = sin(uStand.w);
  vN = vec3(vL.x, vL.y * c - vL.z * s, vL.z * c + vL.y * s);
  vec3 q = vec3(p.x, p.y * c - p.z * s, p.z * c + p.y * s);
  float near = 1.0 / (1.0 - q.z * 0.2); vNear = q.z;
  gl_Position = toClip(uStand.xy + vec2(q.x, -q.y) * near * uStand.z);
  gl_Position.z = clamp(-0.97 - q.z * 0.016, -0.999, -0.95);
}`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uWeave, uStone;
uniform vec4 uStand;
uniform vec2 uRise;
uniform vec3 uGlowC, uSparkC, uSun;
uniform float uTime, uStyle;
varying vec3 vP, vN, vL; varying vec4 vPart; varying float vNear;
const float TAU = 6.28318531;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// A line of width w at distance d, as bright when it is thinner than a pixel as its share of it.
float line(float d, float w) { float f = fwidth(d) + 1e-5; return clamp((w - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, w * 2.0 / f); }
vec2 hexCell(vec2 p, out vec2 id) {
  const vec2 s = vec2(1.7320508, 3.0);
  vec4 c = floor(vec4(p, p - vec2(0.8660254, 1.5)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  bool first = dot(h.xy, h.xy) < dot(h.zw, h.zw);
  id = first ? c.xy : c.zw + 0.5;
  return first ? h.xy : h.zw;
}
// To the nearest side of the cell (0 on it), cells of circumradius 1 with a corner up.
float hexSide(vec2 q) { q = abs(q); return 0.8660254 - max(q.x, dot(q, vec2(0.5, 0.8660254))); }
void main() {
  float kind = floor(vPart.x + 0.5), u = vPart.y, v = vPart.z;
  vec3 n = normalize(vN);
  if (n.z < 0.0) n = -n;
  vec2 p = vP.xz; float r = length(p);
  // Its lights come on from the middle outward.
  float on = smoothstep(0.0, 0.35, uRise.y * 1.95 - r * 1.1);
  float an = atan(p.y, p.x), lap = an / TAU;
  float grain = texture2D(uStone, kind > 0.5 && kind < 1.5 ? vec2(u * 14.0, vP.y * 5.0) : p * 2.3).g;
  float worn = textureLod(uWeave, p * 0.45 + 0.3, 2.0).z;
  vec3 metal = vec3(0.026, 0.022, 0.034) * (0.45 + 1.2 * grain) * (0.6 + 0.8 * worn);
  float glow = 0.0, hot = 0.0, seam = 0.0;
  if (kind < 0.5) {
    // The deck, by style.
    if (uStyle < 0.5) {
      // Molten channels, one within another; the melt creeps round in them.
      float R0 = r + 0.004 * sin(an * 24.0) * step(0.5, r);
      vec4 W = textureLod(uWeave, vec2(lap * 3.0 - uTime * 0.006, r * 1.7), 2.0);
      vec4 V = textureLod(uWeave, vec2(lap * 2.0 + uTime * 0.0045, r * 0.8 + 0.4), 3.0);
      float broken = smoothstep(0.02, 0.05, abs(fract(lap * 8.0 + 0.5) - 0.5));
      glow += line(R0 - 0.735, 0.0085) + 0.8 * line(R0 - 0.60, 0.013) * broken + 0.75 * line(R0 - 0.46, 0.007) + 0.6 * line(R0 - 0.30, 0.010) * broken + 0.35 * line(R0 - 0.655, 0.0028) + 0.3 * line(R0 - 0.40, 0.0025);
      glow *= 0.45 + 1.1 * W.z + 0.6 * V.y;
      hot = smoothstep(0.40, 0.75, V.z) * smoothstep(0.62, 0.60, r) * smoothstep(0.44, 0.47, r) * (0.12 + 0.6 * W.x);
      seam = line(fract(lap * 16.0 + 0.5) - 0.5, 0.004) * step(0.3, r) + line(r - 0.53, 0.002) + line(r - 0.69, 0.002);
    } else if (uStyle < 1.5) {
      // Streets: a net of cells, some joints open; pulses run outward along it, from need to need.
      vec2 id; vec2 q = hexCell(p * 9.0 + 0.35 * (vec2(textureLod(uWeave, p * 0.6, 3.0).z, textureLod(uWeave, p.yx * 0.6 + 0.4, 3.0).z) - 0.5), id);
      float side = hexSide(q), k = h1(id + 3.0);
      float road = line(side, 0.026) * (0.30 + 0.7 * step(0.35, k));
      float pulse = pow(0.5 + 0.5 * sin(r * 17.0 - uTime * 1.5 + textureLod(uWeave, p * 0.4, 3.0).z * 5.0), 7.0);
      glow = road * (0.30 + 1.9 * pulse) + 0.8 * line(r - 0.74, 0.006) + 0.6 * line(r - 0.42, 0.004) + 0.5 * line(r - 0.2, 0.004);
      hot = exp(-dot(q, q) * 26.0) * step(0.80, k) * (0.5 + 0.8 * sin(uTime * 0.9 + k * 40.0));
      seam = line(fract(lap * 12.0 + 0.5) - 0.5, 0.003) * step(0.45, r);
      metal *= 0.7 + 0.8 * step(0.62, h1(id + 9.0));
    } else {
      // Modules: small hexagons on every plate, whole groups of them lit in turn, and straight currents from plate to plate.
      vec2 id; vec2 q = hexCell(p * 21.0, id);
      float side = hexSide(q), k = h1(id + 7.0), wave = h1(id + floor(uTime * 0.35 + k * 6.0) * 3.1);
      glow = line(side, 0.035) * 0.42;
      hot = smoothstep(0.02, 0.10, side) * step(0.86, wave) * 0.30 * (0.5 + 0.5 * sin(uTime * 0.35 * TAU + k * TAU * 6.0 - 1.57));
      for (int i = 0; i < 3; i++) {
        float t = float(i) * 1.0471976 + 0.5235988; vec2 d = vec2(cos(t), sin(t)), e = vec2(-d.y, d.x);
        float along = dot(p, d), off = dot(p, e);
        glow += line(off, 0.006) * (0.45 + 2.4 * pow(fract(along * 0.8 - uTime * 0.16 + float(i) * 0.37), 9.0));
      }
      seam = 0.0;
    }
  } else if (kind < 1.5) {
    // Walls: panels, and light bars in some of them.
    float cells = uStyle < 0.5 ? 24.0 : uStyle < 1.5 ? 6.0 : 4.0;
    float c = u * cells, f = fract(c), k = h1(vec2(floor(c), 4.0 + floor(r * 9.0)));
    seam = line(f - 0.5 + 0.5 * step(0.5, f) - 0.5 * step(f, 0.5), 0.02);
    float inX = smoothstep(0.10, 0.12, f) * (1.0 - smoothstep(0.88, 0.90, f));
    glow = inX * line(v - 0.42, 0.085) * step(uStyle < 0.5 ? 0.5 : 0.2, k) * 1.5;
    if (uStyle > 1.5) glow = line(v - 0.28, 0.05) * 0.9 + inX * line(v - 0.7, 0.03) * step(0.4, k) * 0.7;
    metal *= 0.6 + 0.8 * k;
  } else if (kind < 2.5) {
    metal *= 0.75;
  } else if (kind < 3.5) {
    glow = (uStyle < 0.5 ? 0.75 : uStyle < 1.5 ? 0.30 : 0.42) + 0.35 * textureLod(uWeave, vec2(lap * 2.0 - uTime * 0.01, 0.3), 3.0).z;
  } else {
    // Plates: a lit edge, and small marks.
    float c = lap * 72.0, k = h1(vec2(floor(c), 2.0));
    glow = line(v - 0.9, 0.035) * 0.8 + line(fract(c) - 0.5, 0.05) * step(0.88, k) * step(0.35, v) * step(v, 0.6) * 0.6;
    seam = line(fract(lap * 24.0) - 0.5, 0.004);
  }
  float diff = max(0.0, dot(n, uSun)), fres = pow(1.0 - max(0.0, n.z), 3.0);
  vec3 h = normalize(uSun + vec3(0.0, 0.0, 1.0));
  // It is lit by its own channels (from above and round the rim), by the star behind the world, and by the world's glow.
  float own = on * (kind < 0.5 ? 0.35 + 0.65 * smoothstep(0.85, 0.2, r) : 0.35);
  vec3 c = metal * (vec3(1.0, 0.80, 0.86) * diff * 1.7 + vec3(0.42, 0.34, 0.6) + uGlowC * own * 0.9 + uSparkC * 0.3);
  c += mix(vec3(0.9, 0.7, 0.8), uGlowC, 0.55) * (pow(max(0.0, dot(n, h)), 30.0) * 0.14 + fres * 0.05) * (0.4 + grain) * (0.35 + 0.65 * on);
  c *= 1.0 - 0.7 * seam;
  // Its light: hot in the middle of a line, its own colour round it.
  float L = (glow * 1.15 + hot * 0.9) * on;
  c += uGlowC * L * 1.25 + vec3(1.0, 0.86, 0.72) * pow(L, 2.6) * (uStyle < 0.5 ? 0.30 : 0.12) + uSparkC * hot * on * 0.35;
  // The far side of the deck stands in the haze between it and the world.
  c = mix(c, uGlowC * 0.022 * (0.4 + 0.6 * on), 0.45 * smoothstep(0.2, -1.0, vNear));
  float there = smoothstep(0.0, 0.55, uRise.x);
  gl_FragColor = vec4(mix(uSparkC * 0.03, c, smoothstep(0.1, 0.9, uRise.x)) * there, there);
}`,
    side: THREE.DoubleSide,
};
