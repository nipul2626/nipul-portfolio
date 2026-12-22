/**
 * The portrait's shaders (blueprint section 3). Points are placed entirely on the GPU: picture position from `position.xy`, colour from the
 * cleaned photo, relief and feature weight from the data picture. Like Arrival's own shaders, colours are written as display values
 * (no tone mapping), so the portrait sits in the same colour world as the rest of the scene.
 */
import { DISSOLVE_GLSL, PARTICLE_GLSL } from "../collapse/dissolve";
import { REPEL_WIDTH } from "./repel";

/** Shared by the base, sparkle and (4B-5) collapse passes, so every pass places a point identically. */
export const PORTRAIT_PLACE_GLSL = /* glsl */ `
uniform sampler2D uColour;
uniform sampler2D uData;
uniform vec2 uOrigin;      // design px of the picture's top-left corner
uniform vec2 uSize;        // design px size of the picture
uniform float uDepth;      // back plane distance (world units along -Z)
uniform float uRelief;     // relief in world units at the back plane
uniform float uPxu;        // world units per design px at depth 1
uniform vec2 uCentre;      // design frame centre (688, 384)
uniform vec2 uFace;        // face centre, design px
uniform float uTime;       // About's ambient clock
uniform float uBand;       // dissolve band threshold (data R)
uniform vec2 uCycle;       // band renewal cycle range, seconds

// Ambient offset in design px (closed form in time, as the opening's matter.ts): features almost still, cheeks and forehead
// breathe about 1 px, the dissolve band drifts outward and renews itself. Returns xy offset and a band fade in z.
vec3 portraitMotion(vec2 p, float inner, float feature, float seed) {
  const float TAU = 6.2831853;
  vec2 fromFace = p - uFace;
  float breathe = sin(TAU * uTime / 7.3) * 0.0028 + sin(TAU * uTime / 11.9 + 1.3) * 0.0016;
  vec2 off = fromFace * breathe * (1.0 - 0.75 * feature);
  // A tiny individual shimmer, under 0.3 px on the features.
  float amp = mix(0.55, 0.12, feature);
  off += amp * vec2(sin(TAU * (uTime / (3.1 + seed * 2.7) + seed * 7.0)), cos(TAU * (uTime / (3.7 + seed * 2.1) + seed * 3.0)));
  float fade = 1.0;
  if (inner < uBand) {
    float edge = 1.0 - inner / uBand;                       // 0 at the inner side of the band, 1 at the silhouette
    float period = mix(uCycle.x, uCycle.y, fract(seed * 13.7));
    float phase = fract(uTime / period + seed);
    vec2 dir = normalize(fromFace + vec2(0.001));
    vec2 curl = vec2(-dir.y, dir.x) * sin(TAU * (phase * 0.6 + seed));
    off += (dir * 30.0 + curl * 7.0) * phase * edge * edge;
    fade = smoothstep(0.0, 0.12, phase) * (1.0 - smoothstep(0.55, 1.0, phase) * edge);
  }
  return vec3(off, fade);
}

vec3 designToWorld(vec2 p, float d) {
  return vec3((p.x - uCentre.x) * uPxu * d, -(p.y - uCentre.y) * uPxu * d, -d);
}

// ---- formation (4B-4): aForm = (parent u, parent v, birth s, drift s; 0 = traveller). uFormT = formation time (s), large = formed.
uniform float uFormT;
float hashF(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
// 0..1 how far a bud has drifted from its parent's site to its own; -1 before it is born (or, for a traveller, before it lands).
float formState(vec4 f) {
  if (f.w <= 0.0) return uFormT >= f.z ? 1.0 : -1.0;
  if (uFormT < f.z) return -1.0;
  float s = clamp((uFormT - f.z) / f.w, 0.0, 1.0);
  return s * s * (3.0 - 2.0 * s);
}
`;

