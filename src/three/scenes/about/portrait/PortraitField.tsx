"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { FORMATION, PORTRAIT, PORTRAIT_REPEL } from "@/config/about";
import { CENTRE, designToWorld, PXU } from "@/config/arrival";
import { framing } from "@/three/scenes/arrival/interaction";
import { reviewParams } from "@/three/scenes/arrival/review";
import { viaAboutManager } from "../assets";
import { aboutMotion } from "../clock";
import { buildPortraitPoints, readPixels, type Pixels } from "./portraitPoints";
import { PortraitRepel } from "./repel";
import { aboutCursor } from "../cursor";
import { story } from "../transition/Storyboard";
import { collapseUniforms, particleUniforms, windowOf } from "../collapse/dissolve";
import { BODY_FRAGMENT, BODY_VERTEX, MATTER_FRAGMENT, MATTER_VERTEX, PORTRAIT_FRAGMENT, PORTRAIT_VERTEX } from "./portraitShaders";
import { useAboutQuality } from "../quality";
import { phoneStory } from "../phoneStory";

/** The hero title's block in design px (its matter is part of what forms the portrait); the configured block if it is not in the page. */
function heroBlock(canvas: HTMLCanvasElement, out: THREE.Vector4) {
    const title = document.querySelector(".hero h1");
    const c = canvas.getBoundingClientRect();
    const r = title?.getBoundingClientRect();
    if (!r || r.width < 1 || c.width < 1) {
        out.set(...FORMATION.heroFallback);
        return;
    }
    const k = framing.hd / c.height;
    out.set(framing.cx + (r.left - c.left - c.width / 2) * k, framing.cy + (r.top - c.top - c.height / 2) * k, r.width * k, r.height * k);
}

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
/** 4B-5: the portrait's base points for the collapse (survivor slots, and each point's rank and place for the live count). */
export const portraitCollapse = { material: null as THREE.ShaderMaterial | null, geometry: null as THREE.BufferGeometry | null };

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

    const dataPx = useMemo(() => readPixels(textures.data.image as HTMLImageElement), [textures]);
    const geometry = useMemo(() => {
        const colourPx = readPixels(textures.colour.image as HTMLImageElement);
        return buildPortraitPoints(dataPx, colourPx, PORTRAIT.points[quality], PORTRAIT.sparkle[quality]);
    }, [textures, dataPx, quality]);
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
        };
    }, [textures, quality]);

    const materials = useMemo(() => {
        const make = (sparkle: boolean) =>
            new THREE.ShaderMaterial({
                vertexShader: PORTRAIT_VERTEX,
                fragmentShader: PORTRAIT_FRAGMENT,
                uniforms: {
                    ...uniforms,
                    ...particleUniforms,
                    uSparkle: { value: sparkle ? 1 : 0 },
                    uSurv: { value: new THREE.Vector3() },
                    uRepelBase: { value: 0 },
                },
                transparent: true,
                depthWrite: false,
                blending: sparkle ? THREE.AdditiveBlending : THREE.NormalBlending,
            });
        const body = new THREE.ShaderMaterial({
            vertexShader: BODY_VERTEX,
            fragmentShader: BODY_FRAGMENT,
            uniforms: {
                uData: uniforms.uData,
                uAlpha: { value: PORTRAIT.bodyAlpha },
                uFormT: uniforms.uFormT,
                uFormFade: uniforms.uFormFade,
                uLand: { value: new THREE.Vector2(...FORMATION.land) },
                uOrigin: uniforms.uOrigin,
                uSize: uniforms.uSize,
                uDepth: uniforms.uDepth,
                uRelief: uniforms.uRelief,
                uWin: uniforms.uWin,
                ...collapseUniforms,
            },
            transparent: true,
            depthWrite: false,
        });
        // The travelling matter: the travellers in flight (additive, as light), from Arrival's copies.
        const matter = new THREE.ShaderMaterial({
            vertexShader: MATTER_VERTEX,
            fragmentShader: MATTER_FRAGMENT,
            uniforms: {
                ...uniforms,
                uFlightRange: { value: new THREE.Vector2(...FORMATION.flight) },
                uSwirl: { value: FORMATION.swirl },
                uSources: { value: new THREE.Vector3(FORMATION.sources.nebula, FORMATION.sources.hero, FORMATION.sources.dust) },
                uHero: { value: new THREE.Vector4(...FORMATION.heroFallback) },
                uWindow: { value: new THREE.Vector4(0, 0, 1376, 768) },
                uCapFull: { value: null },
                uCapPlain: { value: null },
                uCapFrame: { value: new THREE.Vector4(688, 384, 1376, 768) },
                uHasCap: { value: 0 },
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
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

    // The travellers are the first points of the base buffer: the matter pass draws them from the same attributes.
    const travellers = useMemo(() => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", geometry.base.getAttribute("position"));
        g.setAttribute("aForm", geometry.base.getAttribute("aForm"));
        g.setDrawRange(0, geometry.travellers);
        return g;
    }, [geometry]);

    useEffect(() => {
        portraitState.points = geometry.base.getAttribute("position").count;
        portraitState.sparkle = geometry.sparkle.getAttribute("position").count;
        portraitState.travellers = geometry.travellers;
        portraitCollapse.material = materials.base;
        portraitCollapse.geometry = geometry.base;
        materials.base.uniforms.uRepelBase.value = 0;
        materials.sparkle.uniforms.uRepelBase.value = geometry.base.getAttribute("position").count;
        return () => {
            geometry.base.dispose();
            geometry.sparkle.dispose();
            travellers.dispose();
        };
    }, [geometry, travellers, materials]);
    useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
    useEffect(() => () => bodyPlane.dispose(), [bodyPlane]);
    useEffect(() => () => void [colour, data].forEach((t) => t.dispose()), [colour, data]);

    const matterRef = useRef<THREE.Points>(null);
    const wasFlying = useRef(false);
    useFrame((state, delta) => {
        uniforms.uTime.value = aboutMotion.t;
        uniforms.uFormT.value = portraitState.formT;
        uniforms.uFormFade.value = portraitState.fade * phoneStory.dim;
        // The matter flies only while the portrait forms (or unforms), from Arrival's copies when they exist.
        const flying = portraitState.formT < FORMATION.land[1] + 0.05;
        matterRef.current && (matterRef.current.visible = flying);
        if (flying && !wasFlying.current) heroBlock(state.gl.domElement, materials.matter.uniforms.uHero.value as THREE.Vector4);
        wasFlying.current = flying;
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
