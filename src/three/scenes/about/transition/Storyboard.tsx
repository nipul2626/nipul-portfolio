"use client";

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ABOUT_PLANET, ARRIVAL_DISSOLVE, FORMATION, PLANET_RATE, STORY, TRANSITION_SECONDS } from "@/config/about";
import { MOTION } from "@/config/arrival";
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
import { flowTravel } from "./fields";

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
    /** The storyboard's own time (forward seconds, 0..12.5; going back, 99 and the return's own progress in `back`). */
    tau: 99,
    /** About to Arrival: 1 = About at rest, 0 = Arrival. */
    back: 1,
};

/** Arrival's planet rate (rad/s): its turn is MOTION.earth.speed degrees a second. */
const ARRIVAL_RATE = (MOTION.earth.speed * Math.PI) / 180;

/** Where the About planet starts: Arrival's globe as the copies show it on the screen now (on phones About's window is not theirs). */
function arrivalGlobe(copies: ArrivalCopies) {
    const cap = copies.uniforms.uCap.value as THREE.Vector4;
    const now = copies.behindUniforms.uFrame.value as THREE.Vector4;
    const k = now.w / cap.w;
    const a = ABOUT_PLANET.arrival;
    return { x: now.x + (a.x - cap.x) * k, y: now.y + (a.y - cap.y) * k, r: a.r * k };
}

function placePlanet(copies: ArrivalCopies, p: number) {
    const from = arrivalGlobe(copies);
    const to = ABOUT_PLANET.about;
    planetState.x = lerp(from.x, to.x, p);
    planetState.y = lerp(from.y, to.y, p);
    planetState.r = lerp(from.r, to.r, p);
}

/**
 * Everything one storyboard time shows (4C: forward seconds, 0..12.5; past the end = About at rest). Every layer reads this one time,
 * so the picture, the matter, the text and the score (which drives the same clock) stay together.
 */
function applyStory(tau: number, copies: ArrivalCopies, has: boolean) {
    // (Eased in as well: the still picture starts to move, it is never pushed.)
    const z = (1 - Math.pow(1 - clamp01(tau / STORY.zoomEnd), 3)) * smooth(tau / STORY.handOver.zoomIn);
    const Z = STORY.zoom;
    const A = STORY.astronaut;
    const T = STORY.terrain;
    const D = ARRIVAL_DISSOLVE;
    const ast = win(tau, [A.from, A.to]);
    const show = has ? 1 : 0;

    const bu = copies.behindUniforms;
    bu.uZoom.value = lerp(1, Z.back, z);
    (bu.uGlobe.value as THREE.Vector4).w = has ? win(tau, STORY.globeCut) : 1;
    bu.uAlpha.value = show * (1 - win(tau, STORY.back.fade));
    const fu = copies.frontUniforms;
    (fu.uRest.value as THREE.Vector2).set(bu.uZoom.value, bu.uAlpha.value);
    (fu.uTerrain.value as THREE.Vector4).set(lerp(1, Z.terrain, z), T.sink * win(tau, [0, T.fade[1]]), T.warm * win(tau, T.warmIn), show * (1 - win(tau, T.fade)));
    (fu.uAstronaut.value as THREE.Vector4).set(lerp(1, Z.astronaut, z), A.rise * ast, A.blur * ast, show * (1 - ast));
    // The disturbance (the stream and its pulses), then the break (arrivalBreak in the shader). Past the window nothing is left of it.
    const pulse = D.pulse.gain * win(tau, D.pulse.rise) * (1 - win(tau, [D.window[1] - 1, D.pulse.end]));
    (fu.uNebula.value as THREE.Vector4).set(Z.nebula, flowTravel(tau), pulse, show * (1 - win(tau, [D.window[1], D.window[1] + 0.6])));
    (fu.uBreak.value as THREE.Vector4).set(tau, D.edge, D.ember, D.flow.length);
    copies.behind.visible = bu.uAlpha.value > 0.001;
    copies.front.visible = show > 0 && tau < T.fade[1] + 0.05;

    skyState.opacity = win(tau, STORY.sky);
    // About's nebula forms where its matter arrives (ABOUT_REVEAL), not as a fade of the whole layer.
    nebulaState.opacity = 1;
    nebulaState.reveal = tau;
    const g = win(tau, STORY.ground.in);
    groundState.rise = STORY.ground.rise * (1 - g);
    groundState.opacity = g;

    // The planet glides from Arrival's globe (where the copy shows it) to About's place, turning on its own rate curve.
    placePlanet(copies, win(tau, STORY.planet.glide));
    planetState.grade = win(tau, STORY.planet.grade);
    // The About planet cross-fades with the copy of Arrival's (the same globe, drawn by the same shader without Arrival's composite).
    planetState.opacity = has ? win(tau, STORY.planetIn) : 1;

    portraitState.formT = tau;
    portraitState.fade = 1;
    portraitState.formed = win(tau, [FORMATION.land[0], FORMATION.land[1] + 1]);
}

/**
 * About to Arrival (4C): a short return. About recedes (`r` from 1, About, to 0, Arrival) while the copies of Arrival come back at rest
 * and the planet glides back to Arrival's globe; then the director's clock hands over to the live Arrival frame.
 */
