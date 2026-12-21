/**
 * Phase 3B: the vortex. One Points draw of GPU particles (the NR mark, then the spiral) and one disc for the dark core and its accretion
 * ring. Written as plain three.js objects with their own shaders so the black-hole language can be reused later (Skills, Phase 6).
 *
 * Space. Everything is placed in Arrival's design space: a design pixel (x, y) at relative depth z sits where Arrival's own
 * design-to-world conversion puts it at depth z * DEPTH. The vortex turns about the ray through its centre. "Pull" is the distance the
 * opening's world has travelled toward the viewer, as a fraction of DEPTH: a point at relative depth z appears at depth z - pull, so its
 * offset from the axis grows on screen as 1 / (z - pull). The camera itself never moves.
 *
 * Blending. Particles add light. The core disc darkens what is under it and adds the ring's light (premultiplied: one, one-minus-alpha).
 * Nothing writes or tests depth: the opening's layers are drawn after Arrival, in a fixed order (renderOrder), see OpeningScene.tsx.
 */
import * as THREE from "three";
import { CENTRE, PXU } from "@/config/arrival";
import { OPENING } from "@/config/opening";

/** World units of relative depth 1. Only the ratio to the camera matters; this keeps the opening well inside the camera's near and far. */
export const DEPTH = 100;

const C = OPENING.palette;

/** Shared GLSL: design pixel offset from the axis at relative depth z, with the world pulled toward the viewer, to a world position. */
export const PLACE_GLSL = /* glsl */ `
uniform vec2 uAxis;      // design pixel the opening's axis passes through
uniform float uPull;     // distance travelled toward the viewer (fraction of DEPTH)
const float PXU = ${PXU.toFixed(12)};
const float DEPTH = ${DEPTH.toFixed(1)};
const vec2 CENTRE = vec2(${CENTRE.x.toFixed(1)}, ${CENTRE.y.toFixed(1)});
vec3 place(vec2 off, float zz) {
    vec2 d = (uAxis - CENTRE) * zz + off;
    return vec3(d.x * PXU * DEPTH, -d.y * PXU * DEPTH, -zz * DEPTH);
}
`;

