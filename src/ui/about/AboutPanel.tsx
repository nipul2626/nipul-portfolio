"use client";

import { useLayoutEffect, useRef } from "react";
import { ABOUT_TEXT } from "@/config/about";
import { EducationTimeline } from "./EducationTimeline";
import { HighlightCards } from "./HighlightCards";
import { InterestRow } from "./InterestRow";
import { attachPanelTimeline } from "./panelTimeline";

/**
 * The About chapter's content (Phase 4): semantic DOM in the HUD layer, sized in `--u` like the Arrival hero, so on desktop every block
 * keeps its place on the picture at any window size. On phones and portrait screens the same content scrolls in its own container over
 * a dark scrim, below the portrait (blueprint section 13). Its entrance and exit run on the transition clock (panelTimeline.ts).
 */
export function AboutPanel({ leaving }: { leaving: boolean }) {
    const root = useRef<HTMLDivElement>(null);

    // Before the first paint, so the blocks never flash in their final place before the entrance starts.
    useLayoutEffect(() => (root.current ? attachPanelTimeline(root.current) : undefined), []);

    return (
        <div className="about-scroll" data-chapter-scroll="" inert={leaving} aria-hidden={leaving || undefined}>
            <article ref={root} className="about-panel" aria-labelledby="about-title">
                <p className="about-index" data-panel-block="index">
                    <span>{ABOUT_TEXT.index}</span>
                    <i aria-hidden />
                </p>
                <h1 id="about-title" className="about-title" data-panel-block="heading">
                    {ABOUT_TEXT.heading}
                </h1>
                <p className="about-intro" data-panel-block="intro">
                    {ABOUT_TEXT.intro.before}
                    <strong>{ABOUT_TEXT.intro.name}</strong>
                    {ABOUT_TEXT.intro.after}
                </p>
                <InterestRow />
                <EducationTimeline />
                <HighlightCards />
            </article>
        </div>
    );
}
