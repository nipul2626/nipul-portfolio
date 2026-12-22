import * as THREE from "three";
import { NEBULA_GLSL } from "@/three/scenes/opening/matter";

/**
 * Phase 4 (4B-5): the shared singularity (blueprint section 9, "Handoff to Skills"). It owns the black hole's state (centre, shadow, ring,
 * disc tilt, orbital time, intensity), the orbits its surviving matter settles on, and the drawing of the hole itself: the shadow, a thin
 * photon ring and the hot inner disc (modelled on the opening's blackHole.ts, which is not changed; its palette GLSL is imported read-only).
 *
 * Ownership passes without a rebuild: About claims the singularity while it collapses and offers it once the hole is stable. Skills (a
 * later phase) claims it on mount, so no frame goes without the black hole; if nobody claims it, About keeps drawing it.
 */
export interface SingularityState {
    /** Centre (design px) and depth (designToWorld depth). */
    x: number;
    y: number;
    depth: number;
    /** Shadow radius now and at rest (design px). */
    shadow: number;
    shadowFinal: number;
    /** 0..1: the photon ring, and the hot inner disc. */
    ring: number;
    disc: number;
    /** Disc inclination and roll (rad); Einstein radius in shadow radii. */
    inc: number;
    roll: number;
    lens: number;
    /** Orbital time (s): the disc turns with it. */
    tau: number;
    /** Overall light, 0..1. */
    intensity: number;
}

export const singularity: { state: SingularityState; owner: string | null; offered: boolean } = {
    state: { x: 688, y: 384, depth: 900, shadow: 0, shadowFinal: 44, ring: 0, disc: 0, inc: 1.22, roll: -0.12, lens: 1.15, tau: 0, intensity: 1 },
    owner: null,
    offered: false,
};

/** Takes the singularity (About while it collapses; Skills on mount). Returns false if another owner holds it and has not offered it. */
export function claimSingularity(owner: string): boolean {
    if (singularity.owner && singularity.owner !== owner && !singularity.offered) return false;
    singularity.owner = owner;
    singularity.offered = false;
    return true;
}

/** The owner's hole is stable: another chapter may take it over. */
export function offerSingularity(owner: string) {
    if (singularity.owner === owner) singularity.offered = true;
}

export function releaseSingularity(owner: string) {
    if (singularity.owner === owner) {
        singularity.owner = null;
        singularity.offered = false;
    }
}

/** Uniforms every shader that places matter on the disc shares (written once a frame by the owner). */
export const singularityUniforms = {
    uHole: { value: new THREE.Vector3(688, 384, 900) },
    uShadowR: { value: 0 },
    uShadowF: { value: 44 },
    uInc: { value: 1.22 },
    uRoll: { value: -0.12 },
    uLensK: { value: 1.15 },
    uTau: { value: 0 },
    uDiscR: { value: new THREE.Vector3(1.6, 6.2, 2.2) },
    uSlots: { value: 1 },
};

export function syncSingularityUniforms(rMin: number, rMax: number, rate: number, slots: number) {
    const s = singularity.state;
    const u = singularityUniforms;
    u.uHole.value.set(s.x, s.y, s.depth);
    u.uShadowR.value = s.shadow;
    u.uShadowF.value = s.shadowFinal;
    u.uInc.value = s.inc;
    u.uRoll.value = s.roll;
    u.uLensK.value = s.lens;
    u.uTau.value = s.tau;
    u.uDiscR.value.set(rMin, rMax, rate);
    u.uSlots.value = slots;
}

/**
 * Orbits. Slot k (0..uSlots-1) of the surviving matter has its own orbit, a pure function of k: radius (in final shadow radii), phase,
 * height over the disc and colour. orbitAt gives its screen offset from the hole (design px) and its depth offset (behind the hole's plane
 * is positive), at orbital time tau; the matter turns at the Kepler rate, so inner orbits run faster and the streams shear into arcs.
 */
