/**
 * How high the floor is. It is made of cubes, and every one of them is a word
 * that was given: so it still moves. Most of it lies flat and quiet, and that is
 * what lets a place that moves be seen. How high a cube is comes out of three
 * things that are the same for everybody who is there: how it was laid, what
 * time it is, and who stands near it. Nothing is ever told to the others, and
 * whoever comes later finds the floor as it is for the rest of them.
 *
 * What is here only counts. A window of cubes is kept round whoever walks, as
 * a sheet that begins again at its other edge; what is further away is reckoned
 * when somebody asks. Each cube has a weight: it does not want to go at first,
 * comes to rest a little too far, and the ones beside it feel that.
 */
import { clamp, mix, smooth, type V3 } from './math.ts';
import { CELL } from './plan.ts';

/** So many cubes each way are kept in mind, and they are looked after in squares of so many. */
export const KEPT = 512; export const BLOCK = 16; const BLOCKS = KEPT / BLOCK; const LAST = KEPT - 1;
/** So far over their feet somebody gets onto something without a leap: one cube, and a little. */
export const STAIR = CELL + 0.7;
/** As steep as the light of the star comes: so far the shadow of a cube goes down with every cube behind it. */
export const FALLS = CELL * 0.36;
/** How heavy a cube is: how hard it is drawn to where it belongs, and how soon it is quiet there. */
const DRAWN = 92; const QUIET = 13.4; const PULL = 9;

/** Somebody who is there: where, how high their feet are, how fast they go, and how long they have stood still. */
export type One = { readonly x: number; readonly z: number; readonly y: number; readonly fast: number; readonly rest: number };
export type Moment = { /** The clock everybody has. */ readonly t: number; readonly dt: number; readonly people: readonly One[]; /** Somebody asked for less that moves. */ readonly calm: boolean };
/** Something of the floor that hangs free: from where to where it reaches, over one cube. */
export type Slab = { c: number; r: number; low: number; high: number };
/** A place with one idea of its own. Everything it says is counted in cubes, but for heights that move. */
export type Spot = {
  readonly name: string; /** Its middle, and how far it reaches from there. */ readonly c: number; readonly r: number; readonly round: number;
  /** Whether it was cut out of the floor: then one sees earth and stone where it is low, and not the cube that lay there. */ readonly cut?: boolean;
  /** How high a cube lies there when nobody is near, in cubes, or nothing where this place ends. */ lies(c: number, r: number): number | null;
  /** The cubes of it that move, if any: and how high each of them should be now. */ readonly live?: Int32Array; goes?(c: number, r: number, i: number, now: Moment): number; /** How hard they are drawn there, if they have to be there in time. */ readonly haste?: number;
  /** Once a moment, before anything else is asked of it. */ step?(now: Moment): void;
  /** What hangs free over it. */ slabs?(): readonly Slab[]; /** And what else there is to be seen: stones, threads of light, loose cubes. */ shows?(now: Moment, into: Shown): void;
};
/** A stone in the air, a thread of light between two places, a cube that is not at its place yet, and light that something gives. */
export type Stone = { at: V3; size: number; yaw: number; tip: number; /** Which of the owner's stones it is, or the star itself. */ cut: number }; export type Thread = { from: V3; to: V3; there: number }; export type Loose = { at: V3; size: number; /** Round which way it is turned, and how far. */ axis: V3; turn: number; kind: number; there: number }; export type Lamp = { at: V3; round: number; there: number; /** Which of the brand's four colours. */ kind: number };
export type Shown = { stones: Stone[]; threads: Thread[]; loose: Loose[]; lamps: Lamp[] };
/** Everything that is laid out: which places reach into a square of the floor. */
export type Plan = (c0: number, r0: number, c1: number, r1: number) => readonly Spot[];
/** The floor of an ordinary place, in cubes. */
export type Lay = (c: number, r: number) => number;
/** Where nothing is to be raised, for something stands there already. */
export type Bare = (x: number, z: number, room: number) => ((x: number, z: number) => boolean) | null;

const at = (c: number, r: number) => ((r & LAST) * KEPT + (c & LAST)) | 0; const cellOf = (v: number) => Math.floor(v / CELL);
const NOBODY: Moment = { t: 0, dt: 0, people: [], calm: false };
type Wave = { x: number; z: number; age: number; hard: number; far: number };

