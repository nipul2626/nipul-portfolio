"use client";

import { useFrame } from "@react-three/fiber";
import { CURSOR } from "@/config/about";
import { pointer, useExperience } from "@/state/experience";
import { framing } from "@/three/scenes/arrival/interaction";
import { collapseUniforms } from "./collapse/dissolve";

/**
 * About's one reading of the cursor (refinement 4B-R1/R2). The global `pointer` (state/useEnvironment.ts, which ignores touch) is mapped once
 * a frame into design px through the view window About is drawn in (`framing`, set by AboutFraming at -94), so the portrait and the nebula
 * use the same screen-to-scene transform and no second listener exists. Nothing here moves the camera or any layer: the world stays still,
 * only the matter answers locally.
 *
 * `on` eases between 0 and 1: 1 while a real cursor is over the page with About at rest; 0 under reduced motion, for touch, during a
 * transition or the collapse, and when the cursor leaves the window. Consumers scale their forces by it, so effects build and let go smoothly.
 */
export const aboutCursor = {
    /** Design px (y down), in the frame the camera sees now. */
    x: 0,
    y: 0,
    /** Eased presence 0..1. */
    on: 0,
    /** Smoothed cursor speed, design px per second. */
    speed: 0,
    /** Whether the cursor should act at all this frame (before easing). */
    live: false,
};

export function AboutCursor() {
    useFrame((_, delta) => {
        const { reducedMotion, from, to } = useExperience.getState();
        const dt = Math.min(Math.max(delta, 0), 0.1);
        const live = pointer.active && !reducedMotion && from === "about" && to === "about" && collapseUniforms.uCT.value < 0;
        const x = framing.cx + (pointer.rawX * framing.wd) / 2;
        const y = framing.cy - (pointer.rawY * framing.hd) / 2;
        const c = aboutCursor;
        if (Number.isFinite(x) && Number.isFinite(y)) {
            if (dt > 0 && c.live) {
                const v = Math.hypot(x - c.x, y - c.y) / dt;
                c.speed += (Math.min(v, 4000) - c.speed) * (1 - Math.exp(-dt * CURSOR.speedEase));
            }
            c.x = x;
            c.y = y;
        }
        if (!live) c.speed *= Math.exp(-dt * CURSOR.speedEase);
        c.on += ((live ? 1 : 0) - c.on) * (1 - Math.exp(-dt * (live ? CURSOR.easeIn : CURSOR.easeOut)));
        if (!live && c.on < 1e-3) c.on = 0;
        c.live = live;
    }, -93);
    return null;
}


//hii