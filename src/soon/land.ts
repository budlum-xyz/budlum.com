/**
 * The ground. It is made of the cubes of the site, and each of them is a word
 * that somebody gave: it can rise, sink, and leave its place, and what is seen
 * under it then is soil, under that stone, and under that light. Where nothing
 * is the matter it lies flat, and most of it does: that is what lets a place
 * that moves be seen.
 *
 * How high a cube is comes out of three things that are the same for everybody
 * who is there: how it was laid, what the clock says that all of them have in
 * common, and who stands near it. So it is as high on every page, nobody has to
 * tell it to anybody, and whoever comes later finds it as it is. What Lubo
 * builds is told, and stands on all of that.
 *
 * Nothing here paints. It says how high the ground is, who can stand on it,
 * where it does not let somebody through, and which cubes are to be painted. A
 * window of cubes is kept round whoever walks, as a sheet that begins again at
 * its other edge; what is further away is reckoned when somebody asks. Each cube
 * has a weight: it does not want to go at first, and comes to rest a little too
 * far.
 */
import type { Stir } from './light.ts';
import { clamp, type V3 } from './math.ts';
import { CELL } from './plan.ts';
import type { Raisings } from './raise.ts';

/** What a cube shows on its upper side: itself, the soil, the stone, the grass of the land, or the light under all of it. And one that Lubo has drawn out is a cube all the way down: by that one knows his from those that moved by themselves. */
export const COVER = { cube: 0, plain: 1 } as const; export type Cover = (typeof COVER)[keyof typeof COVER];
/** How one cube looks now: what it shows, how far it is open and in flower as in a garden, less than nothing for as it would be by itself; and how much light comes out of it. */
export type Cell = { cover: Cover; open: number; flower: number; kind: number; glow: number };
/** Somebody who is there: where, how high their feet are, how fast they go, and how long they have stood still. */
export type One = { readonly x: number; readonly z: number; readonly y: number; readonly fast: number; readonly rest: number; /** Whether they are in the air. */ readonly flies?: boolean };
export type Moment = { /** The clock everybody has. */ readonly t: number; readonly dt: number; readonly people: readonly One[]; /** Somebody asked for less that moves. */ readonly calm: boolean };
/** Something of the ground that hangs free: from where to where it reaches, over one cube. */
export type Slab = { c: number; r: number; low: number; high: number; /** Its place shows it by itself, as a cube that has come there. */ own?: boolean };
/** A stone in the air, a thread of light between two places, a cube that is not at its place yet, and light that something gives. */
export type Stone = { at: V3; size: number; yaw: number; tip: number; /** Which of the brand's stones it is, or the star itself. */ cut: number }; export type Thread = { from: V3; to: V3; there: number }; export type Loose = { at: V3; size: number; /** Round which way it is turned, and how far. */ axis: V3; turn: number; kind: number; /** How far its petals are open, how much light is in it, and what it is made of. */ open: number; glow: number; made?: 0 | 1 | 2 }; export type Lamp = { at: V3; round: number; there: number; /** Which of the brand's four colours. */ kind: number };
/** Something that is heard once: from there the crosses in the cubes open, so many cubes round, and that hard whoever is near feels it. */
export type Heard = { x: number; z: number; far: number; hard: number };
export type Shown = { stones: Stone[]; threads: Thread[]; loose: Loose[]; lamps: Lamp[]; heard: Heard[] };
/** A place with one idea of its own. What it says is counted in cubes, but for heights that move. */
export type Spot = {
  readonly name: string; /** Its middle, and how far it reaches from there. */ readonly c: number; readonly r: number; readonly round: number;
  /** How high a cube lies there when nobody is near, in cubes, or nothing where this place ends. */ lies(c: number, r: number): number | null;
  /** The cubes of it that move, if any: and how high each of them should be now. */ readonly live?: Int32Array; goes?(c: number, r: number, i: number, now: Moment): number; /** How hard they are drawn there, if they have to be there in time. */ readonly haste?: number;
  /** How a cube of it looks at the height it has now. It changes what is in `out`, and nothing else. */ look?(c: number, r: number, high: number, out: Cell): void; /** Whether something that lies still looks different from moment to moment within so far of a cube. */ fades?(c: number, r: number, far: number): boolean;
  /** Once a moment, before anything else is asked of it. */ step?(now: Moment): void;
  /** What hangs free over it. */ slabs?(): readonly Slab[]; /** And what else there is to be seen. */ shows?(now: Moment, into: Shown): void;
};
/** Everything that is laid out: which places reach into a square of the ground. */
export type Plan = (c0: number, r0: number, c1: number, r1: number) => readonly Spot[];
/** The ground of an ordinary place, in cubes. */
export type Lay = (c: number, r: number) => number;
/** Where nothing is to be raised, for something stands there already. */
export type Bare = (x: number, z: number, room: number) => ((x: number, z: number) => boolean) | null;
/** What somebody weighs who stands there: a cube gives a little under them, and those beside it hear of it. */
export type Weight = { x: number; z: number; hard: number };

