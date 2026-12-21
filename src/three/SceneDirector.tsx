"use client";

import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import gsap from "gsap";
import * as THREE from "three";
import { chapterById, DESIGN_ASPECT } from "@/config/chapters";
import { pointer, stats, transition, useExperience } from "@/state/experience";
import { markSceneCommitted } from "@/state/loadProgress";
import { CHAPTER_SCENES } from "./chapterScenes";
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

/** Phase 3: a chapter scene failed (an essential file, or an error while building it). Renders nothing, as before, and tells the store. */
function SceneFailed() {
  useEffect(() => {
    useExperience.getState().reportSceneFailure();
  }, []);
  return null;
}

/** Phase 3: committed together with the chapter scene, once its Suspense has resolved, so the loading measurement knows it is in. */
function Committed({ id }: { id: string }) {
  useLayoutEffect(() => markSceneCommitted(id), [id]);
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

  useEffect(() => {
    if (from === to) {
      transition.progress = 1;
      return;
    }
    const tween = gsap.fromTo(
        transition,
        { progress: 0 },
        { progress: 1, duration: 1.6, ease: "power2.inOut", onComplete: useExperience.getState().settle },
    );
    return () => {
      tween.kill();
    };
  }, [from, to]);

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
                <SceneBoundary key={id} fallback={<SceneFailed />}>
                  <Suspense fallback={null}>
                    <Scene />
                    <Committed id={id} />
                  </Suspense>
                </SceneBoundary>
            ) : null;
          })}
        </group>
        <OpeningLayer />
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
