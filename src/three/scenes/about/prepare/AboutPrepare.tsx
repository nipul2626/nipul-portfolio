"use client";

import { useEffect, useMemo } from "react";
import { useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { ABOUT_ROCKS, PORTRAIT } from "@/config/about";
import { ASSETS } from "@/config/arrival";
import { releaseChapterStart, useExperience } from "@/state/experience";
import { viaAboutManager } from "../assets";
import { useAboutQuality } from "../quality";
import { preparedPortrait } from "../portrait/portraitPoints";
import { preparedRidges } from "../env/ridges";
import { preparedNebulaMatter } from "../transition/NebulaMatter";
import { preparedCloudMatter, preparedPieces, preparedPlanetMatter, preparedRidgeMatter, preparedRockMatter } from "../collapse/matter";
import { releasePrepared } from "./cache";
import { ABOUT_PROGRAMS } from "./programs";
import { reviewParams } from "@/three/scenes/arrival/review";

/**
 * Phase 4C perf: prepares About while the visitor is on Arrival, so the Arrival-to-About transition starts on a world that is ready.
 *
 * Mounted by the director once the opening is done, for the rest of the session. In small steps, each in its own idle moment (so Arrival
 * keeps its frames), it builds About's geometry into the session cache (prepare/cache.ts: the ridges, the nebula matter's destinations,
 * the portrait's points) and then compiles every About shader program (prepare/programs.ts) with `compileAsync`, one group at a time.
 * Where the browser has KHR_parallel_shader_compile, the compiling happens off the page's thread; each program is then used once here, at
 * an idle moment, so its first use in the transition finds it complete. The warm-up materials are kept for the session: three.js frees a
 * program when no material uses it any more, so About's own materials being disposed when the visitor leaves About no longer costs a
 * recompile on the next visit.
 *
 * Until it has finished, a request for About is held (state/experience.ts holdChapterStart): Arrival stays exactly as it is, and the
 * transition (and its score) starts once everything is ready. There is no time limit that would start a half-prepared About; if a step
 * fails, the preparation stops there and About starts as it did before 4C perf (building and compiling as it mounts).
 */

/** Seconds after the opening has ended before the preparation starts (the anticipation theme enters at 22.4 s, 3 s after the end). */
const START_AFTER = 3;

type Step = { name: string; ms: number };
/** What the preparation did, for the browser console (Verbose level) and the review build's window.__aboutPrepare. */
export const aboutPrepareReport = {
    state: "waiting" as "waiting" | "running" | "ready" | "failed",
    steps: [] as Step[],
    /** performance.now() at the start and at the end. */
    startedAt: 0,
    readyAt: 0,
    parallelCompile: false,
};

declare global {
    interface Window {
        __aboutPrepare?: typeof aboutPrepareReport;
    }
}
if (typeof window !== "undefined" && reviewParams()) window.__aboutPrepare = aboutPrepareReport;

const session = {
    gl: null as THREE.WebGLRenderer | null,
    /** The warm-up materials, kept for the session (they keep About's programs alive). */
    materials: [] as THREE.ShaderMaterial[],
    geometry: null as THREE.BufferGeometry | null,
    warmed: false,
    /** Mounted preparers (React may mount, unmount and mount again in development). */
    mounted: 0,
    run: 0,
};

const urgent = () => useExperience.getState().held === "about";

/** The next idle moment (or the next frame, when the visitor is already waiting for About). */
function pause(): Promise<void> {
    return new Promise((resolve) => {
        if (urgent()) requestAnimationFrame(() => resolve());
        else if ("requestIdleCallback" in window) window.requestIdleCallback(() => resolve(), { timeout: 250 });
        else setTimeout(resolve, 16);
    });
}

function waitBeforeStart(seconds: number, alive: () => boolean): Promise<void> {
    const end = performance.now() + seconds * 1000;
    return new Promise((resolve) => {
        const tick = () => {
            if (!alive() || urgent() || performance.now() >= end) resolve();
            else setTimeout(tick, 100);
        };
        tick();
    });
}

function timed(name: string, work: () => void) {
    const t0 = performance.now();
    work();
    aboutPrepareReport.steps.push({ name, ms: performance.now() - t0 });
}

function disposeWarm() {
    for (const m of session.materials) m.dispose();
    session.materials = [];
    session.geometry?.dispose();
    session.geometry = null;
    session.warmed = false;
}

/** Compiles one group of programs, as it is drawn, and waits until every one is ready; then uses each once, at idle moments. */
async function warmGroup(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, specs: THREE.ShaderMaterialParameters[], offscreen: boolean, name: string, alive: () => boolean) {
    const geometry = (session.geometry ??= new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3)));
    const root = new THREE.Group();
    const materials = specs.map((spec) => {
        const m = new THREE.ShaderMaterial(spec);
        m.name = `about-warm:${name}`;
        const mesh = new THREE.Mesh(geometry, m);
        mesh.frustumCulled = false;
        root.add(mesh);
        return m;
    });
    session.materials.push(...materials);
    // Offscreen passes draw into targets of their own (scenes without lights); the screen layers draw in the main scene, with Arrival's
    // lights in view at first and none once Arrival's world is hidden (prepare/programs.ts).
    const targets = offscreen ? [new THREE.Scene()] : [scene, new THREE.Scene()];
    const rt = offscreen ? new THREE.WebGLRenderTarget(1, 1) : null;
    try {
        for (const target of targets) {
            const t0 = performance.now();
            const previous = gl.getRenderTarget();
            gl.setRenderTarget(rt);
            const ready = gl.compileAsync(root, camera, target);
            gl.setRenderTarget(previous);
            aboutPrepareReport.steps.push({ name: `${name}: compile${target === scene ? "" : " (no lights)"}`, ms: performance.now() - t0 });
            const w0 = performance.now();
            await ready;
            aboutPrepareReport.steps.push({ name: `${name}: ready after (wall)`, ms: performance.now() - w0 });
            if (!alive()) return;
        }
        // Use each program once (its link status and uniforms are read here, not on its first frame in the transition).
        for (const m of materials) {
            const programs = (gl.properties.get(m) as { programs?: Map<string, { getUniforms(): unknown; getAttributes(): unknown }> }).programs;
            if (programs) timed(`${name}: first use`, () => programs.forEach((p) => (p.getUniforms(), p.getAttributes())));
            await pause();
            if (!alive()) return;
        }
    } finally {
        rt?.dispose();
    }
}

