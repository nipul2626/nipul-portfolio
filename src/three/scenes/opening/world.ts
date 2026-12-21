/**
 * Phase 3B: the world the journey arrives in. Arrival itself is never changed or moved: the opening composes the arrival from copies of
 * Arrival's own held frame and from Arrival's own planet shader, and ends on the live frame itself.
 *
 * Capture. Probe meshes copy what has been drawn so far into textures (copyFramebufferToTexture) on the frames they are asked to:
 *  - `full` (probe at renderOrder 8999, after all of Arrival): Arrival as it shows, with its cosmic effects;
 *  - `plain` (the same probe, on a frame with the effects switched off: the effects' own on/off value, fxBus.on, restored right after the
 *    copy and set back by the effects themselves the next frame). full - plain is the effects' light;
 *  - `back` (an opaque probe at renderOrder -29, on the same frame as `plain`): only Arrival's backdrop (renderOrder -30, the planet, its
 *    atmosphere and the sunrise), before anything is drawn over it. plain - back is what stands in front of it: the stars, the terrain
 *    and the astronaut.
 * Arrival is drawn only on those frames during the cinematic, always under the opening's opaque layers, so it is never seen early. From
 * `liveFrom` on, `full` is copied every frame, so at the handoff the copy is the live frame itself.
 *
 * World layer. One full-screen draw over the void:
 *  - the whole Earth (planetSphere.ts), far ahead, growing about its sunrise as the viewer approaches it; near the end Arrival's own
 *    picture of it (`back`, sharper) takes over, aligned with it;
 *  - the stars (they are far away, so they stay where they are), hidden where the Earth is in front of them;
 *  - the effects' light in the sky: the sunrise's glow, and the nebula, from the sunrise outward, unevenly;
 *  - the foreground (the terrain, with the astronaut standing on it) rising into view from below and settling into its place, its tones
 *    resolving from the sunlit rims down, the astronaut's last, then the effects' light on it;
 *  - at the end a short cross-fade onto the `full` copy, which it then shows exactly, pixel for pixel.
 *
 * Flare. The approved 3B flare at the vanishing point, unchanged.
 */
import * as THREE from "three";
import { OPENING } from "@/config/opening";
import { fxBus } from "../arrival/effects/fxBus";
import { CAPTURE_GLSL, COMMON_GLSL, REGIONS_GLSL } from "./matter";
import { SPHERE_RECT } from "./planetSphere";
import { EFFECTS } from "@/config/arrival";

const C = OPENING.palette;
const vec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(", ")})`;

const FULLSCREEN_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const WORLD_FRAG = /* glsl */ `
${COMMON_GLSL}
${CAPTURE_GLSL}
${REGIONS_GLSL}
uniform sampler2D uBack;    // Arrival's backdrop alone (same frame as uPlain)
uniform float uHasBack;
uniform sampler2D uSphere;  // the whole Earth (planetSphere.ts)
uniform vec4 uSphereRect;   // its design-pixel rectangle
uniform float uHasSphere;
uniform vec3 uGlobe;        // the Earth's centre and radius (design px)
uniform vec2 uSun;          // the sunrise (design px): the Earth grows about it
uniform float uPlanet;      // 0..1 the Earth appearing far ahead
uniform float uScale;       // the Earth's size (1 = as Arrival shows it)
uniform float uBackIn;      // 0..1 Arrival's own picture of the Earth taking over
uniform float uStars;       // 0..1
uniform float uSunGlow;     // 0..1 the effects' light around the sunrise
uniform float uNebula;      // 0..1 the nebula's light, opening with a soft, uneven front
uniform float uRise;        // design px the foreground is still below its place
uniform float uFgScale;     // the foreground's size (1 = its place)
uniform float uTerrain;     // 0..1 the foreground's tones (the terrain's)
uniform float uAstronaut;   // 0..1 the astronaut's tones
uniform float uFgLight;     // 0..1 the effects' light on the foreground
uniform float uFinal;       // 0..1 the cross-fade onto the live copy
uniform float uFade;        // 0..1 the whole layer (a skip)

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float maxc(vec3 c) { return max(c.r, max(c.g, c.b)); }
float inside01(vec2 uv, float feather) {
    vec2 e = min(uv, 1.0 - uv);
    return smoothstep(0.0, feather, min(e.x, e.y));
}
// Where something of Arrival's stands in front of its backdrop, at a point of the copies.
float overBackdrop(vec2 uv) {
    if (uHasBack < 0.5) return 0.0;
    vec3 d = abs(texture2D(uPlain, uv).rgb - texture2D(uBack, uv).rgb);
    return smoothstep(0.006, 0.035, maxc(d));
}
// The ground's part of the frame: everything in front of the backdrop below the sky (with margin above the terrain's highest ridge).
float groundRegion(vec2 q) { return smoothstep(380.0, 440.0, q.y); }
// The foreground (terrain, and the astronaut standing on it) at a point q of Arrival's frame.
float foreground(vec2 q, vec2 uv) {
    float over = overBackdrop(uv);

    float ground = groundRegion(q) *
        max(over, smoothstep(600.0, 650.0, q.y));

    float astronaut = astronautRegion(q) *
        over *
        clamp(uAstronaut, 0.0, 1.0);

    return max(ground, astronaut);
}

