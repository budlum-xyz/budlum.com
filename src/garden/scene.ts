/**
 * Twenty-four symbols as one picture, as the machine lays them: eight in cyan,
 * eight in magenta and eight in yellow. In each ink the first counts one, the
 * second two, the third four, up to a hundred and twenty-eight for the eighth,
 * and what a place of the picture shows is the sum of the symbols that are
 * dark there. A screen tells two hundred and fifty-six strengths of an ink
 * apart, so every sum is a colour of its own and all of them can be told apart
 * again.
 */
import type { Symbol } from './local.ts';
import { qrOf, versionFor } from './qr.ts';

export const TOGETHER = 24; /** So many of them have one ink. */ export const OF_INK = 8;
/** A picture of symbols: its side in modules, and for each the sum of those that are dark there. */
export type Scene = { side: number; sums: Uint32Array };

/**
 * Up to twenty-four symbols as one picture. Fewer share the places among them:
 * a single symbol has them all, which is black, and of three each has an ink.
 */
export function merge(symbols: readonly Symbol[]): Scene | null {
  const some = symbols.slice(0, TOGETHER); const side = some[0]?.side; if (!side) return null; const sums = new Uint32Array(side * side);
  some.forEach((symbol, which) => {
    if (symbol.side !== side) return;
    let places = 0; for (let k = 0; k < TOGETHER; k++) if (Math.floor((k * some.length) / TOGETHER) === which) places |= 1 << k;
    for (let i = 0; i < sums.length; i++) if (symbol.bits[i >> 3] & (128 >> (i & 7))) sums[i] |= places;
  });
  return { side, sums };
}
/** One of them, taken out again: whether it is dark at each place. */
export const apart = ({ sums }: Scene, which: number): boolean[] => Array.from(sums, (sum) => (sum & (1 << which)) !== 0);

/** A symbol says at least so much: what is shorter is said again until all of them have something to say. */
const LEAST = 14;
/**
 * Something short as symbols of its own, each a part of it, in one
 * picture. What travels is sealed and has no pattern in it, not even that of
 * a word said again; so its letters are stirred here too, by themselves.
 */
export function gathered(words: Uint8Array): Scene {
  const count = Math.max(words.length, TOGETHER * LEAST); let state = 2166136261; for (const byte of words) state = Math.imul(state ^ byte, 16777619);
  const bytes = Uint8Array.from({ length: count }, (_, i) => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (words.length ? words[i % words.length] : 0) ^ (state & 255); });
  const long = Math.ceil(count / TOGETHER); const version = versionFor(long); const side = version * 4 + 17; const sums = new Uint32Array(side * side);
  for (let k = 0; k < TOGETHER; k++) qrOf(bytes.subarray(k * long, (k + 1) * long), version).forEach((row, y) => row.forEach((dark, x) => { if (dark) sums[y * side + x] |= 1 << k; }));
  return { side, sums };
}

/** A sum as the bytes of a pixel: alpha, blue, green, red. The first symbol of an ink is seen least, and all eight together leave nothing of its light. */
const inkOf = (sum: number) => (0xff000000 | ((255 - ((sum >> 16) & 255)) << 16) | ((255 - ((sum >> 8) & 255)) << 8) | (255 - (sum & 255))) >>> 0;
/** The white a picture needs around itself to be read, in modules. */
const QUIET = 4;
/** Draw a scene, a module to a pixel: the page makes it larger. */
export function show(canvas: HTMLCanvasElement, { side, sums }: Scene, quiet = QUIET) {
  const wide = side + quiet * 2; const brush = canvas.getContext('2d'); if (!brush) return;
  if (canvas.width !== wide) { canvas.width = wide; canvas.height = wide; }
  const picture = brush.createImageData(wide, wide); const dots = new Uint32Array(picture.data.buffer); dots.fill(0xfffafcfb);
  for (let i = 0; i < sums.length; i++) if (sums[i]) dots[(Math.floor(i / side) + quiet) * wide + (i % side) + quiet] = inkOf(sums[i]);
  brush.putImageData(picture, 0, 0);
}
