/**
 * The ground every page stands on: his cube, as often as it fits, and in each
 * the four petals he draws in it. A place for something is made by taking
 * cubes away; nothing is laid over them. At the edges of a page some of the
 * cubes are open, fewer the further in they are.
 */
import { chance, clamp } from './shapes.ts';
import { curve, type Curve } from './time.ts';

/** The four petals of a cube, on a paper of 192 with 4 of room on each side. */
export const CUBE = 192;
export const PETALS = 'M104 84C104 39.82 139.82 4 184 4L188 4L188 8C188 52.18 152.18 88 108 88C103.58 88 100 91.58 100 96C100 100.42 103.58 104 108 104C152.18 104 188 139.82 188 184L188 188L184 188C139.82 188 104 152.18 104 108C104 103.58 100.42 100 96 100C91.58 100 88 103.58 88 108C88 152.18 52.18 188 8 188L4 188L4 184C4 139.82 39.82 104 84 104C88.42 104 92 100.42 92 96C92 91.58 88.42 88 84 88C39.82 88 4 52.18 4 8L4 4L8 4C52.18 4 88 39.82 88 84C88 88.42 91.58 92 96 92C100.42 92 104 88.42 104 84Z';

/** Cubes that are taken away: the first column and row, how many columns and how many rows. */
export type Hole = readonly [column: number, row: number, columns: number, rows: number];
export const within = ([c, r, w, h]: Hole, column: number, row: number) => column >= c && column < c + w && row >= r && row < r + h;
/** `3 2 10 4;3 7 10 2` as holes. */
export const readHoles = (text: string): Hole[] => text.split(';').flatMap((part) => { const n = part.trim().split(/\s+/).map(Number); return n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? [n as unknown as Hole] : []; });
export const writeHoles = (holes: readonly Hole[]) => holes.map((one) => one.join(' ')).join(';');

/** The open cubes, in three strengths: they gather above on the right and below on the left. */
export function opened(columns: number, rows: number, seed: number): Map<number, 0 | 1 | 2> {
  const next = chance(seed); const noise = Array.from({ length: rows }, () => Array.from({ length: columns }, next)); const out = new Map<number, 0 | 1 | 2>();
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
    const edge = Math.max(0, 1 - Math.min(c, columns - 1 - c, r, rows - 1 - r) / 3.2) * 0.5;
    const tr = Math.hypot((columns - 1 - c) / (columns * 0.3), r / (rows * 0.42)); const bl = Math.hypot(c / (columns * 0.3), (rows - 1 - r) / (rows * 0.42)); const tl = Math.hypot(c / (columns * 0.2), r / (rows * 0.22)); const br = Math.hypot((columns - 1 - c) / (columns * 0.24), (rows - 1 - r) / (rows * 0.26));
    const q = Math.max(1 - tr, 1 - bl, 0.55 - tl * 0.55, 0.8 - br * 0.8, 0); const near = (noise[r][(c + 1) % columns] + noise[(r + 1) % rows][c] + noise[r][c]) / 3;
    if (near < (q * 0.62 + edge * 0.5) * 0.82) { const s = q + edge * 0.8; out.set(r * columns + c, s > 0.72 ? 0 : s > 0.42 ? 1 : 2); }
  }
  return out;
}
export const STRENGTH = [1, 0.62, 0.32] as const;

