"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ABOUT_PLANET, ENVIRONMENT, PLANET_RATE } from "@/config/about";
import { ABOUT_TO_SKILLS } from "@/config/aboutToSkills";
import { ASSETS, MOTION, PXU, designToWorld } from "@/config/arrival";
import { framing } from "@/three/scenes/arrival/interaction";
import { motion, wave } from "@/three/scenes/arrival/motion";
import { PLANET_FRAG, PLANET_VERT } from "@/three/scenes/arrival/planet.glsl";
import { PLANET_REST_MATRIX, PLANET_UNIFORMS } from "@/three/scenes/arrival/planetParams";
import { aboutMotion } from "../clock";
import { collapseUniforms, DISSOLVE_GLSL, windowOf } from "../collapse/dissolve";
import { PLANET_GRADE_GLSL, planetGradeUniforms } from "./planetGrade";

/** Same values as Arrival's Backdrop (hazeLattice), computed here in double precision. */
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

/**
 * Shared planet state. The transition (4B-4) moves it from Arrival's place to About's and drives the rate curve; at rest it sits at
 * About's place and turns at PLANET_RATE.settled. `surface` and `cloud` are the turn angles in degrees (Arrival's convention: negative
 * turns the surface toward the sunrise). `rate` is in rad/s, absolute.
 */
export const planetState = {
    x: ABOUT_PLANET.about.x as number,
    y: ABOUT_PLANET.about.y as number,
    r: ABOUT_PLANET.about.r as number,
    rate: PLANET_RATE.settled as number,
    /** When true, the transition sets `rate` itself; otherwise the settled rate is used. */
    driven: false,
    surface: 0,
    cloud: 0,
    /** 0..1: how much of the About grade is applied (the transition fades it in). */
    grade: 1,
    opacity: 1,
    /** Arrival's clock time this planet continues from (its atmosphere and sunrise waves). */
    arrivalT: 0,
};

/** 4B-5: what the collapse's planet particles sample (the part of the globe drawn this frame, and where it stands). */
export const planetView = { texture: null as THREE.Texture | null, quad: new THREE.Vector4(), uvMax: new THREE.Vector2(1, 1) };

/** Sets the planet's turn and clock to Arrival's at this moment, so the About planet starts exactly as Arrival's planet is drawn. */
export function syncPlanetToArrival() {
    planetState.arrivalT = motion.t - aboutMotion.t;
    planetState.surface = -(motion.t * MOTION.earth.speed);
    planetState.cloud = -(motion.t * MOTION.earth.speed * 1.4);
}

