/**
 * Phase 3C: the soundtrack engine. One Web Audio context for the whole visit, owned by no component, so mounting and unmounting the
 * opening or a chapter never touches it and nothing ever restarts.
 *
 *   cue source -> cue gain -> music bus -> safety clipper -> master gain (the sound control) -> output
 *
 * Rules (config/soundtrack.ts has the numbers):
 *  - The context is created or resumed only inside a user action: ENTER, ENTER NOW or the sound control (`unlock`). Nothing plays before.
 *  - ENTER with sound: the opening cue starts `startLead` after the press, on the audio clock, and the opening's picture counts from that
 *    same moment (`openingClock`). The bed (4C: Arrival's anticipation theme) follows at 22.4 s. With reduced motion: the release cue,
 *    then the bed on the first bar after it.
 *  - SOUND ON during the opening (P4): the score joins in step at the next beat, up to bar 9 (16.4 s); later, the bed at the next bar.
 *    Never the climax, or its tail, out of context.
 *  - SOUND OFF: the master fades over 0.3 s. During the opening the cues keep running silently (the picture keeps its clock), so SOUND
 *    ON brings them back in step. Once the opening is over, a muted context is suspended (no work, no battery) and resumes where it was.
 *  - Skip: the opening cue fades over 0.8 s from the next beat, the release cue starts on that beat, the bed enters on the first bar after
 *    the release. Nothing of the skipped cue is left playing.
 *  - Hidden tab: the context is suspended with the opening's picture, and both resume together.
 *  - The visitor's choice is remembered (localStorage) and is what `soundOn` shows; whether the browser lets audio play at this moment is
 *    a different thing and never changes it. A return visit restores the choice (`restoreSound`). Where the browser waits for a user
 *    action first, sound stays on and the music comes in, in step, with the visitor's first press or key (`waitForGesture`).
 *  - Anything that fails (no Web Audio, a missing or undecodable file, a context the browser will not start) leaves the visit silent and
 *    working. Audio is never essential: it never holds the boot, ENTER, or the picture for longer than a short grace period.
 *
 * Phase 4C, chapter music (the section "chapters" below): Arrival to About plays its own score, which is the transition's clock while it
 * plays (`transition.follow`: the picture follows the audio, so the two never drift); Arrival's theme gives way under its opening and
 * About's theme enters as it resolves. A skip, SOUND ON or OFF, a hidden tab and reduced motion are handled there; nothing restarts
 * on a re-render or a remount, because no component owns any of it.
 *
 * S6, S7: About to Skills has its own score the same way, with one difference: it grows out of the About theme that is playing. The theme is
 * not stopped or restarted; the score starts on one of its bar lines and the picture's clock settles onto the score's within its first
 * seconds (`SCORES`, `startScore`). The Skills theme follows on the last bar line, loops, and belongs to the chapter like About's.
 *
 * Projects: Skills to Projects works exactly like About to Skills (one more entry in `SCORES`), and Projects has its looping theme.
 * While a project is visited, that theme goes on, and projectArrangement.ts lays the project's own layers over it, on this same bus.
 *
 * The approved files play unaltered at unity gain. The safety clipper is bit-transparent below -1 dBFS (the masters peak at -1.5 dBTP);
 * it only rounds off a sum of two cues that could pass full scale, and it adds no latency (a compressor would add both delay and gain).
 */
import { SOUNDTRACK, type CueFile, type CueId } from "@/config/soundtrack";
import { isChapterReady, type ChapterId } from "@/config/chapters";
import { transition, useExperience, type IntroKind } from "@/state/experience";
import { audioFileEnded, expectAudioFile } from "@/state/loadProgress";
import { bindDesk, follow as followProject, themeOut } from "./projectArrangement";

const S = SOUNDTRACK;
const EPS = 1e-4;

// ---------------------------------------------------------------- the opening, as the timeline sees it

/** The opening's state at this moment: `time` is the opening's own clock (timeline.ts), read now. */
export interface OpeningLive {
    running: boolean;
    kind: IntroKind;
    skipped: boolean;
    time: number;
}

let opening: () => OpeningLive = () => ({ running: false, kind: "full", skipped: false, time: 0 });

/** The opening timeline registers how to read it (the timeline imports this module, not the other way round). */
export function bindOpening(read: () => OpeningLive) {
    opening = read;
}

// ---------------------------------------------------------------- the visitor's preference

/** The visitor's last sound choice, or null if they never made one (or the browser keeps no storage). */
export function readSoundPreference(): boolean | null {
    try {
        const value = window.localStorage.getItem(S.preferenceKey);
        return value === "on" ? true : value === "off" ? false : null;
    } catch {
        return null;
    }
}

export function saveSoundPreference(on: boolean) {
    try {
        window.localStorage.setItem(S.preferenceKey, on ? "on" : "off");
    } catch {
        // Private modes can refuse storage: the choice then lasts for this visit only.
    }
}

// ---------------------------------------------------------------- files

type AudioCtor = typeof AudioContext;
type OfflineCtor = typeof OfflineAudioContext;

function audioCtor(): AudioCtor | undefined {
    if (typeof window === "undefined") return undefined;
    return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
}

function offlineCtor(): OfflineCtor | undefined {
    if (typeof window === "undefined") return undefined;
    return window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: OfflineCtor }).webkitOfflineAudioContext;
}

const buffers: Partial<Record<CueId, AudioBuffer>> = {};
const loads: Partial<Record<CueId, Promise<AudioBuffer | null>>> = {};
let decoder: OfflineAudioContext | null = null;

/**
 * Decodes with an OfflineAudioContext, which needs no user action and never triggers an autoplay warning. The decoded buffers then play in
 * the real context (an AudioBuffer is not tied to the context that decoded it). 48 kHz is the files' own rate, so nothing is resampled here.
 */
function decode(data: ArrayBuffer): Promise<AudioBuffer> {
    const Offline = offlineCtor();
    if (!Offline) return Promise.reject(new Error("OfflineAudioContext is not supported"));
    decoder ??= new Offline(2, 1, 48_000);
    const target = decoder;
    return new Promise((resolve, reject) => {
        // Callbacks for older Safari (no promise); where a promise is returned, its rejection is already reported through `reject`.
        const result = target.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
        result?.catch(() => undefined);
    });
}

