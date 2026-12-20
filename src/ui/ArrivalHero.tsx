"use client";

import type { MouseEvent } from "react";
import { RESUME_PATH, isChapterReady } from "@/config/chapters";
import { useExperience } from "@/state/experience";
import { RESUME_MISSING } from "./TopNav";

/**
 * The Arrival chapter's text and buttons, laid out from the reference frame (1376 x 768): every size is a multiple of `--u`
 * (one design pixel), so the block keeps its place on the picture at any window size. Phones and portrait screens use their own stacked layout.
 */
export function ArrivalHero({ hasResume }: { hasResume: boolean }) {
    const goTo = useExperience((s) => s.goTo);
    const announce = useExperience((s) => s.announce);

    const explore = (event: MouseEvent) => {
        event.preventDefault();
        if (event.detail > 0) (event.currentTarget as HTMLElement).blur();
        // The visitor's next chapter. While it is unfinished, goTo only shows a notice.
        if (isChapterReady("about")) history.replaceState(null, "", "#about");
        goTo("about");
    };

    return (
        <>
            <section className="hero" aria-labelledby="hero-title">
                <p className="hero-name">
                    <span>Nipul Rathod</span>
                    <i aria-hidden />
                </p>
                <h1 id="hero-title" className="hero-title">
                    <span>Beyond</span> <span>the code.</span>
                </h1>
                <p className="hero-roles">
                    <span>Computer Engineer</span>
                    <b aria-hidden>·</b>
                    <span>Full Stack Developer</span>
                    <b aria-hidden>·</b>
                    <span>AI Enthusiast</span>
                </p>
                <p className="hero-lede">I turn ideas into intelligent, scalable and impactful digital experiences.</p>
                <div className="hero-actions">
                    <a className="btn btn-primary" href="#about" onClick={explore}>
                        Explore My Universe
                    </a>
                    {hasResume ? (
                        <a className="btn btn-secondary" href={RESUME_PATH} target="_blank" rel="noopener">
                            View Resume
                        </a>
                    ) : (
                        <a
                            className="btn btn-secondary"
                            role="link"
                            aria-disabled="true"
                            tabIndex={0}
                            title="Resume file has not been added yet"
                            onClick={(event) => {
                                event.preventDefault();
                                announce(RESUME_MISSING);
                            }}
                            onKeyDown={(event) => {
                                if (event.key === "Enter") announce(RESUME_MISSING);
                            }}
                        >
                            View Resume
                        </a>
                    )}
                </div>
            </section>
            <a className="scroll-hint" href="#about" onClick={explore} aria-label="Scroll to explore: continue to the next chapter">
                <span>Scroll to explore</span>
                <i aria-hidden />
            </a>
        </>
    );
}