export class Relief {
  /** For every cube of the window: how high it is, and how high the light passes over its far edge. */ readonly data = new Float32Array(KEPT * KEPT * 2);
  private readonly fast = new Float32Array(KEPT * KEPT); private readonly goal = new Float32Array(KEPT * KEPT); private readonly pull = new Float32Array(KEPT * KEPT).fill(PULL); private readonly alive = new Set<number>(); /** Which cube each place of the sheet stands for now. */ private readonly own = new Int32Array(KEPT * KEPT * 2); /** Which of them were cut out. */ private readonly cuts = new Uint8Array(KEPT * KEPT);
  /** The first cube of the window, and whether there is one yet. */ c0 = 0; r0 = 0; private begun = false;
  /** Which rows are not on the card yet; which squares have to be looked through again; and what lies in each. */ readonly rows = new Uint8Array(KEPT); private readonly stale = new Uint8Array(BLOCKS * BLOCKS).fill(1); private readonly lists: Int32Array[] = Array.from({ length: BLOCKS * BLOCKS }, () => new Int32Array(0)); private readonly tops = new Float32Array(BLOCKS * BLOCKS * 2);
  private readonly shades = { from: new Int32Array(KEPT).fill(-1e9), to: new Int32Array(KEPT).fill(1e9) }; private waves: Wave[] = []; private spots: readonly Spot[] = []; private readonly free = new Map<number, Slab[]>(); /** What hangs free now. */ hanging: readonly Slab[] = []; private readonly plan: Plan; private readonly lay: Lay; private readonly bare: Bare; private readonly known = new Map<string, readonly Spot[]>();
  /** How many of them move now. */ get moves(): number { return this.alive.size; }
  constructor(plan: Plan = () => [], lay: Lay = () => 0, bare: Bare = () => null) { this.plan = plan; this.lay = lay; this.bare = bare; }

  private holds(c: number, r: number): boolean { return this.begun && c >= this.c0 && r >= this.r0 && c < this.c0 + KEPT && r < this.r0 + KEPT; }
  /** The places that reach into the square a cube lies in. */
  private near(c: number, r: number): readonly Spot[] { const [a, b] = [c >> 4, r >> 4]; const key = `${a} ${b}`; let had = this.known.get(key); if (!had) { had = this.plan(a * BLOCK, b * BLOCK, a * BLOCK + BLOCK, b * BLOCK + BLOCK); this.known.set(key, had); if (this.known.size > 6000) this.known.delete(this.known.keys().next().value as string); } return had; }
  /** How high a cube lies when nobody is near. */
  private laid(c: number, r: number, spots = this.near(c, r)): number { this.cut = false; for (const one of spots) { const high = one.lies(c, r); if (high !== null) { this.cut = !!one.cut && high < 0; return high * CELL; } } return this.lay(c, r) * CELL; } private cut = false;
  /** How high the floor is at a cube, without anything that hangs over it. */
  ground(c: number, r: number): number { if (this.holds(c, r)) return this.data[at(c, r) * 2]; const [x, z] = [(c + 0.5) * CELL, (r + 0.5) * CELL]; return this.bare(x, z, 1)?.(x, z) ? 0 : this.laid(c, r); }
  /** The same at a place in the world. */
  under(x: number, z: number): number { return this.ground(cellOf(x), cellOf(z)); }
  slabsAt(c: number, r: number): readonly Slab[] { return this.hanging.length ? (this.free.get(at(c, r)) ?? []).filter((one) => one.c === c && one.r === r) : []; }
  /** The upper side of whatever is highest there: what grows in a garden goes up with it. */
  top(x: number, z: number): number { const [c, r] = [cellOf(x), cellOf(z)]; let high = this.ground(c, r); for (const one of this.slabsAt(c, r)) if (one.high > high) high = one.high; return high; }