void main() {
    vec2 p = fragToDesign(gl_FragCoord.xy);
    vec3 voidCol = ${vec3(C.void)};

    // The Earth, grown about its sunrise: the whole globe, then (aligned with it) Arrival's own sharper picture of it.
    vec2 q = uSun + (p - uSun) / max(uScale, 1e-3);
    vec2 su = (q - uSphereRect.xy) / uSphereRect.zw;
    vec3 sphere = voidCol;
    if (uHasSphere > 0.5) {
        // Arrival's shader was made for the part of the globe Arrival shows, near the sunrise. Of the rest only the globe itself and the
        // sunrise's glow are kept (not the faint haze of space around them, nor the drawn rectangle's edges), and the atmosphere's rim
        // fades away from the sun, toward the night side, as it does in nature. Nothing of this touches what Arrival's frame shows.
        vec2 fromC = q - uGlobe.xy;
        float rc = length(fromC);
        float keep = max(1.0 - smoothstep(uGlobe.z * 1.03, uGlobe.z * 1.3, rc), 1.0 - smoothstep(120.0, 650.0, length(q - uSun)));
        float facing = dot(fromC / max(rc, 1e-3), normalize(uSun - uGlobe.xy));
        float rim = smoothstep(uGlobe.z * 0.96, uGlobe.z, rc);
        float lit = mix(1.0, mix(0.25, 1.0, smoothstep(-0.1, 0.75, facing)), rim);
        sphere = mix(voidCol, texture2D(uSphere, vec2(su.x, 1.0 - su.y)).rgb * lit, keep * inside01(su, 0.05));
    }
    vec2 cq = captureUv(q);
    float back = uHasBack > 0.5 ? uBackIn * inside01(cq, 0.0005 + 0.04 * (1.0 - uScale)) : 0.0;
    vec3 planet = mix(sphere, texture2D(uBack, cq).rgb, back);
    if (uHasSphere < 0.5) planet = mix(voidCol, planet, back);
    vec3 col = mix(voidCol, planet, uPlanet);

    // At the point of Arrival's own frame (stars and the sky's light are far away: they do not move).
    vec2 uv = captureUv(p);
    float inFrame = step(0.0, uv.x) * step(0.0, uv.y) * step(uv.x, 1.0) * step(uv.y, 1.0);
    vec3 full = texture2D(uFull, uv).rgb;
    vec3 plain = uHasPlain > 0.5 ? texture2D(uPlain, uv).rgb : full;
    vec3 backHere = uHasBack > 0.5 ? texture2D(uBack, uv).rgb : plain;
    float fgHere = foreground(p, uv);
    float sky = inFrame * (1.0 - fgHere);

    // The stars, behind the Earth.
    float globe = 1.0 - smoothstep(uGlobe.z * 1.0, uGlobe.z * 1.035, length(q - uGlobe.xy));
    col += max(plain - backHere, 0.0) * sky * uStars * (1.0 - globe * uPlanet);

    // The effects' light in the sky: the sunrise's glow as the flare shrinks into it, and the nebula from the sunrise outward, unevenly.
    float n = noise(p * 0.012) * 0.6 + noise(p * 0.031) * 0.4;
    float front = min(length(p - uSun) / 1000.0, 1.0) * 0.55 + n * 0.45;
    float nebula = smoothstep(front - 0.12, front + 0.12, uNebula * 1.24 - 0.12);
    col += max(full - plain, 0.0) * sky * max(sunRegion(p) * uSunGlow, nebula);

    // The foreground, rising from below into its place: what of Arrival's frame stands in front of the backdrop, displaced.
    vec2 A = vec2(uCapFrame.x, uCapFrame.y + 0.5 * uCapFrame.w);
    vec2 qf = A + (p - A - vec2(0.0, uRise)) / max(uFgScale, 1e-3);
    vec2 fu = captureUv(qf);
    float fgIn = step(0.0, fu.x) * step(0.0, fu.y) * step(fu.x, 1.0) * step(fu.y, 1.0);
    float fg = fgIn * foreground(qf, fu);
    if (fg > 0.0) {
        vec3 fPlain = uHasPlain > 0.5 ? texture2D(uPlain, fu).rgb : texture2D(uFull, fu).rgb;
        vec3 fFull = texture2D(uFull, fu).rgb;
        // Tones from the sunlit rims down: only what is brighter than a falling threshold shows at first, the rest is silhouette.
        // The astronaut's own tones (above the ground; its feet go with the terrain's).
        float tone = mix(uTerrain, uAstronaut, astronautRegion(qf) * (1.0 - smoothstep(440.0, 500.0, qf.y)));
        float th = mix(0.55, -0.65, tone);
        vec3 c = fPlain * smoothstep(th, th + 0.6, maxc(fPlain)) + max(fFull - fPlain, 0.0) * uFgLight;
        col = mix(col, c, fg);
    }

    col = mix(col, full, uFinal);
    gl_FragColor = vec4(col * uFade, uFade);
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
    /** Copies Arrival's backdrop alone, on the same frame as `plain`; drawn among the opaque objects at renderOrder -29. */
    backProbe: THREE.Mesh;
    /** Gives the layer the whole Earth (planetSphere.ts), once it is drawn; null takes it away. */
    setSphere: (texture: THREE.Texture | null) => void;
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
    let back = makeCopy(1, 1);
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

    // The backdrop's probe: the same, among Arrival's opaque objects right after its backdrop (-30), before anything is drawn over it.
    const backProbeMaterial = new THREE.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: "void main() { gl_FragColor = vec4(0.0); }",
        transparent: false,
        depthTest: false,
        depthWrite: false,
        colorWrite: false,
    });
    const backProbe = new THREE.Mesh(tri, backProbeMaterial);
    backProbe.frustumCulled = false;
    backProbe.renderOrder = -29;
    backProbe.name = "opening-world-back-probe";
    backProbe.raycast = () => {};
    backProbe.onBeforeRender = (renderer) => {
        if (current !== "plain" || renderer.getRenderTarget() !== null) return;
        renderer.copyFramebufferToTexture(back);
        layerUniforms.uHasBack.value = 1;
    };

    const quad = new THREE.PlaneGeometry(2, 2);
    const layerUniforms: Record<string, THREE.IUniform> = {
        uRes: shared.uRes,
        uFrame: shared.uFrame,
        uHole: shared.uHole,
        uField: shared.uField,
        uLens: shared.uLens,
        ...captureUniforms,
        uBack: { value: back },
        uHasBack: { value: 0 },
        uSphere: { value: null },
        uSphereRect: { value: new THREE.Vector4(SPHERE_RECT.x, SPHERE_RECT.y, SPHERE_RECT.width, SPHERE_RECT.height) },
        uHasSphere: { value: 0 },
        uGlobe: { value: new THREE.Vector3(EFFECTS.planet.x, EFFECTS.planet.y, EFFECTS.planet.r) },
        uSun: { value: new THREE.Vector2(OPENING.sunrise.x, OPENING.sunrise.y) },
        uPlanet: { value: 0 },
        uScale: { value: 1 },
        uBackIn: { value: 0 },
        uStars: { value: 0 },
        uSunGlow: { value: 0 },
        uNebula: { value: 0 },
        uRise: { value: 0 },
        uFgScale: { value: 1 },
        uTerrain: { value: 0 },
        uAstronaut: { value: 0 },
        uFgLight: { value: 0 },
        uFinal: { value: 0 },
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
        backProbe,
        setSphere(texture) {
            layerUniforms.uSphere.value = texture;
            layerUniforms.uHasSphere.value = texture ? 1 : 0;
        },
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
                layerUniforms.uHasBack.value = 0;
                return true;
            }
            view.copy(frame);
            size.copy(now);
            full.dispose();
            plain.dispose();
            back.dispose();
            full = makeCopy(size.x, size.y);
            plain = makeCopy(size.x, size.y);
            back = makeCopy(size.x, size.y);
            captureUniforms.uFull.value = full;
            captureUniforms.uPlain.value = plain;
            captureUniforms.uHasPlain.value = 0;
            layerUniforms.uBack.value = back;
            layerUniforms.uHasBack.value = 0;
            has = { full: false, plain: false };
            return true;
        },
        dispose() {
            // A copy still waiting must not leave the effects switched off.
            restoreFx();
            full.dispose();
            plain.dispose();
            back.dispose();
            tri.dispose();
            probeMaterial.dispose();
            backProbeMaterial.dispose();
            quad.dispose();
            layerMaterial.dispose();
            flareMaterial.dispose();
        },
    };
}
