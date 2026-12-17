"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import gsap from "gsap";
import * as THREE from "three";
import { chapterById, DESIGN_ASPECT } from "@/config/chapters";
import { pointer, stats, transition, useExperience } from "@/state/experience";
import { CHAPTER_SCENES } from "./chapterScenes";
import { SceneBoundary } from "./SceneBoundary";

/** Keeps the reference's horizontal framing on screens narrower than 16:9. */
function fitFov(fov: number, aspect: number) {
  if (aspect >= DESIGN_ASPECT) return fov;
  const half = Math.tan(THREE.MathUtils.degToRad(fov) / 2) * (DESIGN_ASPECT / aspect);
  return Math.min(THREE.MathUtils.radToDeg(Math.atan(half)) * 2, 75);
}

/** The only code allowed to drive the camera, background and transitions. */
export function SceneDirector() {
  const from = useExperience((s) => s.from);
  const to = useExperience((s) => s.to);
  const debug = useExperience((s) => s.debug);
  const lookAt = useRef(new THREE.Vector3(...chapterById.arrival.camera.target));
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

    if (delta > 0) stats.fps = THREE.MathUtils.lerp(stats.fps, 1 / delta, 0.1);
    stats.calls = state.gl.info.render.calls;
    stats.triangles = state.gl.info.render.triangles;
  });

  const mounted = from === to ? [to] : [from, to];

  return (
    <>
      <color attach="background" args={[chapterById.arrival.background]} />
      {mounted.map((id) => {
        const Scene = CHAPTER_SCENES[id];
        return Scene ? (
          <SceneBoundary key={id} fallback={null}>
            <Suspense fallback={null}>
              <Scene />
            </Suspense>
          </SceneBoundary>
        ) : null;
      })}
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
