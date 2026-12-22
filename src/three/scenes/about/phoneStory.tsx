"use client";

import type { RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";
import { ENVIRONMENT, PHONE_STORY, PORTRAIT } from "@/config/about";
import { PXU } from "@/config/arrival";
import { framing } from "@/three/scenes/arrival/interaction";

const smooth = (x: number) => {
    const t = Math.min(1, Math.max(0, x));
    return t * t * (3 - 2 * t);
};

/** The phone story's state, read by the portrait (its dimming). Desktop never scrolls, so everything stays at rest there. */
export const phoneStory = { dim: 1, rise: 0, floor: 0 };

/**
 * 4B-6, the phone story (blueprint section 13). On phones and portrait screens About's content scrolls in its own container over the
 * fixed canvas. As it scrolls, the portrait rises more slowly than the text (parallax) and dims a little, so the text that passes over
 * the face stays readable, and near the end of the content the ridges rise into view as its floor. The camera and its view window are
 * not touched: the layers' own groups move, each by design pixels at its own depth.
 */
export function PhoneStory({ portrait, ground }: { portrait: RefObject<THREE.Group | null>; ground: RefObject<THREE.Group | null> }) {
    useFrame((state) => {
        const el = document.querySelector<HTMLElement>(".hud-layer > .about-scroll");
        const H = Math.max(1, state.size.height);
        const top = el ? el.scrollTop : 0;
        const max = el ? Math.max(0, el.scrollHeight - el.clientHeight) : 0;
        // Design px per CSS px of the screen (the view window's height over the screen's).
        const k = framing.hd / H;
        const P = PHONE_STORY;
        phoneStory.rise = P.portraitRise * Math.min(top, P.riseUntil * H) * k;
        phoneStory.dim = 1 - P.dim * smooth(top / (P.dimUntil * H));
        phoneStory.floor = P.floorRise * H * k * smooth(max > 0 ? (top / max - P.floorFrom) / (1 - P.floorFrom) : 0);
        if (portrait.current) portrait.current.position.y = phoneStory.rise * PXU * PORTRAIT.depth;
        if (ground.current) ground.current.position.y = phoneStory.floor * PXU * ENVIRONMENT.depth.mid;
    }, -46);
    return null;
}
