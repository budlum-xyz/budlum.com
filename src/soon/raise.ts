/**
 * What Lubo builds. Wherever his hand goes over the floor its cubes get up: one
 * after another they leave the places where they lay, turn over in the air, and
 * sit down on each other, until a wall stands there, and every block of it is
 * one of the floor's. Where they lay there is soil as long as the wall stands.
 * Under somebody, or under a flower, they come up from below instead, and carry
 * them. A wall is never higher than two leaps lead. Nothing flies through it,
 * one can stand on it, and after a minute every block goes back to where it
 * came from.
 */
import { EVEN, MADE, both, spun, type Blocks, type Turn } from './blocks.ts';
import { REACHES } from './gait.ts';
import { clamp, noted, smooth } from './math.ts';
import { CELL } from './plan.ts';
import { MOST_RAISED, type Raised } from './state.ts';

/** How long one stands. */ export const STANDS = 60;
/** So many blocks a wall is high at the least where somebody goes over the floor, and so many at the most. */ export const LOW = 3; export const TALL = Math.floor(REACHES / CELL);
/** One course after another: so long after the one before it. */ export const COURSE = 0.085;
/** How long a block is in the air, how long one takes from below, and how long until it has settled. */ const FLIES = 0.4; const COMES = 0.26; const SITS = 0.2; /** So long it stirs in the floor before it leaves it. */ const STIRS = 0.07;
/** So far from a wall its blocks are taken at the most, in cubes. */ const ROUND = 5; /** How deep the soil lies where one was. */ const DEEP = 1.6;
/** One block: when it was called; from which cube of the floor it came, or from below; and when it goes back. */
type Block = { at: number; from: readonly [c: number, r: number] | null; dice: number; kind: number; /** When it goes, once that is known. */ goes: number };
type Post = { c: number; r: number; whose: string; /** When it was begun, and how many blocks it is to have. */ at: number; many: number; /** From below to above. */ blocks: Block[]; /** How high it is now. */ now: number; /** It goes down as a whole, because somebody is on it. */ sinks: number };
const key = (c: number, r: number) => (r + 1048576) * 2097152 + c + 1048576;
/** The cubes round one, the nearest first. */
const NEAR: readonly (readonly [number, number])[] = Array.from({ length: (2 * ROUND + 1) ** 2 }, (_, i) => [(i % (2 * ROUND + 1)) - ROUND, Math.floor(i / (2 * ROUND + 1)) - ROUND] as const).filter(([c, r]) => Math.hypot(c, r) > 1.5 && Math.hypot(c, r) <= ROUND + 0.3).sort((a, b) => Math.hypot(...a) + noted(a[0], a[1], 5) * 1.4 - Math.hypot(...b) - noted(b[0], b[1], 5) * 1.4);
/** Every cube from one to another, each beside the one before it, so that a wall has no gap. */
export function lined(from: readonly [number, number], to: readonly [number, number]): [number, number][] { let [c, r] = from; const out: [number, number][] = [[c, r]]; const [dc, dr] = [Math.abs(to[0] - c), Math.abs(to[1] - r)]; const [sc, sr] = [Math.sign(to[0] - c), Math.sign(to[1] - r)]; for (let i = 0, off = dc - dr; i < dc + dr && i < 400; i++) { if (off > 0 || (off === 0 && dc >= dr)) { c += sc; off -= 2 * dr; } else { r += sr; off += 2 * dc; } out.push([c, r]); } return out; }
/** How far a block that comes from below is out. */
const out = (late: number) => { const u = clamp(late / COMES); return u * u * (3 - 2 * u); };

