import * as THREE from "three";

/**
 * Milestone 2D: the small amount of state the effects share with the layers they are composited into.
 *
 * The effects are drawn into textures (see Effects.tsx). The planet backdrop and the terrain shader then add those textures to their own
 * picture with the original composite maths, so the effects sit exactly behind the astronaut and the floating rocks, and on the terrain
 * itself (they move with it when the camera moves). Those two materials read the uniform objects below; Effects.tsx fills in their values.
 * Like `motion`, this lives outside React so nothing re-renders.
 */
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
blank.needsUpdate = true;

export const fxBus = {
    /** 1 while the effects are drawn; 0 leaves the picture exactly as it was before this milestone. */
    on: { value: 0 },
    /** Dither phase. */
    frame: { value: 0 },
    sky: { value: blank as THREE.Texture },
    ground: { value: blank as THREE.Texture },
    bloom: { value: blank as THREE.Texture },
    /** Design-pixel rectangles (x, y, width, height) covered by each texture. */
    rSky: { value: new THREE.Vector4(0, 0, 1, 1) },
    rGround: { value: new THREE.Vector4(0, 0, 1, 1) },
    rBloom: { value: new THREE.Vector4(0, 0, 1, 1) },
    /** The planet picture, published by the backdrop; the sunrise highlight of the bloom is read from it. */
    backdrop: { value: null as THREE.Texture | null },
    /** The four backpack lamps in world space (kept up to date by the astronaut) and how strongly each one lights its surroundings. */
    lampPos: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    lampStrength: [1, 1, 1, 1],
    lampCount: 0,
};

/** The uniforms a consumer shader needs for `fxComposite` (see FX_CONSUMER_GLSL). */
export const FX_UNIFORMS = {
    uFxOn: fxBus.on,
    uFxFrame: fxBus.frame,
    uFxSky: fxBus.sky,
    uFxGround: fxBus.ground,
    uFxBloom: fxBus.bloom,
    uFxRSky: fxBus.rSky,
    uFxRGround: fxBus.rGround,
    uFxRBloom: fxBus.rBloom,
};

