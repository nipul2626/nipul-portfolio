/**
 * Projects: the arrangement over the chapter's theme while a project is visited (config/projectArrangements.ts has the files and numbers).
 *
 * This is a part of the soundtrack engine (audio/soundtrack.ts), not a second one: it has no context, no volume and no clock of its own. It
 * plays into the engine's music bus, and takes its place in the music from the theme that is playing.
 *
 *  - The theme is never touched: it runs on, and `under` (a gain it passes through, 1 in the archive) lets it step back.
 *  - What should be heard follows from the journey's own state (state/projects.ts `phase`, `words`), which follows the picture. So a slow
 *    machine, a hidden tab or Escape cannot put the two apart; opening a case-study tab changes no state, and so nothing here.
 *  - `follow` compares what should be heard with what is, and changes only the difference: calling it twice does nothing twice, and there is
 *    never a second voice of a layer (one that is still fading is cut short first).
 *  - With sound off nothing starts. SOUND ON, at any moment, calls `follow` again, and it joins at the theme's place.
 *  - The files are fetched once the visitor is in Projects with sound on, and decoded when their project is chosen; only the last
 *    visited project's are kept decoded. A missing file leaves its layer out, and the theme plays on.
 */
import { ARRANGEMENT, ARRANGEMENTS, UNDER, type ArrangementPart } from "@/config/projectArrangements";
import { SOUNDTRACK } from "@/config/soundtrack";
import type { ProjectId } from "@/config/projectsData";
import { useExperience } from "@/state/experience";
import { useProjects, visitClock } from "@/state/projects";

/** What the engine lends. */
export interface Desk {
    ctx: AudioContext;
    bus: AudioNode;
    /** The context time at which the theme's file position 0 was playing (undefined: it has not played yet). */
    themeZero: number | undefined;
    /** The visitor has sound on, and it can play. */
    wanted: boolean;
}
let desk: () => Desk | null = () => null;
let decode: (data: ArrayBuffer) => Promise<AudioBuffer> = () => Promise.reject(new Error("no decoder"));

export function bindDesk(read: typeof desk, decoder: typeof decode) {
    desk = read;
    decode = decoder;
}

// ---------------------------------------------------------------- gains that can be led anywhere from wherever they are

interface Lead {
    param: AudioParam;
    v0: number;
    t0: number;
    v1: number;
    t1: number;
}
const valueAt = ({ v0, t0, v1, t1 }: Lead, t: number) => (t <= t0 ? v0 : t >= t1 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0));
/** From where it is by then to `target`, starting at context time `at`. (Until then it goes on as it was: a ramp taken away would jump back.) */
function lead(l: Lead, target: number, now: number, at: number, seconds: number) {
    const present = valueAt(l, at);
    const before = valueAt(l, now);
    l.param.cancelScheduledValues(now);
    l.param.setValueAtTime(before, now);
    if (at > now) l.param.linearRampToValueAtTime(present, at);
    l.param.linearRampToValueAtTime(target, at + seconds);
    Object.assign(l, { v0: present, t0: at, v1: target, t1: at + seconds });
}

let under: { node: GainNode; lead: Lead } | null = null;
/** Where the Projects theme's voice plays into (exactly the bus, while no project is visited). */
export function themeOut(ctx: AudioContext, bus: AudioNode): AudioNode {
    if (!under) {
        const node = ctx.createGain();
        node.connect(bus);
        under = { node, lead: { param: node.gain, v0: 1, t0: 0, v1: 1, t1: 0 } };
    }
    return under.node;
}

// ---------------------------------------------------------------- files

const bytes = new Map<string, Promise<ArrayBuffer | null>>();
const decoded = new Map<string, AudioBuffer>();
let kept: ProjectId | null = null;

function fetched(path: string) {
    let task = bytes.get(path);
    if (!task) {
        task = fetch(path)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
            .catch((error) => {
                console.warn(`[soundtrack] ${path} could not be loaded. The Projects theme plays on without it.`, error);
                bytes.delete(path);
                return null;
            });
        bytes.set(path, task);
    }
    return task;
}

let ahead = false;
/** One file after another, so that nothing else has to wait for them. */
async function fetchAhead() {
    if (ahead) return;
    ahead = true;
    for (const a of Object.values(ARRANGEMENTS)) for (const part of ["rise", "air", "arrival", "rest"] as const) await fetched(a.files[part].path);
}

function prepare(project: ProjectId) {
    const files = ARRANGEMENTS[project]?.files;
    if (!files || kept === project) return;
    kept = project;
    decoded.clear();
    for (const part of ["rise", "air", "arrival", "rest"] as const) {
        const { path } = files[part];
        void fetched(path)
            // (Decoding takes the bytes away: it gets a copy.)
            .then((data) => (data ? decode(data.slice(0)) : null))
            .catch(() => null)
            .then((buffer) => {
                if (kept !== project) return;
                // (A file that could not be had is asked for again on the next visit.)
                if (!buffer) kept = null;
                else {
                    decoded.set(path, buffer);
                    follow("late");
                }
            });
    }
}

// ---------------------------------------------------------------- layers

