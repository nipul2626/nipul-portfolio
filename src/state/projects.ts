import { create } from "zustand";
import { ASSIGNMENTS, WORLD_IDS, type WorldId } from "@/config/projectWorlds";
import { stageFor } from "@/config/projectStages";
import type { ProjectId } from "@/config/projectsData";
import { holdChapterStart, releaseChapterStart, useExperience } from "./experience";

/**
 * Projects: what the world and the interface tell each other.
 *
 *   archive    the planetary system
 *   entering   a world was chosen; the eye is on its way to it
 *   inside     at its platform; the showcase is open
 *   leaving    on the way back
 *
 * The journey's clock (`visitClock`) is advanced by the scene, frame by frame, and the words follow it (`words`), so the picture, the page
 * and the music (audio/soundtrack.ts listens to `phase`) always speak of the same moment.
 */
export type VisitPhase = "archive" | "entering" | "inside" | "leaving";

interface ProjectsState {
    /** The chapter's own words may come in. */
    entered: boolean;
    phase: VisitPhase;
    project: ProjectId | null;
    /** Whose words are in: the archive's, the showcase's, or none while the eye travels. */
    words: "archive" | "none" | "showcase";
    /** The world the visitor points at or has focused. */
    hovered: WorldId | null;
}

export const useProjects = create<ProjectsState>(() => ({ entered: false, phase: "archive", project: null, words: "archive", hovered: null }));

/** Seconds of the current journey, and how much it is hurried (Escape). Per-frame values, outside React. */
export const visitClock = { t: 0, rush: 1 };

export const worldOf = (project: ProjectId | null): WorldId | null => (project ? (WORLD_IDS.find((id) => ASSIGNMENTS[id].projectId === project) ?? null) : null);

export function enterProject(project: ProjectId): boolean {
    const { phase, entered } = useProjects.getState();
    const { from, to } = useExperience.getState();
    if (phase !== "archive" || !entered || from !== to || to !== "projects" || !worldOf(project)) return false;
    visitClock.t = 0;
    visitClock.rush = 1;
    useProjects.setState({ phase: "entering", project, words: "none", hovered: null });
    return true;
}

export function leaveProject(): boolean {
    if (useProjects.getState().phase !== "inside") return false;
    visitClock.t = 0;
    visitClock.rush = 1;
    useProjects.setState({ phase: "leaving", words: "none" });
    return true;
}

/** Hurries what is left of a journey, through every stage of it; nothing is cut. */
export function hurryVisit(seconds: number): boolean {
    const { phase, project } = useProjects.getState();
    if (!project || (phase !== "entering" && phase !== "leaving") || visitClock.rush > 1) return false;
    const left = stageFor(project)[phase === "entering" ? "enter" : "leave"].seconds - visitClock.t;
    if (left <= seconds) return false;
    visitClock.rush = left / seconds;
    return true;
}

/** Back to the archive at once: the chapter is being opened anew. */
export function resetVisit() {
    visitClock.t = 0;
    visitClock.rush = 1;
    useProjects.setState({ phase: "archive", project: null, words: "archive", hovered: null });
}

/** Called by the scene once a frame: moves the journey on, and says when the words may come and when it is over. */
export function stepVisit(dt: number) {
    const { phase, project, words } = useProjects.getState();
    if (!project || (phase !== "entering" && phase !== "leaving")) return;
    const { enter, leave } = stageFor(project);
    visitClock.t += dt * visitClock.rush;
    if (phase === "entering") {
        if (words === "none" && visitClock.t >= enter.interface) useProjects.setState({ words: "showcase" });
        if (visitClock.t >= enter.seconds) useProjects.setState({ phase: "inside", words: "showcase" });
    } else {
        if (words === "none" && visitClock.t >= leave.interface) useProjects.setState({ words: "archive" });
        if (visitClock.t >= leave.seconds) useProjects.setState({ phase: "archive", project: null, words: "archive" });
    }
}

/**
 * The way to Contact begins at the archive. Asked for from inside a project, it waits (the hold) until the visitor is back there, and the
 * way back begins at once.
 */
export function watchContact() {
    let holds = false;
    const look = () => {
        const { phase } = useProjects.getState();
        const { held, from, to } = useExperience.getState();
        const away = to === "projects" && from === to && phase !== "archive";
        if (away !== holds) {
            holds = away;
            if (away) holdChapterStart("contact", "project");
            else releaseChapterStart("contact", "project");
        }
        if (away && held === "contact" && !leaveProject()) hurryVisit(1.8);
    };
    const stop = [useProjects.subscribe(look), useExperience.subscribe(look)];
    look();
    return () => {
        stop.forEach((s) => s());
        if (holds) releaseChapterStart("contact", "project");
    };
}

/** Where the words are (CSS px, centre and half size), and how much the picture gives way there: written by the interface, read by the world. */
export const projectsDom = {
    quiet: [] as { x: number; y: number; w: number; h: number; k: number }[],
    /** The buttons that lie over the worlds; the scene moves them with their worlds. */
    targets: new Map<WorldId, HTMLElement>(),
    /** A showcase that scrolls (portrait screens): how far it is (CSS px), and where in it the platform stands when it is not (null: the stage's own place). */
    scroll: 0,
    stand: null as number | null,
};
