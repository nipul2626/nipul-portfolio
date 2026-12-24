import * as THREE from "three";
import { EFFECTS, INTERACTION, TERRAIN } from "@/config/arrival";
import { EMITTERS, KNF, KNOTG, NCH, NE, NG, NSTR, PP, STRANDS, chainData, chainLen, guideData, guideHue, hashJS } from "./fxData";
import { fxBus } from "./fxBus";
import {
    BGROUND_FS,
    BHAZE_FS,
    BHAZE_VS,
    BLOOMCOMP_FS,
    DOWN_FS,
    FLOWMAP_FS,
    GLOW_FS,
    GLOW_VS,
    LAMP_FS,
    LAMP_VS,
    NEB_FS,
    NORMAL_BLUR_FS,
    NORMAL_RAW_FS,
    NSEG,
    PPART_FS,
    PPART_VS,
    ROCKSRC_FS,
    STARSRC_FS,
    STARSRC_VS,
    STRAND_FS,
    STRAND_VS,
    SUNSRC_FS,
    UP_FS,
    VS_FULL,
} from "./fxShaders";
import { PXU } from "@/config/arrival";

type Rect = readonly [number, number, number, number];
type Uniforms = Record<string, THREE.IUniform>;
const U = <T,>(value: T): THREE.IUniform<T> => ({ value });
const rectV = (r: Rect) => new THREE.Vector4(r[0], r[1], r[2], r[3]);

const ADD: Partial<THREE.ShaderMaterialParameters> = {
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
};

function raw(vs: string, fs: string, uniforms: Uniforms, extra: Partial<THREE.ShaderMaterialParameters> = {}) {
    return new THREE.RawShaderMaterial({
        vertexShader: vs,
        fragmentShader: fs,
        uniforms,
        glslVersion: THREE.GLSL3,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
        ...extra,
    });
}

function makeRT(w: number, h: number, count = 1) {
    const r = new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        count,
    });
    for (const t of r.textures) t.colorSpace = THREE.NoColorSpace;
    return r;
}

function dataTexture(data: Float32Array, w: number, h: number) {
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
}

/** 256 x 256 value noise (red; green is the same noise shifted), the lattice every effect shader reads. */
function noiseTexture() {
    const N = 256;
    const R = new Uint8Array(N * N);
    let sd = 123456789;
    for (let i = 0; i < N * N; i++) {
        sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0;
        R[i] = sd >>> 24;
    }
    const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
            const o = (y * N + x) * 4;
            d[o] = R[y * N + x];
            d[o + 1] = R[((y - 17 + N) % N) * N + ((x - 37 + N) % N)];
            d[o + 2] = 0;
            d[o + 3] = 255;
        }
    const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
}

/** Pixels of an image (the terrain depth picture), read once to find the depth under each glow site. */
function readPixels(tex: THREE.Texture) {
    const img = tex.image as { width: number; height: number } & CanvasImageSource;
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, img.width, img.height);
}

/** Glow-site table: 3 texels per site (position and depth, cycle, colour/height) as the shaders expect. Depth is the terrain's own at the site. */
function emitterTexture(depth: THREE.Texture) {
    const px = readPixels(depth);
    const rect = TERRAIN.rect;
    const zAt = (x: number, y: number) => {
        if (!px) return null;
        const ix = Math.round(((x - rect.x) / rect.width) * px.width - 0.5);
        const iy = Math.round(((y - rect.y) / rect.height) * px.height - 0.5);
        if (ix < 0 || iy < 0 || ix >= px.width || iy >= px.height) return null;
        const o = (iy * px.width + ix) * 4;
        if (px.data[o + 3] < 128) return null;
        return (px.data[o] / 255 + px.data[o + 1] / 255 / 255) * 1500;
    };
    const data = new Float32Array(3 * NE * 4);
    EMITTERS.forEach((E, e) => {
        const [x, y, H, rad, per, plume, dens, cb, spr, inten] = E;
        let z = zAt(x, y);
        let yy = y;
        for (let k = 0; z === null && k < 60; k++) {
            yy += 1;
            z = zAt(x, yy);
        }
        if (z === null) {
            z = 600;
            yy = y;
        }
        const o = e * 12;
        data.set([x, yy, z, rad], o);
        const perS = per * 1.6;
        data.set([perS, hashJS(e, 77) * perS, plume, dens], o + 4);
        data.set([cb, H, spr, inten], o + 8);
    });
    return dataTexture(data, 3, NE);
}

interface StarRow {
    x: number;
    y: number;
    s: [number, number, number];
    c: [number, number, number];
    lum: number;
    enc: [number, number, number];
}
const aces = (v: number) => Math.min(1, Math.max(0, (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14)));