/** A large hole is not a box: at its corners a few more cubes are missing. Each hole decides for itself, so one that changes leaves the others as they are. */
export function steps(holes: readonly Hole[], columns: number, rows: number): Hole[] {
  const out: Hole[] = []; const touches = (x: number, y: number, [c, r, w, h]: Hole) => x >= c - 1 && x <= c + w && y >= r - 1 && y <= r + h;
  for (const hole of holes) {
    const [a, b, w, h] = hole; if (w <= 5 || h <= 3) continue; const next = chance(a * 7919 + b * 104729 + w * 31 + 5);
    for (const [c, r, dx, dy] of [[a - 1, b, 0, 1], [a - 1, b + h - 1, 0, -1], [a + w, b, 0, 1], [a + w, b + h - 1, 0, -1], [a, b + h, 1, 0], [a + w - 1, b + h, -1, 0]]) {
      const skip = next() < 0.3; const count = 1 + Math.floor(next() * 3); const wide = next() > 0.5; if (skip) continue;
      for (let i = 0; i < count; i++) {
        const x = c + dx * i; const y = r + dy * i; if (x < 0 || y < 0 || x >= columns || y >= rows || holes.some((one) => one !== hole && touches(x, y, one))) continue; out.push([x, y, 1, 1]);
        if (i === 0 && wide) { const ox = dx ? x : x + (c < a ? -1 : 1); const oy = dy ? y : y + 1; if (ox >= 0 && ox < columns && oy >= 0 && oy < rows && !holes.some((one) => one !== hole && touches(ox, oy, one))) out.push([ox, oy, 1, 1]); }
      }
    }
  }
  return out;
}

/** What a cube shows: whether it is there, and since when that is so. */
type Cell = { gone: boolean; at: number };
/** A cube that the pointer opened, or a press nearby. One that is kept stays open until it is let go. */
type Lit = { from: number; hold: number; to: number; part: number; kept: boolean };
/** So many things go on in one cube at a time: what comes on top of them takes the place of the one that is over first. */
const LAYERS = 6;
const ROW = 0.016;