/** Fetches and decodes one cue, once. Resolves to null (and makes sound unavailable for the visit) if anything fails. */
function load(cue: CueId): Promise<AudioBuffer | null> {
    const existing = loads[cue];
    if (existing) return existing;
    const file = S.files[cue];
    const task = (async () => {
        let ok = false;
        try {
            if (!audioCtor()) throw new Error("Web Audio is not supported");
            const response = await fetch(file.path);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const buffer = await decode(await response.arrayBuffer());
            buffers[cue] = buffer;
            ok = true;
            return buffer;
        } catch (error) {
            console.warn(`[soundtrack] ${file.path} could not be loaded or decoded. The site continues without sound.`, error);
            markUnavailable();
            return null;
        } finally {
            audioFileEnded(file.path, ok);
        }
    })();
    loads[cue] = task;
    return task;
}

/**
 * Called once by the boot screen. A first visit fetches and decodes the opening and release cues during the boot; their bytes join the
 * loading progress (state/loadProgress.ts), which never waits for them for more than `decodeGraceSeconds`. A return visit needs neither:
 * it starts silently and its sound control starts the bed. The bed is fetched after the reveal (see the store subscription below).
 */
export function preloadSoundtrack(firstVisit: boolean) {
    if (typeof window === "undefined") return;
    if (!audioCtor() || !offlineCtor()) {
        markUnavailable();
        return;
    }
    if (!firstVisit) return;
    for (const cue of ["opening", "release"] as const) {
        expectAudioFile(S.files[cue].path, S.files[cue].bytes);
        void load(cue);
    }
}

// ---------------------------------------------------------------- the context and its graph

let ctx: AudioContext | null = null;
let bus: GainNode | null = null;
let master: GainNode | null = null;
/** The master gain's current ramp, kept here so a new fade always starts from the value actually playing (in every browser). */
let masterRamp = { v0: 0, t0: 0, v1: 0, t1: 0 };
/** Why the context is suspended, when it is this engine that suspended it. */
let suspendedBy: "hidden" | "muted" | null = null;
/** performance.now() until which the opening's picture waits for the audio to start or resume (then it goes on without it). */
let holdUntil = 0;
let giveUpTimer = 0;
let muteTimer = 0;
const afterStart: Array<() => void> = [];

/** A curve that is the identity up to -1 dBFS and rounds off smoothly above it (a safety net only; see the header). */
function safetyCurve() {
    const n = 8193;
    const knee = 10 ** (-1 / 20);
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = (2 * i) / (n - 1) - 1;
        const a = Math.abs(x);
        curve[i] = a <= knee ? x : Math.sign(x) * (knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee)));
    }
    return curve;
}

/**
 * Creates the context, or resumes it. Call it synchronously inside a click or key handler: browsers only let audio start from a user
 * action. Returns false if this browser cannot play the soundtrack.
 */
export function unlock(): boolean {
    if (typeof window === "undefined" || !useExperience.getState().audioAvailable) return false;
    const Ctor = audioCtor();
    if (!Ctor) {
        markUnavailable();
        return false;
    }
    try {
        if (!ctx) {
            const context = new Ctor();
            const shaper = context.createWaveShaper();
            shaper.curve = safetyCurve();
            shaper.oversample = "none";
            bus = context.createGain();
            master = context.createGain();
            master.gain.value = 0;
            masterRamp = { v0: 0, t0: 0, v1: 0, t1: 0 };
            bus.connect(shaper);
            shaper.connect(master);
            master.connect(context.destination);
            context.addEventListener("statechange", onStateChange);
            document.addEventListener("visibilitychange", onVisibility);
            ctx = context;
        }
        if (ctx.state !== "running") {
            suspendedBy = null;
            void ctx.resume().catch(() => undefined);
        }
        return true;
    } catch (error) {
        console.warn("[soundtrack] The audio context could not be created. The site continues without sound.", error);
        markUnavailable();
        return false;
    }
}

/** Runs `then` once the context is running; if the browser has not started it within `graceSeconds`, it waits for the visitor's next action. */
function whenRunning(then: () => void, graceSeconds: number) {
    if (!ctx) return;
    if (ctx.state === "running") {
        then();
        return;
    }
    afterStart.push(then);
    window.clearTimeout(giveUpTimer);
    giveUpTimer = window.setTimeout(() => {
        if (ctx?.state !== "running") soundBlocked();
    }, graceSeconds * 1000);
}

function onStateChange() {
    if (!ctx) return;
    if (ctx.state === "running") {
        window.clearTimeout(giveUpTimer);
        stopWaiting();
        afterStart.splice(0).forEach((run) => run());
        return;
    }
    if (ctx.state === "closed" || suspendedBy || document.hidden) return;
    // The browser or the system stopped the audio (another app took the output, a call, an autoplay rule). The picture goes on by itself
    // (openingClock), and the music is resynchronised if the context comes back by itself; if it does not, the visitor's next action asks again.
    void ctx.resume().catch(() => undefined);
    window.clearTimeout(giveUpTimer);
    giveUpTimer = window.setTimeout(() => {
        if (ctx && ctx.state !== "running" && !suspendedBy && !document.hidden) soundBlocked();
    }, S.resumeGraceSeconds * 1000);
}

function onVisibility() {
    if (!ctx) return;
    if (document.hidden) {
        if (ctx.state === "running") {
            suspendedBy = "hidden";
            void ctx.suspend().catch(() => undefined);
        }
        return;
    }
    if (suspendedBy !== "hidden") return;
    // Muted and nothing to keep in step: stay suspended until SOUND ON.
    if (!wanted() && !opening().running) {
        suspendedBy = "muted";
        return;
    }
    suspendedBy = null;
    holdUntil = performance.now() + S.resumeGraceSeconds * 1000;
    void ctx.resume().catch(() => undefined);
    window.clearTimeout(giveUpTimer);
    giveUpTimer = window.setTimeout(() => {
        if (ctx && ctx.state !== "running") soundBlocked();
    }, S.resumeGraceSeconds * 1000);
}

