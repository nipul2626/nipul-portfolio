"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { PORTRAIT } from "@/config/about";
import { CENTRE, designToWorld, PXU } from "@/config/arrival";
import { pointer, useExperience } from "@/state/experience";
import { framing } from "@/three/scenes/arrival/interaction";
import { viaAboutManager } from "../assets";
import { aboutMotion } from "../clock";
import { buildPortraitPoints, readPixels } from "./portraitPoints";
import { BODY_FRAGMENT, BODY_VERTEX, PORTRAIT_FRAGMENT, PORTRAIT_VERTEX } from "./portraitShaders";

/** Face centre in design px (blueprint section 2). The cursor tilt and the breathing turn about it. */
const FACE = { x: 387, y: 296 };

/** Shared state other About modules read (the transition in 4B-4 writes `formed`). */
export const portraitState = { formed: 1, points: 0, sparkle: 0 };

/**
 * The About portrait (blueprint section 3): about 165,000 points (base and sparkle) from the supplied photo, lifted into relief, lit warm
 * from the left with a magenta-violet rim on the right, breathing and dissolving at its edge, over a soft dark body. Nothing about the
 * face is generated or reshaped; the points sample the cleaned photo exactly.
 */
export function PortraitField() {
    const [colour, data] = useLoader(THREE.TextureLoader, [PORTRAIT.colour, PORTRAIT.data], viaAboutManager);
    const quality = useExperience((s) => s.quality);
    const gl = useThree((s) => s.gl);
    const tilt = useRef<THREE.Group>(null);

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

    const geometry = useMemo(() => {
        const dataPx = readPixels(textures.data.image as HTMLImageElement);
        const colourPx = readPixels(textures.colour.image as HTMLImageElement);
        return buildPortraitPoints(dataPx, colourPx, PORTRAIT.points[quality], PORTRAIT.sparkle[quality]);
    }, [textures, quality]);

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
            uFormed: { value: 1 },
        };
    }, [textures, quality]);

    const materials = useMemo(() => {
        const make = (sparkle: boolean) =>
            new THREE.ShaderMaterial({
                vertexShader: PORTRAIT_VERTEX,
                fragmentShader: PORTRAIT_FRAGMENT,
                uniforms: { ...uniforms, uSparkle: { value: sparkle ? 1 : 0 } },
                transparent: true,
                depthWrite: false,
                blending: sparkle ? THREE.AdditiveBlending : THREE.NormalBlending,
            });
        const body = new THREE.ShaderMaterial({
            vertexShader: BODY_VERTEX,
            fragmentShader: BODY_FRAGMENT,
            uniforms: { uData: uniforms.uData, uAlpha: { value: PORTRAIT.bodyAlpha }, uFormed: uniforms.uFormed },
            transparent: true,
            depthWrite: false,
        });
        return { base: make(false), sparkle: make(true), body };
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

    // The tilt turns about the face, at the portrait's depth.
    const pivot = useMemo(() => new THREE.Vector3(...designToWorld(FACE.x, FACE.y, PORTRAIT.depth)), []);

    useEffect(() => {
        portraitState.points = geometry.base.getAttribute("position").count;
        portraitState.sparkle = geometry.sparkle.getAttribute("position").count;
        return () => {
            geometry.base.dispose();
            geometry.sparkle.dispose();
        };
    }, [geometry]);
    useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
    useEffect(() => () => bodyPlane.dispose(), [bodyPlane]);
    useEffect(() => () => void [colour, data].forEach((t) => t.dispose()), [colour, data]);

    const tiltState = useRef({ x: 0, y: 0 });
    useFrame((state, delta) => {
        uniforms.uTime.value = aboutMotion.t;
        uniforms.uFormed.value = portraitState.formed;
        // Device px per design px on screen (the framing's window height in design px fills the drawing buffer's height).
        uniforms.uPx.value = (state.size.height * gl.getPixelRatio()) / framing.hd;

        // Cursor tilt, at most 1.2 degrees, eased; off under reduced motion and for touch (touch never sets pointer.active).
        const { reducedMotion } = useExperience.getState();
        const live = pointer.active && !reducedMotion;
        const max = THREE.MathUtils.degToRad(PORTRAIT.tilt);
        const k = 1 - Math.exp(-Math.min(delta, 0.1) * 2.5);
        const ts = tiltState.current;
        ts.x += ((live ? -pointer.rawY * max : 0) - ts.x) * k;
        ts.y += ((live ? pointer.rawX * max : 0) - ts.y) * k;
        if (tilt.current) tilt.current.rotation.set(ts.x, ts.y, 0);
    }, -50);

    return (
        <group position={pivot} name="about-portrait">
            <group ref={tilt}>
                <group position={[-pivot.x, -pivot.y, -pivot.z]}>
                    <mesh geometry={bodyPlane} material={materials.body} renderOrder={10} frustumCulled={false} />
                    <points geometry={geometry.base} material={materials.base} renderOrder={11} frustumCulled={false} />
                    <points geometry={geometry.sparkle} material={materials.sparkle} renderOrder={12} frustumCulled={false} />
                </group>
            </group>
        </group>
    );
}
