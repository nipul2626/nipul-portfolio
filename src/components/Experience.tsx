
"use client";

import dynamic from "next/dynamic";
import { chapterById } from "@/config/chapters";
import { ClockReadout } from "@/dev/ClockReadout";
import { DevTools } from "@/dev/DevTools";
import { useExperience } from "@/state/experience";
import { useEnvironment } from "@/state/useEnvironment";
import { ArrivalHero } from "@/ui/ArrivalHero";
import { BootScreen } from "@/ui/BootScreen";
import { Notice } from "@/ui/Notice";
import { SoundToggle } from "@/ui/SoundToggle";
import { TopNav } from "@/ui/TopNav";

// WebGL is browser-only. This is the single Canvas for all five chapters.
const Stage = dynamic(() => import("@/three/Stage"), { ssr: false });

export function Experience({ hasResume }: { hasResume: boolean }) {
    useEnvironment();
    const chapter = useExperience((s) => s.to);
    const intro = useExperience((s) => s.intro);

    // Phase 3B: after the cinematic (not after a skip or the plain cross-fade), the hero shows at about 30% during the reveal, then rises.
    const heroRise = useExperience((s) => (s.introKind === "full" || s.introKind === "short") && !s.introSkipped);

    return (
        // Phase 3: `data-intro` lets the stylesheet keep the nav, hero and scroll prompt hidden until the opening reveals them.
        // `display: contents` (globals.css) keeps this wrapper out of the layout.
        <div className="intro-root" data-intro={intro} data-hero={heroRise ? "rise" : undefined}>
            <div className="stage-layer">
                <Stage />
            </div>

            <TopNav hasResume={hasResume} />

            <main className="hud-layer">
                {/* Each finished chapter adds its own interface here. */}
                {chapter === "arrival" ? <ArrivalHero hasResume={hasResume} /> : <h1 className="sr-only">Nipul Rathod portfolio</h1>}
                <p className="sr-only" aria-live="polite">{chapterById[chapter].label}</p>
            </main>

            {/* Phase 3C: persistent sound control, independent of chapter content. */}
            <SoundToggle />

            <Notice />
            <BootScreen />

            {process.env.NODE_ENV !== "production" && <DevTools />}
            {process.env.NODE_ENV !== "production" && <ClockReadout />}
        </div>
    );
}
