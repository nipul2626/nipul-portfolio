"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { chapterById } from "@/config/chapters";
import { ClockReadout } from "@/dev/ClockReadout";
import { DevTools } from "@/dev/DevTools";
import { useChapterInput } from "@/state/chapterInput";
import { useContact } from "@/state/contact";
import { useExperience } from "@/state/experience";
import { useEnvironment } from "@/state/useEnvironment";
import { AboutPanel } from "@/ui/about/AboutPanel";
import { ArrivalHero } from "@/ui/ArrivalHero";
import { TransitionSkip } from "@/ui/about/TransitionSkip";
import { BootScreen } from "@/ui/BootScreen";
import { Notice } from "@/ui/Notice";
import { SoundToggle } from "@/ui/SoundToggle";
import { TopNav } from "@/ui/TopNav";

// WebGL is browser-only. This is the single Canvas for all five chapters.
const Stage = dynamic(() => import("@/three/Stage"), { ssr: false });
// Skills, Projects, Contact: the interface loads with the chapter, so it adds nothing to the page while the chapter is not open.
const SkillsInterface = dynamic(() => import("@/ui/skills/SkillsInterface").then((m) => m.SkillsInterface), { ssr: false });
const ProjectsInterface = dynamic(() => import("@/ui/projects/ProjectsInterface").then((m) => m.ProjectsInterface), { ssr: false });
const ContactInterface = dynamic(() => import("@/ui/contact/ContactInterface").then((m) => m.ContactInterface), { ssr: false });

export function Experience({ hasResume }: { hasResume: boolean }) {
    useEnvironment();
    useChapterInput();
    const chapter = useExperience((s) => s.to);
    const from = useExperience((s) => s.from);
    // Phase 4: during a transition both chapters' interfaces are mounted; the outgoing one is inert and hidden from assistive technology.
    const leaving = from !== chapter ? from : undefined;
    const showHero = chapter === "arrival" || leaving === "arrival";
    const showAbout = chapter === "about" || leaving === "about";
    const showSkills = chapter === "skills" || leaving === "skills";
    const showProjects = chapter === "projects" || leaving === "projects";
    const showContact = chapter === "contact" || leaving === "contact";
    // On the way from Projects to Contact the menu is away until Contact's words come (contact.css).
    const arrived = useContact((s) => s.entered);
    const reduced = useExperience((s) => s.reducedMotion);
    const journey = leaving === "projects" && chapter === "contact" && !arrived && !reduced;
    useEffect(() => {
        if (leaving !== "arrival") return;
        const nodes = document.querySelectorAll<HTMLElement>(".hud-layer > .hero, .hud-layer > .scroll-hint");
        for (const node of nodes) {
            node.inert = true;
            node.setAttribute("aria-hidden", "true");
        }
        return () => {
            for (const node of nodes) {
                node.inert = false;
                node.removeAttribute("aria-hidden");
            }
        };
    }, [leaving]);
    const intro = useExperience((s) => s.intro);
    // Phase 3B: after the cinematic (not after a skip or the plain cross-fade), the hero shows at about 30% during the reveal, then rises.
    const heroRise = useExperience((s) => (s.introKind === "full" || s.introKind === "short") && !s.introSkipped);

    return (
        // Phase 3: `data-intro` lets the stylesheet keep the nav, hero and scroll prompt hidden until the opening reveals them.
        // `display: contents` (globals.css) keeps this wrapper out of the layout.
        <div className="intro-root" data-intro={intro} data-hero={heroRise ? "rise" : undefined} data-chapter={chapter} data-leaving={leaving} data-journey={journey ? "" : undefined}>
            <div className="stage-layer">
                <Stage />
            </div>
            <TopNav hasResume={hasResume} />
            <main className="hud-layer">
                {/* Each finished chapter adds its own interface here. */}
                {showHero ? <ArrivalHero hasResume={hasResume} /> : !showAbout && !showSkills && !showProjects && !showContact && <h1 className="sr-only">Nipul Rathod portfolio</h1>}
                {showAbout && <AboutPanel leaving={leaving === "about"} />}
                {showSkills && <SkillsInterface leaving={leaving === "skills"} />}
                {showProjects && <ProjectsInterface leaving={leaving === "projects"} />}
                {showContact && <ContactInterface leaving={leaving === "contact"} />}
                <p className="sr-only" aria-live="polite">{chapterById[chapter].label}</p>
            </main>
            <SoundToggle />
            <TransitionSkip />
            <Notice />
            <BootScreen />
            {process.env.NODE_ENV !== "production" && <DevTools />}
            {process.env.NODE_ENV !== "production" && <ClockReadout />}
        </div>
    );
}
