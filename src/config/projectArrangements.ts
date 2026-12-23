/**
 * Projects: how the chapter's theme grows into each project's own music, and back. Every number audio/projectArrangement.ts uses.
 *
 * The Projects theme (config/soundtrack.ts `projects`) never stops, restarts or changes key: an arrangement is only what is laid over it.
 * Each has four original files (AAC-LC, 48 kHz stereo):
 *
 *   rise      the journey: fuller, with the project's own instruments, growing as its world draws near (about -22 LUFS)
 *   rest      the showcase: the same instruments, few and quiet (about -28 LUFS)
 *   arrival   one accent, on the beat on which the showcase opens
 *   air       the outer air rushing past; no pitch of its own
 *
 * `rise` and `rest` are written on the theme's own bars and chords: 24 s of entry, then the theme's 32 s round (the theme repeats three such
 * rounds). They always start at the place where the theme is, so they fit it whenever a world is chosen.
 *
 * A project without an entry here is still visited with music: its theme steps back by `UNDER` and returns.
 */
import type { ProjectId } from "./projectsData";

export type ArrangementPart = "rise" | "rest" | "arrival" | "air";

export interface Arrangement {
    files: Record<ArrangementPart, { path: string; /** Linear gain (1 = as mastered). */ gain: number }>;
    /** What is left of the theme under it (linear gain): on the journey, and in the showcase. */
    under: { rise: number; rest: number };
}

const files = (project: ProjectId): Arrangement["files"] => {
    const at = (part: ArrangementPart) => ({ path: `/assets/audio/projects/${project}/${part}.m4a`, gain: 1 });
    return { rise: at("rise"), rest: at("rest"), arrival: at("arrival"), air: at("air") };
};

export const ARRANGEMENTS: Partial<Record<ProjectId, Arrangement>> = {
    /** Warm and energetic: quick strings, steel guitar, horns and low drums; at rest an electric piano, a nylon guitar and cellos. */
    skillsetu: { files: files("skillsetu"), under: { rise: 0.75, rest: 0.5 } },
    /** Organic: marimba, kalimba, voices, pipes and hand drums; at rest kalimba, guitar and a far choir. */
    civicpulse: { files: files("civicpulse"), under: { rise: 0.7, rest: 0.55 } },
    /** Electric and crystalline: a running current, glass and a soft pulse; at rest a slow one, with bells. */
    "ai-portfolio-generator": { files: files("ai-portfolio-generator"), under: { rise: 0.62, rest: 0.5 } },
};

export const UNDER = { rise: 0.85, rest: 0.6 };

export const ARRANGEMENT = {
    /** Where `rise` and `rest` repeat (s in the file). */
    loop: { start: 24, end: 56 },
    /** Seconds each change takes. */
    fade: {
        /** `rise` grows in; the theme steps back under it. */
        riseIn: 4.5,
        underRise: 3.5,
        /** The showcase opens: `rise` dies away while `rest` comes in. */
        riseOut: 5,
        restIn: 3.5,
        underRest: 5,
        /** The way back: the arrangement goes, the theme is itself again. */
        back: 5,
        underBack: 5.5,
        /** A journey hurried with Escape. */
        hurried: 1.2,
        /** Joined part-way (SOUND ON), and the accents when a journey is broken off. */
        join: 0.6,
        /** Another chapter was chosen. */
        chapter: 1.2,
    },
} as const;
