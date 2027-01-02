/**
 * The end of the page. The world lies as ground again, and in the middle of it
 * the cubes step together and are his heart. Then a flower comes up out of the
 * ground, and it is the one that goes along with whoever is there. It is
 * nowhere else on this page: as soon as one goes up again it closes into
 * itself, and the ground takes it back.
 */
import type { Cells } from '../own/cells.ts';
import { clamp } from '../soon/math.ts';
import { Follower, type Field } from './follower.ts';
import { Heart } from './heart3.ts';
import type { Shown, Stage3 } from './stage3.ts';
import { piece, TIMES } from './times.ts';
import type { Place } from './walk.ts';

/** The lower ground as the flower knows it: its cubes are counted from the middle, to the right and up. */
class Floor implements Field {
  frame: Field['frame'] = null; readonly camera = { x: 0, v: 0, z: 1, moving: false }; ready = true; private half = 0; private mid = 0; private rows = 0; private readonly stage: Stage3;
  constructor(stage: Stage3) { this.stage = stage; }
  lies({ cell, row, columns, rows, width, height }: Cells, low: number) { this.half = columns / 2; this.mid = Math.floor(rows / 2); this.rows = rows; this.frame = { cell, row, cx: width / 2, cy: low + this.mid * row, width, height }; this.camera.moving = low > 0.5; }
  private of({ x, y }: Place): readonly [number, number] { return [this.half + x, this.mid - 1 - y]; }
  free(place: Place) { const [c, r] = this.of(place); return this.stage.lies(c, r); }
  used(place: Place) { const [c, r] = this.of(place); return c >= 0 && r >= 0 && c < this.half * 2 && r < this.rows && !this.stage.lies(c, r); }
  /** Nobody lives here whom it could hide. */ cubeAt() { return false; }
  middleOf({ x, y }: Place): readonly [number, number] { const { cell, row, cx, cy } = this.frame ?? { cell: 1, row: 1, cx: 0, cy: 0 }; return [cx + (x + 0.5) * cell, cy - (y + 0.5) * row]; }
  at(px: number, py: number): Place { const { cell, row, cx, cy } = this.frame ?? { cell: 1, row: 1, cx: 0, cy: 0 }; return { x: Math.floor((px - cx) / cell), y: Math.floor((cy - py) / row) }; }
  seen() { return { left: -this.half, right: this.half - 1, low: this.mid - this.rows, high: this.mid - 1 }; }
  wave(place: Place, t: number, far = 6.4) { const [c, r] = this.of(place); this.stage.lower.wave(c, r, t, far, 0.9); }
  /** Where it comes down its own cube opens, and those round it feel it. */
  bloom(x: number, y: number, t: number, part = 1, hold = 0.3, over = false) { const [c, r] = this.of({ x, y }); this.stage.lower.wave(c, r, t, 3.1, 0.62); this.stage.lower.bloom(c, r, t, part, hold, over); }
  stand(place: Place | null, t: number) { const [c, r] = place ? this.of(place) : [-1, -1]; this.stage.lower.stand(c, r, t); }
}