export const ORBIT_GLSL = /* glsl */ `
${NEBULA_GLSL}
uniform vec3 uHole;
uniform float uShadowR, uShadowF, uInc, uRoll, uLensK, uTau, uSlots;
uniform vec3 uDiscR;   // radius range (shadow radii), Kepler rate at 2 radii (rad/s)
// Hoskins' hash: stays uncorrelated for slot numbers in the hundreds of thousands (a sin hash does not at float precision, and
// neighbouring slots then line up).
float sHash(float n) { float p = fract(n * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec4 orbitOf(float slot) {
  float a = sHash(slot * 1.37 + 0.11), b = sHash(slot * 2.71 + 0.53), c = sHash(slot * 0.93 + 0.77);
  float R = mix(uDiscR.x, uDiscR.y, pow(a, 1.7));
  return vec4(R, b * 6.2831853, (c - 0.5) * 0.08 * R, sHash(slot * 3.17 + 0.29));
}
float orbitRate(float R) { return uDiscR.z * pow(R / 2.0, -1.5); }
// screen offset (design px), depth offset (depth units; + is behind the hole's plane)
vec3 discPoint(float R, float ang, float h) {
  vec2 p = vec2(cos(ang), sin(ang)) * R * uShadowF;
  float ci = cos(uInc), si = sin(uInc);
  vec2 scr = vec2(p.x, p.y * ci + h * uShadowF * si);
  float c = cos(uRoll), s = sin(uRoll);
  scr = vec2(c * scr.x - s * scr.y, s * scr.x + c * scr.y);
  float dz = (p.y * si - h * uShadowF * ci) * ${(2 * Math.tan(THREE.MathUtils.degToRad(15)) / 768).toFixed(8)} * uHole.z;
  return vec3(scr, dz);
}
vec3 orbitAt(float slot, float tau) {
  vec4 o = orbitOf(slot);
  return discPoint(o.x, o.y + orbitRate(o.x) * tau, o.z);
}
// The disc's colours: amber and gold near the hole, pink, magenta and violet further out (the opening's palette).
vec3 orbitColour(float slot) {
  vec4 o = orbitOf(slot);
  float hue = 0.1 + (o.x - uDiscR.x) / (uDiscR.y - uDiscR.x) * 0.55 + o.w * 0.12;
  return nebula(hue) * mix(1.4, 0.7, (o.x - uDiscR.x) / (uDiscR.y - uDiscR.x));
}
// Matter behind the hole's plane is seen bent around the shadow: its image moves outward (closed-form lens, deeper = fully bent).
vec2 lensed(vec2 off, float behind) {
  float e = uLensK * uShadowR;
  float k = smoothstep(0.0, 80.0, behind);
  float r = length(off);
  if (e <= 0.0 || k <= 0.0 || r < 1e-3) return off;
  float ri = 0.5 * (r + sqrt(r * r + 4.0 * k * e * e));
  return off / r * ri;
}
`;

