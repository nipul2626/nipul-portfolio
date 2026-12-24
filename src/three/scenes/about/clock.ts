"use client";

import { useLayoutEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { ABOUT_MOTION } from "@/config/about";
import { reviewParams } from "@/three/scenes/arrival/review";
import { useExperience } from "@/state/experience";

/**
 * About's ambient clock (`aboutMotion.t`, seconds since About mounted). Every ambient layer (portrait breathing, nebula flow, stars,
 * debris, cracks) reads it, so they stay in step, and reduced motion is handled here once. It advances by the same capped step as
 * Arrival's `motion.t`, so a hidden tab (no frames) pauses it and it resumes from the same frame.
 */
export const aboutMotion = {
    t: 0,
    /** 1 = running, 0 = stopped; eased so that switching reduced motion never makes anything jump. */
    rate: 1,
    /** Review aid (?aboutTime=<seconds>): a frozen clock. Normal visitors never set it. */
    frozen: false,
    /** The last step the clock advanced by (s), for layers that integrate a rate (the planet's angle). */
    step: 0,
};

declare global {
    interface Window {
        /** Present only with ?aboutTime=<seconds> in a development or review build: sets the frozen About clock. */
        __aboutMotion?: { set: (seconds: number) => void };
    }
}

/** Mount once inside the About scene, before the layers that read the clock (priority -100, like Arrival's). */
export function AboutClock() {
    useLayoutEffect(() => {
        aboutMotion.t = 0;
        aboutMotion.rate = useExperience.getState().reducedMotion ? 0 : 1;
        aboutMotion.frozen = false;
        const query = reviewParams();
        const at = query?.get("aboutTime");
        if (at != null && Number.isFinite(Number(at))) {
            aboutMotion.t = Number(at);
            aboutMotion.frozen = true;
            window.__aboutMotion = { set: (seconds) => void (aboutMotion.t = seconds) };
        }
        return () => {
            delete window.__aboutMotion;
        };
    }, []);

    useFrame((_, delta) => {
        const target = useExperience.getState().reducedMotion ? 0 : 1;
        if (aboutMotion.rate !== target) {
            aboutMotion.rate += (target - aboutMotion.rate) * (1 - Math.exp(-Math.min(delta, 1) / ABOUT_MOTION.settle));
            if (Math.abs(target - aboutMotion.rate) < 1e-3) aboutMotion.rate = target;
        }
        aboutMotion.step = aboutMotion.frozen ? 0 : Math.min(delta, ABOUT_MOTION.maxStep) * aboutMotion.rate;
        aboutMotion.t += aboutMotion.step;
    }, -100);

    return null;
}

//hii