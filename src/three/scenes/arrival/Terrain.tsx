"use client";

import { useEffect, useMemo } from "react";
import { useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ASSETS, CENTRE, PXU, TERRAIN } from "@/config/arrival";
import { FX_CONSUMER_GLSL } from "./effects/fxShaders";
import { FX_UNIFORMS } from "./effects/fxBus";

const VERT = /* glsl */ `
attribute vec2 aTexel;
uniform sampler2D uDepth;
uniform vec2 uDepthSize; uniform vec2 uOrigin; uniform vec2 uCentre;
uniform float uPxu; uniform float uRange;
varying vec3 vP;
void main() {
  vec4 d = texelFetch(uDepth, ivec2(aTexel), 0);
  // distance from the camera along the pixel's own ray; sky texels take the far end so edge triangles do not reach the camera
  float dist = d.a > 0.5 ? (d.r + d.g / 255.0) * uRange : uRange * 0.995;
  vec2 px = uOrigin + aTexel + 0.5;                              // design pixel at the centre of this texel
  vec3 ray = normalize(vec3((px.x - uCentre.x) * uPxu, -(px.y - uCentre.y) * uPxu, -1.0));
  vP = ray * dist;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
}`;

// The picture coordinate comes from the surface point seen from the approved camera, not from interpolated vertex coordinates, so it is
// exact at rest even across a jump between near rock and far mountains, and stays attached to the rock when the camera moves.
// 2D: the cosmic effects that fall on the terrain (blue-white luminescence, haze, bloom of the lit rock edges) are added to the picture
// colour here, at the design pixel of this surface point, so they stay attached to the rock. With the effects off this is the plain picture.
const FRAG = /* glsl */ `
uniform sampler2D uColour;
uniform vec2 uDepthSize; uniform vec2 uOrigin; uniform vec2 uCentre; uniform float uPxu;
varying vec3 vP;
${FX_CONSUMER_GLSL}
void main() {
  vec2 px = vec2(uCentre.x + vP.x / (-vP.z) / uPxu, uCentre.y - vP.y / (-vP.z) / uPxu);
  vec4 c = texture2D(uColour, (px - uOrigin) / uDepthSize);   // straight colour and coverage, already tone mapped and encoded
  gl_FragColor = vec4(fxComposite(c.rgb, px), c.a);
}`;

/**
 * The approved terrain: a baked picture (colour + coverage, 2x resolution) rebuilt as real geometry from its depth picture.
 * Every vertex sits on its own pixel's camera ray, so from the approved camera the mesh covers exactly the same pixels as the
 * picture, and any camera movement gives true parallax between near rock and far mountains.
 */
export function Terrain() {
    const gl = useThree((s) => s.gl);
    const [colour, depth] = useLoader(THREE.TextureLoader, [ASSETS.terrain.colour, ASSETS.terrain.depth]);

    const { geometry, material } = useMemo(() => {
        colour.flipY = false;
        colour.colorSpace = THREE.NoColorSpace;
        colour.wrapS = colour.wrapT = THREE.ClampToEdgeWrapping;
        colour.generateMipmaps = true;
        colour.minFilter = THREE.LinearMipmapLinearFilter;
        colour.magFilter = THREE.LinearFilter;
        colour.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
        colour.needsUpdate = true;
        depth.flipY = false;
        depth.colorSpace = THREE.NoColorSpace;
        depth.wrapS = depth.wrapT = THREE.ClampToEdgeWrapping;
        depth.generateMipmaps = false;
        depth.minFilter = depth.magFilter = THREE.NearestFilter;
        depth.needsUpdate = true;

        const { width: W, height: H } = TERRAIN.depthSize;
        const axis = (size: number) => {
            const out: number[] = [];
            for (let i = 0; i < size - 1; i += TERRAIN.step) out.push(i);
            out.push(size - 1);
            return out;
        };
        const xs = axis(W);
        const ys = axis(H);
        const cols = xs.length;
        const rows = ys.length;
        const texel = new Float32Array(cols * rows * 2);
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const k = (r * cols + c) * 2;
                texel[k] = xs[c];
                texel[k + 1] = ys[r];
            }
        }
        const index = new Uint32Array((cols - 1) * (rows - 1) * 6);
        let q = 0;
        for (let r = 0; r < rows - 1; r++) {
            for (let c = 0; c < cols - 1; c++) {
                const a = r * cols + c;
                const b = a + 1;
                const d = a + cols;
                const e = d + 1;
                index[q++] = a; index[q++] = b; index[q++] = d;
                index[q++] = b; index[q++] = e; index[q++] = d;
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(cols * rows * 3), 3)); // placeholder, the vertex shader places every vertex
        g.setAttribute("aTexel", new THREE.BufferAttribute(texel, 2));
        g.setIndex(new THREE.BufferAttribute(index, 1));

        const m = new THREE.ShaderMaterial({
            vertexShader: VERT,
            fragmentShader: FRAG,
            transparent: true,
            depthTest: true,
            depthWrite: true,
            side: THREE.DoubleSide,
            toneMapped: false,
            uniforms: {
                uColour: { value: colour },
                uDepth: { value: depth },
                uDepthSize: { value: new THREE.Vector2(W, H) },
                uOrigin: { value: new THREE.Vector2(TERRAIN.rect.x, TERRAIN.rect.y) },
                uCentre: { value: new THREE.Vector2(CENTRE.x, CENTRE.y) },
                uPxu: { value: PXU },
                uRange: { value: TERRAIN.depthRange },
                ...FX_UNIFORMS,
            },
        });
        return { geometry: g, material: m };
    }, [colour, depth, gl]);

    useEffect(
        () => () => {
            geometry.dispose();
            material.dispose();
        },
        [geometry, material],
    );

    return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-20} />;
}
