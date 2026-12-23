import * as THREE from "three";
import { ABOUT_PLANET } from "@/config/about";
import { ASTRONAUT } from "@/config/arrival";
import { fxBus } from "@/three/scenes/arrival/effects/fxBus";
import { FIELD_GLSL } from "./fields";

/**
 * 4B-4: copies of Arrival's picture for the storyboard, taken the way the opening takes them (opening/world.ts), so Arrival itself is never
 * changed. Probe meshes, added to Arrival's group only while a transition needs them, copy what has been drawn so far:
 *  - `full` (renderOrder 8999, after all of Arrival): Arrival as it shows;
 *  - `plain` (the same probe on a frame with Arrival's effects off, fxBus.on, restored right after the copy): full - plain is the nebula's
 *    light;
 *  - `back` (an opaque probe at renderOrder -29, on the plain frame): Arrival's backdrop alone (the planet, its atmosphere, the sunrise).
 *    plain - back is what stands in front of it: the stars, the terrain and the astronaut.
 * On the plain frame an overlay (renderOrder 9000) draws the full copy over the frame, so the frame without effects is never seen. Going
 * back to Arrival, About's own last frame is copied first (`about`, a probe in About's group) and the overlay shows it while Arrival is
 * drawn for its copies.
 */
export type CopyKind = "full" | "plain" | "about";

const FULLSCREEN_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** A copy, shown flat over the frame (the overlay on capture frames, and the final cross-fades). */
const FLAT_FRAG = /* glsl */ `
uniform sampler2D uCopy;
uniform vec2 uRes;
uniform float uAlpha;
void main() {
  vec3 c = texture2D(uCopy, gl_FragCoord.xy / uRes).rgb;
  gl_FragColor = vec4(c * uAlpha, uAlpha);
}
`;

/** Shared by both copy layers: where a design pixel is in the copies, and the regions of Arrival's frame they part along. */
const COPY_COMMON = /* glsl */ `
uniform sampler2D uFull, uPlain, uBack;
uniform vec4 uCap;     // the visible design window when the copies were taken: cx, cy, wd, hd
uniform vec4 uFrame;   // the visible design window now
uniform vec2 uRes;
uniform vec4 uGlobe;   // Arrival's globe (design px: x, y, r) and how much of it is left out (About's planet stands there instead)
float globe(vec2 q) { return uGlobe.w * (1.0 - smoothstep(uGlobe.z - 1.5, uGlobe.z + 1.5, length(q - uGlobe.xy))); }
// The copies are pictures of the screen, so they stay fixed to it (4B-6): on phones About's window differs from Arrival's and the
// world behind them is drawn in its own window, while each copy still shows exactly the screen it was taken from. Design positions in
// these shaders are those of the captured window; uFrame (the window now) only maps About's own places (the face) into it.
vec2 fragToDesign(vec2 f) { return vec2(uCap.x + (f.x / uRes.x - 0.5) * uCap.z, uCap.y + (0.5 - f.y / uRes.y) * uCap.w); }
vec2 toCap(vec2 d) { return uCap.xy + (d - uFrame.xy) * uCap.zw / uFrame.zw; }
vec2 capUv(vec2 d) { return vec2((d.x - uCap.x) / uCap.z + 0.5, 0.5 - (d.y - uCap.y) / uCap.w); }
float inside(vec2 uv) { vec2 e = step(vec2(0.0), uv) * step(uv, vec2(1.0)); return e.x * e.y; }
// A soft version for light that is added (the turned nebula): its rectangle's edges never show, on any screen shape.
float insideSoft(vec2 uv) { vec2 e = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - uv); return e.x * e.y; }
// Past the copy's edge (a zoomed-out or sunken layer shows a little more than was drawn) the picture is mirrored, not clamped: a clamped
// edge row stretches into streaks, a mirrored strip of rock or sky reads as more of the same.
vec2 mirrorUv(vec2 uv) { return 1.0 - abs(1.0 - abs(uv)); }
vec3 full(vec2 d) { return texture2D(uFull, mirrorUv(capUv(d))).rgb; }
vec3 plain(vec2 d) { return texture2D(uPlain, mirrorUv(capUv(d))).rgb; }
vec3 back(vec2 d) { return texture2D(uBack, mirrorUv(capUv(d))).rgb; }
// A zoom out about the captured view's centre (s < 1 shrinks the picture): the design pixel of the copy seen at d.
vec2 zoomed(vec2 d, float s) { return uCap.xy + (d - uCap.xy) / s; }
float terrainRegion(vec2 q) { return smoothstep(470.0, 545.0, q.y); }
float terrainSolid(vec2 q) { return smoothstep(560.0, 610.0, q.y); }
float astronautRegion(vec2 q) {
  vec2 a = (q - vec2(${ASTRONAUT.centre.x.toFixed(1)}, ${ASTRONAUT.centre.y.toFixed(1)})) / vec2(120.0, 178.0);
  return 1.0 - smoothstep(0.85, 1.1, length(a));
}
// How much of the copy at q stands in front of the backdrop (estimated from how far plain differs from back).
float standing(vec2 q) { vec3 d = abs(plain(q) - back(q)); return smoothstep(0.012, 0.06, max(d.r, max(d.g, d.b))); }
float terrainAlpha(vec2 q) { return max(terrainSolid(q), terrainRegion(q) * standing(q)) * (1.0 - astronautRegion(q)); }
float astronautAlpha(vec2 q) { return astronautRegion(q) * standing(q); }
// 4C: Arrival's nebula light at q (what the effects add), and its brightness.
vec3 nebLight(vec2 q) { return max(full(q) - plain(q), 0.0) * insideSoft(capUv(q)) * (1.0 - astronautRegion(q)); }
float lumOf(vec3 c) { return dot(c, vec3(0.3, 0.5, 0.2)); }
`;

