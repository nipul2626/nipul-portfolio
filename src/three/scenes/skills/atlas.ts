import * as THREE from "three";
import { SKILLS } from "@/config/skills";
import { CATEGORIES, TECHNOLOGIES } from "@/config/skillsData";
import { ICONS, type IconShape } from "@/config/skillsIcons";
import { labelWidths } from "./orbits";

/**
 * Skills: two small pictures drawn once in the browser. The technology marks (a grid, one cell each) and the category labels (one row each,
 * in the site's own font). Both keep only coverage; the shaders give them their light.
 */
export const ICON_GRID = { cols: 8, rows: 7 } as const;
const CELL = 144;
const PAD = 14;

const clearing = { type: THREE.UnsignedByteType, format: THREE.RedFormat } as const;

function coverage(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): THREE.DataTexture {
    const { width, height } = canvas;
    const px = ctx.getImageData(0, 0, width, height).data;
    const data = new Uint8Array(width * height);
    for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3];
    const t = new THREE.DataTexture(data, width, height, clearing.format, clearing.type);
    t.unpackAlignment = 1;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
}

function drawShape(ctx: CanvasRenderingContext2D, shape: IconShape) {
    ctx.save();
    if (shape.at) {
        ctx.translate(shape.at[0], shape.at[1]);
        ctx.scale(shape.at[2], shape.at[2]);
    }
    const g = 24 / (shape.grid ?? 24);
    ctx.scale(g, g);
    const path = new Path2D(shape.d);
    if (shape.stroke) {
        ctx.lineWidth = shape.stroke;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.stroke(path);
    } else ctx.fill(path, shape.evenOdd ? "evenodd" : "nonzero");
    ctx.restore();
}

export function iconAtlas(): THREE.DataTexture {
    const canvas = document.createElement("canvas");
    canvas.width = ICON_GRID.cols * CELL;
    canvas.height = ICON_GRID.rows * CELL;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const k = (CELL - PAD * 2) / 24;
    TECHNOLOGIES.forEach((t, i) => {
        ctx.save();
        ctx.translate((i % ICON_GRID.cols) * CELL + PAD, Math.floor(i / ICON_GRID.cols) * CELL + PAD);
        ctx.scale(k, k);
        for (const shape of ICONS[t.icon]) drawShape(ctx, shape);
        ctx.restore();
    });
    return coverage(canvas, ctx);
}

export const LABEL_ROW = 64;
const LABEL_W = 1024;
/** The share of a row each label's text takes. */
export const labelShare = new Float32Array(CATEGORIES.length);

/** Draws the labels and measures them (labelWidths: design px), once the font is in. */
export function labelAtlas(): THREE.DataTexture {
    const canvas = document.createElement("canvas");
    canvas.width = LABEL_W;
    canvas.height = LABEL_ROW * CATEGORIES.length;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const size = 40;
    ctx.font = `700 ${size}px "Montserrat Variable", sans-serif`;
    ctx.textBaseline = "middle";
    const spacing = size * 0.17;
    CATEGORIES.forEach((c, i) => {
        const text = c.label.toUpperCase();
        // Letter by letter: canvas letter-spacing is not in every browser this site supports.
        const widths = [...text].map((ch) => ctx.measureText(ch).width + spacing);
        const total = widths.reduce((a, b) => a + b, 0) - spacing;
        const fit = Math.min(1, (LABEL_W - 24) / total);
        ctx.save();
        ctx.translate(12, (i + 0.5) * LABEL_ROW);
        ctx.scale(fit, fit);
        let x = 0;
        [...text].forEach((ch, j) => {
            ctx.fillText(ch, x, 2);
            x += widths[j];
        });
        ctx.restore();
        labelShare[i] = (total * fit + 24) / LABEL_W;
        labelWidths[i] = ((total + 24 / fit) / size) * SKILLS.lane.labelSize;
    });
    return coverage(canvas, ctx);
}
