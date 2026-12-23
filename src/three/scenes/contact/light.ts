import { useMemo } from "react";
import { useThree } from "@react-three/fiber";
import type * as THREE from "three";
import { makeEnvironments, type LightSpec, type Panel } from "@/three/scenes/arrival/lighting";

/**
 * The light on the astronaut in Contact. As many lamps as in Arrival, so the suit's programs are the same ones: the galaxy ahead of them
 * (warm, from the upper left), the burning world below (deep orange, along the legs and boots), green from the nebula on the right, violet
 * from the depths on the left, and little from the eye's own side. `from`: how early in the journey each is there (0 from the first sight).
 */
export const CONTACT_LIGHTS: readonly (LightSpec & { from: number })[] = [
    { colour: "#ffb585", intensity: 2.6, position: [-18, 11, -12], target: [3, -1, -8], from: 0 },
    { colour: "#ff6a1c", intensity: 2.6, position: [10, -17, -7], target: [3, -1, -8], from: 0.3 },
    { colour: "#f3ecf0", intensity: 0.85, position: [-13, 10, 17], target: [3, -1, -8], from: 0.55 },
    { colour: "#28d9a0", intensity: 1.0, position: [19, 9, -10], target: [3, -1, -8], from: 0.35 },
    { colour: "#8a58ff", intensity: 0.35, position: [-15, -9, 4], target: [3, -1, -8], from: 0.4 },
    { colour: "#ff9450", intensity: 0.22, position: [6, -13, 15], target: [3, -1, -8], from: 0.5 },
];

const ROOM: Panel[] = [
    ["#ffb070", 7, 8, 6, [-7, 4, -7]],
    ["#ff6a1a", 5, 14, 5, [3, -8, -2]],
    ["#1fd39a", 2.2, 9, 8, [9, 4, -4]],
    ["#9a4bff", 1.6, 8, 9, [-9, -2, 2]],
    ["#ffffff", 0.35, 10, 10, [0, 10, 6]],
    ["#0c1420", 0.6, 30, 30, [0, 0, 15]],
];

const cache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

/** What suit and visor mirror here; made once per renderer and kept, as Arrival's are. */
export function useContactEnvironment(): THREE.Texture {
    const gl = useThree((s) => s.gl);
    return useMemo(() => {
        const hit = cache.get(gl);
        if (hit) return hit;
        const [made] = makeEnvironments(gl, [ROOM]);
        cache.set(gl, made);
        return made;
    }, [gl]);
}
