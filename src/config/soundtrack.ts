/**
 * Phase 3C: the soundtrack. Every number the audio engine (audio/soundtrack.ts) uses lives here.
 *
 * The music is written on one grid that starts at ENTER: 120 BPM in 4/4, a beat of 0.5 s, a bar of 2.0 s, and bar 1 begins 0.4 s after
 * ENTER (the opening file starts with 0.4 s of intentional silence, so file time equals opening time). Bar n starts at 0.4 + 2(n - 1) s:
 * bar 9 at 16.4 s, bar 10 (the climax, the reveal) at 18.4 s, bar 13 (the Arrival bed) at 24.4 s.
 *
 * The three files are the approved Step 1 masters, unaltered: AAC-LC, 48 kHz stereo. Their levels are printed in them (opening about
 * -18 LUFS, release -21 LUFS, bed -30 LUFS), so every cue plays at unity gain.
 */
import type { ChapterId } from "./chapters";

export type CueId = "opening" | "release" | "bed";

export interface CueFile {
    path: string;
    /** Exact size on disk, in bytes: the opening and release count in the boot's loading progress. */
    bytes: number;
    /** Linear gain of the cue (1 = as mastered). */
    gain: number;
}

export const SOUNDTRACK = {
    files: {
        opening: { path: "/assets/audio/opening/opening.m4a", bytes: 495_311, gain: 1 },
        release: { path: "/assets/audio/opening/release.m4a", bytes: 86_740, gain: 1 },
        bed: { path: "/assets/audio/arrival/bed.m4a", bytes: 652_768, gain: 1 },
    } satisfies Record<CueId, CueFile>,

    /** The musical grid, in seconds after ENTER. */
    grid: { offset: 0.4, beat: 0.5, bar: 2.0 },
    /** The climax: the downbeat of bar 10, the same moment as the reveal (config/opening.ts, playSeconds.full). */
    climax: 18.4,
    /** The opening cue's natural end (its reverb tail and about 2 s of near-silence from 22.4 s are part of the file). */
    openingEnd: 24.4,
    /** The Arrival bed enters on the downbeat of bar 13 (P2). */
    bedAt: 24.4,
    /** The bed is a 16-bar seamless loop. */
    bedLoop: 32.0,
    /** P4: SOUND ON during the opening joins the score at the next beat up to the downbeat of bar 9; later, the bed at the next bar. */
    joinScoreUntil: 16.4,
    /** The skip release cue's length; after a skip (or with reduced motion) the bed enters on the first bar after it ends. */
    releaseLength: 4.0,

    /** The opening cue starts this long after ENTER is pressed, on the audio clock; the picture counts from that same moment. */
    startLead: 0.1,
    /** Anything scheduled is scheduled at least this far ahead of the audio clock. */
    scheduleLead: 0.03,
    /** SOUND ON / SOUND OFF fade (the master volume). */
    toggleFade: 0.3,
    /** A cue joined part-way through fades in over this long, from its first beat. */
    joinFade: 0.3,
    /** After a skip the opening cue fades out over this long, from the next beat (the release cue starts on that beat). */
    skipFade: 0.8,

    /** The audio engine waits at most this long for the browser to start or resume audio before the picture goes on without it. */
    startGraceSeconds: 0.6,
    resumeGraceSeconds: 1.0,
    /** If the opening audio is not decoded this long after Arrival is ready, ENTER appears anyway (the opening then starts silently). */
    decodeGraceSeconds: 3,

    /** The visitor's last sound choice (ENTER, ENTER WITHOUT SOUND or the sound control): "on" or "off". */
    preferenceKey: "nr-portfolio:sound",

    /**
     * The music each chapter plays. Every chapter keeps the Arrival bed, so moving between chapters never restarts or changes it. (Only
     * Arrival is built; a chapter that gets its own music later adds its file and its entry here, and a bar-aligned cross-fade then.)
     */
    scenes: { arrival: "bed", about: "bed", skills: "bed", projects: "bed", contact: "bed" } satisfies Record<ChapterId, CueId>,

    text: {
        on: "Sound on",
        off: "Sound off",
        unavailable: "Sound unavailable",
    },
} as const;
