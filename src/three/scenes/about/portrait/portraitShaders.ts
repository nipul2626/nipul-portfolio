/**
 * The portrait's shaders (blueprint section 3). Points are placed entirely on the GPU: picture position from `position.xy`, colour from the
 * cleaned photo, relief and feature weight from the data picture. Like Arrival's own shaders, colours are written as display values
 * (no tone mapping), so the portrait sits in the same colour world as the rest of the scene.
 */
import { DISSOLVE_GLSL, PARTICLE_GLSL, SLOT_BASE } from "../collapse/dissolve";
import { REPEL_WIDTH } from "./repel";
import { FIELD_GLSL } from "../transition/fields";
import { FORMATION } from "@/config/about";

/** Places of Arrival's nebula each grain tries (the brightest is its source). */
const CANDIDATES = FORMATION.candidates;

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
// 4C: a landed grain resolves: it arrives formScatter() design px off its site with the photo blurred about it, and comes into focus.
uniform vec3 uResolve;   // resolve time for plain areas and for the features (s), scatter (design px)
uniform float uBlur;     // the unresolved colour blur radius (design px)
vec2 formScatter(float seed) { return (vec2(hashF(seed * 41.3), hashF(seed * 43.7)) * 2.0 - 1.0) * uResolve.z; }
vec3 blurredPhoto(vec2 uv) {
  vec2 r = uBlur / uSize;
  vec3 c = texture2D(uColour, uv).rgb * 0.2;
  c += texture2D(uColour, uv + vec2(r.x, 0.0)).rgb * 0.2;
  c += texture2D(uColour, uv - vec2(r.x, 0.0)).rgb * 0.2;
  c += texture2D(uColour, uv + vec2(0.0, r.y)).rgb * 0.2;
  c += texture2D(uColour, uv - vec2(0.0, r.y)).rgb * 0.2;
  return c;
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
uniform float uShare;      // S5: how much of it is caught by the disc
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
// S5: its loose edge goes first, the side toward the hole before the far one, eyes and mouth last.
float portraitBirth(float rank, float feature, vec3 q) {
  float away = clamp((length(q.xy - uCHole.xy) - 130.0) / 620.0, 0.0, 1.0);
  return uWin.x + (uWin.y - uWin.x) * clamp(0.5 * rank + 0.44 * away + 0.05 * feature + 0.24 * dissolveNoise(q) - 0.1, 0.0, 1.0);
}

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
  // 4C: while the portrait forms, a landed traveller comes into focus (never at rest: uFormT is 99 there).
  float focus = 1.0;
  if (uFormT < 90.0 && aForm.w <= 0.0 && fs >= 0.0) {
    focus = smoothstep(0.0, 1.0, clamp((uFormT - aForm.z) / mix(uResolve.x, uResolve.y, feature), 0.0, 1.0));
    p += formScatter(aSeed) * (1.0 - focus);
  }
  float d = uDepth - mix(texture2D(uData, from).g, depth, max(fs, 0.0)) * uRelief;
  // S5: before anything leaves, the portrait leans toward the centre: its loose edge first, the features hardly at all.
  float birth = 0.0;
  if (uCT >= 0.0) {
    birth = portraitBirth(aRank, feature, vec3(p, d));
    p += lean(p, min(uCT, birth), mix(0.12, 1.0, (1.0 - feature) * (1.0 - smoothstep(0.1, 0.7, aRank)))) * (0.75 + 0.5 * hashF(aSeed * 17.3));
  }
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
  if (focus < 1.0) c = mix(blurredPhoto(aUv), c, focus);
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
  // 4C: a traveller takes over from its own glowing matter over its first 0.2 s on its site.
  if (uFormT < 90.0 && aForm.w <= 0.0) formed *= smoothstep(0.0, 0.2, uFormT - aForm.z);
  vAlpha = m.z * formed * smoothstep(0.0, 0.35, border) * (uSparkle > 0.5 ? 0.55 + 0.45 * sin(6.2831853 * (uTime / (2.3 + aSeed * 3.1) + aSeed * 5.0)) : 1.0);
  float size = uSprite * mix(1.0, 0.8, feature) * (uSparkle > 0.5 ? 1.35 : 1.0);
  // 4B-5, S5: this buffer becomes the portrait's particles (no second copy): each point leaves from its own place on the face.
  if (uCT >= 0.0) {
    if (uSparkle > 0.5) vAlpha *= 1.0 - smoothstep(0.5, 3.0, uCT);
    else if (uCT >= birth) {
      float seed = aSeed * 977.0, heat, u;
      float slot = slotOf(float(gl_VertexID), ${SLOT_BASE.portrait}.0, uShare);
      vec4 f = infall(vec3(p, d), birth, seed, slot, heat, u);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(undolly(designToWorld(f.xy, f.z)), 1.0);
      vColour = heated(vColour, heat, seed, f.xy);
      vAlpha *= f.w * mix(1.0, 0.55, heat);
      size = mix(size, 1.5, heat);
      d = f.z;
    } else vColour += EMBER * (1.0 - smoothstep(0.0, EDGE, birth - uCT)) * 0.6;
  }
  gl_PointSize = max(1.0, size * uPx * (uDepth / d));
}
`;

/**
 * The travelling matter (4B-4; 4C: the whole portrait). Every point is a traveller, drawn in flight from the same buffer. Each grain
 * leaves the brightest of a few places of Arrival's nebula (the light in the copies) exactly when that place breaks up (arrivalBreak,
 * the same field copies.ts draws), carrying its colour; swings out to its orbit about the forming face, the orbit's plane tilted so it
 * passes in front of and behind the portrait; then settles onto its site (a little off it, blurred: the base pass brings it into focus),
 * turning from the nebula's colour to the photo's. It stays 0.2 s on its site as its glow hands over to the base point.
 */
export const MATTER_VERTEX = /* glsl */ `
${PORTRAIT_PLACE_GLSL}
${FIELD_GLSL}
attribute vec4 aForm;
uniform float uSprite, uPx;
uniform vec4 uOrbit;         // orbit radius range (design px), turns range
uniform vec2 uTilt;          // the orbit's tilt, depth swing (design px)
uniform vec4 uWindow;        // visible design window (x0, y0, w, h)
uniform sampler2D uCapFull, uCapPlain; uniform vec4 uCapFrame; uniform float uHasCap;
varying vec3 vColour; varying float vAlpha;
// The copies are fixed to the screen (4B-6): a design point d of the window now was seen, at capture, at the same place on the screen.
vec2 capUv(vec2 d) { vec2 f = (d - uWindow.xy) / uWindow.zw; return vec2(f.x, 1.0 - f.y); }
// The same place in the captured window's design px (where the copies' shaders, and so arrivalBreak, see it).
vec2 capDesign(vec2 uv) { return vec2(uCapFrame.x + (uv.x - 0.5) * uCapFrame.z, uCapFrame.y + (0.5 - uv.y) * uCapFrame.w); }
vec3 nebulaAt(vec2 d) { vec2 uv = capUv(d); if (uHasCap < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  return max(textureLod(uCapFull, uv, 0.0).rgb - textureLod(uCapPlain, uv, 0.0).rgb, 0.0); }
void main() {
  const float TAU = 6.2831853;
  vec2 aUv = position.xy; float aSeed = position.z;
  float land = aForm.z;
  vAlpha = 0.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 0.0;
  if (uFormT > land + 0.2) return;
  // Its source: the brightest of a few places of Arrival's nebula.
  float best = -1.0;
  vec2 S = uWindow.xy + uWindow.zw * 0.5; vec3 sc = vec3(0.0);
  for (int i = 0; i < ${CANDIDATES}; i++) {
    vec2 q = uWindow.xy + vec2(hashF(aSeed * 11.0 + float(i) * 1.7), hashF(aSeed * 13.0 + float(i) * 2.3)) * uWindow.zw * vec2(1.0, 0.82);
    vec3 l = nebulaAt(q); float b = max(l.r, max(l.g, l.b)) + hashF(aSeed + float(i)) * 0.015;
    if (b > best) { best = b; S = q; sc = l; }
  }
  sc = uHasCap > 0.5 ? clamp(sc * 2.4, 0.0, 1.0) + vec3(0.05, 0.02, 0.0) : mix(vec3(1.0, 0.45, 0.12), vec3(0.8, 0.25, 0.7), hashF(aSeed * 5.0));
  // It leaves when its place breaks up (a little scatter), and always well before it lands.
  float t0 = min(arrivalBreak(capDesign(capUv(S))) + (hashF(aSeed * 5.7) - 0.5) * 0.2, land - 1.2);
  float span = land - t0;
  float u = (uFormT - t0) / span;
  if (u < 0.0) return;
  float uu = min(u, 1.0);
  vec2 H = uOrigin + aUv * uSize + formScatter(aSeed);
  vec2 a0v = S - uFace, a1v = H - uFace;
  float a0 = atan(a0v.y, a0v.x), a1 = atan(a1v.y, a1v.x);
  float da = a1 - a0; da -= TAU * floor((da + 3.14159265) / TAU);
  float turns = mix(uOrbit.z, uOrbit.w, hashF(aSeed * 2.9));
  float e = smoothstep(0.0, 1.0, uu);
  float ang = a0 + (da + turns * TAU) * e;
  float out_ = smoothstep(0.0, 0.32, uu), settle = smoothstep(0.42, 1.0, uu);
  float R = mix(uOrbit.x, uOrbit.y, hashF(aSeed * 3.7));
  float r = mix(mix(length(a0v), R, out_), length(a1v), settle);
  vec2 p = uFace + vec2(cos(ang), sin(ang)) * r;
  // The orbit's plane is tilted: in front of the portrait on one side of the face, behind it on the other.
  float swing = sin(ang + hashF(aSeed * 8.3) * TAU) * uTilt.x * uTilt.y * out_ * (1.0 - settle);
  float d = mix(uDepth * 1.12, uDepth - texture2D(uData, aUv).g * uRelief, settle) - swing * uPxu * uDepth;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(designToWorld(p, d), 1.0);
  // Hot as it breaks away, the nebula's colour in flight, the photo's (still soft) as it lands.
  vColour = mix(sc * (1.0 + 0.8 * (1.0 - smoothstep(0.0, 0.12, uu))), blurredPhoto(aUv), smoothstep(0.62, 1.0, uu));
  vAlpha = smoothstep(0.0, 0.03, uu) * mix(1.0, 0.8, uu) * (1.0 - clamp((uFormT - land) / 0.2, 0.0, 1.0));
  gl_PointSize = max(1.0, uSprite * mix(1.5, 1.0, settle) * uPx * (uDepth / d));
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
uniform vec3 uRankW;     // 4C: the formation rank's weights (silhouette distance, feature, scatter)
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
  float lt = uLand.x + (uLand.y - uLand.x) * min(1.0, uRankW.x * dat.r + uRankW.y * dat.b + uRankW.z * 0.5) + 0.25;   // a point of mean rank there, then a little later
  float grown = smoothstep(lt, lt + 0.35, uFormT);
  float a = smoothstep(0.02, 0.5, s) * border * uAlpha * grown * uFormFade;
  gl_FragColor = vec4(vec3(0.012, 0.008, 0.02), a);
}
`;


//hii