import * as THREE from "three";
import { SKILLS } from "@/config/skills";
import { CATEGORIES } from "@/config/skillsData";
import { labelShare, LABEL_ROW } from "./atlas";
import { orbits, smooth } from "./orbits";
import { VIEW_GLSL } from "./shaders";

/**
 * Skills: the category labels, set along the outer orbits in front of their technologies, travelling with them. Each is a strip bent to its
 * orbit. Over the hole a label reads clockwise with its feet toward the hole, below it the other way round, so it is always upright; it
 * dims for a moment as it passes a side, where it turns over.
 */
const SEGMENTS = 28;
const COUNT = CATEGORIES.length;
const VERTS = (SEGMENTS + 1) * 2;

export const LABELS_MATERIAL: THREE.ShaderMaterialParameters = {
    vertexShader: /* glsl */ `
precision highp float;
${VIEW_GLSL}
attribute vec3 aText;   // u, v, light
varying vec3 vText;
void main() { vText = aText; gl_Position = toClip(position.xy); }`,
    fragmentShader: /* glsl */ `
precision highp float;
uniform sampler2D uText;
uniform float uShare[${CATEGORIES.length}];
uniform float uGone[${CATEGORIES.length}];   // leaving for Projects: how far each label is gone (0 at rest)
varying vec3 vText;
void main() {
  float m = texture2D(uText, vText.xy).r;
  float halo = textureLod(uText, vText.xy, 3.5).r;
  float on = smoothstep(1.0, 2.0, vText.z);
  vec3 c = mix(vec3(1.25, 0.72, 1.0), vec3(1.65, 0.98, 0.52), on);
  float a = min(vText.z, 1.0);
  int row = int(floor(vText.y * ${CATEGORIES.length}.0));
  if (uGone[row] > 0.0) a *= smoothstep(uGone[row] - 0.10, uGone[row], vText.x / uShare[row] + 0.02) * step(uGone[row], 0.999);
  gl_FragColor = vec4(c * (m * (0.8 + 0.45 * on) + halo * (0.05 + 0.16 * on)) * a, m * 0.55 * a);
}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
};

export function buildLabels(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(COUNT * VERTS * 3), 3);
    const text = new THREE.BufferAttribute(new Float32Array(COUNT * VERTS * 3), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    text.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", position);
    g.setAttribute("aText", text);
    const index: number[] = [];
    for (let k = 0; k < COUNT; k++) {
        for (let i = 0; i < SEGMENTS; i++) {
            const a = k * VERTS + i * 2;
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
    }
    g.setIndex(index);
    return g;
}

/** Where each label is now, for its press area (ui/skills/OrbitField.tsx): offset from the hole (design px), turn on screen (rad), light. */
export const labelPlaces = CATEGORIES.map(() => ({ x: 0, y: 0, turn: 0, light: 0, width: 0 }));

const p = { x: 0, y: 0, nx: 0, ny: 0 };

/** `glow`: per category, 0..1 (its view is open, or it is pointed at). */
export function writeLabels(g: THREE.BufferGeometry, glow: Float32Array, alpha: number) {
    const position = g.getAttribute("position") as THREE.BufferAttribute;
    const text = g.getAttribute("aText") as THREE.BufferAttribute;
    const P = position.array as Float32Array;
    const T = text.array as Float32Array;
    const height = (LABEL_ROW / 40) * SKILLS.lane.labelSize;
    orbits.tracks.labels.forEach((label, k) => {
        const track = orbits.tracks.lanes[label.lane];
        const centre = label.centre + orbits.laneTurn[label.lane];
        const angle = track.angleAt(centre);
        track.point(angle, 0, p);
        const above = p.y < 0;
        const side = Math.min(1, Math.abs(p.y) / 46);
        const light = smooth(side) * alpha;
        const place = labelPlaces[k];
        place.x = p.x;
        place.y = p.y;
        place.turn = Math.atan2(p.nx, -p.ny) + (above ? 0 : Math.PI);
        place.light = light;
        place.width = label.half * 2;
        for (let i = 0; i <= SEGMENTS; i++) {
            const t = i / SEGMENTS;
            const a = track.angleAt(centre + (above ? 1 : -1) * (t - 0.5) * 2 * label.half);
            for (const s of [0, 1]) {
                const v = (k * VERTS + i * 2 + s) * 3;
                track.point(a, ((s ? 1 : -1) * (above ? 1 : -1) * height) / 2, p);
                P[v] = p.x;
                P[v + 1] = p.y;
                T[v] = t * labelShare[k];
                T[v + 1] = (k + (s ? 0.02 : 0.98)) / COUNT;
                T[v + 2] = light * (1 + glow[k]);
            }
        }
    });
    position.needsUpdate = true;
    text.needsUpdate = true;
}
