import * as THREE from "three";
import { FORMATION } from "@/config/about";
import { prepared } from "../prepare/cache";

/**
 * Lays the portrait's points (blueprint section 3) on the CPU, once, when About's files arrive. A jittered grid over the prepared data
 * picture: finer in the feature areas (eyes, brows, nose, lips), thinning through the dissolve band, nothing outside the person. Each point
 * stores only its picture position (uv), a seed and a formation rank; colour and depth are read from the textures in the vertex shader.
 *
 * The grid step is chosen so the count lands on the tier's target, which keeps an even coverage at every tier (sampling by brightness was
 * tested and rejected: it loses the hair and the eyes).
 */

export interface PortraitPoints {
    base: THREE.BufferGeometry;
    sparkle: THREE.BufferGeometry;
    /** The first `travellers` points of `base` are the travellers (drawn in flight by the matter pass). */
    travellers: number;
}

export interface Pixels {
    width: number;
    height: number;
    data: Uint8ClampedArray;
}

/** Reads an image's pixels (the browser decodes it once more into a 2D canvas; this runs once per visit). */
export function readPixels(image: CanvasImageSource & { width: number; height: number }): Pixels {
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2D canvas unavailable");
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, image.width, image.height);
    canvas.width = canvas.height = 0;
    return { width: image.width, height: image.height, data };
}

/** A small deterministic generator, so the same visit always lays the same points. */
function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function lay(dataPx: Pixels, step: number, rand: () => number, out: number[] | null): number {
    const { width: w, height: h, data } = dataPx;
    let n = 0;
    // Feature areas use 0.83 of the step (1.25 vs 1.5 source px in the blueprint).
    for (let pass = 0; pass < 2; pass++) {
        const s = pass === 0 ? step : step * 0.83;
        for (let gy = 0; gy < h; gy += s) {
            for (let gx = 0; gx < w; gx += s) {
                const x = gx + rand() * s;
                const y = gy + rand() * s;
                const i = (Math.min(h - 1, y | 0) * w + Math.min(w - 1, x | 0)) * 4;
                const inner = data[i] / 255;
                const feature = data[i + 2] / 255;
                if ((pass === 0) !== (feature < 0.5)) continue;
                // Thinning through the dissolve band: the outer edge keeps fewer points.
                if (inner <= rand() * 0.6) continue;
                if (out) out.push(x / w, y / h, inner, feature);
                n++;
            }
        }
    }
    return n;
}

/**
 * Builds the base layer (target `count` points) and the sparkle layer (`sparkleCount` points chosen by brightness and edge strength).
 * `dataPx` is portrait_data.png (R inner distance, G depth, B feature); `colourPx` the cleaned photo.
 */
