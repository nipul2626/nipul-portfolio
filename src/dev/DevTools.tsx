"use client";

import { useEffect, useState } from "react";
import { stats, useExperience } from "@/state/experience";

/**
 * Development only.
 * D: stats and calibration object   R: reference overlay
 * X: difference blend               [ and ]: overlay opacity
 */
export function DevTools() {
  const chapter = useExperience((s) => s.to);
  const quality = useExperience((s) => s.quality);
  const debug = useExperience((s) => s.debug);
  const [overlay, setOverlay] = useState(false);
  const [difference, setDifference] = useState(false);
  const [opacity, setOpacity] = useState(0.5);
  const [missing, setMissing] = useState<string | null>(null);
  const [, tick] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (key === "d") useExperience.setState((s) => ({ debug: !s.debug }));
      if (key === "r") setOverlay((v) => !v);
      if (key === "x") setDifference((v) => !v);
      if (key === "[") setOpacity((v) => Math.max(0.1, v - 0.1));
      if (key === "]") setOpacity((v) => Math.min(1, v + 0.1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!debug) return;
    const timer = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [debug]);

  const src = `/_reference/${chapter}.png`;

  return (
    <>
      {overlay && missing !== src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          onError={() => setMissing(src)}
          className="pointer-events-none fixed inset-0 z-50 h-full w-full object-cover"
          style={{ opacity: difference ? 1 : opacity, mixBlendMode: difference ? "difference" : "normal" }}
        />
      )}
      {(debug || (overlay && missing === src)) && (
        <pre className="fixed bottom-3 left-3 z-[60] rounded-ui border border-ink/20 bg-void/90 p-3 text-[11px] leading-5">
          {overlay && missing === src
            ? `Missing public${src}`
            : `chapter  ${chapter}\nquality  ${quality}\nfps      ${stats.fps.toFixed(0)}\ncalls    ${stats.calls}\ntris     ${stats.triangles}`}
        </pre>
      )}
    </>
  );
}
