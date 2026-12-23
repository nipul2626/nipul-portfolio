import * as THREE from "three";
import { CONTACT_PLACES, CONTACT_SCENE, COSMOS } from "@/config/contact";
import type { Quality } from "@/state/experience";
import { dropPicture, picture } from "@/three/scenes/projects/assets";
import { PLANET_MATERIAL } from "@/three/scenes/projects/planet";
import type { ProjectsLayout } from "@/three/scenes/projects/layout";
import type { RigGuest, RigKit } from "@/three/scenes/projects/rig";
import type { World } from "@/three/scenes/projects/system";
import { seeded } from "@/three/scenes/skills/points";
import { foreground, type CosmosFrame } from "./journey";
import { COSMOS_MATERIAL, EMBERS_MATERIAL, HEARTH_MATERIAL, ROCKS_MATERIAL } from "./shaders";

/**
 * Contact's share of the picture. It is a guest in Projects' rig (projects/rig.ts): the same offscreen picture, glow and finish, the same
 * worlds; it adds the larger sky with the galaxy, the limb of the world below, the floating rocks and the loose light, and says where the
 * worlds stand. So the way from Projects to here is one picture, and Contact brings no renderer of its own.
 */
const ROOT = "/assets/contact/";

export interface CosmosPictures {
    strands: THREE.Texture;
    gas: THREE.Texture;
    flow: THREE.Texture;
    galaxy: THREE.Texture;
    /** Places in the clouds where loose light lies: x, y over the maps' window, and hue * 20000 + chance, 16 bits each. */
    sparks: Uint16Array;
}

