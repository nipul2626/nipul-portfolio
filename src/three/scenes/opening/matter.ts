/**
 * Phase 3B: the matter field. One set of particles that is the boot screen at ENTER (every particle starts on a pixel of the NR mark, its
 * brackets, the two text lines or the 100% line, see markPoints.ts) and becomes the matter orbiting the black hole, then falls in with it.
 *
 * Every particle has one path, written as a function of time in the vertex shader: from its pixel, released in the order of the stage map,
 * along a spiral into its orbit on one of the disc's filaments, around the hole at a Kepler rate (inner matter turns faster, so filaments
 * shear into arcs), with a slow coherent turbulence; during Enter the disc tilts toward face-on and the matter falls inward. Nothing is
 * simulated from frame to frame, so a slow frame never changes where anything is, and the same particle can be followed throughout
 * (`?trackMatter=1` in development draws 20 of them red).
 *
 * The particles are drawn twice:
 *  - glow: every particle as a soft sprite into half-resolution light targets, one for matter in front of the hole's plane and one for
 *    matter behind it (bent around the hole: its main image, and a second draw of its faint second image). blackHole.ts blurs them and
 *    composes them with the shadow, so the hole hides what is behind it.
 *  - sparks: the first `sparks` particles again, sharp, at full resolution, stretched along their motion on screen.
 *
 * Space. Positions are in design pixels of Arrival's 1376 x 768 frame, mapped to the screen through Arrival's read-only `framing`, so the
 * opening lines up with the boot screen at every size. The camera is not used: the shaders write clip coordinates themselves. Light is
 * "energy" in design pixels squared, spread over each sprite's area, so a large soft sprite and a small sharp one carry the same light.
 */
import * as THREE from "three";
import { ASTRONAUT, EFFECTS } from "@/config/arrival";
import { OPENING } from "@/config/opening";
import { PART, type BootSample } from "./markPoints";

const M = OPENING.matter;
const C = OPENING.palette;
const S = OPENING.stages.full;
const DEG = Math.PI / 180;

const vec3 = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(4)).join(", ")})`;

/** One moment of the field: everything the paths need besides time. */
export interface FieldState {
    t: number;
    /** Orbital time: seconds at the Form rate, integrated over the spin-up and the infall. */
    tau: number;
    /** How far the viewer has been pulled in (1 = Form's distance). */
    zoom: number;
    /** Radius factor of the infall (1 = none). */
    infall: number;
    /** Disc inclination (radians from face-on). */
    inc: number;
    /** Shadow radius (field px). */
    shadow: number;
    /** The passage: distance travelled along it, its turn (rad), its vanishing point (design px). */
    travel: number;
    turn: number;
    vpx: number;
    vpy: number;
}

/** The nebula colour cycle (config palette.nebula) as GLSL: nebula(h) blends smoothly between neighbouring colours, h in turns. */
export const NEBULA_GLSL = /* glsl */ `
const vec3 NEB[8] = vec3[8](${C.nebula.map((c) => vec3(c)).join(", ")});
vec3 nebula(float h) {
    float x = fract(h) * 8.0;
    int i = int(floor(x));
    float f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(NEB[i], NEB[(i + 1) % 8], f);
}
`;

/**
 * Regions of the approved Arrival frame (design px) that the emergence opens in their own turn: the terrain below its ridge line, the
 * astronaut around its fitted box, and the light around the sunrise. Shared by the world layer and the settling matter.
 */
export const REGIONS_GLSL = /* glsl */ `
float terrainRegion(vec2 q) { return smoothstep(470.0, 545.0, q.y); }
float astronautRegion(vec2 q) {
    vec2 a = (q - vec2(${ASTRONAUT.centre.x.toFixed(1)}, ${ASTRONAUT.centre.y.toFixed(1)})) / vec2(130.0, 190.0);
    return 1.0 - smoothstep(0.8, 1.15, length(a));
}
float sunRegion(vec2 q) { return 1.0 - smoothstep(60.0, 180.0, length(q - vec2(${EFFECTS.sun.x.toFixed(1)}, ${EFFECTS.sun.y.toFixed(1)}))); }
`;

export const COMMON_GLSL = /* glsl */ `
uniform vec2 uRes;       // drawing buffer (device px)
uniform vec4 uFrame;     // visible design window: cx, cy, wd, hd
uniform vec2 uHole;      // the hole's centre (design px)
uniform vec4 uField;     // field scale (design px per field px), viewer distance (field px), roll (rad), outer radius (field px)
uniform float uLens;     // Einstein radius in shadow radii
vec2 designToClip(vec2 d) {
    return vec2((d.x - uFrame.x) / uFrame.z * 2.0, -(d.y - uFrame.y) / uFrame.w * 2.0);
}
vec2 fragToDesign(vec2 frag) {
    return vec2(uFrame.x + (frag.x / uRes.x - 0.5) * uFrame.z, uFrame.y + (0.5 - frag.y / uRes.y) * uFrame.w);
}
vec2 roll(vec2 v, float a) {
    float c = cos(a), s = sin(a);
    return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}