/** So many cubes each way are kept in mind, and they are looked after in squares of so many. */
export const KEPT = 512; export const BLOCK = 16; const BLOCKS = KEPT / BLOCK; const LAST = KEPT - 1; const ALL = KEPT * KEPT;
/** So many cubes each way a piece of the light far down is wide. */ const WIDE = 4;
/** So far over their feet somebody gets onto something without a leap: one cube, and as much more as one that is on its way may be too high. */ export const STEP = CELL * 1.5 + 0.7;
/** What hangs further over somebody's feet than this is over their head. */ const HEAD = 42;
/** The shadow of something as high as this is as long as a cube is wide. */ export const SHADES = CELL / 0.6;
/** How far the ground goes on. */ const FAR = 3400;
/** How the ground comes when somebody lands where none was yet: so far it is after so many seconds, one ring after another; and how long a cube of it takes. */ export const dawned = (late: number) => (late < 0 ? 0 : 20 + 120 * late + 92 * late * late); const DAWNS = 0.62; const RISES = 9 * CELL; const RING = 420;
/** Nothing throws a shadow on what hangs, and by that it is known. */ const HANGS = -199;
/** One cube that a landing goes over: how far it is from where somebody came down, how high its upper side is, and whether that is not the floor but what stands or hangs there. */
export type Reach = { c: number; r: number; d: number; high: number; up: boolean };
/** So many numbers are said of each piece that is painted. */ export const TOLD = 14;
/** How heavy a cube is: how hard it is drawn to where it belongs, how soon it is quiet there, and from how far it is drawn as hard as ever. */ const DRAWN = 92; const QUIET = 13.4; const PULL = 9;
/** Further than this from whoever looks a square is looked through again only every third time. */ const DISTANT = 46; /** How fast it goes over the ground that something else lies there now. */ const TURNS_AT = 1100;

const at = (c: number, r: number) => ((r & LAST) * KEPT + (c & LAST)) | 0; const cellOf = (v: number) => Math.floor(v / CELL); const plain = (): Cell => ({ cover: 0, open: -1, flower: -1, kind: -1, glow: 0 });
/** A list that grows. */
type Told = { data: Float32Array; many: number };
const told = (room = 64): Told => ({ data: new Float32Array(TOLD * room), many: 0 });
function say(to: Told, c: number, r: number, wide: number, long: number, left: number, right: number, back: number, front: number, high: number, dark: number, one: Cell | null) {
  const i = to.many * TOLD; if (i + TOLD > to.data.length) { const more = new Float32Array(to.data.length * 2); more.set(to.data); to.data = more; } const d = to.data; d[i] = c; d[i + 1] = r; d[i + 2] = wide; d[i + 3] = long; d[i + 4] = left; d[i + 5] = right; d[i + 6] = back; d[i + 7] = front; d[i + 8] = high; d[i + 9] = dark; d[i + 10] = one ? one.cover : 0; d[i + 11] = one ? one.open : -1; d[i + 12] = one ? one.flower + (one.kind < 0 ? 0 : 2 * (one.kind + 1)) : -1; d[i + 13] = one ? one.glow : 0; to.many += 1;
}
/** What is to be painted of one square: the cubes that have sides or look like something, and what is as flat as ever; and from where to where it reaches. */
type Part = { cubes: Told; flat: Told; low: number; high: number };

export class Land {
  /** What the clock says that everybody has in common, in seconds, and that of this page. */ w = 0; t = -1; private readonly stir: Stir | null; /** Who stands where. */ readonly weights: Weight[] = []; /** What somebody has built on it. */ raised: Raisings | null = null; /** Where and when it began for this user, on the time of this page; and nothing as soon as all of it is there. */ dawn: { x: number; z: number; t: number } | null = null;
  private readonly plan: Plan; private readonly lay: Lay; private readonly bare: Bare; /** Squares whose places are others than before: how far each is from where that began. */ private waits: { a: number; b: number; d: number }[] = []; private waited = 0; private readonly known = new Map<string, readonly Spot[]>(); private spots: readonly Spot[] = []; private now: Moment = { t: 0, dt: 0, people: [], calm: false };
  /** For every cube of the window: how high it is, how high the light passes over its far edge, how fast it goes, where it belongs, and how hard it is drawn there. */ private readonly high = new Float32Array(ALL); private readonly edge = new Float32Array(ALL); private readonly fast = new Float32Array(ALL); private readonly goal = new Float32Array(ALL); private readonly pull = new Float32Array(ALL).fill(PULL); private readonly alive = new Set<number>(); /** Which cube each place of the sheet stands for now. */ private readonly own = new Int32Array(ALL * 2);
  /** What goes over it just now besides, for those that somebody asked for in this picture. */ private readonly asked = new Int32Array(ALL); private readonly more = new Float32Array(ALL); private count = 0; private stirs = false;
  /** The first cube of the window, and whether there is one yet. */ private c0 = 0; private r0 = 0; private begun = false; /** Which squares have to be looked through again, and what there is to be painted of each. */ private readonly stale = new Uint8Array(BLOCKS * BLOCKS).fill(1); private readonly parts: Part[] = Array.from({ length: BLOCKS * BLOCKS }, () => ({ cubes: told(1), flat: told(1), low: 0, high: 0 }));
  private readonly shades = { from: new Int32Array(KEPT).fill(-1e9), to: new Int32Array(KEPT).fill(1e9) }; private free_ = new Map<number, Slab[]>(); /** Which cubes of each place moved a moment ago. */ private readonly lived = new WeakMap<Spot, Int32Array>(); /** What hangs free now. */ hanging: Slab[] = []; /** On which cubes the shadow of something lies that hangs over them, and in which squares those are. */ private readonly casts = new Set<number>(); private readonly under = new Uint8Array(BLOCKS * BLOCKS);
  /** What is painted: for each piece its first cube, how wide and how long it is, how high the four beside it are, how high it is itself, how high the shadow over it, what is on it, and how much of it. */ private readonly out = told(4096); private readonly flat = told(1024); private readonly scratch: Part = { cubes: told(256), flat: told(256), low: 0, high: 0 }; /** How many of them there are, and how many of those are cubes that have sides. */ many = 0; cubes = 0;
  get data(): Float32Array { return this.out.data; }
  /** How many cubes move now. */ get moves(): number { return this.alive.size; }
  constructor(stir: Stir | null = null, plan: Plan = () => [], lay: Lay = () => 0, bare: Bare = () => null) { this.stir = stir; this.plan = plan; this.lay = lay; this.bare = bare; }

