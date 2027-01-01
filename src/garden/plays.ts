/**
 * What the page of the world is left with by whoever wants more than the ground
 * alone. It goes the way an invite does, through the app and back, in letters
 * every version of the app lets through, and it names nobody but whom somebody
 * looked for: which layer is wanted, and where in it.
 */
import { heardOf, onLand, saidOf, type Spot } from '../soon/lots.ts';

export const PLAYS = 'budlum-com-plays';
export type Layer = 'garden' | 'net';
/** Which layer is to be open, and who or what place is looked for; and whether their chat is to be open as well. What somebody came with is the same one until they have been there. */
export type Wish = { layer: Layer; to?: Spot | string; talk?: boolean; /** They want to make a character of their own. */ make?: boolean };

const ASKED = /^budlum-com-plays(?:-(garden|net|talk|make))?(?:-(?:x(-?\d{1,7})y(-?\d{1,7})|a([0-9a-f]{64})))?$/;
export function saysPlays({ layer, to, talk, make }: Wish): string { if (make) return `${PLAYS}-make`; const at = to === undefined ? '' : typeof to === 'string' ? `-a${to.replace(/^0x/, '').toLowerCase()}` : `-x${saidOf(to.x)}y${saidOf(to.y)}`; return `${PLAYS}-${talk ? 'talk' : layer}${at}`; }
/** What somebody came with, if they came to play. */
export function readPlays(invite: string | null): Wish | null {
  const found = invite ? ASKED.exec(invite) : null; if (!found) return null; const [, word, x, y, address] = found; if (word === 'make') return { layer: 'garden', make: true }; const wish: Wish = { layer: word === 'net' || word === 'talk' ? 'net' : 'garden' }; if (address) return { ...wish, to: `0x${address}`, ...(word === 'talk' && { talk: true }) };
  if (x !== undefined) { const spot = { x: heardOf(Number(x)) ?? NaN, y: heardOf(Number(y)) ?? NaN }; if (onLand(spot)) return { ...wish, layer: 'net', to: spot }; } return wish;
}