`;

/** Where a design pixel of Arrival's copied frame is in the copy (taken with `uCapFrame`), and the nebula's own light there. */
export const CAPTURE_GLSL = /* glsl */ `
uniform sampler2D uFull;
uniform sampler2D uPlain;
uniform vec4 uCapFrame; // the visible design window when the copies were taken
uniform float uHasPlain;
vec2 captureUv(vec2 d) {
    return vec2((d.x - uCapFrame.x) / uCapFrame.z + 0.5, 0.5 - (d.y - uCapFrame.y) / uCapFrame.w);
}
// The nebula's own light at a design pixel: the frame with effects minus the frame without.
vec3 nebulaLight(vec2 d) {
    vec2 uv = captureUv(d);
    if (uHasPlain < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
    return max(texture2D(uFull, uv).rgb - texture2D(uPlain, uv).rgb, 0.0);
}
`;

const POSE_GLSL = /* glsl */ `
${COMMON_GLSL}
${NEBULA_GLSL}
uniform vec4 uNow;    // t, tau, zoom, infall
uniform vec4 uNowB;   // inclination, shadow (field px), unused
uniform vec4 uNowJ;   // the passage: distance travelled, turn (rad), vanishing point (design px)
uniform vec4 uPrev;   // the same, a moment earlier (for the sparks' motion)
uniform vec4 uPrevB;
uniform vec4 uPrevJ;
uniform float uBright;     // orbit light, all particles
uniform float uSparkShare; // share of a spark particle's light drawn sharp
uniform float uFade;       // 0..1 everything (skip)
uniform float uHomeSize;   // a particle's size on the boot screen (design px)
uniform float uHandoff;    // how long the boot screen's elements take to hand their light to their particles (s)
uniform vec4 uJourney;     // the horizon (s; 0 = the return visit, which has no orbit), unused, unused, orbital time there
uniform vec2 uInterior;    // the passage lighting up inside the hole (s, s)
uniform vec3 uCross;       // the matter crossing into the passage: first and last start (s), how long each takes (s)
uniform float uTunnelFull; // the passage's size when it fills the view (design px: the hole's farthest corner)
uniform vec4 uSettle;      // the settling window (s, s), each particle's settling time (s)
uniform vec2 uMatterOut;   // the matter fading out (s, s)
uniform vec2 uSun;         // the sunrise (design px): the world grows about it
uniform vec4 uNebulaRect;  // the nebula's rectangle in the approved frame (design px)
uniform float uSettleArea; // design px^2 of the nebula each particle stands for
${CAPTURE_GLSL}
${REGIONS_GLSL}

attribute vec4 aHome;  // x, y (design px), light at home (design px^2), part + 8 x feeding speed (field px/s, 0 = settles)
attribute vec4 aStart; // radius and angle of home on the disc (field px, rad), hand-over start (s), warp's line of nodes (rad)
attribute vec4 aPath;  // release start, arrival in orbit (s), angle at tau = 0 (rad), orbit radius (field px)
attribute vec4 aShape; // height over the disc (times radius), size (field px), turbulence phase, Kepler rate (rad per s of tau)
attribute vec4 aLook;  // colour (turns of the nebula cycle), orbit light (design px^2), warp (times radius), tracked (1) or not (0)
attribute vec4 aJourney; // where it settles in the nebula (fractions of its rectangle), its place across its stream, its depth (0..1)

const float NEAR = 24.0;

struct Pose {
    vec2 off;     // offset from the hole (design px)
    float depth;  // field px, > 0 behind the hole's plane
    float near;   // 0..1, fades matter that reaches the viewer
    float light;  // design px^2
    float size;   // design px
    float radius; // orbit radius now (field px), for the shadow
    vec3 col;
    float s;      // 0 at home .. 1 in orbit
    float tunnel; // 0..1 streaming through the passage (drawn as brighter streaks)
};

vec3 project(vec2 xy, float h, float inc, float zoom, out float depth, out float near) {
    float ci = cos(inc), si = sin(inc);
    vec3 v = vec3(xy.x, -(xy.y * ci + h * si), xy.y * si - h * ci);
    float pz = uField.y / zoom + v.z;
    near = smoothstep(NEAR, NEAR * 4.0, pz);
    float persp = uField.y / max(pz, NEAR);
    depth = v.z;
    return vec3(roll(v.xy * persp * uField.x, uField.z), persp);
}

vec3 homeColour(float part) {
    if (part < 1.5) return ${vec3(C.ink)};
    if (part < 2.5) return ${vec3(C.bracket)};
    if (part < 4.5) return ${vec3(C.ink)};
    return mix(${vec3(C.ember)}, ${vec3(C.gold)}, 0.6);
}

float hash1(float n) { return fract(sin(n) * 43758.5453123); }

Pose pose(vec4 st, vec4 stB, vec4 stJ) {
    Pose o;
    float t = st.x, tau = st.y, zoom = st.z, g = st.w;
    float inc = stB.x, shadow = stB.y;
    float feed = floor(aHome.w / 8.0);
    float part = aHome.w - feed * 8.0;
    float R0 = aPath.w;
    float th = aPath.z + aShape.w * tau;
    float R = R0 * g;
    if (feed > 0.0) {
        // Feeding matter keeps falling after it settles, turning faster as it goes (the Kepler rate, integrated), until the hole takes it.
        float Rf = max(R0 - feed * max(t - aPath.y, 0.0), 1.0);
        th += 2.0 * aShape.w * pow(R0, 1.5) / feed * (inversesqrt(Rf) - inversesqrt(R0));
        R = Rf * g;
    }

    float r0 = aPath.x, r1 = aPath.y;
    float s = clamp((t - r0) / max(r1 - r0, 1e-3), 0.0, 1.0);
    float w = s * s * (3.0 - 2.0 * s);
    // Crossing the horizon (Step 3 refinement): as the viewer nears the horizon, the interior lights up with the passage ("gi"), and the
    // matter crosses into it, the innermost first ("xt"), plus anything that reaches the shadow from then on ("xs"). A crossing particle
    // spirals inward from its place on the disc to its place in the passage, so the filaments stretch and bend into the interior. On a
    // return visit everything is in the passage from the start.
    float gi = smoothstep(uInterior.x, uInterior.y, t);
    float order = clamp(R0 / uField.w, 0.0, 1.0);
    float c0 = mix(uCross.x, uCross.y, clamp(0.75 * order + 0.25 * fract(aJourney.z * 3.71), 0.0, 1.0));
    float xt = smoothstep(c0, c0 + uCross.z, t);

    float Rp = 1e4;
    float thp = th;
    vec2 orbitOff = vec2(0.0);
    float orbitDepth = -100.0;
    float orbitNear = 1.0;
    float orbitLight = 0.0;
    float orbitSize = 0.0;
    float xs = 0.0;
    if (xt < 1.0) {
        // The path into orbit: radius and angle on the disc go from home's to the orbit's (the angle only forward, so it spirals in).
        Rp = mix(aStart.x, R, w);
        thp = mix(aStart.y, th, w);
        vec2 xy = vec2(cos(thp), sin(thp)) * Rp;
        // Slow coherent turbulence, riding with the disc.
        vec2 q = xy * 0.0105 + aShape.z;
        vec2 tw = vec2(sin(q.y * 1.7 + tau * 0.35 + sin(q.x * 1.3 - tau * 0.2) * 1.6), -sin(q.x * 1.5 - tau * 0.3 + sin(q.y * 1.1 + tau * 0.25) * 1.4));
        // Stronger while the viewer is pulled in, so the clouds billow as they are drawn in rather than shearing into even rings.
        xy += tw * Rp * (0.045 + 0.08 * clamp((t - ${S.enter[0].toFixed(2)}) / ${(S.enter[1] - S.enter[0]).toFixed(2)}, 0.0, 1.0)) * w;
        float depth, near;
        // Height over the disc: the particle's own, plus its filament's warp, so the clouds lie in layers at different depths.
        float h = (aShape.x + aLook.z * sin(thp - aStart.w)) * Rp * w;
        vec3 pr = project(xy, h, inc, zoom, depth, near);
        orbitOff = pr.xy;
        orbitDepth = depth;
        orbitNear = near;
        // Brighter where it moves toward us.
        float dop = 1.0 - 0.5 * cos(th) * sin(inc) * clamp(sqrt(${M.reference.toFixed(1)} / max(R, 1.0)), 0.4, 1.4);
        orbitLight = aLook.y * uBright * clamp(dop * dop, 0.25, 2.4) * pow(pr.z, 1.1);
        orbitSize = aShape.y * pr.z * uField.x;
        if (shadow > 0.0) {
            float into = 1.0 - smoothstep(0.92, 1.25, Rp / shadow);
            // Into the hole: before the interior shows, gone at its shadow; from then on, into the passage.
            orbitLight *= 1.0 - into;
            xs = into * gi;
        }
    }
    float x = max(xt, xs);

    vec2 tunnelOff = vec2(0.0);
    float tunnelLight = 0.0;
    float tunnelSize = 0.0;
    if (x > 0.0) {
        // The passage. Each filament of the disc becomes one stream, keeping its colours: its matter runs along a helix at the filament's
        // own angle and distance from the axis toward the vanishing point; its depth runs out and starts again far away. Before the
        // horizon the whole passage is seen inside the shadow, as small as the shadow is; it fills the view as the shadow does.
        float shadowPx = shadow * uField.x * zoom;
        float inside = uJourney.x > 0.0 ? clamp(0.92 * shadowPx / uTunnelFull, 0.0, 1.0) : 1.0;
        float fil = aStart.w;
        float rho = mix(50.0, 400.0, hash1(fil * 3.17 + 0.5)) * (0.7 + 0.6 * aJourney.z);
        float z = 0.06 + fract(aJourney.w - stJ.x / 3.0) * 3.0;
        float phi = fil + 0.45 * (fract(aJourney.z * 7.31) - 0.5) + stJ.y + 1.6 * z;
        tunnelOff = stJ.zw - uHole + vec2(cos(phi), sin(phi)) * rho * uField.x * inside / z;
        tunnelLight = aLook.y * uBright * smoothstep(3.06, 2.3, z) * smoothstep(0.08, 0.25, z) / max(z, 0.35) * gi * (0.3 + 0.7 * inside);
        // Inside the shadow only, until the horizon.
        if (uJourney.x > 0.0 && t < uJourney.x) tunnelLight *= 1.0 - smoothstep(0.85, 1.0, length(tunnelOff) / max(shadowPx, 1.0));
        tunnelSize = aShape.y * uField.x * min(1.0 / z, 6.0) * 0.6 * mix(0.6, 1.0, inside);
    }

    // From the disc to the passage along an inward spiral about the hole (radius and angle, the angle the short way round).
    float e = x * x * (3.0 - 2.0 * x);
    vec2 flowOff = orbitOff;
    if (e >= 1.0) flowOff = tunnelOff;
    else if (e > 0.0) {
        float ra = length(orbitOff), rb = length(tunnelOff);
        float aa = atan(orbitOff.y, orbitOff.x), ab = atan(tunnelOff.y, tunnelOff.x);
        float d = mod(ab - aa + 3.14159265, 6.2831853) - 3.14159265;
        float an = aa + d * e;
        flowOff = vec2(cos(an), sin(an)) * mix(ra, rb, e);
    }
    float flowDepth = mix(orbitDepth, -100.0, e);
    float flowNear = mix(orbitNear, 1.0, e);
    float flowLight = mix(orbitLight, tunnelLight, e);
    float flowSize = mix(orbitSize, tunnelSize, e);

    // At home exactly on its pixel; then exactly on its path.
    o.off = mix(aHome.xy - uHole, flowOff, w);
    o.depth = flowDepth * w;
    o.near = mix(1.0, flowNear, w);
    o.radius = Rp;
    // Light: at home, the boot screen's ink (handed over from the HTML); then its own.
    float hand = smoothstep(aStart.z, aStart.z + uHandoff, t);
    o.light = mix(aHome.z * hand, flowLight, w);
    // Colour: the boot screen's ink at home, taking its nebula colour as it leaves; along its orbit it drifts gently between neighbours.
    float hue = aLook.x + 0.045 * sin(thp * 2.0 + aShape.z) + 0.03 * sin(tau * 0.4 + aShape.z * 3.0);
    o.col = mix(homeColour(part), nebula(hue), smoothstep(0.0, 0.35, s));
    o.size = mix(uHomeSize, flowSize, w);
    o.s = s;
    o.tunnel = e * w;

    // Emergence: the matter spreads out of the passage and settles into the real nebula, each particle on a point of the nebula's
    // rectangle, taking that point's light and colour (from the copied frame); where the nebula is dark, it fades. The nebula is far
    // beyond the approaching planet, so it stays where it is on screen.
    float sa = mix(uSettle.x, uSettle.y, fract(aJourney.w * 9.73));
    float sg = smoothstep(sa, sa + uSettle.z, t);
    if (sg > 0.0) {
        vec2 T = uNebulaRect.xy + aJourney.xy * uNebulaRect.zw;
        // Only the nebula's own light: not the sunrise's glow or the astronaut (the world shows those in their turn), fading at the
        // rectangle's edges.
        vec2 inR = min(T - uNebulaRect.xy, uNebulaRect.xy + uNebulaRect.zw - T);
        float own = (1.0 - max(sunRegion(T), astronautRegion(T))) * smoothstep(0.0, 90.0, min(inR.x, inR.y));
        vec3 nl = nebulaLight(T) * own;
        float ln = max(nl.r, max(nl.g, nl.b));
        o.off = mix(o.off, T - uHole, sg);
        o.depth = mix(o.depth, -100.0, sg);
        o.light = mix(o.light, ln * uSettleArea, sg);
        o.col = mix(o.col, nl / max(ln, 1e-4), sg);
        o.size = mix(o.size, 2.5, sg);
        o.s = 1.0;
        o.tunnel *= 1.0 - sg;
    }
    o.light *= 1.0 - smoothstep(uMatterOut.x, uMatterOut.y, t);
    o.light *= o.near * uFade;
    return o;
}

// Light bending around the hole for matter behind its plane: the main image (outward) or the second image (inside the ring, opposite side).
vec2 bend(vec2 off, float depth, float shadowPx, bool second) {
    float r = length(off);
    float e = uLens * shadowPx;
    float k = smoothstep(0.0, 80.0, depth);
    float root = sqrt(r * r + 4.0 * e * e * k);
    float rr = second ? 0.5 * (r - root) : 0.5 * (r + root);
    return off * (rr / max(r, 1e-3));
}
`;

const GLOW_VERT = /* glsl */ `
${POSE_GLSL}
uniform float uPass;        // 0 front, 1 behind (main image), 2 behind (second image)
uniform float uTarget;      // the light target's size, as a fraction of the drawing buffer (0.5 for the sprites, 0.25 for the haze)
uniform float uPxPerDesign; // device px per design px
uniform float uSparkCount;  // particles below this index are also drawn sharp
varying vec3 vColor;
varying float vLight;

void main() {
    Pose p = pose(uNow, uNowB, uNowJ);
    float shadowPx = uNowB.y * uField.x * uNow.z;
    float back = smoothstep(-20.0, 20.0, p.depth);
    float weight;
    vec2 off = p.off;
    if (uPass < 0.5) {
        weight = 1.0 - back;
    } else if (uPass < 1.5) {
        weight = back;
        off = bend(off, p.depth, shadowPx, false);
    } else {
        // The second image is faint and only near the ring.
        weight = back * 0.5 * (1.0 - smoothstep(1.5, 3.0, length(off) / max(uLens * shadowPx, 1.0))) * step(1.0, shadowPx);
        off = bend(off, p.depth, shadowPx, true);
    }
    float light = p.light * weight;
    if (light <= 1e-5) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        vLight = 0.0;
        vColor = vec3(0.0);
        return;
    }
    gl_Position = vec4(designToClip(uHole + off), 0.0, 1.0);
    // Size in device px (at least 2, so a sprite covers a pixel of the half-size target); light spread over it.
    float px = clamp(p.size * uPxPerDesign, 1.0 / uTarget, 40.0 / uTarget);
    gl_PointSize = px * uTarget;
    // A particle that is also drawn sharp gives that share of its light to the sharp draw.
    float own = float(gl_VertexID) < uSparkCount ? 1.0 - uSparkShare : 1.0;
    vLight = light * own * uPxPerDesign * uPxPerDesign / (0.192 * px * px);
    vColor = p.col;
}
`;

const GLOW_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vLight;
void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0;
    float d = dot(c, c);
    if (d > 1.0) discard;
    gl_FragColor = vec4(vColor * vLight * exp(-4.0 * d), 1.0);
}
`;

