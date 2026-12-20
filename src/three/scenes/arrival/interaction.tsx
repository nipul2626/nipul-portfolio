"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CENTRE, DESIGN, INTERACTION, PXU } from "@/config/arrival";
import { DESIGN_ASPECT } from "@/config/chapters";
import { pointer, useExperience } from "@/state/experience";
import { astronautControl } from "./astronautMotion";

const DEG = Math.PI / 180;

/**
 * The cursor as the Arrival chapter's layers see it. Written once per frame by `CursorRig`, read by the layers that answer it.
 *  - `presence`: 0..1, eases in when a mouse or pen is over the page and out (slowly) when it leaves, so everything recovers calmly.
 *  - `sx`, `sy`: the smoothed cursor, -1..1 (y up). Zero for touch, for keyboard-only visitors and under reduced motion.
 *  - `x`, `y`: the cursor in design pixels of the reference frame, as seen on screen.
 *  - `camX`, `camY`: the camera's offset (world units), so layers can compare the cursor with where they appear on screen.
 */
export const cursorField = { presence: 0, sx: 0, sy: 0, x: CENTRE.x, y: CENTRE.y, camX: 0, camY: 0 };

/**
 * The part of the 1376 x 768 design frame that is on screen right now (design pixels): its centre and size. Written by `FramingRig`,
 * read by everything that converts between screen and design pixels (the cursor, particle sizes).
 */
export const framing = { cx: CENTRE.x, cy: CENTRE.y, wd: DESIGN.width as number, hd: DESIGN.height as number };

/**
 * Responsive framing for screens narrower than 16:9 and wider than about 2.33:1 (see `INTERACTION.framing`). It only sets a view window on the
 * existing camera, so the Phase 1 director still owns the camera, its position, its field of view and its transitions. Everything between
 * those limits (including the approved 1376 x 768 composition) is left exactly as it was.
 */
export function FramingRig() {
    const last = useRef({ w: 0, h: 0, fov: 0 });

    useFrame((state) => {
        const camera = state.camera as THREE.PerspectiveCamera;
        const w = state.size.width;
        const h = Math.max(1, state.size.height);
        const aspect = w / h;
        const fov = camera.fov;
        const tanFull = Math.tan((fov * DEG) / 2);

        const F = INTERACTION.framing;
        let hd: number;
        let cx: number = CENTRE.x;
        if (aspect >= DESIGN_ASPECT - 1e-3) {
            // The director fits the frame's height. Beyond about 2.33:1 the drawn area runs out at the sides, so crop top and bottom instead.
            hd = Math.min(DESIGN.height, F.drawnWidth / aspect);
        } else {
            // The director fits the frame's width, which on a narrow screen is a band; stay on the height instead and crop the sides.
            hd = Math.min(DESIGN.width / aspect, F.maxHeight);
            const pan = Math.min(1, Math.max(0, (F.panFrom - aspect) / F.panSpan));
            cx = CENTRE.x + (F.focusX - CENTRE.x) * pan;
        }
        const wd = hd * aspect;
        // Keep the window inside what is drawn (the picture plus its overscan).
        cx = Math.min(1582 - wd / 2, Math.max(-206 + wd / 2, cx));
        const zoom = tanFull / ((hd * PXU) / 2);

        const l = last.current;
        const identity = Math.abs(zoom - 1) < 1e-4 && Math.abs(cx - CENTRE.x) < 1e-3;
        if (identity) {
            if (camera.view?.enabled) {
                camera.clearViewOffset();
                camera.updateProjectionMatrix();
            }
            l.w = 0;
        } else if (l.w !== w || l.h !== h || Math.abs(l.fov - fov) > 1e-4 || framing.cx !== cx) {
            const fullW = w * zoom;
            const fullH = h * zoom;
            camera.setViewOffset(fullW, fullH, (fullW - w) / 2 + ((cx - CENTRE.x) / hd) * h, (fullH - h) / 2, w, h);
            l.w = w;
            l.h = h;
            l.fov = fov;
        }
        framing.cx = cx;
        framing.cy = CENTRE.y;
        framing.hd = hd;
        framing.wd = wd;
    }, -95);

    useEffect(
        () => () => {
            Object.assign(framing, { cx: CENTRE.x, cy: CENTRE.y, wd: DESIGN.width, hd: DESIGN.height });
        },
        [],
    );

    return null;
}

/** Mount once inside the Arrival scene. Updates `cursorField` and gives the astronaut its lean toward the cursor. */
export function CursorRig() {
    useFrame((state, delta) => {
        const dt = Math.min(delta, 0.1);
        const reduced = useExperience.getState().reducedMotion;
        const live = pointer.active && !reduced;
        const f = cursorField;

        f.presence += ((live ? 1 : 0) - f.presence) * (1 - Math.exp(-dt * (live ? INTERACTION.presence.in : INTERACTION.presence.out)));
        if (f.presence < 1e-3 && !live) f.presence = 0;

        // `pointer.x/y` already glide back to the centre when the cursor leaves the window (state/useEnvironment.ts).
        const k = 1 - Math.exp(-dt * INTERACTION.follow);
        f.sx += ((reduced ? 0 : pointer.x) - f.sx) * k;
        f.sy += ((reduced ? 0 : pointer.y) - f.sy) * k;
        if (Math.abs(f.sx) < 1e-4) f.sx = 0;
        if (Math.abs(f.sy) < 1e-4) f.sy = 0;

        // Whole-body lean (approved terms in MOTION.astronaut.cursor). Screen y is up in the cursor, down in the picture.
        astronautControl.mouseX = f.sx;
        astronautControl.mouseY = -f.sy;

        const camera = state.camera as THREE.PerspectiveCamera;
        f.x = framing.cx + (pointer.rawX * framing.wd) / 2;
        f.y = framing.cy - (pointer.rawY * framing.hd) / 2;
        f.camX = camera.position.x;
        f.camY = camera.position.y;
    }, -90);

    useEffect(
        () => () => {
            astronautControl.mouseX = 0;
            astronautControl.mouseY = 0;
            Object.assign(cursorField, { presence: 0, sx: 0, sy: 0, x: CENTRE.x, y: CENTRE.y, camX: 0, camY: 0 });
        },
        [],
    );

    return null;
}

/**
 * Deep-space parallax: the backdrop (planet, sunrise, nebula) and the stars move together, a few pixels with the cursor, while the camera
 * moves the near layers the other way. The effects drawn on the planet are composited inside its own shader, so they move with it.
 */
export function ParallaxLayer({ children }: { children: ReactNode }) {
    const group = useRef<THREE.Group>(null);
    useFrame(() => {
        const g = group.current;
        if (!g) return;
        const { x, y, depth } = INTERACTION.parallax;
        const unit = PXU * depth;
        g.position.set(cursorField.sx * x * unit, cursorField.sy * y * unit, 0);
    }, -80);
    return <group ref={group}>{children}</group>;
}
