"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { isChapterStartHeld, releaseChapterStart, useExperience } from "@/state/experience";
import { skillsFonts, takeSkillsRig } from "./prepare";

/**
 * Skills, ahead of time: mounted by the director once the opening is done (CHAPTER_PREPARE), for the rest of the session. It builds and
 * compiles the chapter's rig and keeps it, so entering Skills, now or again later, starts on a world that is ready. A transition into
 * Skills waits for it (state/experience.ts holdChapterStart). It never begins while About is being prepared or while one chapter is changing
 * into another, unless the visitor asks for Skills itself: a running transition has the main thread to itself.
 */
export default function SkillsPrepare() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const quality = useExperience((s) => s.quality);
    useEffect(() => {
        let alive = true;
        let taken: ReturnType<typeof takeSkillsRig> | null = null;
        let wait: ReturnType<typeof setTimeout>;
        const begin = () => {
            void skillsFonts()
                .then(() => {
                    if (!alive) return;
                    taken = takeSkillsRig(gl, quality, scene, camera);
                    return taken.ready;
                })
                .catch((error) => console.warn("[skills] preparation failed", error))
                .finally(() => {
                    if (alive) releaseChapterStart("skills");
                });
        };
        const turn = () => {
            const { held, from, to } = useExperience.getState();
            const wanted = held === "skills" || to === "skills" || from === "skills";
            if (wanted || !(isChapterStartHeld("about") || from !== to)) begin();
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