const PARTICLE_VERT = /* glsl */ `
${PLACE_GLSL}
uniform float uTime;       // opening time (s)
uniform float uSpin;       // accumulated spiral phase (s at the Form rate)
uniform vec2 uCentre;      // the vortex centre (design px)
uniform vec2 uMarkCentre;  // the mark's centre (design px)
uniform float uMarkScale;
uniform float uMarkIn;     // 0..1 the particle mark appears
uniform vec2 uPeel;        // the mark peels into the arms between these times (s); x > 1e3 means never
uniform vec2 uEmerge;      // the spiral's particles ignite between these times (s)
uniform float uField;      // 0..1 the spiral's particles (not the mark)
uniform float uMarkAlpha;  // 0..1 the mark's particles
uniform float uCore;       // the core radius at relative depth 1 (design px)
uniform float uPxPerDesign;// device pixels per design pixel
uniform float uFade;       // 0..1 everything (skip)

attribute vec4 aSeed;      // radial parameter, arm, depth, random
attribute vec3 aMark;      // offset from the mark centre (design px), and 0 (spiral), 1 (letter) or 2 (bracket)
attribute float aTone;

varying vec3 vColor;
varying float vAlpha;

const float TAU = 6.2831853;

vec3 palette(float t) {
    vec3 ember = vec3(${C.ember.join(", ")});
    vec3 gold = vec3(${C.gold.join(", ")});
    vec3 pale = vec3(${C.pale.join(", ")});
    vec3 violet = vec3(${C.violet.join(", ")});
    vec3 magenta = vec3(${C.magenta.join(", ")});
    if (t < 0.45) return mix(ember, gold, t / 0.45);
    if (t < 0.85) return mix(gold, pale, (t - 0.45) / 0.4);
    if (t < 0.93) return violet;
    return magenta;
}

float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }

// Position on the spiral at the current phase, as an offset from the vortex centre (design px at relative depth 1).
vec2 spiral(vec4 s, out float r) {
    float u = s.x;
    r = mix(36.0, 820.0, pow(u, 0.8));
    float arm = floor(s.y * 3.0) * TAU / 3.0;
    float spread = (fract(s.w * 7.13) - 0.5) * (0.22 + 0.38 * u) + (fract(s.y * 17.0) - 0.5) * 0.18;
    float wind = log(r / 36.0) * 2.2;           // logarithmic arms, pitch about 24 degrees
    float omega = 1.25 * pow(90.0 / r, 0.85) + 0.12; // inner rings turn faster, so layers slide past each other
    float a = arm + wind + spread - uSpin * omega;
    return vec2(cos(a), sin(a)) * r;
}

void main() {
    float isMark = step(0.5, aMark.z);
    float r;
    vec2 arm = spiral(aSeed, r);
    float z = 1.0 + (aSeed.z - 0.5) * (0.25 + 0.75 * aSeed.x) * 1.1;
    float alpha;
    vec2 off;
    vec3 col = palette(aTone);

    if (isMark > 0.5) {
        // The mark: at the HTML mark's place, then peeling along a curve into the inner arms.
        vec2 home = uMarkCentre + aMark.xy * uMarkScale - uCentre;
        float p0 = uPeel.x + (uPeel.y - uPeel.x - 0.8) * fract(aSeed.w * 3.7 + aMark.x * 0.013);
        float k = ease((uTime - p0) / 0.8);
        vec2 mid = mix(home, arm, 0.5) + vec2(-home.y, home.x) * 0.35;
        off = mix(mix(home, mid, k), mix(mid, arm, k), k);
        z = mix(1.0, z, k);
        vec3 markCol = aMark.z > 1.5 ? vec3(${C.bracket.join(", ")}) : vec3(${C.ink.join(", ")});
        col = mix(markCol, col, k);
        alpha = uMarkIn * uMarkAlpha * (aMark.z > 1.5 ? 0.95 : 0.85);
    } else {
        // The spiral: each particle ignites at its own moment, further out and deeper, and winds in.
        float e0 = uEmerge.x + (uEmerge.y - uEmerge.x - 0.5) * aSeed.w;
        float k = ease((uTime - e0) / 0.9);
        float a0 = atan(arm.y, arm.x) + 1.3;
        vec2 from = vec2(cos(a0), sin(a0)) * r * (1.5 + aSeed.y);
        off = mix(from, arm, k);
        z = mix(z + 0.5, z, k);
        alpha = k * uField * mix(1.4, 0.55, aSeed.x);
    }

    float zz = z - uPull;
    // Passed the viewer, or about to: gone.
    alpha *= smoothstep(0.03, 0.18, zz);
    zz = max(zz, 0.03);

    // Seen from the camera, offsets grow as 1 / zz. Behind the core's plane, light bends around the core (lensing) and the core hides
    // what is directly behind it.
    vec2 screen = off / zz;
    float coreScreen = uCore / max(1.0 - uPull, 0.03);
    if (z > 1.0 && coreScreen > 0.5) {
        float rs = length(screen);
        float bent = rs + coreScreen * coreScreen / max(rs, 1.0) * 0.55;
        screen *= bent / max(rs, 1e-3);
        alpha *= smoothstep(coreScreen * 1.02, coreScreen * 1.25, bent);
    }
    off = screen * zz;

    vec3 world = place(uCentre - uAxis + off, zz);
    vec4 mv = modelViewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mv;

    float size = (isMark > 0.5 ? 1.6 : mix(1.5, 3.4, fract(aSeed.w * 13.1))) / zz;
    float px = size * uPxPerDesign;
    gl_PointSize = clamp(px, 1.0, 48.0);
    vColor = col;
    // Points smaller than a pixel keep their light by getting dimmer, not by vanishing.
    vAlpha = alpha * uFade * min(1.0, px * px);
}
`;

const PARTICLE_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    if (d > 1.0) discard;
    float glow = exp(-d * 4.0) + 0.6 * exp(-d * 18.0);
    gl_FragColor = vec4(vColor * glow * vAlpha, 1.0);
}
`;

const RING_VERT = /* glsl */ `
${PLACE_GLSL}
uniform vec2 uCentre;
uniform float uExtent;
varying vec2 vOff;
void main() {
    // The disc lies in the vortex's plane (relative depth 1, pulled toward the viewer); its offsets are design pixels at that depth.
    vOff = position.xy * uExtent;
    vec3 world = place(uCentre - uAxis + vOff, max(1.0 - uPull, 0.03));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
}
`;

const RING_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSpin;
uniform float uCore;
uniform float uCoreAlpha;
uniform float uRing;
uniform float uFade;
varying vec2 vOff;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; }
    return s;
}

void main() {
    float r = length(vOff);
    float c = max(uCore, 1e-3);
    float x = r / c;
    float a = atan(vOff.y, vOff.x);
    // The core: dark, with a soft edge.
    float core = (1.0 - smoothstep(0.82, 1.0, x)) * uCoreAlpha;
    // The accretion ring: brightest just outside the core, flowing (inner parts faster), one side brighter.
    float turn = uSpin * (1.6 / max(x, 0.6));
    vec2 q = vec2(a * 3.0 + turn, x * 3.2);
    float flow = fbm(vec2(cos(a - turn), sin(a - turn)) * 2.2 + vec2(x * 3.0, 0.0)) * 0.9 + fbm(q) * 0.4;
    float band = exp(-pow((x - 1.32) / 0.34, 2.0)) + 0.35 * exp(-pow((x - 1.9) / 0.55, 2.0));
    float side = 1.0 + 0.75 * cos(a + 2.4);
    vec3 ember = vec3(${C.ember.join(", ")});
    vec3 gold = vec3(${C.gold.join(", ")});
    vec3 pale = vec3(${C.pale.join(", ")});
    vec3 ringCol = mix(ember, mix(gold, pale, smoothstep(0.7, 1.1, flow)), smoothstep(0.3, 0.8, flow));
    vec3 light = ringCol * band * flow * side * 1.35;
    // Violet and magenta strands stretched along their orbit.
    float strands = smoothstep(0.62, 0.86, fbm(vec2(a * 9.0 - turn * 2.5, x * 26.0)));
    float zone = smoothstep(1.35, 1.7, x) * (1.0 - smoothstep(2.2, 2.9, x));
    vec3 vio = mix(vec3(${C.violet.join(", ")}), vec3(${C.magenta.join(", ")}), noise(vec2(a * 2.0, x)));
    light += vio * strands * zone * 0.9;
    light *= uRing * smoothstep(0.9, 1.0, x) * (1.0 - smoothstep(2.6, 3.4, x));
    gl_FragColor = vec4(light * uFade, core * uFade);
}
`;

