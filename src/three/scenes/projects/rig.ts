import * as THREE from "three";
import { BELT, NEBULA, PROJECTS_SCENE, STAR } from "@/config/projects";
import type { Quality } from "@/state/experience";
import { DOWN_MATERIAL, UP_MATERIAL } from "@/three/scenes/skills/shaders";
import { createWeaveTarget, WEAVE_MATERIAL } from "@/three/shared/singularity/accretion";
import { dropPicture, type ProjectsPictures, type Surface } from "./assets";
import { FINISH_MATERIAL, LAY_MATERIAL } from "./finish";
import type { ProjectsLayout } from "./layout";
import { buildMotes, buildOrbitLines, MOTES_MATERIAL, ORBITS_MATERIAL } from "./motes";
import { PASSAGE_MATERIAL } from "./passage";
import { ASSEMBLE_MATERIAL, MOONS_MATERIAL, PLANET_MATERIAL } from "./planet";
import { RING_MATERIAL, ringProfile } from "./rings";
import { BELT_MATERIAL, beltInstances, CRYSTALS_MATERIAL, crystalShapes, NEAR_MATERIAL, nearInstances, placeNear, rockShape } from "./solids";
import { SKY_MATERIAL } from "./sky";
import { project, type Eye } from "./space";
import { System, WHOLE, type Reveal, type World } from "./system";

/**
 * Projects: the chapter's picture as one object, built the way Skills' is. It owns every program, buffer and texture of the Planetary
 * Archive, draws it offscreen in linear light, and offers one full-screen mesh, `screen`, that shows it on the shared canvas.
 *
 *   sky      nebula, stars and the neutron star
 *   passage  only on the way here from Skills: the walls between the hole and this place
 *   worlds   far to near: ground, clouds and air, each with its ring, then the moons, the orbits' lines and every free grain
 *   solids   asteroids, near rocks and crystals, in their own smoothed picture, laid over the worlds
 *   glow     the light that spills (Skills' own passes)
 *   finish   film response, quiet places behind the words
 *
 * It lives as long as someone uses it (prepare.ts); only the render targets come and go with the scene.
 */
export interface FrameState {
    layout: ProjectsLayout;
    dpr: number;
    time: number;
    eye: Eye;
    /** The nebula: its scale round the star, how far from the star it is lit (design px), its light. */
    nebula: { scale: number; radius: number; light: number };
    /** The star's light, the small stars', and how much the star's halo is stretched by speed (0 none). */
    star: number;
    stars: number;
    belt: { form: number; light: number };
    near: number;
    motes: { wind: number; far: number; near: number; orbits: number };
    reveal: Reveal;
    touch: { x: number; y: number; k: number };
    /** Share of the picture shown, and 1 while it is only added to what is behind it. */
    alpha: number;
    add: number;
    exposure: number;
    /** On the way here (arrival.ts): the hole's mouth, inside which the picture is seen (CSS px), and the passage's walls. Null on the page. */
    mask: { x: number; y: number; r: number; k: number } | null;
    passage: { travelled: number; end: number; light: number } | null;
    calm: number;
    /** The words' places: centre and half size (CSS px), and how much the picture gives way there. */
    quiet: readonly { x: number; y: number; w: number; h: number; k: number }[];
}

/** The finished page: what everything else in this chapter leads to. */
export const RESTING: Pick<FrameState, "nebula" | "star" | "stars" | "belt" | "near" | "motes" | "reveal" | "add" | "exposure" | "mask" | "passage"> = {
    nebula: { scale: 1, radius: 1e5, light: 1 },
    star: 1,
    stars: 1,
    belt: { form: 1, light: 1 },
    near: 1,
    motes: { wind: 1, far: 1, near: 1, orbits: 1 },
    reveal: WHOLE,
    add: 0,
    exposure: 1,
    mask: null,
    passage: null,
};

const LEVELS = 5;
const TAU = Math.PI * 2;
type U = Record<string, THREE.IUniform>;
const quad = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
};
const target = (w: number, h: number, extra: THREE.RenderTargetOptions = {}) =>
    new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...extra });

interface WorldParts {
    world: World;
    body: THREE.ShaderMaterial;
    ring: THREE.ShaderMaterial | null;
    crystals: { mesh: THREE.Mesh; material: THREE.ShaderMaterial } | null;
}

