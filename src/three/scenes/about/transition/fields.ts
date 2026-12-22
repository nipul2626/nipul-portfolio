import { ABOUT_REVEAL, ARRIVAL_DISSOLVE } from "@/config/about";

/**
 * 4C: the two time fields of the Arrival-to-About transformation, shared by every shader that takes part, so the places agree exactly:
 *  - arrivalBreak(q): when Arrival's nebula at design place q breaks into matter (copies.ts draws it going; the portrait's and the
 *    nebula's matter leave from it at that moment);
 *  - aboutForm(q): when About's nebula at q forms (Nebula's composite shows it from then; the nebula's matter arrives there then).
 * Both run from the forming face outward, with a soft noise scatter. Design px; seconds of the Arrival-to-About clock.
 */
const f = (x: number) => x.toFixed(4);

export const FIELD_GLSL = /* glsl */ `
float fHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float fNoise(vec2 p) {
  vec2 i = floor(p), u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fFbm(vec2 p) { return 0.55 * fNoise(p) + 0.3 * fNoise(p * 2.03 + 7.1) + 0.15 * fNoise(p * 4.11 + 3.7); }
const vec2 FIELD_FACE = vec2(387.0, 296.0);
float arrivalBreak(vec2 q) {
  float r = clamp(length(q - FIELD_FACE) / 980.0, 0.0, 1.0);
  float x = clamp(mix(r, fFbm(q * 0.0065), ${f(ARRIVAL_DISSOLVE.noise)}), 0.0, 1.0);
  return ${f(ARRIVAL_DISSOLVE.window[0])} + ${f(ARRIVAL_DISSOLVE.window[1] - ARRIVAL_DISSOLVE.window[0])} * x;
}
float aboutForm(vec2 q) {
  float r = clamp(length(q - FIELD_FACE) / 1050.0, 0.0, 1.0);
  float x = clamp(mix(r, fFbm(q * 0.005 + 17.3), ${f(ABOUT_REVEAL.noise)}), 0.0, 1.0);
  return ${f(ABOUT_REVEAL.window[0])} + ${f(ABOUT_REVEAL.window[1] - ABOUT_REVEAL.window[0])} * x;
}
`;

/** The integral of the disturbance's flow speed (design px travelled by time t), so the stream is a pure function of the clock. */
export function flowTravel(t: number): number {
    const { speed, until: T } = ARRIVAL_DISSOLVE.flow;
    const [s0, s1] = speed;
    if (t <= 0) return 0;
    if (t >= T) return s0 * t + (s1 - s0) * (T / 2 + (t - T));
    const x = t / T;
    return s0 * t + (s1 - s0) * T * (x * x * x - (x * x * x * x) / 2);
}
