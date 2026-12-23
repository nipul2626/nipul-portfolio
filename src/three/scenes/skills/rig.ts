import * as THREE from "three";
import { ORBITS, SKILLS } from "@/config/skills";
import { CATEGORIES } from "@/config/skillsData";
import type { Quality } from "@/state/experience";
import { createWeaveTarget, WEAVE_MATERIAL } from "@/three/shared/singularity/accretion";
import { lensTable, releaseLensTable, SHADOW_RS } from "@/three/shared/singularity/lensing";
import { SKILLS_TO_PROJECTS as J } from "@/config/skillsToProjects";
import { singularity } from "@/three/shared/singularity/singularity";
import { iconAtlas, labelAtlas, labelShare } from "./atlas";
import { BODIES_MATERIAL, buildBodies, writeBodies, writeGone } from "./bodies";
import type { Departure } from "./departure";
import { buildLabels, LABELS_MATERIAL, writeLabels } from "./labels";
import type { SkillsLayout } from "./layout";
import { buildBodyGrains, Leaving, LEAVING_MATERIAL } from "./leaving";
import { COUNT, orbits } from "./orbits";
import { buildPoints, GUIDES, POINTS_MATERIAL } from "./points";
import { buildRocks, placeRocks, ROCKS_MATERIAL } from "./rocks";
import { DOWN_MATERIAL, FIELD_MATERIAL, FINISH_MATERIAL, MAIN_MATERIAL, UP_MATERIAL } from "./shaders";
import { buildLanes, buildStreams, LANES_MATERIAL, STREAMS_MATERIAL } from "./streams";

/**
 * Skills: the chapter's picture as one object. It owns every program, buffer and texture of the world, draws the world offscreen in linear
 * light (field, main, glow) and offers one full-screen mesh, `screen`, that shows it on the shared canvas.
 *
 * It lives as long as someone uses it (prepare.ts), not as long as the scene is mounted: going to another chapter and back builds and
 * compiles nothing again. Only the render targets, which are large, come and go with the scene (`resize`, `releaseTargets`).
 */
export interface FrameState {
    layout: SkillsLayout;
    /** Pixel ratio of the canvas. */
    dpr: number;
    time: number;
    /** Entrance weights, 0..1. */
    field: number;
    disc: number;
    ring: number;
    dust: number;
    lanes: number;
    labels: number;
    /** The body the beam goes to, and how much of it there is. */
    beam: { index: number; k: number };
    /** The hovered body and how strongly. */
    hover: { index: number; k: number };
    /** Per category: its label's light. */
    glow: Float32Array;
    /** Share of the picture that is shown (a cross-fade with another chapter). */
    alpha: number;
    /** S5: 1, the picture is all there is; below, what is still behind it shows through everything but the shadow (About falling in). */
    cover: number;
    /** S5: how far the picture has given way behind the words (0..1, a share of each `quiet` strength). */
    calm: number;
    /** The words' places: centre and half size (CSS px), and how much the picture gives way there. */
    quiet: readonly { x: number; y: number; w: number; h: number; k: number }[];
    /** Leaving for Projects (departure.ts); null at any other time. */
    leaving: Departure | null;
}

const LEVELS = 5;
type U = Record<string, THREE.IUniform>;

const target = (w: number, h: number) =>
    new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });

export class SkillsRig {
    /** The mesh that shows the picture (the scene component adds it to the chapter's group). */
    readonly screen: THREE.Mesh;
    readonly materials: THREE.ShaderMaterial[] = [];
    private readonly tri = new THREE.BufferGeometry();
    private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly pass = new THREE.Scene();
    private readonly passMesh: THREE.Mesh;
    private readonly world = new THREE.Scene();
    private readonly weave = createWeaveTarget();
    private readonly icons = iconAtlas();
    private readonly text = labelAtlas();
    private weaveDrawn = false;
    private readonly bodies = buildBodies();
    private readonly labels = buildLabels();
    private readonly rocks: THREE.InstancedBufferGeometry;
    private readonly geometries: THREE.BufferGeometry[];
    private readonly shared: U;
    private readonly m: Record<"weave" | "field" | "main" | "down" | "up" | "finish" | "points" | "streams" | "lanes" | "bodies" | "labels" | "rocks" | "leaving", THREE.ShaderMaterial>;
    private targets: { field: THREE.WebGLRenderTarget; main: THREE.WebGLRenderTarget; down: THREE.WebGLRenderTarget[]; up: THREE.WebGLRenderTarget[] } | null = null;
    private size = { w: 0, h: 0 };
    private rocksFor = "";
    private readonly grains: THREE.Points;
    private readonly wordGrains: THREE.Points;
    private leaving: Leaving | null = null;

