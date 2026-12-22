"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { COLLAPSE, PORTRAIT } from "@/config/about";
import { PXU } from "@/config/arrival";
import { useExperience } from "@/state/experience";
import { chapterGroups } from "@/three/chapterGroups";
import { framing } from "@/three/scenes/arrival/interaction";
import { reviewParams } from "@/three/scenes/arrival/review";
import {
    claimSingularity,
    createSingularityDraw,
    offerSingularity,
    releaseSingularity,
    singularity,
    syncSingularityUniforms,
} from "@/three/shared/singularity/singularity";
import { groundCollapse } from "../env/Ground";
import { planetState, planetView } from "../env/AboutPlanet";
import { skyLayers } from "../env/Sky";
import { nebulaView } from "../nebula/Nebula";
import { portraitCollapse } from "../portrait/PortraitField";
import { story } from "../transition/Storyboard";
import { absorbedSince, birthAt, collapseUniforms, dissolveNoise, outsideIn, particleUniforms } from "./dissolve";
import { cloudEmitter, planetEmitter, ridgeEmitter, rockEmitter, type Emitter } from "./emitters";
import { useAboutQuality } from "../quality";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
    const t = clamp01(x);
    return t * t * (3 - 2 * t);
};
const win = (t: number, w: readonly number[]) => smooth((t - w[0]) / (w[1] - w[0]));

/** A population that turns into particles in place (stars, dust, the portrait): its sorted births, and every k-th point survives. */
interface InPlace {
    name: string;
    births: Float32Array;
    k: number;
}

function countAtMost(sorted: Float32Array, x: number) {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (sorted[m] <= x) lo = m + 1;
        else hi = m;
    }
    return lo;
}

export type CollapsePhase = "idle" | "wait" | "collapse" | "hold" | "reform" | "done";

/** The collapse's clock and counts (read by the review hook and the tests). */
export const collapseState = {
    phase: "idle" as CollapsePhase,
    /** Collapse clock (s): 0..4.4 the collapse, then the hold continues it; reform runs it back to 0. */
    t: -1,
    live: 0,
    peak: 0,
    cap: 0,
    overCap: false,
    reduced: false,
    veil: 0,
    counts: {} as Record<string, number>,
};

/**
 * 4B-5: the collapse into the black hole (blueprint section 9). Development only: About mounts this behind ?aboutCollapse=1, and SKILLS
 * keeps its notice. Once About is at rest it waits, plays the 4.4 s collapse, holds the black hole for 3 s, then reforms About backward.
 * Escape during the collapse jumps to the stable hole. Under reduced motion About cross-fades to a still black hole in 0.8 s instead.
 *
 * Nothing is copied from the screen: every surface dissolves with the shared noise (dissolve.ts), and its particles come from its own
 * geometry at its own depth. The world is pushed toward the hole (About's group moves along the ray through it; the camera never moves),
 * so near rocks slide faster than far ridges. The hole and its settled matter belong to the shared singularity module.
 */
