/**
 * The portrait's shaders (blueprint section 3). Points are placed entirely on the GPU: picture position from `position.xy`, colour from the
 * cleaned photo, relief and feature weight from the data picture. Like Arrival's own shaders, colours are written as display values
 * (no tone mapping), so the portrait sits in the same colour world as the rest of the scene.
 */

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
`;

export const PORTRAIT_VERTEX = /* glsl */ `
${PORTRAIT_PLACE_GLSL}
attribute float aRank;   // position = (u, v, seed), see portraitPoints.ts
uniform float uSprite;     // sprite diameter, design px
uniform float uPx;         // device px per design px on screen
uniform float uSparkle;    // 1 for the additive sparkle population
uniform float uFormed;     // milestone 4B-4 drives the formation; 1 = fully formed
varying vec3 vColour;
varying float vAlpha;
varying float vFeature;

void main() {
  vec2 aUv = position.xy;
  float aSeed = position.z;
  vec4 data = texture2D(uData, aUv);
  float inner = data.r, depth = data.g, feature = data.b;
  // The photo's own borders (the shoulders run off its sides and bottom) are not a silhouette: they dissolve like the edge band.
  float border = min(min(smoothstep(0.0, 0.08, aUv.x), smoothstep(0.0, 0.08, 1.0 - aUv.x)), smoothstep(0.0, 0.2, 1.0 - aUv.y));
  inner = min(inner, border * uBand * 1.6);
  vec2 p = uOrigin + aUv * uSize;
  vec3 m = portraitMotion(p, inner, feature, aSeed);
  p += m.xy;
  float d = uDepth - depth * uRelief;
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
  vec3 c = texture2D(uColour, aUv).rgb;
  c *= 0.86 + 0.3 * key * vec3(1.0, 0.8, 0.55);
  c += vec3(0.62, 0.22, 0.85) * rim * 0.42;
  vColour = c;
  vFeature = feature;

  float formed = step(aRank, uFormed * 1.0001);
  vAlpha = m.z * formed * smoothstep(0.0, 0.35, border) * (uSparkle > 0.5 ? 0.55 + 0.45 * sin(6.2831853 * (uTime / (2.3 + aSeed * 3.1) + aSeed * 5.0)) : 1.0);
  float size = uSprite * mix(1.0, 0.8, feature) * (uSparkle > 0.5 ? 1.35 : 1.0);
  gl_PointSize = max(1.0, size * uPx * (uDepth / d));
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
uniform float uFormed;
varying vec2 vUv;
void main() {
  float s = 0.0;
  // A 13-tap disc blur of the inner distance (about 6 source px), so the silhouette has no hard edge.
  const float R = 6.0 / 1024.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988;
    s += texture2D(uData, vUv + R * vec2(cos(a), sin(a))).r;
  }
  s = (s + texture2D(uData, vUv).r) / 13.0;
  float border = min(min(smoothstep(0.0, 0.08, vUv.x), smoothstep(0.0, 0.08, 1.0 - vUv.x)), smoothstep(0.0, 0.25, 1.0 - vUv.y));
  float a = smoothstep(0.02, 0.5, s) * border * uAlpha * uFormed;
  gl_FragColor = vec4(vec3(0.012, 0.008, 0.02), a);
}
`;
