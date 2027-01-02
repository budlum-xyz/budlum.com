/**
 * Where those who speak in a call stand, and how the pictures of a call lie
 * beside each other. The places are those of the design file: two face each
 * other, three and four stand low, high, high and low, and with everybody who
 * comes all of them become a little smaller and move together, so that nobody
 * stands in front of somebody else. Lengths are in parts of the canvas.
 */
import type { Stand } from '../own/living.ts';
import type { Scene } from '../own/Meadow.tsx';

/** Parts of the way from the first to the last, as four of them stand in the design. */
const FOUR = [0, 0.286, 0.714, 1];
/** How high the stems of three and of four are there. */
const STEMS: Record<number, readonly number[]> = { 3: [205, 318, 200], 4: [205, 330, 300, 190] };
/** How much of the size of two is left for three and for more, on a wide screen and on a phone. */
const LEFT = { wide: [1, 1, 1, 0.92, 0.848], phone: [1, 1, 1, 0.88, 0.779] } as const;
/** So far apart two who stand beside each other have to be, in the drawing's own units: one is low and the other high. */
export const APART = 235;
/** From the foot to the top: a stem, and half of a head. */
const HEAD = 150;
/** How wide a head is, which the first and the last have to have room for. */
const WIDE = 250;

/** How long the stem of the one at `i` is: beside somebody high stands somebody low. */
function stemOf(count: number, i: number, small: boolean): number {
  if (count === 1) return small ? 165 : 210; if (count === 2) return small ? 165 : i ? 225 : 250; const middle = 1 - Math.abs(i / (count - 1) - 0.5) * 2;
  const all = STEMS[count]?.[i] ?? (i % 2 ? 300 : 190) + middle * 22; return small ? 110 + (all - 190) * 0.72 : all;
}
/** Where they stand. `small` is under a screen that is shown, and one who `rings` has who it is above them. */
export function speakers(count: number, small: boolean, phone: boolean, rings = false) {
  return (width: number, height: number): Scene => {
    const among = Math.min(count, 4); const own = (phone ? (small ? 0.18 : rings ? 0.38 : 0.343) : small ? 0.25 : rings ? 0.5 : 0.46) * LEFT[phone ? 'phone' : 'wide'][among];
    const stems = Array.from({ length: count }, (_, i) => stemOf(count, i, small)); const top = Math.max(...stems) + HEAD; const fits = rings ? (height - 88) / 372 : (height - 4) / top;
    const at = (i: number) => (count === 4 ? FOUR[i] : i / (count - 1)); const gap = count === 4 ? FOUR[1] : 1 / Math.max(1, count - 1);
    // All of them have room beside each other, or all of them are smaller.
    const s = Math.max(0.02, Math.min(own, fits, count > 2 ? (0.98 * width) / (APART / gap + WIDE) : Infinity)); const needs = (APART * s) / (gap * width);
    const spread = count < 3 ? (small ? 0.2 : 0.4) : Math.max(needs, Math.min(1 - (WIDE * s) / width, small ? 0 : count === 3 ? 0.54 : 0.63));
    const stands: Stand[] = stems.map((stem, i) => {
      if (count === 1) return { x: width / 2, y: height, s, stem, bend: 8, rx: 14, ry: -10 }; const u = at(i);
      return { x: (0.5 + (u - 0.5) * spread) * width, y: height, s, stem, bend: (0.5 - u) * 32, rx: 12, ry: Math.max(-36, Math.min(36, (0.5 - u) * 70)), leafAt: count > 2 ? Math.min(0.46, 96 / stem) : 0.42 };
    }); return { stands };
  };
}

/** One of them alone in a place of their own, beside the pictures of the others. */
export const alone = (width: number, height: number): Scene => { const s = Math.min(width, height) / 330; return { stands: [{ x: width * 0.5, y: height + 6 * s, s, stem: 168, bend: 6, rx: 12, ry: -8, leafAt: 0.42 }] }; };

/** In how many columns so many pictures lie, so that all of them are seen at once. */
export const columnsOf = (count: number, narrow: boolean): number => (count < 2 ? 1 : narrow ? (count <= 6 ? 2 : count <= 12 ? 3 : 4) : count === 3 ? 3 : count <= 4 ? 2 : count <= 9 ? 3 : count <= 16 ? 4 : 5);