export function buildPortraitPoints(dataPx: Pixels, colourPx: Pixels, count: number, sparkleCount: number): PortraitPoints {
    // Find the step that lands on the target (count scales with 1 / step^2), on a cheap estimate first.
    let step = 1.5 * (dataPx.width / 677);
    for (let k = 0; k < 3; k++) {
        const n = lay(dataPx, step, mulberry32(11), null);
        step *= Math.sqrt(n / count);
    }
    const raw: number[] = [];
    lay(dataPx, step, mulberry32(11), raw);
    const n = raw.length / 4;

    // Shuffle, so any prefix is an even subset (a tier can draw fewer points from the same buffer).
    const rand = mulberry32(29);
    const order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const t = order[i];
        order[i] = order[j];
        order[j] = t;
    }

    // `position` packs the picture position and the seed (u, v, seed): three draws a geometry's `position` count, and the
    // shader places every point itself.
    const pos = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const seed = new Float32Array(n);
    // Formation rank (milestone 4B-4): from the outline inward. 0 = first.
    const rank = new Float32Array(n);
    // 4C: the order the portrait forms in, separate from `rank` (which the collapse uses): silhouette first (hair, shoulders), then the
    // face, the features last (FORMATION.rank weights), with a wide scatter.
    const formRank = new Float32Array(n);
    const [wInner, wFeature, wScatter] = FORMATION.rank;
    // Its own generator, so every point keeps exactly the seed and rank it had before (the approved portrait at rest is unchanged).
    const formRand = mulberry32(53);
    for (let k = 0; k < n; k++) {
        const i = order[k];
        uv[k * 2] = raw[i * 4];
        uv[k * 2 + 1] = raw[i * 4 + 1];
        seed[k] = rand();
        pos[k * 3] = uv[k * 2];
        pos[k * 3 + 1] = uv[k * 2 + 1];
        pos[k * 3 + 2] = seed[k];
        const inner = raw[i * 4 + 2];
        // The order the portrait forms in (4B-4): from the outline inward, with a wide scatter so the face fills evenly and grainily.
        // The features have no rank of their own: landing them last left eye, nose and mouth holes in the half-formed face.
        rank[k] = Math.min(1, 0.65 * inner + 0.35 * rand());
        formRank[k] = Math.min(1, wInner * inner + wFeature * raw[i * 4 + 3] + wScatter * formRand());
    }
    // Formation (4B-4; 4C: every point is a traveller, FORMATION.travellerShare = 1). The first `travellers` points of the shuffled order
    // are travellers (an even subset). Each lands at a time set by its formation rank. Every other point (none in 4C) takes the nearest
    // traveller as its parent and is born where the parent lands, when it lands.
    const travellers = Math.max(1, Math.round(n * FORMATION.travellerShare));
    const form = new Float32Array(n * 4); // parent u, parent v, birth (s), drift duration (s; 0 = traveller)
    const [l0, l1] = FORMATION.land;
    const landAt = (k: number) => l0 + (l1 - l0) * formRank[k];
    const cell = 0.012;
    const grid = new Map<number, number[]>();
    const key = (gx: number, gy: number) => gy * 4096 + gx;
    for (let k = 0; k < travellers; k++) {
        const gk = key(Math.floor(uv[k * 2] / cell), Math.floor(uv[k * 2 + 1] / cell));
        const list = grid.get(gk);
        if (list) list.push(k);
        else grid.set(gk, [k]);
        form.set([uv[k * 2], uv[k * 2 + 1], landAt(k), 0], k * 4);
    }
    const [b0, b1] = FORMATION.bud;
    for (let k = travellers; k < n; k++) {
        const u = uv[k * 2];
        const v = uv[k * 2 + 1];
        const gx = Math.floor(u / cell);
        const gy = Math.floor(v / cell);
        let best = -1;
        let bd = Infinity;
        for (let r = 1; r < 40 && (best < 0 || r < 2); r++) {
            for (let y = gy - r; y <= gy + r; y++) {
                for (let x = gx - r; x <= gx + r; x++) {
                    const list = grid.get(key(x, y));
                    if (!list) continue;
                    for (const j of list) {
                        const d = (uv[j * 2] - u) ** 2 + (uv[j * 2 + 1] - v) ** 2;
                        if (d < bd) {
                            bd = d;
                            best = j;
                        }
                    }
                }
            }
        }
        const parent = best < 0 ? 0 : best;
        form.set([uv[parent * 2], uv[parent * 2 + 1], landAt(parent) + rand() * 0.04, b0 + (b1 - b0) * rand()], k * 4);
    }

    const base = new THREE.BufferGeometry();
    base.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    base.setAttribute("aRank", new THREE.BufferAttribute(rank, 1));
    base.setAttribute("aForm", new THREE.BufferAttribute(form, 4));
    // Points are placed in the shader; a fixed bound avoids a pointless CPU bounding pass (the portrait is never culled).
    base.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    // Sparkle: the brightest, most edged points of the photo inside the person, as a second, additive population.
    const { width: cw, height: ch, data: c } = colourPx;
    const lum = (x: number, y: number) => {
        const i = (Math.min(ch - 1, Math.max(0, y)) * cw + Math.min(cw - 1, Math.max(0, x))) * 4;
        return (0.2126 * c[i] + 0.7152 * c[i + 1] + 0.0722 * c[i + 2]) / 255;
    };
    const score = new Float32Array(n);
    for (let k = 0; k < n; k++) {
        const x = Math.floor(uv[k * 2] * cw);
        const y = Math.floor(uv[k * 2 + 1] * ch);
        const l = lum(x, y);
        const edge = Math.abs(lum(x + 2, y) - lum(x - 2, y)) + Math.abs(lum(x, y + 2) - lum(x, y - 2));
        score[k] = l * 0.7 + edge * 0.9 + seed[k] * 0.15;
    }
    const picked = Array.from({ length: n }, (_, k) => k)
        .sort((a, b) => score[b] - score[a])
        .slice(0, Math.min(sparkleCount, n));
    const spos = new Float32Array(picked.length * 3);
    const srank = new Float32Array(picked.length);
    const sform = new Float32Array(picked.length * 4);
    picked.forEach((k, j) => {
        sform.set(form.subarray(k * 4, k * 4 + 4), j * 4);
        spos[j * 3] = uv[k * 2];
        spos[j * 3 + 1] = uv[k * 2 + 1];
        spos[j * 3 + 2] = seed[k];
        srank[j] = rank[k];
    });
    const sparkle = new THREE.BufferGeometry();
    sparkle.setAttribute("position", new THREE.BufferAttribute(spos, 3));
    sparkle.setAttribute("aRank", new THREE.BufferAttribute(srank, 1));
    sparkle.setAttribute("aForm", new THREE.BufferAttribute(sform, 4));
    sparkle.boundingSphere = base.boundingSphere.clone();

    return { base, sparkle, travellers };
}

/** 4C perf: the portrait's points and the travellers' view of them, as the preparation and PortraitField share them (prepare/cache.ts). */
export interface PreparedPortrait {
    /** The data picture's pixels (the cursor's relief lookup reads them too). */
    dataPx: Pixels;
    points: PortraitPoints;
    /** The travellers are the first points of the base buffer: the matter pass draws them from the same attributes. */
    travellers: THREE.BufferGeometry;
}

/**
 * 4C perf: the portrait's points for these two files and counts, built once per session (and again only if the tier changes) instead of
 * on every mount of About. The same reads and the same build as before (readPixels of both pictures, then buildPortraitPoints), so the
 * points are identical.
 */
export function preparedPortrait(colour: THREE.Texture, data: THREE.Texture, count: number, sparkleCount: number): PreparedPortrait {
    return prepared(
        "portrait",
        `${colour.uuid}|${data.uuid}|${count}|${sparkleCount}`,
        () => {
            const dataPx = readPixels(data.image as HTMLImageElement);
            const colourPx = readPixels(colour.image as HTMLImageElement);
            const points = buildPortraitPoints(dataPx, colourPx, count, sparkleCount);
            const travellers = new THREE.BufferGeometry();
            travellers.setAttribute("position", points.base.getAttribute("position"));
            travellers.setAttribute("aForm", points.base.getAttribute("aForm"));
            travellers.setDrawRange(0, points.travellers);
            return { dataPx, points, travellers };
        },
        ({ points, travellers }) => {
            points.base.dispose();
            points.sparkle.dispose();
            travellers.dispose();
        },
    );
}


//hii