export const PORTRAIT_VERTEX = /* glsl */ `
${PORTRAIT_PLACE_GLSL}
attribute float aRank;   // position = (u, v, seed), see portraitPoints.ts
attribute vec4 aForm;     // formation, see portraitPoints.ts
uniform float uSprite;     // sprite diameter, design px
uniform float uPx;         // device px per design px on screen
uniform float uSparkle;    // 1 for the additive sparkle population
uniform float uFormFade;   // reduced motion: the whole portrait cross-fades instead of forming
uniform vec2 uWin;         // 4B-5: the portrait's collapse window
// 4B-R1: the cursor's repulsion (portrait/repel.ts): this point's offset from its reference, design px (z toward the camera).
uniform highp sampler2D uRepel;
uniform float uRepelOn;    // 0 while every point rests at its reference: the offset is then not read at all
uniform int uRepelBase;    // this layer's first texel (the sparkle layer follows the base layer)
uniform vec3 uRepelLook;   // depth scale, dimming as a point is pushed back, glow as it is pushed aside
${PARTICLE_GLSL}
varying vec3 vColour;
varying float vAlpha;
varying float vFeature;
// 4B-5: the portrait comes apart in the order it formed: the dissolve band first, then shoulders, hair and cheeks, the eyes last.
float portraitBirth(float rank, vec3 q) { return uWin.x + (uWin.y - uWin.x) * clamp(0.85 * rank + 0.15 * dissolveNoise(q), 0.0, 1.0); }

void main() {
  vec2 aUv = position.xy;
  float aSeed = position.z;
  float fs = formState(aForm);
  vec2 from = aForm.xy;
  vec4 data = texture2D(uData, aUv);
  float inner = data.r, depth = data.g, feature = data.b;
  // The photo's own borders (the shoulders run off its sides and bottom) are not a silhouette: they dissolve like the edge band.
  float border = min(min(smoothstep(0.0, 0.08, aUv.x), smoothstep(0.0, 0.08, 1.0 - aUv.x)), smoothstep(0.0, 0.2, 1.0 - aUv.y));
  inner = min(inner, border * uBand * 1.6);
  vec2 p = uOrigin + mix(from, aUv, max(fs, 0.0)) * uSize;
  vec3 m = portraitMotion(p, inner, feature, aSeed);
  p += m.xy;
  float d = uDepth - mix(texture2D(uData, from).g, depth, max(fs, 0.0)) * uRelief;
  vec3 rep = vec3(0.0);
  if (uRepelOn > 0.5) {
    int id = gl_VertexID + uRepelBase;
    rep = texelFetch(uRepel, ivec2(id % ${REPEL_WIDTH}, id / ${REPEL_WIDTH}), 0).xyz;
    p += rep.xy;
    d -= rep.z * uRepelLook.x * uPxu * uDepth;
  }
  vec3 world = designToWorld(p, d);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);

  // Lighting from the relief: warm amber key from the left, magenta-violet rim from the right that follows the silhouette.
  float e = 1.5 / 1024.0;
  float dx = texture2D(uData, aUv + vec2(e, 0.0)).g - texture2D(uData, aUv - vec2(e, 0.0)).g;
  float dy = texture2D(uData, aUv + vec2(0.0, e)).g - texture2D(uData, aUv - vec2(0.0, e)).g;
  vec3 n = normalize(vec3(-dx * 9.0, dy * 9.0, 1.0));
  float key = max(dot(n, normalize(vec3(-0.75, 0.35, 0.55))), 0.0);
  float rimSide = smoothstep(-0.1, 0.7, n.x) * smoothstep(0.2, 0.75, aUv.x);
  float rim = pow(1.0 - clamp(inner, 0.0, 1.0), 1.6) * rimSide;
  vec3 c = mix(texture2D(uColour, from).rgb, texture2D(uColour, aUv).rgb, max(fs, 0.0));
  c *= 0.86 + 0.3 * key * vec3(1.0, 0.8, 0.55);
  c += vec3(0.62, 0.22, 0.85) * rim * 0.42;
  if (uRepelOn > 0.5) {
    // Pushed back into depth it dims a little; pushed aside it catches a little warm light (nothing changes at rest).
    c *= 1.0 - uRepelLook.y * clamp(-rep.z / 30.0, 0.0, 1.0);
    c += vec3(1.0, 0.62, 0.36) * uRepelLook.z * smoothstep(3.0, 30.0, length(rep.xy));
  }
  vColour = c;
  vFeature = feature;

  // No global fade-in: a point shows only once its traveller has landed (or it has been budded from one).
  float formed = (fs < 0.0 ? 0.0 : 1.0) * uFormFade;
  vAlpha = m.z * formed * smoothstep(0.0, 0.35, border) * (uSparkle > 0.5 ? 0.55 + 0.45 * sin(6.2831853 * (uTime / (2.3 + aSeed * 3.1) + aSeed * 5.0)) : 1.0);
  float size = uSprite * mix(1.0, 0.8, feature) * (uSparkle > 0.5 ? 1.35 : 1.0);
  // 4B-5: this buffer becomes the portrait's particles (no second copy): each point falls once its moment comes.
  if (uCT >= 0.0) {
    if (uSparkle > 0.5) vAlpha *= 1.0 - smoothstep(0.0, 0.4, uCT);
    else {
      float birth = portraitBirth(aRank, vec3(p, d));
      if (uCT >= birth) {
        float slot = survivorSlot(), heat;
        vec4 f = infall(vec3(p, d), birth, aSeed * 977.0, slot >= 0.0 ? 1.0 : 0.0, slot, heat);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(undolly(designToWorld(f.xy, f.z)), 1.0);
        vColour = heated(vColour, heat, slot, aSeed);
        vAlpha *= f.w;
        size = mix(size, 1.6, heat);
        d = f.z;
      } else vColour += EMBER * (1.0 - smoothstep(0.0, EDGE, birth - uCT)) * 0.9;
    }
  }
  gl_PointSize = max(1.0, size * uPx * (uDepth / d));
}
`;

