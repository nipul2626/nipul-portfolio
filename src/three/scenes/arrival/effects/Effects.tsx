"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ASSETS, DESIGN, EFFECTS } from "@/config/arrival";
import { useExperience, type Quality } from "@/state/experience";
import { motion } from "../motion";
import { cursorField } from "../interaction";
import { reviewParams } from "../review";
import { fxBus } from "./fxBus";
import { EffectsRig } from "./fxRig";

declare global {
    interface Window {
        /** Present only in review builds (see review.ts): lets a test read and set the effect resolution. */
        __arrivalFx?: { scale: () => number; setScale: (s: number) => void; ready: () => boolean; memory: () => { textures: number; geometries: number; programs: number } };
    }
}

/**
 * Milestone 2D: the approved Round 6.3 cosmic effects.
 *
 * This component draws nothing into the scene itself (apart from the four small lamp halos over the astronaut). Each frame, before R3F renders,
 * it redraws a few off-screen textures (plasma nebula and strands, travelling pulses and knots, sunrise glow, blue-white terrain luminescence and
 * haze, bloom); the planet backdrop and the terrain shader then add them to their own pictures (fxBus.ts). A non-positive useFrame priority leaves
 * R3F's own rendering alone, and while the shared clock stands still (reduced motion, frozen review clock) nothing is redrawn at all.
 */
export function Effects() {
    const gl = useThree((s) => s.gl);
    const get = useThree((s) => s.get);
    const quality = useExperience((s) => s.quality);
    const [colour, depth] = useLoader(THREE.TextureLoader, [ASSETS.terrain.colour, ASSETS.terrain.depth]);
    const stars = useLoader(THREE.FileLoader, ASSETS.stars) as string;
    const failed = useRef(false);

    // The rig is built and disposed by the same effect, so the two always pair up. (It used to be built in a useMemo and disposed by an
    // effect cleanup: React Strict Mode in development replays effects once on mount, which disposed the memoised rig and left the
    // nebula and its strands blank in `npm run dev`. Production builds were not affected.) Nothing about what the rig draws has changed.
    const [rig, setRig] = useState<EffectsRig | null>(null);
    useEffect(() => {
        const r = buildRig();
        setRig(r);
        return () => {
            r?.dispose();
            fxBus.on.value = 0;
            delete window.__arrivalFx;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gl, colour, depth, stars, quality]);

    function buildRig(): EffectsRig | null {
        const review = reviewParams();
        if (review?.get("fx") === "0") return null;
        // The effects accumulate light in half-float textures; a device that cannot render to them keeps the plain (2C) picture.
        if (!(gl.extensions.has("EXT_color_buffer_float") || gl.extensions.has("EXT_color_buffer_half_float"))) {
            console.warn("[arrival] Cosmic effects are off: this device cannot render to floating-point textures.");
            return null;
        }
        // Screen pixels per design pixel (the camera frames 768 design pixels over the full height). The canvas may not have been measured yet,
        // so this uses the window; it only matters on small screens, where drawing the effects finer than the screen shows them is wasted work.
        const { size } = get();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const density = (Math.max(size.height, window.innerHeight) * dpr) / DESIGN.height;
        let tune: Partial<typeof EFFECTS.tune> | undefined;
        try {
            const raw = review?.get("fxTune");
            if (raw) tune = JSON.parse(raw) as Partial<typeof EFFECTS.tune>;
        } catch {
            tune = undefined;
        }
        const tier = (review?.get("fxTier") as Quality | null) ?? quality;
        try {
            const r = new EffectsRig({ gl, colour, depth, stars, tier: tier in EFFECTS.tiers ? tier : quality, density, tune });
            const forced = Number(review?.get("fxScale"));
            if (forced > 0) r.setScale(forced);
            if (review) {
                window.__arrivalFx = {
                    scale: () => r.currentScale,
                    setScale: (v) => r.setScale(v),
                    ready: () => r.ready,
                    memory: () => ({ textures: gl.info.memory.textures, geometries: gl.info.memory.geometries, programs: gl.info.programs?.length ?? 0 }),
                };
            }
            return r;
        } catch (e) {
            console.error("[arrival] Cosmic effects could not start; showing the plain picture.", e);
            return null;
        }
    }

    const adapt = useMemo(() => reviewParams()?.get("fxAdapt") !== "0", []);

    useFrame((_, delta) => {
        if (!rig || failed.current) return;
        try {
            // The nebula answers the cursor (and only the nebula: nothing in the picture moves with it). Zero under reduced motion.
            rig.setCursor(cursorField.x, cursorField.y, useExperience.getState().reducedMotion ? 0 : cursorField.presence, delta);
            rig.update(motion.t + EFFECTS.timeOffset);
            if (fxBus.on.value < 0.5 && rig.ready) fxBus.on.value = 1;
            if (adapt && !motion.frozen && motion.rate > 0.5) rig.watch(delta);
            rig.updateLamps();
        } catch (e) {
            failed.current = true;
            fxBus.on.value = 0;
            rig.lampMesh.visible = false;
            console.error("[arrival] Cosmic effects stopped after an error; showing the plain picture.", e);
        }
    }, -60);

    return rig ? <primitive object={rig.lampMesh} /> : null;
}

//hii