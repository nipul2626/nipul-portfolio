"use client";

import { useEffect, useMemo } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { ASSETS, ASTRONAUT, CENTRE, EFFECTS, MOTION, PXU, designToWorld } from "@/config/arrival";
import { LIMB_BONES, TAU, createAstronautMotion, resetAstronautMotion, sampleAstronaut } from "./astronautMotion";
import { AstronautParticles, type ParticleAnchors } from "./AstronautParticles";
import { fxBus } from "./effects/fxBus";
import { motion } from "./motion";

interface PoseFile {
    order: "ZYX";
    pose: Record<string, [number, number, number]>;
}

const DEG = Math.PI / 180;

/** Same pseudo-random phase the approved render used for each lamp's slow pulse. */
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

/** The four bones whose skinning matrices the particles need at the approved pose. */
const ANCHOR_BONES = ["head", "spine", "p_shin", "n_shin"] as const;

/**
 * The astronaut: one rigged model (11 bones) held in the approved pose (2A) and set drifting in zero gravity (2C).
 *
 * Each frame the chapter clock (`motion.t`) is turned into a body drift, a slow turn of the whole body and a small offset for each joint
 * (`astronautMotion.ts`); the offsets are added to the approved pose, so at t = 0 every bone, and the body, sit exactly where 2A put them.
 * The backpack and every piece of equipment are skinned to the torso bone, so they cannot move relative to it. The lamp glows and their
 * spill light ride the torso bone too, so they stay on the lenses.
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

        // The joints the motion drives, with the approved pose for each (Z * Y * X order, degrees, the convention the pose was authored in).
        const joints = LIMB_BONES.map((name) => ({ node: model.getObjectByName(`bone_${name}`) ?? null, base: pose[name] ?? ([0, 0, 0] as [number, number, number]) }));

        // Rest-pose world matrices (all bone rotations are zero in the file), so each bone's skinning matrix can be recovered after posing.
        model.updateMatrixWorld(true);
        const rest = new Map<string, THREE.Matrix4>();
        for (const name of ANCHOR_BONES) {
            const node = model.getObjectByName(`bone_${name}`);
            if (node) rest.set(name, node.matrixWorld.clone());
        }
        const root = model.getObjectByName("bone_root");
        const axisX = root ? new THREE.Vector3().setFromMatrixPosition(root.matrixWorld).x : -0.515;

        for (const j of joints) j.node?.rotation.set(j.base[0] * DEG, j.base[1] * DEG, j.base[2] * DEG, "ZYX");
        model.updateMatrixWorld(true);

        const skin = (name: (typeof ANCHOR_BONES)[number]) => {
            const node = model.getObjectByName(`bone_${name}`);
            const r = rest.get(name);
            return node && r ? node.matrixWorld.clone().multiply(r.clone().invert()) : new THREE.Matrix4();
        };
        const anchors: ParticleAnchors = {
            head: skin("head"),
            spine: skin("spine"),
            p_shin: skin("p_shin"),
            n_shin: skin("n_shin"),
            offset: new THREE.Vector3(...ASTRONAUT.offset),
            axisX,
        };

        // Reflections come from our own glowing-panel room; the visor is a mirror so it gets less.
        const seen = new Set<THREE.Material>();
        const lenses: THREE.Mesh[] = [];
        const skinned: THREE.SkinnedMesh[] = [];
        model.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow = false; // nothing in this scene can shadow the astronaut (checked in 2A parity)
            mesh.receiveShadow = false;
            mesh.frustumCulled = false; // the posed body leaves the bounding sphere measured at rest
            if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (!seen.has(mat)) {
                seen.add(mat);
                mat.envMap = envMap;
                mat.envMapIntensity = mat.name === "M_Chrome" ? ASTRONAUT.visorEnvIntensity : ASTRONAUT.envIntensity;
            }
            if (mesh.name.startsWith("lamp_lens")) lenses.push(mesh);
        });

        // All 84 meshes are skinned to the same 11 bones with the same inverse bind matrices, so they can share one skeleton: the renderer then
        // updates and uploads one bone texture per frame instead of 84. Only done after checking that they really are identical.
        let sharedSkeleton: THREE.Skeleton | null = null;
        if (skinned.length > 1) {
            const first = skinned[0];
            const same = skinned.every(
                (m) =>
                    m.skeleton.bones.length === first.skeleton.bones.length &&
                    m.skeleton.bones.every((b, i) => b === first.skeleton.bones[i]) &&
                    m.skeleton.boneInverses.every((inv, i) => inv.equals(first.skeleton.boneInverses[i])) &&
                    m.bindMatrix.equals(first.bindMatrix),
            );
            if (same) {
                sharedSkeleton = first.skeleton;
                for (const m of skinned) {
                    if (m.skeleton === sharedSkeleton) continue;
                    const old = m.skeleton;
                    m.bind(sharedSkeleton, m.bindMatrix);
                    old.dispose();
                }
            }
        }

        model.position.set(...ASTRONAUT.offset);
        const group = new THREE.Group();
        group.name = "astronaut";
        group.add(model);
        group.rotation.set(0, ASTRONAUT.yawDeg * DEG, 0, "YXZ");
        group.scale.setScalar(ASTRONAUT.scale);
        group.position.set(...designToWorld(ASTRONAUT.centre.x, ASTRONAUT.centre.y, ASTRONAUT.depth));
        group.updateMatrixWorld(true);

        // Lamp glow: a soft additive sprite on each lens plus a faint orange point light spilling onto the suit. Each lens is skinned entirely to
        // the torso bone, so its centre is remembered in that bone's own space and carried along with it.
        const spine = model.getObjectByName("bone_spine") ?? model;
        const spineInverse = spine.matrixWorld.clone().invert();
        const tex = glowTexture();
        const glows = lenses.map((lens, i) => {
            const wob = phase(i + 3) * 6.28; // 6.28, as in the approved render
            const breath = 0.86 + 0.14 * Math.sin(wob); // pulse at t = 0
            const centre = new THREE.Box3().setFromObject(lens).getCenter(new THREE.Vector3());
            const local = centre.clone().applyMatrix4(spineInverse);
            const pxAtDepth = PXU * ASTRONAUT.depth;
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
            return { sprite, light, local, wob };
        });

        // 2D: the backpack lamps' halos and bloom (Effects.tsx) follow these points. Each lens takes the strength of the nearest approved lamp.
        glows.forEach((g, i) => {
            const w = g.local.clone().applyMatrix4(spine.matrixWorld);
            const dx = CENTRE.x + w.x / -w.z / PXU;
            const dy = CENTRE.y - w.y / -w.z / PXU;
            let best = EFFECTS.lamps.rest[0];
            let bd = Infinity;
            for (const r of EFFECTS.lamps.rest) {
                const d = Math.hypot(r[0] - dx, r[1] - dy);
                if (d < bd) {
                    bd = d;
                    best = r;
                }
            }
            fxBus.lampPos[i]?.set(w.x, w.y, w.z + 0.06);
            fxBus.lampStrength[i] = best[2];
        });
        fxBus.lampCount = Math.min(glows.length, fxBus.lampPos.length);

        resetAstronautMotion();
        return { group, glows, tex, joints, spine, sharedSkeleton, anchors, sample: createAstronautMotion(), lastT: Number.NaN, tmp: new THREE.Vector3() };
    }, [gltf, poseFile, envMap]);

    useEffect(
        () => () => {
            built.tex.dispose();
            fxBus.lampCount = 0;
            built.glows.forEach((g) => g.sprite.material.dispose());
            built.sharedSkeleton?.dispose();
        },
        [built],
    );

    // After the clock (priority -100) and before the render; a non-positive priority leaves R3F's own rendering alone.
    useFrame(() => {
        const t = motion.t;
        if (t === built.lastT) return; // reduced motion or a frozen review clock: nothing to do
        built.lastT = t;
        const { group, joints, glows, spine, sample, tmp } = built;
        sampleAstronaut(t, sample);

        for (let i = 0; i < joints.length; i++) {
            const j = joints[i];
            if (!j.node) continue;
            j.node.rotation.set((j.base[0] + sample.limbs[i * 3]) * DEG, (j.base[1] + sample.limbs[i * 3 + 1]) * DEG, (j.base[2] + sample.limbs[i * 3 + 2]) * DEG, "ZYX");
        }
        const depth = ASTRONAUT.depth - sample.dz;
        group.position.set(...designToWorld(ASTRONAUT.centre.x + sample.dx, ASTRONAUT.centre.y + sample.dy, depth));
        group.rotation.set(sample.pitch * DEG, (ASTRONAUT.yawDeg + sample.yaw) * DEG, sample.roll * DEG, "YXZ");
        group.updateMatrixWorld(true);

        const pxAtDepth = PXU * depth;
        for (let i = 0; i < glows.length; i++) {
            const g = glows[i];
            tmp.copy(g.local).applyMatrix4(spine.matrixWorld);
            fxBus.lampPos[i]?.set(tmp.x, tmp.y, tmp.z + 0.06);
            const wave = Math.sin((TAU * t) / MOTION.astronaut.lampPeriod + g.wob);
            const pulse = 0.86 + 0.14 * wave;
            g.sprite.position.set(tmp.x, tmp.y, tmp.z + 0.05);
            g.light.position.set(tmp.x, tmp.y, tmp.z + ASTRONAUT.spill.offset);
            g.light.intensity = ASTRONAUT.spill.intensity * pulse;
            g.sprite.material.opacity = ASTRONAUT.glow.opacity * pulse;
            g.sprite.scale.setScalar(ASTRONAUT.glow.size * pxAtDepth * (0.96 + 0.04 * wave));
        }
    });

    return (
        <>
            <primitive object={built.group} />
            {built.glows.map((g, i) => (
                <group key={i}>
                    <primitive object={g.sprite} />
                    <primitive object={g.light} />
                </group>
            ))}
            <AstronautParticles anchors={built.anchors} />
        </>
    );
}