export class Raisings {
  private readonly posts = new Map<number, Post>(); /** The places whose cube is in a wall now: since when, and until when. */ private readonly lent = new Map<number, { at: number; until: number }>(); /** What came to its place just now, and where: for what goes with it. */ fresh: { c: number; r: number; first: boolean }[] = []; private now = 0;
  /** Whether somebody or something stands on a cube, and is carried. */ carries: (c: number, r: number) => boolean = () => false; /** Whether a cube of the floor is there that can be taken. */ lends: (c: number, r: number, to: readonly [number, number]) => boolean = () => true;
  get size() { return this.posts.size; }
  get list(): readonly Post[] { return [...this.posts.values()]; }
  clear() { this.posts.clear(); this.lent.clear(); this.fresh = []; }
  /** How many blocks stand at a place, or are on their way there. */
  many(c: number, r: number): number { return this.posts.get(key(c, r))?.many ?? 0; }
  private call(post: Post, at: number) {
    const i = post.blocks.length; const dice = noted(post.c * 7 + i, post.r * 5 - i, 61); const luck = noted(post.c * 3 + i, post.r + i * 11, 62); const kind = luck < 0.17 ? 3 : luck < 0.4 ? 0 : luck < 0.47 ? 2 : 1; let from: Block['from'] = null;
    if (!this.carries(post.c, post.r)) for (const [dc, dr] of NEAR) { const [c, r] = [post.c + dc, post.r + dr]; const k = key(c, r); if (this.lent.has(k) || this.posts.has(k) || !this.lends(c, r, [post.c, post.r])) continue; from = [c, r]; this.lent.set(k, { at: at + STIRS, until: Infinity }); break; }
    const one: Block = { at, from, dice, kind, goes: Infinity }; if (from) post.blocks.push(one); else post.blocks.unshift(one);
  }
  /** Build at a place, or higher there. `high` is in the measure of the world. */
  draw(t: number, c: number, r: number, high: number, whose = '', ago = 0) {
    const many = clamp(Math.round(high / CELL), 0, TALL); let post = this.posts.get(key(c, r)); if (post && t - post.at >= STANDS) { if (ago > 0 || t - post.at < STANDS + 0.6) return; this.lands(post); this.posts.delete(key(c, r)); post = undefined; } if (!many) return;
    if (!post) { const own = this.list.filter((one) => one.whose === whose && t - one.at < STANDS).sort((a, b) => a.at - b.at); for (let i = 0; i <= own.length - MOST_RAISED; i++) own[i].at = Math.min(own[i].at, t - STANDS); post = { c, r, whose, at: t - ago, many: 0, blocks: [], now: 0, sinks: 0 }; this.posts.set(key(c, r), post); this.lent.delete(key(c, r)); }
    if (many <= post.many) return; post.whose = whose; let at = Math.max(t - ago + COURSE * post.many, post.blocks.reduce((late, one) => Math.max(late, one.at + COURSE), 0)); for (; post.many < many; post.many++) { this.call(post, at); at += COURSE; }
  }
  /** How high it is there now, over where the floor was. */
  top(c: number, r: number): number { return this.posts.size ? this.posts.get(key(c, r))?.now ?? 0 : 0; }
  /** How much of a cube is gone from its place, and with that how far one sees into the soil. */
  gone(c: number, r: number): number { if (!this.lent.size) return 0; const one = this.lent.get(key(c, r)); return one && this.now >= one.at && this.now < one.until ? smooth(0, 0.12, this.now - one.at) * smooth(0, 0.12, one.until - this.now) || 0.001 : 0; }
  get deep(): number { return DEEP; }
  /** Whether there is anything of it among so many cubes each way from the one at the corner. */
  any(c: number, r: number, size: number): boolean { const far = ROUND + 1; for (const one of this.posts.values()) if (one.c >= c - far && one.r >= r - far && one.c < c + size + far && one.r < r + size + far) return true; return false; }
  /** What is to be said of this user's own. */
  told(t: number, whose = ''): Raised[] { return this.list.filter((one) => one.whose === whose && t - one.at < STANDS).map(({ c, r, many, at }) => ({ c, r, high: many * CELL, ago: t - at })); }
  /** Whoever built them is gone, and they go as well. */
  left(t: number, whose: string) { for (const one of this.posts.values()) if (one.whose === whose) one.at = Math.min(one.at, t - STANDS); }
  private lands(post: Post) { for (const { from } of post.blocks) if (from) this.lent.delete(key(...from)); }
  step(t: number, dt: number) {
    this.now = t; for (const [name, post] of this.posts) {
      const late = t - post.at - STANDS; const { blocks } = post;
      if (late >= 0) {
        if (!post.sinks && blocks[0]?.goes === Infinity) { if (this.carries(post.c, post.r)) post.sinks = t; blocks.forEach((one, i) => { one.goes = post.sinks ? t + 1.3 : t + (blocks.length - 1 - i) * 0.07 + one.dice * 0.05; if (one.from) { const lies = this.lent.get(key(...one.from)); if (lies) lies.until = one.goes + (post.sinks ? 0 : FLIES); } }); }
        if (post.sinks) { post.now = blocks.length * CELL * (1 - smooth(0, 1.3, t - post.sinks)); if (t - post.sinks > 1.4) { this.lands(post); this.posts.delete(name); } continue; }
        post.now = blocks.reduce((high, one) => high + (one.goes > t ? CELL : one.from ? 0 : CELL * (1 - out(t - one.goes))), 0); if (blocks.every((one) => t > one.goes + FLIES + 0.12)) { this.lands(post); this.posts.delete(name); } continue;
      }
      let now = 0; for (const one of blocks) { const since = t - one.at; if (one.from) { const lands = STIRS + FLIES; now += CELL * smooth(lands - 0.03, lands + 0.03, since); if (since >= lands && since - dt < lands) this.fresh.push({ c: post.c, r: post.r, first: one === blocks[0] }); } else { now += CELL * out(since); if (since >= COMES && since - dt < COMES) this.fresh.push({ c: post.c, r: post.r, first: one === blocks[0] }); } } post.now = now;
    }
  }
  /** Every block where it is now. `low` says how high the floor is under one, without what stands on it. */
  put(blocks: Blocks, low: (c: number, r: number) => number, sees: (x: number, y: number, z: number, r: number) => boolean, /** How far what is up there is open, because somebody came down on it. */ above: (c: number, r: number) => number = () => 0) {
    const t = this.now; for (const post of this.posts.values()) {
      const [x, z] = [(post.c + 0.5) * CELL, (post.r + 0.5) * CELL]; if (!sees(x, 20, z, 46)) continue; const base = low(post.c, post.r); let y = base; if (post.sinks) y -= post.blocks.length * CELL * smooth(0, 1.3, t - post.sinks);
      const lit = above(post.c, post.r); const last = post.blocks[post.blocks.length - 1]; for (const one of post.blocks) {
        const shines = one === last ? 0.95 * lit : 0; /* And it comes up a little under them. */ const lifts = 0.16 * (one === last ? lit : 0); const since = t - one.at; if (since < 0) continue; const half = CELL / 2; if (!one.from) { const o = out(since) * (one.goes < t ? 1 - out(t - one.goes) : 1); if (o <= 0) continue; y += CELL * o; const turn = spun(0, 1, 0, (1 - smooth(0, COMES + SITS, since)) * 0.5 * (one.dice < 0.5 ? 1 : -1)); blocks.put(x, y - half + half * lifts, z, turn, MADE.cube, smooth(COMES * 0.5, COMES + 0.45, since), one.kind, Math.max(shines, 0.5 * smooth(0, COMES, since) * smooth(COMES + 0.4, COMES, since)), one.dice, 1, 1 + lifts); continue; }
        const [fx, fz] = [(one.from[0] + 0.5) * CELL, (one.from[1] + 0.5) * CELL]; const from = low(...one.from) - half; const back = t - one.goes; const flying = back > 0 ? 1 - clamp(back / FLIES) : clamp((since - STIRS) / FLIES); const to = y + half;
        if (flying >= 1) { /* It sits: a little pressed for a moment, and then as firm as the rest. */ const late = since - STIRS - FLIES; const press = 0.12 * Math.exp(-late * 15) * Math.cos(late * 30); const askew = Math.exp(-late * 11) * 0.12 * (one.dice - 0.5) * 2; blocks.put(x, to - half * (press - lifts), z, askew > 0.002 || askew < -0.002 ? spun(0, 1, 0, askew) : EVEN, MADE.cube, smooth(-0.1, 0.4, late), one.kind, Math.max(shines, 0.55 * Math.exp(-late * 7)), one.dice, 1 + press * 0.35, 1 - press + lifts, 1 + press * 0.35); y += CELL; continue; }
        if (flying <= 0) { if (back > 0) { y += 0; continue; } /* It stirs before it leaves. */ blocks.put(fx, from + 0.5 * smooth(0, STIRS, since), fz, EVEN, MADE.cube, 0, one.kind, 0, one.dice); continue; }
        const u = flying; const way = Math.atan2(x - fx, z - fz); const far = Math.hypot(x - fx, z - fz); const top = Math.max(from, to) + 7 + far * 0.16 + one.dice * 5; const rise = Math.sqrt(top - from); const fall = Math.sqrt(top - to); const turns = rise / (rise + fall); const at = u < turns ? top - (top - from) * (1 - u / turns) ** 2 : top - (top - to) * ((u - turns) / (1 - turns)) ** 2; const goes = smooth(0, 1, u) * 0.35 + u * 0.65; const roll = (Math.PI / 2) * (one.dice < 0.6 ? 1 : 2) * smooth(0, 0.94, u); const turn: Turn = both(spun(Math.cos(way), 0, -Math.sin(way), roll), spun(0, 1, 0, (one.dice - 0.5) * 2 * Math.sin(Math.PI * u)));
        blocks.put(fx + (x - fx) * goes, at, fz + (z - fz) * goes, turn, MADE.cube, smooth(0.25, 1, u), one.kind, 0.25 * Math.sin(Math.PI * u), one.dice); if (back > 0) continue; y += 0;
      }
    }
  }
}
