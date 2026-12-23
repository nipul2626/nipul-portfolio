import * as THREE from "three";

/**
 * The shared singularity's light paths: how light bends round the hole (a Schwarzschild black hole), for close views of it.
 *
 * singularity.ts owns the hole's state and draws it small, with a closed-form lens. Seen as large as in Skills, the shape of the bent
 * light is the picture: the far side of the disc rising over the shadow, its underside curling below, the thin rings where light has gone
 * round the hole once or twice. Those come from real paths, solved once here, on the CPU, and stored in one small texture.
 *
 * The hole is round, so a path depends only on how far from the centre it is aimed (b) and how far round it has swept (phi). The table
 * holds 1/r for every (b, phi): it knows nothing of the disc's tilt, the window or the hole's size on screen, so none of them ever needs
 * it rebuilt (a transition may tilt, move or grow the hole freely). Lengths are in Schwarzschild radii: the shadow's edge is at 2.598.
 */
export const SHADOW_RS = 2.598076;
const B_MAX = 18;
const PHI_MAX = 3 * Math.PI;
const WIDTH = 1024;
const HEIGHT = 384;

let table: THREE.DataTexture | null = null;

/** u'' = 1.5 u^2 - u along the swept angle, by fourth-order Runge-Kutta. */
function solve(data: Uint16Array) {
    const half = THREE.DataUtils.toHalfFloat;
    const sub = 3;
    const h = PHI_MAX / ((HEIGHT - 1) * sub);
    const f = (u: number) => 1.5 * u * u - u;
    for (let i = 0; i < WIDTH; i++) {
        // Columns crowd toward the shadow's edge, where paths change fastest.
        const x = ((i + 0.5) / WIDTH) * 2 - 1;
        const b = Math.max(1e-3, x < 0 ? SHADOW_RS * (1 - x * x) : SHADOW_RS + (B_MAX - SHADOW_RS) * x * x);
        let u = 0;
        let v = 1 / b;
        let out = 0; // 1: escaped, 2: fell in
        let bend = 0;
        for (let j = 0; j < HEIGHT; j++) {
            const k = (j * WIDTH + i) * 2;
            data[k] = half(out === 1 ? 0 : out === 2 ? 1.2 : u);
            for (let s = 0; s < sub && !out; s++) {
                const k1 = f(u);
                const k2 = f(u + 0.5 * h * v);
                const k3 = f(u + 0.5 * h * v + 0.25 * h * h * k1);
                const k4 = f(u + h * v + 0.5 * h * h * k2);
                u += h * v + ((h * h) / 6) * (k1 + k2 + k3);
                v += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
                if (u <= 0) {
                    out = 1;
                    bend = (j * sub + s + 1) * h - Math.PI;
                } else if (u >= 1.2) out = 2;
            }
        }
        const total = half(out === 1 ? Math.max(0, bend) : 6);
        for (let j = 0; j < HEIGHT; j++) data[(j * WIDTH + i) * 2 + 1] = total;
    }
}

/** The table (R: 1/r, G: the path's total bending), solved on first use and kept for the session. */
export function lensTable(): THREE.DataTexture {
    if (table) return table;
    const data = new Uint16Array(WIDTH * HEIGHT * 2);
    solve(data);
    table = new THREE.DataTexture(data, WIDTH, HEIGHT, THREE.RGFormat, THREE.HalfFloatType);
    table.minFilter = table.magFilter = THREE.LinearFilter;
    table.needsUpdate = true;
    return table;
}

export function releaseLensTable() {
    table?.dispose();
    table = null;
}

/**
 * q: offset from the hole in Schwarzschild radii on screen, x right, y up, in the disc's rolled frame. inc: 0 = face on. The far half of
 * the disc is the upper one.
 */
export const LENS_GLSL = /* glsl */ `
uniform sampler2D uLens;
const float SHADOW_RS = ${SHADOW_RS};
float lensColumn(float b) {
  float d = b - SHADOW_RS;
  return 0.5 + 0.5 * sign(d) * sqrt(clamp(abs(d) / (d < 0.0 ? SHADOW_RS : ${(B_MAX - SHADOW_RS).toFixed(6)}), 0.0, 1.0));
}
// The angle a path sweeps before it first meets the disc's plane; it meets it again every half turn.
float firstCrossing(vec2 q, float inc) { return atan(cos(inc), -q.y / max(length(q), 1e-4) * sin(inc)); }
// Where the path aimed at q meets the disc's plane after sweeping phi: a place on the disc (xy) and its distance from the hole (z).
vec3 discCrossing(vec2 q, float inc, float phi) {
  float b = length(q);
  vec2 e = q / max(b, 1e-4);
  float u = texture2D(uLens, vec2(lensColumn(b), phi / ${PHI_MAX.toFixed(6)})).r;
  float r = u > 0.0005 ? 1.0 / u : 2000.0;
  return vec3(r * sin(phi) * e.x, r * (sin(phi) * e.y * cos(inc) - cos(phi) * sin(inc)), r);
}
float bending(float b) { return texture2D(uLens, vec2(lensColumn(b), 0.5)).g; }
`;
