/**
 * Phase 3B: the world the journey arrives in. Arrival itself is never changed or moved: the opening shows a copy of its own held frame.
 *
 * Capture. A probe mesh is drawn after everything of Arrival's (renderOrder 8999, after Arrival's own layers, before the opening's) and, on
 * the frames it is asked to, copies what has been drawn so far into a texture (copyFramebufferToTexture). Two copies are kept:
 *  - `full`: Arrival as it shows (with its cosmic effects: the plasma nebula, the terrain's glow, the sunrise bloom);
 *  - `plain`: the same frame with the effects switched off for that one frame (the effects' own on/off value, fxBus.on, which the
 *    effects set back themselves the next frame; it is restored right after the copy). The difference is the nebula's light.
 * Arrival is drawn only on those frames during the cinematic, always under the opening's opaque layers, so it is never seen early. From
 * `liveFrom` on, `full` is copied every frame, so at the handoff the copy is the live frame itself.
 *
 * World layer. One full-screen draw: outside the portal the void, inside it the copied frame, grown about the sunrise from small to full
 * size, its tones opening from highlights only (a silhouette) to all, region by region (terrain, astronaut), and the nebula's light
 * (full - plain) last. At the end of the journey every one of those is at 1 and the layer shows the copy exactly, pixel for pixel.
 *
 * Flare. The approved 3B flare at the vanishing point, unchanged.
 */
import * as THREE from "three";
import { OPENING } from "@/config/opening";
import { fxBus } from "../arrival/effects/fxBus";
import { CAPTURE_GLSL, COMMON_GLSL, REGIONS_GLSL } from "./matter";

const C = OPENING.palette;
const vec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(", ")})`;

const FULLSCREEN_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const WORLD_FRAG = /* glsl */ `
${COMMON_GLSL}
${CAPTURE_GLSL}
${REGIONS_GLSL}
uniform vec2 uSun;        // the sunrise (design px): the world grows about it, the portal opens from it
uniform float uScale;     // the world's size (1 = as Arrival shows it)
uniform float uPortal;    // the portal's radius (design px)
uniform float uTones;     // 0 highlights only .. 1 every tone
uniform float uSunGlow;   // 0..1 the effects' light around the sunrise
uniform float uTerrain;   // 0..1
uniform float uAstronaut; // 0..1
uniform float uNebula;    // 0..1 the nebula's light, opening with a soft, uneven front
uniform float uFade;      // 0..1 the whole layer (a skip)

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