/**
 * The browser would not start or resume audio by itself. The visitor's choice stands (the control still says SOUND ON, the preference is
 * not touched): the visit goes on silently, and the music comes in with the next action the browser accepts.
 */
function soundBlocked() {
    afterStart.length = 0;
    if (ctx && master) {
        master.gain.cancelScheduledValues(0);
        master.gain.value = 0;
        masterRamp = { v0: 0, t0: 0, v1: 0, t1: 0 };
    }
    if (wanted()) waitForGesture();
}

/** Sound is on, and the browser is waiting for a user action before it lets the audio run. */
let waiting = false;
/** The events that count as a user action for audio (a wheel or a mouse move does not). */
const GESTURES = ["pointerdown", "pointerup", "keydown", "touchend", "click"] as const;

function waitForGesture() {
    if (!ctx || ctx.state === "running") return;
    if (!waiting) {
        waiting = true;
        for (const type of GESTURES) window.addEventListener(type, onGesture, { capture: true, passive: true });
        useExperience.setState({ soundWaiting: true });
    }
    // Whatever starts the context (a gesture, or the browser changing its mind), the right music then comes in where the visitor is.
    if (!afterStart.includes(joinNow)) afterStart.push(joinNow);
}

/** (applySoundOn keeps what is already playing and in step, so this never starts anything twice.) */
function joinNow() {
    applySoundOn(performance.now());
}

function stopWaiting() {
    if (!waiting) return;
    waiting = false;
    for (const type of GESTURES) window.removeEventListener(type, onGesture, { capture: true });
    useExperience.setState({ soundWaiting: false });
}

function onGesture(event: Event) {
    // A press on the sound control is that control's own business (it may be there to turn sound off).
    if (event.target instanceof Element && event.target.closest(".sound")) return;
    if (document.hidden || !wanted()) return;
    unlock();
}

/**
 * A return visit (the boot screen calls it as the page opens by itself): the visitor's saved choice, applied. True if sound is on.
 * There has been no user action yet, so the audio may have to wait for one; the picture never waits. The preference is only read here.
 */
export function restoreSound(): boolean {
    if (readSoundPreference() !== true || !unlock()) return false;
    useExperience.getState().setSound(true);
    // (Some browsers let a site the visitor often listens to start at once: then this is over before the page is shown.)
    waitForGesture();
    if (ctx?.state === "running") joinNow();
    return true;
}

/**
 * No more sound this visit (a file is missing or cannot be decoded): the control shows that sound is unavailable, and nothing new starts.
 * A cue already playing (the opening's tail, when the bed is the file that failed) is not cut off; the context is suspended once it ends.
 */
function markUnavailable() {
    const state = useExperience.getState();
    if (state.audioAvailable || state.soundOn) useExperience.setState({ audioAvailable: false, soundOn: false });
    afterStart.length = 0;
    stopWaiting();
    bedPlan = null;
    suspendIfSilent();
}

function suspendIfSilent() {
    if (!ctx || useExperience.getState().audioAvailable || Object.values(voices).some(Boolean)) return;
    if (ctx.state === "running") void ctx.suspend().catch(() => undefined);
}

function wanted() {
    const state = useExperience.getState();
    return state.soundOn && state.audioAvailable;
}

// ---------------------------------------------------------------- the clock and the grid

/** The context time of the opening's time 0: the origin of the musical grid (NaN until something is placed on it). */
let origin = Number.NaN;
/** The opening's cues are in step with its picture, so the audio clock can drive the picture. */
let synced = false;
let clockAt = 0;

const g = S.grid;
/** The first beat (bar) at or after opening time `t`. */
const nextBeat = (t: number) => g.offset + Math.ceil((t - g.offset - EPS) / g.beat) * g.beat;
const nextBar = (t: number) => g.offset + Math.ceil((t - g.offset - EPS) / g.bar) * g.bar;

/**
 * The context time that the listener hears now. getOutputTimestamp() includes the output latency (so Bluetooth headphones do not put the
 * picture ahead of the sound) and is carried forward on the performance clock between audio callbacks. Where it is missing or not yet
 * valid: currentTime minus the reported latency. Never ahead of what has been rendered.
 */
function heardNow(nowMs: number) {
    const c = ctx!;
    const stamp = typeof c.getOutputTimestamp === "function" ? c.getOutputTimestamp() : undefined;
    const latency = c.outputLatency || c.baseLatency || 0;
    const heard =
        stamp && stamp.contextTime && stamp.performanceTime
            ? stamp.contextTime + (nowMs - stamp.performanceTime) / 1000
            : c.currentTime - latency;
    return Math.min(heard, c.currentTime);
}

/** The earliest opening time that can still be scheduled. */
function schedulable() {
    return ctx!.currentTime + S.scheduleLead - origin;
}

export type ClockReading = { mode: "audio"; time: number } | { mode: "hold" } | null;
const HOLD: ClockReading = { mode: "hold" };

/**
 * The opening's clock while sound is on (timeline.ts reads it every frame, with its own current time). Returns the audio clock's
 * opening time, `hold` while the audio is starting or resuming (at most a short grace), or null when the picture should run on the
 * performance clock (sound off, or the audio is not in step). The reading is smoothed toward the audio clock and never runs backwards.
 */
export function openingClock(nowMs: number, current: number): ClockReading {
    if (!ctx || !synced || !Number.isFinite(origin)) {
        maybeResync();
        return null;
    }
    if (ctx.state !== "running") {
        if (nowMs < holdUntil) return HOLD;
        // The audio stopped (or never started) for longer than the grace: the picture goes on by itself, and the cues are put back in
        // step when the audio returns (maybeResync).
        synced = false;
        return null;
    }
    const heard = heardNow(nowMs) - origin;
    let time = heard;
    if (clockAt && nowMs > clockAt) {
        const predicted = current + (nowMs - clockAt) / 1000;
        const error = heard - predicted;
        time = Math.abs(error) > 0.05 ? heard : predicted + error * 0.2;
    }
    clockAt = nowMs;
    return { mode: "audio", time: Math.max(0, current, time) };
}

