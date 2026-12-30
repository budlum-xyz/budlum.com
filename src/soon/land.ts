/**
 * The ground. It is made of the cubes of the site, and each of them is a word
 * that somebody gave: it can rise, sink, and leave its place, and what is seen
 * under it then is soil, under that stone, and under that light. Where nothing
 * is the matter it lies flat, and most of it does. How high a cube is follows
 * from where it is, from the clock everybody has in common, and from what
 * somebody woke there: so it is as high on every page, and whoever comes later
 * finds it as it is.
 *
 * Nothing here paints. It says how high the ground is, who can stand on it,
 * where it does not let somebody through, and which cubes are to be painted.
 */
import type { Stir } from './light.ts';
import { clamp, type V3 } from './math.ts';
import { CELL } from './plan.ts';
import type { Raisings } from './raise.ts';

/** What a cube shows on its upper side: itself, the soil, the stone, the grass of the land, or the light under all of it. And one that Lubo has drawn out is a cube all the way down: by that one knows his from those that moved by themselves. */
export const COVER = { cube: 0, soil: 1, stone: 2, grass: 3, light: 4, drawn: 5 } as const; export type Cover = (typeof COVER)[keyof typeof COVER];
/** One cube of the ground, as it is now. How far it is open and in flower as in a garden, less than nothing for as it would be by itself; and how much light comes out of it. */
export type Cell = { high: number; cover: Cover; open: number; flower: number; kind: number; glow: number };
/** Part of the ground that has a rule of its own. */
export interface Province {
  readonly x: number; readonly z: number; /** No cube further from its middle than this follows it. */ readonly reach: number; /** As high as anything of it ever is, and as low. */ readonly peak: number; readonly pit: number;
  /** One cube of it, `far` from its middle: `w` is the time everybody has. It changes what is in `out`, and nothing else. */ cell(c: number, r: number, x: number, z: number, far: number, w: number, out: Cell): void;
  /** Whether all of it lies as flat as the rest of the ground now, so that nobody has to ask for every cube. */ flat?(w: number): boolean;
}

/** So many cubes make one piece of ground, and so many of those lie each way round somebody whose cubes are seen one by one. */
export const PIECE = 8; const PIECES = 9; /** So many cubes each way are kept in mind. */ const KEPT = 192; const KEPT2 = KEPT * KEPT;
/** So far over their feet somebody gets onto something without a leap. */ export const STEP = 5;
/** Nothing that somebody can stand on goes up or down faster than this, whatever is heard and however late: it carries whoever is on it, and never comes over them. */ export const HURRY = 84;
/** The shadow of something as high as this is as long as a cube is wide. */ const SHADES = CELL / 0.6; const SHADED = 7;
/** How far the ground goes on. */ const FAR = 3400; /** No wall that somebody built is higher than this. */ const WALLS = 44;
/** So many numbers are said of each piece that is painted. */ export const TOLD = 14;
/** What somebody weighs who stands there: a cube gives a little under them, and those beside it hear of it. */
export type Weight = { x: number; z: number; hard: number };

const cell = (): Cell => ({ high: 0, cover: 0, open: -1, flower: -1, kind: -1, glow: 0 });
const inKept = (c: number, r: number) => (((r % KEPT) + KEPT) % KEPT) * KEPT + (((c % KEPT) + KEPT) % KEPT);

