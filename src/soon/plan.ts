/**
 * The ground plan. Beds of flowers in the shape of the brand's sparkle lie on
 * a floor of cubes, tip to tip like the petals in one of the cubes, and what is
 * left between four of them is a round place with a gate to each side. It goes
 * on like this without an end. A bed is built as the heart of the design file
 * is: cubes of different heights, a plain one all round and a flower on each
 * of the others. Nothing here paints, and nothing here is by chance.
 */
import { clamp, noted } from './math.ts';

/** How wide a cube is, in the measure of the figures: Lubo is 52 high. */
export const CELL = 6.4;
/** From one round place to the next, and from the middle of a bed to its tip, in cubes. */
export const PERIOD = 40; export const TIP = 17;
export const SPAN = PERIOD * CELL;

/** The sparkle as a distance, its tip at one: four round bites out of a square, and round tips. Less than nothing is inside. */
export function sparkle(x: number, y: number): number { let [a, b] = [Math.abs(x), Math.abs(y)]; if (a < b) [a, b] = [b, a]; return a > 0.9163 ? Math.hypot(a - 0.9163, b) - 0.0837 : 0.8326 - Math.hypot(a - 0.9163, b - 0.9163); }

/** One cube of a bed: its place from the middle of it, how high it stands, and how far it is from the edge. */
export type Brick = { x: number; z: number; high: number; deep: number; flower: boolean };
const inside = (x: number, z: number) => sparkle((x + 0.5) / TIP, (z + 0.5) / TIP) < 0;
/** How many cubes away the edge is: one for those at the edge itself. */
function depth(x: number, z: number): number { if (!inside(x, z)) return 0; for (let r = 1; r < TIP; r++) for (let j = -r; j <= r; j++) for (const i of [Math.abs(j) - r, r - Math.abs(j)]) if (!inside(x + i, z + j)) return r; return TIP; }
/** The heights are those of the heart: four of them, each next to another, and a little more towards the middle. */
export const LOW = 1.9; const BASE = 3.1; const STEP = 0.85;
export const BED: readonly Brick[] = (() => {
  const out: Brick[] = []; for (let z = -TIP; z < TIP; z++) for (let x = -TIP; x < TIP; x++) { const deep = depth(x, z); if (!deep) continue; const flower = deep > 1; out.push({ x, z, deep, flower, high: flower ? BASE + STEP * Math.floor(noted(x, z, 3) * 4) + 0.42 * Math.min(6, deep - 2) : LOW }); } return out;
})();
const HIGH = new Map(BED.map((one) => [`${one.x} ${one.z}`, one.high]));
/** How high the cubes to each side of one stand: right, left, ahead and behind. */
export const beside = ({ x, z }: Brick): [number, number, number, number] => [HIGH.get(`${x + 1} ${z}`) ?? 0, HIGH.get(`${x - 1} ${z}`) ?? 0, HIGH.get(`${x} ${z + 1}`) ?? 0, HIGH.get(`${x} ${z - 1}`) ?? 0];

/** Flowers grow out of every other cube, in slanting rows, as they are set in a bed. */
export type Place = { x: number; z: number; high: number; deep: number; /** 0 at the edge, 1 half way, 2 in the middle. */ row: 0 | 1 | 2; dice: number };
export const PLACES: readonly Place[] = BED.filter(({ x, z, flower }) => flower && (((x + 2 * z) % 4) + 4) % 4 === 1).map(({ x, z, high, deep }) => ({ x, z, high, deep, row: deep < 4 ? 0 : deep < 7 ? 1 : 2, dice: noted(x, z, 21) }));

/** Which bed a place belongs to, or would if it were in one. */
export const bedOf = (x: number, z: number): [number, number] => [Math.floor(x / SPAN), Math.floor(z / SPAN)];
/** The middle of a bed. */
export const middle = (i: number, j: number): [number, number] => [(i + 0.5) * SPAN, (j + 0.5) * SPAN];
/** Every other bed has the brand's other colour, as on a board. */
export const second = (i: number, j: number) => ((i + j) & 1) === 1;
/** Beds are the same one, turned: a quarter for every step to the side, and seen in a mirror for every step ahead. */
export const turned = (i: number, j: number): readonly [number, number, number, number] => { const k = ((i % 4) + 4) % 4; const m = j & 1 ? -1 : 1; const [c, s] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k]; return [c * m, -s, s * m, c]; };
/** A place of a bed that is turned, in the world. Cubes are counted by their corner, so it is their middle that is turned. */
export function placed(i: number, j: number, x: number, z: number): [number, number] { const [a, b, c, d] = turned(i, j); const [cx, cz] = middle(i, j); const [u, v] = [(x + 0.5) * CELL, (z + 0.5) * CELL]; return [cx + a * u + b * v, cz + c * u + d * v]; }
/** How far a place is from the edge of the nearest bed, in the measure of the world. Less than nothing is inside. */
export function away(x: number, z: number): number { const [i, j] = bedOf(x, z); const [cx, cz] = middle(i, j); return sparkle((x - cx) / (TIP * CELL), (z - cz) / (TIP * CELL)) * TIP * CELL; }