/**
 * Behind About's layers (renderOrder -45): Arrival's frame without its terrain and astronaut (they move in the front layer), zoomed, with
 * its backdrop showing where they were.
 */
const BEHIND_FRAG = /* glsl */ `
${COPY_COMMON}
uniform float uZoom;    // the backdrop's zoom
uniform float uAlpha;
void main() {
  vec2 d = fragToDesign(gl_FragCoord.xy);
  vec2 q = zoomed(d, uZoom);
  float cut = max(terrainAlpha(q), astronautAlpha(q));
  // Past the copy's edge (the zoom shows a little more than was drawn) the picture carries on mirrored, never a dark border.
  vec3 c = mix(plain(q), back(q), cut);
  float a = uAlpha * (1.0 - globe(q));
  gl_FragColor = vec4(c * a, a);
}
`;

/**
 * In front (renderOrder 6, over About's ridges, under the portrait): the terrain sinking and warming, the astronaut drifting up out of
 * focus, and (4C) the nebula's light, added: first streaming along its own filaments with pulses running through it, then breaking into
 * matter place by place (arrivalBreak), each place flaring and turning to grain just before it goes.
 */
const FRONT_FRAG = /* glsl */ `
${COPY_COMMON}
${FIELD_GLSL}
uniform vec4 uTerrain;    // zoom, sink (design px), warmth 0..1, alpha
uniform vec4 uAstronaut;  // zoom, rise (design px), blur radius (design px), alpha
uniform vec4 uNebula;     // zoom, stream travel (design px), pulse gain, alpha
uniform vec4 uBreak;      // transition time (s; < -90: nothing breaks), flare length (s), flare gain, stream length (design px)
uniform vec2 uFace;       // the flow's centre (design px)
uniform vec2 uRest;       // the backdrop's zoom and alpha: what stands in front of Arrival's globe (the rocks) comes forward with it
const vec2 TAPS[8] = vec2[8](vec2(1.0, 0.0), vec2(0.707, 0.707), vec2(0.0, 1.0), vec2(-0.707, 0.707),
                             vec2(-1.0, 0.0), vec2(-0.707, -0.707), vec2(0.0, -1.0), vec2(0.707, -0.707));
void main() {
  vec2 d = fragToDesign(gl_FragCoord.xy);
  vec4 col = vec4(0.0);

  // In front of Arrival's globe (left out of the behind layer, where About's planet stands): the floating rocks, un-mixed from it.
  if (uRest.y > 0.001 && uGlobe.w > 0.001) {
    vec2 q = zoomed(d, uRest.x);
    float s = standing(q);
    float a = globe(q) * s * (1.0 - max(terrainAlpha(q), astronautAlpha(q))) * uRest.y;
    vec3 p = plain(q), b = back(q);
    vec3 fg = s > 0.02 ? clamp((p - (1.0 - s) * b) / s, 0.0, 1.0) : p;
    col = vec4(fg * a, a);
  }

  // Terrain: opaque rock, so its own colour over whatever is behind it.
  if (uTerrain.w > 0.001) {
    vec2 q = zoomed(d - vec2(0.0, uTerrain.y), uTerrain.x);
    float a = terrainAlpha(q) * uTerrain.w;
    vec3 c = plain(q);
    c = mix(c, c * vec3(1.35, 0.95, 0.7) + vec3(0.03, 0.012, 0.0), uTerrain.z);
    col = vec4(c * a, a) + col * (1.0 - a);
  }

  // Astronaut: un-mixed from the backdrop it stood over, then blurred as it leaves focus.
  if (uAstronaut.w > 0.001) {
    vec2 q0 = zoomed(d + vec2(0.0, uAstronaut.y), uAstronaut.x);
    vec4 acc = vec4(0.0);
    float n = 0.0;
    for (int i = 0; i < 9; i++) {
      vec2 q = q0 + (i == 0 ? vec2(0.0) : TAPS[i - 1] * uAstronaut.z);
      float a = astronautAlpha(q) * inside(capUv(q));
      vec3 p = plain(q), b = back(q);
      vec3 fg = a > 0.02 ? clamp((p - (1.0 - a) * b) / a, 0.0, 1.0) : p;
      acc += vec4(fg * a, a);
      n += 1.0;
    }
    acc /= n;
    acc *= uAstronaut.w;
    col = acc + col * (1.0 - acc.a);
    // Its suit lamps' light (in the effects' light) goes with it, not with the nebula.
    col.rgb += max(full(q0) - plain(q0), 0.0) * astronautRegion(q0) * inside(capUv(q0)) * uAstronaut.w;
  }

  // The nebula's light (full - plain), added: it streams along its filaments and breaks into matter (4C).
  if (uNebula.w > 0.001) {
    vec2 face = toCap(uFace);
    vec2 q = zoomed(d, uNebula.x);
    vec3 l = nebLight(q);
    if (uNebula.y > 0.0) {
      // The filament's direction here: across the light's gradient, turned to run with the flow about the face (so both sides of a
      // filament stream the same way); where the light is flat, the flow itself.
      float e = 3.0;
      vec2 g = vec2(lumOf(nebLight(q + vec2(e, 0.0))) - lumOf(nebLight(q - vec2(e, 0.0))), lumOf(nebLight(q + vec2(0.0, e))) - lumOf(nebLight(q - vec2(0.0, e))));
      vec2 around = normalize(vec2(-(q.y - face.y), q.x - face.x) + vec2(1e-3));
      vec2 t = length(g) > 1e-5 ? normalize(vec2(-g.y, g.x)) : around;
      t *= dot(t, around) < 0.0 ? -1.0 : 1.0;
      t = normalize(mix(around, t, smoothstep(0.002, 0.03, length(g))));
      // Two phases half a stream apart, each fading in and out, so the stream never jumps.
      float L = uBreak.w;
      float p1 = fract(uNebula.y / L), p2 = fract(uNebula.y / L + 0.5);
      float w1 = 1.0 - abs(2.0 * p1 - 1.0);
      l = nebLight(q - t * (p1 - 0.5) * L) * w1 + nebLight(q - t * (p2 - 0.5) * L) * (1.0 - w1);
      // Pulses running along the filaments.
      float s = dot(q, t) * 0.045 - uNebula.y * 0.16 + fNoise(q * 0.012) * 6.2831853;
      l *= 1.0 + uNebula.z * pow(0.5 + 0.5 * sin(s), 10.0);
    }
    if (uBreak.x > -90.0) {
      float tb = arrivalBreak(q);
      float k = clamp((uBreak.x - (tb - uBreak.y)) / uBreak.y, 0.0, 1.0);   // 0 before its flare, 1 once it has gone
      if (k > 0.0) {
        float alive = 1.0 - smoothstep(0.55, 1.0, k);
        float grain = step(fHash(floor(q * 0.8) + floor(uBreak.x * 15.0)), 1.15 - k);
        float flare = sin(3.14159265 * min(k / 0.8, 1.0));
        l = l * alive * mix(1.0, grain * 1.35, smoothstep(0.15, 0.7, k)) * (1.0 + uBreak.z * flare * vec3(1.0, 0.72, 0.5));
      }
    }
    col.rgb += l * uNebula.w;
  }
  gl_FragColor = col;
}
`;

