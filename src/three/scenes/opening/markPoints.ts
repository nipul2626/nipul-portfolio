/**
 * Phase 3B: the NR mark as particle start positions.
 *
 * There is one logo source: the boot screen's HTML mark (ui/BootScreen.tsx). At ENTER this reads that element as it is on screen (its
 * letters in their computed font, and its four corner brackets from their borders), draws it into a small 2D canvas and picks points on
 * the drawn pixels. The points are returned in design pixels of Arrival's 1376 x 768 frame, relative to the mark's centre, using the part
 * of the frame that is on screen now (Arrival's read-only `framing`), so the particle mark lands exactly on the HTML mark at every size.
 */
import { framing } from "../arrival/interaction";

export interface MarkSample {
    /** Mark centre in design pixels. */
    cx: number;
    cy: number;
    /** Per point: x, y offset from the centre in design pixels, and 1 for a letter or 2 for a bracket. */
    points: Float32Array;
    count: number;
}

/** Device-independent oversampling of the 2D canvas, so thin brackets are still hit. */
const OVERSAMPLE = 3;

export function sampleMark(mark: Element, canvas: Element, count: number): MarkSample | null {
    const box = mark.getBoundingClientRect();
    const stage = canvas.getBoundingClientRect();
    if (box.width < 2 || box.height < 2 || stage.height < 2) return null;

    const pad = 4;
    const w = Math.ceil((box.width + pad * 2) * OVERSAMPLE);
    const h = Math.ceil((box.height + pad * 2) * OVERSAMPLE);
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.scale(OVERSAMPLE, OVERSAMPLE);
    g.translate(pad - box.left, pad - box.top);

    // Brackets (green channel): each corner element draws only the sides that have a border.
    g.fillStyle = "rgb(0,255,0)";
    mark.querySelectorAll("i").forEach((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const t = parseFloat(cs.borderTopWidth) || 0;
        const b = parseFloat(cs.borderBottomWidth) || 0;
        const l = parseFloat(cs.borderLeftWidth) || 0;
        const rr = parseFloat(cs.borderRightWidth) || 0;
        // At least one design pixel thick, so the bracket keeps enough points to read.
        const k = Math.max(1, framing.hd > 0 ? stage.height / framing.hd : 1);
        if (t) g.fillRect(r.left, r.top, r.width, Math.max(t, k));
        if (b) g.fillRect(r.left, r.bottom - Math.max(b, k), r.width, Math.max(b, k));
        if (l) g.fillRect(r.left, r.top, Math.max(l, k), r.height);
        if (rr) g.fillRect(r.right - Math.max(rr, k), r.top, Math.max(rr, k), r.height);
    });

    // Letters (red channel), in the span's own computed font, on the same baseline as the browser's inline layout.
    const span = mark.querySelector("span");
    if (span) {
        const r = span.getBoundingClientRect();
        const cs = getComputedStyle(span);
        g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        if ("letterSpacing" in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        const m = g.measureText(span.textContent ?? "");
        const ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
        const descent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
        const baseline = r.top + (r.height - (ascent + descent)) / 2 + ascent;
        g.globalCompositeOperation = "lighter";
        g.fillStyle = "rgb(255,0,0)";
        g.fillText(span.textContent ?? "", r.left, baseline);
    }

    const data = g.getImageData(0, 0, w, h).data;
    const letters: number[] = [];
    const brackets: number[] = [];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            if (data[i] > 110) letters.push(x, y);
            else if (data[i + 1] > 110) brackets.push(x, y);
        }
    }
    if (letters.length + brackets.length === 0) return null;

    // CSS pixels to design pixels, through the part of the frame on screen now.
    const scale = framing.hd / stage.height;
    const toDesignX = (px: number) => framing.cx + (px - (stage.left + stage.width / 2)) * scale;
    const toDesignY = (py: number) => framing.cy + (py - (stage.top + stage.height / 2)) * scale;
    const cxCss = box.left + box.width / 2;
    const cyCss = box.top + box.height / 2;

    // Brackets get a share in proportion to their drawn area, but never less than a fifth, so they stay legible.
    const total = letters.length + brackets.length;
    const nb = brackets.length ? Math.max(Math.round((count * brackets.length) / total), Math.round(count * 0.2)) : 0;
    const counts = [count - nb, nb];
    const pools = [letters, brackets];
    const points = new Float32Array(count * 3);
    let o = 0;
    let seed = 1;
    const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };
    for (let p = 0; p < 2; p++) {
        const pool = pools[p];
        const n = pool.length / 2;
        for (let k = 0; k < counts[p] && n > 0; k++) {
            const j = Math.floor(rand() * n) * 2;
            const xCss = box.left - pad + (pool[j] + rand()) / OVERSAMPLE;
            const yCss = box.top - pad + (pool[j + 1] + rand()) / OVERSAMPLE;
            points[o++] = (xCss - cxCss) * scale;
            points[o++] = (yCss - cyCss) * scale;
            points[o++] = p + 1;
        }
    }
    return { cx: toDesignX(cxCss), cy: toDesignY(cyCss), points, count: o / 3 };
}
