import * as THREE from "three";

/**
 * Phase 4 (4B-5): the shared singularity (blueprint section 9, "Handoff to Skills"). It owns the black hole's state (centre, shadow, ring,
 * disc tilt, orbital time, intensity) and the orbits that matter falling in from another chapter settles on. The hole itself is drawn in
 * one place only: Skills' picture (scenes/skills/rig.ts), which reads this state whoever owns it.
 *
 * Ownership passes without a rebuild. S5: About claims the singularity as it starts to fall together (About to Skills) and writes its state
 * while it grows; once it is stable About offers it, and Skills takes it, at that very state, and turns it from then on.
 */
export interface SingularityState {
    /** Centre (design px) and depth (designToWorld depth). */
    x: number;
    y: number;
    depth: number;
    /** Shadow radius now and at rest (design px). */
    shadow: number;
    shadowFinal: number;
    /** 0..1: the photon ring, and the disc. */
    ring: number;
    disc: number;
    /** Disc inclination (0 = face on; its far half stands above the hole) and roll (rad); Einstein radius in shadow radii. */
    inc: number;
    roll: number;
    lens: number;
    /** Orbital time (s): the disc turns with it. */
    tau: number;
    /** Overall light, 0..1. */
    intensity: number;
}

export const singularity: { state: SingularityState; owner: string | null; offered: boolean } = {
    state: { x: 684, y: 378, depth: 900, shadow: 0, shadowFinal: 84, ring: 0, disc: 0, inc: 1.33, roll: -0.2, lens: 1.15, tau: 0, intensity: 1 },
    owner: null,
    offered: false,
};

/** Takes the singularity. Returns false if another owner holds it and has not offered it. */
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

/**
 * Uniforms every shader that carries matter to the disc shares: the state above, placed in the falling chapter's own design px (the hole
 * stands where Skills' composition puts it on this screen, which is not the same design px on phones).
 */
export const singularityUniforms = {
    uHole: { value: new THREE.Vector3(684, 378, 900) },
    /** Shadow radius now and at rest, in the falling chapter's design px. */
    uShadowR: { value: 0 },
    uShadowF: { value: 84 },
    uInc: { value: 0 },
    uRoll: { value: 0 },
    uLensK: { value: 1.15 },
    uTau: { value: 0 },
    /** Orbit radii: inner, outer (shadow radii), and how much wider than that they are now. */
    uDiscR: { value: new THREE.Vector3(1.12, 3.3, 1) },
};

/**
 * Orbits. Slot k of the matter that is caught has its own orbit, a pure function of k: radius (in final shadow radii), phase, height over
 * the disc. The plane is Skills' own (accretion.ts, points.ts): x right, y up, z toward us; the far half is seen above the hole, matter in
 * front moves to the right, and inner orbits run faster (SKILLS_RATE is the disc's rate there, in shadow radii).
 */
const SKILLS_RATE = 0.4 * Math.pow(2.598076 / 2.38, -1.5);
export const ORBIT_GLSL = /* glsl */ `
uniform vec3 uHole;
uniform float uShadowR, uShadowF, uInc, uRoll, uLensK, uTau;
uniform vec3 uDiscR;
// Hoskins' hash: stays uncorrelated for slot numbers in the hundreds of thousands (a sin hash does not at float precision, and
// neighbouring slots then line up).
float sHash(float n) { float p = fract(n * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec4 orbitOf(float slot) {
  float a = sHash(slot * 1.37 + 0.11), b = sHash(slot * 2.71 + 0.53), c = sHash(slot * 0.93 + 0.77);
  float R = mix(uDiscR.x, uDiscR.y, pow(a, 1.45));
  return vec4(R, b * 6.2831853, (c - 0.5) * 0.10 * R, sHash(slot * 3.17 + 0.29));
}
float orbitRate(float R) { return ${SKILLS_RATE.toFixed(6)} * pow(R, -1.5); }
// screen offset (design px, y down), depth offset (depth units; + is behind the hole's plane)
vec3 discPoint(float R, float ang, float h) {
  vec2 p = vec2(cos(ang), sin(ang)) * R * uShadowF;
  float ci = cos(uInc), si = sin(uInc), hh = h * uShadowF;
  vec2 scr = vec2(p.x, -(p.y * ci + hh * si));
  float c = cos(uRoll), s = sin(uRoll);
  scr = vec2(c * scr.x - s * scr.y, s * scr.x + c * scr.y);
  float dz = (p.y * si - hh * ci) * ${((2 * Math.tan(THREE.MathUtils.degToRad(15))) / 768).toFixed(8)} * uHole.z;
  return vec3(scr, dz);
}
// Skills' fire and violet (points.ts), as display light: white gold at the hole, orange, crimson, then magenta and violet far out.
vec3 matterFire(float x) {
  vec3 c = mix(vec3(0.62, 0.10, 0.52), vec3(0.96, 0.20, 0.26), smoothstep(0.0, 0.35, x));
  c = mix(c, vec3(1.0, 0.45, 0.13), smoothstep(0.3, 0.7, x));
  return mix(c, vec3(1.0, 0.74, 0.46), smoothstep(0.7, 1.0, x));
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

/** A soft round grain of light. */
export const POINT_FRAG = /* glsl */ `
varying vec3 vCol;
void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q); if (r2 > 1.0) discard; gl_FragColor = vec4(vCol * exp(-r2 * 2.5), 1.0); }
`;