/** After an interruption, once the audio runs again: put the music back in step with the picture (at the next beat or bar). */
function maybeResync() {
    if (!ctx || ctx.state !== "running" || synced || !wanted() || !opening().running) return;
    if (!Number.isFinite(origin) && !voices.opening && !voices.release && !voices.bed) return;
    stopAll(0.05);
    origin = Number.NaN;
    applySoundOn(performance.now());
}

// ---------------------------------------------------------------- voices

interface Voice {
    cue: CueId;
    src: AudioBufferSourceNode;
    gain: GainNode;
    at: number;
    /** S6: the context time at which its file position 0 was (or would have been) playing: its phase. */
    zero: number;
    /** S6: its fade-out, once planned (context times). */
    out?: { t0: number; t1: number };
}

const voices: Record<CueId, Voice | null> = { opening: null, release: null, bed: null, transition: null, about: null, skillsScore: null, skills: null, projectsScore: null, projects: null, contactScore: null, contact: null };
/** The context time at which the bed's loop position 0 is (or would be) playing, so a later start keeps its phase. */
let bedPhase = Number.NaN;
/** S7: the same for the chapters' themes, so coming back to a chapter goes on with its theme instead of starting it again. */
const themeZero: Partial<Record<CueId, number>> = {};
/** A bed waiting for its file. */
let bedPlan: { at: number } | null = null;

/**
 * Plays a cue from context time `at` at file position `offset` (joined late, it starts where it would be by now). A cue joined part-way
 * fades in over `fadeIn`; with `always`, it fades in even from its start (4C: About's theme). A looping cue (4C: `loopStart`) plays from
 * 0 once, then repeats its loop region.
 */
function play(cue: CueId, at: number, offset: number, fadeIn: number, always = false): Voice | null {
    const buffer = buffers[cue];
    if (!ctx || !bus || !buffer) return null;
    stopVoice(cue);
    const when = Math.max(at, ctx.currentTime);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    let from = offset + (when - at);
    const file: CueFile = S.files[cue];
    if (file.loopStart !== undefined) {
        const loopEnd = Math.min(file.loopEnd ?? buffer.duration, buffer.duration);
        const loopStart = Math.min(file.loopStart, loopEnd - 1);
        src.loop = true;
        src.loopStart = loopStart;
        src.loopEnd = loopEnd;
        if (from >= loopEnd) from = loopStart + ((from - loopStart) % (loopEnd - loopStart));
    } else if (from >= buffer.duration) return null;
    const gain = ctx.createGain();
    const level = file.gain;
    if (fadeIn > 0 && (from > EPS || always)) {
        gain.gain.setValueAtTime(0, when);
        gain.gain.linearRampToValueAtTime(level, when + fadeIn);
    } else gain.gain.value = level;
    src.connect(gain);
    gain.connect(cue === "projects" ? themeOut(ctx, bus) : bus);
    src.start(when, Math.max(0, from));
    const voice: Voice = { cue, src, gain, at: when, zero: at - offset };
    src.onended = () => {
        src.disconnect();
        gain.disconnect();
        if (voices[cue] === voice) voices[cue] = null;
        suspendIfSilent();
    };
    voices[cue] = voice;
    return voice;
}

/** Stops a cue at `at` (now by default), with a fade if it is already playing. Its nodes are released when it ends. */
function stopVoice(cue: CueId, at = 0, fade = 0) {
    const voice = voices[cue];
    voices[cue] = null;
    endVoice(voice, at, fade);
}

/** stopVoice for a voice already let go of (S6: the About theme fading under the score): a later call can end it sooner. */
function endVoice(voice: Voice | null, at = 0, fade = 0) {
    if (!voice || !ctx) return;
    const when = Math.max(at, ctx.currentTime);
    try {
        if (fade > 0 && voice.at < when + fade) {
            const param = voice.gain.gain;
            if (typeof param.cancelAndHoldAtTime === "function") param.cancelAndHoldAtTime(when);
            else {
                // (Where the value cannot be held: what the planned fade-out has left of it by then.)
                const { t0, t1 } = voice.out ?? { t0: Infinity, t1: Infinity };
                const left = when <= t0 ? 1 : when >= t1 ? 0 : (t1 - when) / (t1 - t0);
                param.cancelScheduledValues(when);
                param.setValueAtTime(S.files[voice.cue].gain * left, when);
            }
            param.linearRampToValueAtTime(0, when + fade);
            voice.out = { t0: when, t1: when + fade };
            voice.src.stop(when + fade + 0.02);
        } else voice.src.stop(when);
    } catch {
        // Already stopped.
    }
}

function stopAll(fade = 0) {
    for (const cue of Object.keys(voices) as CueId[]) stopVoice(cue, 0, fade);
    bedPlan = null;
}

function masterValue(t: number) {
    const { v0, t0, v1, t1 } = masterRamp;
    if (t <= t0) return v0;
    if (t >= t1) return v1;
    return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
}

/** Fades the master to `target` over `seconds`, starting at context time `at` (it holds its present value until then). */
function rampMaster(target: number, at: number, seconds: number) {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const start = Math.max(at, now);
    const present = masterValue(now);
    const param = master.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(present, now);
    if (seconds > 0) {
        if (start > now) param.setValueAtTime(present, start);
        param.linearRampToValueAtTime(target, start + seconds);
    } else param.setValueAtTime(target, start);
    masterRamp = { v0: present, t0: start, v1: target, t1: start + Math.max(seconds, 1e-6) };
}

/**
 * The bed from context time `at`. If it has a phase (it played before, or the opening planned it for 24.4 s and it arrives late), it
 * keeps that phase; otherwise it starts from its beginning. Waits for its file if needed.
 */
function startBed(at: number, fade: number = S.joinFade) {
    if (!ctx) return;
    if (!buffers.bed) {
        bedPlan = { at };
        void load("bed").then(() => placePlannedBed());
        return;
    }
    bedPlan = null;
    // A bed that starts before its planned entry (P4, after bar 9) starts from its beginning.
    if (!Number.isFinite(bedPhase) || at < bedPhase - EPS) bedPhase = at;
    const offset = at - bedPhase;
    play("bed", at, offset, offset > EPS ? fade : 0);
}

