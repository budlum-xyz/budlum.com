/**
 * What somebody made of themselves, as it is kept and sent: no picture, but how
 * to make it. It is the body of Lubo, and on it the strips that were pulled out
 * of its pages, one of the four designs of an eye, how thick and how long its
 * limbs are, and four colours. Every device makes the same out of it.
 *
 * It comes from strangers as well, so nothing in it is taken as it is said.
 * Whatever is not a number where there should be one, or is further than it can
 * be, is none; and a name is a short line of plain letters.
 */

/** A strip of paper out of a page: where it leaves the book, along the page and through the pages; which way it was let go from there, to the side and to the front; and how long it is. In tenths of the measure of the book. */
export type Strip = readonly [x: number, z: number, side: number, front: number, long: number];
/** What is painted: each has one colour. */
export const PARTS = ['hair', 'cover', 'lid', 'limb'] as const; export type Painted = (typeof PARTS)[number];
export type Size = 0 | 1 | 2;
export type Recipe = { readonly name: string; readonly hair: readonly Strip[]; /** One colour for each part, as `#rrggbb`. */ readonly inks: Readonly<Record<Painted, string>>; /** Whose eyes these are. */ readonly eye: 0 | 1 | 2 | 3; /** How thick their arms and legs are, and how long their legs. */ readonly thick: Size; readonly long: Size };

/** A page is so wide, and the pages so deep, seen from above: nobody pulls a strip out of a cover. In tenths, as everything here. */
export const LEFT = -68; export const RIGHT = 70; export const DEEP = 21;
/** A strip is at least so long, and at most; and so far it can be let go from where it began. */
export const SHORTEST = 9; export const LONGEST = 260; export const AWAY = 260;
/** So many strips are a whole head of hair. The chain carries what somebody is, and has room for no more. */
export const MOST = 90;
/** As many letters as the app takes, too (garden/ffi/src/land.rs). */
export const LETTERS = 24;
/** The version of what is written here. What a later one says is not guessed at. */
const VERSION = 1;

/** Nobody has painted it, and nothing has been pulled out of it. */
export const BLANK: Recipe = { name: '', hair: [], inks: { hair: '#ffffff', cover: '#ffffff', lid: '#ffffff', limb: '#ffffff' }, eye: 0, thick: 1, long: 1 };
export const isBlank = (one: Recipe) => one.name === '' && !one.hair.length && one.eye === BLANK.eye && one.thick === BLANK.thick && one.long === BLANK.long && PARTS.every((part) => one.inks[part] === BLANK.inks[part]);

/** A name as it can stand over somebody: one line, no longer than this, and nothing in it that only a machine sees. */
export const nameFrom = (text: string): string => [...text.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/gu, ' ')].slice(0, LETTERS).join('').trim();

const INK = /^#[0-9a-f]{6}$/;
const number = (value: unknown, low: number, high: number): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high ? value : null);
const size = (value: unknown): Size | null => number(value, 0, 2) as Size | null;

/** What is read out of what somebody says they are, or nothing. */
export function readRecipe(said: unknown): Recipe | null {
  if (typeof said !== 'object' || said === null || Array.isArray(said)) return null; const { v, name, hair, inks, eye, limbs } = said as Record<string, unknown>;
  if (v !== VERSION || typeof name !== 'string' || !Array.isArray(hair) || !Array.isArray(inks) || !Array.isArray(limbs)) return null;
  if (hair.length % 5 || hair.length > MOST * 5 || inks.length !== PARTS.length || limbs.length !== 2) return null; if (!inks.every((one): one is string => typeof one === 'string' && INK.test(one))) return null;
  const [whose, thick, long] = [number(eye, 0, 3), size(limbs[0]), size(limbs[1])]; if (whose === null || thick === null || long === null) return null;
  const strips: Strip[] = []; for (let i = 0; i < hair.length; i += 5) { const one = [number(hair[i], LEFT, RIGHT), number(hair[i + 1], -DEEP, DEEP), number(hair[i + 2], -AWAY, AWAY), number(hair[i + 3], -AWAY, AWAY), number(hair[i + 4], SHORTEST, LONGEST)]; if (one.includes(null)) return null; strips.push(one as unknown as Strip); }
  return { name: nameFrom(name), hair: strips, inks: Object.fromEntries(PARTS.map((part, i) => [part, inks[i]])) as Record<Painted, string>, eye: whose as Recipe['eye'], thick, long };
}
/** The same as it is kept and sent. */
export const written = (one: Recipe): Record<string, unknown> => ({ v: VERSION, name: nameFrom(one.name), hair: one.hair.flat(), inks: PARTS.map((part) => one.inks[part]), eye: one.eye, limbs: [one.thick, one.long] });
