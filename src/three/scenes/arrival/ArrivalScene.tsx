"use client";

import { Astronaut } from "./Astronaut";
import { Effects } from "./effects/Effects";
import { Backdrop } from "./Backdrop";
import { Floaters } from "./Floaters";
import { ArrivalLights, useEnvironments } from "./lighting";
import { CursorRig, FramingRig, ParallaxLayer } from "./interaction";
import { MotionClock } from "./motion";
import { Stars } from "./Stars";
import { Terrain } from "./Terrain";

/** The Arrival chapter's world. Layers are added back to front; each one is a separate component so later milestones can animate them independently. */
export default function ArrivalScene() {
    const env = useEnvironments();
    return (
        <group name="arrival">
            <MotionClock />
            <FramingRig />
            <CursorRig />
            <ArrivalLights />
            <ParallaxLayer>
                <Backdrop />
                <Stars />
            </ParallaxLayer>
            <Terrain />
            <Effects />
            <Floaters envMap={env.rock} />
            <Astronaut envMap={env.astronaut} />
        </group>
    );
}
