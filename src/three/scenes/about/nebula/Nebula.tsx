"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ABOUT_REVEAL, ENVIRONMENT, NEBULA_WAKE, PORTRAIT } from "@/config/about";
import { ABOUT_TO_SKILLS, smoothPart } from "@/config/aboutToSkills";
import { designToWorld, PXU } from "@/config/arrival";
import { framing } from "@/three/scenes/arrival/interaction";
import { viaAboutManager } from "../assets";
import { aboutMotion } from "../clock";
import { aboutCursor } from "../cursor";
import { collapseUniforms, drawnUniforms, windowOf } from "../collapse/dissolve";
import { portraitState } from "../portrait/PortraitField";
import { planetState } from "../env/AboutPlanet";
import { NebulaRig } from "./nebulaRig";
import { COMPOSE_FRAGMENT, QUAD_VERTEX, WAKE } from "./nebulaShaders";
import { useAboutQuality } from "../quality";

/** Margin (design px) the offscreen passes draw around the visible window, for the cursor's push at the edges. */
const MARGIN = 24;
/** Phones and portrait screens scroll the content over a scrim instead (about.css); the nebula is not held back there. */
const STACKED = "(max-width: 899px), (orientation: portrait)";

/**
 * Advances the cursor's wake: the newest place follows the cursor with its eased presence (stronger and wider when it moves); every
 * `spacing` px of movement a new place is kept, and older places fade over `life` s. Then (refinement 2) the live places are packed,
 * newest first, into `live` (their count in `n`) with the box they can reach, so the shader loops over those only and skips every pixel
 * outside the box. Once the cursor has gone and the places have faded, n is 0 and the wake costs nothing. No allocation.
 */
type Wake = { places: THREE.Vector4[]; live: THREE.Vector4[]; n: number; box: THREE.Vector4; lastX: number; lastY: number };
function stepWake(w: Wake, delta: number) {
    const W = NEBULA_WAKE;
    const c = aboutCursor;
    const dt = Math.min(Math.max(delta, 0), 0.1);
    const fade = Math.exp(-dt / W.life);
    const places = w.places;
    for (let i = 1; i < places.length; i++) {
        places[i].z *= fade;
        if (places[i].z < 1e-3) places[i].z = 0;
    }
    const moving = Math.min(1, c.speed / W.speedRef);
    if (c.on > 0) {
        if (Math.hypot(c.x - w.lastX, c.y - w.lastY) > W.spacing && places[0].z > 0) {
            // keep the current place behind the cursor: shift the older ones down (the oldest is dropped)
            for (let i = places.length - 1; i > 0; i--) places[i].copy(places[i - 1]);
            w.lastX = c.x;
            w.lastY = c.y;
        }
        places[0].set(c.x, c.y, c.on * (0.45 + 0.55 * moving), W.radius[0] + (W.radius[1] - W.radius[0]) * moving);
    } else {
        places[0].z *= fade;
        if (places[0].z < 1e-3) places[0].z = 0;
        w.lastX = c.x;
        w.lastY = c.y;
    }
    // pack the live places and the box they reach (2.5 radii, plus the push)
    let n = 0;
    w.box.set(1e9, 1e9, -1e9, -1e9);
    for (let i = 0; i < places.length; i++) {
        const p = places[i];
        if (p.z <= 0) continue;
        w.live[n++].copy(p);
        const r = p.w * 2.5 + W.push + W.swirl;
        w.box.set(Math.min(w.box.x, p.x - r), Math.min(w.box.y, p.y - r), Math.max(w.box.z, p.x + r), Math.max(w.box.w, p.y + r));
    }
    w.n = n;
}

/**
 * 4C perf: the compose quads' material options (both layers: one program). Shared with the program warm-up (prepare/programs.ts), so the
 * program compiled ahead of the transition is exactly the one drawn here.
 */
export const COMPOSE_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: QUAD_VERTEX,
    fragmentShader: COMPOSE_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
};

/** Exported for tests and the transition (4B-4): where the content rectangle is, in design px (z = 0: none). */
export const nebulaState = {
    panel: new THREE.Vector4(),
    opacity: 1,
    /** 4C: the Arrival-to-About clock while About's nebula forms out of Arrival's matter (ABOUT_REVEAL); 99 = formed. */
    reveal: 99,
};
/** 4B-5: what the collapse's cloud particles sample (the layers' own light targets, and the design rectangle they cover). */
export const nebulaView = { rig: null as NebulaRig | null };