/** Stars of the project's list with the colour and luminance they have in the approved frame. */
function starRows(file: string): StarRow[] {
    const data = JSON.parse(file) as { stars: number[][] };
    return data.stars.map((r) => {
        const lin = [aces(r[5] + r[2]), aces(r[6] + r[3]), aces(r[7] + r[4])] as [number, number, number];
        return {
            x: r[0],
            y: r[1],
            s: [r[2], r[3], r[4]],
            c: [r[5], r[6], r[7]],
            lum: 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2],
            enc: [Math.pow(lin[0], 1 / 2.2), Math.pow(lin[1], 1 / 2.2), Math.pow(lin[2], 1 / 2.2)],
        };
    });
}

interface Pass {
    scene: THREE.Scene;
    material: THREE.RawShaderMaterial;
    mesh: THREE.Mesh;
}
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

function pass(geometry: THREE.BufferGeometry, material: THREE.RawShaderMaterial): Pass {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    return { scene, material, mesh };
}

/** A bloom pyramid: six downsampled levels and five tent-filtered levels back up, over one design-pixel rectangle, at half resolution. */
class Pyramid {
    down: THREE.WebGLRenderTarget[] = [];
    up: THREE.WebGLRenderTarget[] = [];
    constructor(
        readonly rect: Rect,
        scale = 0.5,
    ) {
        let w = Math.max(8, Math.round(rect[2] * scale));
        let h = Math.max(8, Math.round(rect[3] * scale));
        for (let i = 0; i < 6; i++) {
            this.down.push(makeRT(w, h));
            if (i < 5) this.up.push(makeRT(w, h));
            w = Math.max(2, w >> 1);
            h = Math.max(2, h >> 1);
        }
    }
    get texture() {
        return this.up[0].texture;
    }
    dispose(keepResult: boolean) {
        this.down.forEach((r) => r.dispose());
        this.up.forEach((r, i) => {
            if (!(keepResult && i === 0)) r.dispose();
        });
    }
}

export interface RigOptions {
    gl: THREE.WebGLRenderer;
    colour: THREE.Texture;
    depth: THREE.Texture;
    stars: string;
    tier: "high" | "medium" | "low";
    /** Pixels of the screen per design pixel, so the effects are never drawn finer than the screen shows them. */
    density: number;
    tune?: Partial<typeof EFFECTS.tune>;
}

/**
 * Everything the cosmic effects draw: no React, no rendering of its own. `update(t)` redraws the animated textures for clock time t;
 * the backdrop and terrain shaders add them to their pictures (see fxBus.ts).
 */
export class EffectsRig {
    readonly gl: THREE.WebGLRenderer;
    readonly lampMesh: THREE.Mesh;
    private opts: RigOptions;
    private tune: typeof EFFECTS.tune;
    private scale: number;
    private dynamicBloom: boolean;
    private baked = false;
    private lastT = Number.NaN;
    private disposed = false;
    private slow = { acc: 0, n: 0 };

    // shared uniform objects
    private uT = U(0);
    /** The cursor as the nebula sees it: x, y (design px), presence 0..1, sigma; and the response strengths (see INTERACTION.nebula). */
    private uCur = U(new THREE.Vector4(0, 0, 0, INTERACTION.nebula.sigma));
    private uCurK = U(new THREE.Vector4(INTERACTION.nebula.swirl, INTERACTION.nebula.wobble, INTERACTION.nebula.cloudGain, INTERACTION.nebula.strandGain));
    private uPlanet = U(new THREE.Vector3(EFFECTS.planet.x, EFFECTS.planet.y, EFFECTS.planet.r));
    private base: Uniforms;

    // textures and targets
    private noise: THREE.DataTexture;
    private guideTex: THREE.DataTexture;
    private guideHueTex: THREE.DataTexture;
    private spineTex: THREE.DataTexture;
    private emTex: THREE.DataTexture;
    private flowRT: THREE.WebGLRenderTarget;
    private normalRT: THREE.WebGLRenderTarget;
    private skyRT!: THREE.WebGLRenderTarget;
    private groundRT!: THREE.WebGLRenderTarget;
    private compRT: THREE.WebGLRenderTarget;
    private plasmaPyr: Pyramid;
    private bluePyr: Pyramid;
    private sunPyr: Pyramid | null = null;
    private smallPyr: Pyramid | null = null;