const premultiplied = {
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;

/**
 * 4C perf: the copies' material options (shaders and states; the uniforms are each copy's own). Shared with the program warm-up
 * (prepare/programs.ts), so the programs compiled ahead of the transition are exactly the ones drawn here. A probe is opaque or not
 * (`transparent` is set per probe; it does not change the program).
 */
export const COPY_MATERIALS: Record<"probe" | "flat" | "behind" | "front", THREE.ShaderMaterialParameters> = {
    probe: { vertexShader: FULLSCREEN_VERT, fragmentShader: "void main() { gl_FragColor = vec4(0.0); }", depthTest: false, depthWrite: false, colorWrite: false },
    flat: { vertexShader: FULLSCREEN_VERT, fragmentShader: FLAT_FRAG, ...premultiplied },
    behind: { vertexShader: FULLSCREEN_VERT, fragmentShader: BEHIND_FRAG, ...premultiplied },
    front: { vertexShader: FULLSCREEN_VERT, fragmentShader: FRONT_FRAG, ...premultiplied },
};

function invisible(order: number, opaque: boolean, geometry: THREE.BufferGeometry, name: string) {
    const m = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...COPY_MATERIALS.probe, transparent: !opaque }));
    m.frustumCulled = false;
    m.renderOrder = order;
    m.name = name;
    m.raycast = () => {};
    return m;
}

