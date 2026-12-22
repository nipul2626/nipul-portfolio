"use client";

import { useMemo } from "react";
import { useExperience, type Quality } from "@/state/experience";

/**
 * About's own tier (4B-6, blueprint section 13). Phones (a touch screen whose shorter side is under 900 px) draw About at the low tier:
 * 70k portrait points with larger sprites, a third-resolution nebula and two ridge layers. Everything else follows the experience's
 * quality. The renderer's pixel ratio is not About's to change: touch devices already get the medium cap of 1.5.
 */
export function aboutTier(quality: Quality): Quality {
    if (typeof window === "undefined") return quality;
    const phone = matchMedia("(pointer: coarse)").matches && Math.min(window.screen.width, window.screen.height) < 900;
    return phone ? "low" : quality;
}

export function useAboutQuality(): Quality {
    const quality = useExperience((s) => s.quality);
    // About's world is drawn only in the browser (inside the canvas), so the tier is known on the first render: nothing is built twice.
    return useMemo(() => aboutTier(quality), [quality]);
}