/**
 * The travelling matter (4B-4): the travellers in flight, drawn from the same buffer (its first `travellers` points). Each leaves Arrival's
 * matter (the nebula's light in the frame-0 copies, the hero text, About's dust), follows the circular flow about the face and lands on its
 * own site exactly when the base pass starts drawing it, its colour turning from the matter's to the photo's as it settles.
 */
export const MATTER_VERTEX = /* glsl */ `
${PORTRAIT_PLACE_GLSL}
attribute vec4 aForm;
uniform float uSprite, uPx;
uniform vec2 uFlightRange;   // flight duration range (s)
uniform float uSwirl;        // extra turns about the face along the way
uniform vec3 uSources;       // shares: nebula, hero, (dust = the rest)
uniform vec4 uHero;          // hero text block, design px (x, y, w, h)
uniform vec4 uWindow;        // visible design window (x0, y0, w, h)
uniform sampler2D uCapFull, uCapPlain; uniform vec4 uCapFrame; uniform float uHasCap;
varying vec3 vColour; varying float vAlpha;
// The copies are fixed to the screen (4B-6): a design point d of the window now was seen, at capture, at the same place on the screen.
vec2 capUv(vec2 d) { vec2 f = (d - uWindow.xy) / uWindow.zw; return vec2(f.x, 1.0 - f.y); }
vec3 nebulaAt(vec2 d) { vec2 uv = capUv(d); if (uHasCap < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  return max(textureLod(uCapFull, uv, 0.0).rgb - textureLod(uCapPlain, uv, 0.0).rgb, 0.0); }
void main() {
  vec2 aUv = position.xy; float aSeed = position.z;
  float land = aForm.z;
  float dur = mix(uFlightRange.x, uFlightRange.y, hashF(aSeed * 7.1));
  float tau = (uFormT - (land - dur)) / dur;
  vAlpha = 0.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 0.0;
  if (tau < 0.0 || tau >= 1.0) return;
  // Where this grain of matter starts.
  float pick = hashF(aSeed * 3.3);
  vec2 S; vec3 sc;
  if (pick < uSources.x) {
    // Arrival's nebula light: the brightest of four places tried in the frame.
    float best = -1.0;
    for (int i = 0; i < 4; i++) {
      vec2 q = uWindow.xy + vec2(hashF(aSeed * 11.0 + float(i) * 1.7), hashF(aSeed * 13.0 + float(i) * 2.3)) * uWindow.zw * vec2(1.0, 0.75);
      vec3 l = nebulaAt(q); float b = max(l.r, max(l.g, l.b)) + hashF(aSeed + float(i)) * 0.02;
      if (b > best) { best = b; S = q; sc = l; }
    }
    sc = uHasCap > 0.5 ? clamp(sc * 2.2, 0.0, 1.0) + vec3(0.05, 0.02, 0.0) : mix(vec3(1.0, 0.45, 0.12), vec3(0.8, 0.25, 0.7), hashF(aSeed * 5.0));
  } else if (pick < uSources.x + uSources.y) {
    S = uHero.xy + vec2(hashF(aSeed * 17.0), hashF(aSeed * 19.0)) * uHero.zw;
    sc = mix(vec3(1.0, 0.93, 0.85), vec3(1.0, 0.55, 0.2), hashF(aSeed * 23.0));
  } else {
    S = uWindow.xy + vec2(hashF(aSeed * 29.0), hashF(aSeed * 31.0)) * uWindow.zw;
    sc = vec3(1.0, 0.7, 0.5) * 0.5;
  }
  vec2 H = uOrigin + aUv * uSize;
  // Circular flow about the face: polar interpolation with extra turns, easing in to the landing.
  vec2 a0v = S - uFace, a1v = H - uFace;
  float a0 = atan(a0v.y, a0v.x), a1 = atan(a1v.y, a1v.x);
  float da = a1 - a0; da -= 6.2831853 * floor((da + 3.14159265) / 6.2831853);
  float e = 1.0 - pow(1.0 - tau, 2.2);
  float ang = a0 + (da - uSwirl * 6.2831853) * e;
  float r = mix(length(a0v), length(a1v), e);
  vec2 p = uFace + vec2(cos(ang), sin(ang)) * r;
  vec4 data = texture2D(uData, aUv);
  float d = mix(uDepth * 1.25, uDepth - data.g * uRelief, e);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(designToWorld(p, d), 1.0);
  vec3 photo = texture2D(uColour, aUv).rgb;
  vColour = mix(sc, photo, smoothstep(0.55, 1.0, tau));
  vAlpha = smoothstep(0.0, 0.12, tau) * mix(1.0, 0.85, tau);
  gl_PointSize = max(1.0, uSprite * mix(1.6, 1.0, tau) * uPx * (uDepth / d));
}
`;

