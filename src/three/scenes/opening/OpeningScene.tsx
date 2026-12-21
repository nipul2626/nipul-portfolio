"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ASSETS } from "@/config/arrival";
import { OPENING } from "@/config/opening";
import { useExperience } from "@/state/experience";
import { SceneBoundary } from "../../SceneBoundary";
import { framing } from "../arrival/interaction";
import { motion } from "../arrival/motion";
import { reviewParams } from "../arrival/review";
import { createBlackHole, type BlackHole } from "./blackHole";
import { sampleBoot } from "./markPoints";
import { createMatter, type FieldState, type Matter } from "./matter";
import { createPlanetSphere, type PlanetSphere } from "./planetSphere";
import { drawChaptersForCopy, openingView } from "./timeline";
import { createWorld, type World } from "./world";

/**
 * Phase 3B: the opening's 3D layer. Mounted by the director (in the one Canvas) while the opening is not done, and unmounted at the end,
 * which frees everything it created.
 *
 * It never touches the camera, FramingRig or anything of Arrival's. At ENTER it reads the boot screen as it is on screen (markPoints.ts)
 * and puts one particle field (matter.ts) exactly on it; from then on everything, including the fading of the boot screen's own elements as
 * their particles take over, is a function of the opening's one clock (timeline.ts) and the stage map in config/opening.ts:
 *  - full: Dissolve, Form and Enter around the black hole (blackHole.ts); as the viewer nears the horizon the same matter becomes the
 *    passage, first seen inside the hole, then all around; the whole Earth appears far ahead (planetSphere.ts, Arrival's own planet
 *    shader) and is approached, and Arrival emerges around it (world.ts) while the matter settles into its nebula;
 *  - short (return visits): the boot screen streams straight into the passage, then the same arrival, shortened.
 * At `arrivalVisible` (the reveal) the world layer stops on a frame identical to the live one, Arrival is drawn again and its clock is
 * released; the matter fades out by the end, and the scene unmounts.
 *
 * It runs once a frame at priority -5: after Arrival's clock (-100), FramingRig (-95) and effects (-60), and never positive, so R3F keeps
 * rendering. Before the scene is drawn it renders the matter's light into its own targets (and, once, under the boot screen, the whole
 * Earth); the scene then draws the backdrop's copy probe (-29, right after Arrival's backdrop), and after Arrival the frame's copy probe
 * (8999), the world layer, the hole's composite, the flare and the sharp particles.
 */

const ORDER = { world: 9000, composite: 9001, flare: 9002, sparks: 9003 };
/** Frames drawn (invisibly) right after mounting under the boot screen, so the shaders are compiled before ENTER. */
const WARM_FRAMES = 3;
/** The sparks' motion is measured over this much time (s). */
const MOTION_DT = 1 / 45;
/** The passage's slow turn (rad/s): with the twist along its depth it makes the streams helical. */
const PASSAGE_TURN = 0.6;

const M = OPENING.matter;
const S = OPENING.stages.full;
const DEG = Math.PI / 180;

type Kind = "full" | "short";
const stagesOf = (kind: Kind) => (kind === "full" ? OPENING.stages.full : OPENING.stages.short);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (t: number, a: number, b: number) => {
    const x = clamp01((t - a) / (b - a));
    return x * x * (3 - 2 * x);
};
const enterProgress = (t: number) => clamp01((t - S.enter[0]) / (S.enter[1] - S.enter[0]));
const infallAt = (t: number) => 1 - M.infall * Math.pow(enterProgress(t), 1.6);
const spinAt = (t: number) => 1 + M.spinUp * Math.pow(enterProgress(t), 2);

/** The integral of a rate from 0 to 20 s, tabulated once (orbital time; distance along the passage). */
function integral(rate: (t: number) => number) {
    const step = 1 / 240;
    const n = Math.ceil(20 / step) + 1;
    const table = new Float32Array(n);
    for (let i = 1; i < n; i++) table[i] = table[i - 1] + rate((i - 0.5) * step) * step;
    return (t: number) => {
        const x = Math.max(0, t) / step;
        const i = Math.min(Math.floor(x), n - 2);
        return table[i] + (table[i + 1] - table[i]) * (x - i);
    };
}

/** Smooth steps through [time, value] keys. */
function keyed(keys: readonly (readonly number[])[]) {
    return (t: number) => {
        if (t <= keys[0][0]) return keys[0][1];
        for (let i = 1; i < keys.length; i++) {
            if (t <= keys[i][0]) return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * smooth(t, keys[i - 1][0], keys[i][0]);
        }
        return keys[keys.length - 1][1];
    };
}

