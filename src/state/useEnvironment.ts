"use client";

import { useEffect } from "react";
import { isChapterId, isChapterReady } from "@/config/chapters";
import { openContactPreview } from "./contactPreview";
import { pointer, useExperience, type Quality } from "./experience";
import { openProjectsPreview } from "./projectsPreview";
import { openSkillsPreview } from "./skillsPreview";

function detectQuality(): Quality {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  if (memory <= 2 || cores <= 2) return "low";
  if (memory <= 4 || cores <= 4 || matchMedia("(pointer: coarse)").matches) return "medium";
  return "high";
}

/** Browser-side wiring: device tier, reduced motion, pointer and URL hash. */
export function useEnvironment() {
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => useExperience.setState({ reducedMotion: motion.matches });

    // The cursor is recorded in `rawX` / `rawY` only. `pointer.x` / `pointer.y` (the camera parallax input the Phase 1 director reads) are
    // deliberately never set: the Arrival environment does not move with the cursor. Things that answer the cursor (the astronaut, its
    // particles, the nebula) read `rawX` / `rawY` / `active` and ease themselves back when `active` turns false.
    const onPointer = (e: PointerEvent) => {
      // A finger is not a cursor.
      if (e.pointerType === "touch") return;
      pointer.active = true;
      pointer.rawX = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.rawY = 1 - (e.clientY / window.innerHeight) * 2;
    };
    // The cursor left the window (or the tab lost focus): whatever was answering it lets go on its own.
    const release = () => {
      pointer.active = false;
    };
    const onLeave = (e: MouseEvent) => {
      if (e.relatedTarget === null) release();
    };
    const onVisibility = () => document.hidden && release();

    // Phase 4: the address is applied only once the opening is done, after Arrival's reveal, with the normal transition. A visitor who
    // arrives on #about sees boot, ENTER, the opening, Arrival, then the Arrival-to-About transition. Never a bypass of the opening.
    let pending = false;
    const onHash = (instant: boolean) => {
      if (useExperience.getState().intro !== "done") {
        pending = true;
        return;
      }
      pending = false;
      const id = window.location.hash.slice(1);
      if (isChapterId(id) && !isChapterReady(id)) {
        // A link to a chapter that is not built yet: say so, and put the address back on the chapter the visitor is actually seeing.
        history.replaceState(null, "", `#${useExperience.getState().to}`);
        useExperience.getState().goTo(id, instant);
        return;
      }
      useExperience.getState().goTo(isChapterId(id) ? id : "arrival", instant);
    };
    const onHashChange = () => onHash(false);

    useExperience.setState({ quality: detectQuality() });
    onMotion();
    // The review previews open on their own chapter; otherwise the address decides, as always.
    if (!openSkillsPreview() && !openProjectsPreview() && !openContactPreview()) onHash(true);
    const unsubscribe = useExperience.subscribe((s, prev) => {
      if (pending && s.intro === "done" && prev.intro !== "done") onHash(false);
    });

    motion.addEventListener("change", onMotion);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });
    window.addEventListener("pointercancel", release);
    document.documentElement.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      motion.removeEventListener("change", onMotion);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("pointercancel", release);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("hashchange", onHashChange);
      unsubscribe();
    };
  }, []);
}
