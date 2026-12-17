import * as THREE from "three";

export interface RockTextures {
    diffuse: THREE.Texture;
    normal: THREE.Texture;
    arm: THREE.Texture;
}

interface RockOptions {
    scale: number;
    tint: THREE.ColorRepresentation;
    dust: THREE.ColorRepresentation;
    envMap: THREE.Texture;
    envIntensity: number;
    /** The rock's matrix at rest. Textures are projected through this matrix, so they stay attached to the rock when it later moves. */
    rest: THREE.Matrix4;
}

/** Prepares the three scan textures: colour is sRGB, the others are data; all tile with mirroring so seams do not show. */
export function prepareRockTextures(t: RockTextures) {
    for (const [key, tex] of Object.entries(t) as [keyof RockTextures, THREE.Texture][]) {
        tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
        tex.anisotropy = 8;
        tex.colorSpace = key === "diffuse" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
    }
}

/**
 * Rock surface from a photographic scan, projected from three directions (no UVs needed) and mixed at two scales so the pattern
 * does not repeat visibly. Light-facing tops get a dustier tint. Built on the standard PBR material so it takes the scene's lights.
 */
export function rockMaterial(tex: RockTextures, o: RockOptions) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
    m.envMap = o.envMap;
    m.envMapIntensity = o.envIntensity;
    const uniforms = {
        tDiff: { value: tex.diffuse },
        tNor: { value: tex.normal },
        tArm: { value: tex.arm },
        uScale: { value: o.scale },
        uTint: { value: new THREE.Color(o.tint) },
        uDust: { value: new THREE.Color(o.dust) },
        uNorStr: { value: 1.0 },
        uRest: { value: o.rest.clone() },
        // 2B: how far the rock has turned since the approved frame (world rotation about its own centre); the identity at t = 0.
        uSpin: { value: new THREE.Matrix3() },
    };
    m.userData.spin = uniforms.uSpin.value as THREE.Matrix3;
    m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = sh.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform mat4 uRest;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWP=(uRest*vec4(position,1.0)).xyz; vWN=normalize(mat3(uRest)*normal);");
        sh.fragmentShader = sh.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
varying vec3 vWP; varying vec3 vWN; uniform sampler2D tDiff,tNor,tArm; uniform float uScale,uNorStr; uniform vec3 uTint,uDust; uniform mat3 uSpin;
vec3 triS(sampler2D t, vec3 p, vec3 w){ return texture2D(t,p.zy).rgb*w.x + texture2D(t,p.xz).rgb*w.y + texture2D(t,p.xy).rgb*w.z; }`,
            )
            .replace(
                "#include <map_fragment>",
                `
vec3 N0=normalize(vWN); vec3 wt=pow(abs(N0),vec3(4.0)); wt/=(wt.x+wt.y+wt.z);
vec3 pA=vWP/uScale; vec3 pB=(vWP+vec3(13.1,7.7,3.3))/(uScale*0.37);
vec3 dA=triS(tDiff,pA,wt), dB=triS(tDiff,pB,wt); vec3 alb=mix(dA,dB,0.42); vec3 armS=mix(triS(tArm,pA,wt),triS(tArm,pB,wt),0.42);
float up=smoothstep(0.35,0.95,(uSpin*N0).y); alb=mix(alb*uTint*1.05, alb*uDust*1.25, up*0.55);
diffuseColor.rgb*=alb;`,
            )
            .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(0.55+armS.g*0.5,0.5,1.0);")
            .replace(
                "#include <normal_fragment_maps>",
                `
{ vec3 tx=texture2D(tNor,pA.zy).xyz*2.-1.; vec3 ty=texture2D(tNor,pA.xz).xyz*2.-1.; vec3 tz=texture2D(tNor,pA.xy).xyz*2.-1.;
  vec3 ux=texture2D(tNor,pB.zy).xyz*2.-1.; vec3 uy=texture2D(tNor,pB.xz).xyz*2.-1.; vec3 uz=texture2D(tNor,pB.xy).xyz*2.-1.;
  tx=mix(tx,ux,0.45); ty=mix(ty,uy,0.45); tz=mix(tz,uz,0.45);
  tx=vec3(tx.xy*uNorStr+N0.zy, abs(tx.z)*N0.x); ty=vec3(ty.xy*uNorStr+N0.xz, abs(ty.z)*N0.y); tz=vec3(tz.xy*uNorStr+N0.xy, abs(tz.z)*N0.z);
  vec3 pN=normalize(tx.zyx*wt.x+ty.xzy*wt.y+tz.xyz*wt.z); normal=normalize(mat3(viewMatrix)*(uSpin*pN)); }`,
            )
            .replace("#include <aomap_fragment>", "float aoT=mix(1.0,armS.r,0.9); reflectedLight.indirectDiffuse*=aoT; reflectedLight.indirectSpecular*=aoT;");
    };
    m.customProgramCacheKey = () => "arrival-rock-v2";
    return m;
}