    constructor(readonly quality: Quality) {
        this.tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
        this.passMesh = new THREE.Mesh(this.tri);
        this.passMesh.frustumCulled = false;
        this.pass.add(this.passMesh);

        // One set of uniform objects for everything that shares a value.
        this.shared = {
            uView: { value: new THREE.Vector4(0, 0, 1376, 768) },
            uTime: { value: 0 },
            uTau: { value: 0 },
            uShadowR: { value: 0 },
            uInc: { value: 1.3 },
            uRoll: { value: 0 },
            uPx: { value: 1 },
            uWeave: { value: this.weave.texture },
            uLens: { value: lensTable() },
            uDiscIn: { value: 0 },
            uRingIn: { value: 0 },
            uDustIn: { value: 0 },
            uFieldIn: { value: 0 },
            uRs: { value: 30 },
            uGuideA: { value: GUIDES.map((g) => new THREE.Vector4(g[0], g[1], g[2], g[3])) },
            uGuideB: { value: GUIDES.map((g) => new THREE.Vector4(g[4], g[5], g[6], g[7])) },
            uGuideC: { value: GUIDES.map((g) => new THREE.Vector3(g[8], g[9], g[10])) },
            uGuideTurn: { value: new THREE.Vector3(1, 0, 1) },
            uDrain: { value: 0 },
        };
        const S = this.shared;
        const make = (spec: THREE.ShaderMaterialParameters, uniforms: U, name: string) => {
            const m = new THREE.ShaderMaterial({ ...spec, uniforms });
            m.name = `skills-${name}`;
            m.toneMapped = false;
            this.materials.push(m);
            return m;
        };
        this.m = {
            weave: make(WEAVE_MATERIAL, {}, "weave"),
            field: make(FIELD_MATERIAL, { uView: S.uView, uWeave: S.uWeave, uTime: S.uTime, uIn: S.uFieldIn, uShadowR: S.uShadowR }, "field"),
            main: make(
                MAIN_MATERIAL,
                { uView: S.uView, uShadowR: S.uShadowR, uRoll: S.uRoll, uLens: S.uLens, uWeave: S.uWeave, uInc: S.uInc, uTau: S.uTau, uDiscIn: S.uDiscIn, uRingIn: S.uRingIn, uRs: S.uRs, uField: { value: null }, uTime: S.uTime, uIn: S.uFieldIn, uFlare: { value: 0 } },
                "main",
            ),
            down: make(DOWN_MATERIAL, { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } }, "glow-down"),
            up: make(UP_MATERIAL, { uSrc: { value: null }, uBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpread: { value: 1 } }, "glow-up"),
            finish: make(
                FINISH_MATERIAL,
                { uMain: { value: null }, uGlow: { value: null }, uQuiet: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uQuietK: { value: new THREE.Vector3() }, uExposure: { value: 1 }, uAlpha: { value: 0 }, uCover: { value: 1 }, uAspect: { value: 1 } },
                "finish",
            ),
            points: make(
                POINTS_MATERIAL,
                {
                    uView: S.uView, uGuideA: S.uGuideA, uGuideB: S.uGuideB, uGuideC: S.uGuideC, uGuideTurn: S.uGuideTurn, uTime: S.uTime, uTau: S.uTau, uInc: S.uInc, uRoll: S.uRoll,
                    uShadowR: S.uShadowR, uPx: S.uPx, uDiscIn: S.uDiscIn, uRingIn: S.uRingIn, uDustIn: S.uDustIn, uFieldIn: S.uFieldIn,
                    uDrain: S.uDrain, uOrbit: { value: new THREE.Vector4() }, uHover: { value: new THREE.Vector4(0, 0, 1, 0) }, uSelect: { value: new THREE.Vector4(1, 0, 1, 0) },
                },
                "points",
            ),
            streams: make(STREAMS_MATERIAL, { uView: S.uView, uGuideA: S.uGuideA, uGuideB: S.uGuideB, uGuideC: S.uGuideC, uGuideTurn: S.uGuideTurn, uWeave: S.uWeave, uTime: S.uTime, uIn: S.uFieldIn, uDrain: S.uDrain }, "streams"),
            lanes: make(LANES_MATERIAL, { uView: S.uView, uPx: S.uPx, uTime: S.uTime, uIn: { value: 0 }, uLane: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uGap: { value: CATEGORIES.map(() => new THREE.Vector3()) } }, "lanes"),
            bodies: make(BODIES_MATERIAL, { uView: S.uView, uPx: S.uPx, uTime: S.uTime, uIcons: { value: this.icons }, uWeave: S.uWeave, uNamed: { value: 1 } }, "bodies"),
            labels: make(LABELS_MATERIAL, { uView: S.uView, uText: { value: this.text }, uShare: { value: labelShare }, uGone: { value: new Float32Array(CATEGORIES.length) } }, "labels"),
            rocks: make(ROCKS_MATERIAL, { uView: S.uView, uTime: S.uTime, uIn: S.uFieldIn }, "rocks"),
            leaving: make(
                LEAVING_MATERIAL,
                { uView: S.uView, uWeave: S.uWeave, uShadowR: S.uShadowR, uInc: S.uInc, uRoll: S.uRoll, uPx: S.uPx, uClock: { value: 0 }, uFall: { value: new THREE.Vector3(J.fall.early, J.fall.late, J.fall.wind) }, uBody: { value: Array.from({ length: COUNT }, () => new THREE.Vector4(0, 0, 1, 1e6)) } },
                "leaving",
            ),
        };