/** The bed's file has arrived: start it where it was planned, or, if that moment has passed, on the next bar in its phase. */
function placePlannedBed() {
    if (!ctx || !bedPlan || !buffers.bed || !Number.isFinite(origin)) return;
    let { at } = bedPlan;
    if (at < ctx.currentTime + S.scheduleLead) at = origin + nextBar(schedulable());
    startBed(at);
}

// ---------------------------------------------------------------- what plays when

/**
 * ENTER or a start of the opening. With sound: the opening cue (or, with reduced motion, the release cue) is placed on the grid at
 * `startLead` after the press, and the bed after it. Without sound, nothing is created and the picture keeps the performance clock.
 */
export function beginOpening(kind: IntroKind, sound: boolean) {
    synced = false;
    origin = Number.NaN;
    clockAt = 0;
    bedPhase = Number.NaN;
    bedPlan = null;
    if (!sound || !ctx || !wanted()) return;
    origin = ctx.currentTime + S.startLead;
    synced = true;
    holdUntil = performance.now() + (S.startLead + S.startGraceSeconds) * 1000;
    rampMaster(1, origin, 0);
    if (kind === "full") {
        if (buffers.opening) {
            play("opening", origin, 0, 0);
            bedPhase = origin + S.bedAt;
            startBed(bedPhase);
        } else {
            // Still decoding (the boot did not wait for it): join in step as soon as it is ready, by the P4 rule.
            void load("opening").then(() => {
                if (wanted() && opening().running && !voices.opening) applySoundOn(performance.now());
            });
        }
    } else if (kind === "reduced") {
        // P3: the release cue over the 1.2 s cross-fade, then the bed on the first bar after it.
        if (buffers.release) play("release", origin, 0, 0);
        startBed(origin + nextBar(S.releaseLength));
    } else startBed(origin + nextBar(0));
    whenRunning(() => undefined, S.startLead + S.startGraceSeconds);
}

/** SKIP INTRO or Escape: release on the next beat, no tail of the opening cue, the bed on the first bar after the release. */
export function skipCue() {
    if (!ctx || !Number.isFinite(origin)) return;
    if (!synced) {
        stopAll(0.05);
        if (wanted()) applySoundOn(performance.now());
        return;
    }
    const beat = nextBeat(schedulable());
    const at = origin + beat;
    const hadScore = voices.opening !== null || wanted();
    stopVoice("opening", at, S.skipFade);
    stopVoice("bed");
    bedPlan = null;
    bedPhase = Number.NaN;
    if (!hadScore) return;
    play("release", at, 0, 0);
    startBed(origin + nextBar(beat + S.releaseLength));
}

/** The opening is over (timeline.finishOpening). If it ended before its climax without a skip (a lost graphics context), it releases. */
export function openingEnded(kind: IntroKind, time: number, skipped: boolean) {
    if (!ctx) return;
    if (kind === "full" && !skipped && time < S.climax - EPS && voices.opening) skipCue();
    synced = false;
    if (!wanted()) suspendWhenQuiet();
}

/** ENTER NOW: the page now. If sound is on, the bed starts as Arrival fades in (the boot screen calls `arrivalShown`). */
export function beginDirect(sound: boolean) {
    if (sound && ctx) void load("bed");
}

export function arrivalShown() {
    if (!ctx || !wanted() || voices.bed || bedPlan) return;
    whenRunning(() => applySoundOn(performance.now()), S.startGraceSeconds);
}

/** SOUND ON: what should be heard now, by the rules in the header. */
function applySoundOn(nowMs: number) {
    if (!ctx || !wanted()) return;
    const live = opening();
    // During the opening, cues that are out of step (the audio stopped while the picture went on) are replaced, never kept.
    if (live.running && !synced && Number.isFinite(origin)) {
        stopAll(0.05);
        origin = Number.NaN;
    }
    if (!Number.isFinite(origin)) {
        // A new grid: during the opening it is the opening's own clock; after it, a bar starts right away.
        origin = live.running ? heardNow(nowMs) - live.time : ctx.currentTime + S.scheduleLead - g.offset;
        synced = live.running;
        clockAt = 0;
        bedPhase = Number.NaN;
    }
    const beat = nextBeat(schedulable());
    const score = live.running && live.kind === "full" && !live.skipped && beat <= S.joinScoreUntil + EPS && Boolean(buffers.opening);
    if (score) {
        if (!voices.opening) play("opening", origin + beat, beat, S.joinFade);
        if (!voices.bed && !bedPlan) {
            bedPhase = origin + S.bedAt;
            startBed(bedPhase);
        }
        rampMaster(1, origin + beat, S.toggleFade);
        return;
    }
    // P4: past bar 9 (or not the first-visit cinematic) the opening cue is not heard; a skip release under way is.
    stopVoice("opening");
    if (voices.release) {
        rampMaster(1, origin + beat, S.toggleFade);
        return;
    }
    // 4C, S7: in a chapter with its own music, or on the way there, that instead of Arrival's.
    if (chapterMusicOn()) return;
    stopThemes("bed", 0, S.toggleFade);
    const at = origin + nextBar(schedulable());
    const bed = voices.bed;
    if (bed && bed.at > at + EPS) stopVoice("bed");
    if (!voices.bed && !(bedPlan && bedPlan.at <= at + EPS)) startBed(at);
    rampMaster(1, at, S.toggleFade);
}

/** Muted, with no opening to keep in step: suspend the context once the fade is over. It resumes, where it was, on SOUND ON. */
function suspendWhenQuiet() {
    window.clearTimeout(muteTimer);
    muteTimer = window.setTimeout(
        () => {
            if (!ctx || wanted() || opening().running || ctx.state !== "running") return;
            suspendedBy = "muted";
            void ctx.suspend().catch(() => undefined);
        },
        (S.toggleFade + 0.1) * 1000,
    );
}

/**
 * The sound control (SOUND ON / SOUND OFF). Call it from the control's click or key handler, so that the browser lets audio start.
 * Remembers the choice, and works the same in the opening and in every chapter.
 */
