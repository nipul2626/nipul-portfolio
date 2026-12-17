"use client";

import { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { chapterById } from "@/config/chapters";
import { useExperience, type Quality } from "@/state/experience";
import { SceneBoundary } from "./SceneBoundary";
import { SceneDirector } from "./SceneDirector";

const DPR: Record<Quality, [number, number]> = { high: [1, 2], medium: [1, 1.5], low: [1, 1] };

function Notice({ text }: { text: string }) {
    return (
        <div role="status" className="absolute inset-0 grid place-items-center bg-void px-6 text-center text-sm text-ink/70">
            {text}
        </div>
    );
}

function supportsWebGL2() {
    try {
        const gl = document.createElement("canvas").getContext("webgl2");
        gl?.getExtension("WEBGL_lose_context")?.loseContext();
        return Boolean(gl);
    } catch {
        return false;
    }
}

export default function Stage() {
    const quality = useExperience((s) => s.quality);
    const [supported] = useState(supportsWebGL2);
    const [lost, setLost] = useState(false);
    const unavailable = <Notice text="The 3D view is not available on this device. Navigation still works." />;

    if (!supported) return unavailable;

    return (
        <SceneBoundary fallback={unavailable}>
            <Canvas
                aria-hidden
                dpr={DPR[quality]}
                camera={{ position: chapterById.arrival.camera.position, fov: chapterById.arrival.camera.fov, near: 0.1, far: 2000 }}
                gl={{ antialias: true, powerPreference: "high-performance" }}
                onCreated={({ gl }) => {
                    gl.domElement.addEventListener("webglcontextlost", (e) => {
                        e.preventDefault();
                        setLost(true);
                    });
                    gl.domElement.addEventListener("webglcontextrestored", () => setLost(false));
                }}
            >
                <SceneDirector />
            </Canvas>
            {lost && <Notice text="Restoring the 3D view. Reload the page if it does not return." />}
        </SceneBoundary>
    );
}