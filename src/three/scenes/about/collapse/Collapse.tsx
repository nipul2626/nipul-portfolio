"use client";

import { useEffect, useMemo, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ABOUT_PLANET, ENVIRONMENT } from "@/config/about";
import { ABOUT_TO_SKILLS, orbitalTime, pullAt, smoothPart } from "@/config/aboutToSkills";
import { PXU } from "@/config/arrival";
import { SKILLS } from "@/config/skills";
import { transition, useExperience, type Quality } from "@/state/experience";
import { chapterGroups } from "@/three/chapterGroups";
import { framing } from "@/three/scenes/arrival/interaction";
import { skillsLayout } from "@/three/scenes/skills/layout";
import { claimSingularity, offerSingularity, releaseSingularity, singularity } from "@/three/shared/singularity/singularity";
import { groundCollapse } from "../env/Ground";
import { planetGradeUniforms } from "../env/planetGrade";
import { planetView } from "../env/AboutPlanet";
import { preparedRidges } from "../env/ridges";
import { nebulaView } from "../nebula/Nebula";
import { phoneStory } from "../phoneStory";
import { useAboutQuality } from "../quality";
import { collapseUniforms, drawnUniforms, particleUniforms, SLOT_BASE, windowOf } from "./dissolve";
import { MATTER_MATERIALS, preparedCloudMatter, preparedPieces, preparedPlanetMatter, preparedRidgeMatter, preparedRockMatter } from "./matter";

const C = ABOUT_TO_SKILLS;
const OWNER = "about";

/** About is falling into Skills' hole now (the full transformation, not reduced motion's cross-fade). */
export function aboutFalls(s = useExperience.getState()) {
    return s.from === "about" && s.to === "skills" && !s.reducedMotion;
}

interface Matter {
    group: THREE.Group;
    materials: Record<string, THREE.ShaderMaterial>;
    rig: unknown;
}

/** The matter of the layers that have a surface of their own. The buffers come from the session cache; here are only their materials. */
function build(quality: Quality): Matter {
    const g = groundCollapse;
    const U = g.uniforms!;
    const rig = nebulaView.rig;
    const materials: Matter["materials"] = {};
    const group = new THREE.Group();
    group.name = "about-matter";
    group.visible = false;
    const add = (name: string, geometry: THREE.BufferGeometry, spec: THREE.ShaderMaterialParameters, order: number, uniforms: Record<string, THREE.IUniform>) => {
        const m = new THREE.ShaderMaterial({
            ...spec,
            uniforms: { ...particleUniforms, uStory: { value: new THREE.Vector3() }, uPx: { value: 1 }, uShare: { value: C.orbit.share }, ...uniforms },
        });
        materials[name] = m;
        const p = new THREE.Points(geometry, m);
        p.name = `about-matter-${name}`;
        p.frustumCulled = false;
        p.renderOrder = order;
        group.add(p);
    };
    const ground = (rock: boolean) => ({
        tDiff: U.tDiff, tNor: U.tNor, tArm: U.tArm, tTerr: U.tTerr, uTerrRect: U.uTerrRect, uTerrSize: U.uTerrSize, uTerrK: U.uTerrK, uTexScale: U.uTexScale,
        uTime: U.uTime, uCrackPeriod: U.uCrackPeriod, uPxu: { value: PXU }, uHaze: { value: rock ? 0.05 : 0.3 }, uRock: { value: rock ? 1 : 0 }, uCrackK: { value: rock ? 0.4 : 1 },
    });
    add("ridges", preparedRidgeMatter(preparedRidges(quality), quality), MATTER_MATERIALS.ridges, 30, { ...ground(false), uWins: { value: (["distant", "mid", "near"] as const).map(windowOf) } });
    if (g.rocks.length) {
        const rocks = g.rocks.slice(0, 4);
        add("rocks", preparedRockMatter(rocks.map((r) => r.mesh.geometry)), MATTER_MATERIALS.rocks, 30, {
            ...ground(true),
            uRockM: { value: Array.from({ length: 4 }, (_, i) => rocks[i]?.mesh.matrixWorld ?? new THREE.Matrix4()) },
            uRockWin: { value: Array.from({ length: 4 }, (_, i) => windowOf(rocks[i]?.hero ? "hero" : "asteroids")) },
        });
    }
    const A = ABOUT_PLANET.about;
    const globe = () => ({
        uPTex: { value: planetView.texture }, uQuad: { value: planetView.quad }, uUvMax: { value: planetView.uvMax }, uWin: { value: windowOf("planet") },
        uAP: { value: new THREE.Vector3(A.x, A.y, A.r) }, ...planetGradeUniforms,
    });
    add("planet", preparedPlanetMatter(quality), MATTER_MATERIALS.planet, 30, globe());
    add("pieces", preparedPieces(), MATTER_MATERIALS.pieces, 29, globe());
    if (rig) {
        const E = ENVIRONMENT.area;
        for (const near of [false, true]) {
            add(near ? "near-clouds" : "far-clouds", preparedCloudMatter(quality), MATTER_MATERIALS.clouds, 30, {
                ...drawnUniforms,
                uCloud: { value: (near ? rig.near : rig.far).texture },
                uLight: { value: rig.light.texture },
                uBloom: { value: rig.bloom },
                uRect: { value: rig.rect },
                uArea: { value: new THREE.Vector4(E.x, E.y, E.width, E.height) },
                uWin: { value: windowOf(near ? "nearClouds" : "farClouds") },
                uLD: { value: near ? ENVIRONMENT.depth.nearNebula : ENVIRONMENT.depth.farNebula },
                uNear: { value: near ? 1 : 0 },
                uExposure: { value: ENVIRONMENT.exposure },
                uBloomK: { value: ENVIRONMENT.bloom },
                uBase: { value: near ? SLOT_BASE.nearClouds : SLOT_BASE.farClouds },
            });
        }
    }
    return { group, materials, rig };
}

