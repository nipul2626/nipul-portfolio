"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ABOUT_ROCKS, RIDGES } from "@/config/about";
import { ASSETS, PXU, designToWorld } from "@/config/arrival";
import { aboutMotion } from "../clock";
import { GROUND_FRAGMENT, GROUND_VERTEX, preparedRidges } from "./ridges";
import { collapseUniforms, windowOf } from "../collapse/dissolve";
import { useAboutQuality } from "../quality";

const TAU = Math.PI * 2;

/** Shared state the transition (4B-4) writes: the ridges' rise and opacity. */
export const groundState = { rise: 0, opacity: 1 };
/** 4B-5: the ground's surfaces for the collapse's emitters (geometry, depth, window; the rocks' meshes, which move). */
export const groundCollapse = {
    ridges: [] as { geometry: THREE.BufferGeometry; name: "distant" | "mid" | "near"; haze: number }[],
    rocks: [] as { mesh: THREE.Mesh; hero: boolean }[],
    uniforms: null as Record<string, THREE.IUniform> | null,
};

/**
 * About's ground (blueprint section 5): three ridge strips at depths 1,150, 720 and 380, a large rock rising from the bottom-left corner
 * and three small asteroids, all with the same charcoal surface (Arrival's rock scans, loaded once and shared) and orange edge light.
 */
/** 4C perf: the ridges' and rocks' material options (one program), shared with the program warm-up (prepare/programs.ts). */
export const GROUND_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: GROUND_VERTEX,
    fragmentShader: GROUND_FRAGMENT,
    toneMapped: false,
    // Premultiplied: opaque at rest (alpha 1), and fading in the transition (where it is drawn among the transparent layers).
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};