void main() {
    vec2 p = fragToDesign(gl_FragCoord.xy);
    vec2 q = uSun + (p - uSun) / max(uScale, 1e-3);
    vec2 uv = captureUv(q);
    // Beyond the copied frame (while the world is still small): space, reached through a soft edge that is gone at full size.
    vec2 e = min(uv, 1.0 - uv);
    float edge = smoothstep(0.0, max(0.3 * (1.0 - uScale), 1e-4), min(e.x, e.y));
    vec3 full = texture2D(uFull, uv).rgb;
    vec3 plain = uHasPlain > 0.5 ? texture2D(uPlain, uv).rgb : full;

    float terrain = terrainRegion(q);
    float astronaut = astronautRegion(q);

    // The effects' light: the sunrise's glow as the flare shrinks into it, the terrain's and the astronaut's in their turn, and the
    // nebula last, from the sunrise outward, unevenly.
    float n = noise(q * 0.012) * 0.6 + noise(q * 0.031) * 0.4;
    float front = min(length(q - uSun) / 1000.0, 1.0) * 0.55 + n * 0.45;
    float nebula = smoothstep(front - 0.12, front + 0.12, uNebula * 1.24 - 0.12);
    float fx = max(max(sunRegion(q) * uSunGlow, terrain * uTerrain), max(nebula, astronaut * uAstronaut));

    // Tones: of the plain picture only what is brighter than a falling threshold shows (Earth's limb and the sunrise first, a silhouette),
    // then everything; the terrain opens its tones in its own turn. The effects' light adds softly on top.
    float tone = uTones * mix(1.0, uTerrain, terrain * (1.0 - astronaut));
    float lum = max(plain.r, max(plain.g, plain.b));
    float th = mix(0.7, -0.65, tone);
    vec3 col = max(plain * smoothstep(th, th + 0.6, lum) + (full - plain) * fx, vec3(0.0));
    float r = length(p - uSun);
    float inside = 1.0 - smoothstep(uPortal * 0.82, uPortal, r);
    vec3 voidCol = ${vec3(C.void)};
    vec3 outCol = mix(voidCol, col, inside * edge);
    gl_FragColor = vec4(outCol * uFade, uFade);
}
`;

const FLARE_FRAG = /* glsl */ `
${COMMON_GLSL}
uniform vec2 uAxis;
uniform float uFlare;  // 0..1 intensity
uniform float uSize;   // design px
void main() {
    vec2 d = fragToDesign(gl_FragCoord.xy) - uAxis;
    float r = length(d) / uSize;
    float core = exp(-r * r * 3.0);
    float halo = exp(-r * 0.9) * 0.55;
    float wide = exp(-length(d) / (uSize * 6.0)) * 0.22;
    float bar = exp(-abs(d.y) / (uSize * 0.05)) * exp(-abs(d.x) / (uSize * 7.0)) * 0.55;
    vec3 ember = ${vec3(C.ember)};
    vec3 pale = ${vec3(C.pale)};
    vec3 col = pale * core * 1.6 + mix(ember, pale, 0.35) * halo + ember * (wide + bar);
    gl_FragColor = vec4(col * uFlare, 1.0);
}
`;

export interface World {
    /** Copies Arrival's frame; drawn in the scene at renderOrder 8999. */
    probe: THREE.Mesh;
    layer: THREE.Mesh;
    flare: THREE.Mesh;
    /** Shared with the matter (the nebula's light for the settling particles). */
    captureUniforms: Record<string, THREE.IUniform>;
    layerUniforms: Record<string, THREE.IUniform>;
    flareUniforms: Record<string, THREE.IUniform>;
    /** Asks for copies (each is taken on a frame of its own, in order). */
    request: (what: "full" | "plain") => void;
    /** Called once a frame before the scene renders: starts this frame's copy, if any. True if Arrival must be drawn this frame. */
    beginFrame: () => boolean;
    /** Whether both copies exist at the current size. */
    ready: () => boolean;
    /**
     * Keeps the copies' size equal to the drawing buffer, and notes the visible design window. A new size or window (a resize, or the
     * framing settling after the first frames) needs new copies: returns true then.
     */
    resize: (gl: THREE.WebGLRenderer, frame: THREE.Vector4) => boolean;
    dispose: () => void;
}

export function createWorld(shared: Record<string, THREE.IUniform>): World {
    const size = new THREE.Vector2(1, 1);
    /** The visible design window now; each copy records the one it was taken with. */
    const view = new THREE.Vector4(0, 0, 0, 0);
    const makeCopy = (w: number, h: number) => {
        const t = new THREE.FramebufferTexture(w, h);
        t.minFilter = THREE.LinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.generateMipmaps = false;
        return t;
    };
    let full = makeCopy(1, 1);
    let plain = makeCopy(1, 1);
    let has = { full: false, plain: false };
    const queue: ("full" | "plain")[] = [];
    let current: "full" | "plain" | null = null;
    let savedFx = 0;
    const restoreFx = () => {
        if (current === "plain") fxBus.on.value = savedFx;
    };

    // The copies are uniforms the matter shares (matter.ts declares them).
    const captureUniforms: Record<string, THREE.IUniform> = {
        uFull: shared.uFull,
        uPlain: shared.uPlain,
        uCapFrame: shared.uCapFrame,
        uHasPlain: shared.uHasPlain,
    };
    captureUniforms.uFull.value = full;
    captureUniforms.uPlain.value = plain;

    // The probe: an invisible triangle (it writes nothing) whose only job is to run at the right moment of the frame.
    const tri = new THREE.BufferGeometry();
    tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const probeMaterial = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: "void main() { gl_FragColor = vec4(0.0); }",
        transparent: true,
        depthTest: false,
        depthWrite: false,
        colorWrite: false,
    });
    const probe = new THREE.Mesh(tri, probeMaterial);
    probe.frustumCulled = false;
    probe.renderOrder = 8999;
    probe.name = "opening-world-probe";
    probe.raycast = () => {};
    probe.onBeforeRender = (renderer) => {
        // Only the default framebuffer holds Arrival's frame (never a light target of the effects or the opening).
        if (!current || renderer.getRenderTarget() !== null) return;
        (captureUniforms.uCapFrame.value as THREE.Vector4).copy(view);
        if (current === "plain") {
            renderer.copyFramebufferToTexture(plain);
            has.plain = true;
            captureUniforms.uHasPlain.value = 1;
        } else {
            renderer.copyFramebufferToTexture(full);
            has.full = true;
        }
        restoreFx();
        current = null;
    };

    const quad = new THREE.PlaneGeometry(2, 2);
    const layerUniforms: Record<string, THREE.IUniform> = {
        uRes: shared.uRes,
        uFrame: shared.uFrame,
        uHole: shared.uHole,
        uField: shared.uField,
        uLens: shared.uLens,
        ...captureUniforms,
        uSun: { value: new THREE.Vector2(OPENING.sunrise.x, OPENING.sunrise.y) },
        uScale: { value: 1 },
        uPortal: { value: 0 },
        uTones: { value: 0 },
        uSunGlow: { value: 0 },
        uTerrain: { value: 0 },
        uAstronaut: { value: 0 },
        uNebula: { value: 0 },
        uFade: { value: 1 },
    };
    const layerMaterial = new THREE.ShaderMaterial({
        uniforms: layerUniforms,
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: WORLD_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const layer = new THREE.Mesh(quad, layerMaterial);
    layer.frustumCulled = false;
    layer.name = "opening-world";
    layer.raycast = () => {};

    const flareUniforms: Record<string, THREE.IUniform> = {
        uRes: shared.uRes,
        uFrame: shared.uFrame,
        uHole: shared.uHole,
        uField: shared.uField,
        uLens: shared.uLens,
        uAxis: { value: new THREE.Vector2(OPENING.sunrise.x, OPENING.sunrise.y) },
        uFlare: { value: 0 },
        uSize: { value: 60 },
    };
    const flareMaterial = new THREE.ShaderMaterial({
        uniforms: flareUniforms,
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: FLARE_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const flare = new THREE.Mesh(quad, flareMaterial);
    flare.frustumCulled = false;
    flare.name = "opening-flare";
    flare.raycast = () => {};

    return {
        probe,
        layer,
        flare,
        captureUniforms,
        layerUniforms,
        flareUniforms,
        request(what) {
            if (!queue.includes(what)) queue.push(what);
        },
        beginFrame() {
            // A copy that did not happen (no frame was drawn) is asked for again.
            if (current) {
                restoreFx();
                queue.unshift(current);
            }
            current = queue.shift() ?? null;
            if (current === "plain") {
                savedFx = fxBus.on.value;
                fxBus.on.value = 0;
            }
            return current !== null;
        },
        ready: () => has.full && has.plain,
        resize(renderer, frame) {
            const now = renderer.getDrawingBufferSize(new THREE.Vector2());
            const moved = Math.abs(frame.x - view.x) + Math.abs(frame.y - view.y) + Math.abs(frame.z - view.z) + Math.abs(frame.w - view.w) > 0.01;
            if (now.equals(size)) {
                if (!moved) return false;
                view.copy(frame);
                has = { full: false, plain: false };
                captureUniforms.uHasPlain.value = 0;
                return true;
            }
            view.copy(frame);
            size.copy(now);
            full.dispose();
            plain.dispose();
            full = makeCopy(size.x, size.y);
            plain = makeCopy(size.x, size.y);
            captureUniforms.uFull.value = full;
            captureUniforms.uPlain.value = plain;
            captureUniforms.uHasPlain.value = 0;
            has = { full: false, plain: false };
            return true;
        },
        dispose() {
            // A copy still waiting must not leave the effects switched off.
            restoreFx();
            full.dispose();
            plain.dispose();
            tri.dispose();
            probeMaterial.dispose();
            quad.dispose();
            layerMaterial.dispose();
            flareMaterial.dispose();
        },
    };
}
