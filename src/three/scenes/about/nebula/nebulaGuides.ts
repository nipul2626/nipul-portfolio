import * as THREE from "three";

/**
 * About's nebula guides (blueprint section 4; refinement 2 of 4B-R2): curves traced from the reference at 1376 x 768 and carried past its
 * edges into the drawn area, so wide screens are filled. The palette is the reference's and Arrival's: fire (deep crimson, blood red,
 * scarlet, vermilion, molten orange, amber, honey gold) rising from the horizon behind the left rocks and wrapping the portrait; magenta,
 * fuchsia, hot pink and violet around the hair and the shoulder; dark wine, plum and crimson across the top; delicate red, crimson, magenta
 * and orange strands in the upper right, with dark space between them. Nothing crosses the planet in the lower right. Points are design
 * pixels; `width` is the half-width at the start and end.
 *
 * Colour is never a flat paint: each guide has a hue (0 fire, 0.5 magenta, 1 violet) and a heat at its start, middle and end, and the
 * shaders map brightness x heat through one plasma ramp (nebulaShaders.ts `plasma`), as Arrival's strands do: dim matter is deep crimson,
 * wine or plum, brighter filaments red-orange, fuchsia or electric purple, and only the hottest knots reach gold, pink-white or warm white.
 */
export type GuideGroup = "leftFire" | "hair" | "chin" | "upper" | "upperCloud" | "rightBranch" | "rightCloud" | "crossing";

type Three = readonly [number, number, number];

export interface Guide {
    group: GuideGroup;
    points: readonly (readonly [number, number])[];
    width: readonly [number, number];
    /** Hue at the start, middle and end: 0 fire, 0.5 magenta, 1 violet (between: raspberry, fuchsia, purple). */
    hue: Three;
    /** Heat at the start, middle and end: how far up the plasma ramp its brightness reaches (dark crimson ... gold ... warm white). */
    heat: Three;
    /** 0..1: share of its strands that burn toward honey gold instead of orange (fire only). */
    gold: number;
    gain: number;
    /** Flow speed along the curve, design px/s (the clouds move under 2 px/s; filaments and embers faster; the far layer slower). */
    speed: number;
    /** 0..1: share of hot knots. */
    knots: number;
    /** How much the guide shows in the far (broad, behind the planet) and near (fibrous) cloud layers, and in the filaments. */
    far: number;
    near: number;
    /** 0..1: how much it splits into fine wandering sub-filaments (default 1; broad clouds little or none). */
    fibre?: number;
    /** Filament strands laid along it, relative (default 1; 0 for dim clouds). */
    strands?: number;
}

