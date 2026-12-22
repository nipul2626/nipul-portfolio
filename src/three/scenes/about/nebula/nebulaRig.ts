import * as THREE from "three";
import { ENVIRONMENT } from "@/config/about";
import { FLOW_TARGETS, GUIDES, GUIDE_SAMPLES, guideTextures, noiseLattice } from "./nebulaGuides";
import {
    BAKE_FRAGMENT,
    CLOUD_FRAGMENT,
    DOWN_FRAGMENT,
    EMBER_FRAGMENT,
    EMBER_VERTEX,
    FULL_VERTEX,
    GLOW_FRAGMENT,
    RIBBON_FRAGMENT,
    RIBBON_VERTEX,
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
 * Ribbons: 64 segments each, two vertices per segment, laid along a share of one guide. Most are fine filaments; one in five is a thick,
 * soft ribbon (4B-R2).
 */
function ribbonGeometry(count: number, segments: number, rand: () => number) {
    const verts = count * (segments + 1) * 2;
    const rib = new Float32Array(verts * 4);
    const seg = new Float32Array(verts * 4);
    const index: number[] = [];
    // Guides get ribbons by their weight in the picture's near layer (bright fire more, dim clouds none).
    const weights = GUIDES.map((g) => (g.group === "rightCloud" ? 0 : g.gain * g.near * (g.group === "leftFire" ? 1.3 : 1)));
    const total = weights.reduce((a, b) => a + b, 0);
    let v = 0;
    for (let r = 0; r < count; r++) {
        let pick = rand() * total;
        let k = 0;
        while (k < weights.length - 1 && pick > weights[k]) pick -= weights[k++];
        const len = 0.25 + rand() * 0.55;
        const s0 = rand() * (1 - len);
        const across = (rand() * 2 - 1) * 0.9;
        const seed = rand();
        const width = rand() < 0.2 ? 6 + rand() * 7 : 0.9 + rand() * 3.2;
        for (let i = 0; i <= segments; i++) {
            for (const side of [-1, 1]) {
                rib.set([k, s0, s0 + len, across], v * 4);
                seg.set([i / segments, side, seed, width], v * 4);
                v++;
            }
            if (i < segments) {
                const a = v - 2;
                index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
        }
    }
    const g = new THREE.BufferGeometry();
    // `position` sets the draw count (three reads it); the shader places every vertex from the guides.
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    g.setAttribute("aRib", new THREE.BufferAttribute(rib, 4));
    g.setAttribute("aSeg", new THREE.BufferAttribute(seg, 4));
    g.setIndex(index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
}

function emberGeometry(count: number, rand: () => number) {
    const e = new Float32Array(count * 4);
    const weights = GUIDES.map((g) => g.gain * Math.max(g.near, 0.3) * (g.group === "rightCloud" ? 0.15 : 1) * (0.4 + g.knots));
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

/**
 * The nebula's offscreen work: the one-off flow bake, the two cloud layers (alternating, 15 times a second), and every frame the light
 * target (filaments, embers, portrait glow) with its down-up bloom. Shown by Nebula.tsx on quads at the layers' depths.
 */
export class NebulaRig {
    readonly noise = noiseLattice();
    readonly guides = guideTextures();
    readonly flow = Array.from({ length: FLOW_TARGETS }, () => target(1, 1));
    readonly far = target(1, 1);
    readonly near = target(1, 1);
    readonly light = target(1, 1);
    readonly levels: THREE.WebGLRenderTarget[] = [];
    readonly ups: THREE.WebGLRenderTarget[] = [];
    /** The design rectangle the screen-sized targets currently cover. */
    readonly rect = new THREE.Vector4();
    /** Texels per design px of the screen-sized targets. */
    texPx = 1;
    private baked = false;
    private cloudTick = 0;
    private cloudAcc = 1;
    private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly quad: THREE.Mesh;
    private readonly scene = new THREE.Scene();
    private readonly lightScene = new THREE.Scene();
    readonly bake: THREE.ShaderMaterial;
    readonly cloud: THREE.ShaderMaterial;
    readonly ribbons: THREE.Mesh;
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
            vertexShader: FULL_VERTEX,
            fragmentShader: BAKE_FRAGMENT,
            uniforms: { ...this.guideUniforms, uRect: { value: areaV }, uCount: { value: this.guides.count }, uPair: { value: 0 } },
            depthTest: false,
            depthWrite: false,
        });
        const R = ENVIRONMENT.readability;
        this.cloud = new THREE.ShaderMaterial({
            vertexShader: FULL_VERTEX,
            fragmentShader: CLOUD_FRAGMENT,
            uniforms: {
                ...this.guideUniforms,
                uNoise: { value: this.noise },
                uFlow: { value: this.flow.map((f) => f.texture) },
                uRect: { value: this.rect },
                uArea: { value: areaV },
                uTime: { value: 0 },
                uNear: { value: 0 },
                uGain: { value: 1 },
                uPanel: { value: new THREE.Vector4(0, 0, 0, 0) },
                uPanelKeep: { value: R.far },
                uPanelFall: { value: R.falloff },
            },
            depthTest: false,
            depthWrite: false,
        });
        this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.cloud);
        this.quad.frustumCulled = false;
        this.scene.add(this.quad);

        const additive = { transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false } as const;
        this.ribbons = new THREE.Mesh(
            ribbonGeometry(ENVIRONMENT.ribbons[tier], ENVIRONMENT.ribbonSegments, rand),
            new THREE.ShaderMaterial({
                vertexShader: RIBBON_VERTEX,
                fragmentShader: RIBBON_FRAGMENT,
                uniforms: { ...this.guideUniforms, uRect: { value: this.rect }, uTime: { value: 0 }, uGain: { value: 0.3 } },
                ...additive,
            }),
        );
        this.embers = new THREE.Points(
            emberGeometry(ENVIRONMENT.embers[tier], rand),
            new THREE.ShaderMaterial({
                vertexShader: EMBER_VERTEX,
                fragmentShader: EMBER_FRAGMENT,
                uniforms: { ...this.guideUniforms, uRect: { value: this.rect }, uTime: { value: 0 }, uTexPx: { value: 1 }, uSize: { value: 2.0 }, uGain: { value: 0.42 } },
                ...additive,
            }),
        );
        this.glow = new THREE.Mesh(
            new THREE.PlaneGeometry(2, 2),
            new THREE.ShaderMaterial({
                vertexShader: FULL_VERTEX,
                fragmentShader: GLOW_FRAGMENT,
                uniforms: {
                    uColour: { value: portrait?.colour ?? null },
                    uData: { value: portrait?.data ?? null },
                    uRect: { value: this.rect },
                    uOrigin: { value: new THREE.Vector2(...(portrait?.origin ?? [0, 0])) },
                    uSize: { value: new THREE.Vector2(...(portrait?.size ?? [1, 1])) },
                    uGain: { value: 0 },
                },
                ...additive,
            }),
        );
        for (const o of [this.ribbons, this.embers, this.glow]) {
            o.frustumCulled = false;
            this.lightScene.add(o);
        }
        this.glow.visible = Boolean(portrait);

        this.down = new THREE.ShaderMaterial({
            vertexShader: FULL_VERTEX,
            fragmentShader: DOWN_FRAGMENT,
            uniforms: { uSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
            depthTest: false,
            depthWrite: false,
        });
        this.up = new THREE.ShaderMaterial({
            vertexShader: FULL_VERTEX,
            fragmentShader: UP_FRAGMENT,
            uniforms: { uSrc: { value: null }, uAdd: { value: null }, uTexel: { value: new THREE.Vector2() }, uAddK: { value: 1 } },
            depthTest: false,
            depthWrite: false,
        });
        for (let i = 0; i < ENVIRONMENT.bloomLevels; i++) {
            this.levels.push(target(1, 1));
            this.ups.push(target(1, 1));
        }
    }

    /** Sizes the screen-sized targets (only when the canvas size changes) and the flow bake (once). */
    resize(width: number, height: number, bakeTexPx: number) {
        if (this.far.width !== width || this.far.height !== height) {
            for (const rt of [this.far, this.near, this.light]) rt.setSize(width, height);
            let w = width;
            let h = height;
            for (let i = 0; i < this.levels.length; i++) {
                w = Math.max(1, w >> 1);
                h = Math.max(1, h >> 1);
                this.levels[i].setSize(w, h);
                this.ups[i].setSize(w, h);
            }
            this.cloudAcc = 1; // redraw both cloud layers now
            this.cloudTick = 0;
        }
        if (!this.baked) {
            const a = ENVIRONMENT.area;
            const bw = Math.round(a.width * bakeTexPx);
            const bh = Math.round(a.height * bakeTexPx);
            for (const rt of this.flow) rt.setSize(bw, bh);
        }
    }

    private pass(gl: THREE.WebGLRenderer, material: THREE.Material, out: THREE.WebGLRenderTarget) {
        this.quad.material = material;
        gl.setRenderTarget(out);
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
            for (let i = 0; i < this.flow.length; i++) {
                this.bake.uniforms.uPair.value = i;
                this.pass(gl, this.bake, this.flow[i]);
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

        // Light target: filaments, embers and the portrait's glow, every frame.
        (this.ribbons.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
        const em = (this.embers.material as THREE.ShaderMaterial).uniforms;
        em.uTime.value = time;
        em.uTexPx.value = this.texPx;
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
        for (const rt of [...this.flow, this.far, this.near, this.light, ...this.levels, ...this.ups]) rt.dispose();
        this.noise.dispose();
        this.guides.path.dispose();
        this.guides.look.dispose();
        for (const m of [this.bake, this.cloud, this.down, this.up]) m.dispose();
        for (const o of [this.ribbons, this.embers, this.glow]) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
        }
        this.quad.geometry.dispose();
    }
}
