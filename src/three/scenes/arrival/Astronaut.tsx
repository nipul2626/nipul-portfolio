"use client";

import { useEffect, useMemo } from "react";
import { useLoader } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { ASSETS, ASTRONAUT, designToWorld } from "@/config/arrival";

interface PoseFile {
    order: "ZYX";
    pose: Record<string, [number, number, number]>;
}

const DEG = Math.PI / 180;

/** Same pseudo-random phase the approved render used for each lamp's slow pulse (t = 0 here, so only the phase matters). */
const phase = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};

/** A soft orange disc used for the lamp glow. */
function glowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,190,110,1)");
    gr.addColorStop(0.12, "rgba(255,120,40,0.75)");
    gr.addColorStop(0.4, "rgba(255,70,15,0.22)");
    gr.addColorStop(1, "rgba(255,40,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

/**
 * The approved astronaut: one rigged model (11 bones) held in the approved pose.
 * Every mesh is skinned to the same 11 bones, so later milestones can move the limbs by rotating the `bone_*` nodes
 * (the `bones` map built below) without touching anything else here.
 */
export function Astronaut({ envMap }: { envMap: THREE.Texture }) {
    const gltf = useLoader(GLTFLoader, ASSETS.astronaut.glb, (loader) => {
        loader.setMeshoptDecoder(MeshoptDecoder);
    });
    const poseFile = useLoader(THREE.FileLoader, ASSETS.astronaut.pose) as string;

    const built = useMemo(() => {
        // Work on a private copy: React may run this block twice in development, and the loader's own scene is shared.
        const model = cloneSkinned(gltf.scene);
        const { pose } = JSON.parse(poseFile) as PoseFile;

        // Pose: rotation about each joint, Z * Y * X order, degrees (the same convention the pose was authored in).
        const bones: Record<string, THREE.Object3D> = {};
        for (const [name, [x, y, z]] of Object.entries(pose)) {
            const bone = model.getObjectByName(`bone_${name}`);
            if (!bone) continue;
            bone.rotation.set(x * DEG, y * DEG, z * DEG, "ZYX");
            bones[name] = bone;
        }

        // Reflections come from our own glowing-panel room; the visor is a mirror so it gets less.
        const seen = new Set<THREE.Material>();
        const lenses: THREE.Mesh[] = [];
        model.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow = false; // nothing in this scene can shadow the astronaut (checked in 2A parity)
            mesh.receiveShadow = false;
            mesh.frustumCulled = false; // the posed body leaves the bounding sphere measured at rest
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (!seen.has(mat)) {
                seen.add(mat);
                mat.envMap = envMap;
                mat.envMapIntensity = mat.name === "M_Chrome" ? ASTRONAUT.visorEnvIntensity : ASTRONAUT.envIntensity;
            }
            if (mesh.name.startsWith("lamp_lens")) lenses.push(mesh);
        });

        model.position.set(...ASTRONAUT.offset);
        const group = new THREE.Group();
        group.name = "astronaut";
        group.add(model);
        group.rotation.set(0, ASTRONAUT.yawDeg * DEG, 0, "YXZ");
        group.scale.setScalar(ASTRONAUT.scale);
        group.position.set(...designToWorld(ASTRONAUT.centre.x, ASTRONAUT.centre.y, ASTRONAUT.depth));
        group.updateMatrixWorld(true);

        // Lamp glow: a soft additive sprite on each lens plus a faint orange point light spilling onto the suit.
        const tex = glowTexture();
        const pxAtDepth = designToWorld(1, 0, ASTRONAUT.depth)[0] - designToWorld(0, 0, ASTRONAUT.depth)[0];
        const glows = lenses.map((lens, i) => {
            const wob = phase(i + 3) * 6.28; // 6.28, as in the approved render
            const breath = 0.86 + 0.14 * Math.sin(wob); // pulse at t = 0
            const centre = new THREE.Box3().setFromObject(lens).getCenter(new THREE.Vector3());
            const sprite = new THREE.Sprite(
                new THREE.SpriteMaterial({
                    map: tex,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false,
                    transparent: true,
                    opacity: ASTRONAUT.glow.opacity * breath,
                    toneMapped: false,
                }),
            );
            sprite.scale.setScalar(ASTRONAUT.glow.size * pxAtDepth * (0.96 + 0.04 * Math.sin(wob)));
            sprite.position.set(centre.x, centre.y, centre.z + 0.05);
            const light = new THREE.PointLight(ASTRONAUT.spill.colour, ASTRONAUT.spill.intensity * breath, ASTRONAUT.spill.distance, 2);
            light.position.set(centre.x, centre.y, centre.z + ASTRONAUT.spill.offset);
            return { sprite, light };
        });

        return { group, glows, tex, bones };
    }, [gltf, poseFile, envMap]);

    useEffect(
        () => () => {
            built.tex.dispose();
            built.glows.forEach((g) => g.sprite.material.dispose());
        },
        [built],
    );

    return (
        <>
            <primitive object={built.group} />
            {built.glows.map((g, i) => (
                <group key={i}>
                    <primitive object={g.sprite} />
                    <primitive object={g.light} />
                </group>
            ))}
        </>
    );
}