export class ProjectsRig {
    /** The mesh that shows the picture (the scene component adds it to the chapter's group). */
    readonly screen: THREE.Mesh;
    readonly system = new System();
    readonly materials: THREE.ShaderMaterial[] = [];
    private readonly tri = new THREE.BufferGeometry();
    private readonly quad = quad();
    private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly pass = new THREE.Scene();
    private readonly passMesh: THREE.Mesh;
    private readonly world = new THREE.Scene();
    private readonly hard = new THREE.Scene();
    private readonly weave = createWeaveTarget();
    private weaveDrawn = false;
    private readonly relief = {} as Record<Surface, THREE.WebGLRenderTarget>;
    private readonly profiles: THREE.Texture[] = [];
    private readonly geometries: THREE.BufferGeometry[] = [this.tri, this.quad];
    private readonly parts: WorldParts[] = [];
    private readonly moons: THREE.InstancedBufferGeometry;
    private readonly near: THREE.InstancedBufferGeometry;
    private nearFor = "";
    private readonly passage: THREE.Mesh;
    private readonly shared: U;
    private readonly m: Record<"weave" | "assemble" | "sky" | "lay" | "down" | "up" | "finish" | "moons" | "lines" | "motes" | "belt" | "near" | "passage", THREE.ShaderMaterial>;
    private targets: { main: THREE.WebGLRenderTarget; hard: THREE.WebGLRenderTarget; down: THREE.WebGLRenderTarget[]; up: THREE.WebGLRenderTarget[] } | null = null;
    private size = { w: 0, h: 0 };

    constructor(
        readonly quality: Quality,
        private readonly pictures: ProjectsPictures,
        shapes: readonly THREE.BufferGeometry[],
        boulder: THREE.BufferGeometry,
    ) {
        this.tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
        this.passMesh = new THREE.Mesh(this.tri);
        this.passMesh.frustumCulled = false;
        this.pass.add(this.passMesh);
        for (const s of Object.keys(pictures.relief) as Surface[]) {
            const image = pictures.relief[s].image as ImageBitmap;
            this.relief[s] = new THREE.WebGLRenderTarget(image.width, image.height / 4, {
                wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, depthBuffer: false,
            });
        }

        this.shared = {
            uView: { value: new THREE.Vector4(688, 384, 1376, 768) },
            uTime: { value: 0 },
            uPx: { value: 1 },
            uEye: { value: new THREE.Vector4() },
            uPivot: { value: new THREE.Vector2(688, 384) },
            uTouch: { value: new THREE.Vector4(0, 0, 0, PROJECTS_SCENE.pointer.reach) },
            uWeave: { value: this.weave.texture },
            uPath: { value: this.system.paths },
            uBelt: { value: new THREE.Vector4(1, 1, 0, 0) },
            uIn: { value: new THREE.Vector4(1, 1, 1, 1) },
            uRate: { value: TAU / BELT.period },
            uStone: { value: pictures.stone },
            uStoneNormal: { value: pictures.stoneNormal },
            uVeins: { value: this.relief.volcanic?.texture ?? null },
        };
        const S = this.shared;
        const make = (spec: THREE.ShaderMaterialParameters, uniforms: U, name: string) => {
            const m = new THREE.ShaderMaterial({ ...spec, uniforms });
            m.name = `projects-${name}`;
            m.toneMapped = false;
            this.materials.push(m);
            return m;
        };
        const pick = (...names: string[]) => Object.fromEntries(names.map((n) => [n, S[n]])) as U;
        this.m = {
            weave: make(WEAVE_MATERIAL, {}, "weave"),
            assemble: make(ASSEMBLE_MATERIAL, { uFile: { value: null }, uRows: { value: 1 } }, "assemble"),
            sky: make(
                SKY_MATERIAL,
                { ...pick("uView", "uEye", "uPivot", "uTouch", "uWeave", "uTime"), uStrands: { value: pictures.strands }, uGas: { value: pictures.gas }, uFlow: { value: pictures.flow }, uNeb: { value: new THREE.Vector4(1, 1, 1, 1e5) }, uStar: { value: new THREE.Vector4(STAR.x, STAR.y, 1, 1) }, uStarsIn: { value: 1 } },
                "sky",
            ),
            lay: make(LAY_MATERIAL, { uSolids: { value: null } }, "lay"),
            down: make(DOWN_MATERIAL, { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } }, "glow-down"),
            up: make(UP_MATERIAL, { uSrc: { value: null }, uBase: { value: null }, uTexel: { value: new THREE.Vector2() }, uSpread: { value: 1 } }, "glow-up"),
            finish: make(
                FINISH_MATERIAL,
                { uMain: { value: null }, uGlow: { value: null }, uQuiet: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uQuietK: { value: new THREE.Vector3() }, uAlpha: { value: 0 }, uAdd: { value: 0 }, uExposure: { value: 1 }, uAspect: { value: 1 }, uMask: { value: new THREE.Vector4() }, uWeave: S.uWeave },
                "finish",
            ),
            passage: make(PASSAGE_MATERIAL, { ...pick("uView", "uWeave", "uTime", "uPivot"), uPass: { value: new THREE.Vector4() } }, "passage"),
            moons: make(MOONS_MATERIAL, { ...pick("uView", "uTime", "uPx"), uRelief: { value: this.relief.rust?.texture ?? null } }, "moons"),
            lines: make(ORBITS_MATERIAL, pick("uView", "uEye", "uPivot", "uPath", "uPx", "uTime", "uIn"), "orbits"),
            motes: make(MOTES_MATERIAL, pick("uView", "uEye", "uPivot", "uTouch", "uPath", "uPx", "uTime", "uRate", "uBelt", "uIn"), "motes"),
            belt: make(BELT_MATERIAL, pick("uView", "uEye", "uPivot", "uTime", "uRate", "uBelt", "uStone", "uStoneNormal", "uVeins"), "belt"),
            near: make(NEAR_MATERIAL, { ...pick("uView", "uEye", "uPivot", "uTime", "uStone", "uStoneNormal", "uVeins"), uBelt: { value: new THREE.Vector4(1, 1, 0, 0) } }, "near-rocks"),
        };

