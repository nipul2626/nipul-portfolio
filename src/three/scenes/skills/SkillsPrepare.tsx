"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { releaseChapterStart, useExperience } from "@/state/experience";
import { skillsFonts, takeSkillsRig } from "./prepare";

/**
 * Skills, ahead of time: mounted by the director once the opening is done (CHAPTER_PREPARE), for the rest of the session. It builds and
 * compiles the chapter's rig and keeps it, so entering Skills, now or again later, starts on a world that is ready. A transition into
 * Skills waits for it (state/experience.ts holdChapterStart).
 */
export default function SkillsPrepare() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const quality = useExperience((s) => s.quality);
    useEffect(() => {
        let alive = true;
        let taken: ReturnType<typeof takeSkillsRig> | null = null;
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
        return () => {
            alive = false;
            taken?.done();
        };
    }, [gl, scene, camera, quality]);
    return null;
}
