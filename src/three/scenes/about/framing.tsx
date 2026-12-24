"use client";

import { useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ABOUT_FRAMING } from "@/config/about";
import { CENTRE, DESIGN, INTERACTION, PXU } from "@/config/arrival";
import { DESIGN_ASPECT } from "@/config/chapters";
import { transition, useExperience } from "@/state/experience";
import { framing } from "@/three/scenes/arrival/interaction";

const DEG = Math.PI / 180;

interface Window2 {
    hd: number;
    cx: number;
    cy: number;
}

/** The view window Arrival's FramingRig uses (same rules, same numbers), so About can start from exactly Arrival's frame. */
function arrivalWindow(aspect: number): Window2 {
    const F = INTERACTION.framing;
    let hd: number;
    let cx: number = CENTRE.x;
    if (aspect >= DESIGN_ASPECT - 1e-3) {
        hd = Math.min(DESIGN.height, F.drawnWidth / aspect);
    } else {
        hd = Math.min(DESIGN.width / aspect, F.maxHeight);
        const pan = Math.min(1, Math.max(0, (F.panFrom - aspect) / F.panSpan));
        cx = CENTRE.x + (F.focusX - CENTRE.x) * pan;
    }
    const wd = hd * aspect;
    cx = Math.min(1582 - wd / 2, Math.max(-206 + wd / 2, cx));
    return { hd, cx, cy: CENTRE.y };
}

/**
 * About's window: identical to Arrival's on desktop (the approved 16:9 composition and its crops). On screens narrower than 16:9 it pans
 * toward the portrait instead of the astronaut, and lowers the window, so on a phone the portrait is the hero of the top of the screen
 * (blueprint section 13; the scroll-linked pan of the phone story is milestone 4B-6).
 */
function aboutWindow(aspect: number): Window2 {
    const w = arrivalWindow(aspect);
    if (aspect >= DESIGN_ASPECT - 1e-3) return w;
    const F = INTERACTION.framing;
    const pan = Math.min(1, Math.max(0, (F.panFrom - aspect) / F.panSpan));
    const wd = w.hd * aspect;
    const cx = Math.min(1582 - wd / 2, Math.max(-206 + wd / 2, CENTRE.x + (ABOUT_FRAMING.focusX - CENTRE.x) * pan));
    const top = -92 + w.hd / 2;
    const bottom = 922 - w.hd / 2;
    const cy = Math.min(bottom, Math.max(top, CENTRE.y + (ABOUT_FRAMING.focusY - CENTRE.y) * pan));
    return { hd: w.hd, cx, cy };
}

/**
 * About's framing (priority -94, just after Arrival's FramingRig at -95). It only sets the camera's view window; the director still owns
 * the camera, its position and its field of view (ARRIVAL_CAMERA, never changed). During Arrival to About it moves from Arrival's
 * window to About's on the transition's eased progress, and back the other way; on desktop both windows are the same, so nothing moves.
 */
export const aboutView = {
    /**
     * Set by the storyboard during a transition (4B-6): the weight of About's window, 0 or 1. The copies of Arrival are fixed to the
     * screen, so on phones (where the two windows differ) Arrival is drawn and copied in its own window and About's world in its own,
     * with no slide between them. Null: the eased transition progress (reduced motion's cross-fade), or 1 at rest.
     */
    k: null as number | null,
};

/** Sets the camera's view window for About (the weight from aboutView, else from the transition), and publishes it in `framing`. */
export function frameAbout(camera: THREE.PerspectiveCamera, width: number, height: number) {
    const w = width;
    const h = Math.max(1, height);
    const aspect = w / h;
    const { from, to } = useExperience.getState();
    // Weight of About's window: 1 while About is shown, the eased progress while it comes in, falling while it leaves.
    const k = aboutView.k ?? (from === to ? 1 : to === "about" ? transition.progress : 1 - transition.progress);
    const a = arrivalWindow(aspect);
    const b = aboutWindow(aspect);
    const hd = a.hd + (b.hd - a.hd) * k;
    const cx = a.cx + (b.cx - a.cx) * k;
    const cy = a.cy + (b.cy - a.cy) * k;

    const tanFull = Math.tan((camera.fov * DEG) / 2);
    const zoom = tanFull / ((hd * PXU) / 2);
    const identity = Math.abs(zoom - 1) < 1e-4 && Math.abs(cx - CENTRE.x) < 1e-3 && Math.abs(cy - CENTRE.y) < 1e-3;
    if (identity) {
        if (camera.view?.enabled) {
            camera.clearViewOffset();
            camera.updateProjectionMatrix();
        }
    } else {
        // Every time, not only on a change: while Arrival is mounted (during a transition) its FramingRig sets its own window just before
        // this, so a window that only changes here would otherwise be overwritten on every frame it stays the same.
        const fullW = w * zoom;
        const fullH = h * zoom;
        camera.setViewOffset(fullW, fullH, (fullW - w) / 2 + ((cx - CENTRE.x) / hd) * h, (fullH - h) / 2 + ((cy - CENTRE.y) / hd) * h, w, h);
    }
    framing.cx = cx;
    framing.cy = cy;
    framing.hd = hd;
    framing.wd = hd * aspect;
}

export function AboutFraming() {
    useFrame((state) => frameAbout(state.camera as THREE.PerspectiveCamera, state.size.width, state.size.height), -94);

    // On leaving, make Arrival's FramingRig re-apply its own window on its next frame (its change check reads framing.cx).
    useEffect(
        () => () => {
            aboutView.k = null;
            framing.cx = Number.NaN;
        },
        [],
    );

    return null;
}


//hiii