        const add = (o: THREE.Object3D, order: number, to = this.world) => {
            o.frustumCulled = false;
            o.renderOrder = order;
            o.matrixAutoUpdate = false;
            to.add(o);
        };
        const own = <G extends THREE.BufferGeometry>(g: G) => {
            this.geometries.push(g);
            return g;
        };
        add(new THREE.Mesh(this.tri, this.m.sky), 0);
        this.passage = new THREE.Mesh(this.tri, this.m.passage);
        add(this.passage, 90);
        add(new THREE.Mesh(own(buildOrbitLines()), this.m.lines), 1);
        this.system.worlds.forEach((world, i) => {
            const L = world.look;
            const place = { value: new THREE.Vector4() };
            const sun = { value: world.sun };
            const pxr = { value: 1 };
            const body = make(
                PLANET_MATERIAL,
                {
                    uView: S.uView, uWeave: S.uWeave, uColour: { value: pictures.colour[L.surface] }, uRelief: { value: this.relief[L.surface].texture },
                    uPlace: place, uReachOut: { value: L.aura > 0 ? 2.05 : 1 + L.airDepth * 9 + 0.12 }, uSpin: { value: new THREE.Vector4() }, uAxis: { value: world.axis }, uSun: sun,
                    uEmber: { value: new THREE.Vector3(...L.ember) }, uAir: { value: new THREE.Vector3(...L.air) }, uCloud: { value: new THREE.Vector3(...L.cloud) }, uTone: { value: new THREE.Vector3(...L.tone) },
                    uA: { value: new THREE.Vector4(L.emberGain, L.relief, L.gloss, L.sun) }, uB: { value: new THREE.Vector4(L.airDepth, L.airReach, L.cloudGain, L.aura) },
                    uC: { value: new THREE.Vector4(world.presence.glow, world.presence.air, world.presence.halo, 1) },
                    uRing: { value: world.ring ? new THREE.Vector4(world.ring.n.x, world.ring.n.y, world.ring.n.z, 1) : new THREE.Vector4() },
                    uRingR: { value: new THREE.Vector2(L.ring?.inner ?? 0, L.ring?.outer ?? 1) }, uPxR: pxr,
                },
                `world-${world.id}`,
            );
            add(new THREE.Mesh(this.quad, body), 10 + i * 4);
            let ring: THREE.ShaderMaterial | null = null;
            if (L.ring && world.ring) {
                const profile = ringProfile(L.ring.seed);
                this.profiles.push(profile);
                ring = make(
                    RING_MATERIAL,
                    {
                        uView: S.uView, uWeave: S.uWeave, uTime: S.uTime, uProfile: { value: profile }, uPlace: place, uSun: sun, uPxR: pxr,
                        uN: { value: world.ring.n }, uU: { value: world.ring.u }, uV: { value: world.ring.v }, uIn: { value: new THREE.Vector3(...L.ring.inside) }, uOut: { value: new THREE.Vector3(...L.ring.outside) },
                        uRingR: body.uniforms.uRingR, uD: { value: new THREE.Vector4(L.ring.body, L.ring.light, 0, L.ring.seed) }, uForm: { value: new THREE.Vector2(1, 1) },
                    },
                    `ring-${world.id}`,
                );
                add(new THREE.Mesh(this.quad, ring), 11 + i * 4);
            }
            let crystals: WorldParts["crystals"] = null;
            if (L.crystals) {
                const material = make(CRYSTALS_MATERIAL, { uView: S.uView, uWeave: S.uWeave, uTime: S.uTime, uPlace: place, uSun: sun, uToView: { value: world.toView }, uAxis: { value: world.axis }, uTurn: { value: 0 }, uGrow: { value: 1 }, uLit: { value: 1 } }, `crystals-${world.id}`);
                const mesh = new THREE.Mesh(own(crystalShapes()), material);
                add(mesh, 2, this.hard);
                crystals = { mesh, material };
            }
            this.parts.push({ world, body, ring, crystals });
        });
        this.moons = own(new THREE.InstancedBufferGeometry());
        this.moons.setAttribute("position", this.quad.getAttribute("position"));
        this.moons.setIndex(this.quad.getIndex());
        const n = this.system.moons.length;
        for (const [name, size] of [["iMoon", 4], ["iHost", 4], ["iSun", 3]] as const) {
            const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
            a.setUsage(THREE.DynamicDrawUsage);
            this.moons.setAttribute(name, a);
        }
        this.moons.instanceCount = n;
        add(new THREE.Mesh(this.moons, this.m.moons), 60);
        add(new THREE.Mesh(this.tri, this.m.lay), 70);
        add(new THREE.Points(own(buildMotes(quality)), this.m.motes), 80);

