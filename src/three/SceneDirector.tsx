"use client";

import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { chapterById, DESIGN_ASPECT, isChapterReady, type ChapterId } from "@/config/chapters";
import { skillsPreview } from "@/config/skills";
import { holdChapterStart, pointer, releaseChapterStart, stats, transition, useExperience } from "@/state/experience";
import { markSceneCommitted } from "@/state/loadProgress";
import { CHAPTER_READY_WAIT, chapterGroups, chapterReady, isChapterInPlace } from "./chapterGroups";
import { CHAPTER_PREPARE, CHAPTER_SCENES } from "./chapterScenes";
import { SceneBoundary } from "./SceneBoundary";
import { chaptersVisible, reportOpeningFailure } from "./scenes/opening/timeline";

/** Phase 3B: the opening's 3D layer, loaded on its own so it never delays Arrival. */
const OpeningScene = lazy(() => import("./scenes/opening/OpeningScene"));

/** Keeps the reference's horizontal framing on screens narrower than 16:9. */
function fitFov(fov: number, aspect: number) {
  if (aspect >= DESIGN_ASPECT) return fov;
  const half = Math.tan(THREE.MathUtils.degToRad(fov) / 2) * (DESIGN_ASPECT / aspect);
  return Math.min(THREE.MathUtils.radToDeg(Math.atan(half)) * 2, 75);
}

/** Phase 4: the longest step the transition clock takes in one frame, so a stalled or hidden tab resumes from the same frame. */
const TRANSITION_MAX_STEP = 1 / 30;

/** The director's ease (the Phase 1 tween's power2.inOut). */
function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Phase 4: each mounted chapter in its own group, so a chapter transition can show or hide the outgoing world as a whole. */
function ChapterGroup({ id, children }: { id: ChapterId; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const group = ref.current;
    if (!group) return;
    chapterGroups[id] = group;
    return () => {
      if (chapterGroups[id] === group) delete chapterGroups[id];
      // Phase 4: a chapter now unmounts when the visitor leaves it. Skinned meshes each hold a skeleton whose bone texture is not freed
      // with the mesh, so a chapter rebuilt on every return would leave one texture per skeleton behind (84 for the astronaut). This runs
      // before the chapter's objects are removed, and only frees GPU data three rebuilds on demand, so the chapter's own code is untouched.
      const skeletons = new Set<THREE.Skeleton>();
      group.traverse((o) => {
        if ((o as THREE.SkinnedMesh).isSkinnedMesh) skeletons.add((o as THREE.SkinnedMesh).skeleton);
      });
      skeletons.forEach((s) => s.dispose());
    };
  }, [id]);
  return (
      <group ref={ref} name={`chapter-${id}`}>
        {children}
      </group>
  );
}

/** Phase 3: a chapter scene failed (an essential file, or an error while building it). Renders nothing, as before, and tells the store. */
function SceneFailed() {
  useEffect(() => {
    useExperience.getState().reportSceneFailure();
  }, []);
  return null;
}

/** Phase 3: committed together with the chapter scene, once its Suspense has resolved, so the loading measurement knows it is in. */
function Committed({ id }: { id: ChapterId }) {
  useLayoutEffect(() => {
    markSceneCommitted(id);
    // Phase 4: the transition into this chapter may start (SceneDirector's clock waits for it).
    chapterReady[id] = true;
    return () => {
      delete chapterReady[id];
    };
  }, [id]);
  return null;
}

/** Phase 3B: the opening could not be built. The opening continues without its 3D layer (the visitor is not left on a black screen). */
function OpeningFailed() {
  useEffect(() => reportOpeningFailure(), []);
  return null;
}

/**
 * Phase 3B: mounts the opening's 3D layer while the opening is not done, and unmounts it at the end (which frees its GPU memory). It reads
 * the store's phase itself, so the director and the chapter scenes do not re-render when the phase changes.
 */
function OpeningLayer() {
  const intro = useExperience((s) => s.intro);
  if (intro === "done") return null;
  return (
      <SceneBoundary fallback={<OpeningFailed />}>
        <Suspense fallback={null}>
          <OpeningScene />
        </Suspense>
      </SceneBoundary>
  );
}

/**
 * Phase 4C perf: the preparers of the chapters that can be reached (CHAPTER_PREPARE), mounted once the opening is done and kept for the
 * session. Until a chapter's preparer has finished, a transition into it waits (state/experience.ts holdChapterStart). The hold is taken
 * here, with the 3D view, so a page without WebGL never waits; if a preparer cannot load, the chapter is released and opens as before.
 */
function PrepareLayer() {
  const intro = useExperience((s) => s.intro);
  // The Skills review preview starts on Skills, so only Skills is prepared there: About's preparation would compete with what is reviewed.
  const ids = useMemo(() => (Object.keys(CHAPTER_PREPARE) as ChapterId[]).filter((id) => isChapterReady(id) && (!skillsPreview() || id === "skills")), []);
  useLayoutEffect(() => {
    ids.forEach(holdChapterStart);
    return () => ids.forEach(releaseChapterStart);
  }, [ids]);
  if (intro !== "done") return null;
  return (
      <>
        {ids.map((id) => {
          const Prepare = CHAPTER_PREPARE[id]!;
          return (
              <SceneBoundary key={id} fallback={<PrepareFailed id={id} />}>
                <Suspense fallback={null}>
                  <Prepare />
                </Suspense>
              </SceneBoundary>
          );
        })}
      </>
  );
}

