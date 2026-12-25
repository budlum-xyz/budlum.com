/**
 * The first page: the garden in the middle, every other network a stone round
 * it, and the vines that hold them. Measured on a paper of 1440 by 900 whose
 * middle is the garden's.
 */
import { at, path, tangent, type Curve, type P } from './shape.ts';
import type { Face } from './solid.ts';
import { chance } from './island.ts';

/** Where a stone lies, how large it is, which one, and how it is turned. */
export type Lying = { x: number; y: number; size: number; kind: number; yaw: number; pitch: number; roll: number; far: number };
/** Those the vines hold come first, three on each side, from the top down. */
const HELD: [number, number, number, number][] = [[-318, -62, 74, 6], [-292, 34, 60, 9], [-226, 104, 52, 1], [312, -76, 70, 11], [306, 26, 64, 8], [232, 108, 54, 5]];
const LEFT: [number, number, number, number][] = [
  [-560, -132, 128, 0], [-430, -126, 70, 2], [-452, -30, 96, 13], [-640, -8, 92, 5], [-560, 72, 118, 12], [-700, 100, 104, 7], [-420, 74, 74, 10], [-640, 190, 124, 1], [-500, 178, 84, 8], [-372, 152, 56, 4], [-716, 262, 112, 9], [-560, 292, 126, 3], [-440, 268, 92, 6], [-330, 232, 54, 2], [-664, 384, 132, 11], [-500, 398, 116, 13], [-376, 356, 88, 0], [-270, 330, 58, 7],
];
const RIGHT: [number, number, number, number][] = [
  [540, -140, 118, 12], [426, -140, 72, 8], [640, -70, 112, 9], [448, -38, 92, 1], [560, 12, 88, 6], [688, 60, 126, 3], [430, 66, 70, 13], [560, 118, 104, 0], [420, 160, 60, 10], [676, 190, 120, 7], [500, 214, 92, 4], [608, 292, 124, 5], [716, 330, 108, 2], [456, 306, 90, 11], [360, 246, 54, 9], [540, 398, 128, 8], [400, 390, 92, 12], [292, 338, 60, 6],
];
const BELOW: [number, number, number, number][] = [[-168, 404, 86, 9], [-62, 424, 104, 12], [58, 414, 92, 5], [172, 408, 82, 1]];

/** On a page that is higher than wide: two rows under the garden, and none beside it. */
const TALL: [number, number, number, number][] = [[-280, 512, 104, 3], [-168, 500, 92, 9], [-56, 516, 108, 12], [58, 502, 90, 1], [170, 514, 104, 13], [284, 500, 96, 5], [-226, 628, 112, 7], [-112, 618, 96, 0], [2, 632, 114, 6], [114, 620, 98, 11], [228, 630, 110, 8], [-330, 622, 90, 4], [334, 624, 92, 2]];

export function stonesOf(tall = false): Lying[] {
  const next = chance(2026);
  return [...HELD, ...(tall ? TALL : [...LEFT, ...RIGHT, ...BELOW])].map(([x, y, size, kind], i) => ({ x, y, size, kind, yaw: next() * 360, pitch: 8 + next() * 34, roll: (next() - 0.5) * 50, far: i < 6 ? 0 : 0.25 + 0.75 * Math.min(1, Math.hypot(x, y * 1.4) / 760) }));
}

/** Where the vines leave the garden, in the same measure, for its `HELD` stones. */
export const HOLDS: [P, P, number][] = [[[-196, -10], [-300, -52], 34], [[-178, 4], [-276, 40], 44], [[-120, 40], [-212, 98], 34], [[196, -10], [294, -64], 34], [[178, 4], [290, 32], 44], [[120, 40], [218, 102], 34]];

/** A vine from one place to another, hanging through by `sag`, with its leaves. */
export function reach(from: P, to: P, sag: number, seed: number, wide = 3.4): Face[] {
  const c: Curve = [from, [from[0] + (to[0] - from[0]) * 0.3, from[1] + (to[1] - from[1]) * 0.1 + sag], [from[0] + (to[0] - from[0]) * 0.72, to[1] + sag * 0.8], to];
  const next = chance(seed); const long = Math.hypot(to[0] - from[0], to[1] - from[1]); const count = Math.max(4, Math.round(long / 9)); const leaves: string[][] = [[], []];
  for (let i = 1; i <= count; i++) for (const side of [1, -1] as const) {
    if (next() < 0.1) continue;
    const t = Math.min(0.99, (i - 0.4 + next() * 0.3) / count); const p = at(c, t); const v = tangent(c, t); const a = Math.atan2(v[1], v[0]) + side * (0.85 + next() * 0.5); const l = wide * (3.1 + next() * 1.4); const w = l * 0.24;
    const [cos, sin] = [Math.cos(a), Math.sin(a)]; const put = (x: number, y: number): P => [p[0] + x * cos - y * sin, p[1] + x * sin + y * cos];
    leaves[side > 0 ? 0 : 1].push(path([[put(0, 0), put(l * 0.3, -w * 1.32), put(l * 0.7, -w * 1.32), put(l, 0)], [put(l, 0), put(l * 0.7, w * 1.32), put(l * 0.3, w * 1.32), put(0, 0)]]));
  }
  return [{ name: 'twig', d: path([c], true), line: { tone: 's5', width: wide } }, { name: 'leaf', d: leaves[1].join(''), fill: { tone: 'm4' } }, { name: 'leaf light', d: leaves[0].join(''), fill: { tone: 'm6' } }];
}
