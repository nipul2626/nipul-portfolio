"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { stageFor } from "@/config/projectStages";
import { projectById, type CaseTab, type ProjectId } from "@/config/projectsData";
import { leaveProject, projectsDom, useProjects } from "@/state/projects";
import type { ProjectsLayout } from "@/three/scenes/projects/layout";
import { CaseStudy } from "./CaseStudy";
import { Icon } from "./icons";
import { Phones } from "./Phones";
import { spot } from "./quiet";

/** The small figure that goes with a name. */
const FIGURES = {
    orbit: (
        <svg viewBox="0 0 100 60" aria-hidden>
            <path d="M4 50C40 52 84 34 88 14" pathLength={1} />
            <path className="mark-star" d="M88 3l2.200 7.800L98 13l-7.800 2.200L88 23l-2.200-7.800L78 13l7.800-2.200z" />
        </svg>
    ),
    pulse: (
        <svg viewBox="0 0 100 60" aria-hidden>
            <path d="M2 34h26l5-10 7 24 8-42 8 40 6-18 4 6h32" pathLength={1} />
        </svg>
    ),
    facets: (
        <svg viewBox="0 0 100 60" aria-hidden>
            <path d="M30 8l18 10v22L30 50 12 40V18zM30 8v21M12 18l18 11 18-11M30 29v21M60 20l11 6v13l-11 6-11-6V26zM80 12l6 3.500v7L80 26l-6-3.500v-7z" pathLength={1} />
        </svg>
    ),
} as const;

/** `wide`: the page of the reference. `page`: portrait screens, one column that scrolls. `split`: very low screens, the words scroll beside the platform. */
export const flowOf = (layout: ProjectsLayout) => (layout.mode === "tall" ? "page" : layout.h < 540 ? "split" : "wide");

/**
 * A project's showcase, the same for all of them: who it is, its screens on the platform, and its case study. What it says comes from
 * config/projectsData.ts, its colours and its place from config/projectStages.ts. It stands ready, unseen, while the eye travels.
 */
export function Showcase({ id, layout }: { id: ProjectId; layout: ProjectsLayout }) {
    const project = projectById[id];
    const { palette } = stageFor(id);
    const shown = useProjects((s) => s.words === "showcase");
    const root = useRef<HTMLElement>(null);
    const title = useRef<HTMLHeadingElement>(null);
    const [tab, setTab] = useState<CaseTab>("overview");
    const flow = flowOf(layout);

    // Where the words are, for the world behind them; and where this page has its platform.
    useLayoutEffect(() => {
        const el = root.current;
        if (!el) return;
        const stage = el.querySelector<HTMLElement>(".show-stage");
        const run = () => {
            projectsDom.stand = flow === "page" && stage ? stage.offsetTop + stage.offsetHeight : null;
            if (!shown) return;
            projectsDom.quiet = flow === "wide" ? [...spot(el.querySelector(".show-id"), 0.62, 6), ...spot(el.querySelector(".case"), 0.55, -10), ...spot(document.querySelector(".sound"), 0.6)] : flow === "split" ? spot(el, 0.7) : [];
        };
        run();
        const watch = new ResizeObserver(run);
        watch.observe(el);
        const scroll = () => (projectsDom.scroll = flow === "page" ? el.scrollTop : 0);
        scroll();
        el.addEventListener("scroll", scroll, { passive: true });
        return () => {
            watch.disconnect();
            el.removeEventListener("scroll", scroll);
        };
    }, [flow, shown, layout.w, layout.h]);
    useLayoutEffect(
        () => () => {
            projectsDom.stand = null;
            projectsDom.scroll = 0;
        },
        [],
    );
    useLayoutEffect(() => {
        if (shown) title.current?.focus({ preventScroll: true });
    }, [shown]);

    const openCase = () => {
        const next = tab === "overview" ? "problem" : tab;
        setTab(next);
        const el = document.getElementById(`case-tab-${next}`);
        el?.focus({ preventScroll: true });
        if (flow !== "wide") root.current?.scrollTo({ top: (root.current.querySelector<HTMLElement>(".case")?.offsetTop ?? 0) - 72, behavior: "smooth" });
    };

    const { wordmark: W } = project;
    return (
        <section
            ref={root}
            className="show"
            data-shown={shown || undefined}
            data-flow={flow}
            data-status={project.status}
            data-chapter-scroll
            inert={!shown}
            aria-labelledby="show-title"
            style={{ "--accent": palette.accent, "--light": palette.light, "--deep": palette.deep, "--second": palette.second } as CSSProperties}
        >
            <header className="show-head">
                <button type="button" className="show-back" onClick={() => leaveProject()}>
                    <Icon name="back" />
                    Back to Projects
                </button>
                <p className="show-index">
                    <span>{project.number}</span>
                    <b>{project.status === "planned" ? "Planned project" : "Project"}</b>
                    <i aria-hidden />
                </p>
                <h1 id="show-title" ref={title} tabIndex={-1} data-long={project.name.length > 14 || undefined}>
                    <span className="mark">
                        {W.plain}
                        <em>{W.accent}</em>
                    </span>
                    <span className={`mark-figure mark-${W.figure}`}>{FIGURES[W.figure]}</span>
                </h1>
                <p className="show-subtitle">{project.subtitle}</p>
            </header>
            <div className="show-stage">
                <Phones project={id} note={project.mockupAssets.note} />
            </div>
            <div className="show-id">
                <p className="show-text">{project.description}</p>
                <ul className="show-meta">
                    {project.metadata.map((m) => (
                        <li key={m.label}>
                            <Icon name={m.icon} />
                            <b>{m.value}</b>
                            <span>{m.label}</span>
                        </li>
                    ))}
                </ul>
                <div className="show-actions">
                    {project.demoUrl && (
                        <a href={project.demoUrl} target="_blank" rel="noopener noreferrer" data-main>
                            <Icon name="play" />
                            Live Demo
                            <Icon name="out" className="out" />
                        </a>
                    )}
                    {project.sourceUrl && (
                        <a href={project.sourceUrl} target="_blank" rel="noopener noreferrer" data-main={!project.demoUrl || undefined}>
                            <Icon name="github" />
                            Source Code
                            <Icon name="out" className="out" />
                        </a>
                    )}
                    <button type="button" onClick={openCase} data-main={(!project.demoUrl && !project.sourceUrl) || undefined}>
                        <Icon name="case" />
                        Case Study
                    </button>
                </div>
            </div>
            <CaseStudy project={project} tab={tab} onTab={setTab} />
        </section>
    );
}