export interface ArrivalCopies {
    /** Probes and overlay to add to Arrival's group while copies are taken. */
    arrivalParts: THREE.Object3D[];
    /** About's own probe (its last frame, before Arrival is drawn over it), to add to About's group. */
    aboutProbe: THREE.Mesh;
    /** The two copy layers and the veil (About's group). */
    behind: THREE.Mesh;
    front: THREE.Mesh;
    veil: THREE.Mesh;
    /** Shared by the portrait's matter pass: the copies and the window they were taken with. */
    uniforms: { uFull: THREE.IUniform; uPlain: THREE.IUniform; uBack: THREE.IUniform; uCap: THREE.IUniform; uHas: THREE.IUniform };
    behindUniforms: Record<string, THREE.IUniform>;
    frontUniforms: Record<string, THREE.IUniform>;
    overlayUniforms: Record<string, THREE.IUniform>;
    veilUniforms: Record<string, THREE.IUniform>;
    /** Asks for a copy on this frame (taken by the probes during the render). */
    take: (kind: CopyKind) => void;
    /** Whether the copy last asked for has been taken (by a frame drawn since). */
    taken: (kind: CopyKind) => boolean;
    /** Records the window a copy of Arrival is being taken with, when the window was set after `take` on the same frame. */
    recordView: (now: THREE.Vector4) => void;
    /** For a `plain` copy: switches Arrival's effects off until the copy is taken (call after their frame hook, before the render). */
    arm: () => void;
    /** The texture of a copy (for the overlay and the veil). */
    texture: (kind: "full" | "about") => THREE.Texture;
    /**
     * Sizes the copies to the drawing buffer and records the visible window; true if they were remade (so must be taken again). With
     * `keep` (they are on screen) a changed buffer only stretches them: they are pictures of the screen, and remaking them would cut
     * Arrival out of the frame. They are remade at the next call without it.
     */
    resize: (gl: THREE.WebGLRenderer, frame: THREE.Vector4, keep?: boolean) => boolean;
    dispose: () => void;
}

