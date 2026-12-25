/**
 * The garden: his three layers, and on the grass a flower for everybody in
 * it. One stands in the middle, two side by side, three in a triangle, four
 * as in the drawing; where there are more they stand closer and look about.
 */
import { flower, reach, TALL, type Pose } from './flower.ts';
import { DEEP, FRONT, land, WIDE, type Layers } from './land.ts';
import { chance, clamp, mix, type P, type Shape } from './shapes.ts';

/** Where somebody stands: the foot, how large, and where they look by themselves. */
export type Stand = Required<Pick<Pose, 'x' | 'y' | 'size' | 'tall' | 'side' | 'nod' | 'turn'>>;
const MID = WIDE / 2;
/** A place on the face, both ways from -1 to 1, as the drawing sees it: what is nearer is a little larger. */
const seen = (u: number, v: number): P => { const w = 1 - 0.1667 * v; return [MID + (MID * u) / w, (505 + 505 * v) / w]; };
/** Whether a place lies on the sparkle, `room` from its edge. */
const inside = (u: number, v: number, room: number) => { const [a, b] = [Math.abs(u), Math.abs(v)]; const e = 11 / 12; if (a > 1 - room || b > 1 - room) return false; if (a > e || b > e) return Math.min(a, b) < 1 / 12 - room; return Math.hypot(e - a, e - b) > 10 / 12 + room; };

const known = new Map<number, Stand[]>();
/** The places of `count` flowers, those at the back first. */
export function stands(count: number): Stand[] {
  const had = known.get(count); if (had) return had;
  const at = (x: number, y: number, size: number, more: Partial<Stand> = {}): Stand => ({ x, y, size, tall: TALL, side: 0, nod: 0, turn: 0, ...more }); let all: Stand[];
  if (count <= 0) all = [];
  else if (count === 1) all = [at(MID, 700, 330, { tall: 1.62 })];
  else if (count === 2) all = [at(MID - 330, 640, 290, { side: 10, tall: 1.5 }), at(MID + 330, 640, 290, { side: -10, tall: 1.5 })];
  else if (count === 3) all = [at(MID, 470, 268, { tall: 1.6 }), at(MID - 372, 720, 268, { side: 8 }), at(MID + 372, 720, 268, { side: -8 })];
  // Four is the drawing.
  else if (count === 4) all = [at(MID, 379, 259.6), at(646, 606, 259.6), at(1390, 606, 259.6), at(MID, 887, 259.6)];
  else {
    const next = chance(count * 31 + 7); const size = 258 * (4 / count) ** 0.4; const spots: P[] = []; const pool: P[] = [];
    while (pool.length < 900) { const u = next() * 2 - 1; const v = next() * 2 - 1; if (Math.abs(u) < 0.84 && v > -0.62 && inside(u, v, 0.055)) pool.push([u, v]); }
    // One after another, each as far from the others as the grass allows; the first stands in front of the middle.
    spots.push([0, 0.42]);
    while (spots.length < count) { let best = pool[0]; let far = -1; for (const p of pool) { const d = Math.min(...spots.map((q) => Math.hypot(p[0] - q[0], (p[1] - q[1]) * 0.92))) - 0.16 * Math.hypot(p[0], p[1] - 0.1); if (d > far) { far = d; best = p; } } spots.push(best); }
    all = spots.map(([u, v], i) => { const [x, y] = seen(u, v); const near = 1 / (1 - 0.1667 * v); const way = i % 2 ? 1 : -1;
      return at(x, y, size * mix(0.92, 1.08, next()) * near ** 0.7, { tall: TALL * mix(0.92, 1.42, next()), side: clamp(way * mix(12, 46, next()) + u * 14, -52, 52), nod: mix(0, 24, next()), turn: mix(-24, 24, next()) }); });
  }
  all.sort((a, b) => a.y - b.y); known.set(count, all); return all;
}

/** Somebody as they are drawn now: where they stand, and what they do there. */
export type Being = Stand & { open: number; grown: number; lean: number };
/** The whole of it. `extra` is what each does beside standing there. */
export function meadow(people: readonly Being[], layers: Layers = {}, apart = 0): Shape[] {
  const out = land(layers, apart);
  for (const one of [...people].sort((a, b) => a.y - b.y)) {
    if (one.grown <= 0) continue; const s = one.size;
    out.push({ name: 'shade', d: oval(one.x + s * 0.1, one.y - s * 0.02, s * 0.34 * one.grown, s * 0.11 * one.grown), fill: 'shade', alpha: 0.18 }, ...flower(one));
  }
  return out;
}
const oval = (x: number, y: number, a: number, b: number) => { const k = 0.5523; const f = (v: number) => Math.round(v * 10) / 10; return `M${f(x - a)} ${f(y)}C${f(x - a)} ${f(y - b * k)} ${f(x - a * k)} ${f(y - b)} ${f(x)} ${f(y - b)}C${f(x + a * k)} ${f(y - b)} ${f(x + a)} ${f(y - b * k)} ${f(x + a)} ${f(y)}C${f(x + a)} ${f(y + b * k)} ${f(x + a * k)} ${f(y + b)} ${f(x)} ${f(y + b)}C${f(x - a * k)} ${f(y + b)} ${f(x - a)} ${f(y + b * k)} ${f(x - a)} ${f(y)}Z`; };

/** The paper of the whole garden, with room for the highest flower. */
export const PAPER = { x: -20, y: -390, width: WIDE + 40, height: DEEP + 410 } as const;
export { FRONT, reach };
export const still = (count: number): Being[] => stands(count).map((one) => ({ ...one, open: 1, grown: 1, lean: 0 }));
