/** The keys that are pressed to walk stand on the floor as cubes, until somebody has found out how it goes. They go down with the keys under one's hands. The letters are the capitals of the brand's own font. */
import type { Key } from './cubes.ts';
import { picture, type GL } from './gl.ts';
import { ease } from './math.ts';

/** Where each stands, in cubes from the middle: to the left as one looks at it, ahead, and how wide and deep. */
const LIE: readonly (readonly [code: string, text: string, left: number, ahead: number, wide: number, deep: number])[] = [['up', 'W', 11, 0, 2, 2], ['left', 'A', 13, -2, 2, 2], ['down', 'S', 11, -2, 2, 2], ['right', 'D', 9, -2, 2, 2], ['run', 'SHIFT', -7, 0, 5, 2], ['leap', 'SPACE', -7, -2, 5, 2]];
/** Letters that lie on the ground are written long, as they are on a road: seen from where one stands they then look as they should. */
const LONG = 1.7; const CELL = 160;
export class Keys {
  private there = 0; /** Whether they should be there. */ shown = false; readonly list: Key[] = LIE.map(([, , left, ahead, wide, deep], i) => ({ x: left - wide, z: ahead, wide, deep, pressed: 0, letter: i }));
  step(dt: number, held: ReadonlySet<string>, free = true) { const up = this.shown && free; this.there += ((up ? 1 : 0) - this.there) * ease(up ? 5 : 6, dt); LIE.forEach(([code], i) => { const one = this.list[i]; one.pressed += ((held.has(code) ? 1 : 0) - one.pressed) * ease(22, dt); }); }
  get up() { return this.there; }
}
/** One picture for all of them, side by side, each as wide as its cubes. */
export function letters(gl: GL): WebGLTexture {
  const paper = document.createElement('canvas'); paper.width = CELL * LIE.length; paper.height = CELL; const pen = paper.getContext('2d'); if (!pen) throw new Error('No canvas.'); pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'alphabetic';
  LIE.forEach(([, text, , , wide, deep], i) => { const [x, y] = [CELL / wide / 100, (CELL / deep / 100) * LONG]; pen.setTransform(x, 0, 0, y, (i + 0.5) * CELL, CELL * 0.5); pen.font = `${text.length > 1 ? 88 : 104}px Budlum`; pen.fillText(text, 0, text.length > 1 ? 31 : 37); }); return picture(gl, paper, { fine: true });
}
