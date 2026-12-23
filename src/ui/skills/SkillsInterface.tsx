"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { SKILLS_TEXT } from "@/config/skills";
import { CATEGORIES, type GroupId } from "@/config/skillsData";
import { useExperience } from "@/state/experience";
import { useSkills } from "@/state/skills";
import { skillsLayout, splitColumn } from "@/three/scenes/skills/layout";
import { InformationPanel } from "./InformationPanel";
import { OrbitField } from "./OrbitField";
import { skillsDom } from "./dom";

const VIEWS: readonly { id: GroupId; label: string }[] = [{ id: "overview", label: SKILLS_TEXT.overview }, ...CATEGORIES];

/** Tells the picture where the words are, so it gives way behind them (rig.ts, `quiet`). */
function measure(root: HTMLElement, mode: string) {
    const box = (names: string[]) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const el of root.querySelectorAll<HTMLElement>(names.map((n) => `[data-quiet="${n}"]`).join())) {
            const r = el.getBoundingClientRect();
            x0 = Math.min(x0, r.left);
            y0 = Math.min(y0, r.top);
            x1 = Math.max(x1, r.right);
            y1 = Math.max(y1, r.bottom);
        }
        return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: (x1 - x0) / 2, h: (y1 - y0) / 2 };
    };
    // The sound control belongs to the site, not to this chapter; the picture only keeps its place calm.
    const s = document.querySelector(".sound")?.getBoundingClientRect();
    const sound = s ? [{ x: (s.left + s.right) / 2, y: (s.top + s.bottom) / 2, w: s.width / 2, h: s.height / 2, k: 0.6 }] : [{ x: 0, y: 0, w: 0, h: 0, k: 0 }];
    skillsDom.quiet =
        mode === "wide" ? [{ ...box(["intro", "views"]), k: 0.68 }, { ...box(["panel"]), k: 0.88 }, ...sound]
        : mode === "split" ? [{ ...box(["intro", "views", "panel"]), k: 0.965 }, ...sound]
        : [{ ...box(["intro"]), k: 0.6 }, { ...box(["views", "panel"]), k: 0.98 }, ...sound];
}

function Views() {
    const group = useSkills((s) => s.group);
    const show = useSkills((s) => s.show);
    const list = useRef<HTMLDivElement>(null);
    // On a phone the row scrolls: the open view is kept in sight.
    useEffect(() => {
        const row = list.current;
        const on = row?.querySelector<HTMLElement>("[aria-pressed='true']");
        if (!row || !on || row.scrollWidth <= row.clientWidth) return;
        const calm = useExperience.getState().reducedMotion;
        row.scrollTo({ left: on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2, behavior: calm ? "auto" : "smooth" });
    }, [group]);
    return (
        <div className="skills-views" data-quiet="views" role="group" aria-label={SKILLS_TEXT.explore}>
            <p aria-hidden>{SKILLS_TEXT.explore}</p>
            <div ref={list}>
                {VIEWS.map((v) => (
                    <button key={v.id} type="button" aria-pressed={group === v.id} onClick={() => show(v.id)}>
                        {v.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

/**
 * The Skills chapter's words and controls, over the canvas. It arrives when the world says so (`entered`), a little after the hole has
 * lit up. Every size follows --s, the size of one design px in this composition (three/scenes/skills/layout.ts), so words and world keep
 * their places together in every window.
 */
export function SkillsInterface({ leaving }: { leaving: boolean }) {
    const root = useRef<HTMLDivElement>(null);
    const entered = useSkills((s) => s.entered);
    const goTo = useExperience((s) => s.goTo);
    // To Projects the words come apart with everything else (three/scenes/skills/leaving.ts); to any other chapter they fade.
    const falling = useExperience((s) => s.from === "skills" && s.to === "projects" && !s.reducedMotion);
    const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
    const layout = skillsLayout(size.w, size.h);

    useEffect(() => {
        const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    useLayoutEffect(() => {
        const el = root.current;
        if (!el) return;
        const run = () => measure(el, layout.mode);
        run();
        const watch = new ResizeObserver(run);
        el.querySelectorAll("[data-quiet]").forEach((n) => watch.observe(n));
        return () => {
            watch.disconnect();
            skillsDom.quiet = [];
        };
    }, [layout.mode, size]);

    const next = (event: MouseEvent) => {
        event.preventDefault();
        if (event.detail > 0) (event.currentTarget as HTMLElement).blur();
        // The visitor's next chapter. While it is unfinished, goTo only shows a notice (as Arrival's prompt did before About opened).
        goTo("projects");
    };

    const style = {
        "--s": `${layout.s}px`,
        "--hx": `${layout.hx}px`,
        "--hy": `${layout.hy}px`,
        "--below": `${layout.hy + layout.reach * layout.s}px`,
        "--column": `${splitColumn(size.w)}px`,
    } as CSSProperties;

    return (
        <div ref={root} className="skills" style={style} data-mode={layout.mode} data-named={layout.named ? "" : undefined} data-entered={entered ? "" : undefined} data-falling={falling ? "" : undefined} inert={leaving} aria-hidden={leaving || undefined}>
            <div className="skills-column">
                <header className="skills-intro" data-quiet="intro">
                    <p className="skills-index">
                        <span>{SKILLS_TEXT.index}</span>
                        <i aria-hidden />
                    </p>
                    <h1>{SKILLS_TEXT.heading}</h1>
                    <p className="skills-lede">{SKILLS_TEXT.intro}</p>
                </header>
                <Views />
                <InformationPanel />
            </div>
            <OrbitField />
            <a className="skills-next" href="#projects" onClick={next} aria-label="Scroll to projects: continue to the next chapter">
                <span>{SKILLS_TEXT.next}</span>
                <i aria-hidden />
            </a>
        </div>
    );
}
