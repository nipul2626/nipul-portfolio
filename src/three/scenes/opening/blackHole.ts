/**
 * Phase 3B: the black hole. Turns the matter's light (matter.ts) into the picture: it draws the matter's glow into two half-resolution
 * light targets (in front of the hole's plane, and behind it, already bent around the hole), blurs each once at quarter resolution, and
 * draws the widest, faintest particles (the haze) straight into two quarter-resolution targets, and composes it all in one full-screen
 * draw in the scene: the shadow hides what is behind it, a thin photon ring circles it, and a hot inner
 * disc (brighter on the side turning toward us) is drawn where the matter is too close to the hole for particles to show it. The front
 * light is added over the shadow; the result is mapped to the screen with a soft shoulder on its brightest channel, so hot matter keeps
 * its colour instead of clipping or turning white.
 *
 * The composite is opaque while the cinematic plays (its background is the void colour) and fades as one layer after a skip.
 */
import * as THREE from "three";
import { OPENING } from "@/config/opening";
import { COMMON_GLSL, NEBULA_GLSL, type Matter } from "./matter";

const C = OPENING.palette;
const vec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(", ")})`;

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uStep;   // one tap, in uv
varying vec2 vUv;
void main() {
    vec3 c = texture2D(uSrc, vUv).rgb * 0.2270;
    c += (texture2D(uSrc, vUv + uStep * 1.3846).rgb + texture2D(uSrc, vUv - uStep * 1.3846).rgb) * 0.3162;
    c += (texture2D(uSrc, vUv + uStep * 3.2308).rgb + texture2D(uSrc, vUv - uStep * 3.2308).rgb) * 0.0703;
    gl_FragColor = vec4(c, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
${COMMON_GLSL}
${NEBULA_GLSL}
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform sampler2D uFrontBlur;
uniform sampler2D uBackBlur;
uniform sampler2D uFrontHaze;
uniform sampler2D uBackHaze;
uniform float uShadow;   // shadow radius on screen (design px)
uniform float uBloom;    // blurred light added
uniform float uRing;     // 0..1 photon ring
uniform float uDisc;     // 0..1 hot inner disc
uniform float uInc;      // disc inclination (rad)
uniform float uTau;      // orbital time
uniform float uZoomK;    // design px per field px at the hole (field scale x zoom)
uniform float uShadowF;  // shadow radius (field px)
uniform float uExposure;
uniform float uFade;
uniform float uOpaque;   // 1 until the horizon (the composite is the whole picture), 0 after it (its light adds over the world layer)
varying vec2 vUv;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

// The hot inner disc, seen at screen offset q (design px) from the hole: front half (nearer than the hole) or back half.
vec3 innerDisc(vec2 q, bool backHalf) {
    vec2 u = roll(q, -uField.z) / max(uZoomK, 1e-3);
    float ci = max(cos(uInc), 0.05);
    vec2 xy = vec2(u.x, -u.y / ci);
    if ((xy.y > 0.0) != backHalf) return vec3(0.0);
    float R = length(xy) / max(uShadowF, 1e-3);
    float band = smoothstep(1.2, 1.45, R) * (1.0 - smoothstep(1.7, 2.8, R));
    if (band <= 0.0) return vec3(0.0);
    float a = atan(xy.y, xy.x);
    float turn = uTau * 3.2 / pow(R, 1.5);
    // Flowing clumps, stretched along the orbit (a seamless angle: cos and sin of it).
    vec2 ring = vec2(cos(a - turn), sin(a - turn));
    float flow = noise(ring * 2.2 + R * 1.7) * 0.6 + noise(ring * 5.5 + R * 3.1 + 7.0) * 0.4;
    flow = smoothstep(0.25, 0.85, flow);
    float dop = clamp(1.0 - 0.75 * cos(a) * sin(uInc), 0.25, 1.9);
    // Layers of the nebula's colours: amber and gold near the hole, pink, magenta and violet further out, flowing between them.
    float hue = 0.1 + (R - 1.2) * 0.32 + flow * 0.22 + 0.06 * sin(a * 3.0 - turn * 2.0);
    return nebula(hue) * band * (0.25 + flow) * dop * dop;
}

void main() {
    vec2 d = fragToDesign(gl_FragCoord.xy) - uHole;
    float r = length(d);
    float outside = uShadow > 0.5 ? smoothstep(uShadow * 0.985, uShadow * 1.02, r) : 1.0;
    vec3 front = texture2D(uFront, vUv).rgb + uBloom * texture2D(uFrontBlur, vUv).rgb + texture2D(uFrontHaze, vUv).rgb;
    vec3 back = (texture2D(uBack, vUv).rgb + uBloom * texture2D(uBackBlur, vUv).rgb + texture2D(uBackHaze, vUv).rgb) * outside;
    vec3 light = front + back;
    if (uShadow > 0.5) {
        float e = uLens * uShadow;
        // The photon ring: thin, just outside the shadow, brighter on the approaching side, flickering with the flow.
        float w = max(uShadow * 0.03, 0.8);
        float a = atan(d.y, d.x) - uField.z;
        float ring = exp(-pow((r - uShadow * 1.03) / w, 2.0)) + 0.35 * exp(-pow((r - uShadow * 1.08) / (w * 2.5), 2.0));
        float flick = 0.7 + 0.6 * noise(vec2(a * 6.0 - uTau * 2.0, uTau * 0.5));
        float side = clamp(1.0 - 0.6 * cos(a) * sin(uInc), 0.3, 1.7);
        vec3 ringCol = nebula(0.33 + 0.14 * sin(a * 2.0 - uTau * 0.7) + 0.08 * sin(a * 5.0 + uTau * 0.3));
        light += ringCol * ring * flick * side * uRing * 1.8;
        // The hot inner disc: its near half directly, its far half bent over and under the shadow.
        if (uDisc > 0.0) {
            vec3 disc = innerDisc(d, false);
            // The far half's main image: the source s with s + k e^2 / |s| = d, where the bending k grows with depth behind the hole's
            // plane as it does for the particles (matter.ts), so the two halves meet without a seam. Two fixed-point steps are enough.
            vec2 dir = d / max(r, 1e-3);
            float kb = 1.0;
            vec2 src = d;
            for (int i = 0; i < 2; i++) {
                src = dir * (r - e * e * kb / max(r, 1e-3));
                vec2 u = roll(src, -uField.z) / max(uZoomK, 1e-3);
                float depth = (-u.y / max(cos(uInc), 0.05)) * sin(uInc);
                kb = smoothstep(0.0, 80.0, depth);
            }
            disc += innerDisc(src, true) * outside;
            light += disc * uDisc;
        }
    }
    // A soft shoulder on the brightest channel keeps each colour's hue as it brightens (instead of turning every hot colour white);
    // only the very hottest matter whitens a little.
    light *= uExposure;
    float peak = max(light.r, max(light.g, light.b));
    vec3 col = light * ((1.0 - exp(-peak)) / max(peak, 1e-4));
    col = mix(col, vec3(1.0), 0.3 * smoothstep(2.5, 7.0, peak));
    col += ${vec3(C.void)} * (1.0 - max(col.r, max(col.g, col.b))) * uOpaque;
    gl_FragColor = vec4(col * uFade, uFade * uOpaque);
}
`;

