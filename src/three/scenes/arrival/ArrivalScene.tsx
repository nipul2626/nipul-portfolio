"use client";

import { Suspense, type ReactNode } from "react";
import { SceneBoundary } from "@/three/SceneBoundary";
import { Astronaut } from "./Astronaut";
import { Effects } from "./effects/Effects";
import { Backdrop } from "./Backdrop";
import { Floaters } from "./Floaters";
import { ArrivalLights, useEnvironments } from "./lighting";
import { CursorRig, FramingRig } from "./interaction";
import { MotionClock } from "./motion";
import { Stars } from "./Stars";
import { Terrain } from "./Terrain";

/**
 * Phase 3 (D8): a layer the composition can do without. If one of its files fails, only that layer drops out (the effects fall back to the
 * plain picture by design) and the rest of the scene stays. Essential layers stay inside the director's boundary for the whole scene.
 */
function Optional({ children }: { children: ReactNode }) {
    return (
        <SceneBoundary fallback={null}>
            <Suspense fallback={null}>{children}</Suspense>
        </SceneBoundary>
    );
}

/** The Arrival chapter's world. Layers are added back to front; each one is a separate component so later milestones can animate them independently. */
export default function ArrivalScene() {
    const env = useEnvironments();
    return (
        <group name="arrival">
            <MotionClock />
            <FramingRig />
            <CursorRig />
            <ArrivalLights />
            <Backdrop />
            <Optional>
                <Stars />
            </Optional>
            <Terrain />
            <Optional>
                <Effects />
            </Optional>
            <Optional>
                <Floaters envMap={env.rock} />
            </Optional>
            <Astronaut envMap={env.astronaut} />
        </group>
    );
}