export default function Collapse() {
    const gl = useThree((s) => s.gl);
    const size = useThree((s) => s.size);
    const quality = useAboutQuality();
    const holeFrame = useRef<THREE.Group>(null);
    const [built, setBuilt] = useState<{ emitters: Emitter[]; inPlace: InPlace[]; slots: number } | null>(null);
    const draw = useMemo(() => createSingularityDraw(COLLAPSE.survivors[quality], PXU), [quality]);
    const veil = useMemo(() => {
        const tri = new THREE.BufferGeometry();
        tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
        const m = new THREE.Mesh(
            tri,
            new THREE.ShaderMaterial({
                uniforms: { uA: { value: 0 } },
                vertexShader: "void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }",
                fragmentShader: "uniform float uA; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, uA); }",
                transparent: true,
                depthTest: false,
                depthWrite: false,
            }),
        );
        m.frustumCulled = false;
        m.renderOrder = 25;
        m.name = "collapse-veil";
        m.visible = false;
        return m;
    }, []);
    useEffect(() => () => {
        veil.geometry.dispose();
        (veil.material as THREE.Material).dispose();
    }, [veil]);
    useEffect(() => () => draw.dispose(), [draw]);

    // The run: when About has been at rest a moment, build the emitters from the layers as they are, then play.
    const run = useMemo(() => ({ rest: 0, clock: 0, hidden: new Set<THREE.Object3D>(), dir: new THREE.Vector3() }), []);

    const build = () => {
        const S = COLLAPSE.survivors[quality];
        const g = groundCollapse;
        const rig = nebulaView.rig;
        const pops: { name: string; n: number }[] = [];
        const ridgesN = g.ridges.length && g.uniforms ? COLLAPSE.emit.ridges[quality] : 0;
        const rocksN = g.rocks.reduce((s, r) => s + r.mesh.geometry.getAttribute("position").count, 0);
        const [gw, gh] = COLLAPSE.emit.clouds[quality];
        const portraitN = portraitCollapse.geometry?.getAttribute("position").count ?? 0;
        pops.push({ name: "ridges", n: ridgesN }, { name: "rocks", n: g.uniforms ? rocksN : 0 }, { name: "planet", n: COLLAPSE.emit.planet[quality] });
        pops.push({ name: "far-clouds", n: rig ? gw * gh : 0 }, { name: "near-clouds", n: rig ? gw * gh : 0 });
        skyLayers.forEach((l, i) => pops.push({ name: `sky-${i}`, n: l.count }));
        pops.push({ name: "portrait", n: portraitN });
        const total = pops.reduce((s, p) => s + p.n, 0);
        const share = (n: number) => Math.round((S * n) / Math.max(total, 1));
        let base = 0;
        const next = (n: number) => {
            const b = base;
            base += share(n);
            return b;
        };
        const emitters: Emitter[] = [];
        if (ridgesN) emitters.push(ridgeEmitter(g.ridges, g.uniforms!, quality, share(ridgesN), next(ridgesN)));
        if (g.uniforms && rocksN) emitters.push(rockEmitter(g.rocks, g.uniforms, share(rocksN), next(rocksN)));
        if (planetView.texture) {
            const em = planetEmitter({ x: planetState.x, y: planetState.y, r: planetState.r }, planetView, quality, share(COLLAPSE.emit.planet[quality]), base);
            base += em.survivors;
            emitters.push(em);
        }
        if (rig) {
            for (const near of [false, true]) {
                emitters.push(cloudEmitter(near, rig, quality, share(gw * gh), next(gw * gh)));
            }
        }
        const inPlace: InPlace[] = [];
        skyLayers.forEach((l, i) => {
            const n = l.count;
            const s = share(n);
            const k = s > 0 ? Math.max(1, Math.floor(n / s)) : 0;
            (l.material.uniforms.uSurv.value as THREE.Vector3).set(k, s, base);
            base += s;
            const pos = l.geometry.getAttribute("position");
            const births = new Float32Array(n);
            for (let j = 0; j < n; j++) births[j] = birthAt(pos.getX(j), pos.getY(j), l.depth, l.window, outsideIn(pos.getX(j), pos.getY(j)));
            births.sort();
            inPlace.push({ name: `sky-${i}`, births, k });
        });
        if (portraitCollapse.material && portraitCollapse.geometry) {
            const n = portraitN;
            const s = share(n);
            const k = s > 0 ? Math.max(1, Math.floor(n / s)) : 0;
            (portraitCollapse.material.uniforms.uSurv.value as THREE.Vector3).set(k, s, base);
            base += s;
            const pos = portraitCollapse.geometry.getAttribute("position");
            const rank = portraitCollapse.geometry.getAttribute("aRank");
            const w = COLLAPSE.windows.portrait;
            const births = new Float32Array(n);
            for (let j = 0; j < n; j++) {
                const x = PORTRAIT.origin[0] + pos.getX(j) * PORTRAIT.size[0];
                const y = PORTRAIT.origin[1] + pos.getY(j) * PORTRAIT.size[1];
                births[j] = w[0] + (w[1] - w[0]) * clamp01(0.85 * rank.getX(j) + 0.15 * dissolveNoise(x, y, PORTRAIT.depth));
            }
            births.sort();
            inPlace.push({ name: "portrait", births, k });
        }
        return { emitters, inPlace, slots: base };
    };

    // Emitters live while About does (and are rebuilt for another quality).
    useEffect(
        () => () => {
            built?.emitters.forEach((e) => e.dispose());
        },
        [built],
    );

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            if (collapseState.phase === "collapse") {
                collapseState.t = COLLAPSE.duration;
                run.clock = 0;
                collapseState.phase = "hold";
            }
        };
        window.addEventListener("keydown", onKey);
        if (reviewParams()) {
            window.__collapse = {
                state: collapseState,
                /** Jumps the clock (s); the phase follows the time (hold past the collapse). */
                jump: (t: number) => {
                    collapseState.t = t;
                    collapseState.phase = t >= COLLAPSE.duration ? "hold" : "collapse";
                    run.clock = Math.max(0, t - COLLAPSE.duration);
                },
            };
        }
        return () => {
            window.removeEventListener("keydown", onKey);
            delete window.__collapse;
        };
    }, [run]);

    // Leaving: everything back as About had it.
    useEffect(
        () => () => {
            collapseUniforms.uCT.value = -1;
            collapseUniforms.uDolly.value.set(0, 0, 0);
            particleUniforms.uHandoff.value = 0;
            const about = chapterGroups.about;
            if (about) about.position.set(0, 0, 0);
            run.hidden.forEach((o) => (o.visible = true));
            run.hidden.clear();
            document.querySelector<HTMLElement>(".about-scroll")?.removeAttribute("data-collapse");
            releaseSingularity("about");
            collapseState.phase = "idle";
            collapseState.t = -1;
        },
        [run],
    );

    useFrame((_, delta) => {
        const about = chapterGroups.about;
        const step = Math.min(delta, 1 / 30);
        const S = collapseState;
        const { reducedMotion } = useExperience.getState();

        if (S.phase === "idle" || S.phase === "wait") {
            // At rest in About (no chapter transition running, the portrait formed).
            if (story.phase !== "rest" || !about) {
                run.rest = 0;
                return;
            }
            run.rest += step;
            S.phase = "wait";
            if (run.rest < COLLAPSE.dev.wait) return;
            if (!built) {
                setBuilt(build());
                return;
            }
            claimSingularity("about");
            S.reduced = reducedMotion;
            S.phase = "collapse";
            S.t = 0;
            run.clock = 0;
            S.peak = 0;
            document.querySelector<HTMLElement>(".about-scroll")?.setAttribute("data-collapse", "");
        }
        if (S.phase === "done") return;
        if (!built) return;

        // The clock.
        const D = COLLAPSE.duration;
        if (S.phase === "collapse") {
            S.t += step;
            if (S.t >= (S.reduced ? COLLAPSE.reduced : D)) {
                S.phase = "hold";
                run.clock = 0;
                offerSingularity("about");
            }
        } else if (S.phase === "hold") {
            run.clock += step;
            if (!S.reduced) S.t += step;
            if (run.clock >= COLLAPSE.dev.hold) {
                S.phase = "reform";
                if (S.reduced) S.t = COLLAPSE.reduced;
                claimSingularity("about");
            }
        } else if (S.phase === "reform") {
            S.t -= S.reduced ? step : step * 2;
            if (S.t <= 0) {
                S.phase = "done";
                S.t = -1;
                document.querySelector<HTMLElement>(".about-scroll")?.removeAttribute("data-collapse");
            }
        }

        const t = S.t;
        const reduced = S.reduced;
        // Reduced motion: no dissolve; a veil over About and the still hole (its settled matter at one moment) over that.
        const ct = reduced || t < 0 ? -1 : t;
        collapseUniforms.uCT.value = ct;
        const v = reduced ? smooth(t / COLLAPSE.reduced) : 0;
        S.veil = v;
        veil.visible = v > 0;
        (veil.material as THREE.ShaderMaterial).uniforms.uA.value = v;

        // The hole forms: shadow, ring, inner disc.
        const H = COLLAPSE.hole;
        const st = singularity.state;
        st.x = H.x;
        st.y = H.y;
        st.depth = H.depth;
        st.shadowFinal = H.shadow;
        st.inc = COLLAPSE.disc.inc;
        st.roll = COLLAPSE.disc.roll;
        st.lens = COLLAPSE.disc.lens;
        const tt = reduced ? (t >= 0 ? D : -1) : t;
        st.shadow = tt < 0 ? 0 : H.shadow * smooth((tt - COLLAPSE.shadow[0]) / (COLLAPSE.shadow[1] - COLLAPSE.shadow[0]));
        st.ring = tt < 0 ? 0 : win(tt, COLLAPSE.ring);
        st.disc = tt < 0 ? 0 : win(tt, COLLAPSE.innerDisc);
        st.tau = reduced ? D : Math.max(0, t);
        st.intensity = reduced ? v : 1;
        syncSingularityUniforms(COLLAPSE.disc.rMin, COLLAPSE.disc.rMax, COLLAPSE.disc.rate, built.slots);
        particleUniforms.uHandoff.value = tt >= D ? 1 : 0;

        // The push toward the hole, along the ray through it. The hole is not part of About's world: it is the destination, so it keeps
        // its stated screen size (its shadow, ring and the orbits all read the same radius).
        const push = tt < 0 ? 0 : smooth(Math.min(tt, D) / D);
        const k = 1 + (COLLAPSE.push - 1) * push;
        const delta0 = H.depth * (1 - 1 / k);
        run.dir.set((H.x - 688) * PXU, -(H.y - 384) * PXU, -1).normalize();
        const shift = collapseUniforms.uDolly.value.copy(run.dir).multiplyScalar(-delta0 * Math.hypot((H.x - 688) * PXU, (H.y - 384) * PXU, 1));
        if (about) about.position.copy(shift);
        holeFrame.current?.position.copy(shift).negate();

        // Draws.
        const px = (size.height * gl.getPixelRatio()) / framing.hd;
        draw.update(new THREE.Vector4(framing.cx, framing.cy, framing.wd, framing.hd), gl.getDrawingBufferSize(new THREE.Vector2()), px);
        draw.buffer.visible = tt >= D;
        if (reduced) draw.shadow.visible = false;
        let live = 0;
        const counts: Record<string, number> = {};
        for (const e of built.emitters) {
            e.material.uniforms.uPx.value = px;
            if (e.name === "planet") {
                e.material.uniforms.uPTex.value = planetView.texture;
            }
            if (e.name.endsWith("clouds") && nebulaView.rig) e.material.uniforms.uBloom.value = nebulaView.rig.bloom;
            const n = e.update(ct);
            counts[e.name] = n;
            live += n;
        }
        for (const p of built.inPlace) {
            if (ct < 0) continue;
            const born = countAtMost(p.births, ct);
            const recent = born - countAtMost(p.births, absorbedSince(ct));
            const surv = p.k > 0 ? Math.floor(born / p.k) : 0;
            const n = Math.round(recent * (p.k > 0 ? 1 - 1 / p.k : 1)) + (tt >= D ? 0 : surv);
            counts[p.name] = n;
            live += n;
        }
        if (tt >= D) {
            counts.singularity = built.slots;
            live += built.slots;
        }
        S.live = live;
        S.counts = counts;
        S.peak = Math.max(S.peak, live);
        S.cap = COLLAPSE.liveCap[quality];
        if (live > S.cap && !S.overCap) {
            S.overCap = true;
            if (process.env.NODE_ENV !== "production" || reviewParams()) console.warn(`[about] collapse: ${live} live particles, over the cap of ${S.cap}`);
        }

        // Surfaces whose window has passed stop drawing (their fragments would all be discarded); the populations that are particles stay.
        if (about) {
            about.traverse((o) => {
                const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
                const w = m?.uniforms?.uWin?.value as THREE.Vector2 | undefined;
                if (!w || m?.uniforms?.uSurv || m?.uniforms?.uSurvStart) return;
                const gone = ct >= 0 && ct > w.y + 0.05;
                if (gone && o.visible) {
                    o.visible = false;
                    run.hidden.add(o);
                } else if (!gone && run.hidden.has(o)) {
                    o.visible = true;
                    run.hidden.delete(o);
                }
            });
        }
        if (S.phase === "done") {
            if (about) about.position.set(0, 0, 0);
            collapseUniforms.uDolly.value.set(0, 0, 0);
            particleUniforms.uHandoff.value = 0;
            veil.visible = false;
            releaseSingularity("about");
        }
    }, -40);

    if (!built) return null;
    return (
        <group name="about-collapse">
            {built.emitters.map((e) => (
                <primitive key={e.name} object={e.group} />
            ))}
            {/* The hole's frame: About's world is pushed toward the hole, the hole itself stays where it is. */}
            <group ref={holeFrame}>
                <primitive object={draw.shadow} />
                <primitive object={draw.buffer} />
                <primitive object={veil} />
                <primitive object={draw.hole} />
            </group>
        </group>
    );
}

declare global {
    interface Window {
        /** Review builds with ?aboutCollapse=1 only: the collapse's state, and a clock jump for the tests. */
        __collapse?: { state: typeof collapseState; jump: (t: number) => void };
    }
}