/**
 * About's nebula (blueprint section 4; refinement 2): clouds, bundled strands, knots and embers along the guides, in two layers (far,
 * behind the planet; near, over the portrait's dissolve band), lit by its own bloom and by the portrait's glow.
 */
export function Nebula() {
    const gl = useThree((s) => s.gl);
    const size = useThree((s) => s.size);
    const quality = useAboutQuality();
    const [colour, data] = useLoader(THREE.TextureLoader, [PORTRAIT.colour, PORTRAIT.data], viaAboutManager);

    const rig = useMemo(
        () => new NebulaRig(quality, { colour, data, origin: PORTRAIT.origin, size: PORTRAIT.size }),
        [quality, colour, data],
    );
    useEffect(() => {
        nebulaView.rig = rig;
        return () => {
            if (nebulaView.rig === rig) nebulaView.rig = null;
            rig.dispose();
        };
    }, [rig]);

    // 4B-R2: the cursor's wake, shared by both layers: recent places (x, y, strength, radius), the newest first. Allocated once.
    const wake = useMemo<Wake>(
        () => ({
            places: Array.from({ length: WAKE }, () => new THREE.Vector4()),
            live: Array.from({ length: WAKE }, () => new THREE.Vector4()),
            n: 0,
            box: new THREE.Vector4(),
            lastX: 0,
            lastY: 0,
        }),
        [],
    );
    const { far, near, quadGeometry } = useMemo(() => {
        const make = (isNear: boolean) =>
            new THREE.ShaderMaterial({
                ...COMPOSE_MATERIAL,
                uniforms: {
                    uCloud: { value: (isNear ? rig.near : rig.far).texture },
                    uLight: { value: rig.light.texture },
                    uBloom: { value: rig.bloom },
                    uData: { value: data },
                    uRect: { value: new THREE.Vector4() },
                    uOrigin: { value: new THREE.Vector2(...PORTRAIT.origin) },
                    uSize: { value: new THREE.Vector2(...PORTRAIT.size) },
                    uNear: { value: isNear ? 1 : 0 },
                    uOpacity: { value: 1 },
                    uHold: { value: 1 },
                    uLayerDepth: { value: isNear ? ENVIRONMENT.depth.nearNebula : ENVIRONMENT.depth.farNebula },
                    uWin: { value: windowOf(isNear ? "nearClouds" : "farClouds") },
                    ...collapseUniforms,
                    ...drawnUniforms,
                    uExposure: { value: ENVIRONMENT.exposure },
                    uWake: { value: wake.live },
                    uWakeK: { value: new THREE.Vector4() },
                    uWakeN: { value: 0 },
                    uWakeBox: { value: wake.box },
                    uDisc: { value: new THREE.Vector3() },
                    uPanel: { value: nebulaState.panel },
                    uPanelKeep: { value: ENVIRONMENT.readability.near },
                    uPanelFall: { value: ENVIRONMENT.readability.falloff },
                    uBloomK: { value: ENVIRONMENT.bloom },
                    uReveal: { value: new THREE.Vector3(99, ABOUT_REVEAL.edge, ABOUT_REVEAL.flare) },
                },
            });
        return { far: make(false), near: make(true), quadGeometry: new THREE.PlaneGeometry(1, 1) };
    }, [rig, data, wake]);
    useEffect(
        () => () => {
            far.dispose();
            near.dispose();
            quadGeometry.dispose();
        },
        [far, near, quadGeometry],
    );

    const farMesh = useRef<THREE.Mesh>(null);
    const nearMesh = useRef<THREE.Mesh>(null);
    const live = useRef({ panelAt: -1, stacked: false });

    useEffect(() => {
        const mq = window.matchMedia(STACKED);
        const set = () => {
            live.current.stacked = mq.matches;
            live.current.panelAt = -1;
        };
        set();
        mq.addEventListener("change", set);
        window.addEventListener("resize", set);
        return () => {
            mq.removeEventListener("change", set);
            window.removeEventListener("resize", set);
        };
    }, []);

    useFrame((state, delta) => {
        const dpr = gl.getPixelRatio();
        const scale = ENVIRONMENT.nebulaScale[quality];
        // Screen-sized targets: the visible window plus a margin, at a fraction of the screen's device pixels.
        const devPerDesign = (size.height * dpr) / framing.hd;
        const texPx = devPerDesign * scale;
        const lightPx = devPerDesign * ENVIRONMENT.lightScale[quality];
        const rw = framing.wd + MARGIN * 2;
        const rh = framing.hd + MARGIN * 2;
        rig.texPx = texPx;
        rig.lightPx = lightPx;
        rig.rect.set(framing.cx - rw / 2, framing.cy - rh / 2, rw, rh);
        rig.resize(Math.ceil(rw * texPx), Math.ceil(rh * texPx), Math.ceil(rw * lightPx), Math.ceil(rh * lightPx), 0.25);

        // Content rectangle (desktop layout only), read twice a second.
        const L = live.current;
        const now = state.clock.elapsedTime;
        if (L.stacked) nebulaState.panel.set(0, 0, 0, 0);
        else if (now - L.panelAt > 0.5 || L.panelAt < 0) {
            L.panelAt = now;
            const el = document.querySelector(".about-panel");
            const canvas = gl.domElement.getBoundingClientRect();
            if (el && canvas.width > 0) {
                const r = el.getBoundingClientRect();
                const k = framing.wd / canvas.width;
                const x0 = framing.cx - framing.wd / 2 + (r.left - canvas.left) * k;
                const y0 = framing.cy - framing.hd / 2 + (r.top - canvas.top) * k;
                nebulaState.panel.set(x0, y0, r.width * k, r.height * k);
            } else nebulaState.panel.set(0, 0, 0, 0);
        }
        (rig.cloud.uniforms.uPanel.value as THREE.Vector4).copy(nebulaState.panel);

        // 4B-R2: the cursor acts on the matter near it only (no parallax: the layers never move with it). aboutCursor.on is 0 under reduced
        // motion, for touch, during transitions and the collapse.
        stepWake(wake, delta);
        const W = NEBULA_WAKE;
        near.uniforms.uWakeN.value = wake.n;
        far.uniforms.uWakeN.value = wake.n;
        (near.uniforms.uWakeK.value as THREE.Vector4).set(W.swirl, W.push, W.brighten, 0);
        (far.uniforms.uWakeK.value as THREE.Vector4).set(W.swirl * W.farScale, W.push * W.farScale, W.brighten * W.farScale, 0);
        // Refinement 2: the planet's disc (it moves in the transition) stays clear of the nebula in front of it.
        const disc = planetState.opacity > 0.01 ? planetState.r : 0;
        (near.uniforms.uDisc.value as THREE.Vector3).set(planetState.x, planetState.y, disc);
        (far.uniforms.uDisc.value as THREE.Vector3).set(planetState.x, planetState.y, disc);

        // S5: once the last clouds have come apart their light is not drawn again (their matter keeps the last picture it left from).
        if (collapseUniforms.uCT.value > Math.max(ABOUT_TO_SKILLS.windows.nearClouds[1], ABOUT_TO_SKILLS.windows.farClouds[1]) + 0.1) return;
        rig.render(gl, aboutMotion.t, aboutMotion.step, { forceClouds: aboutMotion.frozen, glow: 0.22 * portraitState.formed * (1 - smoothPart(collapseUniforms.uCT.value, [0.8, 3.2])) });

        // Place the two quads over the rectangle the passes covered, at their depths.
        const place = (mesh: THREE.Mesh | null, mat: THREE.ShaderMaterial, depth: number) => {
            if (!mesh) return;
            const r = rig.rect;
            const [x, y, z] = designToWorld(r.x + r.z / 2, r.y + r.w / 2, depth);
            mesh.position.set(x, y, z);
            mesh.scale.set(r.z * PXU * depth, r.w * PXU * depth, 1);
            (mat.uniforms.uRect.value as THREE.Vector4).copy(r);
            mat.uniforms.uOpacity.value = nebulaState.opacity;
            (mat.uniforms.uReveal.value as THREE.Vector3).x = nebulaState.reveal;
            mat.uniforms.uHold.value = portraitState.formed;
            mat.uniforms.uBloom.value = rig.bloom;
        };
        place(farMesh.current, far, ENVIRONMENT.depth.farNebula);
        place(nearMesh.current, near, ENVIRONMENT.depth.nearNebula);
    }, -60);

    return (
        <group name="about-nebula">
            <mesh ref={farMesh} geometry={quadGeometry} material={far} renderOrder={-38} frustumCulled={false} />
            <mesh ref={nearMesh} geometry={quadGeometry} material={near} renderOrder={-20} frustumCulled={false} />
        </group>
    );
}