export class Land {
  /** What the clock says that everybody has in common, in seconds. */ w = 0; readonly provinces: Province[] = []; private near: Province[] = []; private readonly stir: Stir | null; /** Who stands where. */ readonly weights: Weight[] = []; /** What somebody has drawn out of it. */ raised: Raisings | null = null;
  /** How high each cube is that somebody asked for, when that was, and which one it is: far more of them have a place here than are ever seen at once. */ private readonly high = new Float32Array(KEPT2); private readonly when = new Float64Array(KEPT2).fill(-1e9); private readonly whose = new Int32Array(KEPT2 * 2).fill(0x7fffffff); t = -1; private past = 0; private count = 0; private readonly asked = new Int32Array(KEPT2); private readonly out = new Float32Array(KEPT2); private readonly one = cell();
  /** What is painted: for each piece its first cube, how wide and how long it is, how high the four beside it are, how high it is itself, how high the shadow over it, what is on it, and how much of it. */ data = new Float32Array(TOLD * 1024); /** How many of them there are, and how many of those are cubes that have sides. */ many = 0; cubes = 0;
  constructor(stir: Stir | null = null) { this.stir = stir; }
  /** A new picture: `t` is the time of this page, `w` that of everybody. */
  begin(t: number, w: number, x: number, z: number) { this.past = Math.max(1e-3, t - this.t); this.t = t; this.w = w; this.count += 1; this.near = this.provinces.filter((one) => Math.hypot(one.x - x, one.z - z) < one.reach + 620); }
  /** What is under a cube right now, as its rule has it. */
  private rule(c: number, r: number, out: Cell): Cell {
    const [x, z] = [(c + 0.5) * CELL, (r + 0.5) * CELL]; out.high = 0; out.cover = 0; out.open = -1; out.flower = -1; out.kind = -1; out.glow = 0; for (const one of this.near) { const far = Math.hypot(x - one.x, z - one.z); if (far < one.reach) one.cell(c, r, x, z, far, this.w, out); }
    if (out.high > -30) { if (this.stir) out.high += this.stir.heave(x, z); for (const { x: wx, z: wz, hard } of this.weights) { const d = Math.hypot(x - wx, z - wz); if (d < CELL * 2.4) out.high -= hard * (1 - d / (CELL * 2.4)) ** 2; } } const gone = this.raised?.gone(c, r) ?? 0; if (gone > 0) { out.high -= this.raised!.deep * gone; if (out.cover === COVER.cube) out.cover = COVER.soil; out.flower = 0; out.open = 0; } return out;
  }
  /** It never leaps: what is heard of late is caught up with as fast as somebody can stand on it. */
  private keep(c: number, r: number, goal: number): number { const i = inKept(c, r); if (this.asked[i] === this.count && this.whose[i * 2] === c && this.whose[i * 2 + 1] === r) return this.high[i] + this.out[i]; const known = this.whose[i * 2] === c && this.whose[i * 2 + 1] === r && this.t - this.when[i] < 0.3; const most = HURRY * Math.max(this.past, this.t - this.when[i]); const now = known ? this.high[i] + clamp(goal - this.high[i], -most, most) : goal; this.high[i] = now; this.out[i] = this.raised?.top(c, r) ?? 0; this.when[i] = this.t; this.whose[i * 2] = c; this.whose[i * 2 + 1] = r; this.asked[i] = this.count; return now + this.out[i]; }
  /** How high a cube is. */
  top(c: number, r: number): number { const i = inKept(c, r); if (this.asked[i] === this.count && this.whose[i * 2] === c && this.whose[i * 2 + 1] === r) return this.high[i] + this.out[i]; return this.keep(c, r, this.rule(c, r, this.one).high); }
  /** The same without what somebody has built on it. */
  low(c: number, r: number): number { const i = inKept(c, r); this.top(c, r); return this.high[i]; }
  /** Whether the floor is there as it was laid: a cube, and not what is under one. */
  whole(c: number, r: number): boolean { return this.rule(c, r, this.lit).cover === COVER.cube; }
  /** And how high the ground is at a place. */
  at(x: number, z: number): number { return this.top(Math.floor(x / CELL), Math.floor(z / CELL)); }