export const MATTER_FRAGMENT = /* glsl */ `
varying vec3 vColour; varying float vAlpha;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0; float r2 = dot(q, q);
  if (r2 > 1.0 || vAlpha <= 0.002) discard;
  gl_FragColor = vec4(vColour * exp(-r2 * 3.0) * vAlpha, 1.0);
}
`;

export const PORTRAIT_FRAGMENT = /* glsl */ `
uniform float uSparkle;
varying vec3 vColour;
varying float vAlpha;
varying float vFeature;

void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q);
  if (r2 > 1.0 || vAlpha <= 0.002) discard;
  if (uSparkle > 0.5) {
    // Additive grain: a soft hot core.
    float g = exp(-r2 * 4.0);
    gl_FragColor = vec4(vColour * vec3(1.15, 1.0, 1.05) * g * 0.55 * vAlpha, 1.0);
  } else {
    // Base layer: the photo's colour with normal blending, so dark hair stays dark over a bright nebula.
    float a = smoothstep(1.0, mix(0.25, 0.5, vFeature), r2) * 0.92 * vAlpha;
    gl_FragColor = vec4(vColour, a);
  }
}
`;

/** The soft dark body behind the head: a blurred silhouette at about 70%, drawn before the points. */
export const BODY_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = vec2(uv.x, 1.0 - uv.y); // the data picture is sampled top-down (flipY off)
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const BODY_FRAGMENT = /* glsl */ `
uniform sampler2D uData;
uniform float uAlpha;
uniform float uFormT;
uniform vec2 uLand;      // landing window (s): the body grows where matter has landed, from the same ranks
uniform float uFormFade;
uniform vec2 uOrigin, uSize, uWin;
uniform float uDepth, uRelief;
${DISSOLVE_GLSL}
varying vec2 vUv;
void main() {
  // 4B-5: the body goes where its points have gone.
  if (uCT >= 0.0) {
    vec4 dc = texture2D(uData, vUv);
    vec3 q = vec3(uOrigin + vUv * uSize, uDepth - dc.g * uRelief);
    float birth = uWin.x + (uWin.y - uWin.x) * clamp(0.85 * min(1.0, 0.65 * dc.r + 0.175) + 0.15 * dissolveNoise(q), 0.0, 1.0);
    if (uCT >= birth - 0.1) discard;
  }
  float s = 0.0;
  // A 13-tap disc blur of the inner distance (about 6 source px), so the silhouette has no hard edge.
  const float R = 6.0 / 1024.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988;
    s += texture2D(uData, vUv + R * vec2(cos(a), sin(a))).r;
  }
  s = (s + texture2D(uData, vUv).r) / 13.0;
  float border = min(min(smoothstep(0.0, 0.08, vUv.x), smoothstep(0.0, 0.08, 1.0 - vUv.x)), smoothstep(0.0, 0.25, 1.0 - vUv.y));
  vec4 dat = texture2D(uData, vUv);
  // The body follows the landed points (never ahead of them, where it would read as a dark hole).
  float lt = uLand.x + (uLand.y - uLand.x) * min(1.0, 0.65 * dat.r + 0.175) + 0.25;   // a point of mean rank there, then a little later
  float grown = smoothstep(lt, lt + 0.35, uFormT);
  float a = smoothstep(0.02, 0.5, s) * border * uAlpha * grown * uFormFade;
  gl_FragColor = vec4(vec3(0.012, 0.008, 0.02), a);
}
`;
