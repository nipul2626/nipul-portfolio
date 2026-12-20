/**
 * Milestone 2D: the approved Round 6.3 cosmic-effects data, ported unchanged from the accepted effects renderer (`fx.js`):
 * plasma guide curves, strands, cloud chains, knots, pulse emitters, plasma particles and the cold-luminescence sites.
 * All positions are design pixels (the approved 1376 x 768 frame). Nothing here is random at run time: every table is built from a fixed seed.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export function hashJS(a: number, b: number) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
// plasma guides (reference px), authored from the traced structure of arrival_page.png: [x,y,width,brightness]
export const GUIDES: Record<string, number[][]> = {
    G0: [[200, 68, .7, .12], [245, 92, .8, .16], [300, 116, .9, .2], [355, 111, .9, .24], [410, 98, 1, .3], [445, 104, 1, .4]],
    G1: [[440, 105, .8, .6], [480, 108, 1, .8], [520, 116, 1.1, 1.0], [553, 126, 1.2, 1.1], [585, 146, 1.2, 1.0], [612, 164, 1.3, 1.1], [640, 190, 1.4, 1.3], [662, 213, 1.4, 1.5], [688, 229, 1.3, 1.3], [722, 236, 1.1, 1.0], [757, 233, 1.0, 0.9], [790, 228, 1.1, 1.0], [820, 231, 1.2, 1.3]],
    G1b: [[520, 116, .8, .8], [560, 119, .8, .9], [600, 128, .9, 1.0], [640, 134, .9, 1.1], [690, 151, 1, 1.1], [737, 175, 1.2, 1.6]],
    G1c: [[600, 150, .7, .6], [640, 172, .8, .8], [678, 196, .8, .8], [715, 215, .8, .8], [750, 250, .9, .9], [772, 258, .9, 1.0]],
    G2: [[737, 175, 1.2, 1.6], [752, 164, 1.2, 1.2], [776, 149, 1.3, 1.1], [801, 140, 1.4, 1.2], [823, 138, 1.5, 1.4], [848, 144, 1.5, 1.5], [868, 156, 1.4, 1.5], [893, 167, 1.2, 1.1], [923, 182, 1.0, .8], [955, 198, .9, .6], [990, 212, .7, .4], [1020, 222, .6, .25]],
    G3: [[800, 140, 1.1, 1.0], [802, 170, 1.2, 1.0], [810, 200, 1.3, 1.1], [820, 230, 1.5, 1.7], [838, 245, 1.5, 1.3], [852, 268, 1.6, 1.8], [863, 297, 1.5, 1.4], [870, 322, 1.4, 1.5], [868, 345, 1.3, 2.3], [860, 362, 1.2, 3.0]],
    G3b: [[782, 155, .8, .7], [787, 190, .9, .8], [800, 225, 1.0, .9], [815, 256, 1.0, .9], [834, 286, 1.0, 1.0], [848, 316, 1.0, 1.1], [856, 342, 1.0, 1.9], [858, 362, 1.0, 2.4]],
    G3c: [[823, 138, .9, .8], [846, 162, 1.0, .9], [852, 200, 1.0, .9], [864, 236, 1.0, .9], [880, 268, .9, .8], [890, 300, .9, .8], [884, 334, .9, 1.5], [868, 358, .9, 2.0]],
    G5: [[737, 175, 1.2, 1.2], [765, 200, 1.0, 1.0], [790, 222, 1.0, 1.0], [815, 240, 1.0, 1.0], [838, 246, 1.0, 1.0]],
    G6: [[650, 205, 1.0, .8], [690, 242, 1.0, .9], [730, 254, 1.0, 1.0], [770, 258, 1.0, 1.2], [805, 263, 1.0, 1.0], [835, 270, 1.0, 1.0], [852, 272, 1.0, 1.2]],
    G7: [[188, 24, .5, .10], [214, 50, .6, .14], [250, 82, .7, .18], [296, 110, .8, .22], [346, 122, .8, .26], [396, 116, .85, .30], [442, 104, .9, .38]],
    G8: [[585, 127, .8, .6], [630, 112, .9, .8], [682, 103, 1.0, .9], [733, 99, 1.0, .9], [778, 108, 1.1, 1.0], [815, 127, 1.2, 1.1], [823, 139, 1.3, 1.2]],
    G9: [[1092, 60, .5, .22], [1058, 94, .6, .3], [1024, 128, .7, .36], [988, 165, .8, .4], [958, 196, .8, .4]],
    G3d: [[826, 262, 1.4, 1.2], [842, 286, 1.6, 1.4], [855, 313, 1.7, 1.6], [863, 337, 1.7, 2.0], [862, 358, 1.5, 2.6]],
    G4: [[935, 230, .6, .4], [915, 262, .6, .5], [895, 295, .7, .5], [880, 330, .7, 1.1], [866, 356, .7, 1.6]],
};
// starburst knots: [x,y,count,minLen,maxLen,bright]
export const KNOTS: number[][] = [[737, 175, 24, 20, 62, 1.6], [822, 230, 8, 14, 34, 1.3], [855, 270, 8, 14, 32, 1.3], [770, 257, 6, 12, 28, 0.9], [625, 128, 5, 10, 24, 0.7]];

function resampleGuide(pts: number[][], N = 24) {
    // centripetal-ish Catmull-Rom densify, then arclength resample (x,y arclength; w,b interpolated)
    const P = pts.map(p => [p[0], p[1], p[2] ?? 1, p[3] ?? 1]);
    const dense: number[][] = []; const n = P.length;
    const g = (i: number) => P[Math.max(0, Math.min(n - 1, i))];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < 24; k++) {
        const t = k / 24, p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2); const o: number[] = [];
        for (let c = 0; c < 4; c++) o.push(0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t * t * t));
        dense.push(o);
    }
    dense.push(P[n - 1].slice());
    const cum = [0]; for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
    const tot = cum[cum.length - 1]; const out: number[][] = []; let j = 0;
    for (let i = 0; i < N; i++) { const d = tot * i / (N - 1); while (j < cum.length - 2 && cum[j + 1] < d) j++; const f = (d - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]); out.push(dense[j].map((v, c) => v + (dense[j + 1][c] - v) * f)); }
    return { pts: out, len: tot };
}
const GHUE: Record<string, number[]> = { G0: [0.95, 0.50, 0.10, 0.90], G7: [0.92, 0.55, 0.10, 0.90], G1: [0.45, 0.0, 0.0, 0.28], G1b: [0.22, 0.0, 0.0, 0.30], G1c: [0.12, 0.02, 0.0, 0.30], G2: [0.0, 0.40, 0.55, 1.0], G3: [0.0, 0.0], G3b: [0.0, 0.0], G3c: [0.03, 0.08], G3d: [0.0, 0.0], G4: [0.0, 0.0], G5: [0.06, 0.04], G6: [0.10, 0.0, 0.0, 0.5], G8: [0.20, 0.03, 0.0, 0.40], G9: [0.88, 0.50, 0.1, 0.9] };
const GBRIGHT: Record<string, number> = { G0: 2.0, G7: 2.2, G9: 1.7, G8: 1.1 };
const guideList: { pts: number[][]; len: number; name: string }[] = []; const guideIdx: Record<string, number> = {};
for (const [k, v] of Object.entries(GUIDES)) { guideIdx[k] = guideList.length; guideList.push(Object.assign(resampleGuide(v), { name: k })); }
// spokes of the starburst knots (short curved guides)
const sr = rng(4242); const spokeRanges: number[][] = [];
for (const kn of KNOTS) {
    const start = guideList.length;
    for (let i = 0; i < kn[2]; i++) {
        const ang = (i / kn[2]) * Math.PI * 2 + (sr() - 0.5) * 0.5; const len = kn[3] + (kn[4] - kn[3]) * Math.pow(sr(), 0.8); const curl = (sr() - 0.5) * 0.9;
        const pts: number[][] = []; for (let j = 0; j < 4; j++) { const a = ang + curl * j / 3; const r = len * j / 3; pts.push([kn[0] + Math.cos(a) * r, kn[1] + Math.sin(a) * r, 1 - 0.5 * j / 3, kn[5] * (1 - 0.65 * j / 3)]); }
        guideList.push(Object.assign(resampleGuide(pts), { name: 'S' + i }));
    }
    spokeRanges.push([start, guideList.length]);
}
export const NG = guideList.length;
export const guideHue = new Float32Array(24 * NG * 4);
guideList.forEach((g, gi) => { const hh = GHUE[g.name] || [0, 0]; for (let i = 0; i < 24; i++) { const f = i / 23; const f0 = hh[2] ?? 0.1, f1 = hh[3] ?? 0.9; const sm = Math.min(1, Math.max(0, (f - f0) / (f1 - f0))); const k = sm * sm * (3 - 2 * sm); guideHue[(gi * 24 + i) * 4] = hh[0] + (hh[1] - hh[0]) * k; } });
export const guideData = new Float32Array(24 * NG * 4); guideList.forEach((g, gi) => g.pts.forEach((p: number[], i: number) => { const o = (gi * 24 + i) * 4; guideData[o] = p[0]; guideData[o + 1] = p[1]; guideData[o + 2] = p[2]; guideData[o + 3] = p[3] * (GBRIGHT[g.name] || 1); }));

// strands
function buildStrands(): number[][] {
    const R = rng(1789); const S: number[][] = []; const add = (gid: number, u0: number, u1: number, mode: number, w: number, b: number, off: number, turb: number, freq: number, speed: number, tint: number, per: number, ph: number, duty: number) => S.push([gid, u0, u1, mode, w, b, R() * 100 + 1, off, turb, freq, speed, tint, per, ph, duty, 0]);
    // guide, thin strands, medium strands, lateral spread (px), tint
    const spec: [string, number, number, number, number][] = [['G0', 40, 4, 26, 0.40], ['G7', 52, 4, 26, 0.40], ['G1', 240, 24, 38, 0.14], ['G1b', 100, 9, 22, 0.12], ['G1c', 76, 7, 22, 0.18],
        ['G8', 96, 9, 26, 0.18], ['G2', 190, 18, 28, 0.14], ['G9', 38, 3, 22, 0.30], ['G3', 280, 22, 26, 0.06], ['G3b', 150, 10, 20, 0.07], ['G3c', 120, 9, 22, 0.09], ['G3d', 130, 12, 12, 0.0], ['G4', 80, 5, 19, 0.06], ['G5', 60, 5, 16, 0.12], ['G6', 74, 6, 18, 0.18]];
    const branches: [string, number][] = [['G1', 46], ['G1b', 20], ['G8', 24], ['G2', 36], ['G3', 30], ['G0', 14], ['G6', 14]];
    for (const [name, nThin, nMed, lat, pm] of spec) {
        const gid = guideIdx[name]; const baseHigh = (GHUE[name] || [0])[0] > 0.5;
        for (let i = 0; i < nThin + nMed; i++) {
            const med = i >= nThin; let u0: number, u1: number; const r = R();
            if (med) { if (r < 0.5) { u0 = R() * 0.1; u1 = 0.8 + R() * 0.2; } else { u0 = R() * 0.45; u1 = u0 + 0.35 + R() * 0.35; } }
            else if (r < 0.3) { u0 = R() * 0.15; u1 = 0.7 + R() * 0.3; } else { u0 = R() * 0.6; u1 = u0 + 0.15 + R() * 0.4; }
            u1 = Math.min(1, u1);
            const mr = R(); const mode = mr < 0.4 ? 0 : mr < 0.65 ? 1 : mr < 0.9 ? 2 : 3;
            const w = med ? 0.9 + R() * 1.1 : 0.45 + R() * 0.65;
            const b = (med ? 0.45 + R() * 0.45 : 0.22 + R() * 0.42) * (0.85 + 0.3 * R());
            const off = (R() * 2 - 1) * lat * (med ? 0.8 : 1.25) + (R() < 0.5 ? 1 : -1) * 2;
            const per = (!med || R() < 0.3) ? 6 + R() * 12 : 0;
            const tint = R() < pm ? (0.28 + 0.42 * R()) * (baseHigh ? -1 : 1) : (R() - 0.5) * 0.16;
            add(gid, u0, u1, mode, w, b, off, 1.0 + R() * 3.4, 0.7 + R() * 2.0, 0.6 + R() * 0.9, tint, per, R(), 0.62 + R() * 0.3);
        }
    }
    for (const [name, nb] of branches) {
        const gid = guideIdx[name]; const baseHigh = (GHUE[name] || [0])[0] > 0.5;
        for (let i = 0; i < nb; i++) { const u0 = R() * 0.72, u1 = Math.min(1, u0 + 0.14 + R() * 0.26); const sg = R() < 0.5 ? -1 : 1; const mm = R(); const mode = mm < 0.42 ? 1 : mm < 0.8 ? 2 : 0; const off = sg * (mode === 0 ? 16 + R() * 26 : 24 + R() * 40);
            const tint = R() < 0.2 ? (0.3 + 0.4 * R()) * (baseHigh ? -1 : 1) : (R() - 0.5) * 0.16;
            add(gid, u0, u1, mode, 0.5 + R() * 0.6, 0.30 + R() * 0.40, off, 1.0 + R() * 2.0, 0.5 + R() * 0.9, 0.5 + R() * 0.8, tint, 7 + R() * 12, R(), 0.7 + R() * 0.25); } }
    spokeRanges.forEach((rg, ki) => { for (let g = rg[0]; g < rg[1]; g++) { add(g, 0, 0.85 + R() * 0.15, 3, 0.55 + R() * 0.7, 0.7 + R() * 0.5, (R() - 0.5) * 3, 0.4, 1.5, 1, 0, 6 + R() * 8, R(), 0.8); } });
    return S;
}
// pulse emitters at the luminous knots: x, y, period (s), phase
export const KNP = [[737, 175, 9.0, 0.0], [822, 230, 7.5, 0.35], [855, 270, 8.5, 0.62], [770, 257, 11, 0.8], [625, 128, 10, 0.15], [520, 116, 12, 0.5], [930, 186, 13, 0.7], [400, 118, 14, 0.3]];
export const KNF = new Float32Array(KNP.flat());
// luminous knots: x, y, radius px, brightness, colour (controlled, small local glows)
export const KNOTG: [number, number, number, number, number[]][] = [[737, 175, 14, 1.0, [1.0, 0.52, 0.16]], [822, 230, 10, 0.75, [1.0, 0.55, 0.18]], [855, 270, 10, 0.75, [1.0, 0.58, 0.20]], [770, 257, 8, 0.5, [1.0, 0.48, 0.14]],
    [588, 148, 8, 0.5, [1.0, 0.45, 0.12]], [520, 117, 7, 0.4, [1.0, 0.50, 0.15]], [700, 226, 9, 0.55, [1.0, 0.62, 0.22]], [850, 300, 11, 0.7, [1.0, 0.66, 0.26]], [862, 336, 12, 0.9, [1.0, 0.80, 0.50]],
    [930, 186, 8, 0.45, [1.0, 0.30, 0.55]], [400, 118, 6, 0.35, [0.62, 0.34, 1.0]], [310, 112, 6, 0.3, [0.85, 0.30, 0.80]]];
const CHAIN_DEF: { pts: number[][]; hw: number[][] }[] = [
    { pts: GUIDES.G0.concat(GUIDES.G1.slice(1)), hw: [[0, 24], [0.2, 36], [0.45, 62], [0.7, 58], [1, 40]] },
    { pts: GUIDES.G2, hw: [[0, 34], [0.3, 44], [0.7, 38], [1, 30]] },
    { pts: GUIDES.G3, hw: [[0, 30], [0.35, 48], [0.75, 38], [1, 28]] },
    { pts: GUIDES.G7, hw: [[0, 22], [0.5, 40], [1, 34]] }];
export const NCH = 96; export const chainData = new Float32Array(NCH * 4 * 4); export const chainLen: number[] = [];
CHAIN_DEF.forEach((c, k) => {
    const rg = resampleGuide(c.pts, NCH); chainLen.push(rg.len);
    rg.pts.forEach((p, i) => {
        const f = i / (NCH - 1); let hw = c.hw[c.hw.length - 1][1];
        for (let j = 0; j < c.hw.length - 1; j++) if (f <= c.hw[j + 1][0]) { const t = (f - c.hw[j][0]) / (c.hw[j + 1][0] - c.hw[j][0]); hw = c.hw[j][1] + (c.hw[j + 1][1] - c.hw[j][1]) * t; break; }
        const o = (k * NCH + i) * 4; chainData[o] = p[0]; chainData[o + 1] = p[1]; chainData[o + 2] = rg.len * f; chainData[o + 3] = hw;
    });
});
function buildPParts(): { d: Float32Array; n: number } {
    const R = rng(9001); const A: number[][] = [];
    const main = ['G1', 'G1b', 'G1c', 'G2', 'G3', 'G3b', 'G3c', 'G4', 'G5', 'G6']; const wts = [1.6, 0.8, 0.5, 1.3, 1.6, 1.0, 0.8, 0.4, 0.6, 0.6]; const tot = wts.reduce((a, b) => a + b, 0);
    const pick = () => { let x = R() * tot; for (let i = 0; i < main.length; i++) { x -= wts[i]; if (x <= 0) return guideIdx[main[i]]; } return guideIdx.G3; };
    for (let i = 0; i < 900; i++) A.push([pick(), R() * 100 + 1, 0.012 + R() * 0.03, 0, 1.2 + R() * 1.9, 0.5 + R() * 0.9, 4 + R() * 10, 0]);
    const conv = ['G3', 'G3b', 'G3c', 'G4']; for (let i = 0; i < 380; i++) A.push([guideIdx[conv[(R() * conv.length) | 0]], R() * 100 + 1, 0.035 + R() * 0.05, 2, 1.2 + R() * 1.8, 0.7 + R() * 1.1, 4 + R() * 9, 0]);
    for (let i = 0; i < 220; i++) A.push([pick(), R() * 100 + 1, 0, 1, 1.4 + R() * 1.6, 1.0 + R() * 1.5, 4 + R() * 6, 1.6 + R() * 3.6]);
    const d = new Float32Array(A.length * 8); A.forEach((a, i) => { d[i * 8] = a[0]; d[i * 8 + 1] = a[1]; d[i * 8 + 2] = a[2]; d[i * 8 + 3] = a[3]; d[i * 8 + 4] = a[4]; d[i * 8 + 5] = a[5]; d[i * 8 + 6] = a[6]; d[i * 8 + 7] = a[7]; });
    return { d, n: A.length };
}
// cold-luminescence sites: chosen on the baked terrain depth as depressions / valley floors / bases of ridges (see sites/ analysis).
// [x, y (screen px on the terrain surface), haze height px, radius px, cycle period s, quiet-cycle probability, density, colour bias, -, intensity]
export const EMITTERS: number[][] = [
    // distant valleys between overlapping ranges
    [262, 618, 46, 34, 27, 0.30, 0.95, 0.15, 0, 1.00],
    [538, 600, 40, 36, 31, 0.35, 0.90, 0.55, 0, 0.95],
    [352, 600, 44, 34, 24, 0.25, 0.95, 0.30, 0, 1.00],
    [190, 600, 42, 32, 29, 0.30, 0.90, 0.70, 0, 0.90],
    [418, 630, 40, 34, 33, 0.35, 0.85, 0.20, 0, 0.90],
    [118, 606, 40, 30, 26, 0.30, 0.90, 0.45, 0, 0.90],
    [502, 636, 38, 34, 35, 0.40, 0.80, 0.60, 0, 0.85],
    [10, 588, 42, 28, 30, 0.30, 0.90, 0.30, 0, 0.90],
    [346, 642, 34, 30, 28, 0.40, 0.80, 0.80, 0, 0.80],
    // recessed left mid-ground and lower areas between large formations
    [34, 714, 50, 46, 36, 0.35, 0.68, 0.25, 0, 0.53],
    [106, 678, 46, 42, 28, 0.30, 0.72, 0.50, 0, 0.56],
    [166, 654, 42, 38, 31, 0.35, 0.68, 0.15, 0, 0.56],
    [142, 714, 44, 40, 34, 0.40, 0.64, 0.65, 0, 0.5],
    [232, 696, 46, 42, 30, 0.30, 0.72, 0.35, 0, 0.56],
    [310, 702, 46, 44, 38, 0.40, 0.64, 0.10, 0, 0.5],
    [502, 684, 42, 38, 32, 0.35, 0.68, 0.55, 0, 0.53],
    [412, 714, 42, 40, 35, 0.40, 0.64, 0.40, 0, 0.5],
    [34, 672, 44, 38, 29, 0.35, 0.68, 0.75, 0, 0.5],
    [82, 756, 38, 40, 37, 0.45, 0.55, 0.20, 0, 0.43],
];
export const NE = EMITTERS.length;
export const STRANDS = buildStrands();
export const NSTR = STRANDS.length;
export const PP = buildPParts();
