"use client";

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ASTRONAUT, DESIGN, PXU } from "@/config/arrival";
import { CONTACT_PLACES, CONTACT_SCENE } from "@/config/contact";
import { PROJECTS_SCENE } from "@/config/projects";
import { PROJECTS_TO_CONTACT as J } from "@/config/projectsToContact";
import { partOf } from "@/config/skillsToProjects";
import { transition, useExperience } from "@/state/experience";
import { contactDom, useContact } from "@/state/contact";
import { projectsDom } from "@/state/projects";
import { chapterGroups, holdChapter, releaseChapter } from "@/three/chapterGroups";
import { SceneBoundary } from "@/three/SceneBoundary";
import { Astronaut, type AstronautStage } from "@/three/scenes/arrival/Astronaut";
import { CursorRig } from "@/three/scenes/arrival/interaction";
import { makeLights } from "@/three/scenes/arrival/lighting";
import { reviewParams } from "@/three/scenes/arrival/review";
import { projectsLayout, type ProjectsLayout } from "@/three/scenes/projects/layout";
import { projectsMotion, stepTouch } from "@/three/scenes/projects/ProjectsScene";
import { RESTING, type ProjectsRig } from "@/three/scenes/projects/rig";
import { Snapshot } from "@/three/shared/snapshot";
import { contactAt, foreground, type ContactFrame } from "./journey";
import { CONTACT_LIGHTS, useContactEnvironment } from "./light";
import { contactPrepareReport, takeContactRig } from "./prepare";

const DEG = Math.PI / 180;

const smooth = (x: number) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

/** The chapter's clock: `t` is the astronaut's own, `entrance` runs from the first ready frame. */
export const contactMotion = { t: 0, entrance: -1, frozen: false };

/** The astronaut floats away from the eye along this diagonal: seen from behind, head to the upper left. */
const POSE = {
    yaw: 196,
    pitch: 14,
    /** The lean of the whole body on the screen (rad, anticlockwise). */
    lean: 0.62,
    /** Turns added to Arrival's pose (degrees): the legs trail, the arms are open. */
    joints: {
        n_thigh: [24, 0, 6],
        n_shin: [-38, 0, 0],
        p_thigh: [14, 0, -14],
        p_shin: [10, 0, 0],
        p_arm: [0, 0, 30],
        n_arm: [30, 0, -40],
    } as Record<string, [number, number, number]>,
};

interface Now {
    layout: ProjectsLayout;
    frame: ContactFrame | null;
    camera: THREE.PerspectiveCamera;
}

/** Where the astronaut is, for the shared component: their place in the picture is one of the things near the eye (journey.ts). */
function makeStage(now: Now): AstronautStage {
    const ahead = new THREE.Vector3(0, 0, 1);
    const lean = new THREE.Quaternion();
    const turn = new THREE.Quaternion();
    const euler = new THREE.Euler(0, 0, 0, "YXZ");
    return {
        now: () => contactMotion.t,
        env: { suit: 0.28, visor: 0.16 },
        glow: { size: 34, opacity: 0.55 },
        spill: { intensity: 0.012, distance: 1.6 },
        joints: POSE.joints,
        put(body, sample) {
            const { layout, frame, camera } = now;
            if (!frame) return 0;
            const P = CONTACT_PLACES[layout.mode].astronaut;
            const at = foreground(frame.cosmos, layout, P);
            // Behind the eye, or too near to be anything but a blur.
            if (at.k <= 0 || at.k > 7) return 0;
            const x = at.x + sample.dx * at.k;
            const y = at.y + (sample.dy + 12) * at.k;
            // From the page's px to the shared camera, whatever window it looks through.
            const M = camera.projectionMatrix.elements;
            const perUnit = (M[5] * layout.h) / 2;
            const rest = (perUnit * PXU * ASTRONAUT.depth) / (layout.s * P.size);
            const depth = Math.max(0.5, rest / at.k - (sample.dz * rest) / ASTRONAUT.depth);
            const nx = ((x - layout.cx) * layout.s * 2) / layout.w;
            const ny = (-(y - layout.cy) * layout.s * 2) / layout.h;
            body.position.set(((nx + M[8]) * depth) / M[0], ((ny + M[9]) * depth) / M[5], -depth);
            euler.set((POSE.pitch + sample.pitch) * DEG, (POSE.yaw + sample.yaw) * DEG, sample.roll * DEG);
            body.quaternion.copy(lean.setFromAxisAngle(ahead, POSE.lean)).multiply(turn.setFromEuler(euler));
            return (depth * layout.s) / perUnit;
        },
    };
}

/**
 * The astronaut. They come into sight in the middle of the journey, so everything the card needs for them (programs, pictures) is given to it
 * before the journey's clock starts: nothing is left to do at the moment they appear.
 */