export function setSoundEnabled(on: boolean) {
    const state = useExperience.getState();
    if (!state.audioAvailable) return;
    saveSoundPreference(on);
    if (!on) {
        state.setSound(false);
        afterStart.length = 0;
        stopWaiting();
        if (ctx) {
            rampMaster(0, ctx.currentTime, S.toggleFade);
            if (!opening().running) suspendWhenQuiet();
        }
        return;
    }
    if (!unlock()) return;
    state.setSound(true);
    window.clearTimeout(muteTimer);
    if (suspendedBy === "muted") suspendedBy = null;
    whenRunning(() => applySoundOn(performance.now()), S.resumeGraceSeconds);
}

// ---------------------------------------------------------------- chapters (Phase 4C)

/** The music of a chapter at rest (config/soundtrack.ts `scenes`). */
export function sceneCue(chapter: keyof typeof S.scenes): CueId {
    return S.scenes[chapter];
}

/** A transition that has its own score (config/soundtrack.ts `score`, `skillsScore`, `projectsScore`, `contactScore`). */
interface ScoreProfile {
    from: ChapterId;
    to: ChapterId;
    cue: CueId;
    /** What plays before it and after it. */
    before: CueId;
    theme: CueId;
    themeAt: number;
    themeFade: number;
    skipFade: number;
    themeSkipFade: number;
    /** On the score's clock: when `before` starts to fade out, and for how long. */
    outAt: number;
    outFade: number;
    /** S6: seconds over which the picture settles onto a score that started on `before`'s bar line; 0: it starts with the picture. */
    settle: number;
}
const SCORES: ScoreProfile[] = [
    { from: "arrival", to: "about", cue: "transition", before: "bed", theme: "about", outAt: 0, outFade: S.score.bedFade, settle: 0, ...pick(S.score) },
    { from: "about", to: "skills", cue: "skillsScore", before: "about", theme: "skills", outAt: S.skillsScore.outAt, outFade: S.skillsScore.outFade, settle: S.skillsScore.settle, ...pick(S.skillsScore) },
    { from: "skills", to: "projects", cue: "projectsScore", before: "skills", theme: "projects", outAt: S.projectsScore.outAt, outFade: S.projectsScore.outFade, settle: S.projectsScore.settle, ...pick(S.projectsScore) },
    { from: "projects", to: "contact", cue: "contactScore", before: "projects", theme: "contact", outAt: S.contactScore.outAt, outFade: S.contactScore.outFade, settle: S.contactScore.settle, ...pick(S.contactScore) },
];
function pick({ themeAt, themeFade, skipFade, themeSkipFade }: { themeAt: number; themeFade: number; skipFade: number; themeSkipFade: number }) {
    return { themeAt, themeFade, skipFade, themeSkipFade };
}

/**
 * The transition's score while it plays: the context time of the score's time 0 (4C: = the transition clock's 0), whether it is in step
 * with the picture, whether a skip has handed over, and until when (performance.now()) the picture may wait for it to be heard.
 * S6: `join`, when the score was put on another cue's bar line: the picture was at `elapsed` at context time `at`, and `lead` s (behind the
 * score if positive) are closed over the profile's `settle`. `leaving`: that other cue, still fading out.
 */
let chapterScore: {
    profile: ScoreProfile;
    origin: number;
    synced: boolean;
    skipped: boolean;
    holdUntil: number;
    behind: boolean;
    join: { at: number; elapsed: number; lead: number } | null;
    leaving: Voice | null;
} | null = null;

/** The transition clock that belongs to context time `time`: the score's own, or on its way there (never backwards: `lead` is at most 1 s). */
function pictureAt(score: NonNullable<typeof chapterScore>, time: number) {
    if (!score.join) return time - score.origin;
    const run = time - score.join.at;
    const x = Math.min(1, Math.max(0, run / score.profile.settle));
    return score.join.elapsed + run + score.join.lead * x * x * (3 - 2 * x);
}

/**
 * 4C perf: the transition's first frame has been asked for (the score starts on the next one, once that frame has been drawn: a frame
 * that stalls is then never heard as music running ahead of a still picture), and when the director last asked for the clock.
 */
let scoreArmed = false;
let lastFollowMs = 0;
/** 4C perf: the page's usual gap between two frames in this transition (s; a running average in which a stall counts as at most `factor` usual gaps), 0 until measured. */
let usualGap = 0;

/** The running transition's score, if it has one (4C: not with reduced motion). */
function scoreTransition(): ScoreProfile | null {
    const s = useExperience.getState();
    if (s.reducedMotion || transition.follow !== followScore) return null;
    return SCORES.find((p) => p.from === s.from && p.to === s.to) ?? null;
}

/** The chapters' themes and scores (everything but the opening's cues), except `keep`, end. */
const CHAPTER_CUES: CueId[] = ["bed", "about", "skills", "projects", "contact", "transition", "skillsScore", "projectsScore", "contactScore"];
function stopThemes(keep: CueId | null, at: number, fade: number) {
    for (const cue of CHAPTER_CUES) if (cue !== keep) stopVoice(cue, at, fade);
}

/**
 * A chapter's theme from context time `at` (if it is already playing or planned, it is kept). S7: with `resume` it goes on where it would be
 * had it never stopped (coming back to a chapter); otherwise it starts from its beginning.
 */
function startTheme(cue: CueId, at: number, fade: number, resume = false) {
    if (!ctx || voices[cue]) return;
    if (!buffers[cue]) {
        void load(cue).then(() => {
            if (ctx && wanted() && !voices[cue] && sceneCue(useExperience.getState().to) === cue && !scoreTransition()) startTheme(cue, ctx.currentTime + S.scheduleLead, fade, resume);
        });
        return;
    }
    const zero = themeZero[cue];
    const voice = play(cue, at, resume && zero !== undefined && zero < at ? at - zero : 0, fade, true);
    if (voice) themeZero[cue] = voice.zero;
    if (voice && cue === "projects") followProject("late");
}

