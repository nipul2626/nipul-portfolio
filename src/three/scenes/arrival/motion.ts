"use client";

import { useLayoutEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { MOTION } from "@/config/arrival";
import { useExperience } from "@/state/experience";
import { reviewParams } from "./review";

/**
 * The Arrival chapter's shared animation clock. Every animated layer reads `motion.t` (seconds since the chapter was entered),
 * so all of them stay in step, and reduced motion is handled in exactly one place.
 */
export const motion = {
    t: 0,
    /** 1 = running, 0 = stopped; eased so that switching reduced motion never makes anything jump. */
    rate: 1,
    /** Review aids (query string): a frozen clock, a faster clock, a forced band count. Normal visitors never set them. */
    frozen: false,
    speed: 1,
    bands: 0,
    /** Review aid: leave the planet picture as it is while the clock moves (so star and rock frames can be captured quickly). */
    holdPlanet: false,
};

/** True while `motion.frozen` was set by the Phase 3 opening's clock hold (and not by a review aid). */
let heldByOpening = false;

const TAU = Math.PI * 2;

export type Wave = readonly (readonly [number, number])[];

/** Sum of amplitude * sin(2 pi t / period); zero at t = 0. */
export function wave(t: number, terms: Wave): number {
    let v = 0;
    for (const [amplitude, period] of terms) v += amplitude * Math.sin((TAU * t) / period);
    return v;
}

declare global {
    interface Window {
        /** Present only when the page was opened with ?motionTime=<seconds>: sets the frozen clock so a frame can be captured at a chosen time. */
        __arrivalMotion?: { set: (seconds: number, planet?: boolean) => void };
    }
}

/** Mount once inside the Arrival scene, before the layers that read the clock. */
export function MotionClock() {
    useLayoutEffect(() => {
        // Each visit starts from the approved picture. The layers draw their first frame after this runs.
        motion.t = 0;
        motion.rate = useExperience.getState().reducedMotion ? 0 : 1;
        motion.frozen = false;
        heldByOpening = false; // nothing is frozen now, so no hold freeze is pending; the next frame re-applies the hold if it is still on
        motion.speed = 1;
        motion.bands = 0;
        motion.holdPlanet = false;

        // Review aids exist only in development builds (or a build made with NEXT_PUBLIC_ARRIVAL_REVIEW=1).
        const query = reviewParams();
        if (query) {
            const at = query.get("motionTime");
            if (at !== null && Number.isFinite(Number(at))) {
                motion.t = Number(at);
                motion.frozen = true;
                motion.rate = 1;
                window.__arrivalMotion = {
                    set: (seconds, planet = true) => {
                        motion.holdPlanet = !planet;
                        motion.t = seconds;
                    },
                };
            }
            const speed = Number(query.get("motionSpeed"));
            if (speed > 0 && Number.isFinite(speed)) motion.speed = Math.min(speed, 600);
            const bands = Number(query.get("planetBands"));
            if (bands >= 1 && Number.isFinite(bands)) motion.bands = Math.min(Math.floor(bands), 64);
        }
        return () => {
            delete window.__arrivalMotion;
        };
    }, []);

    // Before everything else that reads the clock; a negative priority leaves R3F's own rendering alone.
    useFrame((_, delta) => {
        const step = Math.min(delta, MOTION.maxStep);
        const target = useExperience.getState().reducedMotion ? 0 : 1;
        if (motion.rate !== target) {
            // Eased in real time (not in the clamped clock step), so a slow frame rate does not stretch the stop.
            motion.rate += (target - motion.rate) * (1 - Math.exp(-Math.min(delta, 1) / MOTION.settle));
            if (Math.abs(target - motion.rate) < 1e-3) motion.rate = target;
        }
        // Phase 3: while the opening holds the clock (store `clockHold`), stay at the approved first picture. Only a freeze this hold made
        // itself is ever lifted, so a review freeze (?motionTime) is never undone.
        const hold = useExperience.getState().clockHold;
        if (hold && !motion.frozen) {
            motion.frozen = true;
            heldByOpening = true;
        } else if (!hold && heldByOpening) {
            motion.frozen = false;
            heldByOpening = false;
        }
        if (!motion.frozen) motion.t += step * motion.rate * motion.speed;
    }, -100);

    return null;
}
