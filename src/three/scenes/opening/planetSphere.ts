/**
 * Phase 3B: the whole Earth, for the approach. Arrival shows only the part of its planet inside the frame (the limb around the sunrise); to
 * travel toward it from far away the opening needs the whole sphere. This draws Arrival's own planet shader (planet.glsl.ts, unchanged,
 * read only) into a texture covering the whole globe, its atmosphere and the sunrise, with the same constants, the same textures (the
 * very texture objects Arrival loaded, never changed or freed here) and the same animated values at Arrival's held clock time, so where
 * the two overlap the picture is Arrival's own.
 *
 * The shader is expensive, so the texture is drawn once, in horizontal bands, one per frame, as soon as Arrival's backdrop has drawn its
 * first picture (under the boot screen, before ENTER). Arrival's clock is held until the reveal, so the picture stays right.
 */
import * as THREE from "three";
import { MOTION } from "@/config/arrival";
import { PLANET_FRAG, PLANET_VERT } from "../arrival/planet.glsl";
import { PLANET_REST_MATRIX, PLANET_UNIFORMS } from "../arrival/planetParams";
import { wave } from "../arrival/motion";

/** The design-pixel rectangle drawn: the globe (centre 1404, 1045.8, radius 875.4) with its atmosphere, and the sunrise's glow. */
export const SPHERE_RECT = { x: 165, y: -295, width: 2305, height: 2285 } as const;

/** Texels per design pixel, by quality tier. */
const DETAIL = { high: 0.65, medium: 0.5, low: 0.38 } as const;
export type SphereQuality = keyof typeof DETAIL;
/** The texture is drawn in this many horizontal bands, one per frame (each is smaller than a band of Arrival's own backdrop). */
const BANDS = 8;

/** Same values as Arrival's Backdrop (hazeLattice): the approved horizon-haze noise lattice, in double precision. */
function hazeLattice() {
    const out: number[] = [];
    for (let ix = -2; ix <= 4; ix++) {
        for (let iy = 9; iy <= 19; iy++) {
            const v = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453;
            out.push(v - Math.floor(v));
        }
    }
    return out;
}

/** Same as Arrival's Backdrop (spinInto): the rest orientation turned about the globe's own axis by `deg`. */
function spinInto(out: THREE.Matrix3, deg: number) {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const m = PLANET_REST_MATRIX as unknown as number[];
    const o = out.elements;
    for (let i = 0; i < 3; i++) {
        const x = m[i * 3];
        const y = m[i * 3 + 1];
        const z = m[i * 3 + 2];
        o[i * 3] = c * x + s * z;
        o[i * 3 + 1] = y;
        o[i * 3 + 2] = -s * x + c * z;
    }
}

export interface PlanetSphere {
    texture: THREE.Texture;
    /** Draws the next band at Arrival's clock time `t` (the opening holds that clock, so it does not change). True once all are drawn. */
    drawBand: (gl: THREE.WebGLRenderer, t: number) => boolean;
    done: () => boolean;
    /** Draws it again from the first band (after a lost graphics context comes back, its texture is empty). */
    reset: () => void;
    dispose: () => void;
}

export function createPlanetSphere(textures: THREE.Texture[], quality: SphereQuality): PlanetSphere {
    const [day, night, pack, net] = textures;
    const scale = DETAIL[quality];
    const width = Math.round(SPHERE_RECT.width * scale);
    const height = Math.round(SPHERE_RECT.height * scale);
    const U = PLANET_UNIFORMS;
    const rest = new THREE.Matrix3().fromArray(PLANET_REST_MATRIX as unknown as number[]);
    const material = new THREE.ShaderMaterial({
        vertexShader: PLANET_VERT,
        fragmentShader: PLANET_FRAG,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
            uDay: { value: day },
            uNight: { value: night },
            uPack: { value: pack },
            uNet: { value: net },
            // Texels per design pixel: the shader's design coordinates are rect.xy + fragment / uScale.
            uScale: { value: height / SPHERE_RECT.height },
            uRect: { value: new THREE.Vector4(SPHERE_RECT.x, SPHERE_RECT.y, SPHERE_RECT.width, SPHERE_RECT.height) },
            uStars: { value: 0 },
            uHN: { value: hazeLattice() },
            uGeo: { value: rest.clone() },
            uGeoCloud: { value: rest.clone() },
            uGeo0: { value: rest.clone() },
            uAtm: { value: new THREE.Vector3(1, 1, 1) },
            uRimG: { value: 1 },
            uSunMul: { value: new THREE.Vector4(1, 1, 1, 1) },
            uCity: { value: 2 },
            uAlbMean: { value: U.uAlbMean },
            uR0: { value: U.uR0 },
            uSunPos: { value: [...U.uSunPos] },
            uBand: { value: [...U.uBand] },
            uLs: { value: [...U.uLs] },
            uLc: { value: [...U.uLc] },
            uG: { value: [...U.uG] },
            uS: { value: [...U.uS] },
            uA: { value: [...U.uA] },
            uDeep: { value: new THREE.Vector3(...U.uDeep) },
            uCs: { value: [...U.uCs] },
            uCc: { value: [...U.uCc] },
            uCn: { value: [...U.uCn] },
            uCh: { value: [...U.uCh] },
            uCo: { value: [...U.uCo] },
            uCo2: { value: [...U.uCo2] },
            uCr: { value: [...U.uCr] },
            uCa: { value: [...U.uCa] },
        },
    });
    const scene = new THREE.Scene();
    const quadGeometry = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(quadGeometry, material);
    quad.frustumCulled = false;
    scene.add(quad);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const target = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        generateMipmaps: false,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
    });
    target.texture.colorSpace = THREE.NoColorSpace;

    /** The same animated values as Arrival's Backdrop at clock time t (Backdrop.setState). */
    const setState = (t: number) => {
        const u = material.uniforms;
        spinInto(u.uGeo.value as THREE.Matrix3, -(t * MOTION.earth.speed));
        spinInto(u.uGeoCloud.value as THREE.Matrix3, -(t * MOTION.earth.speed * 1.4));
        const [r, g, b] = MOTION.atmosphere.scatter;
        (u.uAtm.value as THREE.Vector3).set(1 + wave(t, r), 1 + wave(t, g), 1 + wave(t, b));
        u.uRimG.value = 1 + wave(t, MOTION.atmosphere.rim);
        (u.uSunMul.value as THREE.Vector4).set(
            1 + wave(t, MOTION.sunrise.halo),
            1 + wave(t, MOTION.sunrise.fan),
            1 + wave(t, MOTION.sunrise.bloom),
            1 + wave(t, MOTION.sunrise.band),
        );
    };

    let band = 0;
    return {
        texture: target.texture,
        drawBand(gl, t) {
            if (band >= BANDS) return true;
            if (band === 0) setState(t);
            const top = Math.round((band * height) / BANDS);
            const bottom = Math.round(((band + 1) * height) / BANDS);
            const last = band === BANDS - 1;
            target.scissor.set(0, height - bottom, width, bottom - top);
            target.scissorTest = true;
            // The mip chain (the planet is first seen small) is built once, after the last band.
            target.texture.generateMipmaps = last;
            const previous = gl.getRenderTarget();
            gl.setRenderTarget(target);
            gl.render(scene, camera);
            gl.setRenderTarget(previous);
            target.scissorTest = false;
            band++;
            return band >= BANDS;
        },
        done: () => band >= BANDS,
        reset() {
            band = 0;
        },
        dispose() {
            // The four textures are Arrival's: never freed here.
            target.dispose();
            material.dispose();
            quadGeometry.dispose();
        },
    };
}
