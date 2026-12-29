/** How one walks is written on the floor, flat, in the brand's own letters, until somebody has found out how it goes. What is pressed lights up, and the cubes under it open. */
import type { Word } from './cubes.ts';
import { picture, type GL } from './gl.ts';
import { ease } from './math.ts';
import { CELL } from './plan.ts';

/** Where each lies, in cubes from where somebody arrives: to the left as one looks at it, ahead, and how wide and long. */
type Lie = readonly [code: string, text: string, left: number, ahead: number, wide: number, long: number];
const KEYS: readonly Lie[] = [['up', 'W', 12, 0, 2, 2], ['left', 'A', 14, -2, 2, 2], ['down', 'S', 12, -2, 2, 2], ['right', 'D', 10, -2, 2, 2], ['run', 'SHIFT', -8, 0, 5, 2], ['leap', 'SPACE', -8, -2, 5, 2],
  /* The key of the hand, with the two things it is for beside it: a card, and to be rid of what holds somebody. */ ['card', 'E', -8, 2, 2, 2], ['card', 'CARD', -10, 2, 5, 2], ['card', 'E', -8, 4, 2, 2], ['card', 'FREE', -10, 4, 5, 2]];
/** Where somebody else may be there is a key to speak with whoever is nearest. */
const SPEAKS: readonly Lie[] = [['talk', 'Q', 12, 4, 2, 2], ['talk', 'CHAT', 10, 4, 5, 2]];
const TOUCH: readonly Lie[] = [['leap', 'TAP', 2, -8, 4, 2], ['card', 'CARD', -4, -8, 5, 2]];
/** Letters that lie on the ground are written long, as they are on a road: seen from where one stands they then look as they should. */
const LONG = 1.7; const BOX = 192;
export class Keys {
  private there = 0; /** Whether they should be there. */ shown = false; private readonly lie: readonly Lie[]; readonly list: Word[]; private readonly was = new Set<string>();
  constructor(touch: boolean, words: (word: string) => string = (word) => word, shared = false) { this.lie = (touch ? TOUCH : shared ? [...KEYS, ...SPEAKS] : KEYS).map(([code, text, ...where]) => [code, ['TAP', 'CARD', 'FREE', 'CHAT'].includes(text) ? words(text) : text, ...where] as const); this.list = this.lie.map(([, , left, ahead, wide, long], i) => ({ x: (left - wide) * CELL, z: ahead * CELL, wide: wide * CELL, long: long * CELL, which: i, there: 0, pressed: 0 })); }
  /** `open` is told which cubes are under a key that has just been pressed. */
  step(dt: number, held: ReadonlySet<string>, free: boolean, open: (c: number, r: number) => void) {
    const up = this.shown && free; this.there += ((up ? 1 : 0) - this.there) * ease(up ? 3 : 6, dt);
    this.lie.forEach(([code, , left, ahead, wide, long], i) => { const one = this.list[i]; const on = held.has(code); if (on && !this.was.has(code) && this.there > 0.3) for (let r = 0; r < long; r++) for (let c = 0; c < wide; c++) open(left - wide + c, ahead + r); if (on) this.was.add(code); else this.was.delete(code); one.there = this.there; one.pressed += ((on ? 1 : 0) - one.pressed) * ease(on ? 26 : 12, dt); });
  }
  get up() { return this.there; }
  /** One picture for all of them, side by side, each as wide as its cubes. */
  letters(gl: GL): WebGLTexture {
    const paper = document.createElement('canvas'); paper.width = BOX * this.lie.length; paper.height = BOX; const pen = paper.getContext('2d'); if (!pen) throw new Error('No canvas.'); pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'alphabetic';
    this.lie.forEach(([, text, , , wide, long], i) => { const [x, y] = [BOX / wide / 100, (BOX / long / 100) * LONG]; pen.setTransform(x, 0, 0, y, (i + 0.5) * BOX, BOX * 0.5); pen.font = `${text.length > 1 ? 88 : 104}px Budlum`; /* What is longer than its place is written smaller, and not cut off. */ const long_ = pen.measureText(text).width; const most = wide * 100 - 14; if (long_ > most) pen.scale(most / long_, most / long_); pen.fillText(text, 0, text.length > 1 ? 31 : 37); }); return picture(gl, paper, { fine: true });
  }
}
