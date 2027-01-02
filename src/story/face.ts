/**
 * Who lives on the world: the face of budlum.xyz in the middle of its front,
 * as it stands on the first screen there, and very few wallets besides. Cubes
 * are named by how high their ring is over the seam (0 is the first one above
 * it, -1 the first one below) and by how many of them lie between them and the
 * middle of the front (0 is the first one on the right, -1 on the left).
 */
import { curve } from '../own/time.ts';
import type { Globe } from './world.ts';

export type Spot = readonly [column: number, high: number];
/** Columns and rows of the team's cubes on a page of 64 by 36, those with a flower marked. They are the same as in budlumxyz/shared/land.ts. */
const FACE = ['27 14', '26 15 *', '27 15', '28 15', '26 16', '28 16', '26 17', '28 17', '26 18', '28 18', '26 19', '27 19', '28 19', '27 20', '30 19', '31 20', '32 20', '33 19', '36 14', '35 15', '36 15', '37 15 *', '35 16', '37 16 *', '35 17', '37 17', '35 18', '37 18', '35 19', '36 19', '37 19', '36 20'];
type Part = { at: Spot; flower: boolean; /** Which eye, or the mouth. */ of: 'left' | 'right' | 'mouth' };
export const PARTS: readonly Part[] = FACE.map((one) => { const [column, row, flower] = one.split(' '); const x = Number(column) - 32; return { at: [x, 17 - Number(row)] as const, flower: flower !== undefined, of: x < -3 ? 'left' : x > 2 ? 'right' : 'mouth' }; });
/** The middle row of an eye, and the cube that is only there while it is closed. */
const EYES = { left: -5, right: 4 } as const;
/** When what of it is there, in seconds since the two halves met: the eyes first and still closed, then the mouth, then they open. */
const WAKES = { eyes: 0.1, mouth: 0.42, opens: 0.92, all: 1.3 };
/** How closed the eyes are `u` seconds after they began to blink. */
const blinks = (u: number) => (u < 0 || u > 0.24 ? 0 : u < 0.07 ? curve('o', u / 0.07) : u < 0.11 ? 1 : 1 - curve('o', (u - 0.11) / 0.13));
export type Seen = { at: Spot; full: number; flower: boolean };
/** The face `since` it began to wake, or as far as it is still there while it goes; `blink` is how long ago it began to. */
export function face(since: number, stays: number, blink: number): Seen[] {
  if (since <= 0 || stays <= 0) return []; const closed = Math.max(1 - curve('b', (since - WAKES.opens) / 0.32), blinks(blink), 1 - curve('o', (stays - 0.45) / 0.4)); const out: Seen[] = [];
  for (const side of ['left', 'right'] as const) {
    const middle = EYES[side]; const came = (x: number) => curve('b', (since - WAKES.eyes - (side === 'left' ? 0 : 0.14) - (x - middle + 1) * 0.05) / 0.36); const goes = curve('o', stays / 0.4);
    for (const { at: [x, y], flower } of PARTS.filter((one) => one.of === side)) { const open = closed > 0.02 ? Math.min(1, Math.max(0, 3.9 * (1 - closed) - Math.abs(y) + 1)) : 1; const full = Math.min(came(x), goes, y === 0 ? 1 : curve('o', open)); if (full > 0.01) out.push({ at: [x, y], full, flower: flower && open >= 1 }); }
    const shut = Math.min(came(middle), goes, closed * 1.6); if (shut > 0.01) out.push({ at: [middle, 0], full: Math.min(1, shut), flower: false });
  }
  for (const { at, flower } of PARTS.filter((one) => one.of === 'mouth')) { const full = Math.min(curve('b', (since - WAKES.mouth - (at[0] + 2) * 0.05) / 0.36), curve('o', (stays - 0.3) / 0.4)); if (full > 0.01) out.push({ at, full, flower }); }
  return out;
}
export const WOKEN = WAKES.all;

/** The few who live there besides, each far from the next: `x` is how far round from the middle of the front, in parts of a whole round. */
export const WALLETS: readonly (readonly [round: number, high: number, flower: boolean])[] = [[-0.118, 6, true], [0.132, 8, false], [-0.152, -4, false], [0.094, -10, true], [-0.06, -12, false], [0.168, -2, true], [0.03, 12, false], [-0.2, 9, false], [0.24, 4, false], [-0.262, -7, true], [0.33, -5, false], [-0.38, 3, false], [0.44, 9, true], [-0.46, -10, false]];
/** Which cube that is on a world of this size. */
export const spotOf = (one: Globe, round: number, high: number): Spot => { const far = Math.min(one.rings.length - 3, Math.round((Math.abs(high < 0 ? high + 1 : high) * one.radius) / 13.5)); const at = high < 0 ? -1 - far : far; return [Math.floor(round * one.rings[far]), at]; };
/** From one wallet to another: along its own ring first, and then up or down. Every cube on the way, without the two at its ends. */
export function way(one: Globe, from: Spot, to: Spot): Spot[] {
  const count = (high: number) => one.rings[high < 0 ? -1 - high : high]; const out: Spot[] = []; const turn = (to[0] + 0.5) / count(to[1]); const last = Math.floor(turn * count(from[1])); const step = Math.sign(last - from[0]); for (let x = from[0] + step; step && x !== last + step; x += step) out.push([x, from[1]]);
  const up = Math.sign(to[1] - from[1]); for (let y = from[1] + up; up && y !== to[1]; y += up) { const ring = y < 0 ? -1 - y : y; if (ring < one.rings.length) out.push([Math.floor(turn * count(y)), y]); } return out.filter(([x, y]) => !(x === to[0] && y === to[1]));
}