  private write(i: number, c: number, r: number, high: number) {
    const h = Math.abs(high) < 0.02 ? 0 : high; if (this.data[i * 2] === h) return; this.data[i * 2] = h; this.rows[r & LAST] = 1; const [a, b] = [(c & LAST) >> 4, (r & LAST) >> 4]; this.stale[b * BLOCKS + a] = 1; const [x, y] = [c & 15, r & 15]; if (x === 0) this.stale[b * BLOCKS + ((a + BLOCKS - 1) % BLOCKS)] = 1; else if (x === 15) this.stale[b * BLOCKS + ((a + 1) % BLOCKS)] = 1; if (y === 0) this.stale[((b + BLOCKS - 1) % BLOCKS) * BLOCKS + a] = 1; else if (y === 15) this.stale[((b + 1) % BLOCKS) * BLOCKS + a] = 1;
    const { from, to } = this.shades; const k = c & LAST; if (r > from[k]) from[k] = r; if (r < to[k]) to[k] = r;
  }
  /** One square of the window, as it lies. */
  private fill(a: number, b: number) {
    const [c0, r0] = [a * BLOCK, b * BLOCK]; const spots = this.near(c0, r0); const half = (BLOCK * CELL) / 2; const bare = this.bare(c0 * CELL + half, r0 * CELL + half, half * 1.5);
    for (let r = r0; r < r0 + BLOCK; r++) for (let c = c0; c < c0 + BLOCK; c++) { const i = at(c, r); this.own[i * 2] = c; this.own[i * 2 + 1] = r; const high = bare?.((c + 0.5) * CELL, (r + 0.5) * CELL) ? 0 : this.laid(c, r, spots); this.goal[i] = high; this.cuts[i] = this.cut ? 1 : 0; this.fast[i] = 0; this.alive.delete(i); this.write(i, c, r, high); }
  }
  /** The window goes along, a whole square at a time. */
  private follow(x: number, z: number) {
    const [a, b] = [Math.round(cellOf(x) / BLOCK) - BLOCKS / 2, Math.round(cellOf(z) / BLOCK) - BLOCKS / 2]; const [a0, b0] = [this.c0 / BLOCK, this.r0 / BLOCK]; if (this.begun && Math.abs(a - a0) < 2 && Math.abs(b - b0) < 2) return; const had = this.begun; this.c0 = a * BLOCK; this.r0 = b * BLOCK; this.begun = true;
    for (let j = b; j < b + BLOCKS; j++) for (let i = a; i < a + BLOCKS; i++) if (!had || i < a0 || j < b0 || i >= a0 + BLOCKS || j >= b0 + BLOCKS) this.fill(i, j);
    this.spots = this.plan(this.c0, this.r0, this.c0 + KEPT, this.r0 + KEPT); this.shades.from.fill(this.r0 + KEPT - 1); this.shades.to.fill(this.r0);
  }
  /** Something came down there: a ring of cubes hears it, each a little later and a little less. */
  knock(x: number, z: number, hard: number, far = 9) { if (hard > 0.02 && this.waves.length < 12) this.waves.push({ x: x / CELL - 0.5, z: z / CELL - 0.5, age: 0, hard, far }); }
  private rings(dt: number) {
    for (const one of this.waves) { const from = one.age * 21 - 0.6; one.age += dt; const to = one.age * 21 - 0.6; const [c, r] = [Math.round(one.x), Math.round(one.z)]; const most = Math.ceil(Math.min(to, one.far)); for (let j = -most; j <= most; j++) for (let i = -most; i <= most; i++) { const d = Math.hypot(c + i - one.x, r + j - one.z); if (d < from || d >= to || d > one.far || !this.holds(c + i, r + j)) continue; const k = at(c + i, r + j); this.fast[k] += one.hard * (d < 0.8 ? -13 : 15) * (1 - d / one.far) ** 1.4; this.alive.add(k); } }
    this.waves = this.waves.filter((one) => one.age * 21 < one.far + 2);
  }
  /** Everything goes on for a moment, round whoever walks. */
  step(now: Moment, x: number, z: number) {
    this.follow(x, z); this.people = now.people; const { alive, goal, fast, data, own, pull } = this; const [c, r] = [cellOf(x), cellOf(z)]; const hanging: Slab[] = []; this.free.clear(); if (now.calm) this.waves.length = 0; else this.rings(now.dt);
    for (const one of this.spots) {
      if (Math.hypot(one.c - c, one.r - r) > one.round + 190) continue; one.step?.(now); const { live, goes } = one;
      if (live && goes) for (let i = 0; i < live.length; i += 2) { const [a, b] = [live[i], live[i + 1]]; if (!this.holds(a, b)) continue; const k = at(a, b); const high = goes.call(one, a, b, i >> 1, now); if (Math.abs(high - goal[k]) > 0.004) { goal[k] = high; this.pull[k] = one.haste ?? PULL; alive.add(k); } }
      for (const slab of one.slabs?.() ?? []) { hanging.push(slab); const k = at(slab.c, slab.r); const had = this.free.get(k); if (had) had.push(slab); else this.free.set(k, [slab]); }
    }
    this.hanging = hanging; const steps = Math.max(1, Math.ceil(now.dt / 0.011)); const h = now.dt / steps;
    for (const i of alive) { let [p, v] = [data[i * 2], fast[i]]; const g = goal[i]; const most = pull[i]; /* What has a long way to go is not thrown there: it goes as fast as something heavy can. */ for (let k = 0; k < steps; k++) { v += (clamp(g - p, -most, most) * DRAWN - v * QUIET) * h; p += v * h; } if (Math.abs(g - p) < 0.012 && Math.abs(v) < 0.12) { p = g; v = 0; alive.delete(i); } fast[i] = v; this.write(i, own[i * 2], own[i * 2 + 1], p); }
    this.shade();
  }
  /** Everything is at once where it would come to. */
  settle(now: Moment, x: number, z: number) { for (let k = 0; k < 3; k++) this.step({ ...now, dt: 0.0001 }, x, z); for (const i of this.alive) { this.fast[i] = 0; this.write(i, this.own[i * 2], this.own[i * 2 + 1], this.goal[i]); } this.alive.clear(); this.shade(); }
  /** The star stands low behind everything: what is high throws its shadow along one row of cubes, and it sinks as it goes. */
  private shade() {
    const { from, to } = this.shades; const { data } = this; const end = this.r0 + KEPT - 1;
    for (let k = 0; k < KEPT; k++) { if (from[k] < -1e8) continue; const c = this.c0 + ((k - this.c0) & LAST); let r = Math.min(from[k], end) - 1; let edge = 0; { const i = at(c, r + 1); edge = Math.max(data[i * 2], r + 1 === end ? -1e6 : data[i * 2 + 1] - FALLS); } for (; r >= this.r0; r--) { const i = at(c, r); const same = Math.abs(data[i * 2 + 1] - edge) < 1e-3; if (same && r < to[k] - 1) break; if (!same) { data[i * 2 + 1] = edge; this.rows[r & LAST] = 1; } edge = Math.max(data[i * 2], edge - FALLS); } from[k] = -1e9; to[k] = 1e9; }
  }
  /** Whether the light of the star comes to a place: from nothing to one. */
  lit(x: number, y: number, z: number): number { const [c, r] = [cellOf(x), cellOf(z)]; if (!this.holds(c, r)) return 1; const edge = this.data[at(c, r) * 2 + 1] - (r + 1 - z / CELL) * FALLS; return smooth(-2, 3, y - edge); }

