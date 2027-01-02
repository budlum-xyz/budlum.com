/**
 * The two hands under the arms: four fingers each, and in his drawing they
 * lie in one another. They come a little apart. The fingers try one another
 * as one tries a key, do not fit, rub and go back; once more, a little
 * higher, and back again. Then Budlum lights up, its light goes down both
 * arms from stone to stone, and when it is in the hands they go in, finger by
 * finger, and are his drawing.
 */
import { curve } from '../own/time.ts';
import { clamp } from '../soon/math.ts';
import type { Stone } from './stones3.ts';

/** Every finger from its root to its tip, the topmost first. The left hand's point to the right and the right hand's to the left. */
const LEFT = [['P1', 'P2', 'P6', 'B1'], ['P3', 'P5', 'P17'], ['P4', 'P21', 'P22', 'B3', 'P18'], ['H1', 'H2', 'P24', 'P25', 'P26', 'P28', 'P27', 'P30']] as const;
const RIGHT = [['P11', 'P10', 'P9', 'P8'], ['P14', 'P13', 'B2', 'P12'], ['T2385_1551', 'P15', 'P34', 'P16', 'P20'], ['T2304_1617', 'P33', 'P32', 'B4', 'P29']] as const;
export type Held = { /** Which way it goes to be apart: the left hand to the left. */ side: 1 | -1; finger: number; /** How far along the finger, from 0 at its root to 1 at its tip. */ along: number; seed: number };
/** A cube of the ground in the points of his drawing. */ export const CUBE = 43.52;
/** The middle of the ring that both arms make, and how high the land is in it. */ const RING = [2063, 980] as const;

const seedOf = (i: number) => ((i * 73) % 29) / 29;
export const HANDS = (stones: readonly Stone[]): readonly (Held | null)[] => stones.map(([name], i) => {
  for (const [side, hand] of [[-1, LEFT], [1, RIGHT]] as const) for (const [finger, all] of hand.entries()) { const at = (all as readonly string[]).indexOf(name); if (at >= 0) return { side, finger, along: at / (all.length - 1), seed: seedOf(i) }; }
  return null;
});
/** How far down its arm a stone is: 0 beside the land and 1 where the hands are. */
export const ARMS = (stones: readonly Stone[]): readonly number[] => stones.map(([, x, y]) => clamp((Math.atan2(Math.abs(x - RING[0]), RING[1] - y) / Math.PI - 0.14) / 0.78));

const go = (u: number, from: number, to: number) => clamp((u - from) / (to - from));
/** When the light begins to go down the arms and when it has reached the hands, in parts of the scene. */ export const LIGHT = [0.57, 0.72] as const;
/** What the light does to a stone while it goes by. */
export function passes(down: number, u: number): number { const front = go(u, LIGHT[0] + 0.02, LIGHT[1]) * 1.3 - 0.15; const d = (down - front) / 0.13; return u <= LIGHT[0] || u >= LIGHT[1] + 0.06 ? 0 : Math.exp(-d * d); }

type Moves = { /** 1 is as far as it ever goes, 0 is in its place. */ open: number; /** How much of a finger too high it tries. */ lift: number; rub: number; lands: number };
function moves(finger: number, side: number, u: number): Moves {
  // They do not move together: on one side the topmost is first, on the other the lowest.
  const late = (side > 0 ? finger : 3 - finger) * 0.018; const first = curve('io', go(u, 0.05 + late, 0.17 + late)); const back1 = curve('o', go(u, 0.235 + late * 0.5, 0.33 + late * 0.5)); const high = curve('io', go(u, 0.28, 0.38)); const second = curve('io', go(u, 0.345 + late, 0.44 + late)); const back2 = curve('o', go(u, 0.5 + late * 0.4, 0.58 + late * 0.4)); const from = 0.705 + finger * 0.032; const last = curve('io', go(u, from, from + 0.105)); const low = curve('io', go(u, 0.6, 0.72));
  const meet1 = 0.36 + 0.14 * ((finger * 2 + (side > 0 ? 1 : 0)) % 3); const meet2 = 0.24 + 0.1 * ((finger + (side > 0 ? 2 : 0)) % 3); let open = 1; open += (meet1 - open) * first; open += (0.95 - open) * back1; open += (meet2 - open) * second; open += (0.8 - open) * back2; open -= open * last;
  const rubs = (a: number, b: number) => { const v = go(u, a + late, b + late); return v > 0 && v < 1 ? Math.sin(v * Math.PI) : 0; }; const v = go(u, from + 0.085, from + 0.16); return { open, lift: high * (1 - low), rub: rubs(0.14, 0.26) + rubs(0.41, 0.52) * 1.15, lands: v > 0 && v < 1 ? Math.sin(v * Math.PI) * (1 - v) : 0 };
}
export type Moved = { x: number; y: number; yaw: number; pitch: number; roll: number };
/** Where a stone of a hand is, from its place in the drawing, and how it is turned. */
export function held({ side, finger, along, seed }: Held, u: number, t: number, still: boolean, /** How far they have come apart at all: on a high screen one sees them before they begin, and then they are his drawing. */ apart = 1): Moved {
  if (still || u >= 1 || apart <= 0) return { x: 0, y: 0, yaw: 0, pitch: 0, roll: 0 };
  // The tip goes first and comes back last; each stone behind it hears of it a little later.
  const tip = moves(finger, side, u); const mine = moves(finger, side, Math.max(0, u - (1 - along) * 0.022)); const reach = 0.3 * (along - 0.55) * (tip.rub + Math.max(0, 1 - tip.open) * tip.open * 1.6); const shakes = tip.rub * Math.sin(u * 190 + seed * 20 + finger); const quiet = Math.sin(t * 0.8 + seed * 9) * 0.05 * Math.min(1, mine.open * 2); const aside = (seed - 0.5) * 2;
  const all = { x: side * CUBE * ((0.8 + 0.75 * along) * mine.open - reach - 0.09 * tip.lands + quiet * 0.5), y: CUBE * (mine.open * (finger - 1.5) * 0.16 - side * tip.lift * 0.36 * mine.open + tip.rub * along * aside * 0.14 + quiet * 0.4), yaw: -side * mine.open * (0.16 + 0.12 * seed) + tip.rub * along * 0.3 * aside + 0.1 * tip.lands * side, pitch: mine.open * (finger - 1.5) * 0.08 + shakes * 0.03 * along, roll: side * mine.open * aside * 0.07 + tip.rub * along * (0.13 * side + 0.05 * aside) + shakes * 0.018 }; return apart >= 1 ? all : { x: all.x * apart, y: all.y * apart, yaw: all.yaw * apart, pitch: all.pitch * apart, roll: all.roll * apart };
}
