"use client";

import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { COLLAPSE, ENVIRONMENT } from "@/config/about";
import { PXU } from "@/config/arrival";
import { framing } from "@/three/scenes/arrival/interaction";
import { aboutMotion } from "../clock";
import { PARTICLE_GLSL, particleUniforms, windowOf } from "../collapse/dissolve";
import { useAboutQuality } from "../quality";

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

const POINT_VERTEX = /* glsl */ `
attribute vec4 aLook;   // size px, brightness, colour mix, twinkle (0 = steady; else period s)
attribute vec2 aDrift;  // drift, design px/s (0 for stars)
uniform float uTime, uPx, uDepth, uPxu;
uniform vec4 uArea;
uniform vec2 uWin;      // 4B-5: the collapse window of this layer
${PARTICLE_GLSL}
varying float vB; varying vec3 vCol;
void main(){
  // position holds design px (x, y); the point drifts and wraps inside the area (its edges are off screen), then goes to its depth
  vec2 d=uArea.xy+mod(position.xy-uArea.xy+aDrift*uTime, uArea.zw);
  float depth=uDepth;
  float tw=1.;
  if(aLook.w>0.){ tw=0.85+0.15*sin(6.2832*uTime/aLook.w+aLook.z*40.); }
  vB=aLook.y*tw;
  vCol=mix(vec3(0.72,0.78,1.0), vec3(1.0,0.78,0.56), aLook.z);
  float size=aLook.x;
  // 4B-5: once its patch of sky dissolves, the point itself falls into the hole (no second copy of it).
  if(uCT>=0.){
    float birth=birthAt(vec3(d,uDepth), uWin, outsideIn(d));
    if(uCT>=birth){
      float slot=survivorSlot(), heat;
      vec4 f=infall(vec3(d,uDepth), birth, aLook.z*91.7+position.x*0.013, slot>=0.?1.:0., slot, heat);
      d=f.xy; depth=f.z; vB*=f.w;
      vCol=heated(vCol, heat, slot, aLook.z);
      vB=mix(vB, max(vB, 0.5)*f.w, heat);
      size=mix(size, 1.6, heat);
    }
  }
  vec3 p=vec3((d.x-688.)*uPxu*depth, -(d.y-384.)*uPxu*depth, -depth);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(undolly(p),1.);
  gl_PointSize=max(1.0, size*uPx*uDepth/depth);
}
`;
const POINT_FRAGMENT = /* glsl */ `
varying float vB; varying vec3 vCol; uniform float uOpacity;
void main(){ vec2 d=gl_PointCoord-0.5; float r=dot(d,d)*4.; if(r>1.) discard; float a=(1.-r); a*=a; gl_FragColor=vec4(vCol*vB*a*uOpacity,1.); }
`;

/** About's sky (blueprint section 5): about 1,800 seeded stars in three brightness classes, one point draw; 5% twinkle (70 to 100%, 3 to 9 s). */
function makeStars() {
    const rand = mulberry32(0xa57a);
    const n = ENVIRONMENT.stars;
    const a = ENVIRONMENT.area;
    const pos = new Float32Array(n * 3);
    const look = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
        pos.set([a.x + rand() * a.width, a.y + rand() * a.height, 0], i * 3);
        const c = rand();
        const cls = c < 0.78 ? 0 : c < 0.96 ? 1 : 2;
        const size = [1.1, 1.7, 2.6][cls];
        const bright = [0.22, 0.45, 0.85][cls] * (0.7 + 0.3 * rand());
        look.set([size, bright, rand(), rand() < 0.05 ? 3 + rand() * 6 : 0], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aLook", new THREE.BufferAttribute(look, 4));
    g.setAttribute("aDrift", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    return g;
}

/** Dust: small warm motes at three depths, drifting a few px a second (blueprint section 4). */
function makeDust(count: number, seed: number) {
    const rand = mulberry32(seed);
    const a = ENVIRONMENT.area;
    const pos = new Float32Array(count * 3);
    const look = new Float32Array(count * 4);
    const drift = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
        pos.set([a.x + rand() * a.width, a.y + rand() * a.height, 0], i * 3);
        look.set([0.9 + rand() * 1.4, 0.05 + rand() * 0.16, 0.65 + rand() * 0.35, rand() < 0.3 ? 4 + rand() * 6 : 0], i * 4);
        drift.set([(rand() - 0.6) * 1.6, -(0.3 + rand() * 1.2)], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aLook", new THREE.BufferAttribute(look, 4));
    g.setAttribute("aDrift", new THREE.BufferAttribute(drift, 2));
    return g;
}

/** 4C perf: the sky's point material options (stars and dust: one program), shared with the program warm-up (prepare/programs.ts). */
export const SKY_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: POINT_VERTEX,
    fragmentShader: POINT_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
};

export const skyState = { opacity: 1 };
/** 4B-5: the sky's point layers, for the collapse (survivor slots and live counts). */
export const skyLayers: { material: THREE.ShaderMaterial; count: number; window: readonly number[]; depth: number; geometry: THREE.BufferGeometry }[] = [];

export function Sky() {
    const gl = useThree((s) => s.gl);
    const size = useThree((s) => s.size);
    const quality = useAboutQuality();

    const layers = useMemo(() => {
        const area = ENVIRONMENT.area;
        const mat = (depth: number) =>
            new THREE.ShaderMaterial({
                ...SKY_MATERIAL,
                uniforms: {
                    uTime: { value: 0 },
                    uPx: { value: 1 },
                    uDepth: { value: depth },
                    uPxu: { value: PXU },
                    uArea: { value: new THREE.Vector4(area.x, area.y, area.width, area.height) },
                    uOpacity: { value: 1 },
                    uWin: { value: windowOf(depth === ENVIRONMENT.depth.stars ? "stars" : "dust") },
                    uSurv: { value: new THREE.Vector3(0, 0, 0) },
                    ...particleUniforms,
                },
            });
        const out = [{ geometry: makeStars(), material: mat(ENVIRONMENT.depth.stars), order: -40, dust: false }];
        const per = Math.round(ENVIRONMENT.dust[quality] / 3);
        ENVIRONMENT.depth.dust.forEach((d, i) => out.push({ geometry: makeDust(per, 0xd057 + i), material: mat(d), order: -19, dust: true }));
        skyLayers.length = 0;
        for (const l of out) {
            const depth = l.material.uniforms.uDepth.value as number;
            skyLayers.push({ material: l.material, count: l.geometry.getAttribute("position").count, window: l.dust ? COLLAPSE.windows.dust : COLLAPSE.windows.stars, depth, geometry: l.geometry });
        }
        return out;
    }, [quality]);
    useEffect(
        () => () =>
            layers.forEach((l) => {
                l.geometry.dispose();
                l.material.dispose();
            }),
        [layers],
    );

    useFrame(() => {
        const px = (size.height * gl.getPixelRatio()) / framing.hd;
        for (const l of layers) {
            const u = l.material.uniforms;
            u.uTime.value = aboutMotion.t;
            u.uPx.value = px;
            u.uOpacity.value = skyState.opacity;
        }
    }, -55);

    return (
        <group name="about-sky">
            {layers.map((l, i) => (
                <points key={i} geometry={l.geometry} material={l.material} renderOrder={l.order} frustumCulled={false} />
            ))}
        </group>
    );
}
