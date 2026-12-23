"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { SKILLS_TEXT } from "@/config/skills";
import { categoryById, PROJECTS, TECHNOLOGIES } from "@/config/skillsData";
import { useSkills } from "@/state/skills";
import { TechIcon } from "./TechIcon";

const step = (i: number) => ({ "--i": i }) as CSSProperties;

/** How long the outgoing content stays while it fades (app/skills.css .skills-info[data-leaving]). */
const LEAVE_MS = 520;

function Information({ index, leaving }: { index: number; leaving: boolean }) {
    const t = TECHNOLOGIES[index];
    const uses = t.used ?? t.fits ?? [];
    return (
        <div className="skills-info" data-leaving={leaving ? "" : undefined} aria-hidden={leaving || undefined}>
            <div className="skills-info-name" style={step(0)}>
                <TechIcon id={t.icon} />
                <h2 data-long={t.name.length > 13 ? "" : undefined}>{t.name}</h2>
            </div>
            <p className="skills-info-category" style={step(1)}>{categoryById[t.category].label}</p>
            <p className="skills-info-text" style={step(2)}>{t.description}</p>
            <i className="skills-info-rule" style={step(3)} aria-hidden />
            <div className="skills-info-uses" style={step(4)}>
                <h3>{t.used ? SKILLS_TEXT.used : SKILLS_TEXT.fits}</h3>
                <ul>
                    {uses.map((u) => (
                        <li key={u}>{u}</li>
                    ))}
                </ul>
            </div>
            {t.projects && (
                <div className="skills-info-projects" style={step(5)}>
                    <h3>{SKILLS_TEXT.projects}</h3>
                    {t.projects.map((p) => (
                        <p key={p}>
                            <b>{PROJECTS[p].name}</b>
                            <span>{PROJECTS[p].about}</span>
                        </p>
                    ))}
                </div>
            )}
        </div>
    );
}

/**
 * The selected technology, in the reference's corner brackets. The frame never moves: when the selection changes, the old words sink away
 * while the new ones rise line by line in the same place. Only this component renders again; the 3D world is not touched by it.
 */
export function InformationPanel() {
    const selected = useSkills((s) => s.selected);
    const [shown, setShown] = useState({ now: selected, before: -1 });
    if (shown.now !== selected) setShown({ now: selected, before: shown.now });
    useEffect(() => {
        if (shown.before < 0) return;
        const timer = window.setTimeout(() => setShown((s) => ({ ...s, before: -1 })), LEAVE_MS);
        return () => window.clearTimeout(timer);
    }, [shown]);

    return (
        <aside className="skills-panel" aria-label="Selected technology" data-quiet="panel">
            <i className="skills-corner" /><i className="skills-corner" /><i className="skills-corner" /><i className="skills-corner" />
            <p className="skills-panel-title">{SKILLS_TEXT.select}</p>
            <div className="skills-panel-body" data-chapter-scroll="">
                {shown.before >= 0 && <Information key={`out-${shown.before}`} index={shown.before} leaving />}
                <Information key={shown.now} index={shown.now} leaving={false} />
            </div>
            <p className="sr-only" aria-live="polite">{`${TECHNOLOGIES[selected].name} selected`}</p>
        </aside>
    );
}
