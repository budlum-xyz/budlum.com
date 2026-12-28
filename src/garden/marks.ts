/**
 * What is given is a part of four: one of four, two, three, and all four. The
 * next touch gives a nought, which is something given as well: the sparkle is
 * empty and lies as a cross, turned by an eighth where it stands. The one
 * after it takes all of it back: then nothing was given, as before the first
 * touch. Beside it stands what everybody gave on the whole, out of four; while
 * one gives, what one gives. Nothing round it moves for that.
 */
import type { Marks } from './types';

export type Given = 0 | 1 | 2 | 3 | 4 | null;
export const after = (now: Given): Given => (now === null ? 1 : now === 0 ? null : now === 4 ? 0 : ((now + 1) as Given));
export const givenOf = ({ mine, given }: Marks): Given => (mine > 0 ? (Math.min(4, mine) as Given) : given ? 0 : null);
/** What everybody gave on the whole, with what this user gives now in the place of what they gave before. */
export function mean({ sum, count, mine }: Marks, before: Given, now: Given): number | null { const gave = count - Number(before !== null) + Number(now !== null); return gave > 0 ? (sum - mine + (now ?? 0)) / gave : null; }