/** The cubes of one page and what happens to them. */
export class Cubes {
  private cells: Cell[] = []; /** What goes on in each cube. Each runs to its own end: a second press does not break off the first, and one here none over there. */ private lit = new Map<number, Lit[]>(); private base = new Map<number, 0 | 1 | 2>(); private first = true;
  columns = 0; rows = 0; /** Which cubes have to be painted again. */ readonly dirty = new Set<number>(); private last = 0; private under = -1; private before: readonly Hole[] = []; /** The cube somebody stands on: it is open as long as they do. */ private stood: { i: number; from: number } | null = null; /** Cubes that stay open where nothing may move. */ private rested = new Map<number, number>();
  /** How many rows the ground was moved: what is open in it went along. */ roll = 0; private sown = 0; private seed: number; constructor(seed: number) { this.seed = seed; }
  /** `sown` is over how many rows the open cubes are strewn, if that is not as many as there are. */
  size(columns: number, rows: number, seed = this.seed, sown = rows) {
    if (columns === this.columns && rows === this.rows && seed === this.seed && sown === this.sown) return; this.columns = columns; this.rows = rows; this.seed = seed; this.sown = sown; this.cells = Array.from({ length: columns * rows }, () => ({ gone: false, at: -1 })); this.base = opened(columns, sown, seed); this.lit.clear(); this.rested.clear(); this.under = -1; this.first = true; this.roll = 0; this.all();
  }
  all() { for (let i = 0; i < this.cells.length; i++) this.dirty.add(i); }
  /** These are missing now. Whatever is new goes away column by column, from where the hole already was; what comes back does so the other way round. */
  holes(holes: readonly Hole[], t: number, at_once = false) {
    const { columns, rows } = this; const gone = new Uint8Array(columns * rows); for (const [c, r, w, h] of holes) for (let y = Math.max(0, r); y < Math.min(rows, r + h); y++) for (let x = Math.max(0, c); x < Math.min(columns, c + w); x++) gone[y * columns + x] = 1;
    const now = at_once || this.first; this.first = false;
    for (let x = 0; x < columns; x++) {
      /** A large place opens a little unevenly; a word beside a button opens from the button on. */
      const waits = (y: number, want: boolean) => { const hole = (want ? holes : this.before).find((one) => within(one, x, y)); if (!hole) return 0; const [c, , w, h] = hole; return h <= 2 && w < 12 ? (want ? x - c : c + w - 1 - x) * 0.035 : ((x * 37) % 11) * 0.009 + Math.abs(x - c - w / 2) * 0.006; };
      for (let y = 0; y < rows;) {
        const i = y * columns + x; const want = gone[i] === 1; if (this.cells[i].gone === want) { y += 1; continue; }
        let end = y; while (end + 1 < rows && (gone[(end + 1) * columns + x] === 1) === want && this.cells[(end + 1) * columns + x].gone !== want) end += 1;
        const above = y > 0 && gone[(y - 1) * columns + x] === 1; const below = end + 1 < rows && gone[(end + 1) * columns + x] === 1; const down = want ? !below || above : !(above && !below);
        const wait = waits(y, want); for (let k = y; k <= end; k++) { const n = k * columns + x; const late = now ? 0 : wait + (down ? k - y : end - k) * ROW; this.cells[n] = { gone: want, at: now ? -1 : t + late }; if (now) this.dirty.add(n); else this.last = Math.max(this.last, t + late + 0.05); }
        y = end + 1;
      }
    }
    this.before = holes;
  }
  /** Whether a cube is there at `t`. */
  there(i: number, t: number) { const cell = this.cells[i]; return cell ? (t >= cell.at ? !cell.gone : cell.gone) : false; }
  /** The pointer opens the cube it is on, and touches those it comes near to. */
  touch(x: number, y: number, t: number) {
    const c = Math.floor(x); const r = Math.floor(y); const i = c < 0 || r < 0 || c >= this.columns || r >= this.rows ? -1 : r * this.columns + c;
    if (i !== this.under) { this.leave(t); this.under = i; if (i >= 0) this.lay(i, { from: t, hold: 0.1, to: Infinity, part: 1, kept: true }); }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if ((x - c - 0.5) * dx + (y - r - 0.5) * dy > 0.22) this.bloom(c + dx, r + dy, t + 0.05, 0.45, 0);
  }
  private lay(i: number, one: Lit) { const all = this.lit.get(i); if (!all) { this.lit.set(i, [one]); return; } all.push(one); if (all.length > LAYERS) all.splice(all.reduce((first, other, k) => (other.to < all[first].to ? k : first), 0), 1); }
  /** It is somewhere else now. */
  leave(t: number) { const lit = this.lit.get(this.under)?.find((one) => one.kept); this.under = -1; if (!lit) return; lit.kept = false; lit.hold = Math.max(0.1, t - lit.from - 0.36 + 0.1); lit.to = lit.from + 1.1 + lit.hold; }
  /** A press goes through the cubes like a drop through water. */
  wave(x: number, y: number, t: number, far = 7.3, most = 1) { const c = Math.floor(x); const r = Math.floor(y); for (let j = Math.ceil(-far); j <= far; j++) for (let i = Math.ceil(-far); i <= far; i++) { const d = Math.hypot(i, j); if (d < far) this.bloom(c + i, r + j, t + d * 0.055, most * (1 - d / (far * 1.15)), 0, true); } }
  /** Held: ring after ring opens round the place, and closes again as the next one goes out. */
  ring(x: number, y: number, t: number, far: number, part = 0.7) { const c = Math.floor(x); const r = Math.floor(y); const most = Math.ceil(far) + 1; for (let j = -most; j <= most; j++) for (let i = -most; i <= most; i++) if (Math.abs(Math.hypot(i, j) - far) < 0.6) this.bloom(c + i, r + j, t, part, 0, true); }
  /** One cube opens by itself: something passes over it, or somebody stands on it. */
  bloom(c: number, r: number, t: number, part = 1, hold = 0.3, over = false) {
    if (c < 0 || r < 0 || c >= this.columns || r >= this.rows) return; const i = r * this.columns + c;
    if (this.lit.get(i)?.some((one) => one.kept || (!over && t < one.to))) return; this.lay(i, { from: t, hold, to: t + 1.1 + hold, part, kept: false });
  }
  /** How open a cube is, and how large its petals are, on top of what it was: nothing for most of them. */
  light(i: number, t: number): { alpha: number; size: number } | null {
    const all = this.lit.get(i); if (!all) return null; let dark = 1; let sum = 0; let sizes = 0;
    for (const lit of all) {
      if (t < lit.from) continue; const u = t - lit.from; const way = (from: number, long: number, a: number, b: number, e: Curve) => a + (b - a) * curve(e, clamp((u - from) / long)); const stays = lit.kept ? Infinity : lit.hold;
      const alpha = u < 0.36 + stays ? way(0, 0.12, 0, lit.part, 'o') : way(0.36 + stays, 0.7, lit.part, 0, 's'); const size = u < 0.5 + stays ? way(0, 0.36, 0.2, 1, 'b') : way(0.5 + stays, 0.56, 1, 0.3, 'io'); dark *= 1 - Math.min(1, alpha); sum += alpha; sizes += alpha * size;
    }
    // Where several meet it is as light as all of them, and as large as they are on the whole.
    return 1 - dark > 0.004 ? { alpha: 1 - dark, size: sizes / sum } : null;
  }
  /** How far one was open from the beginning, wherever the ground has moved since. */
  level(i: number, roll = this.roll) { const { columns, rows } = this; return this.base.get((((Math.floor(i / columns) + roll) % rows + rows) % rows) * columns + (i % columns)); }
  /** The ground lies `by` rows further on. What the pointer or somebody opened stays behind. */
  moved(by: number) { this.roll = ((this.roll + by) % this.rows + this.rows) % this.rows; this.lit.clear(); this.under = -1; this.all(); }
  open(i: number, t = Infinity): number { if (this.stood?.i === i && t >= this.stood.from) return 1; const level = this.level(i); return Math.max(this.rested.get(i) ?? 0, level === undefined ? 0 : STRENGTH[level]); }
  /** These are open from now on, each as strongly as it says. */
  rest(list: readonly (readonly [column: number, row: number, part: number])[]) { for (const i of this.rested.keys()) this.dirty.add(i); this.rested = new Map(list.map(([c, r, part]) => [r * this.columns + c, part])); for (const i of this.rested.keys()) this.dirty.add(i); }
  /** Somebody stands on this cube from now on, or on none. */
  stand(c: number, r: number, t: number) { const had = this.stood; const i = c < 0 || r < 0 || c >= this.columns || r >= this.rows ? -1 : r * this.columns + c; if (had?.i === i) return; if (had) { this.lay(had.i, { from: t - 0.4, hold: 0, to: t + 0.7, part: 1, kept: false }); this.dirty.add(had.i); } this.stood = i < 0 ? null : { i, from: t + 0.34 }; if (i >= 0) this.lay(i, { from: t, hold: 0, to: t + 1.1, part: 1, kept: false }); }
  /** What changed since the last picture is put on the list. Whether there will be more of it. */
  step(t: number, before: number): boolean {
    let more = false; if (t < this.last + 0.1 || before < this.last) { for (let i = 0; i < this.cells.length; i++) { const { at } = this.cells[i]; if (at >= 0 && at > before && at <= t) { this.mark(i); } } more = t < this.last; }
    for (const [i, all] of this.lit) {
      // The one the pointer keeps open has nothing more to be painted once it is open.
      if (all.length === 1 && all[0].kept && before > all[0].from + 0.4) continue; if (all.some((one) => t >= one.from)) this.dirty.add(i); more = true;
      if (all.some((one) => t > one.to)) { const left = all.filter((one) => t <= one.to); if (left.length) this.lit.set(i, left); else this.lit.delete(i); }
    }
    return more;
  }
  /** A line belongs to the cubes on both sides of it. */
  private mark(i: number) { this.dirty.add(i); const x = i % this.columns; if (x > 0) this.dirty.add(i - 1); if (i >= this.columns) this.dirty.add(i - this.columns); if (x < this.columns - 1) this.dirty.add(i + 1); this.dirty.add(i + this.columns); }
}
