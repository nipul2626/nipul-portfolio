import * as THREE from "three";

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
}

interface Pixels {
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
    // Formation rank (milestone 4B-4): silhouette and outer hair first, features last. 0 = first.
    const rank = new Float32Array(n);
    for (let k = 0; k < n; k++) {
        const i = order[k];
        uv[k * 2] = raw[i * 4];
        uv[k * 2 + 1] = raw[i * 4 + 1];
        seed[k] = rand();
        pos[k * 3] = uv[k * 2];
        pos[k * 3 + 1] = uv[k * 2 + 1];
        pos[k * 3 + 2] = seed[k];
        const inner = raw[i * 4 + 2];
        const feature = raw[i * 4 + 3];
        rank[k] = Math.min(1, 0.55 * inner + 0.45 * feature + 0.08 * (rand() - 0.5));
    }
    const base = new THREE.BufferGeometry();
    base.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    base.setAttribute("aRank", new THREE.BufferAttribute(rank, 1));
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
    picked.forEach((k, j) => {
        spos[j * 3] = uv[k * 2];
        spos[j * 3 + 1] = uv[k * 2 + 1];
        spos[j * 3 + 2] = seed[k];
        srank[j] = rank[k];
    });
    const sparkle = new THREE.BufferGeometry();
    sparkle.setAttribute("position", new THREE.BufferAttribute(spos, 3));
    sparkle.setAttribute("aRank", new THREE.BufferAttribute(srank, 1));
    sparkle.boundingSphere = base.boundingSphere.clone();

    return { base, sparkle };
}
