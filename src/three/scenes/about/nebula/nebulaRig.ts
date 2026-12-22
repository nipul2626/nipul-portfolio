import * as THREE from "three";
import { ENVIRONMENT } from "@/config/about";
import { FLOW_TARGETS, GUIDES, GUIDE_SAMPLES, KNOTS, guideTextures, noiseLattice } from "./nebulaGuides";
import {
    BAKE_FRAGMENT,
    CLOUD_FRAGMENT,
    DOWN_FRAGMENT,
    EMBER_FRAGMENT,
    EMBER_VERTEX,
    FULL_VERTEX,
    GLOW_FRAGMENT,
    KNOT_FRAGMENT,
    KNOT_VERTEX,
    STRAND_FRAGMENT,
    STRAND_VERTEX,
    UP_FRAGMENT,
} from "./nebulaShaders";

export type Tier = "high" | "medium" | "low";

function mulberry32(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const target = (w: number, h: number, type: THREE.TextureDataType = THREE.HalfFloatType) => {
    const rt = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
        type,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
    });
    rt.texture.colorSpace = THREE.NoColorSpace;
    return rt;
};

/**
 * 4C perf: the flow bake's array target. Exactly the format of `target()` (half float RGBA, no depth, no mipmaps, linear filtering,
 * clamped, no colour space), with FLOW_TARGETS layers; each bake pass renders one layer.
 */
function flowTarget() {
    const rt = new THREE.WebGLArrayRenderTarget(1, 1, FLOW_TARGETS, {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
    });
    rt.texture.colorSpace = THREE.NoColorSpace;
    return rt;
}

/**
 * Strands (refinement 2, after Arrival's strand list): per guide, by its weight in the near layer, fine strands spread across its width in
 * bundles (80%), some wider ones (20%), and branches that peel away from the bundle and taper off; plus a few short spokes at every knot.
 * Most fine strands live for 6 to 18 s at a time and come back elsewhere. `count` is the number of guide strands.
 */