        this.rocks = buildRocks(SKILLS.rocks[quality]);
        const points = buildPoints(quality);
        const streams = buildStreams();
        const lanes = buildLanes();
        const grains = buildBodyGrains(quality, this.icons);
        const none = new THREE.BufferGeometry();
        this.geometries = [this.tri, this.bodies, this.labels, this.rocks, points, streams, lanes, grains, none];
        // Back to front: the streams, the rocks, the orbits' lines, every free particle, the bodies, the labels.
        const add = (o: THREE.Object3D, order: number) => {
            o.frustumCulled = false;
            o.renderOrder = order;
            o.matrixAutoUpdate = false;
            this.world.add(o);
        };
        const back = new THREE.Mesh(this.tri, this.m.main);
        add(back, 0);
        add(new THREE.Mesh(streams, this.m.streams), 1);
        add(new THREE.Mesh(this.rocks, this.m.rocks), 2);
        add(new THREE.Mesh(lanes, this.m.lanes), 3);
        add(new THREE.Points(points, this.m.points), 4);
        add(new THREE.Mesh(this.bodies, this.m.bodies), 5);
        add(new THREE.Mesh(this.labels, this.m.labels), 6);
        // Leaving for Projects: what the technologies and the words become. Not drawn at any other time.
        this.grains = new THREE.Points(grains, this.m.leaving);
        this.wordGrains = new THREE.Points(none, this.m.leaving);
        for (const p of [this.grains, this.wordGrains]) {
            p.visible = false;
            add(p, 7);
        }

