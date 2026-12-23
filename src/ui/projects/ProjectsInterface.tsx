"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { PROJECTS_TEXT } from "@/config/projects";
import { useExperience } from "@/state/experience";
import { hurryVisit, leaveProject, projectsDom, useProjects, worldOf } from "@/state/projects";
import { projectsLayout } from "@/three/scenes/projects/layout";
import { spot } from "./quiet";
import { Showcase } from "./Showcase";
import { WorldTargets } from "./WorldTargets";

/**
 * The Projects chapter's words, over the canvas: number, heading and subtitle, and the way on. Sizes follow --s, one design px of the
 * world's composition (three/scenes/projects/layout.ts). The worlds that carry a project are buttons (WorldTargets.tsx); choosing one takes
 * the visitor there, and its showcase (Showcase.tsx) takes the place of these words until they come back.
 */
export function ProjectsInterface({ leaving }: { leaving: boolean }) {
    const root = useRef<HTMLDivElement>(null);
    const entered = useProjects((s) => s.entered);
    const phase = useProjects((s) => s.phase);
    const project = useProjects((s) => s.project);
    const home = useProjects((s) => s.words === "archive");
    const goTo = useExperience((s) => s.goTo);
    const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
    const layout = projectsLayout(size.w, size.h);

    useEffect(() => {
        const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    useLayoutEffect(() => {
        const el = root.current;
        if (!el) return;
        // While a showcase has the page, it says where the words are.
        if (!home) return;
        const run = () => {
            projectsDom.quiet = [...spot(el.querySelector(".projects-intro"), 0.72), ...spot(document.querySelector(".sound"), 0.6), ...spot(el.querySelector(".projects-next"), 0.35)];
        };
        run();
        const watch = new ResizeObserver(run);
        watch.observe(el.querySelector(".projects-intro")!);
        return () => {
            watch.disconnect();
            projectsDom.quiet = [];
        };
    }, [layout.mode, size, home]);

    // Inside a project, Escape and the chapter's own link in the menu both lead back to the archive; on the way, Escape hurries.
    useEffect(() => {
        if (phase === "archive") return;
        const back = () => (useProjects.getState().phase === "inside" ? leaveProject() : hurryVisit(1.8));
        const onKey = (e: KeyboardEvent) => {
            const { from, to } = useExperience.getState();
            if (e.key === "Escape" && !e.defaultPrevented && from === to) back();
        };
        const onClick = (e: globalThis.MouseEvent) => {
            if (e.target instanceof Element && e.target.closest('a[href="#projects"]')) back();
        };
        window.addEventListener("keydown", onKey);
        document.addEventListener("click", onClick);
        return () => {
            window.removeEventListener("keydown", onKey);
            document.removeEventListener("click", onClick);
        };
    }, [phase]);

    // Back in the archive, the keyboard is where it left: on the world one came from.
    const last = useRef(project);
    useEffect(() => {
        if (project) last.current = project;
        else if (last.current) {
            const world = worldOf(last.current);
            last.current = null;
            if (world && (document.activeElement === document.body || !document.activeElement)) projectsDom.targets.get(world)?.focus({ preventScroll: true });
        }
    }, [project]);

    const next = (event: MouseEvent) => {
        event.preventDefault();
        if (event.detail > 0) (event.currentTarget as HTMLElement).blur();
        // While the next chapter is unfinished, goTo only shows its notice.
        goTo("contact");
    };

    return (
        <div
            ref={root}
            className="projects"
            style={{ "--s": `${layout.s}px` } as CSSProperties}
            data-mode={layout.mode}
            data-entered={entered ? "" : undefined}
            data-away={home ? undefined : ""}
            inert={leaving}
            aria-hidden={leaving || undefined}
        >
            <header className="projects-intro" aria-hidden={!home || undefined}>
                <p className="projects-index">
                    <span>{PROJECTS_TEXT.index}</span>
                    <i aria-hidden />
                </p>
                <h1>{PROJECTS_TEXT.heading}</h1>
                <p className="projects-lede">{PROJECTS_TEXT.lede}</p>
                <i className="projects-rule" aria-hidden />
            </header>
            <WorldTargets active={entered && phase === "archive"} />
            {project && <Showcase key={project} id={project} layout={layout} />}
            <a className="projects-next" href="#contact" onClick={next} inert={!home} aria-label="Scroll to contact: continue to the next chapter">
                <span>{PROJECTS_TEXT.next}</span>
                <i aria-hidden />
            </a>
        </div>
    );
}
