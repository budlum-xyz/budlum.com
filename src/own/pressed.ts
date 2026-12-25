/**
 * The five large signs while they are pressed. Nothing is added to the
 * drawing: each of its own parts is only seen in flat, hard-edged planes of
 * five tones, lit from above on the left, with the grain of canvas on them,
 * as the second drawing of the stones is to the first.
 */
import { SIGNS, type SignName } from './signs.ts';

/** From the lightest plane to the darkest. */
export type Tone5 = 1 | 2 | 3 | 4 | 5;
/** A plane, cut to the part of the drawing it lies on. */
export type Plane = { part: number; d: string; tone: Tone5 };
export type Pressed = 'sparkle' | 'lens' | 'blender' | 'usb' | 'book' | 'cross';

const RAD = Math.PI / 180;
/** The eight planes of a cut stone, each from the middle to a tip and to between two of them. */
const facets = (part: number, x: number, y: number, tip: number, between: number, turn: number, tones: readonly Tone5[]): Plane[] => tones.map((tone, i) => {
  const at = (k: number) => { const w = (k * 45 + turn - 90) * RAD; const r = k % 2 ? between : tip; return `${Math.round((x + r * Math.cos(w)) * 100) / 100} ${Math.round((y + r * Math.sin(w)) * 100) / 100}`; };
  return { part, tone, d: `M${x} ${y}L${at(i)}L${at(i + 1)}Z` };
});
export const PLANES: Record<Pressed, readonly Plane[]> = {
  // From the upper tip on, clockwise.
  sparkle: facets(0, 50, 50, 52, 26, 0, [3, 2, 4, 5, 4, 3, 2, 1]),
  cross: facets(0, 50, 50, 52, 26, 45, [3, 4, 5, 4, 3, 2, 1, 2]),
  lens: [
    { part: 0, tone: 3, d: 'M0 0H100V100H0Z' }, { part: 0, tone: 1, d: 'M33 5L66 13L45 40L10 42Z' }, { part: 0, tone: 2, d: 'M66 13L95 34L60 47L45 40Z' }, { part: 0, tone: 4, d: 'M95 34L90 62L64 88L52 66L60 47Z' }, { part: 0, tone: 2, d: 'M10 42L45 40L52 66L26 76L8 58Z' },
  ],
  blender: [
    { part: 0, tone: 2, d: 'M0 0H100V60H0Z' }, { part: 0, tone: 1, d: 'M16 5H44L39 54H20Z' }, { part: 0, tone: 4, d: 'M62 5H80V54H58Z' }, { part: 0, tone: 3, d: 'M16 5H30L26.4 18Z' },
    { part: 1, tone: 3, d: 'M0 50H100V96H0Z' }, { part: 1, tone: 1, d: 'M14 50H40L36 62H16Z' }, { part: 1, tone: 2, d: 'M12 62H36L33 96H12Z' }, { part: 1, tone: 2, d: 'M40 50H64L66 62H36Z' }, { part: 1, tone: 4, d: 'M64 50H90V62H66Z' }, { part: 1, tone: 5, d: 'M66 62H90V96H69Z' },
  ],
  usb: [
    { part: 0, tone: 3, d: 'M0 0H50V70H0Z' }, { part: 0, tone: 1, d: 'M15 8H40L28 68H15Z' },
    { part: 1, tone: 4, d: 'M50 0H100V70H50Z' }, { part: 1, tone: 2, d: 'M50 8H72L59 68H50Z' },
    { part: 2, tone: 4, d: 'M0 60H100V96H0Z' }, { part: 2, tone: 2, d: 'M5 63H70L64 77H5Z' }, { part: 2, tone: 3, d: 'M5 77H64L60 90H5Z' }, { part: 2, tone: 5, d: 'M64 77H96V90H60Z' },
  ],
  book: [
    { part: 0, tone: 5, d: 'M0 0H30V100H0Z' }, { part: 0, tone: 4, d: 'M0 0H30V40L10 52Z' },
    { part: 1, tone: 2, d: 'M20 0H95V100H20Z' }, { part: 1, tone: 1, d: 'M20 5H62L22 58Z' }, { part: 1, tone: 3, d: 'M90 34V70L52 95H22L46 74Z' }, { part: 1, tone: 4, d: 'M90 70V95H52Z' },
  ],
};
export const partsOf = (name: Pressed & SignName) => SIGNS[name];