const SPARK_VERT = /* glsl */ `
${POSE_GLSL}
uniform float uPxPerDesign;
uniform float uMaxPx;
uniform float uTrack;
attribute vec2 aCorner;  // x: 0 head .. 1 tail; y: side -1 .. 1
varying vec3 vColor;
varying float vLight;
varying vec2 vCorner;

vec2 shown(Pose p, float shadowPx) {
    float back = smoothstep(-20.0, 20.0, p.depth);
    vec2 bent = bend(p.off, p.depth, shadowPx, false);
    return uHole + mix(p.off, bent, back);
}

void main() {
    Pose a = pose(uNow, uNowB, uNowJ);
    Pose b = pose(uPrev, uPrevB, uPrevJ);
    vec2 pa = (designToClip(shown(a, uNowB.y * uField.x * uNow.z)) * 0.5 + 0.5) * uRes;
    vec2 pb = (designToClip(shown(b, uPrevB.y * uField.x * uPrev.z)) * 0.5 + 0.5) * uRes;
    vec2 d = pa - pb;
    float len = length(d);
    vec2 dir = len > 1e-3 ? d / len : vec2(1.0, 0.0);
    vec2 nrm = vec2(-dir.y, dir.x);
    bool tracked = uTrack > 0.5 && aLook.w > 0.5;
    float width = tracked ? 4.0 : 1.3;
    float streak = clamp(len, width, uMaxPx);
    if (tracked) streak = max(streak, 6.0);
    vec2 px = pa - dir * streak * aCorner.x + nrm * width * aCorner.y;
    // Pad the head so the sprite is never shorter than it is wide.
    px += dir * width * 0.5 * (1.0 - aCorner.x * 2.0);
    gl_Position = vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0);
    // On the boot screen the sharp draw carries the text's crispness; in orbit only moving matter is drawn sharp (as streaks), so slow
    // matter reads as cloud, not as scattered dots.
    float moving = mix(1.0, smoothstep(3.0, 14.0, len), a.s);
    float light = a.light * uSparkShare * moving * (1.0 + 3.0 * a.tunnel) * uPxPerDesign * uPxPerDesign / (streak * width * 0.9);
    vLight = tracked ? 1.6 * uFade : light;
    vColor = tracked ? vec3(1.0, 0.05, 0.05) : a.col;
    vCorner = aCorner;
    if (!tracked && a.light <= 1e-5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const SPARK_FRAG = /* glsl */ `