  /** How high the floor is for somebody there whose feet are at `y`: the highest of what they can stand on. Whoever is in a cube that came up is on top of it. */
  floor(x: number, z: number, y: number, room = 3.4): number {
    let high = -1e9; const [c0, c1, r0, r1] = [cellOf(x - room), cellOf(x + room), cellOf(z - room), cellOf(z + room)]; const [oc, or] = [cellOf(x), cellOf(z)];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const mine = c === oc && r === or; if (!mine && Math.hypot(x - clamp(x, c * CELL, (c + 1) * CELL), z - clamp(z, r * CELL, (r + 1) * CELL)) >= room) continue; const h = this.ground(c, r); if ((h <= y + STAIR || mine) && h > high) high = h; for (const one of this.slabsAt(c, r)) if (one.high <= y + STAIR && one.high > high) high = one.high; } return high;
  }
  /** Whether it is all as high as that round a place. */
  level(x: number, z: number, y: number, round: number): boolean { for (const far of [0, 0.5, 1]) for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; if (Math.abs(this.top(x + Math.sin(a) * far * round, z + Math.cos(a) * far * round) - y) > 0.6) return false; } return true; }
  /** Somebody as wide as `room` whose feet are at `y`: how far they are pushed out, and from where. */
  hit(x: number, z: number, y: number, room: number, tall = 44): { x: number; z: number; from: readonly [number, number] } | null {
    let best: readonly [number, number, number] | null = null; const [c0, c1, r0, r1] = [cellOf(x - room), cellOf(x + room), cellOf(z - room), cellOf(z + room)]; const wall = (c: number, r: number) => this.ground(c, r) > y + STAIR || this.slabsAt(c, r).some((one) => one.high > y + STAIR && one.low < y + tall);
    const [oc, or] = [cellOf(x), cellOf(z)]; const own = this.ground(oc, or);
    /* A cube that comes up under somebody takes them along. But whoever ran into something high in one leap is put back before it. */ if (own > y + STAIR) { if (own < y + 3 * STAIR) return null; let near: readonly [number, number, number] | null = null; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { if (wall(oc + i, or + j)) continue; const [nx, nz] = [clamp(x, (oc + i) * CELL + 0.1, (oc + i + 1) * CELL - 0.1), clamp(z, (or + j) * CELL + 0.1, (or + j + 1) * CELL - 0.1)]; const far = Math.hypot(nx - x, nz - z); if (!near || far < near[2]) near = [nx, nz, far]; } if (!near) return null; const [nx, nz, far] = near as readonly [number, number, number]; return { x: nx, z: nz, from: [(nx - x) / (far || 1), (nz - z) / (far || 1)] }; }
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const [dx, dz] = [x - clamp(x, c * CELL, (c + 1) * CELL), z - clamp(z, r * CELL, (r + 1) * CELL)]; const far = Math.hypot(dx, dz); if (far >= room || far < 1e-4 || !wall(c, r)) continue; const push = room - far; if (!best || push > best[2]) best = [dx / far, dz / far, push]; }
    return best ? { x: x + best[0] * best[2], z: z + best[1] * best[2], from: [best[0], best[1]] } : null;
  }
  /** Whether something small is in one of them there. */
  inside(x: number, y: number, z: number): boolean { const [c, r] = [cellOf(x), cellOf(z)]; return y < this.ground(c, r) || this.slabsAt(c, r).some((one) => y < one.high && y > one.low); }
  /** Where somebody who looks along a way from an eye meets the floor: how far that is, which cube it is, and whether it is its upper side. */
  seen(eye: V3, way: V3, most: number): { x: number; y: number; z: number; far: number; c: number; r: number; upper: boolean } | null {
    let [c, r] = [cellOf(eye[0]), cellOf(eye[2])]; const [sc, sr] = [way[0] < 0 ? -1 : 1, way[2] < 0 ? -1 : 1]; const [ix, iz] = [Math.abs(way[0]) < 1e-9 ? 1e9 : 1 / way[0], Math.abs(way[2]) < 1e-9 ? 1e9 : 1 / way[2]]; let from = 0;
    for (let n = 0; n < 1200 && from < most; n++) {
      const [tx, tz] = [((c + (sc > 0 ? 1 : 0)) * CELL - eye[0]) * ix, ((r + (sr > 0 ? 1 : 0)) * CELL - eye[2]) * iz]; const to = Math.min(tx, tz, most); const [ya, yb] = [eye[1] + way[1] * from, eye[1] + way[1] * to]; let found: [number, boolean] | null = null;
      const meets = (high: number, low: number) => { if (ya <= high && ya >= low) { if (n && (!found || from < found[0])) found = [from, false]; } else if (ya > high && yb <= high) { const far = (high - eye[1]) / way[1]; if (!found || far < found[0]) found = [far, true]; } else if (ya < low && yb >= low) { const far = (low - eye[1]) / way[1]; if (!found || far < found[0]) found = [far, false]; } };
      meets(this.ground(c, r), -1e9); for (const one of this.slabsAt(c, r)) meets(one.high, one.low); if (found) { const [far, upper] = found as [number, boolean]; return { x: eye[0] + way[0] * far, y: eye[1] + way[1] * far, z: eye[2] + way[2] * far, far, c, r, upper }; }
      from = to; if (tx < tz) c += sc; else r += sr;
    } return null;
  }
  /** How much of the way from one place to another is free: for an eye that stands behind somebody. */
  clear(a: V3, b: V3): number { const way = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const; const far = Math.hypot(...way); if (far < 1) return 1; const found = this.seen(a, [way[0] / far, way[1] / far, way[2] / far], far + 6); return found ? clamp((found.far - 7) / far, 0.02, 1) : 1; }

  private people: readonly One[] = [];
  /** What the places show besides their cubes, round whoever looks. */
  shown(now: Moment, [x, z]: readonly [number, number], into: Shown = { stones: [], threads: [], loose: [], lamps: [] }): Shown { for (const one of this.spots) if (Math.hypot((one.c + 0.5) * CELL - x, (one.r + 0.5) * CELL - z) < one.round * CELL + 1100) one.shows?.({ ...now, people: this.people }, into); return into; }
  /** The cubes of a square that are not simply floor: those that are higher or lower, and those beside which it goes down. */
  private listed(k: number): Int32Array {
    if (!this.stale[k]) return this.lists[k]; this.stale[k] = 0; const out: number[] = []; const { data, own } = this; const [a, b] = [(k % BLOCKS) * BLOCK, Math.floor(k / BLOCKS) * BLOCK]; let [low, high] = [0, 0];
    for (let r = b; r < b + BLOCK; r++) for (let c = a; c < a + BLOCK; c++) { const i = r * KEPT + c; const h = data[i * 2]; const down = (j: number) => data[j * 2] < h - 0.01; if (h !== 0 || down(r * KEPT + ((c + 1) & LAST)) || down(r * KEPT + ((c + LAST) & LAST)) || down(((r + 1) & LAST) * KEPT + c) || down(((r + LAST) & LAST) * KEPT + c)) { out.push(own[i * 2], own[i * 2 + 1], this.cuts[i]); low = Math.min(low, h); high = Math.max(high, h); } }
    this.tops[k * 2] = low; this.tops[k * 2 + 1] = high; const made = Int32Array.from(out); this.lists[k] = made; return made;
  }
  /** Everything that is not simply floor and may be seen: `sees` says so for a round of the world. Five numbers for each cube: which it is, from where to where it reaches, or that it lies on the floor, and of what it is. `more` stands on it: that is what Lubo draws out. */
  gather(into: { data: Float32Array }, sees: (x: number, y: number, z: number, round: number) => boolean, more: readonly Slab[] = []): number {
    let n = 0; const room = (many: number) => { if ((n + many) * 5 <= into.data.length) return; const next = new Float32Array(Math.max((n + many) * 5, into.data.length * 2)); next.set(into.data); into.data = next; }; const half = (BLOCK * CELL) / 2;
    for (let k = 0; k < BLOCKS * BLOCKS; k++) { const list = this.listed(k); if (!list.length) continue; const [low, high] = [this.tops[k * 2], this.tops[k * 2 + 1]]; const [x, z] = [Math.floor(list[0] / BLOCK) * BLOCK * CELL + half, Math.floor(list[1] / BLOCK) * BLOCK * CELL + half]; if (!sees(x, (low + high) / 2, z, Math.hypot(half * 1.42, (high - low) / 2 + CELL))) continue; room(list.length / 3); const { data } = into; for (let i = 0; i < list.length; i += 3) { const j = n * 5; data[j] = list[i]; data[j + 1] = list[i + 1]; data[j + 2] = 1e9; data[j + 3] = 0; data[j + 4] = list[i + 2]; n += 1; } }
    room(this.hanging.length + more.length); for (const [all, how] of [[this.hanging, 0], [more, 2]] as const) for (const one of all) { if (one.high - one.low < 0.05 || !sees((one.c + 0.5) * CELL, (one.low + one.high) / 2, (one.r + 0.5) * CELL, CELL + (one.high - one.low) / 2)) continue; into.data.set([one.c, one.r, one.low, one.high, how], n * 5); n += 1; } return n;
  }
}

/** The same clock for everybody, in seconds. It begins anew every other day, so that three bytes are enough to say it. */
export const ROUNDS = 2 ** 24 / 100;
export class Clock {
  /** How far it is ahead of the one of this machine. */ private off = 0; private readonly now: () => number;
  constructor(now: () => number = () => Date.now() / 1000) { this.now = now; }
  get time(): number { const t = (this.now() + this.off) % ROUNDS; return t < 0 ? t + ROUNDS : t; }
  /** Somebody whose clock counts for all says what time it is. A little at a time nobody notices. */
  hear(time: number, dt = 1) { let d = time - this.time; if (d > ROUNDS / 2) d -= ROUNDS; else if (d < -ROUNDS / 2) d += ROUNDS; this.off += Math.abs(d) > 3 ? d : d * mix(0.02, 0.2, clamp(dt)); }
}
export { NOBODY };
