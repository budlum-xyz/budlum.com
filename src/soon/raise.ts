/**
 * What Lubo draws out of the floor. He takes hold of a cube and pulls, and it
 * comes up with more of its kind under it: whatever he draws out is a pile of
 * the brand's cubes, one on the other. It is as wide as one cube of the floor
 * and as high as he held it, never higher than two leaps lead. One can
 * stand on it, hide behind it, and nothing flies through it. After a minute it
 * goes back to where it came from.
 */
import { REACHES } from './gait.ts';
import { clamp, type V3 } from './math.ts';
import { CELL } from './plan.ts';
import { STAIR, type Slab } from './relief.ts';
import { MOST_RAISED, type Raised } from './state.ts';
import { curve } from './time.ts';

/** How long one stands, how long it takes to go back, how high it is at the least, and how fast it comes up while it is held. */
export const STANDS = 60; const SINKS = 1.4; export const LEAST = 14; export const PULLS = 46; const COMES = 0.34;
type Post = { c: number; r: number; whose: string; /** When it was drawn out, and how high it is to be. */ at: number; high: number; /** How high it is now. */ now: number; v: number };
const key = (c: number, r: number) => `${c} ${r}`;
export class Raisings {
  /** How high the floor lies there of itself: what he draws out stands on that. */ ground: (c: number, r: number) => number = () => 0;
  private readonly posts = new Map<string, Post>(); /** Whether one came up just now, and where: for what goes with it. */ fresh: Post[] = [];
  get size() { return this.posts.size; }
  get list(): readonly Post[] { return [...this.posts.values()]; }
  /** Draw one out, or further out. */
  draw(t: number, c: number, r: number, high: number, whose = '', ago = 0) {
    const goal = clamp(high, 0, REACHES); const had = this.posts.get(key(c, r)); if (had && t - had.at < STANDS) { if (had.whose !== whose && goal <= had.high) return; /* Whoever draws it further out says so from then on. */ if (goal > had.high + 0.1) { had.high = goal; had.whose = whose; } if (had.whose === whose && Math.abs(t - ago - had.at) > 0.6 && ago) had.at = t - ago; return; }
    const own = this.list.filter((one) => one.whose === whose && t - one.at < STANDS).sort((a, b) => a.at - b.at); if (own.length >= MOST_RAISED) own[0].at = Math.min(own[0].at, t - STANDS); const post: Post = { c, r, whose, at: t - ago, high: goal, now: had?.now ?? 0, v: 0 }; this.posts.set(key(c, r), post); this.fresh.push(post);
  }
  /** How far out one is now, or nothing. */
  top(c: number, r: number): number { return this.posts.get(key(c, r))?.now ?? 0; }
  /** What is to be said of this user's own. */
  told(t: number, whose = ''): Raised[] { return this.list.filter((one) => one.whose === whose && t - one.at < STANDS).map(({ c, r, high, at }) => ({ c, r, high, ago: t - at })); }
  /** Whoever drew them is gone, and they go as well. */
  left(t: number, whose: string) { for (const one of this.posts.values()) if (one.whose === whose) one.at = Math.min(one.at, t - STANDS); }
  step(t: number, dt: number) {
    for (const [name, one] of this.posts) { const late = t - one.at - STANDS; if (late >= SINKS) { this.posts.delete(name); continue; } if (late > 0) { one.now = Math.min(one.now, one.high * (1 - curve('i', late / SINKS))); continue; } /* It comes with a jerk, and rests a little too high for a moment. */ let left = dt; while (left > 1e-5) { const h = Math.min(left, 0.008); one.v += ((one.high - one.now) * 210 - one.v * 21) * h; one.now = Math.max(0, one.now + one.v * h); left -= h; } if (t - one.at > COMES * 3 && Math.abs(one.high - one.now) < 0.02) { one.now = one.high; one.v = 0; } }
  }
  private near(x: number, z: number, room: number, see: (one: Post, dx: number, dz: number) => void) {
    if (!this.posts.size) return; const [c0, c1, r0, r1] = [Math.floor((x - room) / CELL), Math.floor((x + room) / CELL), Math.floor((z - room) / CELL), Math.floor((z + room) / CELL)];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const one = this.posts.get(key(c, r)); if (!one || one.now < 0.05) continue; see(one, x - clamp(x, c * CELL, (c + 1) * CELL), z - clamp(z, r * CELL, (r + 1) * CELL)); }
  }
  private high(one: Post) { return this.ground(one.c, one.r) + one.now; }
  /** How high the highest of them is that somebody there, whose feet are at `y`, can stand on; far below everything where there is none. */
  floor(x: number, z: number, y: number, room = 3.4): number { let high = -1e9; this.near(x, z, room, (one, dx, dz) => { const top = this.high(one); if (top > high && top <= y + STAIR && Math.hypot(dx, dz) < room) high = top; }); return high; }
  /** What there is to be seen of them. */
  get slabs(): Slab[] { return this.list.filter((one) => one.now > 0.05).map((one) => { const low = this.ground(one.c, one.r); return { c: one.c, r: one.r, low, high: low + one.now }; }); }
  /** Somebody as wide as `room` whose feet are at `y`: how far they are pushed out, and from where. */
  hit(x: number, z: number, y: number, room: number): { x: number; z: number; from: readonly [number, number] } | null {
    let best: [number, number, number] | null = null; this.near(x, z, room, (one, dx, dz) => { if (this.high(one) <= y + STAIR) return; const far = Math.hypot(dx, dz); if (far >= room) return; let [nx, nz, push] = [dx / (far || 1), dz / (far || 1), room - far]; if (far < 1e-4) { const [ox, oz] = [x - (one.c + 0.5) * CELL, z - (one.r + 0.5) * CELL]; /* From inside to whichever side is the nearest. */ [nx, nz, push] = Math.abs(ox) > Math.abs(oz) ? [Math.sign(ox), 0, room + CELL / 2 - Math.abs(ox)] : [0, oz < 0 ? -1 : 1, room + CELL / 2 - Math.abs(oz)]; } if (!best || push > best[2]) best = [nx, nz, push]; });
    if (!best) return null; const [nx, nz, push] = best as [number, number, number]; return { x: x + nx * push, z: z + nz * push, from: [nx, nz] };
  }
  /** Whether something small is in one of them there. */
  inside(x: number, y: number, z: number): boolean { const [c, r] = [Math.floor(x / CELL), Math.floor(z / CELL)]; const now = this.top(c, r); return now > 0 && y < this.ground(c, r) + now; }
  /** Which of them somebody looks at, along a way from an eye; and how far that is. */
  seen(eye: V3, way: V3, most: number): { c: number; r: number; far: number } | null { if (!this.posts.size) return null; let best: { c: number; r: number; far: number } | null = null; for (const one of this.posts.values()) { if (one.now < 1) continue; const low = [one.c * CELL, this.ground(one.c, one.r), one.r * CELL]; const high = [low[0] + CELL, low[1] + one.now, low[2] + CELL]; let [a, b] = [0, most]; for (let k = 0; k < 3; k++) { const d = Math.abs(way[k]) < 1e-9 ? 1e-9 : way[k]; const [p, q] = [(low[k] - eye[k]) / d, (high[k] - eye[k]) / d]; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } if (a < b && a < (best?.far ?? most)) best = { c: one.c, r: one.r, far: a }; } return best; }
}
