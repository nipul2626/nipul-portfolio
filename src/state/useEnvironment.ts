"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { isChapterId, isChapterReady } from "@/config/chapters";
import { pointer, useExperience, type Quality } from "./experience";

function detectQuality(): Quality {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  if (memory <= 2 || cores <= 2) return "low";
  if (memory <= 4 || cores <= 4 || matchMedia("(pointer: coarse)").matches) return "medium";
  return "high";
}

/** How long the camera and layers take to glide back to centre after the cursor leaves the window. */
const RECOVER_SECONDS = 1.6;

/** Browser-side wiring: device tier, reduced motion, pointer and URL hash. */
export function useEnvironment() {
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => useExperience.setState({ reducedMotion: motion.matches });

    let recover: gsap.core.Tween | null = null;
    const onPointer = (e: PointerEvent) => {
      // A finger is not a cursor: touching the screen must not jerk the camera to wherever the tap landed.
      if (e.pointerType === "touch") return;
      recover?.kill();
      recover = null;
      pointer.active = true;
      pointer.rawX = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.rawY = 1 - (e.clientY / window.innerHeight) * 2;
      pointer.x = pointer.rawX;
      pointer.y = pointer.rawY;
    };
    // The cursor left the window (or the tab lost focus): do not leave the scene leaning toward the last position it saw.
    const release = () => {
      if (!pointer.active) return;
      pointer.active = false;
      recover?.kill();
      recover = gsap.to(pointer, { x: 0, y: 0, duration: RECOVER_SECONDS, ease: "power2.out", overwrite: true });
    };
    const onLeave = (e: MouseEvent) => {
      if (e.relatedTarget === null) release();
    };
    const onVisibility = () => document.hidden && release();

    const onHash = (instant: boolean) => {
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
    onHash(true);

    motion.addEventListener("change", onMotion);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("pointerdown", onPointer, { passive: true });
    window.addEventListener("pointercancel", release);
    document.documentElement.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      recover?.kill();
      motion.removeEventListener("change", onMotion);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("pointercancel", release);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);
}
