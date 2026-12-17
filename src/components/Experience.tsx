"use client";

import dynamic from "next/dynamic";
import { chapterById } from "@/config/chapters";
import { DevTools } from "@/dev/DevTools";
import { useExperience } from "@/state/experience";
import { useEnvironment } from "@/state/useEnvironment";
import { TopNav } from "@/ui/TopNav";

// WebGL is browser-only. This is the single Canvas for all five chapters.
const Stage = dynamic(() => import("@/three/Stage"), { ssr: false });

export function Experience({ hasResume }: { hasResume: boolean }) {
  useEnvironment();
  const chapter = useExperience((s) => s.to);

  return (
    <>
      <div className="stage-layer">
        <Stage />
      </div>
      <TopNav hasResume={hasResume} />
      <main className="hud-layer">
        {/* Chapter interfaces are added from Phase 2 onwards. */}
        <h1 className="sr-only">Nipul Rathod portfolio</h1>
        <p className="sr-only" aria-live="polite">{chapterById[chapter].label}</p>
      </main>
      {process.env.NODE_ENV !== "production" && <DevTools />}
    </>
  );
}
