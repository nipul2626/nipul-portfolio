"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ASSETS, BACKDROP_DEPTH, MOTION, PXU, RECT } from "@/config/arrival";
import { FX_CONSUMER_GLSL } from "./effects/fxShaders";
import { FX_UNIFORMS, fxBus } from "./effects/fxBus";
import { motion, wave } from "./motion";
import { PLANET_FRAG, PLANET_VERT } from "./planet.glsl";
import { PLANET_REST_MATRIX, PLANET_UNIFORMS } from "./planetParams";

/**
 * Lattice values of the approved horizon-haze noise, h(ix, iy) = fract(sin(ix * 127.1 + iy * 311.7) * 43758.5453),
 * computed in double precision here (the shader cannot reproduce them) for ix -2..4 and iy 9..19.
 */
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

const SHOW_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// 2D: the cosmic effects (nebula, plasma, sunrise glow, bloom) are added here, to the planet picture, in the original composite maths; with the effects off this is the plain picture.
const SHOW_FRAG = /* glsl */ `uniform sampler2D uTex; uniform vec4 uRect; varying vec2 vUv;
${FX_CONSUMER_GLSL}
void main() {
  vec3 c = texture2D(uTex, vUv).rgb;
  vec2 r = uRect.xy + vec2(vUv.x, 1.0 - vUv.y) * uRect.zw;
  gl_FragColor = vec4(fxComposite(c, r), 1.0);
}`;

/** The rest orientation turned about the globe's own axis by `deg` (the same turn the approved tool applied), written into `out`. */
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

/**
 * The planet, atmosphere, sunrise, space and horizon haze. The ray-marched planet shader is expensive, so it is drawn into a
 * texture covering the whole overscan rectangle and the texture is shown on a quad far behind everything (stars: see Stars.tsx).
 *
 * Milestone 2B animates it. The surface and the cloud layer turn about the globe's axis by different, small, bounded angles; the
 * atmosphere, rim and sunrise glow change by a few percent. All of that is a handful of uniforms, so the picture is refreshed about ten
 * times a second, and each refresh is split into horizontal bands (one band per frame, uniforms fixed for the whole refresh), which keeps
 * the per-frame cost a small fraction of one full pass.
 */
