import * as THREE from "three";

/**
 * About's nebula guides (blueprint section 4): 14 curves traced from the reference at 1376 x 768 and carried past its edges into the
 * drawn area, so wide screens are filled. Together they form one loop: heat rises from the horizon glow behind the left rocks, wraps the
 * portrait in orange, turns magenta over the hair, crosses the top as the long magenta filament and falls down the right as orange
 * branches that end at the planet's limb. Points are design pixels; `width` is the half-width of the cloud at the start and end.
 */
export type GuideGroup = "leftFire" | "hair" | "chin" | "upper" | "rightBranch" | "rightCloud";

export interface Guide {
    group: GuideGroup;
    points: readonly (readonly [number, number])[];
    width: readonly [number, number];
    /** Colour at the start and at the end of the curve (linear values, before the soft shoulder). */
    from: readonly [number, number, number];
    to: readonly [number, number, number];
    gain: number;
    /** Flow speed along the curve, design px/s (the clouds move under 2 px/s; filaments and embers faster). */
    speed: number;
    /** 0..1: share of hot white knots. */
    knots: number;
}

const AMBER = [1.0, 0.5, 0.12] as const;
const ORANGE = [1.0, 0.32, 0.05] as const;
const ORED = [0.92, 0.18, 0.04] as const;
const CRIMSON = [0.42, 0.035, 0.07] as const;
const MAGENTA = [0.86, 0.15, 0.56] as const;
const VIOLET = [0.44, 0.13, 0.86] as const;
const DEEPVIOLET = [0.17, 0.05, 0.3] as const;

export const GUIDES: readonly Guide[] = [
    // Left fire (5)
    { group: "leftFire", points: [[-260, 468], [-60, 478], [60, 492], [160, 520], [250, 560], [320, 600], [400, 632]], width: [58, 40], from: AMBER, to: ORANGE, gain: 1.0, speed: 1.6, knots: 0.8 },
    { group: "leftFire", points: [[-260, 300], [-80, 268], [40, 252], [120, 284], [170, 330], [205, 382], [216, 440]], width: [34, 26], from: ORED, to: AMBER, gain: 0.85, speed: 1.4, knots: 0.6 },
    { group: "leftFire", points: [[250, 562], [216, 500], [200, 430], [196, 360], [206, 282], [226, 210], [262, 150], [312, 104]], width: [26, 18], from: ORANGE, to: AMBER, gain: 1.0, speed: 1.8, knots: 1.0 },
    { group: "leftFire", points: [[-260, 604], [-50, 592], [100, 586], [232, 602], [334, 640]], width: [46, 40], from: CRIMSON, to: ORANGE, gain: 0.65, speed: 1.2, knots: 0.2 },
    { group: "leftFire", points: [[-260, 130], [-60, 168], [40, 204], [100, 240], [150, 292]], width: [30, 22], from: CRIMSON, to: ORED, gain: 0.45, speed: 1.0, knots: 0.15 },
    // Hair ribbon (2)
    { group: "hair", points: [[312, 104], [362, 80], [420, 76], [480, 94], [530, 134], [560, 196], [566, 262]], width: [22, 20], from: MAGENTA, to: VIOLET, gain: 0.9, speed: 1.6, knots: 0.35 },
    { group: "hair", points: [[566, 262], [560, 332], [566, 400], [586, 452], [600, 502], [590, 560], [556, 610], [510, 640]], width: [22, 26], from: VIOLET, to: MAGENTA, gain: 0.9, speed: 1.6, knots: 0.35 },
    // Chin arc (1)
    { group: "chin", points: [[330, 602], [400, 632], [470, 640], [532, 620], [576, 580], [600, 522], [590, 470], [556, 446]], width: [28, 22], from: ORANGE, to: VIOLET, gain: 0.95, speed: 1.6, knots: 0.5 },
    // Upper filament (1)
    { group: "upper", points: [[600, -60], [760, 8], [900, 40], [1000, 62], [1060, 86], [1110, 114], [1160, 140], [1222, 128]], width: [22, 18], from: CRIMSON, to: MAGENTA, gain: 0.8, speed: 1.4, knots: 0.25 },
    // Right branches (3)
    { group: "rightBranch", points: [[1160, 162], [1210, 130], [1262, 104], [1302, 112], [1332, 152], [1352, 212], [1380, 246], [1460, 272], [1640, 282]], width: [22, 26], from: ORANGE, to: ORED, gain: 1.0, speed: 1.8, knots: 0.8 },
    { group: "rightBranch", points: [[1240, 58], [1300, 36], [1362, 50], [1424, 90], [1500, 112], [1640, 100]], width: [26, 30], from: CRIMSON, to: MAGENTA, gain: 0.6, speed: 1.2, knots: 0.2 },
    { group: "rightBranch", points: [[1334, 300], [1300, 362], [1272, 422], [1290, 472], [1322, 522], [1362, 560], [1430, 600]], width: [24, 30], from: MAGENTA, to: ORANGE, gain: 0.7, speed: 1.4, knots: 0.4 },
    // Right clouds (2): dim, behind the content column
    { group: "rightCloud", points: [[860, 330], [980, 380], [1100, 420], [1200, 432], [1300, 420], [1420, 400], [1640, 380]], width: [60, 70], from: CRIMSON, to: DEEPVIOLET, gain: 0.32, speed: 0.8, knots: 0 },
    { group: "rightCloud", points: [[700, 500], [850, 560], [1000, 600], [1100, 620], [1220, 584], [1340, 540]], width: [70, 60], from: DEEPVIOLET, to: CRIMSON, gain: 0.26, speed: 0.8, knots: 0 },
];

