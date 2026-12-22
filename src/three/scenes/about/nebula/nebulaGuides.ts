import * as THREE from "three";

/**
 * About's nebula guides (blueprint section 4; refinement 4B-R2): curves traced from the reference at 1376 x 768 and carried past its edges
 * into the drawn area, so wide screens are filled. Heat rises from the horizon glow behind the left rocks and wraps the portrait in amber and
 * gold; over the hair it turns magenta, pink and lavender; teal filaments carry it across the top into the cool expanse of the upper right
 * (cobalt, blue, cyan, ice), and the right side falls back to coral at the planet's limb. Fine strands cross the portrait's outer silhouette
 * (over the hair and the shoulder); the face itself stays clear. Points are design pixels; `width` is the half-width at the start and end.
 *
 * Colours are art-directed per guide (three stops along it, plus the white-hot core its knots burn with), never a hue cycle: the shaders
 * only wander between a guide's own stops with slow noise.
 */
export type GuideGroup = "leftFire" | "hair" | "chin" | "upper" | "rightBranch" | "rightCloud" | "cool" | "teal" | "crossing";

type RGB = readonly [number, number, number];

export interface Guide {
    group: GuideGroup;
    points: readonly (readonly [number, number])[];
    width: readonly [number, number];
    /** Colours at the start, middle and end of the curve (linear values, before the soft shoulder). */
    colours: readonly [RGB, RGB, RGB];
    /** The white-hot core of its knots (pale gold, icy cyan, lavender). */
    core: RGB;
    gain: number;
    /** Flow speed along the curve, design px/s (the clouds move under 2 px/s; filaments and embers faster; the far layer slower). */
    speed: number;
    /** 0..1: share of hot knots. */
    knots: number;
    /** How much the guide shows in the far (broad, behind the planet) and near (fibrous) cloud layers, and in the filaments. */
    far: number;
    near: number;
    /** 0..1: share of its knots and embers that burn emerald instead (rare accents, on the teal connections only). */
    emerald?: number;
    /** 0..1: how much it splits into fine wandering sub-filaments (default 1; broad clouds little or none). */
    fibre?: number;
}

// Warm (lower and left)
const GOLD: RGB = [1.0, 0.55, 0.13];
const AMBER: RGB = [1.0, 0.5, 0.12];
const ORANGE: RGB = [1.0, 0.32, 0.05];
const ORED: RGB = [0.92, 0.18, 0.04];
const CORAL: RGB = [1.0, 0.33, 0.2];
const ROSE: RGB = [0.86, 0.1, 0.2];
const CRIMSON: RGB = [0.42, 0.035, 0.07];
// Upper and the portrait
const MAGENTA: RGB = [0.86, 0.15, 0.56];
const PINK: RGB = [1.0, 0.34, 0.68];
const VIOLET: RGB = [0.44, 0.13, 0.86];
const LAVENDER: RGB = [0.62, 0.5, 1.0];
const DEEPVIOLET: RGB = [0.17, 0.05, 0.3];
// Cool expanse
const COBALT: RGB = [0.07, 0.17, 0.78];
const BLUE: RGB = [0.12, 0.34, 1.0];
const CYAN: RGB = [0.08, 0.66, 1.0];
const ICE: RGB = [0.52, 0.84, 1.0];
const DEEPBLUE: RGB = [0.03, 0.06, 0.32];
// Connections
const TEAL: RGB = [0.04, 0.56, 0.58];
const TURQUOISE: RGB = [0.1, 0.82, 0.72];
// Cores
const WHITEGOLD: RGB = [1.0, 0.85, 0.58];
const ICY: RGB = [0.74, 0.95, 1.0];
const LAVCORE: RGB = [0.92, 0.8, 1.0];