/** Orbital time: the integral of the spin-up and the Kepler speed-up of infalling matter. */
const tauAt = integral((t) => spinAt(t) * Math.pow(infallAt(t), -1.5));
/** Distance along the passage, for each kind. */
const travelAt = {
    full: integral(keyed(OPENING.stages.full.journey.speed)),
    short: integral(keyed(OPENING.stages.short.journey.speed)),
};

/** The boot screen's elements whose light the particles take over, each with its release window. */
interface Handover {
    el: HTMLElement;
    at: number;
}

interface Parts {
    matter: Matter;
    hole: BlackHole;
    world: World;
}

/** Arrival's own planet textures (the same request as its backdrop's, so the same, already loaded objects; only read here). */
function PlanetTextures({ onLoad }: { onLoad: (textures: THREE.Texture[]) => void }) {
    const textures = useLoader(THREE.TextureLoader, [ASSETS.planet.day, ASSETS.planet.night, ASSETS.planet.pack, ASSETS.planet.net]);
    useEffect(() => onLoad(textures), [textures, onLoad]);
    return null;
}

export default function OpeningScene() {
    const gl = useThree((s) => s.gl);
    const group = useRef<THREE.Group>(null);
    const [parts, setParts] = useState<Parts | null>(null);
    const field = useRef({ placed: false, kind: "full" as Kind, k: 1, kh: 1, shadow: M.shadow as number });
    const handover = useRef<{ row: HTMLElement | null; items: Handover[] }>({ row: null, items: [] });
    const frames = useRef(0);
    const valve = useRef({ slow: 0, done: false });
    const res = useRef(new THREE.Vector2());
    const frame = useRef(new THREE.Vector4());
    /** Whether the copies of Arrival's frame have been asked for since the opening started. */
    const copied = useRef(false);
    const [planetTextures, setPlanetTextures] = useState<THREE.Texture[] | null>(null);
    const sphere = useRef<PlanetSphere | null>(null);

    // Built and disposed by the same effect (so React's development replay of effects cannot leave disposed objects in use).
    useEffect(() => {
        const quality = useExperience.getState().quality;
        const matter = createMatter(M.particles[quality], M.sparks[quality]);
        const hole = createBlackHole(matter.glowUniforms);
        const world = createWorld(matter.shared);
        world.layer.renderOrder = ORDER.world;
        hole.composite.renderOrder = ORDER.composite;
        world.flare.renderOrder = ORDER.flare;
        matter.sparks.renderOrder = ORDER.sparks;
        const review = reviewParams();
        matter.sparkUniforms.uTrack.value = review?.get("trackMatter") === "1" ? 1 : 0;
        // Review aid: frame captures step the clock in large jumps, which must not read as slow frames.
        valve.current = { slow: 0, done: review?.get("matterValve") === "0" };
        frames.current = 0;
        setParts({ matter, hole, world });
        return () => {
            drawChaptersForCopy(false);
            matter.dispose();
            hole.dispose();
            world.dispose();
        };
    }, []);

    // The whole Earth, for the approach: built when Arrival's planet textures are there, freed with the scene (the textures are Arrival's).
    useEffect(() => {
        if (!parts || !planetTextures) return;
        const s = createPlanetSphere(planetTextures, useExperience.getState().quality);
        sphere.current = s;
        const canvas = gl.domElement;
        const redraw = () => {
            s.reset();
            parts.world.setSphere(null);
        };
        canvas.addEventListener("webglcontextrestored", redraw);
        return () => {
            canvas.removeEventListener("webglcontextrestored", redraw);
            parts.world.setSphere(null);
            sphere.current = null;
            s.dispose();
        };
    }, [parts, planetTextures, gl]);
    const onPlanetTextures = useCallback((textures: THREE.Texture[]) => setPlanetTextures(textures), []);

    /** The distance from a point to the farthest corner of the visible window (design px). */
    const farCorner = (x: number, y: number) =>
        Math.max(
            Math.hypot(framing.cx - framing.wd / 2 - x, framing.cy - framing.hd / 2 - y),
            Math.hypot(framing.cx + framing.wd / 2 - x, framing.cy - framing.hd / 2 - y),
            Math.hypot(framing.cx - framing.wd / 2 - x, framing.cy + framing.hd / 2 - y),
            Math.hypot(framing.cx + framing.wd / 2 - x, framing.cy + framing.hd / 2 - y),
        );
    /** How far the viewer is pulled in by the horizon: the shadow then reaches past the farthest corner of the window. */
    const horizonZoom = () => {
        const { k, shadow } = field.current;
        const h = parts?.matter.glowUniforms.uHole.value as THREE.Vector2 | undefined;
        return Math.max(2, (1.06 * farCorner(h?.x ?? framing.cx, h?.y ?? framing.cy)) / (k * shadow * (1 + M.shadowGrowth)));
    };
    const zoomAt = (t: number, zh: number) => {
        const tt = Math.min(t, S.horizon);
        const drift = M.drift * Math.max(tt - S.form[0], 0);
        const total = Math.log(zh) - M.drift * (S.horizon - S.form[0]);
        return Math.exp(drift + total * Math.pow(enterProgress(tt), M.pull));
    };
    /** The journey at time t: the passage's distance, turn and vanishing point (from the hole to the sunrise). */
    const journeyAt = (kind: Kind, t: number) => {
        const K = stagesOf(kind);
        const J = K.journey;
        const h = parts?.matter.glowUniforms.uHole.value as THREE.Vector2 | undefined;
        const hx = h?.x ?? framing.cx;
        const hy = h?.y ?? framing.cy;
        const drift = smooth(t, J.drift[0], J.drift[1]);
        return {
            travel: travelAt[kind](t),
            turn: PASSAGE_TURN * Math.max(0, t - J.interior[0]),
            vpx: hx + (OPENING.sunrise.x - hx) * drift,
            vpy: hy + (OPENING.sunrise.y - hy) * drift,
        };
    };
    const stateAt = (kind: Kind, t: number, zh: number): FieldState => {
        const journey = journeyAt(kind, t);
        // The return visit has no orbit: only the passage matters.
        if (kind === "short") return { t, tau: 0, zoom: 1, infall: 1, inc: M.inclination[0] * DEG, shadow: 0, ...journey };
        const tt = Math.min(t, S.horizon);
        return {
            ...journey,
            t,
            tau: tauAt(t),
            zoom: zoomAt(t, zh),
            infall: infallAt(tt),
            inc: (M.inclination[0] + (M.inclination[1] - M.inclination[0]) * smooth(tt, S.enter[0], S.enter[1])) * DEG,
            shadow: field.current.shadow * smooth(t, S.birth[0], S.birth[1]) * (1 + M.shadowGrowth * smooth(t, S.birth[1], S.form[1])),
        };
    };

    // When the opening starts, read the boot screen as it is on screen and put every particle on it.
    useEffect(() => {
        if (!parts) return;
        const take = () => {
            const kind = useExperience.getState().introKind;
            if (field.current.placed || (kind !== "full" && kind !== "short")) return;
            field.current.placed = true;
            field.current.kind = kind;
            const root = document.querySelector(".boot");
            const canvas = document.querySelector(".stage-layer canvas");
            const sample = root && canvas ? sampleBoot(root, canvas) : null;
            if (!sample) return;
            const k = clamp01(Math.min(framing.wd / 1180, framing.hd / 640)) || 1;
            const kh = Math.min(1.3, Math.max(0.6, sample.markWidth / 128));
            field.current.k = Math.max(0.34, k);
            field.current.kh = kh;
            field.current.shadow = (M.shadow * kh) / field.current.k;
            (parts.matter.glowUniforms.uHole.value as THREE.Vector2).set(sample.cx, sample.cy);
            const zh = horizonZoom();
            const stages = stagesOf(kind);
            parts.matter.place(sample, { k: field.current.k, kh, css: sample.css, stages, zoomAt: (t) => zoomAt(t, zh), tauAt });
            const R = stages.release;
            const items: Handover[] = [];
            const add = (selector: string, at: number) =>
                root!.querySelectorAll<HTMLElement>(selector).forEach((el) => items.push({ el, at }));
            add(".boot-progress", R.line[0]);
            add(".boot-hint", R.headphones[0]);
            add(".boot-line:not([role=alert])", R.initializing[0]);
            add(".boot-mark i", R.brackets[0]);
            add(".boot-mark span", R.letters[0]);
            handover.current = { row: root!.querySelector<HTMLElement>(".boot-ready"), items };
        };
        if (useExperience.getState().intro === "playing") take();
        return useExperience.subscribe((s, prev) => {
            if (s.intro === "playing" && prev.intro !== "playing") take();
        });
    }, [parts]); // eslint-disable-line react-hooks/exhaustive-deps

    useFrame((state, delta) => {
        const g = group.current;
        if (!g || !parts) return;
        const { matter, hole, world } = parts;
        const view = openingView();
        const { intro } = useExperience.getState();

        gl.getDrawingBufferSize(res.current);
        frame.current.set(framing.cx, framing.cy, framing.wd, framing.hd);
        const mu = matter.glowUniforms;
        (mu.uRes.value as THREE.Vector2).copy(res.current);
        (mu.uFrame.value as THREE.Vector4).copy(frame.current);
        mu.uPxPerDesign.value = res.current.y / Math.max(framing.hd, 1);

        const kind = field.current.kind;
        const cinematic = (view.kind === "full" || view.kind === "short") && view.running && field.current.placed && intro !== "boot";
        const K = stagesOf(kind);
        const J = K.journey;
        const t = view.time;

        // The whole Earth, drawn once, a band a frame, as soon as Arrival's backdrop has drawn its first picture (so its textures are set up).
        const s = sphere.current;
        if (s && !s.done() && gl.domElement.dataset.arrivalBackdrop === "ready" && s.drawBand(gl, motion.t)) world.setSphere(s.texture);

        // Copies of Arrival's held frame (world.ts), with and without its effects: as the opening starts (Arrival has then been drawn, held,
        // under the boot screen since loading finished), again after a resize, and the full one every frame from `liveFrom` to the handoff.
        // On those frames Arrival is drawn under the opening's opaque layers; once Arrival shows itself (after the handoff or a skip)
        // nothing is copied, so the effects are never switched off where they can be seen.
        const copying = cinematic && view.skippedAt < 0 && t < K.arrivalVisible;
        const resized = world.resize(gl, frame.current);
        if (copying && (resized || !copied.current)) {
            copied.current = true;
            world.request("full");
            world.request("plain");
        }
        if (copying && t >= J.liveFrom) world.request("full");
        drawChaptersForCopy(copying && world.beginFrame());

        // Under the boot screen: a few invisible frames to compile, then nothing until the opening starts. Other kinds draw nothing.
        if (!cinematic) {
            const warm = intro === "boot" && frames.current < WARM_FRAMES;
            frames.current++;
            g.visible = warm;
            if (warm) {
                mu.uFade.value = 0;
                hole.uniforms.uFade.value = 0;
                world.layerUniforms.uFade.value = 0;
                world.flareUniforms.uFlare.value = 0;
                hole.renderLight(gl, state.camera, matter);
            }
            return;
        }
        g.visible = true;

        // A skip (D2): the opening's layers fade quickly, onto Arrival.
        const fade = view.skippedAt >= 0 ? 1 - smooth(t - view.skippedAt, 0, OPENING.skipFadeSeconds) : 1;
        const zh = horizonZoom();
        const now = stateAt(kind, t, zh);
        const prev = stateAt(kind, Math.max(0, t - MOTION_DT), zh);
        matter.setState(now, prev);
        const enter = kind === "full" ? enterProgress(t) : 0;
        mu.uFade.value = fade;
        mu.uBright.value = 1.35 * (1 + 0.4 * enter);

        // The journey: the passage lights up inside the hole, the matter crosses into it, and its vanishing point drifts to the sunrise.
        const { vpx, vpy } = now;
        const hole0 = mu.uHole.value as THREE.Vector2;
        const sh = matter.shared;
        (sh.uJourney.value as THREE.Vector4).set(K.horizon, 0, 0, tauAt(K.horizon));
        (sh.uInterior.value as THREE.Vector2).set(J.interior[0], J.interior[1]);
        (sh.uCross.value as THREE.Vector3).set(J.cross[0], J.cross[1], J.cross[2]);
        sh.uTunnelFull.value = farCorner(hole0.x, hole0.y);
        (sh.uSettle.value as THREE.Vector4).set(J.settle[0], J.settle[1], J.settleFor, 0);
        (sh.uMatterOut.value as THREE.Vector2).set(J.matterOut[0], J.matterOut[1]);

        // The hole (full only), until the last matter has crossed into the passage. Its composite is the whole picture until then (from
        // the horizon its shadow covers the whole window, so it shows the passage on the void); afterwards it only adds the matter's light.
        const crossed = J.cross[1] + J.cross[2];
        const k = field.current.k;
        const hu = hole.uniforms;
        const holeOn = kind === "full" && t < crossed;
        hu.uShadow.value = holeOn ? k * now.shadow * now.zoom : 0;
        hu.uShadowF.value = now.shadow;
        hu.uZoomK.value = k * now.zoom;
        hu.uInc.value = now.inc;
        hu.uTau.value = now.tau;
        hu.uRing.value = holeOn ? smooth(t, S.birth[0] + 0.3, S.birth[1] + 0.2) * (1 + 0.8 * enter) : 0;
        hu.uDisc.value = holeOn ? 0.7 * smooth(t, S.birth[0] + 0.6, S.birth[1] + 0.6) * (1 - 0.6 * enter) : 0;
        hu.uOpaque.value = holeOn ? 1 : 0;
        hu.uFade.value = fade;

        // The flare at the vanishing point (as approved in 3B): it grows, peaks as the world appears in it, and shrinks into the sunrise.
        const [f0, f1, f2] = J.flare;
        const fu = world.flareUniforms;
        (fu.uAxis.value as THREE.Vector2).set(vpx, vpy);
        fu.uFlare.value = (t < f1 ? Math.pow(smooth(t, f0, f1), 2) : 1 - smooth(t, f1, f2)) * fade;
        fu.uSize.value = t < f1 ? 40 + 180 * smooth(t, f0, f1) : 220 - 190 * smooth(t, f1, f2);

        // The world layer, once the hole's composite stops being the whole picture, to the handoff.
        const wu = world.layerUniforms;
        const worldOn = !holeOn && t < K.arrivalVisible ? fade : 0;
        // The whole Earth appears far ahead and is approached: it grows about its sunrise (the vanishing point), evenly in scale.
        const [a0, a1, s0] = J.approach;
        wu.uPlanet.value = smooth(t, J.planet[0], J.planet[1]);
        wu.uScale.value = Math.exp(Math.log(s0) * (1 - smooth(t, a0, a1)));
        wu.uBackIn.value = smooth(t, J.backIn[0], J.backIn[1]);
        wu.uStars.value = smooth(t, J.stars[0], J.stars[1]);
        wu.uSunGlow.value = smooth(t, J.sunGlow[0], J.sunGlow[1]);
        wu.uNebula.value = smooth(t, J.nebula[0], J.nebula[1]);
        // The foreground rises into view from below and settles into its place, slowing as it arrives; its tones resolve as it settles.
        const [g0, g1] = J.terrain;
        const rise = 1 - Math.pow(1 - clamp01((t - g0) / (g1 - g0)), 3);
        wu.uRise.value = (1 - rise) * 0.6 * framing.hd;
        wu.uFgScale.value = 1 + 0.15 * (1 - rise);
        wu.uTerrain.value = smooth(t, g0 + 0.3 * (g1 - g0), g1);
        wu.uAstronaut.value = smooth(t, J.astronaut[0], J.astronaut[1]);
        wu.uFgLight.value = smooth(t, J.foregroundLight[0], J.foregroundLight[1]);
        wu.uFinal.value = smooth(t, J.final[0], J.final[1]);
        wu.uFade.value = worldOn;

        // The boot screen's elements hand their light to their particles, on this clock.
        const { row, items } = handover.current;
        if (row) row.style.setProperty("opacity", String(1 - smooth(t, S.enterRowOut[0], S.enterRowOut[1])), "important");
        for (const it of items) it.el.style.setProperty("opacity", String(1 - smooth(t, it.at - K.handoff, it.at)), "important");

        const visible = fade > 0;
        world.layer.visible = worldOn > 0;
        hole.composite.visible = visible;
        world.flare.visible = visible && fu.uFlare.value > 0;
        matter.sparks.visible = visible && t < J.matterOut[1];
        if (visible) hole.renderLight(gl, state.camera, matter);

        // Safety valve: frames slower than the limit for a second halve the sharp particles, once.
        if (!valve.current.done) {
            valve.current.slow = delta * 1000 > M.valveMs ? valve.current.slow + delta : 0;
            if (valve.current.slow > M.valveSeconds) {
                valve.current.done = true;
                matter.halveSparks();
                if (process.env.NODE_ENV !== "production") console.info("[opening] slow frames: drawing half the sharp particles");
            }
        }
    }, -5);

    if (!parts) return null;
    return (
        <>
            {/* Outside the opening's group: they must run on every frame Arrival is copied, whatever the opening shows. */}
            <primitive object={parts.world.backProbe} />
            <primitive object={parts.world.probe} />
            <group ref={group} name="opening" visible={false}>
                <primitive object={parts.world.layer} />
                <primitive object={parts.hole.composite} />
                <primitive object={parts.world.flare} />
                <primitive object={parts.matter.sparks} />
            </group>
            {/* Its own boundary: if the textures cannot be had, the approach is drawn without the whole Earth, and nothing else changes. */}
            <SceneBoundary fallback={null}>
                <Suspense fallback={null}>
                    <PlanetTextures onLoad={onPlanetTextures} />
                </Suspense>
            </SceneBoundary>
        </>
    );
}