/**
 * Starts the score at transition time `elapsed` and anchors the shared clock to it: at the start of the transition (its first sound
 * `startLead` from now), or joining it part-way (SOUND ON, or after the audio was interrupted). The theme before it gives way under it, and
 * the next chapter's theme is planned at `themeAt` on its clock. False if the score cannot play now (not decoded yet, or past its end).
 */
function startScore(profile: ScoreProfile, elapsed: number): boolean {
    if (!ctx || !buffers[profile.cue]) {
        void load(profile.cue);
        return false;
    }
    const at = ctx.currentTime + S.startLead;
    const late = elapsed > EPS;
    // At the start the picture waits for the first sound; joining part-way the picture never waits: the score enters where the picture
    // will be by then.
    const offset = late ? elapsed + S.startLead : 0;
    // S6: the theme that is playing keeps its bars, and the score falls in with them: the nearest bar line decides how far (at most 1 s) the
    // score is ahead of the picture (`lead`) for now.
    const before = voices[profile.before];
    const aligned = profile.settle > 0 && before !== null && before.at <= at && offset < profile.outAt + profile.outFade / 2;
    let lead = 0;
    if (aligned) {
        const bar = S.grid.bar;
        lead = (((at - before.zero - offset) % bar) + bar) % bar;
        if (lead >= bar / 2) lead -= bar;
    }
    const origin = at - offset - lead;
    const leaving = chapterScore?.leaving ?? null;
    stopVoice(profile.cue);
    const first = Math.max(at, origin);
    if (!play(profile.cue, first, first - origin, late || lead > 0 ? S.joinFade : 0, late)) {
        chapterScore = null;
        return false;
    }
    chapterScore = {
        profile, origin, synced: true, skipped: false, behind: false, leaving,
        holdUntil: performance.now() + (S.startLead + S.startGraceSeconds) * 1000,
        join: aligned ? { at, elapsed: offset, lead } : null,
    };
    if (before) {
        const outAt = Math.max(at, origin + profile.outAt);
        stopVoice(profile.before, outAt, late && !aligned ? S.toggleFade : Math.max(S.toggleFade, origin + profile.outAt + profile.outFade - outAt));
        chapterScore.leaving = before;
    }
    bedPlan = null;
    const themeAt = origin + profile.themeAt;
    const soon = ctx.currentTime + S.scheduleLead;
    const theme = voices[profile.theme];
    if (theme && theme.at > soon) stopVoice(profile.theme);
    if (!voices[profile.theme]) {
        if (buffers[profile.theme]) {
            const voice = play(profile.theme, Math.max(themeAt, soon), Math.max(0, soon - themeAt), profile.themeFade, true);
            if (voice) themeZero[profile.theme] = voice.zero;
        } else void load(profile.theme);
    }
    return true;
}

/** The score is not heard any more (SOUND OFF, sound unavailable): it stops, and the picture keeps its own clock from here. */
function dropScore(fade: number) {
    if (!chapterScore) return;
    const { profile, leaving } = chapterScore;
    chapterScore = null;
    stopVoice(profile.cue, 0, fade);
    endVoice(leaving, 0, fade);
    const theme = voices[profile.theme];
    if (theme && ctx && theme.at > ctx.currentTime) stopVoice(profile.theme);
}

/** A skip: the score fades out and the next chapter's theme comes in at once (unless it is already playing). */
function skipScore() {
    if (!ctx || !chapterScore) return;
    const { profile, leaving } = chapterScore;
    chapterScore.skipped = true;
    chapterScore.leaving = null;
    const now = ctx.currentTime + S.scheduleLead;
    stopVoice(profile.cue, now, profile.skipFade);
    stopVoice(profile.before, now, profile.skipFade);
    endVoice(leaving, now, profile.skipFade);
    const theme = voices[profile.theme];
    if (theme && theme.at > now) stopVoice(profile.theme);
    startTheme(profile.theme, now, profile.themeSkipFade);
}

/**
 * The transition clock while a scored transition runs (Arrival to About, S6: About to Skills, Skills to Projects, Projects to Contact; state/experience.ts `transition.follow`; the director calls it every frame with its
 * own capped step). With sound, it is the score's audio clock, as heard (output latency included): the picture waits for the score's
 * first sound (at most a short grace), and if the audio stalls (a hidden tab, the system taking the output) the picture holds with it,
 * then goes on by itself and the score is put back in step when the audio returns. Without sound, or during a skip, it is the frame clock.
 * It never runs backwards.
 */
function followScore(elapsed: number, step: number): number {
    const nowMs = performance.now();
    // 4C perf: how long since the director last asked (a frame normally; much longer after a stall of the page).
    const gap = lastFollowMs > 0 ? (nowMs - lastFollowMs) / 1000 : 0;
    lastFollowMs = nowMs;
    const T = S.stall;
    const stalled = gap > T.gap && gap > T.factor * usualGap;
    // The usual gap learns from every frame, a stalled one counting as at most `factor` usual gaps: one long stall barely moves it, while a
    // page that is slow throughout (even from its first frame) is soon recognised as slow, not as stalling, and the picture follows the score.
    if (gap > 0) usualGap = usualGap === 0 ? Math.min(gap, T.gap) : usualGap * 0.9 + Math.min(gap, T.factor * usualGap) * 0.1;
    const profile = scoreTransition();
    if (!ctx || !wanted() || !profile) {
        dropScore(S.toggleFade);
        return elapsed + step;
    }
    if (transition.rush > 1) {
        if (chapterScore && !chapterScore.skipped) skipScore();
        else if (!chapterScore && !voices[profile.theme]) {
            stopVoice(profile.before, 0, profile.skipFade);
            startTheme(profile.theme, ctx.currentTime + S.scheduleLead, profile.themeSkipFade);
        }
        return elapsed + step;
    }
    if (ctx.state !== "running") {
        if (chapterScore && nowMs < Math.max(chapterScore.holdUntil, holdUntil)) return elapsed;
        if (chapterScore) chapterScore.synced = false;
        return elapsed + step;
    }
    // 4C perf: at the very start, the picture holds its first frame once, and the score starts on the next frame (after that one is drawn).
    if (!chapterScore && elapsed <= EPS && !scoreArmed) {
        scoreArmed = true;
        return elapsed;
    }
    if ((!chapterScore || !chapterScore.synced) && !startScore(profile, elapsed)) return elapsed + step;
    const score = chapterScore!;
    const heard = pictureAt(score, heardNow(nowMs));
    if (heard < elapsed) {
        score.behind = false;
        return nowMs < score.holdUntil ? elapsed : elapsed + step;
    }
    // 4C perf: after a stall the score has run on while no frame was drawn. The picture does not jump to it: the stalled frame takes one
    // ordinary step, and from the next frame the picture catches up at a bounded multiple of real time (SOUNDTRACK.stall), then follows the
    // score exactly again once it has reached it. The score itself is not touched.
    const ahead = heard - elapsed;
    if (stalled && ahead > T.ahead) {
        score.behind = true;
        return elapsed + step;
    }
    if (score.behind) {
        const rate = Math.min(T.maxRate, 1 + Math.max(T.minExtra, ahead / T.window));
        const next = elapsed + gap * rate;
        if (next < heard) return next;
        score.behind = false;
    }
    return heard;
}