function strandGeometry(count: number, segments: number, rand: () => number) {
    type Strand = [number, number, number, number, number, number, number, number, number, number];
    const list: Strand[] = []; // guide, s0, s1, lat, seed, width, mode, bright, period, duty
    const weights = GUIDES.map((g) => g.gain * g.near * (g.strands ?? 1));
    const total = weights.reduce((a, b) => a + b, 0);
    const pickGuide = () => {
        let pick = rand() * total;
        let k = 0;
        while (k < weights.length - 1 && pick > weights[k]) pick -= weights[k++];
        return k;
    };
    const branches = Math.round(count * 0.12);
    for (let i = 0; i < count - branches; i++) {
        const k = pickGuide();
        const g = GUIDES[k];
        const hw = Math.min((g.width[0] + g.width[1]) / 2, 45);
        const med = rand() < 0.2;
        let s0: number;
        let s1: number;
        const r = rand();
        if (med) {
            if (r < 0.5) [s0, s1] = [rand() * 0.1, 0.8 + rand() * 0.2];
            else {
                s0 = rand() * 0.45;
                s1 = s0 + 0.35 + rand() * 0.35;
            }
        } else if (r < 0.3) [s0, s1] = [rand() * 0.15, 0.7 + rand() * 0.3];
        else {
            s0 = rand() * 0.6;
            s1 = s0 + 0.15 + rand() * 0.4;
        }
        s1 = Math.min(1, s1);
        const mr = rand();
        const mode = mr < 0.4 ? 0 : mr < 0.65 ? 1 : mr < 0.9 ? 2 : 3;
        const width = med ? 1.4 + rand() * 1.8 : 0.6 + rand() * 1.0;
        const bright = (med ? 0.45 + rand() * 0.45 : 0.22 + rand() * 0.42) * (0.85 + 0.3 * rand());
        const lat = (rand() * 2 - 1) * hw * (med ? 0.8 : 1.25) + (rand() < 0.5 ? 1 : -1) * 2;
        const period = !med || rand() < 0.3 ? 6 + rand() * 12 : 0;
        list.push([k, s0, s1, lat, rand() * 100 + 1, width, mode, bright, period, 0.62 + rand() * 0.3]);
    }
    for (let i = 0; i < branches; i++) {
        const k = pickGuide();
        const g = GUIDES[k];
        const hw = Math.min((g.width[0] + g.width[1]) / 2, 45);
        const s0 = rand() * 0.72;
        const s1 = Math.min(1, s0 + 0.14 + rand() * 0.26);
        const sg = rand() < 0.5 ? -1 : 1;
        const mm = rand();
        const mode = mm < 0.42 ? 1 : mm < 0.8 ? 2 : 0;
        const lat = sg * hw * (mode === 0 ? 0.7 + rand() * 0.9 : 1.0 + rand() * 1.4);
        list.push([k, s0, s1, lat, rand() * 100 + 1, 0.6 + rand() * 0.7, mode, 0.3 + rand() * 0.4, 7 + rand() * 12, 0.7 + rand() * 0.25]);
    }
    KNOTS.forEach((kn, j) => {
        const n = 6 + Math.floor(rand() * 4);
        for (let i = 0; i < n; i++) {
            const ang = (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.5;
            list.push([-1 - j, ang, (rand() - 0.5) * 0.9, 0.8 + 2.0 * Math.pow(rand(), 0.8), rand() * 100 + 1, 0.8 + rand() * 1.0, 3, (0.7 + rand() * 0.5) * kn[3], 6 + rand() * 8, 0.8]);
        }
    });

    const verts = list.length * (segments + 1) * 2;
    const rib = new Float32Array(verts * 4);
    const seg = new Float32Array(verts * 4);
    const mod = new Float32Array(verts * 4);
    const index = new Uint32Array(list.length * segments * 6);
    let v = 0;
    let q = 0;
    for (const [k, s0, s1, lat, seed, width, mode, bright, period, duty] of list) {
        for (let i = 0; i <= segments; i++) {
            for (const side of [-1, 1]) {
                rib.set([k, s0, s1, lat], v * 4);
                seg.set([i / segments, side, seed, width], v * 4);
                mod.set([mode, bright, period, duty], v * 4);
                v++;
            }
            if (i < segments) {
                const a = v - 2;
                index.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], q);
                q += 6;
            }
        }
    }
    const g = new THREE.BufferGeometry();
    // `position` sets the draw count (three reads it); the shader places every vertex from the guides.
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    g.setAttribute("aRib", new THREE.BufferAttribute(rib, 4));
    g.setAttribute("aSeg", new THREE.BufferAttribute(seg, 4));
    g.setAttribute("aMode", new THREE.BufferAttribute(mod, 4));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
}

/** The knots' glows: one instanced quad each. */
function knotGeometry() {
    const base = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute("position", base.getAttribute("position"));
    g.setAttribute("iK", new THREE.InstancedBufferAttribute(new Float32Array(KNOTS.flatMap((k) => [k[0], k[1], k[2], k[3]])), 4));
    g.setAttribute("iH", new THREE.InstancedBufferAttribute(new Float32Array(KNOTS.flatMap((k, i) => [k[4], i * 7.3])), 2));
    g.instanceCount = KNOTS.length;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
}

