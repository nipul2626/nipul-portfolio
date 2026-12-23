import { create } from "zustand";
import { groupMembers, INITIAL_TECHNOLOGY, TECHNOLOGIES, technologyIndex, type GroupId } from "@/config/skillsData";

/**
 * Skills: what the visitor has chosen. The interface subscribes to it; the 3D world only reads it inside its frame loop (getState), so a
 * selection never re-renders or rebuilds anything in the canvas.
 */
interface SkillsState {
    /** Index into TECHNOLOGIES. */
    selected: number;
    /** The view on the main orbit. */
    group: GroupId;
    /** The body under the pointer or with keyboard focus, or -1. */
    hovered: number;
    /** The interface may arrive (set once by the world's entrance clock). */
    entered: boolean;
    select: (index: number) => void;
    show: (group: GroupId) => void;
    hover: (index: number) => void;
    unhover: (index: number) => void;
}

export const useSkills = create<SkillsState>((set) => ({
    selected: technologyIndex[INITIAL_TECHNOLOGY],
    group: "overview",
    hovered: -1,
    entered: false,
    // A technology that is not on the main orbit brings its whole field there with it.
    select: (index) =>
        set((s) => (groupMembers(s.group).includes(index) ? { selected: index } : { selected: index, group: TECHNOLOGIES[index].category })),
    // Opening a field keeps the selection when it belongs there, and otherwise selects the field's first technology.
    show: (group) =>
        set((s) => {
            const members = groupMembers(group);
            return { group, selected: members.includes(s.selected) ? s.selected : members[0] };
        }),
    hover: (index) => set((s) => (s.hovered === index ? s : { hovered: index })),
    // Only the body that is still the hovered one lets go (the pointer may already be on the next).
    unhover: (index) => set((s) => (s.hovered === index ? { hovered: -1 } : s)),
}));
