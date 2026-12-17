"use client";

import { useEffect, useMemo } from "react";
import { useFrame, useLoader } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ASSETS, CENTRE, FLOATERS, FLOATER_LOOK, MOTION, PXU, designToWorld } from "@/config/arrival";
import { motion } from "./motion";
import { prepareRockTextures, rockMaterial } from "./rockMaterial";

const TAU = Math.PI * 2;

const AXES = MOTION.floaters.map((m) => new THREE.Vector3(...m.axis).normalize());

/**
 * The three floating rocks. At t = 0 each is at the position and tilt the approved frame caught it in; from there each turns slowly about
 * its own axis and sways. The sway is the approved prototype's law (5 px across, 4 px up, about 20 to 30 s per swing) plus a slower, wider
 * wander of a few more pixels. The rocks stay well clear of the astronaut, and nothing here touches the astronaut.
 */
export function Floaters({ envMap }: { envMap: THREE.Texture }) {
    const gltf = useLoader(GLTFLoader, ASSETS.floaters.glb);
    const [diffuse, normal, arm] = useLoader(THREE.TextureLoader, [ASSETS.floaters.diffuse, ASSETS.floaters.normal, ASSETS.floaters.arm]);

    const rocks = useMemo(() => {
        prepareRockTextures({ diffuse, normal, arm });
        return FLOATERS.map((f) => {
            const source = gltf.scene.getObjectByName(f.name) as THREE.Mesh;
            const k = f.seed;
            // Sway at t = 0: 5 px across by sin(seed) and 4 px up by sin(2 * seed) (design y runs downward, hence the minus).
            const [x, y, z] = designToWorld(f.px[0] + 5 * Math.sin(k), f.px[1] - 4 * Math.sin(2 * k), f.depth);
            const radius = (f.size * PXU * f.depth) / 2;

            const mesh = new THREE.Mesh(source.geometry);
            mesh.name = f.name;
            mesh.position.set(x, y, z);
            mesh.scale.set(radius, radius * FLOATER_LOOK.squash, radius);
            mesh.rotation.set(...FLOATER_LOOK.rotation);
            mesh.updateMatrix();
            mesh.material = rockMaterial(
                { diffuse, normal, arm },
                {
                    scale: FLOATER_LOOK.textureScale,
                    tint: FLOATER_LOOK.tint,
                    dust: FLOATER_LOOK.dust,
                    envMap,
                    envIntensity: FLOATER_LOOK.envIntensity,
                    rest: mesh.matrix,
                },
            );
            return mesh;
        });
    }, [gltf, diffuse, normal, arm, envMap]);

    useEffect(() => () => rocks.forEach((r) => (r.material as THREE.Material).dispose()), [rocks]);

    // What each rock starts from, kept apart from the animated values.
    const base = useMemo(
        () => rocks.map((r) => ({ q: r.quaternion.clone(), spin: new THREE.Quaternion(), m4: new THREE.Matrix4() })),
        [rocks],
    );

    useFrame(() => {
        const t = motion.t;
        FLOATERS.forEach((f, i) => {
            const rock = rocks[i];
            const m = MOTION.floaters[i];
            const k = f.seed;
            // Position in design pixels: the approved sway (it starts from the frame's phase) plus the slow wander (zero at t = 0).
            const x = f.px[0] + 5 * Math.sin((TAU * t) / (17 + k) + k) + m.wander.x[0] * Math.sin((TAU * t) / m.wander.x[1]);
            const y = f.px[1] - 4 * Math.sin((TAU * t) / (23 + k) + 2 * k) - m.wander.y[0] * Math.sin((TAU * t) / m.wander.y[1]);
            const w = PXU * f.depth;
            rock.position.set((x - CENTRE.x) * w, -(y - CENTRE.y) * w, -f.depth);

            // Turn about the rock's own centre; the textures and lighting follow through the material's uSpin.
            const b = base[i];
            b.spin.setFromAxisAngle(AXES[i], (((m.rate * t) % 360) * Math.PI) / 180);
            rock.quaternion.copy(b.spin).multiply(b.q);
            (rock.material as THREE.Material).userData.spin.setFromMatrix4(b.m4.makeRotationFromQuaternion(b.spin));
        });
    });

    return (
        <group name="floaters">
            {rocks.map((r) => (
                <primitive key={r.name} object={r} />
            ))}
        </group>
    );
}