export interface Vortex {
    points: THREE.Points;
    disc: THREE.Mesh;
    /** Writes the mark's sampled points into the first particles. */
    setMark: (points: Float32Array, count: number) => void;
    uniforms: Record<string, THREE.IUniform>;
    ringUniforms: Record<string, THREE.IUniform>;
    dispose: () => void;
}

/** A deterministic random sequence, so every visit draws the same vortex. */
function rng(seed: number) {
    let s = seed;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

export function createVortex(count: number, markCount: number): Vortex {
    const rand = rng(20261220);
    const seed = new Float32Array(count * 4);
    const mark = new Float32Array(count * 3);
    const tone = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        const isMark = i < markCount;
        // The mark's particles end in the inner arms; the rest fill the disc, denser toward the centre.
        seed[i * 4] = isMark ? rand() * 0.22 : Math.pow(rand(), 1.35);
        seed[i * 4 + 1] = rand();
        seed[i * 4 + 2] = rand();
        seed[i * 4 + 3] = rand();
        // About 85% ember and gold, 15% violet and magenta.
        tone[i] = rand() < 0.15 ? 0.86 + rand() * 0.14 : rand() * 0.84;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    const markAttr = new THREE.BufferAttribute(mark, 3);
    geometry.setAttribute("aMark", markAttr);
    geometry.setAttribute("aTone", new THREE.BufferAttribute(tone, 1));

    const uniforms: Record<string, THREE.IUniform> = {
        uAxis: { value: new THREE.Vector2(CENTRE.x, CENTRE.y) },
        uPull: { value: 0 },
        uTime: { value: 0 },
        uSpin: { value: 0 },
        uCentre: { value: new THREE.Vector2(CENTRE.x, CENTRE.y) },
        uMarkCentre: { value: new THREE.Vector2(CENTRE.x, CENTRE.y) },
        uMarkScale: { value: 1 },
        uMarkIn: { value: 0 },
        uPeel: { value: new THREE.Vector2(1e4, 1e4) },
        uEmerge: { value: new THREE.Vector2(0, 1) },
        uField: { value: 0 },
        uMarkAlpha: { value: 0 },
        uCore: { value: 0 },
        uPxPerDesign: { value: 1 },
        uFade: { value: 1 },
    };
    const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: PARTICLE_VERT,
        fragmentShader: PARTICLE_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.name = "opening-vortex";

    const ringUniforms: Record<string, THREE.IUniform> = {
        uAxis: uniforms.uAxis,
        uPull: uniforms.uPull,
        uCentre: uniforms.uCentre,
        uTime: uniforms.uTime,
        uSpin: uniforms.uSpin,
        uCore: uniforms.uCore,
        uExtent: { value: 1 },
        uCoreAlpha: { value: 0 },
        uRing: { value: 0 },
        uFade: uniforms.uFade,
    };
    const discMaterial = new THREE.ShaderMaterial({
        uniforms: ringUniforms,
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        transparent: true,
        // The design-to-world conversion flips y, which reverses the triangles' winding.
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), discMaterial);
    disc.frustumCulled = false;
    disc.name = "opening-core";

    return {
        points,
        disc,
        uniforms,
        ringUniforms,
        setMark(src, n) {
            mark.fill(0);
            mark.set(src.subarray(0, Math.min(n, markCount) * 3));
            markAttr.needsUpdate = true;
        },
        dispose() {
            geometry.dispose();
            material.dispose();
            disc.geometry.dispose();
            discMaterial.dispose();
        },
    };
}
