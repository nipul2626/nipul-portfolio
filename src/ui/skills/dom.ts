import { CATEGORIES, TECHNOLOGIES } from "@/config/skillsData";

/**
 * Skills: the meeting point of the interface and the world. The interface registers its elements and measures the words' places; the world's
 * frame loop moves the elements over the bodies and lets the picture give way behind the words. Neither needs React for it.
 */
export const skillsDom = {
    bodies: TECHNOLOGIES.map(() => null) as (HTMLElement | null)[],
    labels: CATEGORIES.map(() => null) as (HTMLElement | null)[],
    /** Centre and half size (CSS px), and how much the picture dims there. */
    quiet: [] as { x: number; y: number; w: number; h: number; k: number }[],
    /** A category label under the pointer, or -1. */
    label: -1,
};
