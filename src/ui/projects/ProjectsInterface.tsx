"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { PROJECTS_TEXT } from "@/config/projects";
import { assignedWorlds } from "@/config/projectWorlds";
import { projectById } from "@/config/projectsData";
import { useExperience } from "@/state/experience";
import { projectsDom, useProjects } from "@/state/projects";
import { projectsLayout } from "@/three/scenes/projects/layout";

/**
 * The Projects chapter's words, over the canvas: number, heading and subtitle, and the way on. Sizes follow --s, one design px of the
 * world's composition (three/scenes/projects/layout.ts). The worlds themselves carry no names on the page, as in the reference; the list
 * of projects is there for assistive technology.
 */
export function ProjectsInterface({ leaving }: { leaving: boolean }) {
    const root = useRef<HTMLDivElement>(null);
    const entered = useProjects((s) => s.entered);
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
        const spot = (node: Element | null, k: number, grow = 0) => {
            const r = node?.getBoundingClientRect();
            return r ? [{ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: r.width / 2 + grow, h: r.height / 2 + grow, k }] : [];
        };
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
    }, [layout.mode, size]);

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
            inert={leaving}
            aria-hidden={leaving || undefined}
        >
            <header className="projects-intro">
                <p className="projects-index">
                    <span>{PROJECTS_TEXT.index}</span>
                    <i aria-hidden />
                </p>
                <h1>{PROJECTS_TEXT.heading}</h1>
                <p className="projects-lede">{PROJECTS_TEXT.lede}</p>
                <i className="projects-rule" aria-hidden />
            </header>
            <ul className="sr-only">
                {assignedWorlds().map(({ id, projectId }) => (
                    <li key={id}>
                        {projectById[projectId].name}: {projectById[projectId].about}
                    </li>
                ))}
            </ul>
            <a className="projects-next" href="#contact" onClick={next} aria-label="Scroll to contact: continue to the next chapter">
                <span>{PROJECTS_TEXT.next}</span>
                <i aria-hidden />
            </a>
        </div>
    );
}