/** Samples per guide in the GPU table. */
export const GUIDE_SAMPLES = 64;

/** Catmull-Rom through the points, resampled evenly by arc length. Returns [x, y, distanceAlong, halfWidth] per sample, and the length. */
export function sampleGuide(g: Guide, n = GUIDE_SAMPLES) {
    const pts = g.points.map(([x, y]) => new THREE.Vector2(x, y));
    const curve = new THREE.SplineCurve(pts);
    const even = curve.getSpacedPoints(n - 1);
    const out = new Float32Array(n * 4);
    let along = 0;
    for (let i = 0; i < n; i++) {
        if (i > 0) along += even[i].distanceTo(even[i - 1]);
        const s = i / (n - 1);
        out[i * 4] = even[i].x;
        out[i * 4 + 1] = even[i].y;
        out[i * 4 + 2] = along;
        out[i * 4 + 3] = g.width[0] + (g.width[1] - g.width[0]) * s;
    }
    return { data: out, length: along };
}

/**
 * The guides as two float textures for the shaders: `path` (GUIDE_SAMPLES x 14: x, y, distance along, half-width) and `look`
 * (4 x 14: colour at the start, colour at the end, [gain, speed, knots, length], [group index, 0, 0, 0]).
 */
export function guideTextures() {
    const n = GUIDE_SAMPLES;
    const k = GUIDES.length;
    const path = new Float32Array(n * k * 4);
    const look = new Float32Array(4 * k * 4);
    const groups: GuideGroup[] = ["leftFire", "hair", "chin", "upper", "rightBranch", "rightCloud"];
    const lengths: number[] = [];
    GUIDES.forEach((g, j) => {
        const { data, length } = sampleGuide(g, n);
        path.set(data, j * n * 4);
        lengths.push(length);
        const o = j * 16;
        look.set([...g.from, 1], o);
        look.set([...g.to, 1], o + 4);
        look.set([g.gain, g.speed, g.knots, length], o + 8);
        look.set([groups.indexOf(g.group), 0, 0, 0], o + 12);
    });
    const make = (data: Float32Array, w: number) => {
        const t = new THREE.DataTexture(data, w, k, THREE.RGBAFormat, THREE.FloatType);
        t.minFilter = t.magFilter = THREE.NearestFilter;
        t.generateMipmaps = false;
        t.needsUpdate = true;
        return t;
    };
    return { path: make(path, n), look: make(look, 4), lengths, count: k };
}

/** A 256 x 256 two-channel value-noise lattice (G is R shifted by (37, 17)), the layout the shaders' noise3 expects. Seeded, no download. */
export function noiseLattice(seed = 0x4b3) {
    const size = 256;
    const r = new Uint8Array(size * size);
    let a = seed >>> 0;
    for (let i = 0; i < r.length; i++) {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        r[i] = ((t ^ (t >>> 14)) >>> 0) & 255;
    }
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            data[i] = r[y * size + x];
            data[i + 1] = r[((y - 17) & 255) * size + ((x - 37) & 255)];
            data[i + 3] = 255;
        }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
}