function applyReturn(r: number, copies: ArrivalCopies, has: boolean) {
    const Z = STORY.zoom;
    const A = STORY.astronaut;
    const T = STORY.terrain;
    const show = has ? 1 : 0;
    const k = smooth(r);
    const bu = copies.behindUniforms;
    bu.uZoom.value = lerp(1, Z.back, k);
    (bu.uGlobe.value as THREE.Vector4).w = has ? smooth(r / 0.14) : 1;
    bu.uAlpha.value = show * (1 - k);
    const fu = copies.frontUniforms;
    (fu.uRest.value as THREE.Vector2).set(bu.uZoom.value, bu.uAlpha.value);
    (fu.uTerrain.value as THREE.Vector4).set(lerp(1, Z.terrain, k), T.sink * k, 0, show * (1 - k));
    (fu.uAstronaut.value as THREE.Vector4).set(lerp(1, Z.astronaut, k), A.rise * k, A.blur * k, show * (1 - k));
    (fu.uNebula.value as THREE.Vector4).set(1, 0, 0, show * (1 - k));
    (fu.uBreak.value as THREE.Vector4).set(-99, ARRIVAL_DISSOLVE.edge, 0, ARRIVAL_DISSOLVE.flow.length);
    copies.behind.visible = bu.uAlpha.value > 0.001;
    copies.front.visible = show > 0;

    skyState.opacity = k;
    nebulaState.opacity = k;
    nebulaState.reveal = 99;
    groundState.rise = STORY.ground.rise * (1 - k);
    groundState.opacity = k;
    placePlanet(copies, k);
    planetState.grade = k;
    planetState.opacity = has ? smooth(r / 0.12) : 1;
    planetState.rate = lerp(ARRIVAL_RATE, PLANET_RATE.settled, k);

    portraitState.formT = 99;
    portraitState.fade = k;
    portraitState.formed = k;
}

function applyRest() {
    skyState.opacity = 1;
    nebulaState.opacity = 1;
    nebulaState.reveal = 99;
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
        () => ({ key: "", step: -1, frames: 0, waited: 0, captured: false, shown: 0, veilFrom: 0, attached: null as THREE.Group | null, aboutProbe: null as THREE.Group | null }),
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
        const chapters = aboutTransition();
        const { elapsed, duration, reduced } = chapters;
        // S5: this storyboard is Arrival's and About's. To Skills About falls together (collapse/Collapse.tsx), and back from it the picture
        // cross-fades (SkillsScene.tsx): in both, About's world is simply at rest here.
        const direction = chapters.other === "arrival" ? chapters.direction : null;
        frame.set(framing.cx, framing.cy, framing.wd, framing.hd);
        // While the copies are on screen the drawing buffer may change (a window resized, a phone's address bar): they stay.
        const remade = copies.resize(gl, frame, direction !== null && run.captured);
        // The window this frame is drawn in (4B-6): Arrival's while Arrival is drawn (held, copied or handed back to), About's while
        // About's world plays. Only phones see a difference; on desktop both windows are Arrival's.
        const view = (k: number | null, copying?: CopyKind | null) => {
            if (aboutView.k === k) return;
            aboutView.k = k;
            frameAbout(state.camera as THREE.PerspectiveCamera, state.size.width, state.size.height);
            frame.set(framing.cx, framing.cy, framing.wd, framing.hd);
            copies.resize(gl, frame, run.captured);
            if (copying && copying !== "about") copies.recordView(frame);
        };
        const key = direction ? `${direction}:${duration}` : "";
        if (key !== run.key) {
            run.key = key;
            run.step = -1;
            run.frames = 0;
            run.waited = 0;
            run.captured = false;
            run.shown = 0;
            copies.uniforms.uHas.value = 0;
        }
        // A resize before they were all taken remakes the copies: they are taken again, or the story goes on without them.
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
            story.back = 1;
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
                applyStory(0, copies, false);
                story.phase = "capture";
                showAbout(false);
                showArrival(true);
                return;
            }
            const has = run.captured && copies.uniforms.uHas.value > 0;
            const H = STORY.handOver;
            if (!reduced && has && run.shown === 0 && elapsed < H.still) {
                // Arrival, still alive, comes to rest in its own copy.
                view(0);
                story.phase = "hold";
                showAbout(false);
                showArrival(true);
                overlay.visible = true;
                copies.overlayUniforms.uCopy.value = copies.texture("full");
                copies.overlayUniforms.uAlpha.value = smooth(elapsed / H.still);
                return;
            }
            copies.overlayUniforms.uAlpha.value = 1;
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
            story.back = 1;
            applyStory(elapsed, copies, has);
            // The copy covers About's first frames completely (its first draw, however long, changes nothing on screen), then gives way.
            if (++run.shown <= 3) run.veilFrom = elapsed;
            const veil = has ? 1 - smooth((elapsed - run.veilFrom) / H.veil) : 0;
            copies.veil.visible = veil > 0.001;
            copies.veilUniforms.uCopy.value = copies.texture("full");
            copies.veilUniforms.uAlpha.value = veil;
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
            story.back = 1;
            applyRest();
            copies.behind.visible = false;
            copies.front.visible = false;
            copies.veil.visible = run.captured;
            copies.veilUniforms.uCopy.value = copies.texture("full");
            copies.veilUniforms.uAlpha.value = smooth(elapsed / Math.max(duration, 1e-3));
            return;
        }
        const back = 1 - clamp01(elapsed / rewind);
        story.tau = 99;
        story.back = back;
        applyReturn(back, copies, run.captured && copies.uniforms.uHas.value > 0);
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
