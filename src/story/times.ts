/**
 * The story of the first page as one length of scrolling, counted in screens.
 * The browser scrolls, and nothing here holds it: wherever one stops there is
 * a picture, and the way back is the way there.
 *
 * The page has two grounds. The upper one carries the stones and then the
 * land; the lower one is where it ends. Between them lies a screen with
 * nothing on it, and that is where the world is made of both.
 */
import type { Cells } from '../own/cells.ts';
import { clamp, mix } from '../soon/math.ts';

export type Span = readonly [from: number, to: number];
/** When what happens, one after the other. */
export const TIMES = {
  /** The page goes down as it is, until both hands are seen. */ slides: [0, 0.36],
  /** They try, they do not fit, and Budlum brings them together. */ hands: [0.36, 1.32],
  /** The stones go up and the land comes in from the right. */ leaves: [1.42, 2.14],
  /** It goes round behind what is said, and comes back on the other side. */ land: [2.14, 3.12],
  /** Its ground goes up and leaves nothing. */ empties: [3.12, 3.84],
  /** What was above and what is below come and close. */ gathers: [3.88, 4.48],
  /** The world is there. */ world: [4.48, 4.92],
  /** It opens, and each half lies down again where it came from. */ opens: [4.92, 5.7],
  /** The cubes step together in the middle and are the heart. */ heart: [5.56, 5.94],
} as const satisfies Record<string, Span>;
/** How far one scrolls in all: a little further than until the heart is there. */
export const LONG = 5.98;
/** How much of a span is over. */
export const part = (s: number, [from, to]: Span) => clamp((s - from) / (to - from));
/** The same for a piece of it. */
export const piece = (u: number, from: number, to: number) => clamp((u - from) / (to - from));

/** How high and how low his stones reach in his picture, in points of it. */
export const REACH = [661, 2583] as const;
/**
 * How far the page goes down for the hands, in rows: as in his drawing, where
 * both arms and the hands are in one picture. They lie half way between the
 * first row and the edge of the screen. Where there is no room for both, the
 * first row makes way for them; and where not even the stones have room, the
 * hands are seen whole.
 */
export function slid({ row, height, phone }: Pick<Cells, 'row' | 'height' | 'phone'>, { top, unit }: { top: number; unit: number }): number {
  const head = top + REACH[0] * unit; const foot = top + REACH[1] * unit; const least = (foot - height) / row + 0.6; const most = head / row - (phone ? 4 : 3); if (least <= most + 0.05) return Math.max(0, Math.round((least + most) / 2));
  const middle = Math.round((head + foot - height) / 2 / row); if (head >= (middle - 0.34) * row && foot <= height + (middle - 0.1) * row) return Math.max(0, middle); return Math.max(0, Math.ceil(foot - head > height ? least - 0.3 : least));
}
export type Where = { /** How many rows the upper ground has gone up. */ upper: number; /** How high the edge of each ground is over the middle of the screen, in rows. */ above: number; below: number; /** How far the two are on their way to be the world. */ gathered: number };
/** Where both grounds are after so much scrolling. The upper one has room for the stones, for which it goes down by `first` rows, and for one screen more. */
export function grounds(s: number, rows: number, first: number): Where {
  const second = first + rows; const upper = s <= TIMES.leaves[0] ? part(s, TIMES.slides) * first : s <= TIMES.land[1] ? mix(first, second, part(s, TIMES.leaves)) : second + part(s, TIMES.empties) * rows;
  const comes = part(s, TIMES.opens); const gathered = s < TIMES.opens[0] ? part(s, TIMES.gathers) : 1 - clamp(comes / 0.8);
  return { upper, above: upper - second - rows / 2 + comes * rows, below: comes * rows - rows / 2, gathered };
}
/** So many rows the upper ground has in all. */
export const upperRows = (rows: number, first: number) => first + 2 * rows;
