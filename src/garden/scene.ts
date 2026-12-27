/**
 * Nine symbols as one picture: the machine of nine colours. The first symbol
 * counts one, the second two, the third four, up to 256 for the ninth, and
 * what a place of the picture shows is the sum of the symbols that are dark
 * there. One to three are three strengths of cyan, four to six of magenta and
 * seven to nine of yellow, so each of the 512 sums is a colour of its own and
 * the nine can be told apart again.
 */
import type { Symbol } from './local.ts';
import { qrOf, versionFor } from './qr.ts';

export const TOGETHER = 9;
/** A picture of symbols: its side in modules, and for each the sum of those that are dark there. */
export type Scene = { side: number; sums: Uint16Array };

/**
 * Up to nine symbols as one picture. Fewer share the nine places among them:
 * a single symbol has them all, which is black, and of three each has a colour.
 */
export function merge(symbols: readonly Symbol[]): Scene | null {
  const some = symbols.slice(0, TOGETHER); const side = some[0]?.side; if (!side) return null; const sums = new Uint16Array(side * side);
  some.forEach((symbol, which) => {
    if (symbol.side !== side) return;
    let places = 0; for (let k = 0; k < TOGETHER; k++) if (Math.floor((k * some.length) / TOGETHER) === which) places |= 1 << k;
    for (let i = 0; i < sums.length; i++) if (symbol.bits[i >> 3] & (128 >> (i & 7))) sums[i] |= places;
  });
  return { side, sums };
}
/** One of the nine, taken out again: whether it is dark at each place. */
export const apart = ({ sums }: Scene, which: number): boolean[] => Array.from(sums, (sum) => (sum & (1 << which)) !== 0);

/** A symbol says at least so much: what is shorter is said again until all nine have something to say. */
const LEAST = 14;
/**
 * Something short as nine symbols of its own, each a ninth of it, in one
 * picture. What travels is sealed and has no pattern in it, not even that of
 * a word said again; so its letters are stirred here too, by themselves.
 */
export function ninefold(words: Uint8Array): Scene {
  const count = Math.max(words.length, TOGETHER * LEAST); let state = 2166136261; for (const byte of words) state = Math.imul(state ^ byte, 16777619);
  const bytes = Uint8Array.from({ length: count }, (_, i) => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (words.length ? words[i % words.length] : 0) ^ (state & 255); });
  const long = Math.ceil(count / TOGETHER); const version = versionFor(long); const side = version * 4 + 17; const sums = new Uint16Array(side * side);
  for (let k = 0; k < TOGETHER; k++) qrOf(bytes.subarray(k * long, (k + 1) * long), version).forEach((row, y) => row.forEach((dark, x) => { if (dark) sums[y * side + x] |= 1 << k; }));
  return { side, sums };
}

/** Every sum as the bytes of a pixel: alpha, blue, green, red. */
const INKS = Uint32Array.from({ length: 512 }, (_, sum) => { const ink = (part: number) => 255 - Math.round((part * 255) / 7); return (0xff000000 | (ink((sum >> 6) & 7) << 16) | (ink((sum >> 3) & 7) << 8) | ink(sum & 7)) >>> 0; });
/** The white a picture needs around itself to be read, in modules. */
const QUIET = 4;
/** Draw a scene, a module to a pixel: the page makes it larger. */
export function show(canvas: HTMLCanvasElement, { side, sums }: Scene, quiet = QUIET) {
  const wide = side + quiet * 2; const brush = canvas.getContext('2d'); if (!brush) return;
  if (canvas.width !== wide) { canvas.width = wide; canvas.height = wide; }
  const picture = brush.createImageData(wide, wide); const dots = new Uint32Array(picture.data.buffer); dots.fill(0xfffafcfb);
  for (let i = 0; i < sums.length; i++) if (sums[i]) dots[(Math.floor(i / side) + quiet) * wide + (i % side) + quiet] = INKS[sums[i]];
  brush.putImageData(picture, 0, 0);
}
