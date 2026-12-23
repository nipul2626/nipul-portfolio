"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { FORMATION, PORTRAIT, PORTRAIT_REPEL } from "@/config/about";
import { ABOUT_TO_SKILLS } from "@/config/aboutToSkills";
import { CENTRE, designToWorld, PXU } from "@/config/arrival";
import { framing } from "@/three/scenes/arrival/interaction";
import { reviewParams } from "@/three/scenes/arrival/review";
import { viaAboutManager } from "../assets";
import { aboutMotion } from "../clock";
import { preparedPortrait, type Pixels } from "./portraitPoints";
import { PortraitRepel } from "./repel";
import { aboutCursor } from "../cursor";
import { story } from "../transition/Storyboard";
import { collapseUniforms, particleUniforms, windowOf } from "../collapse/dissolve";
import { BODY_FRAGMENT, BODY_VERTEX, MATTER_FRAGMENT, MATTER_VERTEX, PORTRAIT_FRAGMENT, PORTRAIT_VERTEX } from "./portraitShaders";
import { useAboutQuality } from "../quality";
import { phoneStory } from "../phoneStory";

/** Face centre in design px (blueprint section 2). The breathing turns about it. */
const FACE = { x: 387, y: 296 };

/** The portrait's relief (design px toward the camera) under a design point, from the data picture's G; 0 off the picture. */
function reliefAt(px: Pixels, x: number, y: number) {
    const u = (x - PORTRAIT.origin[0]) / PORTRAIT.size[0];
    const v = (y - PORTRAIT.origin[1]) / PORTRAIT.size[1];
    if (!(u >= 0 && v >= 0 && u < 1 && v < 1)) return 0;
    const i = (Math.floor(v * px.height) * px.width + Math.floor(u * px.width)) * 4;
    return (px.data[i + 1] / 255) * PORTRAIT.relief;
}

/**
 * Shared state. The storyboard (4B-4) writes `formT` (formation time, s: points show once their matter has landed; 99 = formed), `fade`
 * (reduced motion: the whole portrait fades instead) and `formed` (0..1, for the nebula's glow about the face).
 */
export const portraitState = { formed: 1, formT: 99, fade: 1, points: 0, sparkle: 0, travellers: 0 };

/**
 * 4C perf: the portrait's material options (shaders and states; base and sparkle differ only in blending, so they share a program). Shared
 * with the program warm-up (prepare/programs.ts), so the programs compiled ahead of the transition are exactly the ones drawn here.
 */
