/**
 * 4C: the glyph shapes of the page's own text, as pixels. Each character of an element is drawn into a 2D canvas at the place the page
 * lays it out (its own font, size, weight, case and colour, at its Range rectangle), and the drawn pixels are read back. So the text
 * matter leaves the real Arrival letters and lands on the real About letters, at any window size and in either layout. Read once, when
 * the transition starts. Positions are CSS px relative to the page's canvas element.
 */

export interface GlyphSet {
    /** x, y (CSS px from the canvas's top-left) of every lit pixel. */
    x: Float32Array;
    y: Float32Array;
    /** The text's colour there, 0..1. */
    r: Float32Array;
    g: Float32Array;
    b: Float32Array;
    /** Index of the element list entry the pixel belongs to. */
    block: Uint8Array;
    count: number;
    /** The pixels' bounding box (CSS px). */
    box: { x0: number; y0: number; x1: number; y1: number };
}

function parseColour(css: string): [number, number, number] {
    const m = css.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/);
    return m ? [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255] : [1, 1, 1];
}

function fontOf(style: CSSStyleDeclaration) {
    return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

/**
 * The lit pixels of every character in `groups` (each group: the elements of one block), relative to `origin`. Pixels outside
 * `clip` (the visible window) are left out. At most `limit` pixels a block (a random even subset beyond that).
 */
export function readGlyphs(groups: Element[][], origin: DOMRect, clip: DOMRect, limit = 400_000): GlyphSet {
    const xs: number[] = [];
    const ys: number[] = [];
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    const blocks: number[] = [];
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return pack();
    const range = document.createRange();

    groups.forEach((elements, block) => {
        // Every character's rectangle and how to draw it.
        const chars: { ch: string; left: number; top: number; height: number; font: string; colour: [number, number, number] }[] = [];
        let x0 = Infinity;
        let y0 = Infinity;
        let x1 = -Infinity;
        let y1 = -Infinity;
        for (const el of elements) {
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                const text = node.textContent ?? "";
                const parent = node.parentElement;
                if (!parent || !text.trim()) continue;
                const style = getComputedStyle(parent);
                if (style.visibility === "hidden" || style.display === "none") continue;
                const upper = style.textTransform === "uppercase";
                const font = fontOf(style);
                const colour = parseColour(style.color);
                for (let i = 0; i < text.length; i++) {
                    const ch = text[i];
                    if (!ch.trim()) continue;
                    range.setStart(node, i);
                    range.setEnd(node, i + 1);
                    const r = range.getBoundingClientRect();
                    if (r.width < 0.5 || r.height < 0.5) continue;
                    chars.push({ ch: upper ? ch.toUpperCase() : ch, left: r.left, top: r.top, height: r.height, font, colour });
                    x0 = Math.min(x0, r.left);
                    y0 = Math.min(y0, r.top);
                    x1 = Math.max(x1, r.right);
                    y1 = Math.max(y1, r.bottom);
                }
            }
        }
        if (!chars.length) return;
        // Draw this block alone, in a canvas just big enough, then read its pixels.
        const pad = 4;
        const w = Math.min(4096, Math.ceil(x1 - x0) + pad * 2);
        const h = Math.min(4096, Math.ceil(y1 - y0) + pad * 2);
        canvas.width = w;
        canvas.height = h;
        ctx.clearRect(0, 0, w, h);
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = "#fff";
        for (const c of chars) {
            ctx.font = c.font;
            const m = ctx.measureText(c.ch);
            const asc = m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || c.height * 0.8;
            const desc = m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || c.height * 0.2;
            const baseline = c.top + (c.height - (asc + desc)) / 2 + asc;
            ctx.fillText(c.ch, c.left - x0 + pad, baseline - y0 + pad);
        }
        const data = ctx.getImageData(0, 0, w, h).data;
        const lit: number[] = [];
        for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] >= 110) lit.push(i);
        let keep = lit;
        if (lit.length > limit) {
            keep = [];
            const step = lit.length / limit;
            for (let i = 0; i < limit; i++) keep.push(lit[Math.floor(i * step)]);
        }
        // One colour for the block when its characters share one (the usual case); otherwise each pixel takes its character's.
        const single = chars.every((c) => c.colour.join() === chars[0].colour.join());
        for (const id of keep) {
            const gx = id % w;
            const gy = Math.floor(id / w);
            // a fixed sub-pixel offset per pixel (deterministic), so the grains do not sit on a visible grid
            const jx = ((gx * 0.6180339 + gy * 0.4142135) % 1) * 0.8 + 0.1;
            const jy = ((gx * 0.7320508 + gy * 0.2360679) % 1) * 0.8 + 0.1;
            const px = gx - pad + x0 + jx;
            const py = gy - pad + y0 + jy;
            if (px < clip.left || py < clip.top || px > clip.right || py > clip.bottom) continue;
            let colour = chars[0].colour;
            if (!single) {
                for (const c of chars) if (c.left <= px + 0.5 && py >= c.top - 2 && py <= c.top + c.height + 2) colour = c.colour;
            }
            xs.push(px - origin.left);
            ys.push(py - origin.top);
            rs.push(colour[0]);
            gs.push(colour[1]);
            bs.push(colour[2]);
            blocks.push(block);
            box.x0 = Math.min(box.x0, px - origin.left);
            box.y0 = Math.min(box.y0, py - origin.top);
            box.x1 = Math.max(box.x1, px - origin.left);
            box.y1 = Math.max(box.y1, py - origin.top);
        }
    });
    range.detach();
    canvas.width = canvas.height = 0;
    return pack();

    function pack(): GlyphSet {
        return {
            x: Float32Array.from(xs),
            y: Float32Array.from(ys),
            r: Float32Array.from(rs),
            g: Float32Array.from(gs),
            b: Float32Array.from(bs),
            block: Uint8Array.from(blocks),
            count: xs.length,
            box,
        };
    }
}
