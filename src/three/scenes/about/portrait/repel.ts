import * as THREE from "three";
import { PORTRAIT, PORTRAIT_REPEL } from "@/config/about";

/** Texels per row of the state textures: point i lives at (i % W, i / W). The vertex shaders use the same layout. */
export const REPEL_WIDTH = 512;

const SIM_VERTEX = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/**
 * One step of every point's spring (refinement 4B-R1). Each texel is one portrait point: its reference (u, v, seed) never changes, the state
 * is its offset from that reference and its velocity, in design px (z: toward the camera). The cursor is a repulsive source floating just in
 * front of the portrait's relief: points near it are pushed away in 3D (outward and back into depth), with a smooth Gaussian falloff that is
 * exactly zero past `cut` radii; a spring pulls every point back to its reference, damped, so it returns there and nowhere else. A point
 * with no force on it and almost at rest is set to exactly zero, so the face comes back exactly as it was.
 */
const SIM_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D uRef;        // (u, v, seed, used)
uniform sampler2D uOffset;     // offset (design px), last step
uniform sampler2D uVelocity;   // velocity (design px / s), last step
uniform sampler2D uData;       // the portrait's data picture: G = relief
uniform vec2 uOrigin, uSize;
uniform float uRelief;         // design px of relief at G = 1
uniform vec4 uCursor;          // portrait-local design px (x, y), cursor depth (design px toward the camera), force scale 0..1
uniform vec4 uForce;           // radius (px), strength (px / s^2), cut (radii), max offset (px)
uniform vec4 uSpring;          // omega (rad / s), damping ratio, mass spread low, mass spread high
uniform vec2 uShape;           // share of the push that goes back into depth, jitter (px)
uniform float uDt;
in vec2 vUv;
layout(location = 0) out vec4 oOffset;
layout(location = 1) out vec4 oVelocity;
float h1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
void main() {
  ivec2 ij = ivec2(gl_FragCoord.xy);
  vec4 ref = texelFetch(uRef, ij, 0);
  vec3 x = texelFetch(uOffset, ij, 0).xyz;
  vec3 v = texelFetch(uVelocity, ij, 0).xyz;
  if (ref.w < 0.5) { oOffset = vec4(0.0); oVelocity = vec4(0.0); return; }
  float seed = ref.z;
  vec3 P = vec3(uOrigin + ref.xy * uSize, texture(uData, ref.xy).g * uRelief);
  // Repulsion from the cursor, in 3D. A small fixed jitter per point keeps points right under the cursor from all leaving one way.
  vec3 q = P + x - uCursor.xyz;
  q.xy += (vec2(h1(seed * 3.1), h1(seed * 5.7)) - 0.5) * uShape.y;
  // Distance in 3D (the relief counts: the nose is nearer the cursor than the cheek), at half weight in depth.
  float r = length(vec3(q.xy, q.z * 0.5));
  // Direction: outward across the picture, and back into depth by uShape.x of that.
  vec3 dir = normalize(vec3(normalize(q.xy + vec2(1e-4, 0.0)), -uShape.x));
  float R = uForce.x;
  float fall = r < R * uForce.z ? exp(-2.5 * (r * r) / (R * R)) : 0.0;
  fall *= uCursor.w;
  // Heavier and lighter grains (mass), and slightly different springs, so the matter parts and returns with a little life of its own.
  float m = mix(uSpring.z, uSpring.w, h1(seed * 11.3));
  float w = uSpring.x * mix(0.82, 1.18, h1(seed * 17.9));
  vec3 a = (fall > 0.0 ? dir * uForce.y * fall / m : vec3(0.0)) - w * w * x - 2.0 * uSpring.y * w * v;
  // Semi-implicit Euler, two half steps (stable for omega * dt well past these values).
  float h = uDt * 0.5;
  for (int i = 0; i < 2; i++) {
    v += a * h;
    x += v * h;
    a = (fall > 0.0 ? dir * uForce.y * fall / m : vec3(0.0)) - w * w * x - 2.0 * uSpring.y * w * v;
  }
  // Never so far that the face stops reading as itself.
  float len = length(x);
  if (len > uForce.w) { x *= uForce.w / len; v *= 0.5; }
  // Back home: exactly zero once free and still.
  if (fall <= 0.0 && dot(x, x) < 0.0004 && dot(v, v) < 0.01) { x = vec3(0.0); v = vec3(0.0); }
  oOffset = vec4(x, 0.0);
  oVelocity = vec4(v, 0.0);
}
`;

/**
 * 4C perf: the spring simulation's material options (it draws into the two-target state). Shared with the program warm-up
 * (prepare/programs.ts), so the program compiled ahead of the transition is exactly this one.
 */
export const REPEL_MATERIAL: THREE.ShaderMaterialParameters = {
    glslVersion: THREE.GLSL3,
    vertexShader: SIM_VERTEX,
    fragmentShader: SIM_FRAGMENT,
    depthTest: false,
    depthWrite: false,
};

const CLEAR_KEEP = new THREE.Color();

const stateTarget = (w: number, h: number) => {
    const rt = new THREE.WebGLRenderTarget(w, h, {
        count: 2,
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        generateMipmaps: false,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
    });
    for (const t of rt.textures) t.colorSpace = THREE.NoColorSpace;
    return rt;
};

/**
 * The portrait's cursor repulsion (refinement 4B-R1): a GPU spring per point (base and sparkle layers), in two ping-pong state targets of
 * REPEL_WIDTH x rows texels. The reference positions are the points' own attributes, copied once into a float texture; nothing per point
 * lives on the CPU or in React, and nothing is allocated per frame. While the cursor is away and every point has come home, the simulation
 * stops and the vertex shaders skip the offset entirely (`active` false).
 */
export class PortraitRepel {
    readonly rows: number;
    private readonly ref: THREE.DataTexture;
    private readonly targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
    private current = 0;
    private readonly material: THREE.ShaderMaterial;
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly quad: THREE.Mesh;
    /** Seconds since the force was last on. */
    private quiet = 1e9;
    private needsClear = true;
    /** False while every point rests exactly at its reference. */
    active = false;

    constructor(layers: THREE.BufferGeometry[], data: THREE.Texture) {
        const total = layers.reduce((n, g) => n + g.getAttribute("position").count, 0);
        this.rows = Math.max(1, Math.ceil(total / REPEL_WIDTH));
        const ref = new Float32Array(REPEL_WIDTH * this.rows * 4);
        let i = 0;
        for (const g of layers) {
            const p = g.getAttribute("position") as THREE.BufferAttribute;
            for (let k = 0; k < p.count; k++, i++) ref.set([p.getX(k), p.getY(k), p.getZ(k), 1], i * 4);
        }
        this.ref = new THREE.DataTexture(ref, REPEL_WIDTH, this.rows, THREE.RGBAFormat, THREE.FloatType);
        this.ref.minFilter = this.ref.magFilter = THREE.NearestFilter;
        this.ref.generateMipmaps = false;
        this.ref.needsUpdate = true;
        this.targets = [stateTarget(REPEL_WIDTH, this.rows), stateTarget(REPEL_WIDTH, this.rows)];
        const P = PORTRAIT_REPEL;
        this.material = new THREE.ShaderMaterial({
            ...REPEL_MATERIAL,
            uniforms: {
                uRef: { value: this.ref },
                uOffset: { value: null },
                uVelocity: { value: null },
                uData: { value: data },
                uOrigin: { value: new THREE.Vector2(...PORTRAIT.origin) },
                uSize: { value: new THREE.Vector2(...PORTRAIT.size) },
                uRelief: { value: PORTRAIT.relief },
                uCursor: { value: new THREE.Vector4() },
                uForce: { value: new THREE.Vector4(P.radius, P.strength, P.cut, P.maxOffset) },
                uSpring: { value: new THREE.Vector4(P.stiffness, P.damping, P.mass[0], P.mass[1]) },
                uShape: { value: new THREE.Vector2(P.depthPush, P.jitter) },
                uDt: { value: 0 },
            },
        });
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
        this.quad.frustumCulled = false;
        this.scene.add(this.quad);
    }

    /** The offsets the vertex shaders read this frame. */
    get texture() {
        return this.targets[this.current].textures[0];
    }

    /**
     * Advances every spring by `dt` (capped). `x`, `y`: the cursor in the portrait's own design px; `force`: 0..1 (the cursor's eased
     * presence). Cheap when idle: nothing is drawn.
     */
    step(gl: THREE.WebGLRenderer, dt: number, x: number, y: number, depth: number, force: number) {
        // A force this weak moves nothing visibly (under 0.05 px of hollow); from here the springs only finish bringing points home.
        if (force > 2e-3) this.quiet = 0;
        else this.quiet += dt;
        const running = this.quiet < PORTRAIT_REPEL.idleAfter;
        if (!running) {
            // Everything has come home (the shader zeroes resting points; the clear makes sure of it once).
            if (this.active || this.needsClear) this.clear(gl);
            this.active = false;
            return;
        }
        if (this.needsClear) this.clear(gl);
        if (dt <= 0) return;
        const u = this.material.uniforms;
        const src = this.targets[this.current];
        const dst = this.targets[1 - this.current];
        u.uOffset.value = src.textures[0];
        u.uVelocity.value = src.textures[1];
        (u.uCursor.value as THREE.Vector4).set(x, y, depth, force > 2e-3 ? force : 0);
        u.uDt.value = Math.min(dt, PORTRAIT_REPEL.maxStep);
        const previous = gl.getRenderTarget();
        gl.setRenderTarget(dst);
        gl.render(this.scene, this.camera);
        gl.setRenderTarget(previous);
        this.current = 1 - this.current;
        this.active = true;
    }

    private clear(gl: THREE.WebGLRenderer) {
        const previous = gl.getRenderTarget();
        const colour = gl.getClearColor(CLEAR_KEEP);
        const alpha = gl.getClearAlpha();
        gl.setClearColor(0x000000, 0);
        for (const t of this.targets) {
            gl.setRenderTarget(t);
            gl.clear(true, false, false);
        }
        gl.setClearColor(colour, alpha);
        gl.setRenderTarget(previous);
        this.needsClear = false;
    }

    /**
     * Review builds only (tests): reads the offsets back. `max`: the largest offset length (design px); `moved`: points more than 0.5 px
     * from home; `nonzero`: points not exactly at home; `far`: the farthest point moved more than 0.5 px from (cx, cy), by reference position. Allocates; never called by the page itself.
     */
    measure(gl: THREE.WebGLRenderer, cx = 0, cy = 0) {
        const ref = this.ref.image.data as Float32Array;
        let far = 0;
        const n = REPEL_WIDTH * this.rows;
        const buf = new Uint16Array(n * 4);
        gl.readRenderTargetPixels(this.targets[this.current], 0, 0, REPEL_WIDTH, this.rows, buf, undefined, 0);
        let max = 0;
        let back = 0;
        let moved = 0;
        let nonzero = 0;
        for (let i = 0; i < n; i++) {
            const x = THREE.DataUtils.fromHalfFloat(buf[i * 4]);
            const y = THREE.DataUtils.fromHalfFloat(buf[i * 4 + 1]);
            const z = THREE.DataUtils.fromHalfFloat(buf[i * 4 + 2]);
            const l = Math.hypot(x, y, z);
            if (l > max) max = l;
            if (-z > back) back = -z;
            if (x !== 0 || y !== 0 || z !== 0) nonzero++;
            if (l > 0.5) {
                moved++;
                const px = PORTRAIT.origin[0] + ref[i * 4] * PORTRAIT.size[0];
                const py = PORTRAIT.origin[1] + ref[i * 4 + 1] * PORTRAIT.size[1];
                far = Math.max(far, Math.hypot(px - cx, py - cy));
            }
        }
        return { max, back, moved, nonzero, far, active: this.active, points: n };
    }

    dispose() {
        for (const t of this.targets) t.dispose();
        this.ref.dispose();
        this.material.dispose();
        this.quad.geometry.dispose();
    }
}