export function createArrivalCopies(): ArrivalCopies {
    const size = new THREE.Vector2(1, 1);
    const make = () => {
        const t = new THREE.FramebufferTexture(size.x, size.y);
        t.minFilter = THREE.LinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        return t;
    };
    const tex = { full: make(), plain: make(), back: make(), about: make() };
    const has = { full: false, plain: false, about: false };
    const view = new THREE.Vector4(688, 384, 1376, 768);
    let pending: CopyKind | null = null;
    let savedFx = 0;
    let armed = false;
    const restoreFx = () => {
        if (armed) fxBus.on.value = savedFx;
        armed = false;
    };

    const uniforms = {
        uFull: { value: tex.full as THREE.Texture },
        uPlain: { value: tex.plain as THREE.Texture },
        uBack: { value: tex.back as THREE.Texture },
        uCap: { value: view },
        uHas: { value: 0 },
    };

    const tri = new THREE.BufferGeometry();
    tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));

    const probe = invisible(8999, false, tri, "about-copy-probe");
    probe.onBeforeRender = (renderer) => {
        if (renderer.getRenderTarget() !== null || (pending !== "full" && pending !== "plain")) return;
        if (pending === "plain") {
            renderer.copyFramebufferToTexture(tex.plain);
            has.plain = true;
            uniforms.uHas.value = 1;
            restoreFx();
        } else {
            renderer.copyFramebufferToTexture(tex.full);
            has.full = true;
        }
        pending = null;
    };
    const backProbe = invisible(-29, true, tri, "about-copy-back-probe");
    backProbe.onBeforeRender = (renderer) => {
        if (renderer.getRenderTarget() !== null || pending !== "plain") return;
        renderer.copyFramebufferToTexture(tex.back);
    };
    const aboutProbe = invisible(9999, false, tri, "about-self-probe");
    aboutProbe.onBeforeRender = (renderer) => {
        if (renderer.getRenderTarget() !== null || pending !== "about") return;
        renderer.copyFramebufferToTexture(tex.about);
        has.about = true;
        pending = null;
    };

    const res = new THREE.Vector2(1, 1);
    const flat = (alpha: number) => ({ uCopy: { value: tex.full as THREE.Texture }, uRes: { value: res }, uAlpha: { value: alpha } });
    const overlayUniforms = flat(1);
    const overlay = new THREE.Mesh(tri, new THREE.ShaderMaterial({ ...COPY_MATERIALS.flat, uniforms: overlayUniforms }));
    overlay.frustumCulled = false;
    overlay.renderOrder = 9000;
    overlay.name = "about-copy-overlay";
    overlay.visible = false;
    overlay.raycast = () => {};
    const veilUniforms = flat(0);
    const veil = new THREE.Mesh(tri, new THREE.ShaderMaterial({ ...COPY_MATERIALS.flat, uniforms: veilUniforms }));
    veil.frustumCulled = false;
    veil.renderOrder = 9500;
    veil.name = "about-copy-veil";
    veil.visible = false;
    veil.raycast = () => {};

    const frame = new THREE.Vector4(688, 384, 1376, 768);
    const common = {
        uFull: uniforms.uFull,
        uPlain: uniforms.uPlain,
        uBack: uniforms.uBack,
        uCap: uniforms.uCap,
        uFrame: { value: frame },
        uRes: { value: res },
        uGlobe: { value: new THREE.Vector4(ABOUT_PLANET.arrival.x, ABOUT_PLANET.arrival.y, ABOUT_PLANET.arrival.r, 1) },
    };
    const behindUniforms: Record<string, THREE.IUniform> = {
        ...common,
        uZoom: { value: 1 },
        uAlpha: { value: 1 },
    };
    const behind = new THREE.Mesh(tri, new THREE.ShaderMaterial({ ...COPY_MATERIALS.behind, uniforms: behindUniforms }));
    behind.frustumCulled = false;
    behind.renderOrder = -45;
    behind.name = "about-copy-behind";
    behind.raycast = () => {};
    const frontUniforms: Record<string, THREE.IUniform> = {
        ...common,
        uTerrain: { value: new THREE.Vector4(1, 0, 0, 1) },
        uAstronaut: { value: new THREE.Vector4(1, 0, 0, 1) },
        uNebula: { value: new THREE.Vector4(1, 0, 0, 1) },
        uBreak: { value: new THREE.Vector4(-99, 0.45, 1, 28) },
        uFace: { value: new THREE.Vector2(387, 296) },
        uRest: { value: new THREE.Vector2(1, 1) },
    };
    const front = new THREE.Mesh(tri, new THREE.ShaderMaterial({ ...COPY_MATERIALS.front, uniforms: frontUniforms }));
    front.frustumCulled = false;
    front.renderOrder = 6;
    front.name = "about-copy-front";
    front.raycast = () => {};

    return {
        arrivalParts: [probe, backProbe, overlay],
        aboutProbe,
        behind,
        front,
        veil,
        uniforms,
        behindUniforms,
        frontUniforms,
        overlayUniforms,
        veilUniforms,
        take(kind) {
            // A copy that was not taken (no frame was drawn) leaves the effects as they were.
            restoreFx();
            pending = kind;
            has[kind] = false;
            if (kind !== "about") view.copy(frame);
        },
        arm() {
            // After Arrival's effects have set their own on/off value for this frame (their frame hook runs at -60).
            if (pending !== "plain") return;
            savedFx = fxBus.on.value;
            fxBus.on.value = 0;
            armed = true;
        },
        texture: (kind) => tex[kind],
        taken: (kind) => has[kind],
        recordView(now) {
            view.copy(now);
        },
        resize(gl, now, keep = false) {
            frame.copy(now);
            const s = gl.getDrawingBufferSize(new THREE.Vector2());
            res.copy(s);
            if (keep || s.equals(size)) return false;
            size.copy(s);
            for (const k of Object.keys(tex) as (keyof typeof tex)[]) {
                tex[k].dispose();
                tex[k] = make();
            }
            uniforms.uFull.value = tex.full;
            uniforms.uPlain.value = tex.plain;
            uniforms.uBack.value = tex.back;
            uniforms.uHas.value = 0;
            has.full = has.plain = has.about = false;
            return true;
        },
        dispose() {
            restoreFx();
            pending = null;
            Object.values(tex).forEach((t) => t.dispose());
            tri.dispose();
            for (const m of [probe, backProbe, aboutProbe, overlay, veil, behind, front]) (m.material as THREE.Material).dispose();
        },
    };
}
