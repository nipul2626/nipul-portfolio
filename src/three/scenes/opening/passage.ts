/**
 * Phase 3B: the passage. Radial streaks that converge on one vanishing point, the flare at that point, and the reveal overlay: a
 * full-screen layer of the void colour, drawn after everything else in Arrival, that opens outward from the flare. When it is fully
 * open (or faded after a skip) it is not drawn at all, so the frame is Arrival's own.
 *
 * These layers work in screen space through Arrival's read-only `framing` (the part of the 1376 x 768 design frame on screen now), so
 * the vanishing point sits on the sunrise at design pixel (860, 352) at every aspect ratio. The streaks are the opening's world rushing
 * toward the viewer: each one is a short segment at a depth that shrinks as the opening travels, projected the way the fixed camera
 * sees it (offset from the vanishing point / depth).
 */
import * as THREE from "three";
import { OPENING } from "@/config/opening";

const C = OPENING.palette;

/** Uniforms every screen-space layer shares: drawing-buffer size and the visible design window (cx, cy, wd, hd). */
const SCREEN_GLSL = /* glsl */ `
uniform vec2 uRes;
uniform vec4 uFrame;
vec2 fragToDesign(vec2 frag) {
    return vec2(uFrame.x + (frag.x / uRes.x - 0.5) * uFrame.z, uFrame.y + (0.5 - frag.y / uRes.y) * uFrame.w);
}
vec2 designToClip(vec2 d) {
    return vec2((d.x - uFrame.x) / uFrame.z * 2.0, -(d.y - uFrame.y) / uFrame.w * 2.0);
}
`;

const FULLSCREEN_VERT = /* glsl */ `
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const STREAK_VERT = /* glsl */ `
${SCREEN_GLSL}
uniform vec2 uAxis;      // vanishing point (design px)
uniform float uTravel;   // distance travelled (relative depth)
uniform float uSpeed;    // current speed (relative depth per second)
uniform float uAlpha;
attribute vec4 aStreak;  // direction angle, distance from the axis (design px at depth 1), depth phase, random
attribute vec2 aCorner;  // 0 tail / 1 head, side -1 / 1
varying float vAlpha;
varying float vSide;
varying vec3 vColor;

const float ZMIN = 0.12;
const float ZRANGE = 5.0;

vec3 tone(float t) {
    if (t < 0.4) return vec3(${C.ember.join(", ")});
    if (t < 0.72) return vec3(${C.gold.join(", ")});
    if (t < 0.86) return vec3(${C.pale.join(", ")});
    if (t < 0.95) return vec3(${C.violet.join(", ")});
    return vec3(${C.magenta.join(", ")});
}