export const GUIDES: readonly Guide[] = [
    // Left fire: the horizon glow behind the left rocks, rising around the portrait. Crimson and burnt orange in the clouds, red-orange in
    // the filaments, amber and gold where the energy is densest.
    { group: "leftFire", points: [[-260, 468], [-60, 478], [60, 492], [160, 520], [250, 560], [320, 600], [400, 632]], width: [58, 40], hue: [0, 0, 0.04], heat: [0.9, 1.5, 1.2], gold: 0.35, gain: 1.0, speed: 1.6, knots: 0.8, far: 1, near: 1, strands: 1.6 },
    { group: "leftFire", points: [[-260, 300], [-80, 268], [40, 252], [120, 284], [170, 330], [205, 382], [216, 440]], width: [34, 26], hue: [0.22, 0.05, 0], heat: [0.6, 1.0, 1.4], gold: 0.2, gain: 0.85, speed: 1.4, knots: 0.6, far: 1, near: 1, strands: 1.2 },
    { group: "leftFire", points: [[250, 562], [216, 500], [200, 430], [196, 360], [206, 282], [226, 210], [262, 150], [312, 104]], width: [26, 18], hue: [0, 0, 0.36], heat: [1.4, 1.25, 0.85], gold: 0.45, gain: 1.0, speed: 1.8, knots: 1.0, far: 1, near: 1, strands: 1.5 },
    { group: "leftFire", points: [[-260, 604], [-50, 592], [100, 586], [232, 602], [334, 640]], width: [46, 40], hue: [0, 0, 0], heat: [0.5, 0.9, 1.1], gold: 0.2, gain: 0.65, speed: 1.2, knots: 0.2, far: 1, near: 1 },
    { group: "leftFire", points: [[-260, 130], [-60, 168], [40, 204], [100, 240], [150, 292]], width: [30, 22], hue: [0, 0.12, 0.35], heat: [0.5, 0.7, 0.8], gold: 0, gain: 0.45, speed: 1.0, knots: 0.15, far: 1, near: 1, strands: 0.7 },
    // A branch splitting off the main fire and curling up-left.
    { group: "leftFire", points: [[60, 492], [92, 440], [108, 384], [98, 324], [62, 274], [4, 244], [-70, 236]], width: [14, 10], hue: [0, 0, 0.18], heat: [1.6, 1.2, 0.8], gold: 0.6, gain: 0.7, speed: 2.0, knots: 0.5, far: 0.3, near: 1 },
    // Broad warm haze low on the left (mostly far): dark crimson and burnt orange.
    { group: "leftFire", points: [[-260, 700], [-60, 664], [120, 680], [300, 722], [460, 760]], width: [80, 70], hue: [0, 0, 0], heat: [0.35, 0.6, 0.8], gold: 0, gain: 0.45, speed: 0.7, knots: 0.1, far: 1, near: 0.2, fibre: 0.3, strands: 0.3 },
    // Fine warm strands over the top left, above the hair, turning raspberry as they reach the magenta.
    { group: "leftFire", points: [[-220, 60], [-40, 96], [90, 110], [200, 96], [300, 62], [400, 24], [520, -30], [640, -90]], width: [10, 8], hue: [0, 0.14, 0.45], heat: [1.2, 1.0, 0.7], gold: 0.4, gain: 0.7, speed: 2.2, knots: 0.4, far: 0.3, near: 1, strands: 1.1 },
    // An intricate filament curling inside the left fire.
    { group: "leftFire", points: [[-200, 400], [-40, 380], [80, 350], [150, 300], [170, 240], [150, 180], [100, 150]], width: [8, 6], hue: [0, 0, 0.1], heat: [1.3, 1.6, 1.2], gold: 0.5, gain: 0.7, speed: 2.4, knots: 0.6, far: 0.2, near: 1, strands: 1.1 },
    // Hair (2): magenta, fuchsia and hot pink over the top, violet and electric purple down the side.
    { group: "hair", points: [[312, 104], [362, 80], [420, 76], [480, 94], [530, 134], [560, 196], [566, 262]], width: [22, 20], hue: [0.25, 0.45, 0.62], heat: [1.0, 1.25, 1.0], gold: 0, gain: 0.9, speed: 1.6, knots: 0.4, far: 0.4, near: 0.55, strands: 3.5 },
    { group: "hair", points: [[566, 262], [560, 332], [566, 400], [586, 452], [600, 502], [590, 560], [556, 610], [510, 640]], width: [22, 26], hue: [0.66, 0.52, 0.36], heat: [1.0, 1.25, 1.0], gold: 0, gain: 0.72, speed: 1.6, knots: 0.4, far: 0.4, near: 0.5, strands: 3.8 },
    // A violet curl beside the face (kept left of the content column).
    { group: "hair", points: [[566, 262], [598, 222], [612, 172], [598, 128], [562, 108], [520, 112]], width: [10, 8], hue: [0.75, 0.55, 0.4], heat: [1.2, 1.3, 1.1], gold: 0, gain: 0.6, speed: 2.2, knots: 0.5, far: 0.2, near: 1 },
    // Chin arc: fire into magenta into violet around the shoulder.
    { group: "chin", points: [[330, 602], [400, 632], [470, 640], [532, 620], [576, 580], [600, 522], [590, 470], [556, 446]], width: [28, 22], hue: [0.05, 0.4, 0.7], heat: [1.2, 1.15, 1.0], gold: 0.3, gain: 0.85, speed: 1.6, knots: 0.5, far: 0.5, near: 0.6, strands: 3.0 },
    // Fine strands across the portrait's outer silhouette: over the top of the hair, and across the shoulder.
    { group: "crossing", points: [[170, 182], [232, 118], [310, 74], [396, 60], [468, 76], [524, 118], [552, 170]], width: [7, 7], hue: [0.12, 0.38, 0.6], heat: [1.1, 1.3, 1.1], gold: 0, gain: 0.75, speed: 2.4, knots: 0.35, far: 0, near: 1 },
    { group: "crossing", points: [[20, 650], [110, 606], [210, 590], [300, 606], [384, 648], [430, 690]], width: [9, 11], hue: [0, 0.08, 0.34], heat: [1.4, 1.2, 1.0], gold: 0.5, gain: 0.7, speed: 2.2, knots: 0.45, far: 0, near: 1 },
    // Upper: a magenta arc over the heading turning raspberry and crimson as it comes down the right edge (above the planet).
    { group: "upper", points: [[560, -90], [700, -40], [860, -14], [1000, 8], [1120, 36], [1230, 74], [1320, 124], [1420, 180], [1640, 230]], width: [18, 14], hue: [0.32, 0.12, 0.04], heat: [0.85, 0.95, 1.1], gold: 0.2, gain: 0.55, speed: 1.4, knots: 0.35, far: 0.5, near: 1 },
    // A dark magenta and violet connection across the very top.
    { group: "upper", points: [[420, -90], [540, -40], [660, 4], [780, 16], [900, 0], [1020, -34], [1140, -40]], width: [12, 10], hue: [0.45, 0.62, 0.3], heat: [0.7, 0.6, 0.7], gold: 0, gain: 0.3, speed: 2.0, knots: 0.3, far: 0.4, near: 1, strands: 0.7 },
    // The broad, dark cloud of the upper right: plum, wine and crimson (mostly far), so the strands in front of it read.
    { group: "upperCloud", points: [[820, -130], [1000, -70], [1200, -40], [1400, -4], [1640, 40]], width: [90, 120], hue: [0.5, 0.2, 0], heat: [0.35, 0.4, 0.5], gold: 0, gain: 0.18, speed: 0.7, knots: 0.15, far: 1, near: 0.25, fibre: 0.3, strands: 0.3 },
    // Upper right: delicate raspberry, scarlet and orange strands, and a fine orange-gold curl; dark space kept between them.
    { group: "rightBranch", points: [[1160, 162], [1210, 130], [1262, 104], [1302, 112], [1332, 152], [1352, 212], [1380, 246], [1460, 272], [1640, 282]], width: [12, 14], hue: [0.3, 0.1, 0], heat: [1.0, 1.3, 1.0], gold: 0.3, gain: 0.75, speed: 1.8, knots: 0.6, far: 1, near: 1, strands: 1.2 },
    { group: "rightBranch", points: [[1240, 58], [1300, 36], [1362, 50], [1424, 90], [1500, 112], [1640, 100]], width: [16, 18], hue: [0.05, 0.3, 0.5], heat: [0.8, 0.9, 0.9], gold: 0, gain: 0.5, speed: 1.2, knots: 0.3, far: 1, near: 1 },
    { group: "rightBranch", points: [[1180, 22], [1262, -8], [1340, 12], [1392, 62], [1420, 132], [1482, 172], [1640, 184]], width: [8, 10], hue: [0, 0, 0.2], heat: [1.4, 1.6, 1.3], gold: 0.5, gain: 0.6, speed: 2.4, knots: 0.5, far: 0.2, near: 1 },
    // Magenta and violet wisps down the right edge, ending well above the planet's disc.
    { group: "rightBranch", points: [[1334, 300], [1306, 350], [1318, 398], [1362, 428], [1440, 440], [1640, 424]], width: [12, 14], hue: [0.5, 0.68, 0.35], heat: [0.8, 0.8, 0.9], gold: 0, gain: 0.4, speed: 1.4, knots: 0.3, far: 0.5, near: 1, strands: 0.8 },
    // Right clouds (2): very dim, behind the content column; plum and wine, a little crimson low.
    { group: "rightCloud", points: [[860, 330], [980, 380], [1100, 420], [1200, 432], [1300, 420], [1420, 400], [1640, 380]], width: [60, 70], hue: [0.9, 0.75, 0.55], heat: [0.3, 0.3, 0.35], gold: 0, gain: 0.22, speed: 0.8, knots: 0, far: 1, near: 0.5, fibre: 0, strands: 0 },
    { group: "rightCloud", points: [[700, 500], [850, 560], [1000, 600], [1100, 620], [1220, 584]], width: [70, 60], hue: [0.8, 0.6, 0.1], heat: [0.3, 0.3, 0.35], gold: 0, gain: 0.18, speed: 0.8, knots: 0, far: 1, near: 0.5, fibre: 0, strands: 0 },
];

