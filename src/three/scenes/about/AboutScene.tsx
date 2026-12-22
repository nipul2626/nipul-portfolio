"use client";

import { lazy, Suspense, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import type * as THREE from "three";
import { aboutCollapse } from "@/config/about";
import { holdChapter, releaseChapter } from "@/three/chapterGroups";
import { SceneBoundary } from "@/three/SceneBoundary";
import { AboutClock } from "./clock";
import { AboutFraming } from "./framing";
import { AboutCursor } from "./cursor";
import { PortraitField } from "./portrait/PortraitField";
import { Nebula } from "./nebula/Nebula";
import { AboutPlanet } from "./env/AboutPlanet";
import { Ground } from "./env/Ground";
import { Sky } from "./env/Sky";
import { Storyboard } from "./transition/Storyboard";
import { NebulaMatter } from "./transition/NebulaMatter";
import { TextMatter } from "./transition/TextMatter";
import { PhoneStory } from "./phoneStory";
import { AboutPerf, aboutPerf } from "./perf";

/** 4B-5: the collapse, loaded only behind its development switch (?aboutCollapse=1). */
const Collapse = lazy(() => import("./collapse/Collapse"));

type Token = { ready: boolean };

/** Lets the transition into About start: this layer is in place (or failed, and will stay missing). */
function Release({ name, token }: { name: string; token: Token }) {
    useLayoutEffect(() => {
        token.ready = true;
        releaseChapter("about", name);
    }, [name, token]);
    return null;
}

/**
 * A layer that loads its own files: it appears when they arrive, and if they fail only that layer is missing (the panel stays). Until it
 * is in place it holds the transition into About (SceneDirector waits, at most CHAPTER_READY_WAIT s), so the storyboard starts on a
 * complete world.
 */
function Layer({ name, children }: { name: string; children: ReactNode }) {
    const token = useMemo<Token>(() => ({ ready: false }), []);
    useLayoutEffect(() => {
        if (!token.ready) holdChapter("about", name);
        return () => releaseChapter("about", name);
    }, [name, token]);
    return (
        <SceneBoundary fallback={<Release name={name} token={token} />}>
            <Suspense fallback={null}>
                {children}
                <Release name={name} token={token} />
            </Suspense>
        </SceneBoundary>
    );
}

/**
 * The About chapter's world (Phase 4). Layers are added back to front, each a separate component, as in Arrival.
 * 4B-1: clock and framing over the director's dark background. 4B-2: the portrait. 4B-3: the environment (sky, planet, ground, nebula).
 * 4B-4: the storyboard between Arrival and About (transition/Storyboard.tsx). 4B-5: the collapse into the black hole, development only.
 * 4B-6: the phone story (the portrait and the ridges answer the content's scrolling) and About's own tier (quality.ts).
 * 4C: the matter of the Arrival-to-About transformation: Arrival's nebula reorganising into About's (NebulaMatter) and Arrival's text
 * gathering into About's (TextMatter); the portrait's own matter is part of PortraitField.
 */
export default function AboutScene() {
    const portrait = useRef<THREE.Group>(null);
    const ground = useRef<THREE.Group>(null);
    return (
        <group name="about">
            <AboutClock />
            <AboutFraming />
            <AboutCursor />
            <Storyboard />
            <Sky />
            <Layer name="planet">
                <AboutPlanet />
            </Layer>
            <group ref={ground} name="about-ground-story">
                <Layer name="ground">
                    <Ground />
                </Layer>
            </group>
            <Layer name="nebula">
                <Nebula />
            </Layer>
            <group ref={portrait} name="about-portrait-story">
                <Layer name="portrait">
                    <PortraitField />
                </Layer>
            </group>
            <NebulaMatter />
            <TextMatter />
            <PhoneStory portrait={portrait} ground={ground} />
            {aboutPerf() && <AboutPerf />}
            {aboutCollapse() && (
                <SceneBoundary fallback={null}>
                    <Suspense fallback={null}>
                        <Collapse />
                    </Suspense>
                </SceneBoundary>
            )}
        </group>
    );
}