        const rocks = BELT.rocks[quality];
        shapes.forEach((shape, i) => add(new THREE.Mesh(own(beltInstances(shape, Math.floor(rocks / shapes.length), i)), this.m.belt), 1, this.hard));
        this.near = own(nearInstances(boulder));
        add(new THREE.Mesh(this.near, this.m.near), 3, this.hard);
        this.geometries.push(...shapes, boulder);

        this.screen = new THREE.Mesh(this.tri, this.m.finish);
        this.screen.name = "projects-picture";
        this.screen.frustumCulled = false;
        this.screen.renderOrder = 10;
        this.screen.raycast = () => {};
    }

    /** Compiles every program as it is drawn, off the page's thread where the browser can. Resolves when all are ready. */
    async compile(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
        const rt = target(1, 1);
        const root = new THREE.Group();
        for (const k of ["weave", "assemble", "down", "up"] as const) {
            const mesh = new THREE.Mesh(this.tri, this.m[k]);
            mesh.frustumCulled = false;
            root.add(mesh);
        }
        const show = new THREE.Mesh(this.tri, this.m.finish);
        const previous = gl.getRenderTarget();
        const wait: Promise<unknown>[] = [];
        try {
            gl.setRenderTarget(rt);
            wait.push(gl.compileAsync(this.world, this.camera), gl.compileAsync(this.hard, this.camera), gl.compileAsync(root, this.camera, new THREE.Scene()));
            gl.setRenderTarget(previous);
            // three.js keys a program by the lights in view: with another chapter's lights still there, and alone.
            wait.push(gl.compileAsync(show, camera, scene), gl.compileAsync(show, camera, new THREE.Scene()));
        } finally {
            gl.setRenderTarget(previous);
        }
        await Promise.all(wait);
        rt.dispose();
    }

    /** Puts the pictures on the graphics card one at a time, so no single frame of the page carries them all. */
    *upload(gl: THREE.WebGLRenderer): Generator<void> {
        const P = this.pictures;
        for (const t of [P.gas, P.flow, P.strands, P.stone, P.stoneNormal, ...Object.values(P.colour)]) {
            gl.initTexture(t);
            yield;
        }
        for (const s of Object.keys(P.relief) as Surface[]) {
            gl.initTexture(P.relief[s]);
            yield;
            this.assemble(gl, s);
            yield;
        }
        this.drawWeave(gl);
    }

    private assemble(gl: THREE.WebGLRenderer, s: Surface) {
        const file = this.pictures.relief[s];
        this.m.assemble.uniforms.uFile.value = file;
        this.m.assemble.uniforms.uRows.value = this.relief[s].height;
        this.quietly(gl, () => this.run(gl, this.m.assemble, this.relief[s]));
        // The file has done its work on the card; its decoded picture stays, for a lost context.
        file.dispose();
    }

    private drawWeave(gl: THREE.WebGLRenderer) {
        if (this.weaveDrawn) return;
        this.weaveDrawn = true;
        this.quietly(gl, () => this.run(gl, this.m.weave, this.weave));
    }

    /** Runs a pass outside the page's own drawing and leaves the renderer as it was. */
    private quietly(gl: THREE.WebGLRenderer, draw: () => void) {
        const before = gl.getRenderTarget();
        const clear = gl.autoClear;
        gl.autoClear = false;
        draw();
        gl.setRenderTarget(before);
        gl.autoClear = clear;
    }

    private resize(w: number, h: number) {
        if (this.targets && this.size.w === w && this.size.h === h) return;
        this.releaseTargets();
        this.size = { w, h };
        const down: THREE.WebGLRenderTarget[] = [];
        const up: THREE.WebGLRenderTarget[] = [];
        for (let i = 1; i <= LEVELS; i++) {
            const W = Math.max(2, Math.round(w / 2 ** i));
            const H = Math.max(2, Math.round(h / 2 ** i));
            down.push(target(W, H));
            if (i < LEVELS) up.push(target(W, H));
        }
        this.targets = { main: target(w, h), hard: target(w, h, { samples: PROJECTS_SCENE.samples[this.quality], depthBuffer: true }), down, up };
    }

    releaseTargets() {
        if (!this.targets) return;
        const { main, hard, down, up } = this.targets;
        for (const t of [main, hard, ...down, ...up]) t.dispose();
        this.targets = null;
        this.m.finish.uniforms.uMain.value = null;
        this.m.finish.uniforms.uGlow.value = null;
        this.m.lay.uniforms.uSolids.value = null;
    }

    /** One frame of the archive. */
    draw(gl: THREE.WebGLRenderer, f: FrameState) {
        const L = f.layout;
        const full = L.w * f.dpr * L.h * f.dpr;
        const cut = Math.min(1, Math.sqrt(PROJECTS_SCENE.maxPixels[this.quality] / Math.max(1, full)));
        this.resize(Math.max(2, Math.round(L.w * f.dpr * cut)), Math.max(2, Math.round(L.h * f.dpr * cut)));
        const T = this.targets!;
        const S = this.shared;
        const v4 = (u: THREE.IUniform) => u.value as THREE.Vector4;
        v4(S.uView).set(L.cx, L.cy, L.w / L.s, L.h / L.s);
        const px = this.size.h / (L.h / L.s);
        S.uPx.value = px;
        S.uTime.value = f.time;
        v4(S.uEye).set(f.eye.back, f.eye.x, f.eye.y, 0);
        (S.uPivot.value as THREE.Vector2).set(f.eye.px, f.eye.py);
        v4(S.uTouch).set(f.touch.x, f.touch.y, f.touch.k * PROJECTS_SCENE.pointer.push, PROJECTS_SCENE.pointer.reach);
        v4(S.uBelt).set(f.belt.form, f.belt.light, 0, 0);
        v4(S.uIn).set(f.motes.wind, f.motes.far, f.motes.near, f.motes.orbits);
        v4(this.m.near.uniforms.uBelt).set(1, f.near, 1 - f.near, 0);
        this.passage.visible = !!f.passage;
        if (f.passage) v4(this.m.passage.uniforms.uPass).set(f.passage.travelled, f.passage.end, f.passage.light, 0);

        this.system.step(f.time, L.mode, f.eye, f.reveal);
        const sky = this.m.sky.uniforms;
        const star = project(f.eye, STAR.x, STAR.y, 1, { x: 0, y: 0, k: 1 });
        v4(sky.uStar).set(star.x, star.y, star.k, f.star);
        v4(sky.uNeb).set(f.nebula.scale, NEBULA.strands * f.nebula.light, NEBULA.gas * f.nebula.light, f.nebula.radius);
        sky.uStarsIn.value = f.stars;
        for (const { world, body, ring, crystals } of this.parts) {
            const u = body.uniforms;
            // A world that is not lit yet is still there, dark against the nebula; one far too small to see is not drawn.
            v4(u.uPlace).set(world.x, world.y, world.r, world.r * px > 0.3 ? 1 : 0);
            v4(u.uSpin).set(world.ground, world.clouds, f.time, 0);
            v4(u.uC).w = world.lit;
            u.uPxR.value = Math.max(world.r * px, 0.5);
            if (ring && world.look.ring) {
                v4(ring.uniforms.uD).z = ((f.time / world.look.ring.period) * TAU) % TAU;
                (ring.uniforms.uForm.value as THREE.Vector2).set(world.ringForm, world.lit);
            }
            if (crystals) {
                crystals.material.uniforms.uTurn.value = (world.ground - world.orbit.spin.start) * TAU;
                crystals.material.uniforms.uGrow.value = world.grown;
                crystals.material.uniforms.uLit.value = world.lit;
                crystals.mesh.visible = world.grown > 0 && world.r * px > 4;
            }
        }
        const [moon, host, sun] = ["iMoon", "iHost", "iSun"].map((k) => this.moons.getAttribute(k) as THREE.InstancedBufferAttribute);
        this.system.moons.forEach((m, i) => {
            moon.setXYZW(i, m.x, m.y, m.r, m.spec.tint);
            host.setXYZW(i, m.host.x, m.host.y, m.behind ? m.host.r : 0, m.host.lit);
            sun.setXYZ(i, m.host.sun.x, m.host.sun.y, m.host.sun.z);
        });
        for (const a of [moon, host, sun]) a.needsUpdate = true;
        if (this.nearFor !== L.mode) {
            this.nearFor = L.mode;
            placeNear(this.near, L.mode);
        }

        const before = gl.getRenderTarget();
        const clear = gl.autoClear;
        const colour = gl.getClearColor(this.clearColour);
        const alpha = gl.getClearAlpha();
        gl.autoClear = false;
        this.drawWeave(gl);
        gl.setRenderTarget(T.hard);
        gl.setClearColor(0x000000, 0);
        gl.clear(true, true, false);
        gl.render(this.hard, this.camera);
        gl.setClearColor(colour, alpha);
        this.m.lay.uniforms.uSolids.value = T.hard.texture;
        gl.setRenderTarget(T.main);
        gl.render(this.world, this.camera);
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
        F.uAdd.value = f.add;
        F.uExposure.value = f.exposure;
        F.uAspect.value = L.w / L.h;
        if (f.mask) v4(F.uMask).set(f.mask.x / L.w, 1 - f.mask.y / L.h, f.mask.r / L.h, f.mask.k);
        else v4(F.uMask).set(0, 0, 0, -1);
        const k = F.uQuietK.value as THREE.Vector3;
        (F.uQuiet.value as THREE.Vector4[]).forEach((v, i) => {
            const r = f.quiet[i];
            if (r) v.set(r.x / L.w, 1 - r.y / L.h, r.w / L.w, r.h / L.h);
            k.setComponent(i, r ? r.k * f.calm : 0);
        });
    }
    private readonly clearColour = new THREE.Color();

    private run(gl: THREE.WebGLRenderer, material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget) {
        this.passMesh.material = material;
        gl.setRenderTarget(to);
        gl.render(this.pass, this.camera);
    }

    /** A lost context took the weave, the worlds' maps and the targets with it; they are made again. */
    contextRestored(gl: THREE.WebGLRenderer) {
        this.weaveDrawn = false;
        this.releaseTargets();
        for (const s of Object.keys(this.relief) as Surface[]) {
            this.pictures.relief[s].needsUpdate = true;
            this.assemble(gl, s);
        }
    }

    dispose() {
        this.releaseTargets();
        this.weave.dispose();
        Object.values(this.relief).forEach((t) => t.dispose());
        this.profiles.forEach((t) => t.dispose());
        const P = this.pictures;
        [P.strands, P.gas, P.flow, P.stone, P.stoneNormal, ...Object.values(P.colour), ...Object.values(P.relief)].forEach(dropPicture);
        this.geometries.forEach((g) => g.dispose());
        this.materials.forEach((m) => m.dispose());
    }
}

/** The rocks' shapes. Building them is the chapter's longest piece of arithmetic, so it is done a shape at a time. */
export function* rockShapes(quality: Quality): Generator<void, { belt: THREE.BufferGeometry[]; boulder: THREE.BufferGeometry }> {
    const belt: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
        belt.push(rockShape(77 + i * 13, quality === "low" ? 4 : 7, 13 + i * 3, 0.02));
        yield;
    }
    return { belt, boulder: rockShape(502, quality === "low" ? 18 : 52, 64, 0.062) };
}