        this.screen = new THREE.Mesh(this.tri, this.m.finish);
        this.screen.name = "skills-picture";
        this.screen.frustumCulled = false;
        this.screen.renderOrder = 10;
        this.screen.raycast = () => {};
    }

    /** Compiles every program as it is drawn, off the page's thread where the browser can. Resolves when all are ready. */
    async compile(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
        const rt = target(1, 1);
        const root = new THREE.Group();
        for (const k of ["weave", "field", "down", "up"] as const) {
            const mesh = new THREE.Mesh(this.tri, this.m[k]);
            mesh.frustumCulled = false;
            root.add(mesh);
        }
        const show = new THREE.Mesh(this.tri, this.m.finish);
        const previous = gl.getRenderTarget();
        const wait: Promise<unknown>[] = [];
        try {
            gl.setRenderTarget(rt);
            wait.push(gl.compileAsync(this.world, this.camera), gl.compileAsync(root, this.camera, new THREE.Scene()));
            gl.setRenderTarget(previous);
            // three.js keys a program by the lights in view: with another chapter's lights still there, and alone.
            wait.push(gl.compileAsync(show, camera, scene), gl.compileAsync(show, camera, new THREE.Scene()));
        } finally {
            gl.setRenderTarget(previous);
        }
        await Promise.all(wait);
        rt.dispose();
    }

    private resize(w: number, h: number) {
        if (this.targets && this.size.w === w && this.size.h === h) return;
        this.releaseTargets();
        this.size = { w, h };
        const f = SKILLS.fieldScale[this.quality];
        const down: THREE.WebGLRenderTarget[] = [];
        const up: THREE.WebGLRenderTarget[] = [];
        for (let i = 1; i <= LEVELS; i++) {
            const W = Math.max(2, Math.round(w / 2 ** i));
            const H = Math.max(2, Math.round(h / 2 ** i));
            down.push(target(W, H));
            if (i < LEVELS) up.push(target(W, H));
        }
        this.targets = { field: target(Math.round(w * f), Math.round(h * f)), main: target(w, h), down, up };
    }

    releaseTargets() {
        if (!this.targets) return;
        const { field, main, down, up } = this.targets;
        for (const t of [field, main, ...down, ...up]) t.dispose();
        this.targets = null;
        this.m.finish.uniforms.uMain.value = null;
        this.m.finish.uniforms.uGlow.value = null;
        this.m.main.uniforms.uField.value = null;
    }

    /** One frame: reads the hole from the shared singularity and the bodies from the orbits, and draws the picture. */
    draw(gl: THREE.WebGLRenderer, f: FrameState) {
        const L = f.layout;
        const full = L.w * f.dpr * L.h * f.dpr;
        const cut = Math.min(1, Math.sqrt(SKILLS.maxPixels[this.quality] / Math.max(1, full)));
        this.resize(Math.max(2, Math.round(L.w * f.dpr * cut)), Math.max(2, Math.round(L.h * f.dpr * cut)));
        const T = this.targets!;
        const S = this.shared;
        const hole = singularity.state;

        const wd = L.w / L.s;
        const hd = L.h / L.s;
        (S.uView.value as THREE.Vector4).set((L.w / 2 - L.hx) / L.s, (L.h / 2 - L.hy) / L.s, wd, hd);
        const px = this.size.h / hd;
        S.uPx.value = px;
        this.leave(gl, f);
        S.uTime.value = f.time;
        S.uTau.value = hole.tau;
        S.uShadowR.value = hole.shadow;
        S.uInc.value = hole.inc;
        S.uRoll.value = hole.roll;
        S.uRs.value = (hole.shadow / SHADOW_RS) * px;
        S.uDiscIn.value = f.disc;
        S.uRingIn.value = f.ring;
        S.uDustIn.value = f.dust;
        S.uFieldIn.value = f.field;
        const stacked = L.mode === "stacked";
        // On a portrait screen the streams stand on end, so they fill its height.
        (S.uGuideTurn.value as THREE.Vector3).set(stacked ? 0 : 1, stacked ? 1 : 0, stacked ? 1.12 : 1);

        const O = ORBITS[L.mode];
        (this.m.points.uniforms.uOrbit.value as THREE.Vector4).set(O.main.rx, O.main.ry, O.main.roll, orbits.turn);
        const B = orbits.bodies;
        const h = f.hover.index;
        (this.m.points.uniforms.uHover.value as THREE.Vector4).set(h < 0 ? 0 : B.x[h], h < 0 ? 0 : B.y[h], h < 0 ? 1 : Math.max(26, B.r[h]), f.hover.k);
        const b = f.beam.index;
        (this.m.points.uniforms.uSelect.value as THREE.Vector4).set(B.x[b], B.y[b], B.r[b], f.beam.k);
        const lanes = this.m.lanes.uniforms.uLane.value as THREE.Vector4[];
        lanes[0].set(O.main.rx, O.main.ry, O.main.roll, orbits.turn);
        O.lanes.forEach((l, i) => lanes[i + 1].set(l.rx, l.ry, l.roll, (orbits.laneTurn[i] / orbits.tracks.lanes[i].length) * Math.PI * 2));
        // The line gives way where a category label stands on it.
        const gaps = this.m.lanes.uniforms.uGap.value as THREE.Vector3[];
        orbits.tracks.labels.forEach((label, i) => {
            const track = orbits.tracks.lanes[label.lane];
            const at = label.centre + orbits.laneTurn[label.lane];
            const a = track.angleAt(at);
            const b = track.angleAt(at + label.half + 4);
            gaps[i].set(label.lane + 1, a, stacked ? 0 : (b - a + Math.PI * 2) % (Math.PI * 2));
        });
        this.m.lanes.uniforms.uIn.value = f.lanes;
        this.m.bodies.uniforms.uNamed.value = L.named ? 1 : 0;
        writeBodies(this.bodies, f.labels * (f.leaving ? f.leaving.lanes : 1), stacked ? 0.62 : 0.92);
        writeLabels(this.labels, f.glow, stacked ? 0 : f.labels);
        if (this.rocksFor !== L.mode) {
            this.rocksFor = L.mode;
            placeRocks(this.rocks, L.mode);
        }

        const before = gl.getRenderTarget();
        const clear = gl.autoClear;
        gl.autoClear = false;
        if (!this.weaveDrawn) {
            this.weaveDrawn = true;
            this.run(gl, this.m.weave, this.weave);
        }
        this.run(gl, this.m.field, T.field);
        this.m.main.uniforms.uField.value = T.field.texture;
        gl.setRenderTarget(T.main);
        gl.render(this.world, this.camera);
        // Glow: halve five times, then come back up, each level adding its own width.
        let src = T.main;
        T.down.forEach((t, i) => {
            const u = this.m.down.uniforms;
            u.uSrc.value = src.texture;
            (u.uTexel.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
            u.uFirst.value = i === 0 ? 1 : 0;
            this.run(gl, this.m.down, t);
            src = t;
        });
        for (let i = LEVELS - 2; i >= 0; i--) {
            const u = this.m.up.uniforms;
            u.uSrc.value = src.texture;
            u.uBase.value = T.down[i].texture;
            (u.uTexel.value as THREE.Vector2).set(0.5 / src.width, 0.5 / src.height);
            u.uSpread.value = 0.95;
            this.run(gl, this.m.up, T.up[i]);
            src = T.up[i];
        }
        gl.setRenderTarget(before);
        gl.autoClear = clear;

        const F = this.m.finish.uniforms;
        F.uMain.value = T.main.texture;
        F.uGlow.value = src.texture;
        F.uAlpha.value = f.alpha;
        F.uCover.value = f.cover;
        F.uExposure.value = hole.intensity;
        F.uAspect.value = L.w / L.h;
        const q = F.uQuiet.value as THREE.Vector4[];
        const k = F.uQuietK.value as THREE.Vector3;
        q.forEach((v, i) => {
            const r = f.quiet[i];
            if (r) v.set(r.x / L.w, 1 - r.y / L.h, r.w / L.w, r.h / L.h);
            k.setComponent(i, r ? r.k * f.calm : 0);
        });
    }

    private run(gl: THREE.WebGLRenderer, material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) {
        this.passMesh.material = material;
        gl.setRenderTarget(to);
        gl.render(this.pass, this.camera);
    }

    /** The departure for Projects: what is eaten away, and the grains it becomes. At any other time every value is the resting one. */
    private leave(gl: THREE.WebGLRenderer, f: FrameState) {
        const d = f.leaving;
        this.shared.uDrain.value = d ? d.drain : 0;
        this.m.main.uniforms.uFlare.value = d ? d.flare : 0;
        if (!d) {
            this.stay();
            return;
        }
        if (!this.leaving) {
            this.leaving = new Leaving(this.quality, this.text);
            this.m.leaving.uniforms.uBody.value = this.leaving.bodies;
        }
        const L = this.leaving;
        L.step(d.t, gl.domElement, f.layout);
        writeGone(this.bodies, L.gone);
        (this.m.labels.uniforms.uGone.value as Float32Array).set(L.labelGone);
        this.m.leaving.uniforms.uClock.value = d.t;
        const falling = d.t > J.bodies.from && d.t < J.bodies.to + J.bodies.lasts + 4.5;
        this.grains.visible = falling;
        if (L.geometry) this.wordGrains.geometry = L.geometry;
        this.wordGrains.visible = falling && !!L.geometry;
    }

    /** Everything is whole again (the chapter is entered anew, or was never left). */
    stay() {
        if (!this.leaving) return;
        this.leaving.dispose();
        this.leaving = null;
        writeGone(this.bodies, null);
        (this.m.labels.uniforms.uGone.value as Float32Array).fill(0);
        this.grains.visible = false;
        this.wordGrains.visible = false;
        this.wordGrains.geometry = this.geometries[this.geometries.length - 1];
        this.shared.uDrain.value = 0;
        this.m.main.uniforms.uFlare.value = 0;
    }

    /** A lost context took the weave with it. */
    contextLost() {
        this.weaveDrawn = false;
        this.releaseTargets();
    }

    dispose() {
        this.stay();
        this.releaseTargets();
        this.weave.dispose();
        this.icons.dispose();
        this.text.dispose();
        releaseLensTable();
        this.geometries.forEach((g) => g.dispose());
        this.materials.forEach((m) => m.dispose());
    }
}

export const CATEGORY_COUNT = CATEGORIES.length;