const SHOW_VERTEX = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }
`;

/**
 * Shows the planet pass on a quad at About's place, with the About grade (composite only; Arrival's shader is untouched). Inside the
 * disc it is opaque; outside, the atmosphere and limb glow are added over what is behind (premultiplied output).
 */
const SHOW_FRAGMENT = /* glsl */ `
uniform sampler2D uTex; uniform vec2 uUvMax; uniform vec4 uRect;   // uRect: Arrival-planet design rect this quad shows
uniform vec3 uC; uniform float uHalo, uOpacity, uRpx;
uniform vec4 uQuad;    // the quad's About design rect (4B-5: the collapse dissolves the globe where it stands)
uniform vec3 uAP;      // About's globe: centre and radius (design px)
uniform vec2 uWin;
${DISSOLVE_GLSL}
${PLANET_GRADE_GLSL}
varying vec2 vUv;
void main(){
  vec3 c=texture2D(uTex, vUv*uUvMax).rgb;
  vec2 p=uRect.xy+vec2(vUv.x,1.-vUv.y)*uRect.zw;
  vec2 q=(p-uC.xy)/uC.z; float d=length(q);
  c=planetGrade(c,q);
  // opaque disc (anti-aliased over about a pixel); outside it only the glow above the space colour is added
  float cover=1.-smoothstep(1.-1.2/uRpx,1.+0.4/uRpx,d);
  vec3 glow=max(c-vec3(0.035,0.03,0.07),0.)*(1.-smoothstep(1.,uHalo,d));
  vec3 rgb=mix(glow,c,cover);
  // S5: the globe leaves piece by piece, each cell whole (collapse/matter.ts PIECES draws it from there), an ember line opening round it
  // first; its air goes with the limb beneath.
  if(uCT>=0.){
    vec2 ap=uQuad.xy+vec2(vUv.x,1.-vUv.y)*uQuad.zw;
    vec2 rim=uAP.xy+(ap-uAP.xy)/max(1.,length(ap-uAP.xy)/uAP.z);
    vec2 cell=cellOf(rim);
    float left=cellBirth(cellSite(cell), uWin, uAP)-uCT;
    // the air has no pieces: it thins out over the part of the limb that is going
    rgb*=mix(smoothstep(-0.5,1.1,cellBirth(rim, uWin, uAP)-uCT),1.,cover);
    if(left<=0. && cover>0.) { rgb=vec3(0.); cover=0.; }
    if(left>0. && left<0.5 && cover>0.){
      vec2 other=cellOf(rim+0.9*vec2(1.,0.))-cell, below=cellOf(rim+0.9*vec2(0.,1.))-cell;
      float line=step(0.5,abs(other.x)+abs(other.y)+abs(below.x)+abs(below.y));
      rgb+=EMBER*line*(1.-left/0.5)*1.1*cover;
    }
  }
  gl_FragColor=vec4(rgb*uOpacity, cover*uOpacity);
}
`;

/**
 * 4C perf: the planet's two material options: its picture (Arrival's planet shader, drawn into a target) and the quad that shows it.
 * Shared with the program warm-up (prepare/programs.ts), so the programs compiled ahead of the transition are exactly the ones drawn here.
 */
export const PLANET_MATERIALS: Record<"picture" | "show", THREE.ShaderMaterialParameters> = {
    picture: { vertexShader: PLANET_VERT, fragmentShader: PLANET_FRAG, depthTest: false, depthWrite: false, toneMapped: false },
    show: {
        vertexShader: SHOW_VERTEX,
        fragmentShader: SHOW_FRAGMENT,
        transparent: true,
        premultipliedAlpha: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
    },
};

/**
 * Arrival's own planet in About (blueprint section 5): drawn with Arrival's planet.glsl, PLANET_UNIFORMS and the very textures Arrival
 * loaded (same URLs and order, so the same cached objects; never changed or freed here), every frame, only over the part of the globe
 * that is on screen, at half resolution, then shown at About's place. Turning follows About's own absolute rate curve; Arrival's planet
 * and its speed are not touched.
 */
export function AboutPlanet() {
    const gl = useThree((s) => s.gl);
    const size = useThree((s) => s.size);
    const textures = useLoader(THREE.TextureLoader, [ASSETS.planet.day, ASSETS.planet.night, ASSETS.planet.pack, ASSETS.planet.net]);

    const pass = useMemo(() => {
        const [day, night, pack, net] = textures;
        // Arrival's Backdrop prepares these when it mounts (it always mounts first). Only if it has not, apply the same settings.
        if (day.flipY !== false) {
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
        }
        const U = PLANET_UNIFORMS;
        const rest = new THREE.Matrix3().fromArray(PLANET_REST_MATRIX as unknown as number[]);
        const material = new THREE.ShaderMaterial({
            ...PLANET_MATERIALS.picture,
            uniforms: {
                uDay: { value: day },
                uNight: { value: night },
                uPack: { value: pack },
                uNet: { value: net },
                uScale: { value: 1 },
                uRect: { value: new THREE.Vector4() },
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
        const geometry = new THREE.PlaneGeometry(2, 2);
        const quad = new THREE.Mesh(geometry, material);
        quad.frustumCulled = false;
        scene.add(quad);
        const target = new THREE.WebGLRenderTarget(1, 1, {
            type: THREE.UnsignedByteType,
            format: THREE.RGBAFormat,
            depthBuffer: false,
            generateMipmaps: false,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
        });
        target.texture.colorSpace = THREE.NoColorSpace;
        const show = new THREE.ShaderMaterial({
            ...PLANET_MATERIALS.show,
            uniforms: {
                uTex: { value: target.texture },
                uUvMax: { value: new THREE.Vector2(1, 1) },
                uRect: { value: new THREE.Vector4() },
                uC: { value: new THREE.Vector3(ABOUT_PLANET.arrival.x, ABOUT_PLANET.arrival.y, ABOUT_PLANET.arrival.r) },
                uHalo: { value: ABOUT_PLANET.halo },
                ...planetGradeUniforms,
                uOpacity: { value: 1 },
                uRpx: { value: 500 },
                uQuad: { value: new THREE.Vector4() },
                uAP: { value: new THREE.Vector3() },
                uWin: { value: windowOf("planet") },
                ...collapseUniforms,
            },
        });
        return { material, scene, geometry, target, show, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    }, [textures, gl]);

    useEffect(
        () => () => {
            // The four textures are Arrival's: never freed here.
            pass.material.dispose();
            pass.geometry.dispose();
            pass.target.dispose();
            pass.show.dispose();
        },
        [pass],
    );

    // Continue from Arrival's planet: its turn and its clock (the storyboard syncs again on the frame it copies Arrival).
    useEffect(() => syncPlanetToArrival(), []);

    const mesh = useRef<THREE.Mesh>(null);
    const quadGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
    useEffect(() => () => quadGeometry.dispose(), [quadGeometry]);

    useFrame(() => {
        const P = planetState;
        const A = ABOUT_PLANET.arrival;
        // S5: the last piece has gone: the globe is not drawn any more (its pieces keep its last picture).
        const m = mesh.current;
        if (!m) return;
        if (collapseUniforms.uCT.value > ABOUT_TO_SKILLS.windows.planet[1] + 0.1) {
            m.visible = false;
            return;
        }
        // The turn is the integral of the rate, so a change of speed never jumps.
        const rate = P.driven ? P.rate : PLANET_RATE.settled;
        const deg = THREE.MathUtils.radToDeg(rate * aboutMotion.step);
        P.surface -= deg;
        P.cloud -= deg * 1.4;
        P.surface %= 360;
        P.cloud %= 360;

        // The part of the globe (with its glow) inside the visible window, in About's design px.
        const h = ABOUT_PLANET.halo * P.r;
        const x0 = Math.max(P.x - h, framing.cx - framing.wd / 2);
        const x1 = Math.min(P.x + h, framing.cx + framing.wd / 2);
        const y0 = Math.max(P.y - h, framing.cy - framing.hd / 2);
        const y1 = Math.min(P.y + h, framing.cy + framing.hd / 2);
        if (x1 <= x0 || y1 <= y0 || P.opacity <= 0) {
            m.visible = false;
            return;
        }
        m.visible = true;

        // Arrival's planet coordinates of that part, and the pass's texel density (half the screen's).
        const k = A.r / P.r;
        const dpr = gl.getPixelRatio();
        const devPerDesign = (size.height * dpr) / framing.hd;
        const uScale = (devPerDesign / k) / ABOUT_PLANET.texelStep;
        const tw = Math.max(1, Math.ceil((x1 - x0) * k * uScale));
        const th = Math.max(1, Math.ceil((y1 - y0) * k * uScale));
        // Allocation follows the screen, not the part, so it changes only on resize.
        const allocW = Math.ceil((size.width * dpr) / ABOUT_PLANET.texelStep) + 2;
        const allocH = Math.ceil((size.height * dpr) / ABOUT_PLANET.texelStep) + 2;
        const T = pass.target;
        if (T.width !== allocW || T.height !== allocH) T.setSize(allocW, allocH);
        const w = Math.min(tw, allocW);
        const hh = Math.min(th, allocH);
        const ax = A.x + (x0 - P.x) * k;
        const ay = A.y + (y0 - P.y) * k;
        const u = pass.material.uniforms;
        u.uScale.value = uScale;
        (u.uRect.value as THREE.Vector4).set(ax, ay, w / uScale, hh / uScale);
        spinInto(u.uGeo.value as THREE.Matrix3, P.surface);
        spinInto(u.uGeoCloud.value as THREE.Matrix3, P.cloud);
        const t = P.arrivalT + aboutMotion.t;
        const [r, g, b] = MOTION.atmosphere.scatter;
        (u.uAtm.value as THREE.Vector3).set(1 + wave(t, r), 1 + wave(t, g), 1 + wave(t, b));
        u.uRimG.value = 1 + wave(t, MOTION.atmosphere.rim);
        (u.uSunMul.value as THREE.Vector4).set(
            1 + wave(t, MOTION.sunrise.halo),
            1 + wave(t, MOTION.sunrise.fan),
            1 + wave(t, MOTION.sunrise.bloom),
            1 + wave(t, MOTION.sunrise.band),
        );

        const previous = gl.getRenderTarget();
        T.viewport.set(0, 0, w, hh);
        T.scissor.set(0, 0, w, hh);
        T.scissorTest = true;
        gl.setRenderTarget(T);
        gl.render(pass.scene, pass.camera);
        gl.setRenderTarget(previous);
        T.scissorTest = false;

        // The quad covers exactly the part drawn (w x hh texels), back in About's design px.
        const qx0 = x0;
        const qy0 = y0;
        const qw = w / uScale / k;
        const qh = hh / uScale / k;
        const depth = ENVIRONMENT.depth.planet;
        const [px, py, pz] = designToWorld(qx0 + qw / 2, qy0 + qh / 2, depth);
        m.position.set(px, py, pz);
        m.scale.set(qw * PXU * depth, qh * PXU * depth, 1);
        const s = pass.show.uniforms;
        (s.uUvMax.value as THREE.Vector2).set(w / allocW, hh / allocH);
        (s.uRect.value as THREE.Vector4).set(ax, ay, w / uScale, hh / uScale);
        planetGradeUniforms.uGrade.value = P.grade;
        s.uOpacity.value = P.opacity;
        s.uRpx.value = P.r * devPerDesign;
        (s.uQuad.value as THREE.Vector4).set(qx0, qy0, qw, qh);
        (s.uAP.value as THREE.Vector3).set(P.x, P.y, P.r);
        planetView.texture = T.texture;
        planetView.quad.set(qx0, qy0, qw, qh);
        planetView.uvMax.set(w / allocW, hh / allocH);
    }, -58);

    return <mesh ref={mesh} geometry={quadGeometry} material={pass.show} renderOrder={-36} frustumCulled={false} name="about-planet" />;
}