  private holds(c: number, r: number): boolean { return this.begun && c >= this.c0 && r >= this.r0 && c < this.c0 + KEPT && r < this.r0 + KEPT; }
  /** The places that reach into the square a cube lies in. */
  private near(c: number, r: number): readonly Spot[] { const [a, b] = [Math.floor(c / BLOCK), Math.floor(r / BLOCK)]; const key = `${a} ${b}`; let had = this.known.get(key); if (!had) { had = this.plan(a * BLOCK, b * BLOCK, a * BLOCK + BLOCK, b * BLOCK + BLOCK); this.known.set(key, had); if (this.known.size > 6000) this.known.delete(this.known.keys().next().value as string); } return had; }
  /** How high the ground is laid at a place, whatever goes on there now. */
  lies(x: number, z: number): number { return this.bare(x, z, 1)?.(x, z) ? 0 : this.laid(cellOf(x), cellOf(z)); }
  /** How high a cube lies when nobody is near. */
  private laid(c: number, r: number, spots = this.near(c, r)): number { for (const one of spots) { const high = one.lies(c, r); if (high !== null) return high * CELL; } return this.lay(c, r) * CELL; }
  /** How high it is by itself, as its place has it. */
  private self(c: number, r: number): number { if (this.holds(c, r)) return this.high[at(c, r)]; const [x, z] = [(c + 0.5) * CELL, (r + 0.5) * CELL]; return this.bare(x, z, 1)?.(x, z) ? 0 : this.laid(c, r); }
  /** What goes over it just now: a wave from where somebody came down, whoever stands on it, and that Lubo has taken it. */
  private over(c: number, r: number, base: number): number {
    const i = at(c, r); const held = this.holds(c, r); if (held && this.asked[i] === this.count) return this.more[i]; const [x, z] = [(c + 0.5) * CELL, (r + 0.5) * CELL]; let h = 0;
    if (base > -30) { if (this.stirs && this.stir) h += this.stir.heave(x, z, base); for (const { x: wx, z: wz, hard } of this.weights) { const d = Math.hypot(x - wx, z - wz); if (d < CELL * 2.4) h -= hard * (1 - d / (CELL * 2.4)) ** 2; } } if (this.dawn) h -= RISES * this.comes(x, z); const gone = this.raised?.gone(c, r) ?? 0; if (gone > 0) h -= (this.raised as Raisings).deep * gone; if (held) { this.more[i] = h; this.asked[i] = this.count; } return h;
  }
  /** How far a cube still is from its place while the ground begins: it comes up a little too far, as whatever is heavy. */
  private comes(x: number, z: number): number { const { dawn } = this; if (!dawn) return 0; const d = Math.hypot(x - dawn.x, z - dawn.z); if (d < 20 || d > RING) return 0; const began = (Math.sqrt(120 * 120 + 4 * 92 * (d - 20)) - 120) / (2 * 92); const u = clamp((this.t - dawn.t - began) / DAWNS); return (1 - u) ** 3 - 0.1 * Math.sin(Math.PI * u) * u; }
  /** How high a cube is, without what somebody has built on it. */
  low(c: number, r: number): number { const base = this.self(c, r); return base + this.over(c, r, base); }
  /** And with that. */
  top(c: number, r: number): number { return this.low(c, r) + (this.raised?.top(c, r) ?? 0); }
  /** The upper side at a cube that is next to a height, no more than a step from it. */
  private side(c: number, r: number, y: number): readonly [high: number, up: boolean] | null { const low = this.low(c, r); const built = this.raised?.top(c, r) ?? 0; let best: readonly [number, boolean] | null = null; let least = STEP; const tries = (high: number, up: boolean) => { const off = Math.abs(high - y); if (off < least) { least = off; best = [high, up]; } }; tries(low + built, built > 1); for (const one of this.slabsAt(c, r)) tries(one.high, true); return best; }
  /** As far as something goes that begins where somebody comes down: from one cube to those beside it, wherever the next one is no more than a step higher or lower. What lies under them hears nothing of it. */
  spreads(x: number, z: number, y: number, far: number): Reach[] {
    const [c0, r0] = [cellOf(x), cellOf(z)]; const out: Reach[] = []; const seen = new Set<number>(); const comes = (c: number, r: number, from: number) => { const d = Math.hypot(c - c0, r - r0); const key = (r - r0 + 64) * 128 + c - c0 + 64; if (d >= Math.min(far, 60) || seen.has(key)) return; const one = this.side(c, r, from); if (!one) return; seen.add(key); out.push({ c, r, d, high: one[0], up: one[1] }); };
    comes(c0, r0, y); /* With a foot on the edge of it they stand beside it. */ if (!out.length) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) comes(c0 + i, r0 + j, y); for (let i = 0; i < out.length; i++) { const { c, r, high } = out[i]; comes(c + 1, r, high); comes(c - 1, r, high); comes(c, r + 1, high); comes(c, r - 1, high); } return out;
  }
  slabsAt(c: number, r: number): readonly Slab[] { return this.hanging.length ? (this.free_.get(at(c, r)) ?? []).filter((one) => one.c === c && one.r === r) : []; }
  /** The upper side of what is there for somebody whose feet are at `y`: what is over their head is nothing to them. */
  private upper(c: number, r: number, y: number): number { let high = this.top(c, r); if (this.hanging.length) for (const one of this.slabsAt(c, r)) if (one.high > high && one.low < y + HEAD) high = one.high; return high; }
  /** How high the ground is at a place: for somebody whose feet are at `y`, and otherwise the highest that is there. */
  at(x: number, z: number, y = 1e9): number { return this.upper(cellOf(x), cellOf(z), y); }
  /** How a cube looks now. */
  private dress(c: number, r: number, high: number, spots: readonly Spot[], out: Cell): Cell { out.cover = 0; out.open = -1; out.flower = -1; out.kind = -1; out.glow = 0; for (const one of spots) one.look?.(c, r, high, out); if (this.raised && this.raised.gone(c, r) > 0) { if (out.cover === COVER.cube) out.cover = COVER.plain; out.flower = 0; out.open = 0; } return out; }
  /** Whether the floor is there as it was laid: a cube, and not what is under one. */
  whole(c: number, r: number): boolean { return this.dress(c, r, this.self(c, r), this.near(c, r), this.one).cover === COVER.cube && !this.slabsAt(c, r).length; } private readonly one = plain();

  private write(i: number, c: number, r: number, high: number) {
    const h = Math.abs(high) < 0.02 ? 0 : high; if (this.high[i] === h) return; this.high[i] = h; const [a, b] = [(c & LAST) >> 4, (r & LAST) >> 4]; this.stale[b * BLOCKS + a] = 1; const [x, y] = [c & 15, r & 15]; if (x === 0) this.stale[b * BLOCKS + ((a + BLOCKS - 1) % BLOCKS)] = 1; else if (x === 15) this.stale[b * BLOCKS + ((a + 1) % BLOCKS)] = 1; if (y === 0) this.stale[((b + BLOCKS - 1) % BLOCKS) * BLOCKS + a] = 1; else if (y === 15) this.stale[((b + 1) % BLOCKS) * BLOCKS + a] = 1;
    const { from, to } = this.shades; const k = c & LAST; if (r > from[k]) from[k] = r; if (r < to[k]) to[k] = r;
  }
  /** One square of the window, as it lies. */
  private fill(a: number, b: number) {
    const [c0, r0] = [a * BLOCK, b * BLOCK]; const spots = this.near(c0, r0); const half = (BLOCK * CELL) / 2; const bare = this.bare(c0 * CELL + half, r0 * CELL + half, half * 1.5); const k = (b & (BLOCKS - 1)) * BLOCKS + (a & (BLOCKS - 1)); this.stale[k] = 1; /* What was painted of the square that was here before is not of this one. */ this.parts[k].cubes.many = 0; this.parts[k].flat.many = 0;
    for (let r = r0; r < r0 + BLOCK; r++) for (let c = c0; c < c0 + BLOCK; c++) { const i = at(c, r); this.own[i * 2] = c; this.own[i * 2 + 1] = r; const high = bare?.((c + 0.5) * CELL, (r + 0.5) * CELL) ? 0 : this.laid(c, r, spots); this.goal[i] = high; this.fast[i] = 0; this.alive.delete(i); this.write(i, c, r, high); }
  }
  /** The window goes along, a whole square at a time. */
  private follow(x: number, z: number): boolean {
    const [a, b] = [Math.round(cellOf(x) / BLOCK) - BLOCKS / 2, Math.round(cellOf(z) / BLOCK) - BLOCKS / 2]; const [a0, b0] = [this.c0 / BLOCK, this.r0 / BLOCK]; if (this.begun && Math.abs(a - a0) < 2 && Math.abs(b - b0) < 2) return false; const had = this.begun && Math.abs(a - a0) < BLOCKS && Math.abs(b - b0) < BLOCKS; this.c0 = a * BLOCK; this.r0 = b * BLOCK; this.begun = true;
    for (let j = b; j < b + BLOCKS; j++) for (let i = a; i < a + BLOCKS; i++) if (!had || i < a0 || j < b0 || i >= a0 + BLOCKS || j >= b0 + BLOCKS) this.fill(i, j);
    this.spots = this.plan(this.c0, this.r0, this.c0 + KEPT, this.r0 + KEPT); this.shades.from.fill(this.r0 + KEPT - 1); this.shades.to.fill(this.r0); return !had;
  }
  /** What lies where is another thing than before, from one cube to another, or everywhere: every cube goes to where it belongs now, the nearest to somebody first. `at` once is for whoever did not see how it was. */
  anew(x: number, z: number, [c0, r0, c1, r1]: readonly [c0: number, r0: number, c1: number, r1: number] = [-1e9, -1e9, 1e9, 1e9], at = false) {
    if (!this.begun) { this.known.clear(); return; } if (at) { this.known.clear(); this.begun = false; this.waits = []; this.alive.clear(); this.hanging = []; this.free_.clear(); this.dawn = null; return; }
    for (const key of this.known.keys()) { const [a, b] = key.split(' ').map(Number); if (a * BLOCK < c1 && b * BLOCK < r1 && a * BLOCK + BLOCK > c0 && b * BLOCK + BLOCK > r0) this.known.delete(key); } this.spots = this.plan(this.c0, this.r0, this.c0 + KEPT, this.r0 + KEPT); if (!this.waits.length) this.waited = this.t;
    const half = BLOCK / 2; for (let b = Math.max(this.r0, Math.floor(r0 / BLOCK) * BLOCK); b < Math.min(this.r0 + KEPT, r1); b += BLOCK) for (let a = Math.max(this.c0, Math.floor(c0 / BLOCK) * BLOCK); a < Math.min(this.c0 + KEPT, c1); a += BLOCK) { const [i, j] = [a / BLOCK, b / BLOCK]; if (!this.waits.some((one) => one.a === i && one.b === j)) this.waits.push({ a: i, b: j, d: Math.hypot((a + half) * CELL - x, (b + half) * CELL - z) }); } this.waits.sort((p, q) => p.d - q.d);
  }
  /** Those whose turn it is: what goes over the ground comes to them now. */
  private turns() {
    const far = (this.t - this.waited) * TURNS_AT + 60; let many = 0; while (this.waits.length && many < 80 && this.waits[0].d < far) { const { a, b } = this.waits.shift() as { a: number; b: number }; many += 1; const [c0, r0] = [a * BLOCK, b * BLOCK]; if (!this.holds(c0, r0)) continue; const spots = this.near(c0, r0); const half = (BLOCK * CELL) / 2; const bare = this.bare(c0 * CELL + half, r0 * CELL + half, half * 1.5); this.stale[(b & (BLOCKS - 1)) * BLOCKS + (a & (BLOCKS - 1))] = 1;
      for (let r = r0; r < r0 + BLOCK; r++) for (let c = c0; c < c0 + BLOCK; c++) { const i = at(c, r); const high = bare?.((c + 0.5) * CELL, (r + 0.5) * CELL) ? 0 : this.laid(c, r, spots); if (this.goal[i] !== high) { this.goal[i] = high; this.pull[i] = PULL; this.alive.add(i); } } }
  }
  /** The middle of the world is so many cubes further on: nothing of it moved. */
  shifts(c: number, r: number) { if (!this.begun) return; this.known.clear(); this.begun = false; this.waits = []; this.alive.clear(); this.hanging = []; this.free_.clear(); if (this.dawn) this.dawn = { x: this.dawn.x - c * CELL, z: this.dawn.z - r * CELL, t: this.dawn.t }; }
  /** A new picture: `t` is the time of this page, `w` that of everybody, and `people` are all who are there. */
  begin(t: number, w: number, x: number, z: number, people: readonly One[] = [], calm = false) {
    const dt = this.t < 0 ? 0.016 : clamp(t - this.t, 0, 0.1); this.t = t; this.w = w; this.count += 1; this.stirs = !!this.stir?.moves(x, z, 1700); if (this.dawn && dawned(t - this.dawn.t - DAWNS) > RING) this.dawn = null; const fresh = this.follow(x, z); if (this.waits.length) this.turns(); this.now = { t: w, dt, people, calm }; if (fresh) { for (let k = 0; k < 3; k++) this.goes({ ...this.now, dt: 1e-4 }, x, z); for (const i of this.alive) { this.fast[i] = 0; this.write(i, this.own[i * 2], this.own[i * 2 + 1], this.goal[i]); } this.alive.clear(); } else this.goes(this.now, x, z); this.shade(); this.cast(x, z);
  }
  /** Everything goes on for a moment, round whoever walks. */
  private goes(now: Moment, x: number, z: number) {
    const { alive, goal, fast, high, own, pull } = this; const [c, r] = [cellOf(x), cellOf(z)]; const hanging: Slab[] = []; this.free_.clear();
    for (const one of this.spots) {
      if (Math.hypot(one.c - c, one.r - r) > one.round + 190) continue; one.step?.(now); const { live, goes } = one; const had = this.lived.get(one);
      /* Where the clock has gone on by a leap other cubes move than before: the others go home. */ if (had && had !== live) for (let i = 0; i < had.length; i += 2) { const [a, b] = [had[i], had[i + 1]]; if (!this.holds(a, b)) continue; const k = at(a, b); const home = this.lies((a + 0.5) * CELL, (b + 0.5) * CELL); if (goal[k] !== home) { goal[k] = home; pull[k] = PULL; alive.add(k); } } if (live) this.lived.set(one, live);
      if (live && goes) for (let i = 0; i < live.length; i += 2) { const [a, b] = [live[i], live[i + 1]]; if (!this.holds(a, b)) continue; const k = at(a, b); const to = goes.call(one, a, b, i >> 1, now); if (Math.abs(to - goal[k]) > 0.004) { goal[k] = to; pull[k] = one.haste ?? PULL; alive.add(k); } }
      for (const slab of one.slabs?.() ?? []) { hanging.push(slab); const k = at(slab.c, slab.r); const had = this.free_.get(k); if (had) had.push(slab); else this.free_.set(k, [slab]); }
    }
    this.hanging = hanging; const steps = Math.max(1, Math.ceil(now.dt / 0.011)); const h = now.dt / steps;
    for (const i of alive) { let [p, v] = [high[i], fast[i]]; const g = goal[i]; const most = pull[i]; /* What has a long way to go is not thrown there: it goes as fast as something heavy can. */ for (let k = 0; k < steps; k++) { v += (clamp(g - p, -most, most) * DRAWN - v * QUIET) * h; p += v * h; } if (Math.abs(g - p) < 0.012 && Math.abs(v) < 0.12) { p = g; v = 0; alive.delete(i); } fast[i] = v; this.write(i, own[i * 2], own[i * 2 + 1], p); }
  }
  /** The star stands behind everything: what is high throws its shadow along one row of cubes, and it sinks as it goes. */
  private shade() {
    const { from, to } = this.shades; const { high, edge: far } = this; const end = this.r0 + KEPT - 1;
    for (let k = 0; k < KEPT; k++) { if (from[k] < -1e8) continue; const c = this.c0 + ((k - this.c0) & LAST); let r = Math.min(from[k], end) - 1; let edge = 0; { const i = at(c, r + 1); edge = Math.max(high[i], r + 1 === end ? -1e6 : far[i] - SHADES); } for (; r >= this.r0; r--) { const i = at(c, r); const same = Math.abs(far[i] - edge) < 1e-3; if (same && r < to[k] - 1) break; if (!same) { far[i] = edge; this.stale[((r & LAST) >> 4) * BLOCKS + ((c & LAST) >> 4)] = 1; } edge = Math.max(high[i], edge - SHADES); } from[k] = -1e9; to[k] = 1e9; }
  }
  /** Where the shadows lie of what hangs near. */
  private cast(x: number, z: number) {
    if (this.count % 2 && this.casts.size) return; this.casts.clear(); this.under.fill(0); const [oc, or] = [cellOf(x), cellOf(z)];
    for (const one of this.hanging) { if (Math.abs(one.c - oc) > 90 || Math.abs(one.r - or) > 90) continue; for (let k = 0; k < 40; k++) { const r = one.r - k; let c = one.c; if (!this.holds(c, r)) break; let g = this.high[at(c, r)]; const far = k * SHADES; if (far > one.high - g + SHADES * 0.5 && g > -8) break; c += Math.round((0.07 * far) / CELL); if (!this.holds(c, r)) break; g = this.high[at(c, r)]; if (one.low < g + 0.5 || far < one.low - g - SHADES * 0.5 || far > one.high - g + SHADES * 0.5) continue; this.casts.add(at(c, r)); this.under[((r & LAST) >> 4) * BLOCKS + ((c & LAST) >> 4)] = 1; } }
  }

  /** How much of a way is free of it, from its beginning. */
  free(a: V3, b: V3): number { const way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const; const far = Math.hypot(...way); if (far < 1) return 1; const found = this.seen(a, [way[0] / far, way[1] / far, way[2] / far], far + 6); return found ? clamp((found.far - 6) / far, 0.05, 1) : 1; }
  /** Whether something small is in it there. */
  inside(x: number, y: number, z: number): boolean { const [c, r] = [cellOf(x), cellOf(z)]; return y < this.top(c, r) || this.slabsAt(c, r).some((one) => y < one.high && y > one.low); }
  /** Whether it is as good as level round a place, for somebody whose feet are at `y`. */
  level(x: number, z: number, room: number, y = 1e9, off = 0.7): boolean { let [low, high] = [1e9, -1e9]; const [c0, c1, r0, r1] = [cellOf(x - room), cellOf(x + room), cellOf(z - room), cellOf(z + room)]; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const top = this.upper(c, r, y); low = Math.min(low, top); high = Math.max(high, top); if (high - low >= off) return false; } return true; }
  /** How high the ground is for somebody there whose feet are at `y`: the highest cube they can stand on. */
  floor(x: number, z: number, y: number, room = 3.4): number {
    let high = -1e9; let least = 1e9; const [c0, c1, r0, r1] = [cellOf(x - room), cellOf(x + room), cellOf(z - room), cellOf(z + room)]; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { if (Math.hypot(x - clamp(x, c * CELL, (c + 1) * CELL), z - clamp(z, r * CELL, (r + 1) * CELL)) >= room) continue; const top = this.top(c, r); least = Math.min(least, top); if (top <= y + STEP && top > high) high = top; for (const one of this.slabsAt(c, r)) if (one.high <= y + STEP && one.high > high) high = one.high; } return high > -1e8 ? high : least < 1e8 ? least : this.at(x, z, y);
  }
  /** Somebody as wide as `room` whose feet are at `y`: how far they are pushed out of what is higher than they can step, and from where. */
  hit(x: number, z: number, y: number, room: number): { x: number; z: number; from: readonly [number, number] } | null {
    let best: readonly [number, number, number] | null = null; const wall = (c: number, r: number) => this.top(c, r) > y + STEP || this.slabsAt(c, r).some((one) => one.high > y + STEP && one.low < y + HEAD); const [c0, c1, r0, r1] = [cellOf(x - room), cellOf(x + room), cellOf(z - room), cellOf(z + room)];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const [dx, dz] = [x - clamp(x, c * CELL, (c + 1) * CELL), z - clamp(z, r * CELL, (r + 1) * CELL)]; const far = Math.hypot(dx, dz); if (far >= room || !wall(c, r)) continue; let [nx, nz, push] = [dx / (far || 1), dz / (far || 1), room - far];
      if (far < 1e-4) { /* They are in it: they get out on the nearest side that is open. */ const [ox, oz] = [x - (c + 0.5) * CELL, z - (r + 0.5) * CELL]; const ways = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).map(([i, j]) => { let n = 1; while (n < 5 && wall(c + i * n, r + j * n)) n += 1; return [i, j, n * CELL - CELL / 2 - ox * i - oz * j] as const; }).sort((p, q) => p[2] - q[2])[0]; [nx, nz] = ways; push = room + ways[2]; }
      if (!best || push > best[2]) best = [nx, nz, push];
    }
    if (!best) return null; const [nx, nz, push] = best; return { x: x + nx * push, z: z + nz * push, from: [nx, nz] };
  }
  /** Where somebody who looks along a way from an eye meets the ground: how far that is, which cube it is, where, and whether that hangs. `bare` is without what somebody has built. */
  seen(eye: V3, way: V3, most: number, bare = false): { far: number; c: number; r: number; at: V3; hangs: boolean } | null {
    let [c, r] = [cellOf(eye[0]), cellOf(eye[2])]; const [sc, sr] = [way[0] < 0 ? -1 : 1, way[2] < 0 ? -1 : 1]; const next = (k: 0 | 2, i: number, s: number) => (Math.abs(way[k]) < 1e-9 ? Infinity : ((i + (s > 0 ? 1 : 0)) * CELL - eye[k]) / way[k]); let from = 0;
    for (let n = 0; n < 900 && from < most; n++) {
      const [tx, tz] = [next(0, c, sc), next(2, r, sr)]; const to = Math.min(tx, tz, most); const [ya, yb] = [eye[1] + way[1] * from, eye[1] + way[1] * to]; let found = Infinity; let hangs = false; const meets = (high: number, low: number, slab: boolean) => { let far = Infinity; if (ya <= high && ya >= low) far = from; else if (ya > high && yb <= high) far = (high - eye[1]) / way[1]; else if (ya < low && yb >= low) far = (low - eye[1]) / way[1]; if (far < found) { found = far; hangs = slab; } };
      meets(bare ? this.low(c, r) : this.top(c, r), -1e9, false); if (this.hanging.length) for (const one of this.slabsAt(c, r)) meets(one.high, one.low, true); if (found < Infinity) return { far: found, c, r, at: [eye[0] + way[0] * found, eye[1] + way[1] * found, eye[2] + way[2] * found], hangs };
      if (to >= most) return null; from = to; if (tx < tz) c += sc; else r += sr;
    } return null;
  }
  /** Whether the light of the star comes to a place: from nothing to one. */
  lit(x: number, y: number, z: number): number { const [c, r] = [cellOf(x), cellOf(z)]; if (!this.holds(c, r)) return 1; if (this.casts.has(at(c, r)) && y < this.top(c, r) + 4) return 0; const edge = this.edge[at(c, r)] - (r + 1 - z / CELL) * SHADES; return clamp((y + 2 - edge) / 5); }
  /** What the places show besides their cubes, round whoever looks. */
  shown(x: number, z: number, into: Shown = { stones: [], threads: [], loose: [], lamps: [], heard: [] }): Shown { for (const one of this.spots) if (Math.hypot((one.c + 0.5) * CELL - x, (one.r + 0.5) * CELL - z) < one.round * CELL + 1100) one.shows?.(this.now, into); return into; }

  /** What is to be painted of a square whose first cube is this one. */
  private look(c0: number, r0: number, into: Part, moves: boolean): Part {
    const { cubes, flat, high, edge } = into === this.scratch ? { ...this.scratch, high: this.high, edge: this.edge } : { ...into, high: this.high, edge: this.edge }; cubes.many = 0; flat.many = 0; const spots = this.near(c0, r0).filter((one) => one.look); const lit = this.cell_; let [least, most] = [0, 0]; const get = moves ? (c: number, r: number) => this.low(c, r) : (c: number, r: number) => high[at(c, r)]; const built = moves && !!this.raised?.any(c0, r0, BLOCK); const { casts } = this;
    /* Blocks that lie far down and are as high as each other are painted sixteen at a time. */ const { wide_ } = this; wide_.fill(0); for (let r = r0; r < r0 + BLOCK; r += WIDE) for (let c = c0; c < c0 + BLOCK; c += WIDE) {
      const own = get(c, r); if (own > -CELL * 8) continue; let whole = true; for (let k = 0; whole && k < WIDE * WIDE; k++) whole = get(c + (k % WIDE), r + Math.floor(k / WIDE)) === own; for (let k = 0; whole && k < WIDE * WIDE; k++) { this.dress(c + (k % WIDE), r + Math.floor(k / WIDE), own, spots, lit); whole = lit.cover === COVER.plain; } if (!whole) continue;
      const round = [own, own, own, own]; for (let k = 0; k < WIDE; k++) { round[0] = Math.min(round[0], get(c - 1, r + k)); round[1] = Math.min(round[1], get(c + WIDE, r + k)); round[2] = Math.min(round[2], get(c + k, r - 1)); round[3] = Math.min(round[3], get(c + k, r + WIDE)); } wide_[((r - r0) / WIDE) * (BLOCK / WIDE) + (c - c0) / WIDE] = 1; say(cubes, c, r, WIDE, WIDE, round[0], round[1], round[2], round[3], own, -99, lit); least = Math.min(least, own);
    }
    for (let r = r0; r < r0 + BLOCK; r++) {
      let runs: number | null = null; for (let c = c0; c <= c0 + BLOCK; c++) {
        let bare = false; if (c < c0 + BLOCK && !wide_[Math.floor((r - r0) / WIDE) * (BLOCK / WIDE) + Math.floor((c - c0) / WIDE)]) {
          const i = at(c, r); const own = get(c, r); const [left, right, back, front] = [get(c - 1, r), get(c + 1, r), get(c, r - 1), get(c, r + 1)]; let dark = edge[i]; if (built) for (let k = 1; k <= 5; k++) dark = Math.max(dark, this.top(c, r + k) - (k - 1) * SHADES); if (moves && casts.has(i)) dark = 1e3; this.dress(c, r, own, spots, lit);
          bare = own === 0 && !left && !right && !back && !front && dark <= 0.01 && lit.cover === 0 && lit.open < 0 && lit.flower < 0 && !lit.glow; if (!bare) { say(cubes, c, r, 1, 1, left, right, back, front, own, dark, lit); least = Math.min(least, own); most = Math.max(most, own); }
        }
        if (bare) runs ??= c; else if (runs !== null) { say(flat, runs, r, c - runs, 1, 0, 0, 0, 0, 0, -99, null); runs = null; }
      }
    }
    if (!cubes.many) { flat.many = 0; say(flat, c0, r0, BLOCK, BLOCK, 0, 0, 0, 0, 0, -99, null); } into.low = least; into.high = most; return into;
  } private readonly cell_ = plain(); private readonly wide_ = new Uint8Array((BLOCK / WIDE) ** 2);
  private static add(to: Told, from: Told) { if (!from.many) return; const long = (to.many + from.many) * TOLD; if (long > to.data.length) { const more = new Float32Array(Math.max(long, to.data.length * 2)); more.set(to.data.subarray(0, to.many * TOLD)); to.data = more; } to.data.set(from.data.subarray(0, from.many * TOLD), to.many * TOLD); to.many += from.many; }
  /** Whether something goes on in a square that is over again in the next picture. */
  private busy(c0: number, r0: number, x: number, z: number, half: number): boolean { if (this.under[((r0 & LAST) >> 4) * BLOCKS + ((c0 & LAST) >> 4)]) return true; if (this.stirs && this.stir?.moves(x, z, half * 1.42)) return true; if (this.dawn) { const d = Math.hypot(x - this.dawn.x, z - this.dawn.z); const late = this.t - this.dawn.t; if (d - half * 1.42 < Math.min(RING, dawned(late)) && d + half * 1.42 > dawned(late - DAWNS - 0.05)) return true; } if (this.raised?.any(c0, r0, BLOCK)) return true; for (const one of this.weights) if (Math.abs(one.x - x) < half + CELL * 3 && Math.abs(one.z - z) < half + CELL * 3) return true; return false; }
  private readonly were = new Uint8Array(BLOCKS * BLOCKS);
  /** What is to be painted for somebody who sees what `sees` says: every cube by itself where the ground is not flat, and where it is as few pieces as there can be. Those that have sides come first. */
  gather(x: number, z: number, sees: (x: number, y: number, z: number, r: number) => boolean) {
    const { out, flat, parts, stale, were } = this; out.many = 0; flat.many = 0; const half = (BLOCK * CELL) / 2; const [oc, or] = [cellOf(x), cellOf(z)];
    for (let j = 0; j < BLOCKS; j++) for (let i = 0; i < BLOCKS; i++) {
      const [c0, r0] = [this.c0 + i * BLOCK, this.r0 + j * BLOCK]; const k = ((r0 & LAST) >> 4) * BLOCKS + ((c0 & LAST) >> 4); const [mx, mz] = [c0 * CELL + half, r0 * CELL + half]; const part = parts[k]; const busy = this.busy(c0, r0, mx, mz, half); if (!stale[k] && (this.count + k) % 4 === 0) for (const one of this.near(c0, r0)) if (one.fades?.(c0 + BLOCK / 2, r0 + BLOCK / 2, BLOCK * 0.71)) stale[k] = 1; const near = Math.max(Math.abs(c0 + BLOCK / 2 - oc), Math.abs(r0 + BLOCK / 2 - or));
      if (!sees(mx, (part.low + part.high) / 2, mz, half * 1.42 + (part.high - part.low) / 2 + (stale[k] || busy ? 60 : 8))) continue; let now = part;
      if (busy) { now = this.look(c0, r0, this.scratch, true); were[k] = 1; } else if (stale[k] && (near < DISTANT || were[k] || part.flat.many + part.cubes.many === 0 || (this.count + k) % 3 === 0)) { this.look(c0, r0, part, false); stale[k] = 0; were[k] = 0; }
      Land.add(out, now.cubes); Land.add(flat, now.flat);
    }
    this.hung(sees); this.cubes = out.many; Land.add(out, flat); const most = Math.ceil(FAR / CELL); const [mc, mr] = [this.c0 + KEPT / 2, this.r0 + KEPT / 2]; for (const [c, r, wide, long] of [[mc - most, mr - most, most * 2, most - KEPT / 2], [mc - most, mr + KEPT / 2, most * 2, most - KEPT / 2], [mc - most, this.r0, most - KEPT / 2, KEPT], [mc + KEPT / 2, this.r0, most - KEPT / 2, KEPT]]) say(out, c, r, wide, long, 0, 0, 0, 0, 0, -99, null); this.many = out.many;
  }
  /** What hangs has an upper side like any ground, and sides as deep as it is. Its lowest cube is a block, and painted with those. */
  private hung(sees: (x: number, y: number, z: number, r: number) => boolean) {
    const lit = this.cell_; for (const one of this.hanging) { const { c, r, low, high } = one; if (one.own || high - low < CELL * 1.5 || !sees((c + 0.5) * CELL, (low + high) / 2, (r + 0.5) * CELL, CELL + (high - low) / 2)) continue; const side = (i: number, j: number) => { let to = low + CELL; for (const two of this.slabsAt(c + i, r + j)) if (two.high > to && two.low < high) to = Math.min(high, two.low > to ? to : two.high); return to; }; this.dress(c, r, high, this.near(c, r), lit); say(this.out, c, r, 1, 1, side(-1, 0), side(1, 0), side(0, -1), side(0, 1), high, HANGS, lit); }
  }
}