varying vec3 vColor;
varying float vLight;
varying vec2 vCorner;
void main() {
    float across = exp(-vCorner.y * vCorner.y * 2.5);
    float along = 1.0 - 0.7 * vCorner.x;
    gl_FragColor = vec4(vColor * vLight * across * along, 1.0);
}
`;

/** A deterministic random sequence, so every visit draws the same field. */
function rng(seed: number) {
    let s = seed;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

/** A second generator (mulberry32) whose successive values are free of the lattice that successive values of rng() fall on. */
function rng2(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** What placing the particles needs: the field's scale, the hole's, the kind's stage map, and the Form-time functions. */
export interface PlaceView {
    k: number;
    kh: number;
    css: number;
    stages: typeof OPENING.stages.full | typeof OPENING.stages.short;
    zoomAt: (t: number) => number;
    tauAt: (t: number) => number;
}

export interface Matter {
    /** Drawn into the light targets (blackHole.ts), three times a frame (uPass 0, 1, 2). Not part of the scene. */
    glow: THREE.Points;
    /** Particles from this index on are haze (drawn into the quarter-size targets); `count` particles in all. */
    hazeStart: number;
    count: number;
    /** Drawn in the scene, after the hole's composite. */
    sparks: THREE.Mesh;
    glowUniforms: Record<string, THREE.IUniform>;
    sparkUniforms: Record<string, THREE.IUniform>;
    /** Places every particle on the boot screen as sampled at ENTER, and gives each its path. Returns false if there was nothing to place. */
    place: (sample: BootSample, view: PlaceView) => boolean;
    /** Uniforms every draw of the matter shares (the journey's are set each frame by the opening scene). */
    shared: Record<string, THREE.IUniform>;
    setState: (now: FieldState, prev: FieldState) => void;
    /** Halves the sharp particles drawn (the safety valve). */
    halveSparks: () => void;
    dispose: () => void;
}

/**
 * A filament's colour on the nebula cycle (turns; config palette.nebula has 8 colours): about 55% fire (orange, amber, gold, warm yellow),
 * 20% hot pink and magenta, 25% violet and purple. Every radius gets every family, so the inner rings are as varied as the outer clouds.
 */
function filamentHue(a: number, b: number) {
    if (a < 0.55) return (b * 3.4) / 8;
    if (a < 0.75) return (3.8 + b * 1.8) / 8;
    return (5.6 + b * 2.0) / 8;
}

export function createMatter(count: number, sparkCount: number): Matter {
    const rand = rng(20261221);
    const randJ = rng2(20261222);
    const gauss = () => {
        const u = Math.max(rand(), 1e-7);
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
    };
    sparkCount = Math.min(sparkCount, count);

    // Filaments: radius rank (0 inner .. 1 outer), pitch, phase, thickness, colour family, knots.
    const F = M.filaments;
    const fil = Array.from({ length: F }, (_, f) => {
        const knots = M.knots[0] + Math.floor(rand() * (M.knots[1] - M.knots[0] + 1));
        const u = (f + 0.5) / F;
        return {
            u,
            pitch: 0.06 + rand() * 0.14,
            phase: rand() * Math.PI * 2,
            spread: rand() < 0.35 ? 0.05 + rand() * 0.05 : 0.012 + rand() * 0.025,
            hue: filamentHue(rand(), rand()),
            warp: (rand() < 0.5 ? -1 : 1) * M.warp * rand() * rand(),
            node: rand() * Math.PI * 2,
            knots: Array.from({ length: knots }, () => ({ at: rand() * Math.PI * 1.6, width: 0.12 + rand() * 0.3 })),
            weight: 1.3 - 0.6 * u,
        };
    });
    const totalWeight = fil.reduce((a, f) => a + f.weight, 0);
    const pickFilament = () => {
        let x = rand() * totalWeight;
        for (let f = 0; f < F; f++) {
            x -= fil[f].weight;
            if (x <= 0) return f;
        }
        return F - 1;
    };

    // Per particle, fixed: filament, radius rank, shape and look. Placed on the boot screen at ENTER.
    const filOf = new Uint16Array(count);
    const rank = new Float32Array(count);
    const home = new Float32Array(count * 4);
    const start = new Float32Array(count * 4);
    const path = new Float32Array(count * 4);
    const shape = new Float32Array(count * 4);
    const look = new Float32Array(count * 4);
    const journey = new Float32Array(count * 4);
    // The haze is the last particles, so it is drawn as one range into the quarter-size targets.
    const hazeStart = Math.max(sparkCount, Math.floor(count * (1 - M.haze)));
    for (let i = 0; i < count; i++) {
        const f = pickFilament();
        filOf[i] = f;
        rank[i] = (f + rand()) / F;
        const ff = fil[f];
        // Wide haze gives the clouds their volume (thicker, in layers); the rest are soft cloud and fine dust.
        const haze = i >= hazeStart;
        shape[i * 4] = gauss() * (0.012 + 0.05 * ff.u) * (haze ? 2.5 : 1);
        // Away from the hole, fine dust would read as scattered dots: there the particles are larger and softer, so they read as cloud.
        const soft = 1 + 0.9 * Math.min(1, ff.u / 0.6);
        shape[i * 4 + 1] = haze ? 10 + rand() * 16 : rand() < 0.8 ? (3 + rand() * 6) * soft : (1 + rand() * 1.4) * soft;
        shape[i * 4 + 2] = rand() * 6.283;
        look[i * 4] = ff.hue + gauss() * 0.035;
        look[i * 4 + 2] = ff.warp * (haze ? 1.5 : 1);
        start[i * 4 + 3] = ff.node;
        path[i * 4] = 1e4;
        path[i * 4 + 1] = 1e4 + 1;
        // Inside the horizon: where in the nebula it settles (a fraction of the nebula's rectangle), its place across its stream and its
        // depth along the passage.
        // (A sequence of its own, so the approved Dissolve, Form and Enter keep every particle exactly where it was.)
        journey[i * 4] = randJ();
        journey[i * 4 + 1] = randJ();
        journey[i * 4 + 2] = randJ();
        journey[i * 4 + 3] = randJ();
    }
    // Tracked particles: spread through the sharp ones.
    const trackEvery = Math.max(1, Math.floor(sparkCount / M.tracked));
    for (let j = 0; j < M.tracked; j++) look[Math.min(sparkCount - 1, j * trackEvery + 7) * 4 + 3] = 1;

    const attrs = {
        aHome: new THREE.BufferAttribute(home, 4),
        aStart: new THREE.BufferAttribute(start, 4),
        aPath: new THREE.BufferAttribute(path, 4),
        aShape: new THREE.BufferAttribute(shape, 4),
        aLook: new THREE.BufferAttribute(look, 4),
        aJourney: new THREE.BufferAttribute(journey, 4),
    };
    const glowGeometry = new THREE.BufferGeometry();
    glowGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count), 1));
    for (const [name, a] of Object.entries(attrs)) glowGeometry.setAttribute(name, a);

    // The sparks: the first sparkCount particles, one quad each (instanced, sharing the same values).
    const sparkGeometry = new THREE.InstancedBufferGeometry();
    sparkGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    sparkGeometry.setAttribute("aCorner", new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, 1, -1, 1, 1]), 2));
    sparkGeometry.setIndex([0, 2, 1, 1, 2, 3]);
    const sparkAttrs = {
        aHome: new THREE.InstancedBufferAttribute(home.subarray(0, sparkCount * 4), 4),
        aStart: new THREE.InstancedBufferAttribute(start.subarray(0, sparkCount * 4), 4),
        aPath: new THREE.InstancedBufferAttribute(path.subarray(0, sparkCount * 4), 4),
        aShape: new THREE.InstancedBufferAttribute(shape.subarray(0, sparkCount * 4), 4),
        aLook: new THREE.InstancedBufferAttribute(look.subarray(0, sparkCount * 4), 4),
        aJourney: new THREE.InstancedBufferAttribute(journey.subarray(0, sparkCount * 4), 4),
    };
    for (const [name, a] of Object.entries(sparkAttrs)) sparkGeometry.setAttribute(name, a);
    sparkGeometry.instanceCount = sparkCount;

    const shared: Record<string, THREE.IUniform> = {
        uRes: { value: new THREE.Vector2(1, 1) },
        uFrame: { value: new THREE.Vector4(688, 384, 1376, 768) },
        uHole: { value: new THREE.Vector2(688, 384) },
        uField: { value: new THREE.Vector4(1, M.distance, M.roll * DEG, M.outer) },
        uLens: { value: M.lens },
        uNow: { value: new THREE.Vector4(0, 0, 1, 1) },
        uNowB: { value: new THREE.Vector4(M.inclination[0] * DEG, 0, 1, 0) },
        uNowJ: { value: new THREE.Vector4(0, 0, OPENING.sunrise.x, OPENING.sunrise.y) },
        uPrev: { value: new THREE.Vector4(0, 0, 1, 1) },
        uPrevB: { value: new THREE.Vector4(M.inclination[0] * DEG, 0, 1, 0) },
        uPrevJ: { value: new THREE.Vector4(0, 0, OPENING.sunrise.x, OPENING.sunrise.y) },
        uBright: { value: 0.75 },
        uSparkShare: { value: 0.35 },
        uFade: { value: 1 },
        uPxPerDesign: { value: 1 },
        uSparkCount: { value: sparkCount },
        uHomeSize: { value: 1 },
        uHandoff: { value: S.handoff },
        uJourney: { value: new THREE.Vector4(S.horizon, 1e4, 1e4 + 1, 0) },
        uSettle: { value: new THREE.Vector4(1e4, 1e4 + 1, 1, 0) },
        uInterior: { value: new THREE.Vector2(1e4, 1e4 + 1) },
        uCross: { value: new THREE.Vector3(1e4, 1e4 + 1, 1) },
        uTunnelFull: { value: 1000 },
        uMatterOut: { value: new THREE.Vector2(1e4, 1e4 + 1) },
        uSun: { value: new THREE.Vector2(OPENING.sunrise.x, OPENING.sunrise.y) },
        uNebulaRect: { value: new THREE.Vector4(...EFFECTS.rects.nebula) },
        uSettleArea: { value: (EFFECTS.rects.nebula[2] * EFFECTS.rects.nebula[3]) / count },
        // Arrival's copied frame (world.ts fills these in).
        uFull: { value: null },
        uPlain: { value: null },
        uCapFrame: { value: new THREE.Vector4(688, 384, 1376, 768) },
        uHasPlain: { value: 0 },
    };
    const glowUniforms: Record<string, THREE.IUniform> = { ...shared, uPass: { value: 0 }, uTarget: { value: 0.5 } };
    const glowMaterial = new THREE.ShaderMaterial({
        uniforms: glowUniforms,
        vertexShader: GLOW_VERT,
        fragmentShader: GLOW_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    // Positions are made in the shader: never measured on the CPU, never picked.
    glowGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    sparkGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
    const glow = new THREE.Points(glowGeometry, glowMaterial);
    glow.raycast = () => {};
    glow.frustumCulled = false;
    glow.name = "opening-matter-glow";

    const sparkUniforms: Record<string, THREE.IUniform> = { ...shared, uMaxPx: { value: M.sparkMaxPx }, uTrack: { value: 0 } };
    const sparkMaterial = new THREE.ShaderMaterial({
        uniforms: sparkUniforms,
        vertexShader: SPARK_VERT,
        fragmentShader: SPARK_FRAG,
        transparent: true,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Mesh(sparkGeometry, sparkMaterial);
    sparks.raycast = () => {};
    sparks.frustumCulled = false;
    sparks.name = "opening-matter-sparks";

    // Inner orbits for what is nearest the centre: the letters, then the brackets, the two lines, and the 100% line outermost.
    const order = [PART.letters, PART.brackets, PART.initializing, PART.headphones, PART.line];

    function place(sample: BootSample, view: PlaceView) {
        const stg = view.stages;
        const release = stg.release;
        const windows: Record<number, readonly [number, number]> = {
            [PART.line]: release.line,
            [PART.headphones]: release.headphones,
            [PART.initializing]: release.initializing,
            [PART.brackets]: release.brackets,
            [PART.letters]: release.letters,
        };
        shared.uHandoff.value = stg.handoff;
        const n = sample.count;
        if (n === 0) return false;
        const px = sample.pixels;
        // Pixels of each part, and the share of particles each part gets (in proportion to its pixels).
        const byPart = new Map<number, number[]>();
        for (let s = 0; s < n; s++) {
            const part = px[s * 4 + 2];
            if (!byPart.has(part)) byPart.set(part, []);
            byPart.get(part)!.push(s);
        }
        const parts = order.filter((p) => byPart.has(p));
        const cum: number[] = [];
        let acc = 0;
        for (const p of parts) {
            acc += byPart.get(p)!.length / n;
            cum.push(acc);
        }
        const partOf = (u: number) => {
            for (let j = 0; j < parts.length; j++) if (u < cum[j]) return j;
            return parts.length - 1;
        };
        // Each part's particles take its pixels in turn, sharp particles first, so every pixel has a sharp particle where there are enough.
        const lists = parts.map(() => [] as number[]);
        for (let i = 0; i < count; i++) lists[partOf(rank[i])].push(i);
        const perPixel = new Uint16Array(n);
        const pixelOf = new Uint32Array(count);
        parts.forEach((p, j) => {
            const pixels = byPart.get(p)!;
            const list = lists[j].sort((a, b) => (a < sparkCount ? 0 : 1) - (b < sparkCount ? 0 : 1) || a - b);
            list.forEach((i, m) => {
                const s = pixels[m % pixels.length];
                pixelOf[i] = s;
                perPixel[s]++;
            });
        });

        const k = view.k;
        const inc = M.inclination[0] * DEG;
        const ci = Math.cos(inc);
        const si = Math.sin(inc);
        const cr = Math.cos(-M.roll * DEG);
        const sr = Math.sin(-M.roll * DEG);
        const D0 = M.distance;
        const shadow = (M.shadow * view.kh) / k;
        const rin = shadow * M.inner;
        const rout = Math.max(M.outer, rin * 3);
        // Light at home: the ink's opacity, shared by the pixel's particles (tuned so the soft and sharp draws together match the HTML).
        const scaleOf = (part: number) => (part === PART.letters || part === PART.brackets ? 3 : 2);
        shared.uHomeSize.value = 1.2 / Math.max(view.css, 0.5);
        // More particles share the same light, so each carries less (the clouds get denser, not just brighter).
        const share = Math.sqrt(120_000 / count);
        const swallowedBy = new Map<number, boolean>();

        for (let i = 0; i < count; i++) {
            const s = pixelOf[i];
            const x = px[s * 4];
            const y = px[s * 4 + 1];
            const part = px[s * 4 + 2];
            const key = px[s * 4 + 3];
            const ink = sample.ink[part] ?? 1;
            const sc = scaleOf(part);
            const area = 1 / (sc * sc * view.css * view.css); // design px^2 a pixel stands for
            home[i * 4] = x;
            home[i * 4 + 1] = y;
            home[i * 4 + 2] = (1.1 * ink * area) / Math.max(perPixel[s], 1);

            const [a, b] = windows[part] ?? release.letters;
            const r0 = a + (b - a) * key + rand() * 0.06;
            const travel = stg.travel[0] + (stg.travel[1] - stg.travel[0]) * rand();
            const r1 = r0 + travel;

            // Home on the disc: undo the roll, the field scale and the perspective at release (height 0).
            const dx = (x - sample.cx) / k;
            const dy = (y - sample.cy) / k;
            const ux = cr * dx - sr * dy;
            const uy = sr * dx + cr * dy;
            const D = D0 / view.zoomAt(r0);
            const Y = (-uy * D) / (uy * si + D0 * ci);
            const X = (ux * (D + Y * si)) / D0;
            const Rh = Math.hypot(X, Y);
            const phih = Math.atan2(Y, X);

            const ff = fil[filOf[i]];
            const R0f = rin * Math.pow(rout / rin, Math.pow(ff.u, 0.9));
            const omega = M.orbit * Math.pow(M.reference / R0f, 1.5);
            const tau1 = view.tauAt(r1);
            const tau0 = view.tauAt(r0);
            // Where along its filament the particle settles, in the filament's turning frame: most in its knots, the rest along the arc.
            const knot = ff.knots[Math.floor(rand() * ff.knots.length)];
            // Haze always gathers in the knots (clouds with gaps between them, not an even fog); the rest mostly does too.
            const knotted = i >= hazeStart || rand() < 0.7;
            const gk = gauss();
            const along = knotted ? knot.at + gk * knot.width : rand() * Math.PI * 2;
            // The filament's shape (a loose spiral arc) at that place, and the particle's offset across it.
            const wrapped = along - Math.PI * 2 * Math.floor((along + Math.PI) / (Math.PI * 2));
            let R0 = R0f * Math.exp(ff.pitch * wrapped) * (1 + gauss() * ff.spread);
            let swallowed = false;
            if (part === PART.letters) {
                if (!swallowedBy.has(s)) swallowedBy.set(s, rand() < M.swallowed);
                swallowed = swallowedBy.get(s)!;
            }
            if (swallowed) R0 = shadow * 0.6;
            // Some inner matter keeps feeding the hole after it settles.
            let feed = 0;
            if (!swallowed && ff.u < 0.5 && rand() < M.feeding) feed = Math.round(M.feedSpeed[0] + rand() * (M.feedSpeed[1] - M.feedSpeed[0]));
            home[i * 4 + 3] = part + 8 * feed;
            const omegaP = M.orbit * Math.pow(M.reference / Math.max(R0, 1), 1.5);
            // It arrives there turning only forward from home, at least as far as its orbit turns while it travels (so it spirals in).
            const TAU = Math.PI * 2;
            const target = ff.phase + along + omega * tau1;
            const least = omegaP * (tau1 - tau0) + 0.25;
            let sweep = target - phih - TAU * Math.floor((target - phih) / TAU);
            if (sweep < least) sweep += TAU * Math.ceil((least - sweep) / TAU);
            const thetaArrive = phih + sweep;
            start[i * 4] = Rh;
            start[i * 4 + 1] = phih;
            start[i * 4 + 2] = a - stg.handoff;
            path[i * 4] = r0;
            path[i * 4 + 1] = r1;
            path[i * 4 + 2] = thetaArrive - omegaP * tau1;
            path[i * 4 + 3] = R0;
            shape[i * 4 + 3] = omegaP;
            // Orbit light: brighter inward and in knots.
            const radial = Math.pow(Math.max(R0, rin) / rin, -0.15);
            const inKnot = knotted ? Math.exp(-gk * gk) : 0.3;
            // The letters are half of all pixels and all go to the inner orbits: dimmer each, so the young hole's core does not burn out.
            const hazeLight = i >= hazeStart ? 1.3 : 1;
            // Violet and purple are darker colours than gold: they carry more light, so every family reads equally strongly.
            const h8 = (((ff.hue % 1) + 1) % 1) * 8;
            const family = h8 >= 5.6 ? 1.6 : h8 >= 3.8 ? 1.15 : 1;
            look[i * 4 + 1] = (0.55 + 0.9 * rand()) * radial * (0.45 + 1.1 * inKnot) * (part === PART.letters ? 0.5 : 1) * hazeLight * family * share;
        }
        for (const a of [...Object.values(attrs), ...Object.values(sparkAttrs)]) a.needsUpdate = true;
        (shared.uHole.value as THREE.Vector2).set(sample.cx, sample.cy);
        (shared.uField.value as THREE.Vector4).set(k, D0, M.roll * DEG, rout);
        return true;
    }

    return {
        glow,
        hazeStart,
        count,
        sparks,
        glowUniforms,
        sparkUniforms,
        place,
        shared,
        setState(now, prev) {
            (shared.uNow.value as THREE.Vector4).set(now.t, now.tau, now.zoom, now.infall);
            (shared.uNowB.value as THREE.Vector4).set(now.inc, now.shadow, 0, 0);
            (shared.uNowJ.value as THREE.Vector4).set(now.travel, now.turn, now.vpx, now.vpy);
            (shared.uPrev.value as THREE.Vector4).set(prev.t, prev.tau, prev.zoom, prev.infall);
            (shared.uPrevB.value as THREE.Vector4).set(prev.inc, prev.shadow, 0, 0);
            (shared.uPrevJ.value as THREE.Vector4).set(prev.travel, prev.turn, prev.vpx, prev.vpy);
        },
        halveSparks() {
            sparkGeometry.instanceCount = Math.max(1, Math.floor(sparkGeometry.instanceCount / 2));
            shared.uSparkCount.value = sparkGeometry.instanceCount;
        },
        dispose() {
            glowGeometry.dispose();
            glowMaterial.dispose();
            sparkGeometry.dispose();
            sparkMaterial.dispose();
        },
    };
}