export const GUIDES: readonly Guide[] = [
    // Left fire (5): amber, gold and orange, rose and crimson at the edges.
    { group: "leftFire", points: [[-260, 468], [-60, 478], [60, 492], [160, 520], [250, 560], [320, 600], [400, 632]], width: [58, 40], colours: [AMBER, GOLD, ORANGE], core: WHITEGOLD, gain: 1.0, speed: 1.6, knots: 0.8, far: 1, near: 1 },
    { group: "leftFire", points: [[-260, 300], [-80, 268], [40, 252], [120, 284], [170, 330], [205, 382], [216, 440]], width: [34, 26], colours: [ROSE, ORED, AMBER], core: WHITEGOLD, gain: 0.85, speed: 1.4, knots: 0.6, far: 1, near: 1 },
    { group: "leftFire", points: [[250, 562], [216, 500], [200, 430], [196, 360], [206, 282], [226, 210], [262, 150], [312, 104]], width: [26, 18], colours: [ORANGE, GOLD, PINK], core: WHITEGOLD, gain: 1.0, speed: 1.8, knots: 1.0, far: 1, near: 1 },
    { group: "leftFire", points: [[-260, 604], [-50, 592], [100, 586], [232, 602], [334, 640]], width: [46, 40], colours: [CRIMSON, CORAL, ORANGE], core: WHITEGOLD, gain: 0.65, speed: 1.2, knots: 0.2, far: 1, near: 1 },
    { group: "leftFire", points: [[-260, 130], [-60, 168], [40, 204], [100, 240], [150, 292]], width: [30, 22], colours: [CRIMSON, ROSE, MAGENTA], core: LAVCORE, gain: 0.5, speed: 1.0, knots: 0.15, far: 1, near: 1 },
    // A branch splitting off the main fire and curling up-left.
    { group: "leftFire", points: [[60, 492], [92, 440], [108, 384], [98, 324], [62, 274], [4, 244], [-70, 236]], width: [14, 10], colours: [GOLD, AMBER, ROSE], core: WHITEGOLD, gain: 0.7, speed: 2.0, knots: 0.5, far: 0.3, near: 1 },
    // Broad warm haze low on the left (mostly far).
    { group: "leftFire", points: [[-260, 700], [-60, 664], [120, 680], [300, 722], [460, 760]], width: [80, 70], colours: [CRIMSON, CORAL, AMBER], core: WHITEGOLD, gain: 0.45, speed: 0.7, knots: 0.1, far: 1, near: 0.2, fibre: 0.3 },
    // Hair ribbon (2): magenta, pink, violet and lavender.
    { group: "hair", points: [[312, 104], [362, 80], [420, 76], [480, 94], [530, 134], [560, 196], [566, 262]], width: [22, 20], colours: [MAGENTA, PINK, VIOLET], core: LAVCORE, gain: 0.95, speed: 1.6, knots: 0.4, far: 1, near: 1 },
    { group: "hair", points: [[566, 262], [560, 332], [566, 400], [586, 452], [600, 502], [590, 560], [556, 610], [510, 640]], width: [22, 26], colours: [VIOLET, LAVENDER, MAGENTA], core: LAVCORE, gain: 0.9, speed: 1.6, knots: 0.4, far: 1, near: 1 },
    // A violet curl beside the face (kept left of the content column).
    { group: "hair", points: [[566, 262], [598, 222], [612, 172], [598, 128], [562, 108], [520, 112]], width: [10, 8], colours: [VIOLET, LAVENDER, PINK], core: LAVCORE, gain: 0.7, speed: 2.2, knots: 0.5, far: 0.2, near: 1 },
    // Chin arc (1)
    { group: "chin", points: [[330, 602], [400, 632], [470, 640], [532, 620], [576, 580], [600, 522], [590, 470], [556, 446]], width: [28, 22], colours: [CORAL, MAGENTA, VIOLET], core: LAVCORE, gain: 0.95, speed: 1.6, knots: 0.5, far: 1, near: 1 },
    // Fine strands across the portrait's outer silhouette: over the top of the hair, and across the shoulder.
    { group: "crossing", points: [[170, 182], [232, 118], [310, 74], [396, 60], [468, 76], [524, 118], [552, 170]], width: [7, 7], colours: [ROSE, PINK, LAVENDER], core: LAVCORE, gain: 0.75, speed: 2.4, knots: 0.35, far: 0, near: 1 },
    { group: "crossing", points: [[20, 650], [110, 606], [210, 590], [300, 606], [384, 648], [430, 690]], width: [9, 11], colours: [GOLD, CORAL, ROSE], core: WHITEGOLD, gain: 0.7, speed: 2.2, knots: 0.45, far: 0, near: 1 },
    // Upper filament (1): magenta into lavender, then teal as it reaches the cool side.
    { group: "upper", points: [[600, -60], [760, 8], [900, 40], [1000, 62], [1060, 86], [1110, 114], [1160, 140], [1222, 128]], width: [22, 18], colours: [MAGENTA, LAVENDER, TURQUOISE], core: ICY, gain: 0.8, speed: 1.4, knots: 0.3, far: 1, near: 1, emerald: 0.25 },
    // Teal connection across the top, from the hair's pink to the cool expanse.
    { group: "teal", points: [[420, -90], [540, -40], [660, 4], [780, 16], [900, 0], [1020, -34], [1140, -40]], width: [12, 10], colours: [PINK, TEAL, TURQUOISE], core: ICY, gain: 0.65, speed: 2.0, knots: 0.4, far: 0.4, near: 1, emerald: 0.35 },
    // The cool expanse (upper right): a broad cobalt cloud, blue and cyan branches, a fine icy curl.
    { group: "cool", points: [[820, -130], [1000, -70], [1200, -40], [1400, -4], [1640, 40]], width: [90, 120], colours: [COBALT, BLUE, CYAN], core: ICY, gain: 0.55, speed: 0.7, knots: 0.15, far: 1, near: 0.45, fibre: 0.3 },
    { group: "rightBranch", points: [[1160, 162], [1210, 130], [1262, 104], [1302, 112], [1332, 152], [1352, 212], [1380, 246], [1460, 272], [1640, 282]], width: [22, 26], colours: [TEAL, CYAN, BLUE], core: ICY, gain: 0.95, speed: 1.8, knots: 0.7, far: 1, near: 1, emerald: 0.15 },
    { group: "rightBranch", points: [[1240, 58], [1300, 36], [1362, 50], [1424, 90], [1500, 112], [1640, 100]], width: [26, 30], colours: [COBALT, BLUE, ICE], core: ICY, gain: 0.7, speed: 1.2, knots: 0.3, far: 1, near: 1 },
    { group: "cool", points: [[1180, 22], [1262, -8], [1340, 12], [1392, 62], [1420, 132], [1482, 172], [1640, 184]], width: [10, 14], colours: [CYAN, ICE, TEAL], core: ICY, gain: 0.7, speed: 2.4, knots: 0.5, far: 0.2, near: 1 },
    // Down the right to the planet's limb: cyan cooling into coral where the sunrise is.
    { group: "rightBranch", points: [[1334, 300], [1300, 362], [1272, 422], [1290, 472], [1322, 522], [1362, 560], [1430, 600]], width: [24, 30], colours: [CYAN, TEAL, CORAL], core: WHITEGOLD, gain: 0.75, speed: 1.4, knots: 0.4, far: 1, near: 1 },
    { group: "rightBranch", points: [[1210, 712], [1300, 648], [1384, 604], [1484, 562], [1640, 524]], width: [16, 22], colours: [ROSE, CORAL, GOLD], core: WHITEGOLD, gain: 0.6, speed: 1.6, knots: 0.5, far: 0.6, near: 1 },
    // Right clouds (2): dim, behind the content column; deep blue and violet.
    { group: "rightCloud", points: [[860, 330], [980, 380], [1100, 420], [1200, 432], [1300, 420], [1420, 400], [1640, 380]], width: [60, 70], colours: [DEEPVIOLET, DEEPBLUE, COBALT], core: ICY, gain: 0.32, speed: 0.8, knots: 0, far: 1, near: 0.6, fibre: 0 },
    { group: "rightCloud", points: [[700, 500], [850, 560], [1000, 600], [1100, 620], [1220, 584], [1340, 540]], width: [70, 60], colours: [DEEPVIOLET, DEEPBLUE, CRIMSON], core: WHITEGOLD, gain: 0.26, speed: 0.8, knots: 0, far: 1, near: 0.6, fibre: 0 },
];

