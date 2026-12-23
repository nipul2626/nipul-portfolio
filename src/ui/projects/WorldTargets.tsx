"use client";

import { useEffect, type CSSProperties } from "react";
import { assignedWorlds, type WorldId } from "@/config/projectWorlds";
import { stageFor } from "@/config/projectStages";
import { projectById } from "@/config/projectsData";
import { enterProject, projectsDom, useProjects } from "@/state/projects";

/**
 * The worlds that can be visited, as buttons: one for every world that carries a project (config/projectWorlds.ts), over the picture. The
 * scene moves and sizes them with their worlds, frame by frame, so a pointer, a finger, a keyboard and a screen reader all find them where
 * they are seen. A world answers when it is pointed at or focused: it brightens (the scene), and corners and its name appear (here).
 */
export function WorldTargets({ active }: { active: boolean }) {
    const hovered = useProjects((s) => s.hovered);
    const hover = (id: WorldId | null) => () => useProjects.setState({ hovered: id });
    useEffect(() => () => projectsDom.targets.clear(), []);
    return (
        <nav className="worlds" aria-label="Projects" inert={!active} data-active={active || undefined}>
            {assignedWorlds().map(({ id, projectId }) => {
                const project = projectById[projectId];
                return (
                    <button
                        key={id}
                        type="button"
                        className="world"
                        data-world={id}
                        data-on={hovered === id || undefined}
                        style={{ "--accent": stageFor(projectId).palette.accent } as CSSProperties}
                        ref={(el) => {
                            if (el) projectsDom.targets.set(id, el);
                            else projectsDom.targets.delete(id);
                        }}
                        aria-label={`${project.name}: ${project.about}. Open project`}
                        onClick={() => enterProject(projectId)}
                        onPointerEnter={(e) => e.pointerType === "mouse" && hover(id)()}
                        onPointerLeave={hover(null)}
                        onFocus={hover(id)}
                        onBlur={hover(null)}
                    >
                        <i className="world-corners" aria-hidden>
                            <i />
                            <i />
                            <i />
                            <i />
                        </i>
                        <span className="world-name" style={{ "--half": `${(project.name.length * 0.32 + 2.6).toFixed(1)}em` } as CSSProperties} aria-hidden>
                            <b>{project.number}</b>
                            {project.name}
                        </span>
                    </button>
                );
            })}
        </nav>
    );
}