/**
 * Luminous knots at selected crossings (design px): x, y, radius, brightness, hue. Each is a small glow with a few short curved spokes, and
 * every few seconds a pulse leaves it and runs out through the strands around it (Arrival's starburst knots and pulse emitters).
 */
export const KNOTS: readonly (readonly [number, number, number, number, number])[] = [
    [216, 440, 22, 1.3, 0],
    [60, 492, 18, 1.1, 0],
    [312, 104, 16, 1.0, 0.3],
    [566, 262, 16, 0.9, 0.62],
    [250, 562, 20, 1.2, 0.02],
    [1302, 112, 12, 0.8, 0.1],
    [-40, 380, 14, 0.8, 0],
    [400, 632, 14, 0.8, 0.2],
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
 * (LOOK_TEXELS x guides: [hue at start, middle, end, gold]; [heat at start, middle, end, fibre]; [gain, speed, knots, length];
 * [group, far, near, strands]).
 */
export const LOOK_TEXELS = 4;
const GROUPS: GuideGroup[] = ["leftFire", "hair", "chin", "upper", "upperCloud", "rightBranch", "rightCloud", "crossing"];
export function guideTextures() {
    const n = GUIDE_SAMPLES;
    const k = GUIDES.length;
    const path = new Float32Array(n * k * 4);
    const look = new Float32Array(LOOK_TEXELS * k * 4);
    const lengths: number[] = [];
    GUIDES.forEach((g, j) => {
        const { data, length } = sampleGuide(g, n);
        path.set(data, j * n * 4);
        lengths.push(length);
        const o = j * LOOK_TEXELS * 4;
        look.set([...g.hue, g.gold], o);
        look.set([...g.heat, g.fibre ?? 1], o + 4);
        look.set([g.gain, g.speed, g.knots, length], o + 8);
        look.set([GROUPS.indexOf(g.group), g.far, g.near, g.strands ?? 1], o + 12);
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



//hiii