export class Last {
  private readonly stage: Stage3; private readonly heart: Heart; private readonly floor: Floor; readonly flower: Follower; /** How much of the heart is there. It follows the page, but never faster than one can see. */ private came = 0; private before = 0; private dt = 0; /** How far down the lower ground still is. */ private low = 0; private key = ''; private readonly hand = document.createElement('span'); private strokes: { id: number; far: number; x: number; y: number } | null = null; private pointer: { x: number; y: number } | null = null; private seen = ''; private readonly off: () => void;
  constructor(stage: Stage3, host: HTMLElement) {
    this.stage = stage; this.heart = new Heart(stage.card); this.floor = new Floor(stage); this.flower = new Follower(this.floor); this.flower.quiet = stage.still; this.flower.dress(); const { hand } = this; const { canvas } = this.flower; canvas.className = 'stage-flower'; canvas.setAttribute('aria-hidden', 'true'); hand.className = 'stage-hand'; hand.setAttribute('aria-hidden', 'true'); hand.dataset.press = ''; hand.hidden = true; host.append(canvas, hand); this.off = this.hears(hand, host);
  }
  stop() { this.off(); this.flower.canvas.remove(); this.hand.remove(); }
  dress() { this.flower.dress(); }
  /** Whoever lays a hand on the flower strokes it. A finger that goes up or down still moves the page. */
  private hears(hand: HTMLElement, host: HTMLElement): () => void {
    const at = (event: PointerEvent): [number, number] => { const own = host.getBoundingClientRect(); return [event.clientX - own.left, event.clientY - own.top]; }; const now = () => performance.now() / 1000;
    const down = (event: PointerEvent) => { if (this.strokes || (event.pointerType === 'mouse' && event.button !== 0)) return; event.stopPropagation(); hand.setPointerCapture(event.pointerId); const [x, y] = at(event); this.strokes = { id: event.pointerId, far: 0, x, y }; this.flower.stroke(x, y, now()); this.stage.go(); };
    const move = (event: PointerEvent) => { const { strokes } = this; if (strokes?.id !== event.pointerId) return; const [x, y] = at(event); strokes.far += Math.hypot(x - strokes.x, y - strokes.y); strokes.x = x; strokes.y = y; this.flower.stroke(x, y, now()); this.stage.go(); };
    const up = (event: PointerEvent) => { const { strokes } = this; if (strokes?.id !== event.pointerId) return; this.strokes = null; this.flower.lets(now(), strokes.far < 12 && event.type === 'pointerup'); this.stage.go(); };
    hand.addEventListener('pointerdown', down); hand.addEventListener('pointermove', move); hand.addEventListener('pointerup', up); hand.addEventListener('pointercancel', up); return () => { hand.removeEventListener('pointerdown', down); hand.removeEventListener('pointermove', move); hand.removeEventListener('pointerup', up); hand.removeEventListener('pointercancel', up); };
  }
  /** Where the mouse or a finger is on the page: the flower goes there, and the heart turns to it. */
  points(at: { x: number; y: number } | null, comes = at) { this.pointer = at; if (comes && !this.strokes) this.flower.move(comes.x, comes.y, performance.now() / 1000); }

  /** How far the heart has come, and which cubes of the ground it takes for that. */
  steps({ s, t, size, where }: Shown) {
    const { stage, heart } = this; this.dt = clamp(t - this.before, 0.001, 0.1); this.before = t; this.low = (size.rows / 2 - where.below) * size.row; const wants = stage.still ? Number(s >= TIMES.heart[0]) : piece(s, ...TIMES.heart); this.came = stage.still ? wants : where.gathered > 0 || this.low >= size.height ? 0 : this.came + clamp(wants - this.came, -this.dt * 2.4, this.dt * 0.72);
    const lifts = this.came > 0 ? `${size.columns} ${size.rows}` : ''; if (lifts === this.key) return; this.key = lifts; if (lifts) heart.lies(size); stage.lifts(lifts ? heart.parts.map(({ c, r }) => r * size.columns + c) : []);
  }
  paint({ t, size }: Shown) {
    const { stage, heart, floor, flower, low, dt } = this;
    heart.paint(size, this.came, low, t, { columns: size.columns, left: stage.left, fine: stage.point, shades: stage.colours, petals: stage.petals, paper: stage.paper, pointer: this.pointer, still: stage.still, dt });
    const { cell, columns, rows, phone } = size; const anew = `${columns} ${rows} ${cell}`; if (!floor.frame || low < size.height) floor.lies(size, low); if (anew !== this.seen) { this.seen = anew; flower.home = phone ? { x: -5, y: -10 } : { x: -Math.min(15, Math.floor(columns / 2) - 4), y: -7 }; flower.sized(t); }
    flower.sleep(!(this.came > 0.72 && low < 0.5), t); const busy = flower.step(t); flower.paint(t, busy); const box = flower.box(); const { canvas } = flower; const { hand } = this;
    if (!box) { if (!hand.hidden) { hand.hidden = true; canvas.style.visibility = 'hidden'; } return; }
    const [x, y, w, h] = box; if (hand.hidden) { hand.hidden = false; canvas.style.visibility = ''; } canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; canvas.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`; const head = cell * 2.6; hand.style.width = hand.style.height = `${head}px`; hand.style.transform = `translate3d(${(x + w / 2 - head / 2).toFixed(1)}px, ${(y + h - cell * 4.1).toFixed(1)}px, 0)`;
  }
}
