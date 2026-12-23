import { DESIGN } from "@/config/arrival";
import { ORBITS, SKILLS, type SkillsMode } from "@/config/skills";

/**
 * Skills: how the world sits on the screen. The world itself is always the same size in design px, so the hole's shared state never
 * depends on the window; each composition only chooses where the hole goes and how many CSS px one design px is.
 */
export interface SkillsLayout {
    mode: SkillsMode;
    /** Window (CSS px). */
    w: number;
    h: number;
    /** CSS px per design px. */
    s: number;
    /** The hole's centre (CSS px). */
    hx: number;
    hy: number;
    /** The orbits' outer half height (design px), for the interface's own spacing. */
    reach: number;
    /** The names are set inside the bodies (true), or under them where the bodies are too small for that. */
    named: boolean;
}

export function skillsLayout(w: number, h: number): SkillsLayout {
    const aspect = w / Math.max(1, h);
    const H = SKILLS.hole;
    if (aspect < 1) {
        // Portrait: the system fits the width, below the heading; the field picker and the panel follow under it.
        const short = h < 720;
        const s = Math.min(w / 780, (h * (short ? 0.4 : 0.46)) / 660);
        const top = short ? 112 : Math.max(124, h * 0.155);
        const reach = ORBITS.stacked.main.ry + ORBITS.stacked.main.size + 34;
        return { mode: "stacked", w, h, s, hx: w / 2, hy: top + reach * s, reach, named: false };
    }
    if (aspect < 1.5 || w < 1000 || h <= 520) {
        // The system takes the left, everything to read stands in one column on the right.
        const column = splitColumn(w);
        const area = w - column;
        const s = Math.min(area / 812, (h - 64) / 668);
        return { mode: "split", w, h, s, hx: area / 2, hy: 58 + (h - 58) / 2, reach: 332, named: s >= 0.72 };
    }
    const s = Math.min(w / DESIGN.width, h / DESIGN.height);
    return { mode: "wide", w, h, s, hx: w / 2 + (H.x - DESIGN.width / 2) * s, hy: h / 2 + (H.y - DESIGN.height / 2) * s, reach: 320, named: s >= 0.72 };
}

/** Width of the reading column in the split composition (CSS px). */
export function splitColumn(w: number) {
    return Math.round(Math.min(420, Math.max(300, w * 0.34)));
}
