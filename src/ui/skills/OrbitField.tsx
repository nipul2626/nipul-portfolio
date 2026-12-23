"use client";

import type { KeyboardEvent } from "react";
import { CATEGORIES, groupMembers, TECHNOLOGIES } from "@/config/skillsData";
import { useSkills } from "@/state/skills";
import { skillsDom } from "./dom";

/** Hover and focus reach the world through the store and dom.ts; nothing here renders again when they change. */
const { select, show, hover, unhover } = useSkills.getState();

/** Moves the keyboard focus round the main orbit. */
function onKey(e: KeyboardEvent, index: number) {
    const members = groupMembers(useSkills.getState().group);
    const at = Math.max(0, members.indexOf(index));
    const last = members.length - 1;
    const next =
        e.key === "ArrowRight" || e.key === "ArrowDown" ? (at === last ? 0 : at + 1)
        : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (at === 0 ? last : at - 1)
        : e.key === "Home" ? 0
        : e.key === "End" ? last
        : -1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    skillsDom.bodies[members[next]]?.focus({ preventScroll: true });
}

function Body({ index }: { index: number }) {
    const t = TECHNOLOGIES[index];
    const selected = useSkills((s) => s.selected === index);
    // One stop for the Tab key, then arrows round the orbit; the outer orbits are reached through "Explore by field".
    const stop = useSkills((s) => s.selected === index);
    const longest = Math.max(...t.lines.map((l) => l.length));
    return (
        <button
            ref={(el) => {
                skillsDom.bodies[index] = el;
            }}
            type="button"
            className="skill"
            data-size={longest > 11 ? "s" : longest > 8 ? "m" : "l"}
            aria-pressed={selected}
            aria-label={t.name}
            tabIndex={stop ? 0 : -1}
            onClick={() => select(index)}
            onPointerEnter={(e) => e.pointerType !== "touch" && hover(index)}
            onPointerLeave={() => unhover(index)}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && hover(index)}
            onBlur={() => unhover(index)}
            onKeyDown={(e) => onKey(e, index)}
        >
            <span className="skill-name" aria-hidden>
                {t.lines.map((l) => (
                    <span key={l}>{l}</span>
                ))}
            </span>
            <span className="skill-marks" aria-hidden>
                <i /><i /><i /><i />
            </span>
        </button>
    );
}

/** The press areas over the bodies and the curved category labels. The world moves them (three/scenes/skills/SkillsScene.tsx). */
export function OrbitField() {
    return (
        <div className="skills-field" role="group" aria-label="Technologies in orbit">
            {CATEGORIES.map((c, i) => (
                <button
                    key={c.id}
                    ref={(el) => {
                        skillsDom.labels[i] = el;
                    }}
                    type="button"
                    className="skill-label"
                    // The same choice stands in "Explore by field", where the keyboard and screen readers find it.
                    aria-hidden
                    tabIndex={-1}
                    onClick={() => show(c.id)}
                    onPointerEnter={() => void (skillsDom.label = i)}
                    onPointerLeave={() => void (skillsDom.label = skillsDom.label === i ? -1 : skillsDom.label)}
                />
            ))}
            {TECHNOLOGIES.map((t, i) => (
                <Body key={t.id} index={i} />
            ))}
        </div>
    );
}
