/**
 * What Lubo draws out of the floor. He takes hold of a cube and pulls, and it
 * comes up with whatever is under it: its upper side is the cube it was, and
 * the rest is cubes as well, all the way down, which no other part of the ground
 * is. It is as wide as one cube of the floor and as high as he held it over
 * where it was, never higher than two leaps lead. One can stand on it, hide
 * behind it, and nothing flies through it. After a minute it goes back to where
 * it came from.
 */
import { REACHES } from './gait.ts';
import { clamp } from './math.ts';
import { MOST_RAISED, type Raised } from './state.ts';
import { curve } from './time.ts';

/** How long one stands, how long it takes to go back, how high it is at the least, and how fast it comes up while it is held. */
export const STANDS = 60; const SINKS = 1.4; export const LEAST = 14; export const PULLS = 46; const COMES = 0.34;
type Post = { c: number; r: number; whose: string; /** When it was drawn out, and how high it is to be. */ at: number; high: number; /** How high it is now. */ now: number; v: number };
const key = (c: number, r: number) => (r + 1048576) * 2097152 + c + 1048576;
export class Raisings {
  private readonly posts = new Map<number, Post>(); /** Whether one came up just now, and where: for what goes with it. */ fresh: Post[] = [];
  get size() { return this.posts.size; }
  get list(): readonly Post[] { return [...this.posts.values()]; }
  /** Draw one out, or further out. */
  draw(t: number, c: number, r: number, high: number, whose = '', ago = 0) {
    const goal = clamp(high, 0, REACHES); const had = this.posts.get(key(c, r)); if (had && t - had.at < STANDS) { if (had.whose !== whose && goal <= had.high) return; /* Whoever draws it further out says so from then on. */ if (goal > had.high + 0.1) { had.high = goal; had.whose = whose; } if (had.whose === whose && Math.abs(t - ago - had.at) > 0.6 && ago) had.at = t - ago; return; }
    const own = this.list.filter((one) => one.whose === whose && t - one.at < STANDS).sort((a, b) => a.at - b.at); if (own.length >= MOST_RAISED) own[0].at = Math.min(own[0].at, t - STANDS); const post: Post = { c, r, whose, at: t - ago, high: goal, now: had?.now ?? 0, v: 0 }; this.posts.set(key(c, r), post); this.fresh.push(post);
  }
  /** How far out one is now, or nothing. */
  top(c: number, r: number): number { return this.posts.size ? this.posts.get(key(c, r))?.now ?? 0 : 0; }
  /** Whether there is one among so many cubes each way from the one at the corner. */
  any(c: number, r: number, size: number): boolean { for (const one of this.posts.values()) if (one.c >= c - 1 && one.r >= r - 1 && one.c <= c + size && one.r <= r + size) return true; return false; }
  /** What is to be said of this user's own. */
  told(t: number, whose = ''): Raised[] { return this.list.filter((one) => one.whose === whose && t - one.at < STANDS).map(({ c, r, high, at }) => ({ c, r, high, ago: t - at })); }
  /** Whoever drew them is gone, and they go as well. */
  left(t: number, whose: string) { for (const one of this.posts.values()) if (one.whose === whose) one.at = Math.min(one.at, t - STANDS); }
  step(t: number, dt: number) {
    for (const [name, one] of this.posts) { const late = t - one.at - STANDS; if (late >= SINKS) { this.posts.delete(name); continue; } if (late > 0) { one.now = Math.min(one.now, one.high * (1 - curve('i', late / SINKS))); continue; } /* It comes with a jerk, and rests a little too high for a moment. */ let left = dt; while (left > 1e-5) { const h = Math.min(left, 0.008); one.v += ((one.high - one.now) * 210 - one.v * 21) * h; one.now = Math.max(0, one.now + one.v * h); left -= h; } if (t - one.at > COMES * 3 && Math.abs(one.high - one.now) < 0.02) { one.now = one.high; one.v = 0; } }
  }
}
