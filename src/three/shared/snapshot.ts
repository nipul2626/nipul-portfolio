import * as THREE from "three";

/**
 * The picture on the canvas, kept for a cross-fade: `take` copies it once, `mesh` then lies over everything with `alpha` of it. It lets two
 * chapters that share one renderer (Projects and Contact) fade into each other, and spares drawing two worlds at once.
 */
export class Snapshot {
    readonly mesh: THREE.Mesh;
    private readonly tri = new THREE.BufferGeometry();
    private readonly material: THREE.ShaderMaterial;
    private texture: THREE.FramebufferTexture | null = null;
    private readonly size = new THREE.Vector2();

    constructor() {
        this.tri.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
        this.material = new THREE.ShaderMaterial({
            name: "snapshot",
            uniforms: { uPicture: { value: null }, uAlpha: { value: 0 }, uHas: { value: 0 } },
            vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D uPicture; uniform float uAlpha, uHas; void main() { gl_FragColor = vec4(texture2D(uPicture, vUv).rgb * uHas * uAlpha, uAlpha); }`,
            transparent: true,
            premultipliedAlpha: true,
            depthTest: false,
            depthWrite: false,
            toneMapped: false,
        });
        this.mesh = new THREE.Mesh(this.tri, this.material);
        this.mesh.name = "snapshot";
        this.mesh.frustumCulled = false;
        this.mesh.raycast = () => {};
        this.mesh.visible = false;
    }

    /** Draws `scene` as it stands now and keeps the picture. */
    take(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
        gl.getDrawingBufferSize(this.size);
        this.free();
        this.texture = new THREE.FramebufferTexture(this.size.x, this.size.y);
        const before = gl.getRenderTarget();
        gl.setRenderTarget(null);
        gl.render(scene, camera);
        gl.copyFramebufferToTexture(this.texture);
        gl.setRenderTarget(before);
        this.material.uniforms.uPicture.value = this.texture;
        this.material.uniforms.uHas.value = 1;
    }

    /** Shows `alpha` of what was taken (of the dark, if nothing was). */
    show(alpha: number, order: number) {
        this.mesh.visible = alpha > 0.002;
        this.mesh.renderOrder = order;
        this.material.uniforms.uAlpha.value = alpha;
    }

    free() {
        this.texture?.dispose();
        this.texture = null;
        this.material.uniforms.uPicture.value = null;
        this.material.uniforms.uHas.value = 0;
    }

    dispose() {
        this.free();
        this.tri.dispose();
        this.material.dispose();
    }
}