  /** How much of a way is free of it, from its beginning. */
  free(a: V3, b: V3): number { for (let k = 2; k <= 16; k++) { const u = k / 16; if (a[1] + (b[1] - a[1]) * u < this.at(a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u) + 2) return Math.max(0.12, (k - 1.2) / 16); } return 1; }
  /** Whether something small is in it there. */
  inside(x: number, y: number, z: number): boolean { return y < this.at(x, z); }
  /** Whether it is as good as level round a place. */
  level(x: number, z: number, room: number, off = 0.7): boolean { let [low, high] = [1e9, -1e9]; this.round(x, z, room, (top) => { low = Math.min(low, top); high = Math.max(high, top); }); return high - low < off; }
  private round(x: number, z: number, room: number, see: (high: number, dx: number, dz: number, c: number, r: number) => void) { const [c0, c1, r0, r1] = [Math.floor((x - room) / CELL), Math.floor((x + room) / CELL), Math.floor((z - room) / CELL), Math.floor((z + room) / CELL)]; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) see(this.top(c, r), x - clamp(x, c * CELL, (c + 1) * CELL), z - clamp(z, r * CELL, (r + 1) * CELL), c, r); }
  /** How high the ground is for somebody there whose feet are at `y`: the highest cube they can stand on. */
  floor(x: number, z: number, y: number, room = 3.4): number { let high = -1e9; let least = 1e9; this.round(x, z, room, (top, dx, dz) => { if (Math.hypot(dx, dz) >= room) return; least = Math.min(least, top); if (top <= y + STEP && top > high) high = top; }); return high > -1e8 ? high : least < 1e8 ? least : this.at(x, z); }
  /** Somebody as wide as `room` whose feet are at `y`: how far they are pushed out of what is higher than they can step, and from where. */
  hit(x: number, z: number, y: number, room: number): { x: number; z: number; from: readonly [number, number] } | null {
    let best: [number, number, number] | null = null; this.round(x, z, room, (top, dx, dz, c, r) => { if (top <= y + STEP) return; const far = Math.hypot(dx, dz); if (far >= room) return; let [nx, nz, push] = [dx / (far || 1), dz / (far || 1), room - far]; if (far < 1e-4) { const [ox, oz] = [x - (c + 0.5) * CELL, z - (r + 0.5) * CELL]; [nx, nz, push] = Math.abs(ox) > Math.abs(oz) ? [Math.sign(ox), 0, room + CELL / 2 - Math.abs(ox)] : [0, oz < 0 ? -1 : 1, room + CELL / 2 - Math.abs(oz)]; } if (!best || push > best[2]) best = [nx, nz, push]; });
    if (!best) return null; const [nx, nz, push] = best as [number, number, number]; return { x: x + nx * push, z: z + nz * push, from: [nx, nz] };
  }
  /** Where somebody who looks along a way from an eye sees the ground: how far that is, and which cube it is. */
  seen(eye: V3, way: V3, most: number, bare = false): { far: number; c: number; r: number; at: V3 } | null {
    let [c, r] = [Math.floor(eye[0] / CELL), Math.floor(eye[2] / CELL)]; const [sc, sr] = [way[0] < 0 ? -1 : 1, way[2] < 0 ? -1 : 1]; const next = (k: 0 | 2, i: number, s: number) => (Math.abs(way[k]) < 1e-9 ? Infinity : ((i + (s > 0 ? 1 : 0)) * CELL - eye[k]) / way[k]); let from = 0;
    /* Over what is far below them they go at once. */ const roof = Math.max(!bare && this.raised?.size ? WALLS : 4, ...this.near.map((one) => one.peak)) + 4; if (eye[1] > roof) { if (way[1] >= 0) return null; from = (roof - eye[1]) / way[1]; if (from > most) return null; [c, r] = [Math.floor((eye[0] + way[0] * from) / CELL), Math.floor((eye[2] + way[2] * from) / CELL)]; }
    for (let i = 0; i < 700 && from < most; i++) { const [tx, tz] = [next(0, c, sc), next(2, r, sr)]; const to = Math.min(tx, tz, most); const top = bare ? this.low(c, r) : this.top(c, r); const low = eye[1] + way[1] * to; if (low <= top) { const far = eye[1] + way[1] * from <= top ? from : (top - eye[1]) / way[1]; return { far, c, r, at: [eye[0] + way[0] * far, top, eye[2] + way[2] * far] }; } if (to >= most) return null; from = to; if (tx < tz) c += sc; else r += sr; } return null;
  }

  private put(c: number, r: number, wide: number, long: number, sides: readonly [number, number, number, number], high: number, dark: number, one: Cell | null) { const at = this.many * TOLD; if (at + TOLD > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; } const d = this.data; d[at] = c; d[at + 1] = r; d[at + 2] = wide; d[at + 3] = long; d[at + 4] = sides[0]; d[at + 5] = sides[1]; d[at + 6] = sides[2]; d[at + 7] = sides[3]; d[at + 8] = high; d[at + 9] = dark; d[at + 10] = one ? one.cover : 0; d[at + 11] = one ? one.open : -1; d[at + 12] = one ? one.flower + (one.kind < 0 ? 0 : 2 * (one.kind + 1)) : -1; d[at + 13] = one ? one.glow : 0; this.many += 1; }
  private alive(c0: number, r0: number, size: number): boolean {
    const [x, z] = [(c0 + size / 2) * CELL, (r0 + size / 2) * CELL]; const half = (size * CELL) / 2; for (const one of this.near) if (!one.flat?.(this.w)) { const [dx, dz] = [Math.max(0, Math.abs(x - one.x) - half), Math.max(0, Math.abs(z - one.z) - half)]; if (dx * dx + dz * dz < (one.reach + CELL) ** 2) return true; }
    if (this.stir?.moves(x, z, half * 1.42) || this.raised?.any(c0, r0, size)) return true; for (const one of this.weights) if (Math.abs(one.x - x) < half + CELL * 3 && Math.abs(one.z - z) < half + CELL * 3) return true; return false;
  }
  /** What is to be painted for somebody who sees what `sees` says: every cube by itself where the ground is not flat, and where it is as few pieces as there can be. Those that have sides come first. */
  gather(x: number, z: number, sees: (x: number, y: number, z: number, r: number) => boolean) {
    this.many = 0; const [pc, pr] = [Math.floor(x / CELL / PIECE), Math.floor(z / CELL / PIECE)]; const flat: [number, number][] = []; const half = (PIECE * CELL) / 2; const [c0, c1, r0, r1] = [(pc - PIECES) * PIECE, (pc + PIECES + 1) * PIECE, (pr - PIECES) * PIECE, (pr + PIECES + 1) * PIECE]; const own = this.one; const lit = this.lit;
    for (let j = pr - PIECES; j <= pr + PIECES; j++) for (let i = pc - PIECES; i <= pc + PIECES; i++) {
      const [mx, mz] = [(i + 0.5) * PIECE * CELL, (j + 0.5) * PIECE * CELL]; const alive = this.alive(i * PIECE, j * PIECE, PIECE); if (!alive) { if (sees(mx, 0, mz, half * 1.42)) flat.push([i * PIECE, j * PIECE]); continue; }
      const [low, high] = this.bounds(mx, mz, half, i * PIECE, j * PIECE); if (!sees(mx, (low + high) / 2, mz, half * 1.42 + (high - low) / 2)) continue;
      for (let r = j * PIECE; r < (j + 1) * PIECE; r++) for (let c = i * PIECE; c < (i + 1) * PIECE; c++) { this.rule(c, r, own); Object.assign(lit, own); this.keep(c, r, lit.high); let dark = this.top(c, r + 1); for (let k = 2; k <= SHADED; k++) dark = Math.max(dark, this.top(c, r + k) - (k - 1) * SHADES); this.put(c, r, 1, 1, [this.low(c - 1, r), this.low(c + 1, r), this.low(c, r - 1), this.low(c, r + 1)], this.high[inKept(c, r)], dark, lit); }
    }
    this.cubes = this.many; const level = [0, 0, 0, 0] as const; for (const [c, r] of flat) this.put(c, r, PIECE, PIECE, level, 0, -99, null); const most = Math.ceil(FAR / CELL); const [mc, mr] = [pc * PIECE, pr * PIECE];
    for (const [c, r, wide, long] of [[mc - most, mr - most, most * 2, r0 - mr + most], [mc - most, r1, most * 2, mr + most - r1], [mc - most, r0, c0 - mc + most, r1 - r0], [c1, r0, mc + most - c1, r1 - r0]]) this.put(c, r, wide, long, level, 0, -99, null);
  }
  private readonly lit = cell();
  private bounds(x: number, z: number, half: number, c0: number, r0: number): [number, number] { let [low, high] = [-3, this.raised?.any(c0, r0, PIECE) ? WALLS : 4]; for (const one of this.near) if (Math.abs(one.x - x) < one.reach + half && Math.abs(one.z - z) < one.reach + half) { low = Math.min(low, one.pit); high = Math.max(high, one.peak); } return [low, high]; }
}
