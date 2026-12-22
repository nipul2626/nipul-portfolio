"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ENVIRONMENT, PORTRAIT } from "@/config/about";
import { designToWorld, PXU } from "@/config/arrival";
import { pointer, useExperience } from "@/state/experience";
import { framing } from "@/three/scenes/arrival/interaction";
import { viaAboutManager } from "../assets";
import { aboutMotion } from "../clock";
import { collapseUniforms, windowOf } from "../collapse/dissolve";
import { portraitState } from "../portrait/PortraitField";
import { NebulaRig } from "./nebulaRig";
import { COMPOSE_FRAGMENT, QUAD_VERTEX } from "./nebulaShaders";
import { useAboutQuality } from "../quality";

/** Margin (design px) the offscreen passes draw around the visible window, for the parallax and the cursor's push. */
const MARGIN = 24;
/** Phones and portrait screens scroll the content over a scrim instead (about.css); the nebula is not held back there. */
const STACKED = "(max-width: 899px), (orientation: portrait)";

/** Exported for tests and the transition (4B-4): where the content rectangle is, in design px (z = 0: none). */
export const nebulaState = { panel: new THREE.Vector4(), opacity: 1 };
/** 4B-5: what the collapse's cloud particles sample (the layers' own light targets, and the design rectangle they cover). */
export const nebulaView = { rig: null as NebulaRig | null };

/**
 * About's nebula (blueprint section 4): one loop of clouds, filaments and embers along the 14 guides, in two layers (far, behind the
 * planet; near, over the portrait's dissolve band), lit by its own bloom and by the portrait's glow.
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

    const { far, near, quadGeometry } = useMemo(() => {
        const make = (isNear: boolean) =>
            new THREE.ShaderMaterial({
                vertexShader: QUAD_VERTEX,
                fragmentShader: COMPOSE_FRAGMENT,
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
                    uExposure: { value: ENVIRONMENT.exposure },
                    uBloomK: { value: ENVIRONMENT.bloom },
                },
                transparent: true,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                depthTest: true,
                toneMapped: false,
            });
        return { far: make(false), near: make(true), quadGeometry: new THREE.PlaneGeometry(1, 1) };
    }, [rig, data]);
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
    const live = useRef({ px: 0, py: 0, cur: 0, panelAt: -1, stacked: false });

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
        const rw = framing.wd + MARGIN * 2;
        const rh = framing.hd + MARGIN * 2;
        rig.texPx = texPx;
        rig.rect.set(framing.cx - rw / 2, framing.cy - rh / 2, rw, rh);
        rig.resize(Math.ceil(rw * texPx), Math.ceil(rh * texPx), 0.25);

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

        // Cursor: parallax (8 px near, 2 px far) and the local push of the flow; off under reduced motion and for touch.
        const reduced = useExperience.getState().reducedMotion;
        const on = pointer.active && !reduced;
        const k = 1 - Math.exp(-Math.min(delta, 0.1) * 2.0);
        L.px += ((on ? pointer.rawX : 0) - L.px) * k;
        L.py += ((on ? pointer.rawY : 0) - L.py) * k;
        L.cur += ((on ? 1 : 0) - L.cur) * k;
        (rig.cloud.uniforms.uCur.value as THREE.Vector4).set(
            framing.cx + (pointer.rawX * framing.wd) / 2,
            framing.cy - (pointer.rawY * framing.hd) / 2,
            L.cur,
            0,
        );

        rig.render(gl, aboutMotion.t, aboutMotion.step, { forceClouds: aboutMotion.frozen, glow: 0.22 * portraitState.formed });

        // Place the two quads over the rectangle the passes covered, at their depths, shifted by the parallax.
        const place = (mesh: THREE.Mesh | null, mat: THREE.ShaderMaterial, depth: number, shift: number) => {
            if (!mesh) return;
            const r = rig.rect;
            const [x, y, z] = designToWorld(r.x + r.z / 2 + L.px * shift, r.y + r.w / 2 - L.py * shift, depth);
            mesh.position.set(x, y, z);
            mesh.scale.set(r.z * PXU * depth, r.w * PXU * depth, 1);
            (mat.uniforms.uRect.value as THREE.Vector4).copy(r);
            mat.uniforms.uOpacity.value = nebulaState.opacity;
            mat.uniforms.uHold.value = portraitState.formed;
            mat.uniforms.uBloom.value = rig.bloom;
        };
        place(farMesh.current, far, ENVIRONMENT.depth.farNebula, 2);
        place(nearMesh.current, near, ENVIRONMENT.depth.nearNebula, 8);
    }, -60);

    return (
        <group name="about-nebula">
            <mesh ref={farMesh} geometry={quadGeometry} material={far} renderOrder={-38} frustumCulled={false} />
            <mesh ref={nearMesh} geometry={quadGeometry} material={near} renderOrder={-20} frustumCulled={false} />
        </group>
    );
}
