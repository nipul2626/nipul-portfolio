/**
 * Phase 3B: the boot screen as particle start positions.
 *
 * There is one source for the opening's matter: the boot screen itself (ui/BootScreen.tsx). At ENTER this reads its elements as they are
 * on screen (the NR letters in their computed font, the four corner brackets from their borders, the two text lines, and the full
 * progress line), draws each into a small 2D canvas and keeps every drawn pixel. Each pixel is returned in design pixels of Arrival's
 * 1376 x 768 frame, using the part of the frame on screen now (Arrival's read-only `framing`), so particles placed there land exactly on
 * the HTML at every screen size. Nothing appears that is not one of these pixels.
 */
import { framing } from "../arrival/interaction";

/** What a sampled pixel belongs to. The order is also the order in which the elements dissolve, last first. */
export const PART = { letters: 1, brackets: 2, initializing: 3, headphones: 4, line: 5 } as const;

export interface BootSample {
    /** The NR mark's centre in design pixels: the black hole is born here. */
    cx: number;
    cy: number;
    /** Per pixel: x, y (design px), part (PART), and a 0..1 key that orders its release within its part. */
    pixels: Float32Array;
    count: number;
    /** Opacity of each part's ink on screen (the hint line is drawn at 55%). */
    ink: Record<number, number>;
    /** The NR mark's width (design px), and CSS px per design px on this screen. */
    markWidth: number;
    css: number;
}

interface Raster {
    xs: number[];
    ys: number[];
}

/** Draws one element into its own canvas at `scale` canvas pixels per CSS pixel and returns the CSS positions of its drawn pixels. */
function raster(box: DOMRect, scale: number, draw: (g: CanvasRenderingContext2D) => void): Raster {
    const pad = 4;
    const w = Math.max(1, Math.ceil((box.width + pad * 2) * scale));
    const h = Math.max(1, Math.ceil((box.height + pad * 2) * scale));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    const out: Raster = { xs: [], ys: [] };
    if (!g) return out;
    g.scale(scale, scale);
    g.translate(pad - box.left, pad - box.top);
    g.fillStyle = "#fff";
    draw(g);
    const data = g.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] > 110) {
                out.xs.push(box.left - pad + (x + 0.5) / scale);
                out.ys.push(box.top - pad + (y + 0.5) / scale);
            }
        }
    }
    return out;
}

/** Draws an element's text in its own computed font, on the browser's baseline, after its padding, in its text transform. */
function drawText(g: CanvasRenderingContext2D, el: Element) {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    let text = el.textContent ?? "";
    if (cs.textTransform === "uppercase") text = text.toUpperCase();
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if ("letterSpacing" in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    g.textBaseline = "alphabetic";
    const m = g.measureText(text);
    const ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
    const descent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
    const lineHeight = parseFloat(cs.lineHeight) || r.height;
    const padTop = parseFloat(cs.paddingTop) || 0;
    const baseline = r.top + padTop + (lineHeight - (ascent + descent)) / 2 + ascent;
    g.fillText(text, r.left + (parseFloat(cs.paddingLeft) || 0), baseline);
}

export function sampleBoot(root: Element, canvas: Element): BootSample | null {
    const stage = canvas.getBoundingClientRect();
    const mark = root.querySelector(".boot-mark");
    if (!mark || stage.height < 2) return null;
    const markBox = mark.getBoundingClientRect();
    const k = framing.hd > 0 ? stage.height / framing.hd : 1; // CSS px per design px
    const scale = framing.hd / stage.height;
    const toDesignX = (px: number) => framing.cx + (px - (stage.left + stage.width / 2)) * scale;
    const toDesignY = (py: number) => framing.cy + (py - (stage.top + stage.height / 2)) * scale;
    const mcx = markBox.left + markBox.width / 2;
    const mcy = markBox.top + markBox.height / 2;

    const parts: { part: number; r: Raster; key: (x: number, y: number) => number }[] = [];

    // Letters: released from the centre of NR outward, as if pulled in.
    const span = mark.querySelector("span");
    if (span) {
        const reach = Math.hypot(markBox.width, markBox.height) / 2;
        parts.push({ part: PART.letters, r: raster(markBox, 3, (g) => drawText(g, span)), key: (x, y) => Math.hypot(x - mcx, y - mcy) / reach });
    }
    // Brackets: from their outer tips inward.
    const brackets: Raster = { xs: [], ys: [] };
    mark.querySelectorAll("i").forEach((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const t = parseFloat(cs.borderTopWidth) || 0;
        const b = parseFloat(cs.borderBottomWidth) || 0;
        const l = parseFloat(cs.borderLeftWidth) || 0;
        const rr = parseFloat(cs.borderRightWidth) || 0;
        const one = raster(r, 3, (g) => {
            const m = Math.max(1, k);
            if (t) g.fillRect(r.left, r.top, r.width, Math.max(t, m));
            if (b) g.fillRect(r.left, r.bottom - Math.max(b, m), r.width, Math.max(b, m));
            if (l) g.fillRect(r.left, r.top, Math.max(l, m), r.height);
            if (rr) g.fillRect(r.right - Math.max(rr, m), r.top, Math.max(rr, m), r.height);
        });
        brackets.xs.push(...one.xs);
        brackets.ys.push(...one.ys);
    });
    const bracketReach = Math.hypot(markBox.width, markBox.height) / 2;
    parts.push({ part: PART.brackets, r: brackets, key: (x, y) => 1 - Math.hypot(x - mcx, y - mcy) / bracketReach });

    // The two text lines and the full progress line: from both ends inward.
    const fromEnds = (box: DOMRect) => (x: number) => 1 - Math.abs(x - (box.left + box.width / 2)) / Math.max(1, box.width / 2);
    const line = root.querySelector(".boot-line:not([role=alert])");
    if (line) {
        const box = line.getBoundingClientRect();
        parts.push({ part: PART.initializing, r: raster(box, 2, (g) => drawText(g, line)), key: fromEnds(box) });
    }
    const hint = root.querySelector(".boot-hint");
    if (hint) {
        const box = hint.getBoundingClientRect();
        parts.push({ part: PART.headphones, r: raster(box, 2, (g) => drawText(g, hint)), key: fromEnds(box) });
    }
    const bar = root.querySelector(".boot-progress");
    if (bar) {
        const box = bar.getBoundingClientRect();
        // At least a design pixel tall, so the line keeps enough points to read.
        const h = Math.max(box.height, k);
        parts.push({ part: PART.line, r: raster(box, 2, (g) => g.fillRect(box.left, box.top + box.height / 2 - h / 2, box.width, h)), key: fromEnds(box) });
    }

    let n = 0;
    for (const p of parts) n += p.r.xs.length;
    if (n === 0) return null;
    const pixels = new Float32Array(n * 4);
    let o = 0;
    for (const p of parts) {
        for (let i = 0; i < p.r.xs.length; i++) {
            const x = p.r.xs[i];
            const y = p.r.ys[i];
            pixels[o++] = toDesignX(x);
            pixels[o++] = toDesignY(y);
            pixels[o++] = p.part;
            pixels[o++] = Math.min(1, Math.max(0, p.key(x, y)));
        }
    }
    return {
        cx: toDesignX(mcx),
        cy: toDesignY(mcy),
        pixels,
        count: n,
        ink: { [PART.letters]: 1, [PART.brackets]: 0.95, [PART.initializing]: 0.9, [PART.headphones]: 0.55, [PART.line]: 1 },
        markWidth: markBox.width * scale,
        css: k,
    };
}