async function prepare(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, quality: keyof typeof PORTRAIT.points, colour: THREE.Texture, data: THREE.Texture, rocks: THREE.BufferGeometry[], alive: () => boolean) {
    const R = aboutPrepareReport;
    R.state = "running";
    R.steps = [];
    R.startedAt = performance.now();
    R.parallelCompile = gl.extensions.has("KHR_parallel_shader_compile");
    // Geometry (deterministic: the same builds and seeds as before; prepare/cache.ts keeps them for the components).
    await pause();
    if (!alive()) return;
    timed("ridges", () => preparedRidges(quality));
    await pause();
    if (!alive()) return;
    timed("nebula matter", () => preparedNebulaMatter(quality));
    await pause();
    if (!alive()) return;
    timed("portrait points", () => preparedPortrait(colour, data, PORTRAIT.points[quality], PORTRAIT.sparkle[quality]));
    // S5: the matter About turns into on the way to Skills.
    const falling: [string, () => unknown][] = [
        ["falling ridges", () => preparedRidgeMatter(preparedRidges(quality), quality)],
        ["falling rocks", () => preparedRockMatter(rocks)],
        ["falling planet", () => (preparedPlanetMatter(quality), preparedPieces())],
        ["falling clouds", () => preparedCloudMatter(quality)],
    ];
    for (const [name, make] of falling) {
        await pause();
        if (!alive()) return;
        timed(name, make);
    }
    // Programs, one group at a time.
    if (!session.warmed) {
        for (const group of ABOUT_PROGRAMS) {
            await pause();
            if (!alive()) return;
            await warmGroup(gl, scene, camera, group.specs, group.target === "offscreen", group.name, alive);
            if (!alive()) return;
        }
        session.warmed = true;
    }
    R.state = "ready";
    R.readyAt = performance.now();
    const total = R.steps.reduce((a, s) => a + s.ms, 0);
    console.debug(
        `[about] prepared in ${((R.readyAt - R.startedAt) / 1000).toFixed(1)} s (main-thread work ${total.toFixed(0)} ms, parallel compile ${R.parallelCompile ? "yes" : "no"})`,
        R.steps.map((s) => `${s.name} ${s.ms.toFixed(1)} ms`),
    );
}

export default function AboutPrepare() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const quality = useAboutQuality();
    // The same files, loaders and manager as About's portrait (the same cached textures).
    const [colour, data] = useLoader(THREE.TextureLoader, [PORTRAIT.colour, PORTRAIT.data], viaAboutManager);
    // Arrival's rocks, the very file it loaded (About's own rocks are these meshes too).
    const gltf = useLoader(GLTFLoader, ASSETS.floaters.glb);
    const rocks = useMemo(() => ABOUT_ROCKS.map((r) => (gltf.scene.getObjectByName(r.mesh) as THREE.Mesh).geometry), [gltf]);

    useEffect(() => {
        session.mounted++;
        if (session.gl !== gl) {
            disposeWarm();
            session.gl = gl;
        }
        const run = ++session.run;
        const alive = () => session.run === run && session.gl === gl;
        const first = aboutPrepareReport.state === "waiting";
        void (async () => {
            if (first) await waitBeforeStart(START_AFTER, alive);
            if (!alive()) return;
            await prepare(gl, scene, camera, quality, colour, data, rocks, alive);
        })()
            .catch((error) => {
                aboutPrepareReport.state = "failed";
                console.warn("[about] preparation failed; About will build as it opens", error);
            })
            .finally(() => {
                if (alive() && aboutPrepareReport.state !== "running") releaseChapterStart("about");
            });

        // A lost context loses every program: the warm-up runs again once it is restored (the visitor is not held for it).
        const canvas = gl.domElement;
        const lost = () => {
            session.run++;
            disposeWarm();
        };
        const restored = () => {
            const again = ++session.run;
            void prepare(gl, scene, camera, quality, colour, data, rocks, () => session.run === again).catch(() => undefined);
        };
        canvas.addEventListener("webglcontextlost", lost);
        canvas.addEventListener("webglcontextrestored", restored);
        return () => {
            canvas.removeEventListener("webglcontextlost", lost);
            canvas.removeEventListener("webglcontextrestored", restored);
            session.run++;
            session.mounted--;
            // Development remounts at once; the 3D view going away for good does not.
            setTimeout(() => {
                if (session.mounted > 0) return;
                disposeWarm();
                releasePrepared();
                session.gl = null;
            }, 0);
        };
    }, [gl, scene, camera, quality, colour, data, rocks]);

    return null;
}