interface Layer extends Lead {
    key: string;
    src: AudioBufferSourceNode;
    ending: boolean;
}
const layers = new Set<Layer>();

function start(d: Desk, project: ProjectId, part: ArrangementPart, at: number, offset: number, fadeIn: number) {
    const file = ARRANGEMENTS[project]?.files[part];
    const buffer = file && decoded.get(file.path);
    const key = `${project}/${part}`;
    if (!file || !buffer) return;
    for (const old of layers) {
        if (old.key !== key) continue;
        if (!old.ending) return;
        end(old, d.ctx.currentTime, d.ctx.currentTime, 0.1);
    }
    const src = d.ctx.createBufferSource();
    src.buffer = buffer;
    let from = offset;
    if (part === "rise" || part === "rest") {
        const { start: a, end: b } = ARRANGEMENT.loop;
        Object.assign(src, { loop: true, loopStart: a, loopEnd: b });
        if (from >= b) from = a + ((from - a) % (b - a));
    } else if (from >= buffer.duration) return;
    const node = d.ctx.createGain();
    const layer: Layer = { key, src, ending: false, param: node.gain, v0: 0, t0: at, v1: file.gain, t1: at + fadeIn };
    if (fadeIn > 0) {
        node.gain.value = 0;
        node.gain.setValueAtTime(0, at);
        node.gain.linearRampToValueAtTime(file.gain, at + fadeIn);
    } else node.gain.value = layer.v0 = file.gain;
    src.connect(node);
    node.connect(d.bus);
    src.onended = () => {
        src.disconnect();
        node.disconnect();
        layers.delete(layer);
    };
    layers.add(layer);
    src.start(at, from);
}

function end(layer: Layer, now: number, at: number, fade: number) {
    // (Already on its way out, and sooner.)
    if (layer.ending && layer.t1 <= at + fade) return;
    layer.ending = true;
    lead(layer, 0, now, at, fade);
    try {
        layer.src.stop(at + fade + 0.02);
    } catch {
        // Already stopped.
    }
}

// ---------------------------------------------------------------- what should be heard

/**
 * `event`: the journey moved on. `late`: a file or the theme came later than it was wanted. `join`: SOUND ON; what is left over from before
 * the silence goes at once, and the rest joins.
 */
export function follow(how: "event" | "late" | "join") {
    const d = desk();
    if (!d) return;
    const { from, to, reducedMotion } = useExperience.getState();
    const here = from === to && to === "projects";
    if (here && d.wanted) void fetchAhead();
    if (!d.wanted) return;
    const { phase, words, project } = useProjects.getState();
    const visited = here && (phase === "entering" || phase === "inside") ? project : null;
    const part = !visited ? null : phase === "entering" && words === "none" && !reducedMotion ? "rise" : "rest";
    const F = ARRANGEMENT.fade;
    const now = d.ctx.currentTime + SOUNDTRACK.scheduleLead;
    const hurried = visitClock.rush > 1;
    const join = how === "join";

    // What is not wanted any more.
    for (const layer of layers) {
        if (layer.key === `${visited}/${part}` && !layer.ending) continue;
        const accent = layer.key.endsWith("/arrival") || layer.key.endsWith("/air");
        if (accent && layer.key.startsWith(`${visited}/`) && !join && !hurried) continue;
        end(layer, d.ctx.currentTime, now, join ? 0.05 : to !== "projects" ? F.chapter : hurried && visited ? F.hurried : accent ? F.join : visited ? F.riseOut : F.back);
    }

    // The theme steps back, or forward again. (Leaving the chapter, it fades out as it is; it has its full level again when it next starts.)
    if (under && to === "projects") {
        const level = part && visited ? (ARRANGEMENTS[visited]?.under ?? UNDER)[part] : 1;
        if (under.lead.v1 !== level || join) lead(under.lead, level, d.ctx.currentTime, now, join || !here ? 0.05 : hurried && visited ? F.hurried : !part ? F.underBack : part === "rise" ? F.underRise : F.underRest);
    }

    if (!visited || !part) return;
    prepare(visited);
    if (d.themeZero === undefined || now < d.themeZero) return;
    const place = now - d.themeZero;
    const whole = part === "rise" ? F.riseIn - visitClock.t : F.restIn;
    start(d, visited, part, now, place, join ? F.join : hurried ? F.hurried : Math.max(F.join, whole));
    if (part === "rise" && !hurried) start(d, visited, "air", now, visitClock.t, visitClock.t > 0.2 ? F.join : 0);
    if (how === "event" && phase === "entering" && words === "showcase" && !hurried && !reducedMotion) {
        const { beat } = SOUNDTRACK.grid;
        start(d, visited, "arrival", d.themeZero + Math.ceil(place / beat) * beat, 0, 0);
    }
}

if (typeof window !== "undefined") {
    useProjects.subscribe((s, p) => {
        if (s.phase !== p.phase || s.words !== p.words || s.project !== p.project) follow("event");
    });
    useExperience.subscribe((s, p) => {
        if (s.from !== p.from || s.to !== p.to) follow("event");
    });
}
