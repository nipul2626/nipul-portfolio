import * as THREE from "three";
import { COMPOSE_MATERIAL } from "../nebula/Nebula";
import { RIG_MATERIALS } from "../nebula/nebulaRig";
import { PORTRAIT_MATERIALS } from "../portrait/PortraitField";
import { REPEL_MATERIAL } from "../portrait/repel";
import { GROUND_MATERIAL } from "../env/Ground";
import { PLANET_MATERIALS } from "../env/AboutPlanet";
import { SKY_MATERIAL } from "../env/Sky";
import { NEBULA_MATTER_MATERIAL } from "../transition/NebulaMatter";
import { TEXT_MATTER_MATERIAL } from "../transition/TextMatter";
import { COPY_MATERIALS } from "../transition/copies";
import { MATTER_MATERIALS } from "../collapse/matter";
import { PANEL_MATTER_MATERIAL } from "../collapse/PanelMatter";

/**
 * Phase 4C perf: every shader program About draws with, in the groups the preparation compiles them in (AboutPrepare.tsx).
 *
 * Each entry is the very material options object the component builds its material from (shaders and render states), so the warm-up
 * material and the real one give three.js the same program cache key and share one compiled program. The uniforms are left out: they do
 * not take part in the program.
 *
 * `offscreen` groups draw into render targets of their own scenes (no lights): they are compiled with a render target bound, as they are
 * drawn. `screen` groups draw in the main scene: they are compiled against the main scene (Arrival's lights, as during the transition's
 * first part) and against a scene without lights (once Arrival's world is hidden), because three.js keys a program by the lights in view
 * when it is first used, even for a shader that does not read them.
 *
 * S5: the matter About falls apart into on the way to Skills is compiled here too, long before it is needed.
 *
 * Not listed: the development performance overlay (?aboutPerf=1).
 */
export interface ProgramGroup {
    name: string;
    target: "offscreen" | "screen";
    specs: THREE.ShaderMaterialParameters[];
}

export const ABOUT_PROGRAMS: ProgramGroup[] = [
    // The cloud pass first: it is still About's largest program.
    { name: "nebula clouds", target: "offscreen", specs: [RIG_MATERIALS.cloud] },
    {
        name: "nebula passes",
        target: "offscreen",
        specs: [RIG_MATERIALS.bake, RIG_MATERIALS.strands, RIG_MATERIALS.knots, RIG_MATERIALS.embers, RIG_MATERIALS.glow, RIG_MATERIALS.down, RIG_MATERIALS.up],
    },
    { name: "planet picture", target: "offscreen", specs: [PLANET_MATERIALS.picture] },
    { name: "portrait springs", target: "offscreen", specs: [REPEL_MATERIAL] },
    { name: "portrait", target: "screen", specs: [PORTRAIT_MATERIALS.base, PORTRAIT_MATERIALS.sparkle, PORTRAIT_MATERIALS.body, PORTRAIT_MATERIALS.matter] },
    { name: "nebula layers", target: "screen", specs: [COMPOSE_MATERIAL, NEBULA_MATTER_MATERIAL] },
    { name: "environment", target: "screen", specs: [GROUND_MATERIAL, PLANET_MATERIALS.show, SKY_MATERIAL] },
    {
        name: "transition",
        target: "screen",
        // The probes: opaque and transparent ones (three.js keys an opaque material's program apart).
        specs: [
            { ...COPY_MATERIALS.probe, transparent: false },
            { ...COPY_MATERIALS.probe, transparent: true },
            COPY_MATERIALS.flat,
            COPY_MATERIALS.behind,
            COPY_MATERIALS.front,
            TEXT_MATTER_MATERIAL,
        ],
    },
    {
        name: "falling matter",
        target: "screen",
        specs: [MATTER_MATERIALS.ridges, MATTER_MATERIALS.rocks, MATTER_MATERIALS.planet, MATTER_MATERIALS.pieces, MATTER_MATERIALS.clouds, PANEL_MATTER_MATERIAL],
    },
];


//hii