/**
 * Which cubes of the floor are open, once for all places: in the three strengths
 * of the site, the strongest along a bed, thinning out from it, with one missing
 * here and there. The numbers are what the design file says: 1, .62 and .32.
 */
export const OPEN: Float32Array = (() => {
  const out = new Float32Array(PERIOD * PERIOD); for (let r = 0; r < PERIOD; r++) for (let c = 0; c < PERIOD; c++) {
    // A bed lies in the middle of the picture; the places are at its corners.
    const [x, z] = [c - PERIOD / 2, r - PERIOD / 2]; if (inside(x, z)) continue; let near = 9; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const [a, b] = [x + i, z + j]; if (inside(a, b) || inside(a - PERIOD, b) || inside(a + PERIOD, b) || inside(a, b - PERIOD) || inside(a, b + PERIOD)) near = Math.min(near, Math.hypot(i, j)); }
    const dice = noted(c, r, 41); const lonely = noted(c, r, 42); out[r * PERIOD + c] = near < 1.1 ? (dice < 0.94 ? 1 : 0.62) : near < 1.6 ? (dice < 0.8 ? 1 : 0.62) : near < 2.3 ? (dice < 0.5 ? 0.62 : dice < 0.66 ? 1 : 0) : near < 3.3 ? (dice < 0.26 ? 0.62 : dice < 0.4 ? 0.32 : 0) : near < 5 && lonely < 0.07 ? 0.32 : 0;
  } return out;
})();

/** What lies in the middle of a place, thirteen cubes wide: each row from its left as one stands before it, the furthest first. */
export const SIGNS = {
  sparkle: ['......#......', '......#......', '......#......', '.....###.....', '.....###.....', '...#######...', '#############', '...#######...', '.....###.....', '.....###.....', '......#......', '......#......', '......#......'],
  heart: ['.............', '..###...###..', '.#####.#####.', '#############', '#############', '#############', '#############', '.###########.', '..#########..', '...#######...', '....#####....', '.....###.....', '......#......'],
  flower: ['##.........##', '####.....####', '.####...####.', '.#####.#####.', '..####.####..', '...###.###...', '......#......', '...###.###...', '..####.####..', '.#####.#####.', '.####...####.', '####.....####', '##.........##'],
  key: ['.............', '.............', '..#..........', '..#..........', '..#..........', '.###.........', '#############', '.###......#..', '..#.......#..', '..#..........', '..#..........', '.............', '.............'],
  cross: ['##.........##', '###.......###', '.###.....###.', '..###...###..', '...###.###...', '....#####....', '.....###.....', '....#####....', '...###.###...', '..###...###..', '.###.....###.', '###.......###', '##.........##'],
  b: ['##...........', '##...........', '##..#######..', '##.#########.', '##.##.....##.', '##.#.......##', '####.......##', '####.......##', '####.......##', '#####.....##.', '######...###.', '###########..', '##########...'],
  u: ['##.........##', '##.........##', '##.........##', '##.........##', '##.........##', '##.........##', '##.........##', '###.......###', '###.......###', '####.....####', '######.######', '#############', '#############'],
  d: ['...........##', '...........##', '..#######..##', '.#########.##', '.##.....##.##', '##.......#.##', '##.......####', '##.......####', '##.......####', '.##.....#####', '.###...######', '..###########', '...##########'],
  l: ['##...........', '##...........', '##...........', '##...........', '##...........', '##...........', '##...........', '###..........', '###..........', '####.........', '######.......', '#############', '.############'],
  m: ['#############', '#############', '######.######', '####.....####', '###..##...###', '##...##....##', '##...##....##', '##...##....##', '##...##....##', '##...##....##', '##...##....##', '##...##....##', '##...##....##'],
} as const;
export type Sign = keyof typeof SIGNS;
export const WORD: readonly Sign[] = ['b', 'u', 'd', 'l', 'u', 'm'];
/** Straight ahead of the first place, one after another, stands the name; in all the others are the brand's signs. */
export function signOf(i: number, j: number): Sign { if (i === 0 && j === 0) return 'sparkle'; if (i === 0 && j >= 1 && j <= WORD.length) return WORD[j - 1]; const others: readonly Sign[] = ['heart', 'flower', 'key', 'sparkle', 'heart', 'cross']; return others[Math.floor(noted(i, j, 61) * others.length) % others.length]; }
const cells = new Map<Sign, readonly (readonly [number, number])[]>();
/** The cubes of a sign from the middle of its place, as whoever comes from the first place reads it: their left is where x is more. */
export function cubesOf(sign: Sign): readonly (readonly [number, number])[] { let had = cells.get(sign); if (!had) { had = SIGNS[sign].flatMap((row, r) => [...row].flatMap((one, c) => (one === '#' ? [[6 - c, 6 - r] as const] : []))); cells.set(sign, had); } return had; }
/** How high the cubes of a sign stand. */
export const RAISED = 1.5;
export const near = (v: number, low: number, high: number) => clamp((v - low) / (high - low));