/** SOUND ON in a chapter with its own music, or on the way there: the score (in step with the picture) or its theme. False: Arrival's applies. */
function chapterMusicOn(): boolean {
    if (!ctx) return false;
    const theme = sceneCue(useExperience.getState().to);
    const now = ctx.currentTime + S.scheduleLead;
    if (scoreTransition()) {
        // The picture's clock goes on; the score joins it at this point on its next frame (followScore -> startScore).
        if (chapterScore) chapterScore.synced = false;
        rampMaster(1, now, S.toggleFade);
        return true;
    }
    if (theme === "bed") return false;
    stopThemes(theme, now, S.toggleFade);
    startTheme(theme, now, S.score.themeFade, true);
    if (theme === "projects") followProject("join");
    rampMaster(1, now, S.toggleFade);
    return true;
}

/**
 * S7: Skills' score and theme are fetched and decoded once the visitor is in About (or on the way), well before they can be needed.
 * Projects' and Contact's the same, each one chapter further on.
 */
function preloadNextMusic(chapter: ChapterId) {
    if (!useExperience.getState().audioAvailable || !audioCtor()) return;
    if ((chapter === "about" || chapter === "skills") && isChapterReady("skills")) {
        void load("skillsScore");
        void load("skills");
    }
    if ((chapter === "skills" || chapter === "projects") && isChapterReady("projects")) {
        void load("projectsScore");
        void load("projects");
    }
    if ((chapter === "projects" || chapter === "contact") && isChapterReady("contact")) {
        void load("contactScore");
        void load("contact");
    }
}

/** Projects: what the arrangement over its theme needs of the engine. */
bindDesk(() => (ctx && bus ? { ctx, bus, themeZero: themeZero.projects, wanted: wanted() } : null), decode);

/** A chapter transition starts (the store's `to` changes). */
function chapterTransitionStarts(from: ChapterId, to: ChapterId, reduced: boolean) {
    dropScore(S.toggleFade);
    transition.follow = null;
    scoreArmed = false;
    lastFollowMs = 0;
    usualGap = 0;
    const profile = SCORES.find((p) => p.from === from && p.to === to);
    if (profile && !reduced) {
        // The picture follows the score from its first frame; the score itself starts on that frame (followScore).
        transition.follow = followScore;
        void load(profile.cue);
        void load(profile.theme);
        return;
    }
    // (Waiting for a user action, nothing is placed on a clock that stands still: the music joins when it runs.)
    if (!ctx || !wanted() || waiting) return;
    const now = ctx.currentTime + S.scheduleLead;
    const theme = sceneCue(to);
    if (theme === sceneCue(from)) return;
    // Reduced motion, or a change with no score of its own: the two themes cross-fade with the picture; each keeps its own phase.
    const fade = profile ? S.score.reducedFade : S.score.returnFade;
    if (theme === "bed") bedPlan = null;
    stopThemes(theme, now, fade);
    if (theme !== "bed") startTheme(theme, now, fade, !profile);
    else if (!voices.bed) startBed(now, fade);
}

/** A chapter transition has settled. The score's resolving tail plays on; the chapter's own music is made sure of. */
function chapterSettled(to: ChapterId) {
    transition.follow = null;
    chapterScore = null;
    if (!ctx || !wanted() || waiting || opening().running) return;
    const now = ctx.currentTime + S.scheduleLead;
    const theme = sceneCue(to);
    if (theme !== "bed") {
        // (Only if the score never played: otherwise the theme before it has gone already.)
        for (const cue of ["bed", "about", "skills", "projects", "contact"] as const) if (cue !== theme && voices[cue]) stopVoice(cue, now, S.score.returnFade);
        startTheme(theme, now, S.score.themeFade);
    } else if (!voices.bed && !bedPlan && Number.isFinite(origin)) startBed(now, S.score.returnFade);
}

if (typeof window !== "undefined") {
    // The bed is fetched after the reveal (when the visitor is on Arrival), whether or not sound is on, so SOUND ON is immediate later.
    // 4C: where About can be reached, its score and theme are fetched then too.
    useExperience.subscribe((state, previous) => {
        if (state.intro === previous.intro || !(state.intro === "reveal" || state.intro === "done")) return;
        if (!state.audioAvailable || !audioCtor()) return;
        void load(sceneCue(state.to));
        if (isChapterReady("about")) {
            void load("transition");
            void load("about");
        }
        preloadNextMusic(state.to);
    });
    useExperience.subscribe((state, previous) => {
        if (state.from === previous.from && state.to === previous.to) return;
        if (state.from !== state.to) chapterTransitionStarts(state.from, state.to, state.reducedMotion);
        else chapterSettled(state.to);
        preloadNextMusic(state.to);
    });
}

/** Development readout (dev/ClockReadout.tsx): the context's state and the audio clock's opening time. */
export function soundtrackDebug() {
    if (!ctx) return { state: "none", time: Number.NaN, synced };
    return {
        state: ctx.state,
        time: Number.isFinite(origin) ? heardNow(performance.now()) - origin : Number.NaN,
        synced,
    };
}