function Traveller({ now }: { now: Now }) {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const envMap = useContactEnvironment();
    const stage = useMemo(() => makeStage(now), [now]);
    const outer = useRef<THREE.Group>(null);
    const inner = useRef<THREE.Group>(null);
    useEffect(() => {
        let alive = true;
        void (async () => {
            const [around, body] = [outer.current, inner.current];
            if (!around || !body) return;
            const hidden: THREE.Object3D[] = [];
            const pictures = new Set<THREE.Texture>();
            body.traverse((o) => {
                if (!o.visible) hidden.push(o);
                const m = (o as THREE.Mesh).material as THREE.Material | undefined;
                if (m) for (const v of Object.values(m)) if (v instanceof THREE.Texture && !v.isRenderTargetTexture) pictures.add(v);
            });
            // Seen as they will be, among the lights that will be there. (Their own lamps count once: the scene is asked without them.)
            hidden.forEach((o) => (o.visible = true));
            around.visible = false;
            const compiled = gl.compileAsync(body, camera, scene);
            around.visible = true;
            hidden.forEach((o) => (o.visible = false));
            await compiled;
            for (const t of pictures) {
                if (!alive) return;
                if (t.image) gl.initTexture(t);
                await new Promise<void>((r) => setTimeout(r, 0));
            }
        })()
            .catch((error) => console.warn("[contact] the astronaut could not be prepared; they are when they appear", error))
            .finally(() => alive && releaseChapter("contact", "astronaut"));
        return () => {
            alive = false;
        };
    }, [gl, scene, camera, stage]);
    return (
        <group ref={outer}>
            <group ref={inner}>
                <Astronaut envMap={envMap} stage={stage} />
            </group>
        </group>
    );
}

/** Without the model the picture stands by itself. */
function NoTraveller() {
    useEffect(() => releaseChapter("contact", "astronaut"), []);
    return null;
}

function Lights() {
    const rig = useMemo(() => makeLights(CONTACT_LIGHTS), []);
    useFrame(() => {
        const { from, to, reducedMotion } = useExperience.getState();
        const seen = from === "projects" && to === "contact" && !reducedMotion ? partOf(transition.elapsed, J.astronaut) : 1;
        rig.forEach((light, i) => {
            const { intensity, from: late } = CONTACT_LIGHTS[i];
            light.intensity = intensity * (0.22 * (late === 0 ? 1.6 : 0.4) + (1 - 0.22 * (late === 0 ? 1.6 : 0.4)) * smooth((seen - late * 0.6) / (1 - late * 0.6)));
        });
    });
    return (
        <>
            {rig.map((light, i) => (
                <group key={i}>
                    <primitive object={light} />
                    <primitive object={light.target} />
                </group>
            ))}
        </>
    );
}

/**
 * The Contact chapter's world, "The Astronaut's Return": the archive of Projects seen from much farther back, a small galaxy in a larger
 * sky, and the astronaut of Arrival floating before it. The picture is Projects' own (projects/rig.ts) with the larger sky as a guest
 * (cosmos.ts), shown by a mesh of this chapter; the astronaut is drawn over it on the shared canvas. From Projects one travels here
 * (journey.ts, config/projectsToContact.ts): this scene draws that chapter's picture from the first frame of the way, so nothing changes hands.
 * Every other way in or out is a cross-fade with a kept picture (shared/snapshot.ts).
 */