export function Ground() {
    const quality = useAboutQuality();
    const gltf = useLoader(GLTFLoader, ASSETS.floaters.glb);
    const [diffuse, normal, arm] = useLoader(THREE.TextureLoader, [ASSETS.floaters.diffuse, ASSETS.floaters.normal, ASSETS.floaters.arm]);
    // 4B-R3: Arrival's terrain picture, the very texture Arrival loaded (same request, so the same cached object; never changed here).
    const [terrain] = useLoader(THREE.TextureLoader, [ASSETS.terrain.colour, ASSETS.terrain.depth]);

    // The rocks keep their approved texture scale; 4B-R3: the ridges' scans repeat every RIDGES.texturePeriod design px at their depth
    // (before, the ridges used the rocks' scale and the scan blurred into flat colour).
    const material = (haze: number, rock: boolean, win: THREE.Vector2, depth = 0, strip = -1) =>
        new THREE.ShaderMaterial({
            ...GROUND_MATERIAL,
            uniforms: {
                tDiff: { value: diffuse },
                tNor: { value: normal },
                tArm: { value: arm },
                tTerr: { value: terrain },
                uTerrRect: { value: new THREE.Vector4(...RIDGES.terrain.rect) },
                uTerrSize: { value: new THREE.Vector2(terrain.image?.width ?? 3576, terrain.image?.height ?? 924) },
                uTerrK: { value: strip >= 0 ? RIDGES.terrain.scale[strip] : 1 },
                uTexScale: { value: rock ? 2.2 : RIDGES.texturePeriod * PXU * depth },
                uTime: { value: 0 },
                uHaze: { value: haze },
                uRock: { value: rock ? 1 : 0 },
                uPxu: { value: PXU },
                uOpacity: { value: 1 },
                uCrackK: { value: rock ? 0.4 : 1.0 },
                uCrackPeriod: { value: new THREE.Vector2(...RIDGES.crackPeriod) },
                ...collapseUniforms,
                uWin: { value: win },
            },
        });

    const ridges = useMemo(() => {
        // Arrival's Floaters prepares the scans (mirrored tiling; colour sRGB, the maps as data); only if it has not, the same here.
        for (const t of [diffuse, normal, arm]) {
            if (t.wrapS !== THREE.MirroredRepeatWrapping) {
                t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
                t.needsUpdate = true;
            }
        }
        if (normal.colorSpace !== THREE.NoColorSpace || arm.colorSpace !== THREE.NoColorSpace) {
            normal.colorSpace = arm.colorSpace = THREE.NoColorSpace;
            normal.needsUpdate = arm.needsUpdate = true;
        }
        // 4C perf: the strips' geometry is built ahead of the transition and kept for the session (prepare/cache.ts).
        const strips = preparedRidges(quality);
        return RIDGES.strips.map((s, i) => ({ name: s.name, depth: s.depth, geometry: strips[i], material: material(s.haze, false, windowOf(s.name as "distant" | "mid" | "near"), s.depth, i) }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [quality, diffuse, normal, arm, terrain]);

    const rocks = useMemo(
        () =>
            ABOUT_ROCKS.map((r, i) => {
                const source = gltf.scene.getObjectByName(r.mesh) as THREE.Mesh;
                const mesh = new THREE.Mesh(source.geometry, material(r.hero ? 0.05 : 0.3, true, windowOf(r.hero ? "hero" : "asteroids")));
                mesh.renderOrder = -21;
                mesh.name = `about-rock-${i}`;
                mesh.rotation.set(0.5 + i, 1.2 + i * 0.7, 0.3 + i * 0.4);
                return { mesh, base: mesh.quaternion.clone(), axis: new THREE.Vector3(0.3 + i * 0.2, 1, 0.2).normalize(), spec: r };
            }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [gltf, diffuse, normal, arm, terrain],
    );

    useEffect(
        () => () =>
            // The strips' geometry belongs to the session cache (prepare/cache.ts), which frees it.
            ridges.forEach((r) => r.material.dispose()),
        [ridges],
    );
    useEffect(() => {
        groundCollapse.ridges = RIDGES.strips.map((st, i) => ({ geometry: ridges[i].geometry, name: st.name as "distant" | "mid" | "near", haze: st.haze }));
        groundCollapse.rocks = rocks.map((r) => ({ mesh: r.mesh, hero: r.spec.hero }));
        groundCollapse.uniforms = ridges[0].material.uniforms;
        return () => {
            groundCollapse.ridges = [];
            groundCollapse.rocks = [];
            groundCollapse.uniforms = null;
        };
    }, [ridges, rocks]);
    // The rock meshes' geometry belongs to the loaded file (shared with Arrival): only the materials are ours.
    useEffect(() => () => rocks.forEach((r) => (r.mesh.material as THREE.Material).dispose()), [rocks]);

    const q = useMemo(() => new THREE.Quaternion(), []);
    const ridgeMeshes = useRef<(THREE.Mesh | null)[]>([]);
    const setFading = (m: THREE.Material, fading: boolean) => {
        // Opaque at rest; while fading it is drawn with the transparent layers, before About's near nebula (renderOrder -21).
        if (m.transparent !== fading) m.transparent = fading;
    };
    useFrame(() => {
        const t = aboutMotion.t;
        const fading = groundState.opacity < 0.999;
        ridges.forEach((r, i) => {
            r.material.uniforms.uTime.value = t;
            r.material.uniforms.uOpacity.value = groundState.opacity;
            setFading(r.material, fading);
            const m = ridgeMeshes.current[i];
            if (m) {
                m.position.y = -groundState.rise * PXU * r.depth;
                m.visible = groundState.opacity > 0.001;
            }
        });
        rocks.forEach(({ mesh, base, axis, spec }, i) => {
            const k = i * 1.7 + 0.4;
            const x = spec.px[0] + spec.sway * Math.sin((TAU * t) / (19 + i * 4) + k);
            const y = spec.px[1] - spec.sway * 0.8 * Math.sin((TAU * t) / (23 + i * 3) + 2 * k) + groundState.rise;
            const [wx, wy, wz] = designToWorld(x, y, spec.depth);
            mesh.position.set(wx, wy, wz);
            const radius = (spec.size * PXU * spec.depth) / 2;
            mesh.scale.set(radius, radius * 0.8, radius);
            q.setFromAxisAngle(axis, TAU * spec.spin * t);
            mesh.quaternion.copy(q).multiply(base);
            const u = (mesh.material as THREE.ShaderMaterial).uniforms;
            u.uTime.value = t;
            u.uOpacity.value = groundState.opacity;
            setFading(mesh.material as THREE.Material, fading);
            mesh.visible = groundState.opacity > 0.001;
        });
    }, -50);

    return (
        <group name="about-ground">
            {ridges.map((r, i) => (
                <mesh
                    key={r.name}
                    ref={(m) => void (ridgeMeshes.current[i] = m)}
                    name={`about-ridge-${r.name}`}
                    geometry={r.geometry}
                    material={r.material}
                    renderOrder={-21}
                />
            ))}
            {rocks.map((r) => (
                <primitive key={r.mesh.name} object={r.mesh} />
            ))}
        </group>
    );
}