/**
 * 4B-5, S5: About becomes the black hole (config/aboutToSkills.ts has the whole course). It runs on the transition's clock and is the one
 * place that writes what the fall is doing now: the surfaces' and the matter's shared uniforms, the world's small push toward the hole, and
 * the shared singularity while About owns it: a shadow that grows once matter has met, the disc's light, its tilt, the ring. Skills' own
 * picture draws that state from the start (there is only one black hole), and takes the singularity over once it is offered.
 *
 * The visitor may leave About at any moment of its rest, so everything here waits ready: the buffers and programs are prepared with
 * About's (prepare/AboutPrepare.tsx).
 */
export function Collapse() {
    const gl = useThree((s) => s.gl);
    const quality = useAboutQuality();
    const [matter, setMatter] = useState<Matter | null>(null);
    const run = useMemo(() => ({ falling: false, surfaces: [] as { object: THREE.Object3D; end: number }[], dir: new THREE.Vector3() }), []);

    useEffect(
        () => () => {
            if (matter) Object.values(matter.materials).forEach((m) => m.dispose());
        },
        [matter],
    );

    // The singularity is About's from the very moment Skills is asked for, before Skills' scene exists.
    useEffect(
        () =>
            useExperience.subscribe((s, before) => {
                if (!aboutFalls(s) || aboutFalls(before)) return;
                if (!claimSingularity(OWNER)) return;
                const H = SKILLS.hole;
                Object.assign(singularity.state, { x: H.x, y: H.y, depth: H.depth, shadowFinal: H.shadow, lens: H.lens, roll: H.roll, inc: C.tilt.from, shadow: 0, ring: 0, disc: 0, tau: 0, intensity: 1 });
            }),
        [],
    );

    const rest = useMemo(
        () => () => {
            run.falling = false;
            collapseUniforms.uCT.value = -1;
            collapseUniforms.uDolly.value.set(0, 0, 0);
            chapterGroups.about?.position.set(0, 0, 0);
            for (const s of run.surfaces) s.object.visible = true;
            run.surfaces = [];
            releaseSingularity(OWNER);
        },
        [run],
    );
    useEffect(() => rest, [rest]);

    useFrame((state) => {
        const about = chapterGroups.about;
        if (!aboutFalls()) {
            if (run.falling) {
                rest();
                if (matter) matter.group.visible = false;
            }
            // The layers are in place: dress their matter (again, if the nebula was rebuilt for another tier).
            if (groundCollapse.uniforms && planetView.texture && nebulaView.rig && (!matter || matter.rig !== nebulaView.rig)) setMatter(build(quality));
            return;
        }
        if (!about) return;
        const t = transition.elapsed;
        if (!run.falling) {
            run.falling = true;
            about.traverse((o) => {
                const u = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms;
                // Surfaces only: a population of points turns into matter in place.
                if (u?.uWin && !u.uStory) run.surfaces.push({ object: o, end: (u.uWin.value as THREE.Vector2).y });
            });
        }

        // The hole's course, as long as it is About's.
        const H = SKILLS.hole;
        const st = singularity.state;
        if (singularity.owner === OWNER) {
            const grown = smoothPart(t, C.shadow);
            st.shadow = H.shadow * Math.pow(grown, 1.25);
            st.disc = smoothPart(t, C.disc);
            st.ring = smoothPart(t, C.ring);
            st.inc = C.tilt.from + (H.inc - C.tilt.from) * smoothPart(t, C.tilt.at);
            st.tau = orbitalTime(t);
            if (t >= C.offer) offerSingularity(OWNER);
        }

        // Where Skills' composition puts the hole, in About's design px (the same place on a wide screen, not on a phone).
        const { width, height } = state.size;
        const L = skillsLayout(width, height);
        const k = (L.s * framing.hd) / Math.max(1, height);
        const x = framing.cx + (L.hx / Math.max(1, width) - 0.5) * framing.wd;
        const y = framing.cy + (L.hy / Math.max(1, height) - 0.5) * framing.hd;
        const P = particleUniforms;
        collapseUniforms.uCT.value = t;
        collapseUniforms.uCHole.value.set(x, y, H.depth);
        P.uHole.value.set(x, y, H.depth);
        P.uShadowF.value = H.shadow * k;
        P.uShadowR.value = st.shadow * k;
        P.uInc.value = st.inc;
        P.uRoll.value = st.roll;
        P.uLensK.value = st.lens;
        P.uTau.value = st.tau;
        P.uDiscR.value.set(C.orbit.inner, C.orbit.outer, C.orbit.wide + (1 - C.orbit.wide) * smoothPart(t, C.orbit.settle));
        P.uFall.value.w = C.fall.gather * smoothPart(t, C.streams);
        P.uPlane.value = smoothPart(t, C.plane);
        P.uShow.value = 1 - smoothPart(t, C.orbit.handOver);
        const pull = pullAt(t);
        drawnUniforms.uDrawn.value.set(C.nebula.reach * Math.pow(t / C.windows.farClouds[1], C.nebula.power), C.nebula.wind);

        // The world is carried toward the hole along the ray through it; the camera and the hole never move.
        const at = 1 + (C.push - 1) * pull;
        const hx = (x - 688) * PXU;
        const hy = -(y - 384) * PXU;
        const shift = collapseUniforms.uDolly.value.copy(run.dir.set(hx, hy, -1)).multiplyScalar(-H.depth * (1 - 1 / at));
        about.position.copy(shift);

        // Surfaces that have come apart entirely are not drawn any more.
        for (const s of run.surfaces) s.object.visible = t <= s.end + 0.05;
        if (!matter) return;
        const G = matter.group;
        G.visible = t < C.orbit.handOver[1] + 0.1;
        const px = (height * gl.getPixelRatio()) / framing.hd;
        for (const m of Object.values(matter.materials)) m.uniforms.uPx.value = px;
        const bloom = nebulaView.rig?.bloom;
        for (const name of ["far-clouds", "near-clouds"]) if (matter.materials[name] && bloom) matter.materials[name].uniforms.uBloom.value = bloom;
        // On phones the ridges stand a little higher at the end of the content (phoneStory.tsx): their matter leaves from there.
        const rise = phoneStory.floor * PXU * ENVIRONMENT.depth.mid;
        for (const name of ["ridges", "rocks"]) {
            const o = G.getObjectByName(`about-matter-${name}`);
            if (!o) continue;
            o.position.y = rise;
            (matter.materials[name].uniforms.uStory.value as THREE.Vector3).y = rise;
        }
    }, -45);

    return matter ? <primitive object={matter.group} /> : null;
}