function emberGeometry(count: number, rand: () => number) {
    const e = new Float32Array(count * 4);
    const weights = GUIDES.map((g) => g.gain * Math.max(g.near, 0.3) * (g.group === "rightCloud" || g.group === "upperCloud" ? 0.15 : 1) * (0.4 + g.knots));
    const total = weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < count; i++) {
        let pick = rand() * total;
        let k = 0;
        while (k < weights.length - 1 && pick > weights[k]) pick -= weights[k++];
        const across = (rand() + rand() + rand() - 1.5) * 1.3;
        e.set([k, rand(), across, rand()], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute("aEmber", new THREE.BufferAttribute(e, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
}

export interface PortraitLight {
    colour: THREE.Texture;
    data: THREE.Texture;
    origin: readonly [number, number];
    size: readonly [number, number];
}

const PASS = { depthTest: false, depthWrite: false } as const;
const ADDITIVE = { transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false } as const;
/**
 * 4C perf: every offscreen pass's material options (shaders and states; the uniforms are the rig's own). Shared with the program warm-up
 * (prepare/programs.ts), so the programs compiled ahead of the transition are exactly the ones these passes draw with. All of them draw
 * into render targets.
 */
export const RIG_MATERIALS: Record<"bake" | "cloud" | "strands" | "knots" | "embers" | "glow" | "down" | "up", THREE.ShaderMaterialParameters> = {
    bake: { vertexShader: FULL_VERTEX, fragmentShader: BAKE_FRAGMENT, ...PASS },
    cloud: { vertexShader: FULL_VERTEX, fragmentShader: CLOUD_FRAGMENT, ...PASS },
    strands: { vertexShader: STRAND_VERTEX, fragmentShader: STRAND_FRAGMENT, ...ADDITIVE },
    knots: { vertexShader: KNOT_VERTEX, fragmentShader: KNOT_FRAGMENT, ...ADDITIVE },
    embers: { vertexShader: EMBER_VERTEX, fragmentShader: EMBER_FRAGMENT, ...ADDITIVE },
    glow: { vertexShader: FULL_VERTEX, fragmentShader: GLOW_FRAGMENT, ...ADDITIVE },
    down: { vertexShader: FULL_VERTEX, fragmentShader: DOWN_FRAGMENT, ...PASS },
    up: { vertexShader: FULL_VERTEX, fragmentShader: UP_FRAGMENT, ...PASS },
};

/**
 * The nebula's offscreen work: the one-off flow bake, the two cloud layers (alternating, 15 times a second), and every frame the light
 * target (strands, knots, embers, portrait glow) with its down-up bloom. Shown by Nebula.tsx on quads at the layers' depths.
 */
export class NebulaRig {
    readonly noise = noiseLattice();
    readonly guides = guideTextures();
    /** The flow bake: one array target, layer i holding guides 2i and 2i+1 (4C perf; before: FLOW_TARGETS separate targets, same format). */
    readonly flow = flowTarget();
    readonly far = target(1, 1);
    readonly near = target(1, 1);
    readonly light = target(1, 1);
    readonly levels: THREE.WebGLRenderTarget[] = [];
    readonly ups: THREE.WebGLRenderTarget[] = [];
    /** The design rectangle the screen-sized targets currently cover. */
    readonly rect = new THREE.Vector4();
    /** Texels per design px of the cloud targets, and (refinement 2: finer, so the strands stay crisp) of the light target. */
    texPx = 1;
    lightPx = 1;
    private baked = false;
    private cloudTick = 0;
    private cloudAcc = 1;
    private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly quad: THREE.Mesh;
    private readonly scene = new THREE.Scene();
    private readonly lightScene = new THREE.Scene();
    readonly bake: THREE.ShaderMaterial;
    readonly cloud: THREE.ShaderMaterial;
    readonly strands: THREE.Mesh;
    readonly knots: THREE.Mesh;
    readonly embers: THREE.Points;
    readonly glow: THREE.Mesh;
    private readonly down: THREE.ShaderMaterial;
    private readonly up: THREE.ShaderMaterial;
    private readonly guideUniforms;

    constructor(tier: Tier, portrait: PortraitLight | null) {
        const rand = mulberry32(0x4b3e);
        this.guideUniforms = {
            uPath: { value: this.guides.path },
            uLook: { value: this.guides.look },
            uSamples: { value: GUIDE_SAMPLES },
        };
        const area = ENVIRONMENT.area;
        const areaV = new THREE.Vector4(area.x, area.y, area.width, area.height);
        this.bake = new THREE.ShaderMaterial({
            ...RIG_MATERIALS.bake,
            uniforms: { ...this.guideUniforms, uRect: { value: areaV }, uCount: { value: this.guides.count }, uPair: { value: 0 } },
        });
        const R = ENVIRONMENT.readability;
        this.cloud = new THREE.ShaderMaterial({
            ...RIG_MATERIALS.cloud,
            uniforms: {
                ...this.guideUniforms,
                uNoise: { value: this.noise },
                uFlow: { value: this.flow.texture },
                uGuides: { value: FLOW_TARGETS * 2 },
                uRect: { value: this.rect },
                uArea: { value: areaV },
                uTime: { value: 0 },
                uNear: { value: 0 },
                uGain: { value: 1 },
                uPanel: { value: new THREE.Vector4(0, 0, 0, 0) },
                uPanelKeep: { value: R.far },
                uPanelFall: { value: R.falloff },
            },
        });
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.cloud);
        this.quad.frustumCulled = false;
        this.scene.add(this.quad);

        const S = ENVIRONMENT.strands;
        // Every knot sends a pulse out through the strands around it every 3.5 to 7 s (its own period and phase).
        const knotU = KNOTS.map(([x, y, , , h]) => new THREE.Vector4(x, y, 0, h));
        KNOTS.forEach(([, , r], i) => (knotU[i].z = r));
        const knotP = KNOTS.map(([, , r, b]) => new THREE.Vector4(3.5 + rand() * 3.5, rand(), 110 + r * 3 * b, 0));
        this.strands = new THREE.Mesh(
            strandGeometry(S.count[tier], S.segments, rand),
            new THREE.ShaderMaterial({
                ...RIG_MATERIALS.strands,
                uniforms: {
                    ...this.guideUniforms,
                    uNoise: { value: this.noise },
                    uRect: { value: this.rect },
                    uTime: { value: 0 },
                    uMinW: { value: 2 },
                    uKnot: { value: knotU },
                    uKnotP: { value: knotP },
                    uGain: { value: S.gain },
                    uProfK: { value: 2.2 },
                    uPulseK: { value: S.pulse },
                    uHeatK: { value: S.heat },
                },
            }),
        );
        this.knots = new THREE.Mesh(
            knotGeometry(),
            new THREE.ShaderMaterial({
                ...RIG_MATERIALS.knots,
                uniforms: { uNoise: { value: this.noise }, uRect: { value: this.rect }, uTime: { value: 0 }, uGain: { value: S.knotGain } },
            }),
        );
        this.embers = new THREE.Points(
            emberGeometry(ENVIRONMENT.embers[tier], rand),
            new THREE.ShaderMaterial({
                ...RIG_MATERIALS.embers,
                uniforms: { ...this.guideUniforms, uRect: { value: this.rect }, uTime: { value: 0 }, uTexPx: { value: 1 }, uSize: { value: 2.0 }, uGain: { value: 0.42 } },
            }),
        );
        this.glow = new THREE.Mesh(
            new THREE.PlaneGeometry(2, 2),
            new THREE.ShaderMaterial({
                ...RIG_MATERIALS.glow,
                uniforms: {
                    uColour: { value: portrait?.colour ?? null },
                    uData: { value: portrait?.data ?? null },
                    uRect: { value: this.rect },
                    uOrigin: { value: new THREE.Vector2(...(portrait?.origin ?? [0, 0])) },
                    uSize: { value: new THREE.Vector2(...(portrait?.size ?? [1, 1])) },
                    uGain: { value: 0 },
                },
            }),
        );
        for (const o of [this.strands, this.knots, this.embers, this.glow]) {
            o.frustumCulled = false;
            this.lightScene.add(o);
        }
        this.glow.visible = Boolean(portrait);

        this.down = new THREE.ShaderMaterial({
            ...RIG_MATERIALS.down,
            uniforms: { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
        });
        this.up = new THREE.ShaderMaterial({
            ...RIG_MATERIALS.up,
            uniforms: { uSrc: { value: null }, uAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uAddK: { value: 1 } },
        });
        for (let i = 0; i < ENVIRONMENT.bloomLevels; i++) {
            this.levels.push(target(1, 1));
            this.ups.push(target(1, 1));
        }
    }

    /** Sizes the screen-sized targets (only when the canvas size changes) and the flow bake (once): clouds at w x h, the light target at lw x lh. */
    resize(width: number, height: number, lightW: number, lightH: number, bakeTexPx: number) {
        if (this.far.width !== width || this.far.height !== height) {
            for (const rt of [this.far, this.near]) rt.setSize(width, height);
            this.cloudAcc = 1; // redraw both cloud layers now
            this.cloudTick = 0;
        }
        if (this.light.width !== lightW || this.light.height !== lightH) {
            this.light.setSize(lightW, lightH);
            let w = lightW;
            let h = lightH;
            for (let i = 0; i < this.levels.length; i++) {
                w = Math.max(1, w >> 1);
                h = Math.max(1, h >> 1);
                this.levels[i].setSize(w, h);
                this.ups[i].setSize(w, h);
            }
        }
        if (!this.baked) {
            const a = ENVIRONMENT.area;
            const bw = Math.round(a.width * bakeTexPx);
            const bh = Math.round(a.height * bakeTexPx);
            this.flow.setSize(bw, bh, FLOW_TARGETS);
        }
    }

    private pass(gl: THREE.WebGLRenderer, material: THREE.Material, out: THREE.WebGLRenderTarget, layer = 0) {
        this.quad.material = material;
        gl.setRenderTarget(out, layer);
        gl.render(this.scene, this.camera);
    }

    private cloudLayer(gl: THREE.WebGLRenderer, near: number) {
        const u = this.cloud.uniforms;
        u.uNear.value = near;
        u.uGain.value = near ? ENVIRONMENT.cloudGain.near : ENVIRONMENT.cloudGain.far;
        u.uPanelKeep.value = near ? ENVIRONMENT.readability.near : ENVIRONMENT.readability.far;
        this.pass(gl, this.cloud, near ? this.near : this.far);
    }

    /** Draws this frame's offscreen work. `step` is the clock's advance this frame (0 when it stands still). */
    render(gl: THREE.WebGLRenderer, time: number, step: number, opts: { forceClouds?: boolean; glow: number }) {
        const previous = gl.getRenderTarget();
        const autoClear = gl.autoClear;
        gl.autoClear = true;
        if (!this.baked) {
            for (let i = 0; i < FLOW_TARGETS; i++) {
                this.bake.uniforms.uPair.value = i;
                this.pass(gl, this.bake, this.flow, i);
            }
            this.baked = true;
        }
        const u = this.cloud.uniforms;
        u.uTime.value = time;
        // Clouds: far and near layers alternate, together 2 x 15 a second; both at once when forced (resize, review frames).
        this.cloudAcc += step;
        const interval = 1 / (ENVIRONMENT.cloudHz * 2);
        if (opts.forceClouds || this.cloudAcc >= 1) {
            this.cloudAcc = 0;
            for (const near of [0, 1]) {
                this.cloudLayer(gl, near);
            }
        } else if (this.cloudAcc >= interval) {
            this.cloudAcc -= interval;
            this.cloudLayer(gl, this.cloudTick++ & 1);
        }

        // Light target: strands, knots, embers and the portrait's glow, every frame.
        const su = (this.strands.material as THREE.ShaderMaterial).uniforms;
        su.uTime.value = time;
        // the finest strands are at least 1.3 texels wide (thinner ones are widened and dimmed to match, so they never shimmer)
        su.uMinW.value = 1.3 / Math.max(this.lightPx, 1e-3);
        (this.knots.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
        const em = (this.embers.material as THREE.ShaderMaterial).uniforms;
        em.uTime.value = time;
        em.uTexPx.value = this.lightPx;
        (this.glow.material as THREE.ShaderMaterial).uniforms.uGain.value = opts.glow;
        gl.setRenderTarget(this.light);
        gl.setClearColor(0x000000, 0);
        gl.clear(true, false, false);
        gl.autoClear = false;
        gl.render(this.lightScene, this.camera);
        gl.autoClear = true;

        // Bloom: down the levels, then back up adding each level.
        let src = this.light;
        for (let i = 0; i < this.levels.length; i++) {
            this.down.uniforms.uSrc.value = src.texture;
            this.down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
            this.pass(gl, this.down, this.levels[i]);
            src = this.levels[i];
        }
        let upSrc = this.levels[this.levels.length - 1];
        for (let i = this.levels.length - 2; i >= 0; i--) {
            this.up.uniforms.uSrc.value = upSrc.texture;
            this.up.uniforms.uAdd.value = this.levels[i].texture;
            this.up.uniforms.uTexel.value.set(1 / upSrc.width, 1 / upSrc.height);
            this.pass(gl, this.up, this.ups[i]);
            upSrc = this.ups[i];
        }
        gl.autoClear = autoClear;
        gl.setRenderTarget(previous);
    }

    /** The bloom result (the top of the up chain, half the light target's size). */
    get bloom() {
        return this.ups[0].texture;
    }

    dispose() {
        for (const rt of [this.flow, this.far, this.near, this.light, ...this.levels, ...this.ups]) rt.dispose();
        this.noise.dispose();
        this.guides.path.dispose();
        this.guides.look.dispose();
        for (const m of [this.bake, this.cloud, this.down, this.up]) m.dispose();
        for (const o of [this.strands, this.knots, this.embers, this.glow]) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
        }
        this.quad.geometry.dispose();
    }
}
