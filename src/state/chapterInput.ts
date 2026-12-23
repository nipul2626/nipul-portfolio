"use client";

import { useEffect } from "react";
import { INPUT, TRANSITION_SKIP } from "@/config/about";
import type { ChapterId } from "@/config/chapters";
import { skipTransition, useExperience } from "./experience";
import { useProjects } from "./projects";

/**
 * Phase 4: scroll, swipe and keys as chapter triggers. A gesture is a trigger, not a scrubber: it calls the same `goTo` as the nav and
 * the hero buttons, so every way in plays the one timed transition.
 *
 * Rules (blueprint section 8):
 *  - Only once the opening is done, while no transition runs and the phone menu is closed.
 *  - Wheel: deltaY summed (line and page modes normalised) must reach 60 px within 400 ms. The wheel is then ignored for the whole
 *    transition plus 600 ms, so trackpad inertia cannot start a second one.
 *  - Touch: an upward (or downward) swipe of at least 48 px, mostly vertical, ending within 600 ms.
 *  - Keys: Page Down, Down arrow and Space go forward; Page Up and Up arrow go back. Never while focus is in a control.
 *  - Phase 4C: Escape during a transition skips the rest of it (it finishes quickly, through every stage; skipTransition).
 *  - Where a chapter's own content scrolls (About on phones), a gesture changes chapter only when that content was already at its edge
 *    when the gesture began. It never fights the content's own scrolling.
 *  - Inside a project, or on the way to it or back (state/projects.ts), nothing here changes chapters: its page scrolls, and Escape is its way back.
 *  - Listeners are passive; nothing calls preventDefault.
 */

/** The order the chapters are read in, for "next" and "previous". */
const ORDER: ChapterId[] = ["arrival", "about", "skills", "projects", "contact"];

/** Marks a chapter's own scrolling content (About on phones). */
export const SCROLL_REGION = "[data-chapter-scroll]";

function neighbour(direction: 1 | -1): ChapterId | null {
    const current = useExperience.getState().to;
    const next = ORDER[ORDER.indexOf(current) + direction];
    return next ?? null;
}

function idle(): boolean {
    const s = useExperience.getState();
    if (s.intro !== "done" || s.from !== s.to) return false;
    if (s.to === "projects" && useProjects.getState().phase !== "archive") return false;
    // The phone menu (TopNav) keeps its open state to itself; its button says whether it is open.
    if (document.querySelector('.menu-button[aria-expanded="true"]')) return false;
    return true;
}

function go(direction: 1 | -1) {
    const id = neighbour(direction);
    if (!id) return;
    // The address follows chapters that exist, as the nav does; an unfinished chapter only shows its notice.
    const before = useExperience.getState().to;
    useExperience.getState().goTo(id);
    const after = useExperience.getState().to;
    if (after !== before) history.replaceState(null, "", `#${after}`);
}

/** Can the scrolling region under this target still move in this direction? (1 = down the content, -1 = up.) */
function regionCanScroll(target: EventTarget | null, direction: 1 | -1): boolean {
    const region = target instanceof Element ? target.closest(SCROLL_REGION) : null;
    if (!(region instanceof HTMLElement)) return false;
    if (region.scrollHeight <= region.clientHeight + 1) return false;
    if (direction > 0) return region.scrollTop + region.clientHeight < region.scrollHeight - 1;
    return region.scrollTop > 1;
}

function isControl(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    return Boolean(target.closest("input, textarea, select, button, a[href], [role='button'], [role='link'], [contenteditable]"));
}

/** Mount once (components/Experience.tsx). */
export function useChapterInput() {
    useEffect(() => {
        let sum = 0;
        let sumStart = 0;
        let lastWheel = -Infinity;
        let lockedUntil = 0;
        // Whether the scrolling region could still move when the current wheel burst began.
        let burstBlocked = false;

        const now = () => performance.now() / 1000;

        // The wheel stays locked for the whole transition and lockAfter beyond its end.
        const unsubscribe = useExperience.subscribe((s, prev) => {
            if (s.from === s.to && prev.from !== prev.to) lockedUntil = now() + INPUT.wheel.lockAfter;
        });

        const onWheel = (e: WheelEvent) => {
            const t = now();
            const s = useExperience.getState();
            if (s.from !== s.to || t < lockedUntil || !idle()) {
                sum = 0;
                return;
            }
            if (e.ctrlKey) return; // pinch-zoom on trackpads
            const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
            const dy = e.deltaY * scale;
            if (t - lastWheel > INPUT.wheel.window || Math.sign(dy) !== Math.sign(sum)) {
                sum = 0;
                sumStart = t;
                burstBlocked = regionCanScroll(e.target, dy > 0 ? 1 : -1);
            }
            lastWheel = t;
            if (burstBlocked) return;
            sum += dy;
            if (t - sumStart <= INPUT.wheel.window && Math.abs(sum) >= INPUT.wheel.threshold) {
                const direction = sum > 0 ? 1 : -1;
                sum = 0;
                lockedUntil = t + INPUT.wheel.lockAfter;
                go(direction);
            }
        };

        let touch: { x: number; y: number; t: number; blockedDown: boolean; blockedUp: boolean } | null = null;
        const onTouchStart = (e: TouchEvent) => {
            if (e.touches.length !== 1) {
                touch = null;
                return;
            }
            const p = e.touches[0];
            touch = { x: p.clientX, y: p.clientY, t: now(), blockedDown: regionCanScroll(e.target, 1), blockedUp: regionCanScroll(e.target, -1) };
        };
        const onTouchEnd = (e: TouchEvent) => {
            const start = touch;
            touch = null;
            if (!start || !idle()) return;
            const p = e.changedTouches[0];
            if (!p) return;
            const dx = p.clientX - start.x;
            const dy = start.y - p.clientY; // positive: the finger moved up, which reads as "scroll down"
            if (now() - start.t > INPUT.swipe.time) return;
            if (Math.abs(dy) < INPUT.swipe.distance || Math.abs(dy) < Math.abs(dx) * 1.5) return;
            const direction = dy > 0 ? 1 : -1;
            if (direction > 0 ? start.blockedDown : start.blockedUp) return;
            go(direction);
        };

        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
            if (e.key === "Escape") {
                const s = useExperience.getState();
                if (s.intro === "done" && s.from !== s.to) skipTransition(TRANSITION_SKIP.seconds);
                return;
            }
            if (isControl(e.target)) return;
            let direction: 1 | -1 | 0 = 0;
            if (e.key === "PageDown" || e.key === "ArrowDown" || (e.key === " " && !e.shiftKey)) direction = 1;
            else if (e.key === "PageUp" || e.key === "ArrowUp" || (e.key === " " && e.shiftKey)) direction = -1;
            if (!direction || !idle()) return;
            if (regionCanScroll(document.activeElement, direction)) return;
            go(direction);
        };

        window.addEventListener("wheel", onWheel, { passive: true });
        window.addEventListener("touchstart", onTouchStart, { passive: true });
        window.addEventListener("touchend", onTouchEnd, { passive: true });
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("wheel", onWheel);
            window.removeEventListener("touchstart", onTouchStart);
            window.removeEventListener("touchend", onTouchEnd);
            window.removeEventListener("keydown", onKey);
            unsubscribe();
        };
    }, []);
}
