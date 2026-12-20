"use client";

import dynamic from "next/dynamic";
import { chapterById } from "@/config/chapters";
import { DevTools } from "@/dev/DevTools";
import { useExperience } from "@/state/experience";
import { useEnvironment } from "@/state/useEnvironment";
import { ArrivalHero } from "@/ui/ArrivalHero";
import { Notice } from "@/ui/Notice";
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
                {/* Each finished chapter adds its own interface here. */}
                {chapter === "arrival" ? <ArrivalHero hasResume={hasResume} /> : <h1 className="sr-only">Nipul Rathod portfolio</h1>}
                <p className="sr-only" aria-live="polite">{chapterById[chapter].label}</p>
            </main>
            <Notice />
            {process.env.NODE_ENV !== "production" && <DevTools />}
        </>
    );
}
