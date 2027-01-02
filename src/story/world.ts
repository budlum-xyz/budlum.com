/**
 * Between two screens of the page there is one with nothing on it. What makes
 * a world of it comes from the two: the last rows of the ground above and the
 * first ones of the ground below leave their screens as they are, and what
 * was flat closes round the middle until the edges meet. No cube is made for
 * it, none is lost and none is stretched; going on, the same way is gone the
 * other way round, and every cube lies where it lay.
 *
 * Everything is counted in cubes here: x to the right, y up, z to whoever
 * looks. The page lies at z = 0. The world stands in it, most of it behind, so
 * a cube in the middle of its face is hardly larger than one on the ground.
 */
import { clamp, mix } from '../soon/math.ts';
import { curve } from '../own/time.ts';

const { PI, cos, sin, round } = Math;
/** One cube of a sheet: where it lies there, counted from the edge that leads, and where it stands on the world. */
export type Stone = { /** Columns from the middle. */ x: number; row: number; /** Half a round to each side. */ from: number; ring: number; /** Which one of its ring, from the back round the front. */ place: number; to: number };
export type Globe = { columns: number; /** Of the world. */ radius: number; /** How many cubes each ring has, from the seam to the pole. */ rings: readonly number[]; /** How long the way round each of them is. */ round: readonly number[]; /** How high one ring is. */ high: number; /** How far it comes out of the page towards whoever looks: its front is that much nearer than the ground. */ near: number; stones: readonly Stone[]; /** So many rows of each screen leave it; of the last one these columns stay, because no ring needs them. */ rows: number; stays: readonly number[] };

/** How large the world is on a page of so many cubes: three quarters of its height, or what a phone has room for. */
export const across = (columns: number, rows: number) => Math.min(rows * 0.75, columns * 0.835);

/** The same numbers, as far from one another as they can be: 0, a half, a quarter … */
const spread = (i: number) => { let [n, f, out] = [i, 0.5, 0]; while (n) { if (n & 1) out += f; n >>= 1; f /= 2; } return out; };

export function globe(columns: number, rows: number): Globe {
  const radius = across(columns, rows) / 2; const many = Math.max(3, round((PI * radius) / 2)); const step = PI / 2 / many;
  // An even number of them in every ring: so two stand side by side in the middle of each, and the face is straight.
  const rings = Array.from({ length: many }, (_, j) => Math.max(4, 2 * round(PI * radius * cos((j + 0.5) * step)))); const round_ = rings.map((_, j) => 2 * PI * radius * cos((j + 0.5) * step)); const all = rings.reduce((a, b) => a + b, 0); const taken = Math.ceil(all / columns);
  // Row by row; of a row that two rings share each takes some from everywhere.
  const order = Array.from({ length: columns }, (_, i) => i).sort((a, b) => spread(a) - spread(b)); const queue = Array.from({ length: taken }, (_, row) => order.map((column) => ({ column, row }))).flat(); const stones: Stone[] = []; let next = 0;
  rings.forEach((n, ring) => {
    const some = queue.slice(next, next + n).sort((a, b) => a.column - b.column || a.row - b.row); next += n;
    some.forEach(({ column, row }, place) => stones.push({ x: column + 0.5 - columns / 2, row, from: ((column + 0.5) / columns - 0.5) * 2 * PI, ring, place, to: ((place + 0.5) / n - 0.5) * 2 * PI }));
  });
  return { columns, radius, rings, round: round_, high: (PI * radius) / 2 / many, near: radius * 0.65, stones, rows: taken, stays: queue.slice(all).map(({ column }) => column) };
}

/** Where a cube is, and how it is turned: its place, and the directions of its right and upper side. */
export type Pose = Float32Array;
export const POSE = 9;

/** How far the sheets are on their way: 0 they lie in their screens, 1 they are the world. */
const WAY = { /** The edge goes, and for a while the sheet only comes, as it is; */ edge: [0, 0.94] as const, /** then the sides turn back, each row a little after the one below it, */ turns: [0.17, 0.88] as const, later: 0.0062, /** the rows lean back over the top, */ leans: [0.24, 0.88] as const, /** it comes towards us, */ comes: [0.34, 0.96] as const, /** and each cube finds its ring. */ finds: [0.28, 0.92] as const };
const part = (t: number, [a, b]: readonly [number, number], late = 0) => clamp((t - a - late) / (b - a));

/**
 * All cubes of one half after `t` of the way, where the edge of its sheet lies
 * at `edge` now. `up` is 1 for the one from above and -1 for the one from
 * below. They are one cloth all the time: a row is as far from the next as it
 * was, and only the cloth is bent.
 */
export function gather(one: Globe, t: number, edge: number, up: 1 | -1, out: Pose, at = 0): void {
  const { columns, radius, rings, round: round_, high, near, stones } = one; const comes = near * curve('io', part(t, WAY.comes)); /* Above the seam the lower one is already on the ground it lies on, and goes with it. */ const lead = up < 0 && edge > 0 ? edge : mix(edge, 0, curve('io', part(t, WAY.edge))); const lean = curve('s', part(t, WAY.leans)); const finds = curve('s', part(t, WAY.finds));
  // Down the middle of the cloth, in steps of half a cube: how high it is there and how far back.
  const rows = Math.ceil(Math.max(one.rows, rings.length * high)) + 2; const steps = rows * 4; const lie = new Float32Array((steps + 1) * 2); let [y, z] = [0, 0]; for (let i = 1; i <= steps; i++) { const a = lean * Math.min(PI / 2, ((i - 0.5) / 4) / radius); y += cos(a) / 4; z -= sin(a) / 4; lie[i * 2] = y; lie[i * 2 + 1] = z; }
  const read = (q: number, k: 0 | 1) => { const f = clamp(q * 4, 0, steps - 0.001); const i = Math.floor(f); return lie[i * 2 + k] + (lie[i * 2 + 2 + k] - lie[i * 2 + k]) * (f - i); };
  stones.forEach(({ row, from, ring, to }, n) => {
    const q = mix(row + 0.5, (ring + 0.5) * high, finds); const shut = curve('s', part(t, WAY.turns, WAY.later * q)); const a = mix(from, to, finds); const wide = mix(columns, round_[ring], finds); const leans = lean * Math.min(PI / 2, q / radius); const front = read(q, 1); let x: number; let back: number; let turn: number;
    if (shut < 0.002) { x = (wide * a) / (2 * PI); back = 0; turn = 0; } else { const r = wide / (2 * PI * shut); turn = a * shut; x = r * sin(turn); back = r * (1 - cos(turn)); }
    // A row that leans looks up, in front as at the back: how much is in the direction it looks.
    const [c, s, ct, st] = [cos(leans), sin(leans), cos(turn), sin(turn)]; const i = (at + n) * POSE;
    out[i] = x; out[i + 1] = up * (up * lead + read(q, 0)); out[i + 2] = comes + front - back; out[i + 3] = ct; out[i + 4] = 0; out[i + 5] = -st; out[i + 6] = -s * st; out[i + 7] = c * up; out[i + 8] = -s * ct;
    if (up < 0) { out[i + 6] *= -1; out[i + 8] *= -1; out[i + 7] = c; }
  });
}