    // passes
    private flowPass: Pass;
    private normalPass: Pass;
    private blurPass: Pass;
    private sunPass: Pass;
    private rockPass: Pass;
    private starsPass: Pass;
    private skyScene = new THREE.Scene();
    private groundScene = new THREE.Scene();
    private downPass: Pass;
    private upPass: Pass;
    private compPass: Pass;
    private skyMaterials: THREE.RawShaderMaterial[] = [];
    private groundMaterials: THREE.RawShaderMaterial[] = [];
    private geometries: THREE.BufferGeometry[] = [];
    private materials: THREE.Material[] = [];
    private textures: THREE.Texture[] = [];
    private lampGeometry: THREE.InstancedBufferGeometry;
    private lampAttr: THREE.InstancedBufferAttribute;
    /** Minimum strand width in design pixels: 0 at full resolution, 1/scale below it, so thin filaments stay continuous in a reduced-resolution target. */
    private readonly minStrandWidth: THREE.IUniform<number> = { value: 0 };
    private saved = { colour: new THREE.Color(), alpha: 1 };

    constructor(opts: RigOptions) {
        this.opts = opts;
        this.gl = opts.gl;
        this.tune = { ...EFFECTS.tune, ...(opts.tune ?? {}) };
        const tier = EFFECTS.tiers[opts.tier];
        this.scale = Math.max(EFFECTS.adapt.minScale, Math.min(tier.scale, Math.max(0.5, opts.density)));
        this.minStrandWidth.value = this.scale < 0.999 ? 1 / this.scale : 0;
        this.dynamicBloom = tier.dynamicBloom;
        const R = EFFECTS.rects;
        const { colour, depth } = opts;

        // ------------------------------------------------------------------ data textures
        this.noise = noiseTexture();
        this.guideTex = dataTexture(guideData, 24, NG);
        this.guideHueTex = dataTexture(guideHue, 24, NG);
        this.spineTex = dataTexture(chainData, NCH, 4);
        this.emTex = emitterTexture(depth);
        this.textures.push(this.noise, this.guideTex, this.guideHueTex, this.spineTex, this.emTex);

        this.flowRT = makeRT(R.nebula[2] / 2, R.nebula[3] / 2, 2);
        this.normalRT = makeRT(R.normals[2], R.normals[3]);
        const RECT_ALL: Rect = [-206, -92, 1788, 1014];
        this.compRT = makeRT(RECT_ALL[2] / 2, RECT_ALL[3] / 2);
        this.plasmaPyr = new Pyramid(R.bloomPlasma);
        this.bluePyr = new Pyramid(R.bloomBlue);
        this.allocate();

        // ------------------------------------------------------------------ shared uniforms
        this.base = {
            uView: U(new THREE.Vector4()),
            uRes: U(new THREE.Vector2()),
            uT: this.uT,
            uCur: this.uCur,
            uCurK: this.uCurK,
            uPlanet: this.uPlanet,
            uBase: U(colour),
            uDepth: U(depth),
            uNormal: U(this.normalRT.texture),
            uRectB: U(rectV([TERRAIN.rect.x, TERRAIN.rect.y, TERRAIN.rect.width, TERRAIN.rect.height])),
            uRectD: U(rectV([TERRAIN.rect.x, TERRAIN.rect.y, TERRAIN.rect.width, TERRAIN.rect.height])),
            uRectN: U(rectV(R.normals)),
            uNoise: U(this.noise),
            uEm: U(this.emTex),
        };
        const own = (extra: Uniforms = {}, view?: Rect): Uniforms => ({
            ...this.base,
            uView: U(view ? rectV(view) : new THREE.Vector4()),
            uRes: U(new THREE.Vector2()),
            ...extra,
        });

        const quad = new THREE.PlaneGeometry(2, 2);
        this.geometries.push(quad);

        // ------------------------------------------------------------------ one-off bakes
        this.flowPass = pass(quad, raw(VS_FULL, FLOWMAP_FS, { uSp: U(this.spineTex), uRect: U(rectV(R.nebula)), uN: U(NCH) }, { blending: THREE.NoBlending }));
        this.normalPass = pass(quad, raw(VS_FULL, NORMAL_RAW_FS, own({}, R.normals), { blending: THREE.NoBlending }));
        this.blurPass = pass(quad, raw(VS_FULL, NORMAL_BLUR_FS, { uS: U(null), uDir: U(new THREE.Vector2()), uFinal: U(0) }, { blending: THREE.NoBlending }));
        this.sunPass = pass(
            quad,
            raw(VS_FULL, SUNSRC_FS, { uView: U(rectV(R.bloomSun)), uRes: U(new THREE.Vector2(R.bloomSun[2], R.bloomSun[3])), uT: this.uT, uBk: U(null), uRectBk: U(rectV([-206, -92, 1788, 1014])), uSun: U(new THREE.Vector2(EFFECTS.sun.x, EFFECTS.sun.y)), uSunK: U(EFFECTS.sources.sun) }, { blending: THREE.NoBlending }),
        );
        this.rockPass = pass(
            quad,
            raw(VS_FULL, ROCKSRC_FS, own({ uRockK: U(EFFECTS.sources.rock) }, RECT_ALL), { ...ADD }),
        );
        (this.rockPass.material.uniforms.uRes.value as THREE.Vector2).set(RECT_ALL[2], RECT_ALL[3]);

        // stars
        const rows = starRows(opts.stars);
        const starGeometry = new THREE.InstancedBufferGeometry();
        starGeometry.index = quad.index;
        starGeometry.setAttribute("position", quad.getAttribute("position"));
        starGeometry.setAttribute("iPos", new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => [r.x, r.y])), 2));
        starGeometry.setAttribute("iS", new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.s)), 3));
        starGeometry.setAttribute("iC", new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.c)), 3));
        starGeometry.instanceCount = rows.length;
        this.geometries.push(starGeometry);
        this.starsPass = pass(
            starGeometry,
            raw(
                STARSRC_VS,
                STARSRC_FS,
                {
                    uView: U(rectV(RECT_ALL)),
                    uRes: U(new THREE.Vector2(RECT_ALL[2], RECT_ALL[3])),
                    uT: this.uT,
                    uPlanet: this.uPlanet,
                    uBase: U(colour),
                    uDepth: U(depth),
                    uNormal: U(this.normalRT.texture),
                    uRectB: this.base.uRectB,
                    uRectD: this.base.uRectD,
                    uRectN: this.base.uRectN,
                    uSun: U(new THREE.Vector2(EFFECTS.sun.x, EFFECTS.sun.y)),
                    uPlanetC: U(new THREE.Vector2(EFFECTS.planet.x, EFFECTS.planet.y)),
                    uPlanetR: U(EFFECTS.planet.r),
                    uStarK: U(EFFECTS.sources.star),
                },
                { ...ADD },
            ),
        );

        // ------------------------------------------------------------------ the animated sky layer (additive)
        const gainSky = U(this.tune.plasmaGain);
        const skyOwn = (extra: Uniforms) => own(extra, R.sky);
        const addSky = (geometry: THREE.BufferGeometry, vs: string, fs: string, extra: Uniforms) => {
            const m = raw(vs, fs, skyOwn(extra), { ...ADD });
            const mesh = new THREE.Mesh(geometry, m);
            mesh.frustumCulled = false;
            this.skyScene.add(mesh);
            this.skyMaterials.push(m);
            return m;
        };
        const guideUniforms = { uGuide: U(this.guideTex), uGuide2: U(this.guideHueTex) };
        addSky(quad, VS_FULL, NEB_FS, {
            uFM0: U(this.flowRT.textures[0]),
            uFM1: U(this.flowRT.textures[1]),
            uNebRect: U(rectV(R.nebula)),
            uLen: U(new THREE.Vector4(chainLen[0], chainLen[1], chainLen[2], chainLen[3])),
            uGain: U(this.tune.cloudGain),
        });

        // strands: instanced triangle strips, three passes (soft body, mid, hot core)
        const nV = (NSEG + 1) * 2;
        const strandGeometry = new THREE.InstancedBufferGeometry();
        const idx: number[] = [];
        for (let k = 0; k < nV - 2; k++) idx.push(k, k + 1, k + 2);
        strandGeometry.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1));
        strandGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(nV * 3), 3));
        const strandData = new Float32Array(NSTR * 16);
        STRANDS.forEach((s, i) => strandData.set(s, i * 16));
        const strandBuf = new THREE.InstancedInterleavedBuffer(strandData, 16, 1);
        (["aA", "aB", "aC", "aD"] as const).forEach((n, i) => strandGeometry.setAttribute(n, new THREE.InterleavedBufferAttribute(strandBuf, 4, i * 4)));
        strandGeometry.instanceCount = NSTR;
        this.geometries.push(strandGeometry);
        const passes: [number[], number, number, number][] = [
            [[1.0, 0.4, 0.28], 6.0, 1.7, 0.055],
            [[1.0, 0.75, 0.55], 2.8, 2.4, 0.3],
            [[1.0, 1.0, 1.0], 1.0, 4.2, 1.4],
        ];
        for (const [tint, bodyW, profK, gain] of passes) {
            addSky(strandGeometry, STRAND_VS, STRAND_FS, {
                ...guideUniforms,
                uKn: U(KNF),
                uPulseK: U(this.tune.pulseGain),
                uPassTint: U(new THREE.Vector3(...tint)),
                uBodyW: U(bodyW),
                uMinW: this.minStrandWidth,
                uProfK: U(profK),
                uGain: U(gain * this.tune.plasmaGain),
                uPass: U(0),
            });
        }

        // plasma particles: flow, converge, sparks
        const ppGeometry = new THREE.InstancedBufferGeometry();
        ppGeometry.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 1, 3, 2]), 1));
        ppGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
        const ppBuf = new THREE.InstancedInterleavedBuffer(PP.d, 8, 1);
        ppGeometry.setAttribute("aA", new THREE.InterleavedBufferAttribute(ppBuf, 4, 0));
        ppGeometry.setAttribute("aB", new THREE.InterleavedBufferAttribute(ppBuf, 4, 4));
        ppGeometry.instanceCount = PP.n;
        this.geometries.push(ppGeometry);
        addSky(ppGeometry, PPART_VS, PPART_FS, { uGuide: U(this.guideTex), uGain: U(0.8 * this.tune.plasmaGain) });

        // sunrise halos, knot glows, star sparkle: one instanced draw
        const glows: { q: number[]; c: number[]; p: number[] }[] = [];
        const sg = this.tune.sunGlow;
        glows.push({ q: [850, 330, 250, 190], c: [1.0, 0.4, 0.34, 0.026 * sg], p: [0, 0, 0, 0] });
        glows.push({ q: [860, 322, 130, 110], c: [1.0, 0.36, 0.06, 0.1 * sg], p: [1, 0, 0, 0] });
        glows.push({ q: [858, 352, 50, 42], c: [1.0, 0.6, 0.2, 0.085 * sg], p: [0, 0, 0, 0] });
        for (const k of KNOTG) glows.push({ q: [k[0], k[1], k[2], k[2]], c: [k[4][0], k[4][1], k[4][2], 0.75 * k[3]], p: [2, 1, 0, 0] });
        const sparkle = rows
            .filter((r) => r.x > 4 && r.y > 4 && r.x < 1372 && r.y < 764 && Math.hypot(r.x - EFFECTS.planet.x, r.y - EFFECTS.planet.y) >= EFFECTS.planet.r + 18 && Math.hypot(r.x - EFFECTS.sun.x, r.y - EFFECTS.sun.y) >= 190 && r.lum >= 0.6)
            .sort((a, b) => b.lum - a.lum)
            .slice(0, 8);
        sparkle.forEach((s, i) => {
            const big = i < 4;
            const sz = big ? 8 : 5;
            glows.push({ q: [s.x, s.y, sz, sz], c: [0.8 + 0.2 * s.enc[0], 0.82 + 0.15 * s.enc[1], 1.0, big ? 0.1 : 0.055], p: [big ? 3 : 2, 2, i, 0] });
        });
        const glowGeometry = new THREE.InstancedBufferGeometry();
        glowGeometry.index = quad.index;
        glowGeometry.setAttribute("position", quad.getAttribute("position"));
        glowGeometry.setAttribute("iQ", new THREE.InstancedBufferAttribute(new Float32Array(glows.flatMap((g) => g.q)), 4));
        glowGeometry.setAttribute("iC", new THREE.InstancedBufferAttribute(new Float32Array(glows.flatMap((g) => g.c)), 4));
        glowGeometry.setAttribute("iP", new THREE.InstancedBufferAttribute(new Float32Array(glows.flatMap((g) => g.p)), 4));
        glowGeometry.instanceCount = glows.length;
        this.geometries.push(glowGeometry);
        addSky(glowGeometry, GLOW_VS, GLOW_FS, { uGlowGain: gainSky });

        // ------------------------------------------------------------------ the cold terrain luminescence layer (additive)
        const groundOwn = (extra: Uniforms) => own(extra, R.ground);
        const gm = raw(VS_FULL, BGROUND_FS, groundOwn({ uNE: U(NE), uGain: U(1.3 * this.tune.blueGain) }), { ...ADD });
        const gMesh = new THREE.Mesh(quad, gm);
        gMesh.frustumCulled = false;
        this.groundScene.add(gMesh);
        this.groundMaterials.push(gm);
        const hazeGeometry = new THREE.InstancedBufferGeometry();
        hazeGeometry.index = quad.index;
        hazeGeometry.setAttribute("position", quad.getAttribute("position"));
        hazeGeometry.instanceCount = NE;
        this.geometries.push(hazeGeometry);
        const hm = raw(BHAZE_VS, BHAZE_FS, groundOwn({ uGain: U(0.34 * this.tune.blueGain * this.tune.hazeBlue) }), { ...ADD });
        const hMesh = new THREE.Mesh(hazeGeometry, hm);
        hMesh.frustumCulled = false;
        this.groundScene.add(hMesh);
        this.groundMaterials.push(hm);

        // ------------------------------------------------------------------ bloom
        this.downPass = pass(quad, raw(VS_FULL, DOWN_FS, { uS: U(null), uSrcRect: U(new THREE.Vector4()), uDstRect: U(new THREE.Vector4()), uStep: U(new THREE.Vector2(1, 1)) }, { blending: THREE.NoBlending }));
        this.upPass = pass(quad, raw(VS_FULL, UP_FS, { uLo: U(null), uHi: U(null), uTexel: U(new THREE.Vector2()), uWLo: U(0), uWHi: U(1) }, { blending: THREE.NoBlending }));
        this.compPass = pass(
            quad,
            raw(
                VS_FULL,
                BLOOMCOMP_FS,
                {
                    uP: U(this.plasmaPyr.texture),
                    uB: U(this.bluePyr.texture),
                    uS: U(null),
                    uM: U(null),
                    uRP: U(rectV(R.bloomPlasma)),
                    uRB: U(rectV(R.bloomBlue)),
                    uRS: U(rectV(R.bloomSun)),
                    uRM: U(rectV(RECT_ALL)),
                    uDst: U(rectV(RECT_ALL)),
                    uG: U(new THREE.Vector4(this.tune.bloomPlasma, this.tune.bloomBlue, this.tune.bloomSun, this.tune.bloomSmall)),
                    uPlanet: this.uPlanet,
                },
                { blending: THREE.NoBlending },
            ),
        );

        // ------------------------------------------------------------------ lamp halos (drawn in the scene, over the astronaut)
        const lampQuad = new THREE.PlaneGeometry(1, 1);
        this.lampGeometry = new THREE.InstancedBufferGeometry();
        this.lampGeometry.index = lampQuad.index;
        this.lampGeometry.setAttribute("position", lampQuad.getAttribute("position"));
        this.lampAttr = new THREE.InstancedBufferAttribute(new Float32Array(16), 4);
        this.lampAttr.setUsage(THREE.DynamicDrawUsage);
        this.lampGeometry.setAttribute("iLamp", this.lampAttr);
        this.lampGeometry.instanceCount = 0;
        const lampMaterial = new THREE.ShaderMaterial({
            vertexShader: LAMP_VS,
            fragmentShader: LAMP_FS,
            uniforms: { uHalf: U(40), uPxu: U(PXU), uE: U(new THREE.Vector3(...EFFECTS.lamps.energy)), uK: U(this.tune.bloomSmall), uGain: U(0.72) },
            transparent: true,
            depthTest: false,
            depthWrite: false,
            blending: THREE.CustomBlending,
            blendEquation: THREE.AddEquation,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneMinusSrcColorFactor,
            toneMapped: false,
        });
        this.materials.push(lampMaterial);
        this.geometries.push(this.lampGeometry, lampQuad);
        this.lampMesh = new THREE.Mesh(this.lampGeometry, lampMaterial);
        this.lampMesh.frustumCulled = false;
        this.lampMesh.renderOrder = 6;
        this.lampMesh.visible = false;
        this.lampMesh.name = "lamp-halos";

        for (const p of [this.flowPass, this.normalPass, this.blurPass, this.sunPass, this.rockPass, this.starsPass, this.downPass, this.upPass, this.compPass]) this.materials.push(p.material);
        this.materials.push(...this.skyMaterials, ...this.groundMaterials);
        this.applyResolutions();
        this.publishTextures();
    }

    /** (Re)creates the two animated textures at the current scale. */
    private allocate() {
        const R = EFFECTS.rects;
        this.skyRT?.dispose();
        this.groundRT?.dispose();
        this.skyRT = makeRT(R.sky[2] * this.scale, R.sky[3] * this.scale);
        this.groundRT = makeRT(R.ground[2] * this.scale, R.ground[3] * this.scale);
        this.applyResolutions();
        this.lastT = Number.NaN;
    }

    private applyResolutions() {
        for (const m of this.skyMaterials) (m.uniforms.uRes.value as THREE.Vector2).set(this.skyRT.width, this.skyRT.height);
        for (const m of this.groundMaterials) (m.uniforms.uRes.value as THREE.Vector2).set(this.groundRT.width, this.groundRT.height);
    }

    private publishTextures() {
        const R = EFFECTS.rects;
        fxBus.sky.value = this.skyRT.texture;
        fxBus.ground.value = this.groundRT.texture;
        fxBus.bloom.value = this.compRT.texture;
        fxBus.rSky.value.set(...R.sky);
        fxBus.rGround.value.set(...R.ground);
        fxBus.rBloom.value.set(-206, -92, 1788, 1014);
    }

    get currentScale() {
        return this.scale;
    }

    /** True once the one-off bakes are done and the first animated frame has been drawn. */
    get ready() {
        return this.baked && !Number.isNaN(this.lastT);
    }

    setScale(s: number) {
        if (this.disposed) return;
        this.scale = s;
        this.minStrandWidth.value = s < 0.999 ? 1 / s : 0;
        this.allocate();
        this.publishTextures();
    }

    // ---------------------------------------------------------------------------------------------------- drawing helpers
    private begin() {
        const gl = this.gl;
        this.saved.colour.copy(gl.getClearColor(new THREE.Color()));
        this.saved.alpha = gl.getClearAlpha();
        gl.setClearColor(0x000000, 1);
    }
    private end(previous: THREE.WebGLRenderTarget | null, autoClear: boolean) {
        const gl = this.gl;
        gl.setRenderTarget(previous);
        gl.autoClear = autoClear;
        gl.setClearColor(this.saved.colour, this.saved.alpha);
    }
    private render(target: THREE.WebGLRenderTarget, scene: THREE.Scene, clear: boolean) {
        const gl = this.gl;
        gl.setRenderTarget(target);
        if (clear) gl.clear(true, false, false);
        gl.render(scene, cam);
    }

    private runPyramid(p: Pyramid, src: THREE.Texture, srcRect: Rect, weights: readonly number[]) {
        const down = this.downPass.material.uniforms;
        for (let i = 0; i < 6; i++) {
            const dst = p.down[i];
            down.uS.value = i === 0 ? src : p.down[i - 1].texture;
            (down.uSrcRect.value as THREE.Vector4).copy(i === 0 ? rectV(srcRect) : rectV(p.rect));
            (down.uDstRect.value as THREE.Vector4).copy(rectV(p.rect));
            (down.uStep.value as THREE.Vector2).set(...(i === 0 ? ([1, 1] as const) : ([p.rect[2] / p.down[i - 1].width, p.rect[3] / p.down[i - 1].height] as const)));
            this.render(dst, this.downPass.scene, false);
        }
        const up = this.upPass.material.uniforms;
        for (let i = 4; i >= 0; i--) {
            const lo = i === 4 ? p.down[5] : p.up[i + 1];
            up.uLo.value = lo.texture;
            up.uHi.value = p.down[i].texture;
            (up.uTexel.value as THREE.Vector2).set(1 / lo.width, 1 / lo.height);
            up.uWLo.value = i === 4 ? weights[5] : 1.0;
            up.uWHi.value = weights[i];
            this.render(p.up[i], this.upPass.scene, false);
        }
    }

    private composeBloom() {
        const u = this.compPass.material.uniforms;
        u.uP.value = this.plasmaPyr.texture;
        u.uB.value = this.bluePyr.texture;
        u.uS.value = this.sunPyr?.texture ?? null;
        u.uM.value = this.smallPyr?.texture ?? null;
        this.render(this.compRT, this.compPass.scene, false);
    }

    /** Everything that never changes after load: the cloud flow map, terrain normals and the sunrise / star / rock-edge bloom. Needs the planet picture. */
    private bake() {
        const gl = this.gl;
        const R = EFFECTS.rects;
        const previous = gl.getRenderTarget();
        const autoClear = gl.autoClear;
        this.begin();
        gl.autoClear = false;
        try {
            // flow map of the cloud chains (two outputs)
            this.render(this.flowRT, this.flowPass.scene, false);

            // terrain normals: raw, then separable blur (x, y)
            const tmpA = makeRT(R.normals[2], R.normals[3]);
            const tmpB = makeRT(R.normals[2], R.normals[3]);
            (this.normalPass.material.uniforms.uRes.value as THREE.Vector2).set(R.normals[2], R.normals[3]);
            this.render(tmpA, this.normalPass.scene, false);
            const bu = this.blurPass.material.uniforms;
            bu.uS.value = tmpA.texture;
            (bu.uDir.value as THREE.Vector2).set(1 / R.normals[2], 0);
            bu.uFinal.value = 0;
            this.render(tmpB, this.blurPass.scene, false);
            bu.uS.value = tmpB.texture;
            (bu.uDir.value as THREE.Vector2).set(0, 1 / R.normals[3]);
            bu.uFinal.value = 1;
            this.render(this.normalRT, this.blurPass.scene, false);
            tmpA.dispose();
            tmpB.dispose();

            // sunrise highlight -> pyramid
            const bk = fxBus.backdrop.value;
            const sunSrc = makeRT(R.bloomSun[2], R.bloomSun[3]);
            if (bk) {
                this.sunPass.material.uniforms.uBk.value = bk;
                this.render(sunSrc, this.sunPass.scene, true);
            } else {
                gl.setRenderTarget(sunSrc);
                gl.clear(true, false, false);
            }
            this.sunPyr = new Pyramid(R.bloomSun);
            this.runPyramid(this.sunPyr, sunSrc.texture, R.bloomSun, EFFECTS.bloomWeights[2]);
            sunSrc.dispose();

            // stars + lit rock edges -> pyramid
            const all: Rect = [-206, -92, 1788, 1014];
            const smallSrc = makeRT(all[2], all[3]);
            gl.setRenderTarget(smallSrc);
            gl.clear(true, false, false);
            gl.render(this.starsPass.scene, cam);
            gl.render(this.rockPass.scene, cam);
            this.smallPyr = new Pyramid(all);
            this.runPyramid(this.smallPyr, smallSrc.texture, all, EFFECTS.bloomWeights[3]);
            smallSrc.dispose();
            this.sunPyr.dispose(true);
            this.smallPyr.dispose(true);
            this.baked = true;
        } finally {
            this.end(previous, autoClear);
        }
    }

    /** Redraws the animated textures for clock time `t` (seconds). Cheap to call every frame: nothing happens while the clock stands still. */
    /**
     * Feeds the cursor to the nebula. `presence` (0..1, zero for touch, no cursor and reduced motion) builds slowly and fades slower, and the
     * influence glides after the cursor, so the response is calm and returns on its own to the approved nebula. Call before `update`.
     */
    setCursor(x: number, y: number, presence: number, deltaSeconds: number) {
        const N = INTERACTION.nebula;
        const c = this.uCur.value;
        const dt = Math.min(Math.max(deltaSeconds, 0), 0.1);
        if (c.z === 0 && presence > 0) {
            c.x = x;
            c.y = y;
        }
        c.z += (presence - c.z) * (1 - Math.exp(-dt * (presence > c.z ? N.in : N.out)));
        if (presence === 0 && c.z < 1e-3) c.z = 0;
        if (presence > 0) {
            const k = 1 - Math.exp(-dt * N.follow);
            c.x += (x - c.x) * k;
            c.y += (y - c.y) * k;
        }
    }

    update(t: number) {
        if (this.disposed) return;
        if (!this.baked) {
            if (!fxBus.backdrop.value) return; // the planet picture is not there yet
            this.bake();
            this.lastT = Number.NaN;
        }
        if (t === this.lastT) return;
        this.lastT = t;
        this.uT.value = t;
        const gl = this.gl;
        const previous = gl.getRenderTarget();
        const autoClear = gl.autoClear;
        this.begin();
        gl.autoClear = false;
        try {
            this.render(this.groundRT, this.groundScene, true);
            this.render(this.skyRT, this.skyScene, true);
            if (this.dynamicBloom) {
                const R = EFFECTS.rects;
                this.runPyramid(this.plasmaPyr, this.skyRT.texture, R.sky, EFFECTS.bloomWeights[0]);
                this.runPyramid(this.bluePyr, this.groundRT.texture, R.ground, EFFECTS.bloomWeights[1]);
            }
            this.composeBloom();
        } finally {
            this.end(previous, autoClear);
        }
        fxBus.frame.value = Math.floor(t * 60) % 997;
    }

    /** Frame-time watchdog: after `frames` frames averaging more than `slowMs`, the plasma and glow textures are redrawn at a smaller scale. */
    watch(deltaSeconds: number) {
        const a = EFFECTS.adapt;
        this.slow.acc += deltaSeconds * 1000;
        this.slow.n++;
        if (this.slow.n < a.frames) return;
        const avg = this.slow.acc / this.slow.n;
        this.slow.acc = 0;
        this.slow.n = 0;
        if (avg > a.slowMs && this.scale > a.minScale + 1e-6) this.setScale(Math.max(a.minScale, this.scale * a.step));
    }

    /** Lamp halos follow the lamps: positions (world) and strengths come from the astronaut through fxBus. */
    updateLamps() {
        const n = fxBus.lampCount;
        const a = this.lampAttr.array as Float32Array;
        for (let i = 0; i < n; i++) {
            const p = fxBus.lampPos[i];
            a[i * 4] = p.x;
            a[i * 4 + 1] = p.y;
            a[i * 4 + 2] = p.z;
            a[i * 4 + 3] = fxBus.lampStrength[i];
        }
        this.lampAttr.needsUpdate = true;
        this.lampGeometry.instanceCount = n;
        this.lampMesh.visible = n > 0 && fxBus.on.value > 0.5;
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.textures.forEach((t) => t.dispose());
        this.geometries.forEach((g) => g.dispose());
        this.materials.forEach((m) => m.dispose());
        for (const r of [this.flowRT, this.normalRT, this.skyRT, this.groundRT, this.compRT]) r.dispose();
        this.plasmaPyr.dispose(false);
        this.bluePyr.dispose(false);
        this.sunPyr?.dispose(false);
        this.smallPyr?.dispose(false);
        fxBus.on.value = 0;
    }
}

//hii