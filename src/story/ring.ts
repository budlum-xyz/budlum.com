/**
 * Where a page is held upright the world is almost as wide as it is, and the
 * name has no room beside it. So it goes round it: budlum stands on the world
 * as the flowers do, and xyz hangs under it. Both are read from the left, and
 * the world is the point between them.
 */
/** In heights of the writing: how far one letter is from the next, how far they are from the world, and how high a small letter is. */
const SPACED = 0.36; const AWAY = 0.62; const SMALL = 0.5;
export type Letter = { left: number; wide: number };
export type Stands = { /** The middle of its foot, from the middle of the world: to the right and down. */ x: number; y: number; /** How far it is turned, clockwise. */ turn: number };
export function ring(letters: readonly Letter[], em: number, radius: number, under: boolean): Stands[] {
  const last = letters.at(-1); if (!last) return []; const long = last.left + last.wide + (letters.length - 1) * SPACED * em; const foot = radius + (AWAY + (under ? SMALL : 0)) * em; const middle = foot + ((under ? -1 : 1) * SMALL * em) / 2;
  return letters.map(({ left, wide }, i) => { const a = (left + wide / 2 + i * SPACED * em - long / 2) / middle; return { x: Math.sin(a) * foot, y: (under ? 1 : -1) * Math.cos(a) * foot, turn: under ? -a : a }; });
}
