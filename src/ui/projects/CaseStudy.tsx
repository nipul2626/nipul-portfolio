"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CASE_TABS, type CaseTab, type ProjectInfo } from "@/config/projectsData";
import { Icon } from "./icons";

/** How long the old content takes to leave before the new one comes (ms). */
const SWAP = 170;

/** The case study: eight tabs and what stands under them. The world behind never stops; only the words change. */
export function CaseStudy({ project, tab, onTab }: { project: ProjectInfo; tab: CaseTab; onTab: (tab: CaseTab) => void }) {
    const [seen, setSeen] = useState(tab);
    const list = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (seen === tab) return;
        const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const wait = setTimeout(() => setSeen(tab), calm ? 0 : SWAP);
        return () => clearTimeout(wait);
    }, [seen, tab]);
    // On narrow screens the row of tabs scrolls: the chosen one is brought to its middle.
    useEffect(() => {
        const row = list.current;
        const el = row?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (row && el && row.scrollWidth > row.clientWidth) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
    }, [tab]);

    const onKey = (e: KeyboardEvent) => {
        const at = CASE_TABS.findIndex((t) => t.id === tab);
        const n = CASE_TABS.length;
        const to = e.key === "ArrowRight" ? (at + 1) % n : e.key === "ArrowLeft" ? (at + n - 1) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
        if (to < 0) return;
        e.preventDefault();
        onTab(CASE_TABS[to].id);
        list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus({ preventScroll: true });
    };

    const section = project.caseStudySections[seen];
    const kind = section.kind ?? "cards";
    return (
        <div className="case">
            <div className="case-tabs" role="tablist" aria-label={`${project.name} case study`} ref={list} onKeyDown={onKey}>
                {CASE_TABS.map((t) => (
                    <button key={t.id} type="button" role="tab" id={`case-tab-${t.id}`} aria-selected={t.id === tab} aria-controls="case-panel" tabIndex={t.id === tab ? 0 : -1} onClick={() => onTab(t.id)}>
                        {t.label}
                    </button>
                ))}
            </div>
            <div className="case-panel" role="tabpanel" id="case-panel" aria-labelledby={`case-tab-${tab}`} data-leaving={seen !== tab || undefined}>
                <div className="case-body" key={seen} data-kind={kind} data-count={section.cards.length}>
                    <article className="case-lead">
                        <h2>
                            <Icon name={seen === "overview" ? "target" : seen === "architecture" ? "server" : seen === "stack" ? "code" : seen === "results" ? "flag" : seen === "features" ? "layers" : seen === "solution" ? "route" : seen === "challenges" ? "shield" : "chat"} />
                            {section.heading}
                        </h2>
                        <p>{section.text}</p>
                        {section.note && <p className="case-note">{section.note}</p>}
                    </article>
                    <ul className="case-cards">
                        {section.cards.map((c) => (
                            <li key={c.title}>
                                <Icon name={c.icon} />
                                <h3>{c.title}</h3>
                                {kind === "stack" ? (
                                    <p className="case-chips">
                                        {c.text.split(/[,;] /).map((x) => (
                                            <span key={x}>{x}</span>
                                        ))}
                                    </p>
                                ) : (
                                    <p>{c.text}</p>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </div>
    );
}
