"use client";

import { useMemo } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

/** Approved lighting rig (Round 6.3): golden key from the left, warm and cool fills, golden back light, violet underlight. */
const LIGHTS = [
    { colour: "#ffb676", intensity: 4.3, position: [-30, 6, -8], target: [5, -3, -17] },
    { colour: "#e8b58a", intensity: 1.55, position: [-14, 12, 22], target: [5, -3, -17] },
    { colour: "#6f7cf2", intensity: 0.26, position: [18, 9, 22], target: [5, -3, -17] },
    { colour: "#4a5ae0", intensity: 0.3, position: [-10, -8, 20], target: [0, 0, 0] },
    { colour: "#ffc27a", intensity: 4.5, position: [-16, 4, -24], target: [0, 0, 0] },
    { colour: "#7a4fe8", intensity: 0.55, position: [8, -24, -8], target: [0, 0, 0] },
] as const;

/** Reflection environments are rooms made of glowing panels: [colour, intensity, width, height, position]. */
export type Panel = readonly [string, number, number, number, readonly [number, number, number]];

const ENV_ASTRONAUT: Panel[] = [
    ["#ffb15a", 8, 10, 8, [-8, 3, -6]],
    ["#ff7a1a", 3, 6, 4, [-9, 0, 0]],
    ["#8f4bff", 0.4, 14, 9, [9, 2, 3]],
    ["#2b2a8a", 1.2, 16, 6, [0, -8, 2]],
    ["#ffffff", 0.3, 10, 10, [0, 10, 6]],
    ["#2a1a5a", 0.5, 30, 30, [0, 0, 15]],
    ["#ffb878", 2.4, 10, 8, [-6, 4, 8]],
];

const ENV_ROCK: Panel[] = [
    ["#ffb15a", 3.0, 10, 8, [-8, 3, -6]],
    ["#8f4bff", 3.2, 14, 9, [9, 2, 3]],
    ["#3b46c8", 2.2, 16, 6, [0, -8, 2]],
    ["#6a6ad8", 0.9, 10, 10, [0, 10, 6]],
    ["#2a1a5a", 0.8, 30, 30, [0, 0, 15]],
];

function room(panels: Panel[]) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#05030a");
    for (const [colour, intensity, width, height, position] of panels) {
        const mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(width, height),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(intensity), side: THREE.DoubleSide }),
        );
        mesh.position.set(...position);
        mesh.lookAt(0, 0, 0);
        scene.add(mesh);
    }
    return scene;
}

/** One blurred reflection map for each room. */
export function makeEnvironments(gl: THREE.WebGLRenderer, rooms: readonly Panel[][]): THREE.Texture[] {
    const pmrem = new THREE.PMREMGenerator(gl);
    const made = rooms.map((panels) => pmrem.fromScene(room(panels), 0.02).texture);
    pmrem.dispose();
    return made;
}

type Environments = { astronaut: THREE.Texture; rock: THREE.Texture };
const cache = new WeakMap<THREE.WebGLRenderer, Environments>();

/**
 * Blurred reflection maps for the astronaut and for the rocks, built once per renderer.
 * They are deliberately not disposed on unmount: React may mount, unmount and re-mount a component straight away in development,
 * and a disposed render-target texture cannot be rebuilt, which silently turns every reflection black. The two maps are tiny and
 * are released together with the renderer.
 */
export function useEnvironments(): Environments {
    const gl = useThree((s) => s.gl);
    return useMemo(() => {
        const hit = cache.get(gl);
        if (hit) return hit;
        const [astronaut, rock] = makeEnvironments(gl, [ENV_ASTRONAUT, ENV_ROCK]);
        const made = { astronaut, rock };
        cache.set(gl, made);
        return made;
    }, [gl]);
}

export interface LightSpec {
    colour: string;
    intensity: number;
    position: readonly [number, number, number];
    target: readonly [number, number, number];
}

export function makeLights(specs: readonly LightSpec[]): THREE.DirectionalLight[] {
    return specs.map((l) => {
        const light = new THREE.DirectionalLight(l.colour, l.intensity);
        light.position.set(l.target[0] + l.position[0], l.target[1] + l.position[1], l.target[2] + l.position[2]);
        light.target.position.set(l.target[0], l.target[1], l.target[2]);
        return light;
    });
}

export function ArrivalLights() {
    const rig = useMemo(() => makeLights(LIGHTS), []);
    return (
        <>
            {rig.map((light, i) => (
                <group key={i}>
                    <primitive object={light} />
                    <primitive object={light.target} />
                </group>
            ))}
        </>
    );
}