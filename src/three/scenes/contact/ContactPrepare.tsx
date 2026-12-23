"use client";

import { Suspense, useEffect } from "react";
import { useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { ASSETS } from "@/config/arrival";
import { isChapterStartHeld, releaseChapterStart, useExperience } from "@/state/experience";
import { useContactEnvironment } from "./light";
import { takeContactRig } from "./prepare";

/** The astronaut's files, kept from Arrival or fetched now, and the room they mirror. */
function Suit() {
    useLoader(GLTFLoader, ASSETS.astronaut.glb, (loader) => {
        loader.setMeshoptDecoder(MeshoptDecoder);
    });
    useLoader(THREE.FileLoader, ASSETS.astronaut.pose);
    useContactEnvironment();
    return null;
}

/**
 * Contact, ahead of time: mounted by the director once the opening is done, for the rest of the session. It waits its turn behind the other
 * chapters and never works while one is changing into another, unless the visitor asks for Contact itself. A transition into it waits.
 */
export default function ContactPrepare() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const quality = useExperience((s) => s.quality);
    useEffect(() => {
        let alive = true;
        let taken: ReturnType<typeof takeContactRig> | null = null;
        let wait: ReturnType<typeof setTimeout>;
        const begin = () => {
            taken = takeContactRig(gl, quality, scene, camera);
            taken.ready
                .catch((error) => alive && console.warn("[contact] preparation failed", error))
                .finally(() => {
                    if (alive) releaseChapterStart("contact");
                });
        };
        const turn = () => {
            const { held, from, to } = useExperience.getState();
            const wanted = held === "contact" || to === "contact" || from === "contact";
            const busy = isChapterStartHeld("about") || isChapterStartHeld("skills") || isChapterStartHeld("projects") || from !== to;
            if (wanted || !busy) begin();
            else wait = setTimeout(turn, 250);
        };
        turn();
        return () => {
            alive = false;
            clearTimeout(wait);
            taken?.done();
        };
    }, [gl, scene, camera, quality]);
    return (
        <Suspense fallback={null}>
            <Suit />
        </Suspense>
    );
}
