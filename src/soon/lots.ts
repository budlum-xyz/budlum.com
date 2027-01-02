/**
 * The land of budlum.xyz, as a place to walk in. What is one cube there is an
 * open room here: the clearing between four of the beds. So a wallet that
 * stands on a cube of that page has its lot at the same place here, and
 * whoever goes from one lot to the next has gone from one cube to the next.
 *
 * The point 0, 0 is no cube, and no lot either. It is where four of them meet,
 * and that is the middle of a bed. The page has more of `x` to the right; who
 * looks ahead here has less of it there, for the right hand is on the other
 * side of the world: so the sides are changed once, here and nowhere else.
 *
 * The rules are those of `shared/land.ts` of budlum.xyz, in the same words and
 * with the same numbers: a wallet whose owner chose no place stands where its
 * address says, on every page and on every device.
 */
import { SPAN } from './plan.ts';

/** A cube of the land: `x` goes to the right and `y` up, counted on without a gap. */
export type Spot = { x: number; y: number };
/** What somebody is on the land: a plain cube, the flower of four petals, the wide flower. */
export type Role = 'person' | 'validator' | 'developer';
/** A lot somebody has. */
export type Lot = Spot & { address: string; role: Role; /** What is written over whoever lives there. */ name: string | null; /** Which character that is: one of the four, or the name of one of their own; nothing for whoever has not said. */ look?: number | string | null; /** The how manieth they came to their garden, where that is known. */ seat?: number; /** This user wants nothing to do with whoever lives there: the lot is there, and nobody on it. */ hidden?: boolean; /** Nobody is behind it: it is one of the example wallets. */ example?: boolean };

/** How far it goes from its middle, in each direction. */
export const FAR = 999_999;
/** What belongs to Budlum: the first screen of that page, 64 by 36. */
export const HOME = { left: -32, right: 31, low: -18, high: 17 } as const;
export const isHome = ({ x, y }: Spot) => x >= HOME.left && x <= HOME.right && y >= HOME.low && y <= HOME.high;
export const onLand = ({ x, y }: Spot) => Number.isInteger(x) && Number.isInteger(y) && Math.abs(x) <= FAR && Math.abs(y) <= FAR;
export const canTake = (spot: Spot) => onLand(spot) && !isHome(spot);
/** What a cube is called along one line, and which one is meant by that. There is no 0: that is the line between two of them. */
export const saidOf = (n: number) => (n < 0 ? n : n + 1);
export const heardOf = (n: number): number | null => (n === 0 ? null : n < 0 ? n : n - 1);
export const keyOf = ({ x, y }: Spot) => `${x} ${y}`;

/** The team's cubes as they stand in the drawing: column and row on a page of 64 by 36, those with a flower marked. */
const FACE = '27 14,26 15 *,27 15,28 15,26 16,28 16,26 17,28 17,26 18,28 18,26 19,27 19,28 19,27 20,30 19,31 20,32 20,33 19,36 14,35 15,36 15,37 15 *,35 16,37 16 *,35 17,37 17,35 18,37 18,35 19,36 19,37 19,36 20';
export const TEAM: readonly (Spot & { role: Role })[] = FACE.split(',').map((one) => { const [column, row, flower] = one.split(' '); return { x: Number(column) - 32, y: 17 - Number(row), role: flower ? 'validator' : 'person' }; });