export function Backdrop({ starsInShader = false }: { starsInShader?: boolean }) {
    const gl = useThree((s) => s.gl);
    const dpr = useThree((s) => s.viewport.dpr);
    const textures = useLoader(THREE.TextureLoader, [ASSETS.planet.day, ASSETS.planet.night, ASSETS.planet.pack, ASSETS.planet.net]);
    const scale = dpr > 1.5 ? 2 : 1;

    const pass = useMemo(() => {
        const [day, night, pack, net] = textures;
        for (const t of [day, night, pack, net]) {
            t.flipY = false;
            t.colorSpace = THREE.NoColorSpace;
            t.wrapS = t === net ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
            t.wrapT = THREE.ClampToEdgeWrapping;
            t.needsUpdate = true;
        }
        for (const t of [day, night, pack]) {
            t.generateMipmaps = true;
            t.minFilter = THREE.LinearMipmapLinearFilter;
            t.anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());
        }
        net.generateMipmaps = false;
        net.minFilter = THREE.LinearFilter;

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
                uScale: { value: 1 },
                uRect: { value: new THREE.Vector4(RECT.x, RECT.y, RECT.width, RECT.height) },
                uStars: { value: starsInShader ? 1 : 0 },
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
        const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
        quad.frustumCulled = false;
        scene.add(quad);
        return { material, scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    }, [textures, gl, starsInShader]);

    const target = useMemo(() => {
        const rt = new THREE.WebGLRenderTarget(RECT.width * scale, RECT.height * scale, {
            type: THREE.UnsignedByteType,
            format: THREE.RGBAFormat,
            depthBuffer: false,
            generateMipmaps: scale > 1,
            minFilter: scale > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
        });
        rt.texture.colorSpace = THREE.NoColorSpace;
        return rt;
    }, [scale]);

    /** Refresh bookkeeping: which band of the current refresh is next, how many there are, and the clock time the refresh was started at. */
    const cycle = useRef({ band: 0, bands: 1, acc: 0, drawnT: 0, slow: 0, fast: 0, frame: 1 / 60 });

    /** Puts the animated uniforms at clock time t. At t = 0 every value is exactly the approved 2A one. */
    const setState = useCallback(
        (t: number) => {
            const u = pass.material.uniforms;
            // Continuous rotation, preserving the original Earth's rotation direction.
            const surfaceDegrees = -(t * MOTION.earth.speed);

// Clouds rotate independently, slightly faster than the surface.
            const cloudDegrees = -(t * MOTION.earth.speed * 1.4);

            spinInto(u.uGeo.value as THREE.Matrix3, surfaceDegrees);
            spinInto(u.uGeoCloud.value as THREE.Matrix3, cloudDegrees);

            const [r, g, b] = MOTION.atmosphere.scatter;
            (u.uAtm.value as THREE.Vector3).set(1 + wave(t, r), 1 + wave(t, g), 1 + wave(t, b));
            u.uRimG.value = 1 + wave(t, MOTION.atmosphere.rim);
            (u.uSunMul.value as THREE.Vector4).set(
                1 + wave(t, MOTION.sunrise.halo),
                1 + wave(t, MOTION.sunrise.fan),
                1 + wave(t, MOTION.sunrise.bloom),
                1 + wave(t, MOTION.sunrise.band),
            );
        },
        [pass],
    );

    // First picture, and again whenever the target changes or a lost graphics context comes back (its texture is empty).
    useEffect(() => {
        const drawAll = () => {
            setState(motion.t);
            pass.material.uniforms.uScale.value = scale;
            const previous = gl.getRenderTarget();
            target.scissorTest = false;
            target.texture.generateMipmaps = scale > 1;
            gl.setRenderTarget(target);
            gl.render(pass.scene, pass.camera);
            gl.setRenderTarget(previous);
            cycle.current = { ...cycle.current, band: 0, acc: 0, drawnT: motion.t, bands: motion.bands || MOTION.planet.bands[scale] || 4 };
            gl.domElement.dataset.arrivalBackdrop = "ready";
            gl.domElement.dataset.arrivalMotionT = motion.t.toFixed(3);
        };
        drawAll();
        const canvas = gl.domElement;
        canvas.addEventListener("webglcontextrestored", drawAll);
        return () => {
            canvas.removeEventListener("webglcontextrestored", drawAll);
            delete canvas.dataset.arrivalBackdrop;
            delete canvas.dataset.arrivalMotionT;
        };
    }, [gl, pass, target, scale, setState]);

    useFrame((_, delta) => {
        const c = cycle.current;
        const step = Math.min(delta, 0.1);
        c.frame += (step - c.frame) * 0.05;

        if (c.band === 0) {
            // Nothing to do while the clock stands still (reduced motion, or a frozen review clock whose picture is already drawn).
            if (motion.t === c.drawnT || motion.holdPlanet) {
                c.acc = 0;
                return;
            }
            // Slow frames: use more, thinner bands; fast ones: fewer. Only ever changed between refreshes, never within one.
            if (!motion.bands) {
                const base = MOTION.planet.bands[scale] || 4;
                c.slow = c.frame > MOTION.planet.slowFrame ? c.slow + step : 0;
                c.fast = c.frame < MOTION.planet.fastFrame ? c.fast + step : 0;
                if (c.slow > 1.5 && c.bands < MOTION.planet.maxBands) {
                    c.bands = Math.min(MOTION.planet.maxBands, c.bands + 2);
                    c.slow = 0;
                } else if (c.fast > 6 && c.bands > base) {
                    c.bands = Math.max(base, c.bands - 2);
                    c.fast = 0;
                }
            } else c.bands = motion.bands;
        }

        c.acc += step;
        const interval = 1 / (MOTION.planet.refreshHz * c.bands);
        if (c.acc < interval) return;
        c.acc = c.acc - interval > interval ? 0 : c.acc - interval;

        if (c.band === 0) {
            c.drawnT = motion.t;
            setState(c.drawnT);
        }

        // Rows of the render target for this band, counted from the top of the picture, in even numbers of pixels.
        const rows = RECT.height * scale;
        const edge = (i: number) => Math.min(rows, Math.round((i * rows) / c.bands / 2) * 2);
        const top = edge(c.band);
        const bottom = c.band === c.bands - 1 ? rows : edge(c.band + 1);
        if (bottom > top) {
            const last = c.band === c.bands - 1;
            target.scissor.set(0, rows - bottom, RECT.width * scale, bottom - top);
            target.scissorTest = true;
            if (scale > 1) target.texture.generateMipmaps = last; // rebuild the mip chain once per refresh, not once per band
            const previous = gl.getRenderTarget();
            gl.setRenderTarget(target);
            gl.render(pass.scene, pass.camera);
            gl.setRenderTarget(previous);
            target.scissorTest = false;
        }
        c.band += 1;
        if (c.band >= c.bands) {
            c.band = 0;
            gl.domElement.dataset.arrivalMotionT = c.drawnT.toFixed(3);
        }
    });

    useEffect(
        () => () => {
            target.dispose();
        },
        [target],
    );
    useEffect(
        () => () => {
            pass.material.dispose();
            (pass.scene.children[0] as THREE.Mesh).geometry.dispose();
        },
        [pass],
    );

    const show = useMemo(
        () =>
            new THREE.ShaderMaterial({
                vertexShader: SHOW_VERT,
                fragmentShader: SHOW_FRAG,
                uniforms: { uTex: { value: target.texture }, uRect: { value: new THREE.Vector4(RECT.x, RECT.y, RECT.width, RECT.height) }, ...FX_UNIFORMS },
                depthTest: true,
                depthWrite: false,
                toneMapped: false,
            }),
        [target],
    );
    useEffect(() => () => show.dispose(), [show]);
    // The effects read the planet picture (the sunrise highlight that feeds the bloom).
    useEffect(() => {
        fxBus.backdrop.value = target.texture;
        return () => {
            if (fxBus.backdrop.value === target.texture) fxBus.backdrop.value = null;
        };
    }, [target]);

    const w = RECT.width * PXU * BACKDROP_DEPTH;
    const h = RECT.height * PXU * BACKDROP_DEPTH;
    const centreY = -(RECT.y + RECT.height / 2 - 384) * PXU * BACKDROP_DEPTH;
    const centreX = (RECT.x + RECT.width / 2 - 688) * PXU * BACKDROP_DEPTH;

    return (
        <mesh position={[centreX, centreY, -BACKDROP_DEPTH]} scale={[w, h, 1]} material={show} renderOrder={-30}>
            <planeGeometry args={[1, 1]} />
        </mesh>
    );
}


//git commit -m "chore: checkpoint arrival scene before nebula refinement"