export async function loadCosmos(quality: Quality): Promise<CosmosPictures> {
    const mirror = { wrapS: THREE.MirroredRepeatWrapping, wrapT: THREE.MirroredRepeatWrapping };
    const sparks = fetch(`${ROOT}cosmos_sparks.bin`).then(async (r) => {
        if (!r.ok) throw new Error(`cosmos_sparks.bin: ${r.status}`);
        return new Uint16Array(await r.arrayBuffer());
    });
    const [strands, gas, flow, galaxy, points] = await Promise.all([
        picture(`${ROOT}cosmos_strands.webp`, { ...mirror, scale: { high: 1, medium: 0.8, low: 0.6 }[quality] }),
        picture(`${ROOT}cosmos_gas.webp`, { ...mirror, mips: false }),
        picture(`${ROOT}cosmos_flow.png`, { ...mirror, mips: false }),
        picture(`${ROOT}galaxy.webp`, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
        sparks,
    ]);
    return { strands, gas, flow, galaxy, sparks: points };
}

function embers(quality: Quality, sparks: Uint16Array) {
    const total = CONTACT_SCENE.motes[quality];
    const inside = Math.min(sparks.length / 3, Math.round(total * 0.34));
    const rnd = seeded(5051);
    const at = new Float32Array(total * 4);
    const how = new Float32Array(total * 4);
    for (let i = 0; i < total; i++) {
        if (i < inside) {
            const hue = Math.floor(sparks[i * 3 + 2] / 20000);
            at.set([COSMOS.x + (sparks[i * 3] / 65535) * COSMOS.w, COSMOS.y + (sparks[i * 3 + 1] / 65535) * COSMOS.h, 0, hue], i * 4);
            const m = rnd() ** 9;
            how.set([1.0 + 4.6 * m, hue === 0 ? 0.7 + 1.6 * m : 0.35 + 0.9 * m, rnd(), rnd()], i * 4);
        } else {
            const depth = 0.16 + 2.4 * rnd() ** 1.6;
            const x = 688 + (rnd() - 0.5) * 1700;
            const y = 384 + (rnd() - 0.5) * 1300;
            const h = rnd();
            at.set([x, y, depth, h < 0.52 ? 0 : h < 0.74 ? 1 : 2], i * 4);
            const m = rnd() ** 11;
            how.set([0.75 + (3.2 * m) / Math.sqrt(depth), 0.16 + 0.42 * rnd() ** 3 + 0.5 * m, rnd(), rnd()], i * 4);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(total * 3), 3));
    g.setAttribute("aAt", new THREE.BufferAttribute(at, 4));
    g.setAttribute("aHow", new THREE.BufferAttribute(how, 4));
    return g;
}

const ROCKS = Math.max(...Object.values(CONTACT_PLACES).map((p) => p.rocks.length));

export class Cosmos implements RigGuest {
    private readonly sky: THREE.Mesh;
    private readonly limb: THREE.Mesh;
    private readonly hearth: THREE.Mesh;
    private readonly rocks: THREE.Mesh;
    private readonly rockShape: THREE.InstancedBufferGeometry;
    private readonly embers: THREE.Points;
    private readonly geometries: THREE.BufferGeometry[] = [];
    private readonly u = {
        uSky: { value: new THREE.Vector4(0, 0, 1, 0) },
        uGal: { value: new THREE.Vector4() },
        uGalTurn: { value: new THREE.Vector4(1, 0, 1, 0) },
        uStarsIn: { value: 0 },
        uFore: { value: new THREE.Vector4() },
    };
    private frame: CosmosFrame | null = null;
    private layout: ProjectsLayout | null = null;
    private placed = "";
    private readonly sun = new THREE.Vector3();

    constructor(kit: RigKit, private readonly pictures: CosmosPictures) {
        const S = kit.shared;
        const U = this.u;
        const pick = (...names: string[]) => Object.fromEntries(names.map((n) => [n, S[n]]));
        const P = pictures;
        this.sky = new THREE.Mesh(
            kit.tri,
            kit.make(COSMOS_MATERIAL, { ...pick("uView", "uTouch", "uWeave", "uTime", "uPivot"), uStrands: { value: P.strands }, uGas: { value: P.gas }, uFlow: { value: P.flow }, uGalaxy: { value: P.galaxy }, uSky: U.uSky, uGal: U.uGal, uGalTurn: U.uGalTurn, uStarsIn: U.uStarsIn }, "cosmos"),
        );
        // The world below: a dark crust over fire, with teal air where the galaxy's light crosses it.
        const tilt = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42, 0.2, 0.5, "ZXY"))).transpose();
        this.limb = new THREE.Mesh(
            kit.quad,
            kit.make(
                PLANET_MATERIAL,
                {
                    uView: S.uView, uWeave: S.uWeave, uColour: { value: kit.colour("crystal") }, uRelief: { value: kit.relief("crystal") },
                    uPlace: { value: new THREE.Vector4() }, uReachOut: { value: 1.32 }, uSpin: { value: new THREE.Vector4() }, uAxis: { value: tilt }, uSun: { value: new THREE.Vector3(-0.62, 0.55, 0.42).normalize() },
                    uEmber: { value: new THREE.Vector3(1, 0.33, 0.045) }, uAir: { value: new THREE.Vector3(0.07, 0.60, 0.50) }, uCloud: { value: new THREE.Vector3(0.62, 0.36, 0.22) }, uTone: { value: new THREE.Vector3(0.8, 0.44, 0.3) },
                    uFault: { value: new THREE.Vector4() }, uWake: { value: 0 },
                    uA: { value: new THREE.Vector4(2.3, 1.3, 0.04, 0.8) }, uB: { value: new THREE.Vector4(0.006, 0.25, 0.45, 0) }, uC: { value: new THREE.Vector4(1, 0.7, 0.5, 0) },
                    uRing: { value: new THREE.Vector4() }, uRingR: { value: new THREE.Vector2(0, 1) }, uPxR: { value: 1 },
                },
                "cosmos-limb",
            ),
        );
        this.hearth = new THREE.Mesh(kit.tri, kit.make(HEARTH_MATERIAL, { ...pick("uView", "uWeave", "uTime"), uPlace: { value: new THREE.Vector4(0, 0, 1, 0) }, uFloor: { value: new THREE.Vector2(780, 220) } }, "cosmos-hearth"));
        const boulder = kit.boulder;
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute("position", boulder.getAttribute("position"));
        g.setAttribute("normal", boulder.getAttribute("normal"));
        g.setIndex(boulder.getIndex());
        for (const name of ["iPlace", "iTurn", "iStretch"]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(ROCKS * 4), 4));
        g.instanceCount = 0;
        this.rockShape = g;
        this.rocks = new THREE.Mesh(g, kit.make(ROCKS_MATERIAL, { ...pick("uView", "uPivot", "uTime", "uStone", "uStoneNormal", "uVeins"), uFore: U.uFore, uShine: { value: new THREE.Vector3(1, 0.42, 0.15) }, uMelt: { value: new THREE.Vector3(1, 0.32, 0.045) } }, "cosmos-rocks"));
        const loose = embers(kit.quality, P.sparks);
        this.embers = new THREE.Points(loose, kit.make(EMBERS_MATERIAL, { ...pick("uView", "uTouch", "uTime", "uPivot", "uPx"), uFore: U.uFore, uSky: U.uSky }, "cosmos-embers"));
        this.geometries.push(g, loose);
        kit.add(this.sky, 3);
        kit.add(this.limb, 60);
        kit.add(this.hearth, 61);
        kit.add(this.embers, 82);
        kit.addSolid(this.rocks, 7);
        this.show(false);
    }

    /** What of it is drawn at all: nothing, while only Projects is seen. */
    show(on: boolean) {
        for (const o of [this.sky, this.limb, this.hearth, this.rocks, this.embers]) o.visible = on;
    }

    set(frame: CosmosFrame | null, layout: ProjectsLayout, time: number, px: number) {
        this.frame = frame;
        this.layout = layout;
        this.show(!!frame);
        if (!frame) return;
        const U = this.u;
        const P = CONTACT_PLACES[frame.mode];
        const { flat, lean } = CONTACT_SCENE.galaxy;
        const { sky, galaxy } = frame;
        U.uSky.value.set(sky.x, sky.y, sky.scale, sky.light);
        U.uGal.value.set(galaxy.x, galaxy.y, galaxy.r, galaxy.light);
        U.uGalTurn.value.set(Math.cos(lean), Math.sin(lean), flat, -galaxy.turn);
        U.uStarsIn.value = frame.stars;
        U.uFore.value.set(frame.left, frame.side.x, frame.side.y, frame.motes);
        const at = foreground(frame, layout, P.limb);
        const u = (this.limb.material as THREE.ShaderMaterial).uniforms;
        const r = P.limb.r * at.k;
        this.limb.visible = at.k > 0 && frame.limb > 0;
        (u.uPlace.value as THREE.Vector4).set(at.x, at.y, r, 1);
        (u.uSpin.value as THREE.Vector4).set((0.13 + time / 2600) % 1, (0.4 + time / 1900) % 1, time, 0);
        (u.uC.value as THREE.Vector4).w = frame.limb;
        u.uPxR.value = Math.max(r * px, 0.5);
        this.hearth.visible = this.limb.visible;
        const h = (this.hearth.material as THREE.ShaderMaterial).uniforms;
        (h.uPlace.value as THREE.Vector4).set(at.x, at.y, Math.max(r, 1), frame.limb);
        (h.uFloor.value as THREE.Vector2).set(...CONTACT_PLACES[frame.mode].floor);
        this.embers.visible = this.rocks.visible = frame.motes > 0;
        if (this.placed !== frame.mode) {
            this.placed = frame.mode;
            const [place, turn, stretch] = ["iPlace", "iTurn", "iStretch"].map((k) => this.rockShape.getAttribute(k) as THREE.InstancedBufferAttribute);
            P.rocks.forEach((s, i) => {
                place.setXYZW(i, s.x, s.y, s.r, s.depth);
                turn.setXYZW(i, ...s.turn, s.veins);
                stretch.setXYZW(i, ...s.stretch, s.spin);
            });
            for (const a of [place, turn, stretch]) a.needsUpdate = true;
            this.rockShape.instanceCount = P.rocks.length;
        }
    }

    /** Projects' worlds, on their way to where they stand here: small, round the galaxy, lit by it. */
    settle(w: World, time: number) {
        const f = this.frame;
        if (!f || !this.layout || f.worlds <= 0) return;
        const k = f.worlds;
        const P = CONTACT_PLACES[f.mode].worlds[w.id];
        const sway = w.look.surface.length + w.orbit.year;
        w.x += (P.x + 2.2 * Math.sin(time * 0.041 + sway) - w.x) * k;
        w.y += (P.y + 1.8 * Math.cos(time * 0.036 + sway) - w.y) * k;
        w.r += (P.r - w.r) * k;
        const lift = 0.34;
        this.sun.set(f.galaxy.x - w.x, w.y - f.galaxy.y, 0).normalize().multiplyScalar(Math.sqrt(1 - lift * lift));
        this.sun.z = lift;
        w.sun.lerp(this.sun, k).normalize();
    }

    dispose() {
        const P = this.pictures;
        [P.strands, P.gas, P.flow, P.galaxy].forEach(dropPicture);
        this.geometries.forEach((g) => g.dispose());
    }

    get textures() {
        const P = this.pictures;
        return [P.gas, P.flow, P.strands, P.galaxy];
    }
}
