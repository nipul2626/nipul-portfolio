"use client";

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ABOUT_PLANET, PLANET_RATE, STORY, TRANSITION_SECONDS } from "@/config/about";
import { fxBus } from "@/three/scenes/arrival/effects/fxBus";
import { framing } from "@/three/scenes/arrival/interaction";
import { chapterGroups } from "@/three/chapterGroups";
import { groundState } from "../env/Ground";
import { planetState, syncPlanetToArrival } from "../env/AboutPlanet";
import { skyState } from "../env/Sky";
import { nebulaState } from "../nebula/Nebula";
import { portraitState } from "../portrait/PortraitField";
import { reviewParams } from "@/three/scenes/arrival/review";
import { aboutTransition } from "./clock";
import { createArrivalCopies, type ArrivalCopies, type CopyKind } from "./copies";
import { aboutView, frameAbout } from "../framing";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
    const t = clamp01(x);
    return t * t * (3 - 2 * t);
};
const win = (t: number, [a, b]: readonly [number, number] | readonly number[]) => smooth((t - a) / (b - a));
const lerp = THREE.MathUtils.lerp;

/** The planet's rate on the storyboard clock (PLANET_RATE keys, smooth between them). */
function planetRate(t: number) {
    const k = PLANET_RATE.keys;
    if (t <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
        if (t <= k[i][0]) return lerp(k[i - 1][1], k[i][1], smooth((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
    }
    return PLANET_RATE.settled;
}

/** Shared with the portrait (its matter starts from these copies) and the tests. */
export const story = {
    copies: null as ArrivalCopies | null,
    /** "hold" (waiting for About), "capture", "play", "live" (handing over to Arrival), "rest". */
    phase: "rest" as "hold" | "capture" | "play" | "live" | "rest",
    /** The storyboard's own time (forward seconds; going back it runs from 1.8 to 0). */
    tau: 99,
};

/**
 * Everything one storyboard time shows (forward seconds, 0..1.8; past the end = About at rest). The same function plays About to Arrival
 * backward, so the two directions are the same story.
 */
function applyStory(tau: number, copies: ArrivalCopies, has: boolean, out: boolean) {
    const z = 1 - Math.pow(1 - clamp01(tau / STORY.zoomEnd), 3);
    const Z = STORY.zoom;
    const A = STORY.astronaut;
    const N = STORY.nebula;
    const T = STORY.terrain;
    const ast = win(tau, [A.from, A.to]);
    const terrOut = win(tau, T.fade);
    const show = has ? 1 : 0;

    const bu = copies.behindUniforms;
    bu.uZoom.value = lerp(1, Z.back, z);
    (bu.uGlobe.value as THREE.Vector4).w = has ? win(tau, STORY.globeCut) : 1;
    (copies.frontUniforms.uRest.value as THREE.Vector2).set(bu.uZoom.value, bu.uAlpha.value);
    bu.uAlpha.value = show * (1 - win(tau, STORY.back.fade));
    const fu = copies.frontUniforms;
    (fu.uTerrain.value as THREE.Vector4).set(lerp(1, Z.terrain, z), T.sink * win(tau, [0, STORY.zoomEnd]), T.warm * win(tau, [0.3, 1.4]), show * (1 - terrOut));
    (fu.uAstronaut.value as THREE.Vector4).set(lerp(1, Z.astronaut, z), A.rise * ast, A.blur * ast, show * (1 - ast));
    (fu.uNebula.value as THREE.Vector4).set(lerp(1, Z.nebula, z), N.turn * win(tau, [N.from, N.to]), 0, show * (1 - win(tau, N.fade)));
    copies.behind.visible = bu.uAlpha.value > 0.001;
    copies.front.visible = show > 0 && tau < STORY.zoomEnd;

    skyState.opacity = win(tau, STORY.sky);
    nebulaState.opacity = win(tau, N.aboutIn);
    const g = win(tau, STORY.ground.in);
    groundState.rise = STORY.ground.rise * (1 - g);
    groundState.opacity = g;

    const p = win(tau, STORY.planet.glide);
    // It starts where the copy shows Arrival's globe on the screen: the copies are fixed to the screen, and on phones About's window is
    // not the one they were taken in (on desktop this is Arrival's globe exactly).
    const cap = copies.uniforms.uCap.value as THREE.Vector4;
    const now = copies.behindUniforms.uFrame.value as THREE.Vector4;
    const k = now.w / cap.w;
    const a = ABOUT_PLANET.arrival;
    const from = { x: now.x + (a.x - cap.x) * k, y: now.y + (a.y - cap.y) * k, r: a.r * k };
    const to = ABOUT_PLANET.about;
    planetState.x = lerp(from.x, to.x, p);
    planetState.y = lerp(from.y, to.y, p);
    planetState.r = lerp(from.r, to.r, p);
    planetState.grade = win(tau, STORY.planet.grade);
    // The About planet cross-fades with the copy of Arrival's (the same globe, drawn by the same shader without Arrival's composite).
    planetState.opacity = has ? win(tau, STORY.planetIn) : 1;

    portraitState.formT = tau;
    portraitState.fade = 1;
    portraitState.formed = win(tau, [0.8, 1.8]);
}

function applyRest() {
    skyState.opacity = 1;
    nebulaState.opacity = 1;
    groundState.rise = 0;
    groundState.opacity = 1;
    planetState.x = ABOUT_PLANET.about.x;
    planetState.y = ABOUT_PLANET.about.y;
    planetState.r = ABOUT_PLANET.about.r;
    planetState.grade = 1;
    planetState.opacity = 1;
    planetState.driven = false;
    portraitState.formT = 99;
    portraitState.fade = 1;
    portraitState.formed = 1;
}

/**
 * 4B-4: the storyboard between Arrival and About (blueprint section 7). It runs on the transition clock the SceneDirector advances (each
 * frame's step capped), so the panel and every layer read the same time. Arrival is shown or hidden only as a whole (its group), for the
 * frames its picture is copied; nothing of Arrival's own is changed.
 */
export function Storyboard() {
    const gl = useThree((s) => s.gl);
    const copies = useMemo(() => createArrivalCopies(), []);
    const frame = useMemo(() => new THREE.Vector4(), []);
    const run = useMemo(
        () => ({ key: "", step: -1, frames: 0, waited: 0, captured: false, attached: null as THREE.Group | null, aboutProbe: null as THREE.Group | null }),
        [],
    );

    useEffect(() => {
        story.copies = copies;
        return () => {
            story.copies = null;
            story.phase = "rest";
            story.tau = 99;
            const arrival = chapterGroups.arrival;
            if (arrival) arrival.visible = true;
            run.attached?.remove(...copies.arrivalParts);
            run.aboutProbe?.remove(copies.aboutProbe);
            copies.dispose();
        };
    }, [copies, run]);

    useFrame((state, delta) => {
        const about = chapterGroups.about;
        const arrival = chapterGroups.arrival;
        const { direction, elapsed, duration, reduced } = aboutTransition();
        frame.set(framing.cx, framing.cy, framing.wd, framing.hd);
        const remade = copies.resize(gl, frame);
        // The window this frame is drawn in (4B-6): Arrival's while Arrival is drawn (held, copied or handed back to), About's while
        // About's world plays. Only phones see a difference; on desktop both windows are Arrival's.
        const view = (k: number | null, copying?: CopyKind | null) => {
            if (aboutView.k === k) return;
            aboutView.k = k;
            frameAbout(state.camera as THREE.PerspectiveCamera, state.size.width, state.size.height);
            frame.set(framing.cx, framing.cy, framing.wd, framing.hd);
            copies.resize(gl, frame);
            if (copying && copying !== "about") copies.recordView(frame);
        };
        const key = direction ? `${direction}:${duration}` : "";
        if (key !== run.key) {
            run.key = key;
            run.step = -1;
            run.frames = 0;
            run.waited = 0;
            run.captured = false;
            copies.uniforms.uHas.value = 0;
        }
        // A resize remakes the copies: what they showed is gone, so the story goes on without them.
        if (remade) copies.uniforms.uHas.value = 0;

        // Probes and the overlay live in Arrival's group only while it is mounted next to About.
        const wantParts = direction !== null && arrival ? arrival : null;
        if (run.attached !== wantParts) {
            run.attached?.remove(...copies.arrivalParts);
            wantParts?.add(...copies.arrivalParts);
            run.attached = wantParts;
        }
        if (about && run.aboutProbe !== about) {
            run.aboutProbe?.remove(copies.aboutProbe);
            about.add(copies.aboutProbe, copies.behind, copies.front, copies.veil);
            run.aboutProbe = about;
        }
        const overlay = copies.arrivalParts[2] as THREE.Mesh;
        overlay.visible = false;
        copies.veil.visible = false;
        const showAbout = (v: boolean) => {
            if (about) about.visible = v;
        };
        const showArrival = (v: boolean) => {
            if (arrival) arrival.visible = v;
        };

        if (!direction) {
            view(null);
            story.phase = "rest";
            story.tau = 99;
            applyRest();
            copies.behind.visible = false;
            copies.front.visible = false;
            showAbout(true);
            return;
        }

        // Arrival's copies, taken on frames of their own: full, then plain (with the backdrop). Going back, About's own frame is copied first
        // and shown over Arrival while Arrival is drawn for its copies. Returns the copy this frame takes, or null once they are all taken.
        const forward = direction === "in";
        const seq: readonly CopyKind[] = forward ? ["full", "plain"] : ["about", "full", "plain"];
        const capture = (): CopyKind | null => {
            if (run.captured || !arrival) return null;
            if (run.step < 0) {
                // Going back, Arrival has just mounted: wait until its effects are on and it has drawn a few frames (hidden, under About).
                run.frames++;
                if (!forward && !((fxBus.on.value > 0.5 && run.frames > STORY.arrivalFrames) || run.waited > STORY.arrivalWait)) return null;
                run.step = 0;
            } else if (copies.taken(seq[run.step])) run.step++;
            if (run.step >= seq.length) {
                run.captured = true;
                return null;
            }
            const kind = seq[run.step];
            copies.take(kind);
            if (kind === "plain" || (!forward && kind === "full")) {
                // The frame shown is the copy, never Arrival without its effects (or Arrival before About has gone).
                overlay.visible = true;
                copies.overlayUniforms.uAlpha.value = 1;
                copies.overlayUniforms.uCopy.value = copies.texture(forward ? "full" : "about");
            }
            return kind;
        };

        if (forward) {
            if (elapsed === 0) {
                // Waiting for About's layers: Arrival as it is.
                view(0);
                story.phase = "hold";
                showAbout(false);
                showArrival(true);
                return;
            }
            const capturing = capture();
            if (capturing) {
                view(0, capturing);
                if (capturing === "full") syncPlanetToArrival();
                applyStory(0, copies, false, false);
                story.phase = "capture";
                showAbout(false);
                showArrival(true);
                return;
            }
            view(reduced ? null : 1);
            showAbout(true);
            showArrival(false);
            planetState.driven = true;
            planetState.rate = planetRate(elapsed);
            story.phase = "play";
            if (reduced) {
                story.tau = 99;
                applyRest();
                copies.behind.visible = false;
                copies.front.visible = false;
                copies.veil.visible = run.captured;
                copies.veilUniforms.uCopy.value = copies.texture("full");
                copies.veilUniforms.uAlpha.value = 1 - smooth(elapsed / Math.max(duration, 1e-3));
                return;
            }
            story.tau = elapsed;
            applyStory(elapsed, copies, run.captured && copies.uniforms.uHas.value > 0, false);
            return;
        }

        // About to Arrival.
        run.waited += Math.min(delta, 1 / 30);
        const capturing = capture();
        if (capturing) {
            story.phase = "capture";
            const drawArrival = capturing !== "about";
            view(drawArrival ? 0 : 1, capturing);
            showAbout(!drawArrival);
            showArrival(drawArrival);
            return;
        }
        const rewind = reduced ? duration : Math.min(STORY.rewind, duration);
        if (elapsed >= rewind && run.captured && !reduced) {
            // The copies are at rest over Arrival's own frame: hand over to the live picture.
            view(0);
            story.phase = "live";
            showAbout(false);
            showArrival(true);
            overlay.visible = true;
            copies.overlayUniforms.uCopy.value = copies.texture("full");
            copies.overlayUniforms.uAlpha.value = 1 - smooth((elapsed - rewind) / Math.max(duration - rewind, 1e-3));
            return;
        }
        copies.overlayUniforms.uAlpha.value = 1;
        view(reduced ? null : 1);
        showAbout(true);
        showArrival(false);
        story.phase = "play";
        planetState.driven = true;
        if (reduced) {
            story.tau = 99;
            applyRest();
            copies.behind.visible = false;
            copies.front.visible = false;
            copies.veil.visible = run.captured;
            copies.veilUniforms.uCopy.value = copies.texture("full");
            copies.veilUniforms.uAlpha.value = smooth(elapsed / Math.max(duration, 1e-3));
            return;
        }
        const tau = STORY.zoomEnd * (1 - smooth(elapsed / rewind));
        story.tau = tau;
        planetState.rate = planetRate(tau);
        applyStory(tau, copies, run.captured && copies.uniforms.uHas.value > 0, true);
    }, -90);

    // Arrival's effects set their on/off value at -60; a plain copy switches them off after that, for this frame's render only.
    useFrame(() => copies.arm(), -30);

    return null;
}

/** Seconds of the Arrival-to-About clock (for the tests). */
export const STORY_SECONDS = TRANSITION_SECONDS.arrivalToAbout;

declare global {
    interface Window {
        /** Review builds only: the storyboard's phase and time, read by the transition tests. */
        __story?: typeof story;
    }
}

if (typeof window !== "undefined" && reviewParams()) window.__story = story;
