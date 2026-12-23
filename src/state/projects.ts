import { create } from "zustand";

/**
 * Projects: what the world tells the interface. The words come in once the world lets them (`entered`), so the page and the journey to it
 * share one clock.
 */
interface ProjectsState {
    entered: boolean;
}

export const useProjects = create<ProjectsState>(() => ({ entered: false }));

/** Where the words are (CSS px, centre and half size), and how much the picture gives way there: written by the interface, read by the world. */
export const projectsDom = {
    quiet: [] as { x: number; y: number; w: number; h: number; k: number }[],
};