function makeRT() {
    const r = new THREE.WebGLRenderTarget(1, 1, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
    });
    r.texture.colorSpace = THREE.NoColorSpace;
    return r;
}

export interface BlackHole {
    /** The full-screen composite, drawn in the scene. */
    composite: THREE.Mesh;
    uniforms: Record<string, THREE.IUniform>;
    /** Draws the matter's light into the targets, and blurs them. Call once a frame before the scene renders. */
    renderLight: (gl: THREE.WebGLRenderer, camera: THREE.Camera, matter: Matter) => void;
    dispose: () => void;
}

export function createBlackHole(shared: Record<string, THREE.IUniform>): BlackHole {
    const front = makeRT();
    const back = makeRT();
    const tmp = makeRT();
    const frontBlur = makeRT();
    const backBlur = makeRT();
    const frontHaze = makeRT();
    const backHaze = makeRT();
    const size = new THREE.Vector2();
    const saved = { colour: new THREE.Color(), alpha: 1 };

    const quad = new THREE.PlaneGeometry(2, 2);
    const blurMaterial = new THREE.ShaderMaterial({
        uniforms: { uSrc: { value: null }, uStep: { value: new THREE.Vector2() } },
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: BLUR_FRAG,
        depthTest: false,
        depthWrite: false,
    });
    const blurMesh = new THREE.Mesh(quad, blurMaterial);
    blurMesh.frustumCulled = false;
    const blurScene = new THREE.Scene();
    blurScene.add(blurMesh);
    const glowScene = new THREE.Scene();

    const uniforms: Record<string, THREE.IUniform> = {
        uRes: shared.uRes,
        uFrame: shared.uFrame,
        uHole: shared.uHole,
        uField: shared.uField,
        uLens: shared.uLens,
        uFront: { value: front.texture },
        uBack: { value: back.texture },
        uFrontBlur: { value: frontBlur.texture },
        uBackBlur: { value: backBlur.texture },
        uFrontHaze: { value: frontHaze.texture },
        uBackHaze: { value: backHaze.texture },
        uShadow: { value: 0 },
        uBloom: { value: 0.6 },
        uRing: { value: 0 },
        uDisc: { value: 0 },
        uInc: { value: 1 },
        uTau: { value: 0 },
        uZoomK: { value: 1 },
        uShadowF: { value: 1 },
        uExposure: { value: 1 },
        uFade: { value: 1 },
        uOpaque: { value: 1 },
    };
    const compositeMaterial = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: COMPOSITE_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const composite = new THREE.Mesh(quad, compositeMaterial);
    composite.frustumCulled = false;
    composite.name = "opening-black-hole";

    function blur(gl: THREE.WebGLRenderer, camera: THREE.Camera, src: THREE.WebGLRenderTarget, dst: THREE.WebGLRenderTarget) {
        const u = blurMaterial.uniforms;
        u.uSrc.value = src.texture;
        (u.uStep.value as THREE.Vector2).set(1.6 / tmp.width, 0);
        gl.setRenderTarget(tmp);
        gl.render(blurScene, camera);
        u.uSrc.value = tmp.texture;
        (u.uStep.value as THREE.Vector2).set(0, 1.6 / tmp.height);
        gl.setRenderTarget(dst);
        gl.render(blurScene, camera);
    }

    return {
        composite,
        uniforms,
        renderLight(gl, camera, matter) {
            gl.getDrawingBufferSize(size);
            // Half size for the light (at most 1600 px wide), a quarter for its blur.
            const scale = Math.min(0.5, 1600 / Math.max(size.x, 1));
            const hw = Math.max(1, Math.round(size.x * scale));
            const hh = Math.max(1, Math.round(size.y * scale));
            if (front.width !== hw || front.height !== hh) {
                front.setSize(hw, hh);
                back.setSize(hw, hh);
                const qw = Math.max(1, Math.round(hw / 2));
                const qh = Math.max(1, Math.round(hh / 2));
                tmp.setSize(qw, qh);
                frontBlur.setSize(qw, qh);
                backBlur.setSize(qw, qh);
                frontHaze.setSize(qw, qh);
                backHaze.setSize(qw, qh);
            }
            const previous = gl.getRenderTarget();
            const autoClear = gl.autoClear;
            saved.colour.copy(gl.getClearColor(saved.colour));
            saved.alpha = gl.getClearAlpha();
            gl.autoClear = false;
            gl.setClearColor(0x000000, 1);
            glowScene.add(matter.glow);
            try {
                const { uPass: pass, uTarget: target } = matter.glowUniforms;
                const geometry = matter.glow.geometry;
                // Sprites at half size: in front of the hole's plane, then behind it (main and second images).
                geometry.setDrawRange(0, matter.hazeStart);
                target.value = front.width / Math.max(size.x, 1);
                gl.setRenderTarget(front);
                gl.clear(true, false, false);
                pass.value = 0;
                gl.render(glowScene, camera);
                gl.setRenderTarget(back);
                gl.clear(true, false, false);
                pass.value = 1;
                gl.render(glowScene, camera);
                pass.value = 2;
                gl.render(glowScene, camera);
                blur(gl, camera, front, frontBlur);
                blur(gl, camera, back, backBlur);
                // The haze at quarter size: wide and soft, so the smaller target loses nothing and costs a quarter of the fill.
                geometry.setDrawRange(matter.hazeStart, matter.count - matter.hazeStart);
                target.value = frontHaze.width / Math.max(size.x, 1);
                gl.setRenderTarget(frontHaze);
                gl.clear(true, false, false);
                pass.value = 0;
                gl.render(glowScene, camera);
                gl.setRenderTarget(backHaze);
                gl.clear(true, false, false);
                pass.value = 1;
                gl.render(glowScene, camera);
            } finally {
                glowScene.remove(matter.glow);
                gl.setRenderTarget(previous);
                gl.autoClear = autoClear;
                gl.setClearColor(saved.colour, saved.alpha);
            }
        },
        dispose() {
            for (const t of [front, back, tmp, frontBlur, backBlur, frontHaze, backHaze]) t.dispose();
            quad.dispose();
            blurMaterial.dispose();
            compositeMaterial.dispose();
        },
    };
}
