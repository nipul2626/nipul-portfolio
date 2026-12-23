"use client";

import { useEffect, useState } from "react";
import { TRANSITION_SKIP } from "@/config/about";
import { skipTransition, useExperience } from "@/state/experience";

/**
 * Phase 4C: Skip, bottom right (where the opening's SKIP INTRO stands), while Arrival becomes About (and About Skills, Skills Projects, and Projects Contact). It hurries the rest of the
 * transformation so it finishes within TRANSITION_SKIP.seconds, through every stage (Escape does the same, state/chapterInput.ts); the
 * score hands over to the next chapter's theme. Not shown with reduced motion (that transition is a short cross-fade already).
 */
export function TransitionSkip() {
    const running = useExperience((s) => ((s.from === "arrival" && s.to === "about") || (s.from === "about" && s.to === "skills") || (s.from === "skills" && s.to === "projects") || (s.from === "projects" && s.to === "contact")) && !s.reducedMotion);
    const [used, setUsed] = useState(false);
    useEffect(() => {
        if (!running) setUsed(false);
    }, [running]);
    if (!running || used) return null;
    return (
        <button
            type="button"
            className="boot-skip about-skip"
            onClick={() => {
                skipTransition(TRANSITION_SKIP.seconds);
                setUsed(true);
            }}
        >
            {TRANSITION_SKIP.label}
        </button>
    );
}
