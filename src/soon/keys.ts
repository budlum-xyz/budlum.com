/** How one walks is written on the floor, flat, in the brand's own letters, until somebody has found out how it goes. What is pressed lights up, and the cubes under it open. */
import type { Word } from './cubes.ts';
import { picture, type GL } from './gl.ts';
import { ease } from './math.ts';
import { CELL } from './plan.ts';
import { CUBE, PETALS } from './shapes.ts';

/** Where each lies, in cubes from where somebody arrives: to the left as one looks at it, ahead, and how wide and long. Instead of a word there may be a mouse of six cubes: which of its two buttons is meant. */
type Lie = readonly [code: string, text: string | 0 | 1, left: number, ahead: number, wide: number, long: number];
const KEYS: readonly Lie[] = [['up', 'W', 12, 0, 2, 2], ['left', 'A', 14, -2, 2, 2], ['down', 'S', 12, -2, 2, 2], ['right', 'D', 10, -2, 2, 2], ['leap', 'SPACE', -8, -1, 5, 2],
  /* It lies beside the W, as it does on a keyboard. */ ['roll', 'E', 10, 0, 2, 2], ['roll', 'ROLL', 8, 0, 4, 2],
  /* The button of the hand, with the two things it is for beside it: a card, and to be rid of what holds somebody. And the one that looks round. */ ['card', 1, -8, 3, 3, 7], ['card', 'CARD', -11, 7, 5, 3], ['card', 'FREE', -11, 3, 5, 3], ['look', 0, 14, 3, 3, 7], ['look', 'LOOK', 11, 5, 5, 3]];
/** Where somebody else may be there is a key to speak with whoever stands beside them. */
const SPEAKS: readonly Lie[] = [['talk', 'C', 8, -2, 2, 2], ['talk', 'CHAT', 6, -2, 3, 2]];
/** And where they have a lot its sign lies behind them: what is beside them makes room for it. */ const ROOM: Readonly<Record<string, number>> = { look: 2, card: -1 };
const TOUCH: readonly Lie[] = [['leap', 'TAP', 2, -4, 3, 2], ['roll', 'ROLL', -1, -4, 4, 2], ['card', 'CARD', 0, -6, 4, 2]];
/** What is a word, and not the name of a key. */
const WORDS = ['TAP', 'CARD', 'FREE', 'CHAT', 'ROLL', 'LOOK'];
/** Letters that lie on the ground are written long, as they are on a road: seen from where one stands they then look as they should. */
const LONG = 1.7; const BOX = 192;
/** A mouse, made of six cubes that lie there as long as the letters do: two of them are its buttons, and the one that is meant is in flower. */
function mouse(pen: CanvasRenderingContext2D, left: number, meant: 0 | 1) {
  const petals = new Path2D(PETALS); for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) { pen.setTransform(BOX / 2 / CUBE, 0, 0, BOX / 3 / CUBE, left + (c * BOX) / 2, (r * BOX) / 3); const flowers = r === 0 && c === meant; pen.lineWidth = 11; pen.strokeStyle = pen.fillStyle = '#fff'; if (r === 0) pen.strokeRect(9, 9, CUBE - 18, CUBE - 18); if (flowers) pen.fill(petals); else { pen.lineWidth = 7; pen.strokeStyle = r ? '#5a5a5a' : '#8a8a8a'; pen.stroke(petals); } }
  pen.setTransform(BOX / 2 / CUBE, 0, 0, BOX / 3 / CUBE, left, BOX / 3); pen.lineWidth = 11; pen.strokeStyle = '#fff'; pen.strokeRect(9, 9, CUBE * 2 - 18, CUBE * 2 - 18);
}
export class Keys {
  private there = 0; /** Whether they should be there. */ shown = false; private readonly lie: readonly Lie[]; readonly list: Word[]; private readonly was = new Set<string>();
  /** The cube somebody arrived on, and how high it is round there. */ private at: readonly [c: number, r: number] = [0, 0]; high: (x: number, z: number) => number = () => 0;
  constructor(touch: boolean, words: (word: string) => string = (word) => word, shared = false) { this.lie = (touch ? TOUCH : shared ? [...KEYS.map(([code, text, left, ...rest]): Lie => [code, text, left + (ROOM[code] ?? 0), ...rest]), ...SPEAKS] : KEYS).map(([code, text, left, ahead, ...large]) => [code, typeof text === 'string' && WORDS.includes(text) ? words(text) : text, left, ahead, ...large] as const); this.list = this.lie.map(([, , left, ahead, wide, long], i) => ({ x: (left - wide) * CELL, y: 0, z: ahead * CELL, wide: wide * CELL, long: long * CELL, which: i, there: 0, pressed: 0 })); }
  /** They lie round the cube somebody arrived on. */
  lies(c: number, r: number) { this.at = [c, r]; this.lie.forEach(([, , left, ahead, wide], i) => { const one = this.list[i]; one.x = (c + left - wide) * CELL; one.z = (r + ahead) * CELL; }); }
  /** `open` is told which cubes are under a key that has just been pressed. */
  step(dt: number, held: ReadonlySet<string>, free: boolean, open: (c: number, r: number) => void) {
    const up = this.shown && free; const [c0, r0] = this.at; if (this.there > 0.01 || up) for (const one of this.list) { let y = -1e9; for (const u of [0.1, 0.5, 0.9]) for (const v of [0.1, 0.5, 0.9]) y = Math.max(y, this.high(one.x + one.wide * u, one.z + one.long * v)); one.y = y; } this.there += ((up ? 1 : 0) - this.there) * ease(up ? 3 : 6, dt);
    this.lie.forEach(([code, text, left, ahead, wide, long], i) => { const one = this.list[i]; const on = held.has(code); if (on && !this.was.has(code) && this.there > 0.3) { if (typeof text === 'number') { for (let r = Math.ceil((long * 2) / 3); r < long; r++) open(c0 + left - 1 - text * (wide - 1), r0 + ahead + r); } else for (let r = 0; r < long; r++) for (let c = 0; c < wide; c++) open(c0 + left - wide + c, r0 + ahead + r); } if (on) this.was.add(code); else this.was.delete(code); one.there = this.there; one.pressed += ((on ? 1 : 0) - one.pressed) * ease(on ? 26 : 12, dt); });
  }
  get up() { return this.there; }
  /** One picture for all of them, side by side, each as wide as its cubes. */
  letters(gl: GL): WebGLTexture {
    const paper = document.createElement('canvas'); paper.width = BOX * this.lie.length; paper.height = BOX; const pen = paper.getContext('2d'); if (!pen) throw new Error('No canvas.'); pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'alphabetic';
    this.lie.forEach(([, text, , , wide, long], i) => { if (typeof text === 'number') { mouse(pen, i * BOX, text); return; } const [x, y] = [BOX / wide / 100, (BOX / long / 100) * LONG]; pen.setTransform(x, 0, 0, y, (i + 0.5) * BOX, BOX * 0.5); pen.font = `${text.length > 1 ? 88 : 104}px Budlum`; /* What is longer than its place is written smaller, and not cut off. */ const long_ = pen.measureText(text).width; const most = wide * 100 - 14; if (long_ > most) pen.scale(most / long_, most / long_); pen.fillText(text, 0, text.length > 1 ? 31 : 37); }); return picture(gl, paper, { fine: true });
  }
}