export default function ContactScene() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
    const size = useThree((s) => s.size);
    const quality = useExperience((s) => s.quality);
    const [rig, setRig] = useState<ProjectsRig | null>(null);
    const now = useMemo<Now>(() => ({ layout: projectsLayout(size.width, size.height), frame: null, camera }), [camera]); // eslint-disable-line react-hooks/exhaustive-deps
    const run = useMemo(() => ({ direct: false, faded: "", calm: 1 }), []);
    const kept = useMemo(() => new Snapshot(), []);
    const screen = useMemo(() => {
        if (!rig) return null;
        // Projects' finish, and its very values; drawn first and solid, so that the astronaut stands before it.
        const source = rig.screen.material as THREE.ShaderMaterial;
        const material = new THREE.ShaderMaterial({
            name: source.name, vertexShader: source.vertexShader, fragmentShader: source.fragmentShader, uniforms: source.uniforms,
            premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
        });
        const mesh = new THREE.Mesh(rig.screen.geometry, material);
        mesh.name = "contact-picture";
        mesh.frustumCulled = false;
        mesh.renderOrder = -20;
        mesh.raycast = () => {};
        return mesh;
    }, [rig]);
    useEffect(() => () => kept.dispose(), [kept]);
    useEffect(() => () => (screen?.material as THREE.Material | undefined)?.dispose(), [screen]);

    useLayoutEffect(() => {
        const { from, to } = useExperience.getState();
        run.direct = from === to;
        run.faded = "";
        contactMotion.t = 0;
        contactMotion.entrance = -1;
        contactMotion.frozen = false;
        useContact.setState({ entered: false });
        const query = reviewParams();
        const at = Number(query?.get("contactTime") ?? NaN);
        if (Number.isFinite(at)) {
            contactMotion.frozen = true;
            contactMotion.t = at;
        }
        if (query) window.__contact = { motion: contactMotion, prepare: contactPrepareReport, state: useContact, now, pose: POSE };
        return () => {
            useContact.setState({ entered: false });
            delete window.__contact;
        };
    }, [run, now]);

    useEffect(() => {
        let alive = true;
        const taken = takeContactRig(gl, quality, scene, camera);
        holdChapter("contact", "picture");
        holdChapter("contact", "astronaut");
        const release = () => {
            releaseChapter("contact", "picture");
            releaseChapter("contact", "astronaut");
        };
        let mine: ProjectsRig | null = null;
        const wait = setTimeout(release, PROJECTS_SCENE.warmWait * 1000);
        taken.ready
            .then((r) => {
                if (!alive) return;
                mine = r;
                r.use("contact");
                setRig(r);
                releaseChapter("contact", "picture");
            })
            .catch((error) => {
                if (!alive) return;
                console.warn("[contact] the world could not be built", error);
                release();
                // The words stand without it.
                useContact.setState({ entered: true });
            });
        const canvas = gl.domElement;
        const restored = () => mine?.contextRestored(gl);
        canvas.addEventListener("webglcontextrestored", restored);
        return () => {
            alive = false;
            clearTimeout(wait);
            canvas.removeEventListener("webglcontextrestored", restored);
            release();
            setRig(null);
            mine?.leave("contact");
            taken.done();
        };
    }, [gl, scene, camera, quality]);

    // One step before Projects' own (-40): a picture that is to be kept is taken before that chapter draws anything new.
    useFrame((state, delta) => {
        const { reducedMotion, from, to } = useExperience.getState();
        const changing = from !== to;
        const group = chapterGroups.contact;
        const journey = from === "projects" && to === "contact" && !reducedMotion;
        // A cross-fade, in either direction: what was on the screen is kept, and its world is not drawn again.
        if (changing && !journey) {
            const key = `${from}>${to}`;
            if (run.faded !== key) {
                run.faded = key;
                const others = Object.entries(chapterGroups).filter(([id]) => id !== from);
                const were = others.map(([, g]) => g!.visible);
                others.forEach(([, g]) => (g!.visible = false));
                kept.mesh.visible = false;
                kept.take(gl, scene, camera);
                others.forEach(([, g], i) => (g!.visible = were[i]));
            }
            const old = chapterGroups[from];
            if (old && from !== "contact") old.visible = false;
            const way = smooth(transition.elapsed / Math.max(1e-3, transition.duration));
            // Skills brings its own fade, and lays its picture over this one.
            kept.show(to === "skills" ? 1 : 1 - way, to === "skills" ? 9 : 9500);
        } else {
            if (run.faded) {
                run.faded = "";
                kept.free();
            }
            kept.show(run.direct && !changing ? 1 - smooth(contactMotion.entrance / CONTACT_SCENE.entrance.fade) : 0, 9500);
        }
        if (group) for (const o of group.children) if (o.name === "contact-world") o.visible = to === "contact";
        if (to !== "contact") {
            // The change is over, but React takes the leaving chapter out only after this frame.
            if (!changing) kept.mesh.visible = false;
            return;
        }
        if (!rig) return;
        const { width, height } = state.size;
        const layout = projectsLayout(width, height);
        const dt = Math.min(delta, PROJECTS_SCENE.maxStep);
        const M = contactMotion;
        if (!changing || journey) for (const [id, g] of Object.entries(chapterGroups)) if (id !== "contact" && g) g.visible = false;
        M.entrance = M.entrance < 0 ? 0 : M.entrance + dt;
        const t = journey ? transition.elapsed : null;
        const moving = !M.frozen && !reducedMotion;
        if (moving) {
            M.t += dt;
            projectsMotion.t += dt;
        }
        if (!useContact.getState().entered && (t !== null ? t >= J.interface : M.entrance >= CONTACT_SCENE.entrance.interface)) useContact.setState({ entered: true });

        const time = reducedMotion ? 30 : 30 + projectsMotion.t;
        const frame = contactAt(t, layout, time);
        now.layout = layout;
        now.frame = frame;
        // The picture gives way behind Projects' words until they have gone, then behind Contact's.
        const early = t !== null && t < J.release[1];
        const calm = early ? 1 - partOf(t!, J.release) : t !== null ? partOf(t, J.calm) : 1;
        rig.draw(gl, {
            ...RESTING,
            layout,
            dpr: gl.getPixelRatio(),
            time,
            touch: stepTouch(layout, width, height, dt, moving),
            alpha: 1,
            calm,
            quiet: early ? projectsDom.quiet : contactDom.quiet,
            dt,
            ...frame,
        });
    }, -41);

    return (
        <>
            <group name="contact-world">
                {screen && <primitive object={screen} />}
                {rig && (
                    <>
                        <CursorRig />
                        <Lights />
                        <SceneBoundary fallback={<NoTraveller />}>
                            <Suspense fallback={null}>
                                <Traveller now={now} />
                            </Suspense>
                        </SceneBoundary>
                    </>
                )}
            </group>
            <primitive object={kept.mesh} />
        </>
    );
}

declare global {
    interface Window {
        /** Review and development builds only: the chapter's state for the checks. */
        __contact?: { motion: typeof contactMotion; prepare: typeof contactPrepareReport; state: typeof useContact; now: Now; pose: typeof POSE };
    }
}
