/**
 * The ground plan, as if all of it were level: how high something lies is up to
 * the ground itself. The floor is the small cubes of the site, laid down.
 * Gardens lie on it in the
 * shape of the brand's sparkle, tip to tip like the petals in one of the cubes,
 * and what is left between four of them is a clearing with a gate to each side.
 * It goes on like this without an end. In a garden the cubes are in flower, as
 * the brand's kit draws them, and out of them stand the flowers. Nothing here
 * paints, and nothing here is by chance.
 */
import { noted } from './math.ts';

/** How wide a cube is, in the measure of the figures: Lubo is 52 high. */
export const CELL = 6.4;
/** From one clearing to the next, and from the middle of a garden to its tip, in cubes. */
export const PERIOD = 40; export const TIP = 12;
export const SPAN = PERIOD * CELL;

/** The sparkle as a distance, its tip at one: four round bites out of a square, and round tips. Less than nothing is inside. */
export function sparkle(x: number, y: number): number { let [a, b] = [Math.abs(x), Math.abs(y)]; if (a < b) [a, b] = [b, a]; return a > 0.9163 ? Math.hypot(a - 0.9163, b) - 0.0837 : 0.8326 - Math.hypot(a - 0.9163, b - 0.9163); }

const inside = (x: number, z: number) => sparkle((x + 0.5) / TIP, (z + 0.5) / TIP) < 0;
/** How many cubes away the edge is: one for those at the edge itself. */
function depth(x: number, z: number): number { if (!inside(x, z)) return 0; for (let r = 1; r < TIP; r++) for (let j = -r; j <= r; j++) for (const i of [Math.abs(j) - r, r - Math.abs(j)]) if (!inside(x + i, z + j)) return r; return TIP; }
/** One cube of a garden: its place from the middle of it, and how far it is from the edge. */
export type Plot = { x: number; z: number; deep: number };
export const BED: readonly Plot[] = (() => { const out: Plot[] = []; for (let z = -TIP; z < TIP; z++) for (let x = -TIP; x < TIP; x++) { const deep = depth(x, z); if (deep) out.push({ x, z, deep }); } return out; })();

/** Only a few flowers stand in a garden, each with ground of its own round it: small ones at the edge, the largest in the middle. */
export type Place = { x: number; z: number; deep: number; /** 0 at the edge, 1 half way, 2 in the middle. */ row: 0 | 1 | 2; dice: number };
/** So far apart they stand at the least, in cubes. They stand as they came up, and not in rows. */
const APART = 3.2;
export const PLACES: readonly Place[] = BED.filter(({ deep }) => deep > 1).sort((a, b) => noted(a.x, a.z, 103) - noted(b.x, b.z, 103)).reduce<Plot[]>((all, one) => (all.every((two) => Math.hypot(one.x - two.x, one.z - two.z) >= APART) ? [...all, one] : all), []).map(({ x, z, deep }) => ({ x, z, deep, row: deep < 3 ? 0 : deep < 4 ? 1 : 2, dice: noted(x, z, 21) }));

/** The middle of the world is that of the land, as long as nobody goes far. */
export const HERE = { i: 0, j: 0 } as const;
/** Which garden a place belongs to, or would if it were in one. */
export const bedOf = (x: number, z: number): [number, number] => [Math.floor(x / SPAN), Math.floor(z / SPAN)];
/** The middle of a garden. */
export const middle = (i: number, j: number): [number, number] => [(i + 0.5) * SPAN, (j + 0.5) * SPAN];
/** Every other one has the brand's other colour, as on a board. */
export const second = (i: number, j: number) => ((i + j) & 1) === 1;
/** They are all the same one, turned: a quarter for every step to the side, and seen in a mirror for every step ahead. */
export const turned = (i: number, j: number): readonly [number, number, number, number] => { const k = ((i % 4) + 4) % 4; const m = j & 1 ? -1 : 1; const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k]; return [c * m, -s, s * m, c]; };
/** A place of a garden that is turned, in the world. Cubes are counted by their corner, so it is their middle that is turned. Where the middle of the world is not that of the land, `at` is how many gardens further the land is. */
export function placed(i: number, j: number, x: number, z: number, at: { readonly i: number; readonly j: number } = HERE): [number, number] { const [a, b, c, d] = turned(i + at.i, j + at.j); const [cx, cz] = middle(i, j); const [u, v] = [(x + 0.5) * CELL, (z + 0.5) * CELL]; return [cx + a * u + b * v, cz + c * u + d * v]; }
/** How far a place is from the edge of the nearest garden, in the measure of the world. Less than nothing is inside. */
export function away(x: number, z: number): number { const [i, j] = bedOf(x, z); const [cx, cz] = middle(i, j); return sparkle((x - cx) / (TIP * CELL), (z - cz) / (TIP * CELL)) * TIP * CELL; }

/**
 * What every cube of the floor is while nobody is near, once for all gardens:
 * how far it is open, in the three strengths of the site, the strongest along a
 * garden and thinning out from it; how far it is in flower, eight petals at a
 * half and sixteen at one; and in which of the brand's four colours it would be: green, white, a deep
 * purple, purple.
 */
export const REST: Float32Array = (() => {
  const out = new Float32Array(PERIOD * PERIOD * 3); for (let r = 0; r < PERIOD; r++) for (let c = 0; c < PERIOD; c++) {
    // A garden lies in the middle of the picture; the clearings are at its corners.
    const [x, z] = [c - PERIOD / 2, r - PERIOD / 2]; const [dice, lonely, hue] = [noted(c, r, 41), noted(c, r, 42), noted(c, r, 43)]; const deep = depth(x, z); const at = (r * PERIOD + c) * 3; out[at + 2] = hue < 0.46 ? 0 : hue < 0.62 ? 1 : hue < 0.8 ? 2 : 3;
    if (deep) { out[at] = deep < 2 || dice < 0.55 ? 1 : 0.62; out[at + 1] = deep < 2 ? 0 : dice < 0.13 ? 1 : dice < 0.34 ? 0.55 : 0; continue; }
    let near = 9; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const [a, b] = [x + i, z + j]; if (inside(a, b) || inside(a - PERIOD, b) || inside(a + PERIOD, b) || inside(a, b - PERIOD) || inside(a, b + PERIOD)) near = Math.min(near, Math.hypot(i, j)); }
    out[at] = near < 1.1 ? (dice < 0.6 ? 0.62 : 0.32) : near < 2.3 ? (dice < 0.4 ? 0.32 : 0) : near < 4 && lonely < 0.08 ? 0.32 : 0;
  } return out;
})();
