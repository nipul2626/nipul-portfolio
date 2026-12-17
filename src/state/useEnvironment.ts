"use client";

import { useEffect } from "react";
import { isChapterId } from "@/config/chapters";
import { pointer, useExperience, type Quality } from "./experience";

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
    const onPointer = (e: PointerEvent) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = 1 - (e.clientY / window.innerHeight) * 2;
    };
    const onHash = (instant: boolean) => {
      const id = window.location.hash.slice(1);
      useExperience.getState().goTo(isChapterId(id) ? id : "arrival", instant);
    };
    const onHashChange = () => onHash(false);

    useExperience.setState({ quality: detectQuality() });
    onMotion();
    onHash(true);

    motion.addEventListener("change", onMotion);
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("hashchange", onHashChange);
    return () => {
      motion.removeEventListener("change", onMotion);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);
}