export const PORTRAIT_MATERIALS: Record<"base" | "sparkle" | "body" | "matter", THREE.ShaderMaterialParameters> = {
    base: { vertexShader: PORTRAIT_VERTEX, fragmentShader: PORTRAIT_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.NormalBlending },
    sparkle: { vertexShader: PORTRAIT_VERTEX, fragmentShader: PORTRAIT_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
    body: { vertexShader: BODY_VERTEX, fragmentShader: BODY_FRAGMENT, transparent: true, depthWrite: false },
    matter: { vertexShader: MATTER_VERTEX, fragmentShader: MATTER_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
};

/**
 * The About portrait (blueprint section 3): about 165,000 points (base and sparkle) from the supplied photo, lifted into relief, lit warm
 * from the left with a magenta-violet rim on the right, breathing and dissolving at its edge, over a soft dark body. Nothing about the
 * face is generated or reshaped; the points sample the cleaned photo exactly.
 */
export function PortraitField() {
    const [colour, data] = useLoader(THREE.TextureLoader, [PORTRAIT.colour, PORTRAIT.data], viaAboutManager);
    const quality = useAboutQuality();
    const gl = useThree((s) => s.gl);

    const textures = useMemo(() => {
        for (const t of [colour, data]) {
            // Display values in, display values out (as Arrival's shaders); no mipmaps needed for point sampling.
            t.colorSpace = THREE.NoColorSpace;
            t.generateMipmaps = false;
            t.minFilter = THREE.LinearFilter;
            t.magFilter = THREE.LinearFilter;
            // uv (0, 0) is the picture's top-left, as the CPU reads it (portraitPoints.ts).
            t.flipY = false;
            t.needsUpdate = true;
        }
        return { colour, data };
    }, [colour, data]);

    // 4C perf: built ahead of the transition (prepare/AboutPrepare.tsx) and kept for the session; the same points as before.
    const preparedPoints = useMemo(
        () => preparedPortrait(textures.colour, textures.data, PORTRAIT.points[quality], PORTRAIT.sparkle[quality]),
        [textures, quality],
    );
    const geometry = preparedPoints.points;
    const dataPx = preparedPoints.dataPx;
    // 4B-R1: every point's spring, on the GPU (base points first, then the sparkle layer's).
    const repel = useMemo(() => new PortraitRepel([geometry.base, geometry.sparkle], textures.data), [geometry, textures]);
    useEffect(() => {
        if (reviewParams()) window.__repel = { measure: (x?: number, y?: number) => repel.measure(gl, x, y) };
        return () => {
            if (reviewParams()) delete window.__repel;
            repel.dispose();
        };
    }, [repel, gl]);

    const uniforms = useMemo(() => {
        const d = PORTRAIT.depth;
        return {
            uColour: { value: textures.colour },
            uData: { value: textures.data },
            uOrigin: { value: new THREE.Vector2(...PORTRAIT.origin) },
            uSize: { value: new THREE.Vector2(...PORTRAIT.size) },
            uDepth: { value: d },
            uRelief: { value: PORTRAIT.relief * PXU * d },
            uPxu: { value: PXU },
            uCentre: { value: new THREE.Vector2(CENTRE.x, CENTRE.y) },
            uFace: { value: new THREE.Vector2(FACE.x, FACE.y) },
            uTime: { value: 0 },
            uBand: { value: PORTRAIT.band },
            uCycle: { value: new THREE.Vector2(...PORTRAIT.bandCycle) },
            uSprite: { value: PORTRAIT.sprite[quality] },
            uPx: { value: 1 },
            uFormT: { value: 99 },
            uFormFade: { value: 1 },
            uWin: { value: windowOf("portrait") },
            uRepel: { value: null as THREE.Texture | null },
            uRepelOn: { value: 0 },
            uRepelLook: { value: new THREE.Vector3(PORTRAIT_REPEL.depthScale, PORTRAIT_REPEL.depthDim, PORTRAIT_REPEL.glow) },
            // 4C: how a landed grain comes into focus (portraitShaders.ts formScatter / blurredPhoto).
            uResolve: { value: new THREE.Vector3(FORMATION.resolve[0], FORMATION.resolve[1], FORMATION.scatter) },
            uBlur: { value: FORMATION.blur },
        };
    }, [textures, quality]);

    const materials = useMemo(() => {
        const make = (sparkle: boolean) =>
            new THREE.ShaderMaterial({
                ...(sparkle ? PORTRAIT_MATERIALS.sparkle : PORTRAIT_MATERIALS.base),
                uniforms: {
                    ...uniforms,
                    ...particleUniforms,
                    uSparkle: { value: sparkle ? 1 : 0 },
                    uShare: { value: ABOUT_TO_SKILLS.orbit.share },
                    uStory: { value: new THREE.Vector3() },
                    uRepelBase: { value: 0 },
                },
            });
        const body = new THREE.ShaderMaterial({
            ...PORTRAIT_MATERIALS.body,
            uniforms: {
                uData: uniforms.uData,
                uAlpha: { value: PORTRAIT.bodyAlpha },
                uFormT: uniforms.uFormT,
                uFormFade: uniforms.uFormFade,
                uLand: { value: new THREE.Vector2(...FORMATION.land) },
                uRankW: { value: new THREE.Vector3(...FORMATION.rank) },
                uOrigin: uniforms.uOrigin,
                uSize: uniforms.uSize,
                uDepth: uniforms.uDepth,
                uRelief: uniforms.uRelief,
                uWin: uniforms.uWin,
                ...collapseUniforms,
            },
        });
        // The travelling matter: the travellers in flight (additive, as light), from Arrival's copies (4C: the whole portrait).
        const matter = new THREE.ShaderMaterial({
            ...PORTRAIT_MATERIALS.matter,
            uniforms: {
                ...uniforms,
                uOrbit: { value: new THREE.Vector4(FORMATION.orbit[0], FORMATION.orbit[1], FORMATION.turns[0], FORMATION.turns[1]) },
                uTilt: { value: new THREE.Vector2(FORMATION.tilt, FORMATION.depth) },
                uWindow: { value: new THREE.Vector4(0, 0, 1376, 768) },
                uCapFull: { value: null },
                uCapPlain: { value: null },
                uCapFrame: { value: new THREE.Vector4(688, 384, 1376, 768) },
                uHasCap: { value: 0 },
            },
        });
        return { base: make(false), sparkle: make(true), body, matter };
    }, [uniforms]);

    // The body: a plane covering the picture just behind the back plane.
    const bodyPlane = useMemo(() => {
        const d = PORTRAIT.depth + 8;
        const [ox, oy] = PORTRAIT.origin;
        const [w, h] = PORTRAIT.size;
        const g = new THREE.PlaneGeometry(w * PXU * d, h * PXU * d);
        const c = designToWorld(ox + w / 2, oy + h / 2, d);
        g.translate(c[0], c[1], c[2]);
        return g;
    }, []);

    // The travellers are the first points of the base buffer: the matter pass draws them from the same attributes (prepared with them).
    const travellers = preparedPoints.travellers;

    useEffect(() => {
        portraitState.points = geometry.base.getAttribute("position").count;
        portraitState.sparkle = geometry.sparkle.getAttribute("position").count;
        portraitState.travellers = geometry.travellers;
        materials.base.uniforms.uRepelBase.value = 0;
        materials.sparkle.uniforms.uRepelBase.value = geometry.base.getAttribute("position").count;
        // 4C perf: the points belong to the session cache (prepare/cache.ts), which frees them; not disposed here.
    }, [geometry, travellers, materials]);
    useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
    useEffect(() => () => bodyPlane.dispose(), [bodyPlane]);
    useEffect(() => () => void [colour, data].forEach((t) => t.dispose()), [colour, data]);

    const matterRef = useRef<THREE.Points>(null);
    useFrame((state, delta) => {
        uniforms.uTime.value = aboutMotion.t;
        // S5: on phones the portrait's group has risen with the scroll; its matter still falls to the hole where the screen has it.
        (materials.base.uniforms.uStory.value as THREE.Vector3).y = phoneStory.rise * PXU * PORTRAIT.depth;
        uniforms.uFormT.value = portraitState.formT;
        uniforms.uFormFade.value = portraitState.fade * phoneStory.dim;
        // The matter flies only while the portrait forms, from Arrival's copies when they exist (until 0.2 s after the last landing).
        const flying = portraitState.formT < FORMATION.land[1] + 0.25;
        matterRef.current && (matterRef.current.visible = flying);
        if (flying) {
            const mu = materials.matter.uniforms;
            const c = story.copies;
            mu.uHasCap.value = c ? c.uniforms.uHas.value : 0;
            if (c) {
                mu.uCapFull.value = c.uniforms.uFull.value;
                mu.uCapPlain.value = c.uniforms.uPlain.value;
                (mu.uCapFrame.value as THREE.Vector4).copy(c.uniforms.uCap.value as THREE.Vector4);
            }
            (mu.uWindow.value as THREE.Vector4).set(framing.cx - framing.wd / 2, framing.cy - framing.hd / 2, framing.wd, framing.hd);
        }
        // Device px per design px on screen (the framing's window height in design px fills the drawing buffer's height).
        uniforms.uPx.value = (state.size.height * gl.getPixelRatio()) / framing.hd;

        // 4B-R1: the cursor pushes the points it is near (the portrait itself never moves or turns with it). Only once the portrait has
        // formed; the cursor's presence (aboutCursor.on) is already 0 under reduced motion, for touch, in transitions and the collapse.
        const R = PORTRAIT_REPEL;
        const c = aboutCursor;
        const formed = portraitState.formT >= 98 && portraitState.fade >= 0.999 ? 1 : 0;
        const force = c.on * formed * (1 + R.speedBoost * Math.min(1, c.speed / R.speedRef));
        // The cursor in the portrait's own design px (on phones and portrait screens its group rises with the scroll).
        const lx = c.x;
        const ly = c.y + phoneStory.rise;
        repel.step(gl, Math.min(delta, 0.1), lx, ly, reliefAt(dataPx, lx, ly) + R.lift, force);
        uniforms.uRepelOn.value = repel.active ? 1 : 0;
        uniforms.uRepel.value = repel.texture;
    }, -50);

    return (
        <group name="about-portrait">
            <mesh name="about-portrait-body" geometry={bodyPlane} material={materials.body} renderOrder={10} frustumCulled={false} />
            <points name="about-portrait-base" geometry={geometry.base} material={materials.base} renderOrder={11} frustumCulled={false} />
            <points name="about-portrait-sparkle" geometry={geometry.sparkle} material={materials.sparkle} renderOrder={12} frustumCulled={false} />
            <points ref={matterRef} name="about-portrait-matter" geometry={travellers} material={materials.matter} renderOrder={13} frustumCulled={false} />
        </group>
    );
}

declare global {
    interface Window {
        /** Review builds only: reads the repulsion's offsets back, for the tests. */
        __repel?: { measure: (x?: number, y?: number) => ReturnType<PortraitRepel["measure"]> };
    }
}