void main() {
    vec2 dir = vec2(cos(aStreak.x), sin(aStreak.x));
    float z = ZMIN + fract(aStreak.z - uTravel / ZRANGE) * ZRANGE;
    float len = 0.015 + 0.3 * uSpeed;
    float zHead = z;
    float zTail = z + len;
    vec2 head = uAxis + dir * aStreak.y / zHead;
    vec2 tail = uAxis + dir * aStreak.y / zTail;
    vec2 p = mix(tail, head, aCorner.x);
    vec2 clip = designToClip(p);
    // Width in device pixels, perpendicular to the streak on screen.
    vec2 axisClip = designToClip(head) - designToClip(tail);
    vec2 px = axisClip * uRes * 0.5;
    vec2 n = normalize(vec2(-px.y, px.x) + 1e-5);
    float width = 0.8 + 2.4 / zHead;
    clip += n * aCorner.y * width / uRes * 2.0 * (0.6 + 0.4 * aCorner.x);
    gl_Position = vec4(clip, 0.0, 1.0);
    // Fade in from the distance, out as it passes, brighter with speed.
    float a = smoothstep(ZMIN + ZRANGE, ZMIN + ZRANGE * 0.6, z) * smoothstep(ZMIN, ZMIN + 0.25, z);
    vAlpha = a * uAlpha * (0.35 + 0.65 * min(uSpeed / 2.0, 1.0)) * mix(0.15, 1.0, aCorner.x);
    vSide = aCorner.y;
    vColor = tone(aStreak.w);
}
`;

const STREAK_FRAG = /* glsl */ `
varying float vAlpha;
varying float vSide;
varying vec3 vColor;
void main() {
    float edge = 1.0 - vSide * vSide;
    gl_FragColor = vec4(vColor * vAlpha * edge * 1.4, 1.0);
}
`;

const FLARE_FRAG = /* glsl */ `
${SCREEN_GLSL}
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
    vec3 ember = vec3(${C.ember.join(", ")});
    vec3 pale = vec3(${C.pale.join(", ")});
    vec3 col = pale * core * 1.6 + mix(ember, pale, 0.35) * halo + ember * (wide + bar);
    gl_FragColor = vec4(col * uFlare, 1.0);
}
`;

const OVERLAY_FRAG = /* glsl */ `
${SCREEN_GLSL}
uniform vec2 uAxis;
uniform float uOpen;   // radius of the opening (design px)
uniform float uSoft;   // softness of its edge (design px)
uniform float uAlpha;  // 0..1 the whole layer (a skip fades it)
uniform float uRim;    // 0..1 light at the opening's edge
void main() {
    float d = length(fragToDesign(gl_FragCoord.xy) - uAxis);
    float a = smoothstep(uOpen - uSoft, uOpen, d) * uAlpha;
    float rim = exp(-pow((d - uOpen + uSoft * 0.45) / (uSoft * 0.3), 2.0)) * uRim * uAlpha;
    vec3 voidCol = vec3(${C.void.join(", ")});
    vec3 ember = vec3(${C.ember.join(", ")});
    gl_FragColor = vec4(voidCol * a + ember * rim * 0.55, a);
}
`;

export interface Passage {
    streaks: THREE.Mesh;
    flare: THREE.Mesh;
    overlay: THREE.Mesh;
    screen: { uRes: THREE.IUniform<THREE.Vector2>; uFrame: THREE.IUniform<THREE.Vector4>; uAxis: THREE.IUniform<THREE.Vector2> };
    streakUniforms: Record<string, THREE.IUniform>;
    flareUniforms: Record<string, THREE.IUniform>;
    overlayUniforms: Record<string, THREE.IUniform>;
    dispose: () => void;
}

export function createPassage(streakCount: number): Passage {
    const screen = {
        uRes: { value: new THREE.Vector2(1, 1) },
        uFrame: { value: new THREE.Vector4(688, 384, 1376, 768) },
        uAxis: { value: new THREE.Vector2(OPENING.sunrise.x, OPENING.sunrise.y) },
    };

    // Streaks: four corners each, two triangles.
    let s = 917;
    const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
    const streak = new Float32Array(streakCount * 4 * 4);
    const corner = new Float32Array(streakCount * 4 * 2);
    const index = new Uint32Array(streakCount * 6);
    for (let i = 0; i < streakCount; i++) {
        const a = rand() * Math.PI * 2;
        const rho = 18 + Math.pow(rand(), 0.6) * 520;
        const z0 = rand();
        const tone = rand();
        for (let k = 0; k < 4; k++) {
            const v = i * 4 + k;
            streak.set([a, rho, z0, tone], v * 4);
            corner.set([k < 2 ? 0 : 1, k % 2 === 0 ? -1 : 1], v * 2);
        }
        index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
    const streakGeometry = new THREE.BufferGeometry();
    streakGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(streakCount * 4 * 3), 3));
    streakGeometry.setAttribute("aStreak", new THREE.BufferAttribute(streak, 4));
    streakGeometry.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2));
    streakGeometry.setIndex(new THREE.BufferAttribute(index, 1));
    const streakUniforms: Record<string, THREE.IUniform> = {
        ...screen,
        uTravel: { value: 0 },
        uSpeed: { value: 0 },
        uAlpha: { value: 0 },
    };
    const streakMaterial = new THREE.ShaderMaterial({
        uniforms: streakUniforms,
        vertexShader: STREAK_VERT,
        fragmentShader: STREAK_FRAG,
        transparent: true,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const streaks = new THREE.Mesh(streakGeometry, streakMaterial);
    streaks.frustumCulled = false;
    streaks.name = "opening-streaks";

    const quad = new THREE.PlaneGeometry(2, 2);
    const flareUniforms: Record<string, THREE.IUniform> = { ...screen, uFlare: { value: 0 }, uSize: { value: 60 } };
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

    const overlayUniforms: Record<string, THREE.IUniform> = {
        ...screen,
        uOpen: { value: 0 },
        uSoft: { value: 140 },
        uAlpha: { value: 1 },
        uRim: { value: 0 },
    };
    const overlayMaterial = new THREE.ShaderMaterial({
        uniforms: overlayUniforms,
        vertexShader: FULLSCREEN_VERT,
        fragmentShader: OVERLAY_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const overlay = new THREE.Mesh(quad, overlayMaterial);
    overlay.frustumCulled = false;
    overlay.name = "opening-overlay";

    return {
        streaks,
        flare,
        overlay,
        screen,
        streakUniforms,
        flareUniforms,
        overlayUniforms,
        dispose() {
            streakGeometry.dispose();
            streakMaterial.dispose();
            quad.dispose();
            flareMaterial.dispose();
            overlayMaterial.dispose();
        },
    };
}