/** Flow-bake targets: two guides each. */
export const FLOW_TARGETS = Math.ceil(GUIDES.length / 2);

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
 * The guides as two float textures for the shaders: `path` (GUIDE_SAMPLES x guides: x, y, distance along, half-width) and `look`
 * (6 x guides: colour at the start, middle and end; [core colour, emerald share]; [gain, speed, knots, length]; [group, far, near, fibre]).
 */
export const LOOK_TEXELS = 6;
export function guideTextures() {
    const n = GUIDE_SAMPLES;
    const k = GUIDES.length;
    const path = new Float32Array(n * k * 4);
    const look = new Float32Array(LOOK_TEXELS * k * 4);
    const groups: GuideGroup[] = ["leftFire", "hair", "chin", "upper", "rightBranch", "rightCloud", "cool", "teal", "crossing"];
    const lengths: number[] = [];
    GUIDES.forEach((g, j) => {
        const { data, length } = sampleGuide(g, n);
        path.set(data, j * n * 4);
        lengths.push(length);
        const o = j * LOOK_TEXELS * 4;
        look.set([...g.colours[0], 1], o);
        look.set([...g.colours[1], 1], o + 4);
        look.set([...g.colours[2], 1], o + 8);
        look.set([...g.core, g.emerald ?? 0], o + 12);
        look.set([g.gain, g.speed, g.knots, length], o + 16);
        look.set([groups.indexOf(g.group), g.far, g.near, g.fibre ?? 1], o + 20);
    });
    const make = (data: Float32Array, w: number) => {
        const t = new THREE.DataTexture(data, w, k, THREE.RGBAFormat, THREE.FloatType);
        t.minFilter = t.magFilter = THREE.NearestFilter;
        t.generateMipmaps = false;
        t.needsUpdate = true;
        return t;
    };
    return { path: make(path, n), look: make(look, LOOK_TEXELS), lengths, count: k };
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