const plain = (address: string) => address.replace(/^0x/, '').toLowerCase();
const byte = (address: string, i: number) => Number.parseInt(address.slice(i * 2, i * 2 + 2), 16) || 0;
const word = (address: string, i: number) => byte(address, i) * 256 + byte(address, i + 1);
/** Neighbourhoods lie round the first screen like the seeds of a flower, the first ones close to it. */
const AROUND = 72;
function middleOf(n: number): Spot { const turn = n * 2.399963229728653; const far = 21 + 10.5 * Math.sqrt(n + 1); return { x: Math.round(Math.cos(turn) * far * 1.28), y: Math.round(Math.sin(turn) * far * 0.86) }; }
/** The cubes at a distance, going round. */
export function around(ring: number): [number, number][] { if (!ring) return [[0, 0]]; const out: [number, number][] = []; for (let i = -ring; i < ring; i++) out.push([i, -ring], [ring, i], [-i, ring], [-ring, -i]); return out.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2); }
/** Where a wallet stands whose owner chose no place. If somebody is there already it takes the nearest cube that is free. */
export function placeFor(whose: string, free: (spot: Spot) => boolean = () => true): Spot {
  const address = plain(whose); const spread = byte(address, 0) + byte(address, 5); const near = middleOf(Math.floor((spread / 511) ** 1.6 * AROUND)); const turn = (word(address, 1) / 65536) * 6.283185307179586; const far = Math.sqrt(-2 * Math.log(1 - word(address, 3) / 65537)) * 3.4;
  const from = { x: near.x + Math.round(Math.cos(turn) * far * 1.3), y: near.y + Math.round(Math.sin(turn) * far * 0.8) };
  for (let ring = 0; ring < 400; ring++) for (const [dx, dy] of around(ring)) { const spot = { x: from.x + dx, y: from.y + dy }; if (canTake(spot) && free(spot)) return spot; } return from;
}

/** The clearings are counted from where somebody arrives for the first time. Which of them a cube of the land is, and the other way round. */
export const areaOf = ({ x, y }: Spot): [i: number, j: number] => [x === 0 ? 0 : -x, y + 1];
export const spotOf = (i: number, j: number): Spot => ({ x: i === 0 ? 0 : -i, y: j - 1 });
/** In which clearing a place of the world lies, and how far it is from its middle. */
export const inArea = (v: number): [area: number, off: number] => { const area = Math.round(v / SPAN); return [area, v - area * SPAN]; };

/**
 * Where the lots of a garden lie while its friends are alone in the world: side
 * by side round the place where everybody arrives, the first at it, and each
 * new one at the end of the row. Whoever comes later moves nobody.
 */
export function gathered(n: number): [i: number, j: number] { let left = n; for (let ring = 0; ; ring++) { const all = around(ring); if (left < all.length) return all[left]; left -= all.length; } }
/** How many clearings each way such a garden takes. */
export const spreads = (many: number) => (many < 1 ? 0 : Math.max(...gathered(many - 1).map(Math.abs), Math.ceil((Math.sqrt(many) - 1) / 2)));

const NUMBER = '[-\u2212+]?\\d{1,7}'; const numberIn = (text = '') => Number(text.replace('\u2212', '-'));
const PLACE = new RegExp(`^(?:x\\s*[:=]?\\s*)?(${NUMBER})\\s*[,;/\\s]\\s*(?:y\\s*[:=]?\\s*)?(${NUMBER})$|^x\\s*[:=]?\\s*(${NUMBER})\\s*y\\s*[:=]?\\s*(${NUMBER})$`, 'i');
/** What somebody wrote who wants to go somewhere: a place, as budlum.xyz writes it, a wallet, or the name of one. */
export type Sought = { spot: Spot } | { address: string } | { name: string } | null;
export function readSought(text: string): Sought {
  const said = text.trim(); if (!said) return null; const found = PLACE.exec(said.replace(/\s+/g, ' ')); if (found) { const x = heardOf(numberIn(found[1] ?? found[3])); const y = heardOf(numberIn(found[2] ?? found[4])); return x === null || y === null || !onLand({ x, y }) ? null : { spot: { x, y } }; }
  const hex = plain(said); return /^[0-9a-f]{64}$/.test(hex) ? { address: `0x${hex}` } : { name: said };
}
/** A place as it is read and written. */
export const saidSpot = ({ x, y }: Spot) => `${saidOf(x)}, ${saidOf(y)}`;
