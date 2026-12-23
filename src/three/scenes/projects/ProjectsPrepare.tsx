"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { isChapterStartHeld, releaseChapterStart, useExperience } from "@/state/experience";
import { takeProjectsRig } from "./prepare";

/**
 * Projects, ahead of time: mounted by the director once the opening is done (CHAPTER_PREPARE), for the rest of the session. It waits its
 * turn: the chapters before it prepare first, unless the visitor asks for Projects itself. A transition into Projects waits for it.
 */
export default function ProjectsPrepare() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const quality = useExperience((s) => s.quality);
    useEffect(() => {
        let alive = true;
        let taken: ReturnType<typeof takeProjectsRig> | null = null;
        let wait: ReturnType<typeof setTimeout>;
        const begin = () => {
            taken = takeProjectsRig(gl, quality, scene, camera);
            taken.ready
                .catch((error) => alive && console.warn("[projects] preparation failed", error))
                .finally(() => {
                    if (alive) releaseChapterStart("projects");
                });
        };
        const turn = () => {
            const { held, from, to } = useExperience.getState();
            const wanted = held === "projects" || to === "projects" || from === "projects";
            const busy = isChapterStartHeld("about") || isChapterStartHeld("skills") || from !== to;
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
    return null;
}