const FULLSCREEN_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** The ring and the hot inner disc, added over the frame (the shadow is a real disc at the hole's depth, so matter in front stays visible). */
const HOLE_FRAG = /* glsl */ `
${ORBIT_GLSL}
uniform vec2 uRes;
uniform vec4 uFrame;
uniform float uRing, uDisc, uIntensity;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), u.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), u.x), u.y); }
vec2 rollv(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
vec3 innerDisc(vec2 q, bool backHalf) {
  vec2 u = rollv(q, -uRoll);
  float ci = max(cos(uInc), 0.05);
  vec2 xy = vec2(u.x, u.y / ci);
  if ((xy.y < 0.0) != backHalf) return vec3(0.0);
  float R = length(xy) / max(uShadowR, 1e-3);
  float band = smoothstep(1.2, 1.45, R) * (1.0 - smoothstep(1.7, 2.8, R));
  if (band <= 0.0) return vec3(0.0);
  float a = atan(xy.y, xy.x);
  float turn = uTau * 3.2 / pow(R, 1.5);
  vec2 ring = vec2(cos(a - turn), sin(a - turn));
  float flow = smoothstep(0.25, 0.85, vn(ring * 2.2 + R * 1.7) * 0.6 + vn(ring * 5.5 + R * 3.1 + 7.0) * 0.4);
  float dop = clamp(1.0 - 0.75 * cos(a) * sin(uInc), 0.25, 1.9);
  float hue = 0.1 + (R - 1.2) * 0.32 + flow * 0.22 + 0.06 * sin(a * 3.0 - turn * 2.0);
  return nebula(hue) * band * (0.25 + flow) * dop * dop;
}
void main() {
  vec2 dpx = vec2(uFrame.x + (gl_FragCoord.x / uRes.x - 0.5) * uFrame.z, uFrame.y + (0.5 - gl_FragCoord.y / uRes.y) * uFrame.w);
  vec2 d = dpx - uHole.xy;
  float r = length(d);
  if (uShadowR < 0.5) discard;
  float outside = smoothstep(uShadowR * 0.985, uShadowR * 1.02, r);
  vec3 light = vec3(0.0);
  float w = max(uShadowR * 0.03, 0.8);
  float a = atan(d.y, d.x) - uRoll;
  float ring = exp(-pow((r - uShadowR * 1.03) / w, 2.0)) + 0.35 * exp(-pow((r - uShadowR * 1.08) / (w * 2.5), 2.0));
  float flick = 0.7 + 0.6 * vn(vec2(a * 6.0 - uTau * 2.0, uTau * 0.5));
  float side = clamp(1.0 - 0.6 * cos(a) * sin(uInc), 0.3, 1.7);
  vec3 ringCol = nebula(0.33 + 0.14 * sin(a * 2.0 - uTau * 0.7) + 0.08 * sin(a * 5.0 + uTau * 0.3));
  light += ringCol * ring * flick * side * uRing * 1.8;
  if (uDisc > 0.0) {
    vec3 disc = innerDisc(d, false);
    // The far half's main image (two fixed-point steps of the lens equation, as the opening does).
    float e = uLensK * uShadowR;
    vec2 dir = d / max(r, 1e-3);
    vec2 src = d;
    float kb = 1.0;
    for (int i = 0; i < 2; i++) {
      src = dir * (r - e * e * kb / max(r, 1e-3));
      vec2 u = rollv(src, -uRoll);
      float depth = (u.y / max(cos(uInc), 0.05)) * sin(uInc);
      kb = smoothstep(0.0, 80.0, -depth);
    }
    disc += innerDisc(src, true) * outside;
    light += disc * uDisc;
  }
  light *= uIntensity;
  float peak = max(light.r, max(light.g, light.b));
  vec3 col = light * ((1.0 - exp(-peak)) / max(peak, 1e-4));
  gl_FragColor = vec4(pow(max(col, 0.0), vec3(1.0 / 2.2)), 1.0);   // additive (SRC_ALPHA, ONE): alpha 1 adds the light as it is
}
`;

/** The surviving matter as one buffer (from the moment the hole is stable): slot k at orbitAt(k), drawn as light. */
const BUFFER_VERT = /* glsl */ `
${ORBIT_GLSL}
uniform float uPxu, uPx, uIntensity;
varying vec3 vCol;
void main() {
  float slot = float(gl_VertexID);
  vec3 o = orbitAt(slot, uTau);
  vec2 scr = uHole.xy + lensed(o.xy, o.z);
  float depth = uHole.z + o.z;
  vec3 p = vec3((scr.x - 688.0) * uPxu * depth, -(scr.y - 384.0) * uPxu * depth, -depth);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  vCol = orbitColour(slot) * uIntensity;
  gl_PointSize = max(1.0, 1.6 * uPx * uHole.z / depth);
}
`;
export const POINT_FRAG = /* glsl */ `
varying vec3 vCol;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard; gl_FragColor = vec4(vCol * exp(-r2 * 2.5), 1.0); }
`;

export interface SingularityDraw {
    /** The black disc at the hole's depth (opaque: it hides what is behind the hole's plane). */
    shadow: THREE.Mesh;
    /** Ring and inner disc, over the frame. */
    hole: THREE.Mesh;
    /** The settled matter (count = slots). */
    buffer: THREE.Points;
    holeUniforms: Record<string, THREE.IUniform>;
    bufferUniforms: Record<string, THREE.IUniform>;
    update: (frame: THREE.Vector4, res: THREE.Vector2, px: number) => void;
    dispose: () => void;
}

/** Creates the drawing of the hole and its settled matter (the owner adds the objects to its world). */
export function createSingularityDraw(slots: number, pxu: number): SingularityDraw {
    const holeUniforms: Record<string, THREE.IUniform> = {
        ...singularityUniforms,
        // The hole's own on-screen radius (the owner may push its world toward the hole, which enlarges it on screen).
        uShadowR: { value: 0 },
        uRes: { value: new THREE.Vector2(1, 1) },
        uFrame: { value: new THREE.Vector4(688, 384, 1376, 768) },
        uRing: { value: 0 },
        uDisc: { value: 0 },
        uIntensity: { value: 1 },
    };
    const tri = new THREE.BufferGeometry();
    tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const hole = new THREE.Mesh(
        tri,
        new THREE.ShaderMaterial({
            uniforms: holeUniforms,
            vertexShader: FULLSCREEN_VERT,
            fragmentShader: HOLE_FRAG,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        }),
    );
    hole.frustumCulled = false;
    hole.renderOrder = 40;
    hole.name = "singularity-hole";
    hole.raycast = () => {};

    const disc = new THREE.CircleGeometry(1, 96);
    const shadow = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }));
    shadow.name = "singularity-shadow";
    shadow.frustumCulled = false;
    shadow.raycast = () => {};

    const bufferUniforms: Record<string, THREE.IUniform> = { ...singularityUniforms, uPxu: { value: pxu }, uPx: { value: 1 }, uIntensity: { value: 1 } };
    const g = new THREE.BufferGeometry();
    // The vertex index is the slot; a position attribute is still needed for the draw count.
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(slots * 3), 3));
    const buffer = new THREE.Points(
        g,
        new THREE.ShaderMaterial({
            uniforms: bufferUniforms,
            vertexShader: BUFFER_VERT,
            fragmentShader: POINT_FRAG,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        }),
    );
    buffer.frustumCulled = false;
    buffer.renderOrder = 30;
    buffer.name = "singularity-buffer";

    return {
        shadow,
        hole,
        buffer,
        holeUniforms,
        bufferUniforms,
        update(frame, res, px) {
            const s = singularity.state;
            (holeUniforms.uFrame.value as THREE.Vector4).copy(frame);
            (holeUniforms.uRes.value as THREE.Vector2).copy(res);
            holeUniforms.uShadowR.value = s.shadow;
            holeUniforms.uRing.value = s.ring;
            holeUniforms.uDisc.value = s.disc;
            holeUniforms.uIntensity.value = s.intensity;
            bufferUniforms.uPx.value = px;
            bufferUniforms.uIntensity.value = s.intensity;
            const r = s.shadow * pxu * s.depth;
            shadow.visible = r > 0;
            shadow.scale.set(Math.max(r, 1e-4), Math.max(r, 1e-4), 1);
            shadow.position.set((s.x - 688) * pxu * s.depth, -(s.y - 384) * pxu * s.depth, -s.depth);
        },
        dispose() {
            tri.dispose();
            disc.dispose();
            g.dispose();
            (hole.material as THREE.Material).dispose();
            (shadow.material as THREE.Material).dispose();
            (buffer.material as THREE.Material).dispose();
        },
    };
}