function PrepareFailed({ id }: { id: ChapterId }) {
  useEffect(() => releaseChapterStart(id), [id]);
  return null;
}

/** The only code allowed to drive the camera, background and transitions. */
export function SceneDirector() {
  const from = useExperience((s) => s.from);
  const to = useExperience((s) => s.to);
  const debug = useExperience((s) => s.debug);
  const lookAt = useRef(new THREE.Vector3(...chapterById.arrival.camera.target));
  const chapters = useRef<THREE.Group>(null);
  const tmp = useMemo(
      () => ({ position: new THREE.Vector3(), target: new THREE.Vector3(), next: new THREE.Vector3(), color: new THREE.Color() }),
      [],
  );

  // Phase 4: the transition runs on rendered frames (not on a timer), each step capped, so every chapter layer and the About panel read
  // the same clock and a hidden tab simply pauses it. The store sets `duration` when a transition starts; this advances it and settles.
  const settled = useRef("");
  const waiting = useRef({ key: "", waited: 0 });
  useFrame((_, delta) => {
    const { from: a, to: b, settle } = useExperience.getState();
    if (a === b) {
      transition.progress = 1;
      settled.current = "";
      return;
    }
    const key = `${a}>${b}`;
    if (settled.current === key) return;
    // The clock starts once the incoming chapter's world is in place (its files decoded), or after CHAPTER_READY_WAIT seconds anyway.
    const w = waiting.current;
    if (w.key !== key) {
      w.key = key;
      w.waited = 0;
    }
    if (transition.elapsed === 0 && transition.duration > 0 && !isChapterInPlace(b) && w.waited < CHAPTER_READY_WAIT) {
      w.waited += Math.min(delta, TRANSITION_MAX_STEP);
      return;
    }
    // Phase 4C: the step is hurried by a skip, and while a score plays the clock follows the audio (transition.follow).
    const step = Math.min(delta, TRANSITION_MAX_STEP) * transition.rush;
    const next = transition.follow ? transition.follow(transition.elapsed, step) : transition.elapsed + step;
    transition.elapsed = Math.max(transition.elapsed, Math.min(transition.duration, next));
    const linear = transition.duration > 0 ? Math.min(1, transition.elapsed / transition.duration) : 1;
    transition.progress = easeInOut(linear);
    if (linear >= 1) {
      settled.current = key;
      settle();
    }
  }, -101);

  useFrame((state, delta) => {
    const a = chapterById[from];
    const b = chapterById[to];
    const p = transition.progress;
    const { reducedMotion } = useExperience.getState();
    const camera = state.camera as THREE.PerspectiveCamera;
    const damping = reducedMotion ? 1 : 1 - Math.exp(-delta * 5);

    tmp.position.set(...a.camera.position).lerp(tmp.next.set(...b.camera.position), p);
    tmp.target.set(...a.camera.target).lerp(tmp.next.set(...b.camera.target), p);
    if (!reducedMotion) {
      tmp.position.x += pointer.x * 0.12;
      tmp.position.y += pointer.y * 0.08;
    }
    camera.position.lerp(tmp.position, damping);
    lookAt.current.lerp(tmp.target, damping);
    camera.lookAt(lookAt.current);

    const fov = fitFov(THREE.MathUtils.lerp(a.camera.fov, b.camera.fov, p), state.size.width / state.size.height);
    if (Math.abs(camera.fov - fov) > 0.001) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, fov, damping);
      camera.updateProjectionMatrix();
    }

    if (state.scene.background instanceof THREE.Color) {
      state.scene.background.set(a.background).lerp(tmp.color.set(b.background), p);
    }

    // Phase 3B: the opening decides when the chapter scenes are drawn (hidden while the cinematic fills the screen, never otherwise).
    if (chapters.current) chapters.current.visible = chaptersVisible();

    if (delta > 0) stats.fps = THREE.MathUtils.lerp(stats.fps, 1 / delta, 0.1);
    stats.calls = state.gl.info.render.calls;
    stats.triangles = state.gl.info.render.triangles;
  });

  const mounted = from === to ? [to] : [from, to];

  return (
      <>
        <color attach="background" args={[chapterById.arrival.background]} />
        <group ref={chapters} name="chapters">
          {mounted.map((id) => {
            const Scene = CHAPTER_SCENES[id];
            return Scene ? (
                <ChapterGroup key={id} id={id}>
                  <SceneBoundary fallback={<SceneFailed />}>
                    <Suspense fallback={null}>
                      <Scene />
                      <Committed id={id} />
                    </Suspense>
                  </SceneBoundary>
                </ChapterGroup>
            ) : null;
          })}
        </group>
        <OpeningLayer />
        <PrepareLayer />
        {/* Development-only calibration object (press D) to confirm rendering and camera moves. */}
        {debug && (
            <group>
              <mesh position={[0, 1.5, 0]}>
                <icosahedronGeometry args={[2, 1]} />
                <meshBasicMaterial color="#ff8a2a" wireframe />
              </mesh>
              <axesHelper args={[5]} />
            </group>
        )}
      </>
  );
}
