/**
 * Projects: the real projects, and nothing else. Which planet carries which project is decided in projectWorlds.ts, so a project can be
 * added here and given a world there without touching the scene.
 *
 * Only what is established about each project stands here: its name and what it is.
 */
export interface ProjectInfo {
    id: string;
    name: string;
    about: string;
}

export const PROJECTS = [
    { id: "skillsetu", name: "SkillSetu", about: "AI-driven placement support system" },
    { id: "civicpulse", name: "CivicPulse", about: "Civic reporting and mapping platform" },
    { id: "ai-portfolio-generator", name: "AI Portfolio Generator", about: "AI-powered portfolio generation platform" },
] as const satisfies readonly ProjectInfo[];

export type ProjectId = (typeof PROJECTS)[number]["id"];

export const projectById = Object.fromEntries(PROJECTS.map((p) => [p.id, p])) as Record<ProjectId, ProjectInfo>;
