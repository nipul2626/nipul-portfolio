"use client";

import { addAfterEffect } from "@react-three/fiber";
import { PANEL_IN, PANEL_OUT } from "@/config/about";
import { aboutTransition } from "@/three/scenes/about/transition/clock";

/**
 * The About panel on the transition clock (blueprint section 10). Each block has a Web Animation created paused; after every rendered
 * frame its `currentTime` is set from the transition clock. The CSS never runs its own timer, so the 3D and the text cannot drift apart:
 * when the transition pauses (a hidden tab), the panel pauses; at the end the animations are removed and the blocks rest in their
 * natural styles. Only `transform` and `opacity` change, so nothing touches layout.
 */

type Mode = "in" | "out" | "fade-in" | "fade-out";

const u = (n: number) => `calc(${n} * var(--u))`;

function build(root: HTMLElement, mode: Mode): Animation[] {
    const blocks = (name: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-panel-block="${name}"]`));
    if (mode === "in") {
        return PANEL_IN.flatMap((b) =>
            blocks(b.block).map((el) =>
                el.animate(
                    [
                        { opacity: 0, transform: `translate(${u(b.x)}, ${u(b.y)})` },
                        { opacity: 1, transform: "translate(0, 0)" },
                    ],
                    { delay: b.start * 1000, duration: b.duration * 1000, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)", fill: "both" },
                ),
            ),
        );
    }
    if (mode === "out") {
        return [
            root.animate(
                [
                    { opacity: 1, transform: "translate(0, 0)" },
                    { opacity: 0, transform: `translate(0, ${u(PANEL_OUT.y)})` },
                ],
                { duration: PANEL_OUT.duration * 1000, easing: "ease-in", fill: "both" },
            ),
        ];
    }
    // Reduced motion: the panel only fades, over the whole cross-fade.
    return [root.animate(mode === "fade-in" ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: 1, fill: "both" })];
}

/** Drives one panel element. Returns a cleanup. */
export function attachPanelTimeline(root: HTMLElement): () => void {
    let mode: Mode | null = null;
    let animations: Animation[] = [];

    const clear = () => {
        for (const a of animations) a.cancel();
        animations = [];
        mode = null;
    };

    const sync = () => {
        const { direction, other, elapsed, duration, reduced } = aboutTransition();
        // S5: to Skills the words come apart where they stand (three/scenes/about/collapse/PanelMatter.tsx); back from it they fade in.
        const plain = reduced || (direction === "in" && other !== "arrival");
        const next: Mode | null =
            direction === "in" ? (plain ? "fade-in" : "in") : direction === "out" && (reduced || other !== "skills") ? (plain ? "fade-out" : "out") : null;
        if (next !== mode) {
            clear();
            if (next) {
                animations = build(root, next);
                for (const a of animations) a.pause();
                mode = next;
            }
        }
        if (!mode) return;
        // Reduced motion: the fade's own length is 1 ms per unit of progress, so it spans the whole cross-fade at any duration.
        const time = mode === "fade-in" || mode === "fade-out" ? (duration > 0 ? Math.min(1, elapsed / duration) : 1) : elapsed * 1000;
        for (const a of animations) a.currentTime = time;
        root.dataset.panelTime = String(time);
    };

    // A panel that mounts with no transition running (no WebGL, or a direct state change) shows its end state at once.
    sync();
    const stop = addAfterEffect(sync);
    return () => {
        stop();
        clear();
    };
}
