/**
 * What two do together. Who stands beside somebody and wants the same as they
 * do, at the same time, gets it: they shake hands, or they hug. Nobody asks and
 * nobody answers. Each page hears what the other one would like and works out
 * for itself where both have to stand, always the same places from the same two,
 * and brings them there; and where a hand goes follows from where both of them
 * are at that moment, so that hands meet, however tall the two are and whatever
 * they stand on. Whoever walks away ends it, for both.
 */
import { shakes } from './acts.ts';
import type { Mate, Walker, Want } from './gait.ts';
import { add, around, clamp, mix, sub, times, unit, type V3 } from './math.ts';

/** What they can do, in the order it is called on the way: it begins with one. */
export const DOES = ['shake', 'hug'] as const; export type Deed = (typeof DOES)[number]; export type Pair = 0 | 1 | 2;
/** Somewhere, and which way one looks there. */
export type Spot = { x: number; z: number; yaw: number };
/** How near they have to be, how long one waits for the other, and how much later than that one may still hear of it; and how much lower one of them may stand. */
export const BESIDE = 45; export const WAITS = 1.2; const LATE = 0.4; const EVEN = 7;
/** How fast they go there, how long that may take, and how long somebody may be silent about it before it is over. */
const FAST = 34; const LONG = 3.5; const SILENT = 1.3;
/** How far the hands of two who greet are beside each other's shoulders, and what part of an arm is reached with. How far each of two who hug is turned to the other, in radians, and how far apart they stand before that. */
const ASIDE = 8; const REACHED = 0.68; export const LEAF = 0.72; const APART = 3.4;

type Body = Pick<Walker, 'build' | 'manner'>;
/** From somebody's own measure into the world, for whoever stands there. */
const from = ({ x, z, yaw }: Spot, [px, py, pz]: V3, y = 0): V3 => { const [c, s] = [Math.cos(yaw), Math.sin(yaw)]; return [x + px * c + pz * s, y + py, z - px * s + pz * c]; };
/** Where both have to stand for it. It does not matter which of them asks: the places are the same. */
export function spots(does: Deed, a: Spot, b: Spot, A: Body, B: Body): [Spot, Spot] {
  if (a.x > b.x || (a.x === b.x && a.z > b.z)) { const [q, p] = spots(does, b, a, B, A); return [p, q]; }
  const far = Math.hypot(b.x - a.x, b.z - a.z); const [dx, dz] = far > 0.5 ? [(b.x - a.x) / far, (b.z - a.z) / far] : [1, 0]; const [mx, mz] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
  if (does === 'shake') {
    const yaw = Math.atan2(dx, dz); const [p, q] = [A, B].map(({ build }) => build.lines.armB); const wide = Math.abs(p.at[0][0]) + Math.abs(q.at[0][0]); const reach = REACHED * (p.long + q.long); const ahead = Math.sqrt(Math.max(200, reach * reach - ASIDE * ASIDE)); const [, , oz] = from({ x: 0, z: 0, yaw }, [ASIDE - wide, 0, ahead]); const [ox] = from({ x: 0, z: 0, yaw }, [ASIDE - wide, 0, ahead]);
    return [{ x: mx - ox / 2, z: mz - oz / 2, yaw }, { x: mx + ox / 2, z: mz + oz / 2, yaw: around(yaw + Math.PI) }];
  }
  /* An open book has two sides one can see it from: they take the one they have to turn less for. */ const opens = Math.atan2(-dz, dx); const turns = (to: number) => Math.abs(around(to - a.yaw)) + Math.abs(around(to - b.yaw)); const front = turns(opens) <= turns(opens + Math.PI) + 1e-3; const yaw = around(front ? opens : opens + Math.PI); const [left, right] = front ? [A, B] : [B, A];
  const wide = APART + A.manner.veil + B.manner.veil; const at = ({ build: { book } }: Body, side: 1 | -1): Spot => { const turned = around(yaw + side * LEAF); const [ex, , ez] = from({ x: 0, z: 0, yaw: turned }, [book.x[side > 0 ? 1 : 0], 0, book.front]); const [gx, , gz] = from({ x: mx, z: mz, yaw }, [(-side * wide) / 2, 0, 0]); return { x: gx - ex, z: gz - ez, yaw: turned }; };
  const [l, r] = [at(left, 1), at(right, -1)]; return front ? [l, r] : [r, l];
}
/** Where the eyes of one find the face of the other: to their side and up. */
export const finds = (one: Walker, two: Walker): readonly [number, number] => { const [a, b] = [one.heart, two.heart]; const off = around(Math.atan2(b[0] - a[0], b[2] - a[2]) - one.yaw); return [clamp(off * 1.3, -0.8, 0.8), clamp((b[1] - a[1]) / 16, -0.6, 0.7)]; };
/** Where their hands go now, for each of them: two hands that shake lie in one another between them, and whoever hugs has their arms round the other's covers. `t` is how far they are. */
export function hands(does: Deed, one: Walker, two: Walker, t: number): [Mate, Mate] {
  if (does === 'shake') {
    const starts = [one, two].map((w): V3 => from(w, w.build.lines.armB.at[0], w.y)); const [p, q] = starts; const [l, m] = [one, two].map((w) => w.build.lines.armB.long); const u = l / (l + m); const way = unit(sub(q, p)); const low = Math.min(p[1], q[1]) - 1.6; const at: V3 = [mix(p[0], q[0], u), low + 2.7 * shakes(t), mix(p[2], q[2], u)]; /* Palm on palm, each a little past the other. */ const flat = unit([way[2], 0, -way[0]]);
    const hand = (w: Walker, k: number): V3 => add(at, add(times(way, k * 1.1), times(flat, -k * w.manner.palm * 0.62))); return [{ side: 0, B: hand(one, 1), S: null, look: finds(one, two) }, { side: 0, B: hand(two, -1), S: null, look: finds(two, one) }];
  }
  const side = ([c, s]: [number, number]) => ((two.x - one.x) * c - (two.z - one.z) * s > 0 ? 1 : -1); const own = side([Math.cos(one.yaw), Math.sin(one.yaw)]);
  /* The arm between them goes behind the other's back, and the outer one to the front of the other's cover. */ const arms = (w: Walker, of: Walker, to: 1 | -1): Mate => { const u = (far: number) => (to > 0 ? far : 1 - far); const { palm } = w.manner; /* Hair ends a little above the lower edge, and hands lie under it. */ const bare = of.manner.opens[1] ? 0.42 : of.manner.raised.S.up ? 0.36 : 0.15; const low = clamp(0.75 * (w.high - of.high), 0, 6); const [back, front] = to > 0 ? [of.cover(u(0.5), bare, palm, true).at, of.cover(u(0.13), 0.1, palm).at] : [of.cover(u(0.42), Math.min(0.22, bare), palm, true).at, of.cover(u(0.13), 0.17, palm).at]; return { side: to, look: [0, 0], low, ...(to > 0 ? { S: back, B: front } : { B: back, S: front }) }; };
  return [arms(one, two, own), arms(two, one, own > 0 ? -1 : 1)];
}
/** Whoever does one of these things does it with whoever is nearest and does the same. Everybody on this page is in `list`, also those who have nothing to do with this user. */
export function meets(list: readonly Walker[], dt = 0) {
  const left = list.filter((one) => { if (one.acts !== 'shake' && one.acts !== 'hug') { if (one.mate && one.acts !== 'waltz') one.mate = null; return false; } return true; });
  while (left.length) { const one = left.shift() as Walker; let two: Walker | null = null; let far = BESIDE; for (const other of left) { const d = Math.hypot(other.x - one.x, other.z - one.z); if (other.acts === one.acts && d < far) { far = d; two = other; } } if (!two) { one.mate = null; continue; } left.splice(left.indexOf(two), 1); /* Nobody shakes a hand before or after the other one. */ if (dt) one.keeps(two, dt); [one.mate, two.mate] = hands(one.acts as Deed, one, two, one.since); }
}

/** One of the others, as far as this has to do with them. */
export type Other = { readonly id: string; readonly walker: Walker | null; readonly state: { readonly pair?: Pair; readonly x: number; readonly z: number; readonly yaw: number; readonly speed: number; readonly air: boolean; readonly duel?: { readonly life: number } }; meets: Want | null };
type Says = Spot & { pair: Pair; since: number };
type On = { does: Deed; id: string; since: number; heard: number; /** When both were there, and it began. */ from: number | null; spots: readonly [Spot, Spot] };
export class Meet {
  /** What this user wants, and since when; and the same of each of the others, with where they stood then. */ private own: Says | null = null; private readonly others = new Map<string, Says>(); private on: On | null = null; private had: Pair = 0; private asks: { pair: Pair; t: number } | null = null; private quiet = 0;
  get busy(): boolean { return this.on !== null; }
  /** What of it the others have to hear. */
  says(t: number): Pair { return this.on ? ((DOES.indexOf(this.on.does) + 1) as Pair) : this.own && t - this.own.since < WAITS ? this.own.pair : 0; }
  /** Two keys that say the opposite never come up at once: whoever has just held both does not want to walk. */
  hears(t: number, hand: { right: number; ahead: number; pair: Pair }) { if (hand.pair) this.quiet = t + 0.28; else if (t < this.quiet) { if (hand.right || hand.ahead) { hand.right = 0; hand.ahead = 0; } else this.quiet = 0; } if (hand.pair !== this.had) { this.had = hand.pair; if (hand.pair) this.asks = { pair: hand.pair, t }; } }
  /** Over for both of them, as far as this page has a say in it. */
  end(walker: Walker, list: readonly Other[]) { const { on } = this; this.on = null; this.own = null; this.asks = null; if (!on) return; const other = list.find((one) => one.id === on.id); if (other) { other.meets = null; if (other.walker?.acts === on.does) other.walker.stop(); } if (walker.acts === on.does) walker.stop(); }
  /** What this user does for it now, if anything. `free` says whether they could, and `stands` how high the floor is at a place, or nothing where nobody can stand. */
  step(t: number, walker: Walker, free: boolean, list: readonly Other[], stands: (x: number, z: number) => number | null): Want | null {
    /* Nobody shakes hands before they stand still. */ if (this.asks && (t - this.asks.t > WAITS || !free)) this.asks = null; if (this.asks && walker.speed < 2 && !walker.air) { this.own = { pair: this.asks.pair, since: this.asks.t, x: Math.fround(walker.x), z: Math.fround(walker.z), yaw: walker.yaw }; this.asks = null; } if (this.own && (t - this.own.since > WAITS + LATE || (!free && !this.on))) this.own = null;
    for (const one of list) { const { pair = 0, x, z, yaw } = one.state; const had = this.others.get(one.id); if (!pair) { if (had) this.others.delete(one.id); } else if (had?.pair !== pair) this.others.set(one.id, { pair, since: t, x, z, yaw }); } for (const id of this.others.keys()) if (!list.some((one) => one.id === id)) this.others.delete(id);
    if (!this.on && this.own && free) this.begins(t, walker, list, stands); const { on } = this; if (!on) return null; const other = list.find((one) => one.id === on.id); const two = other?.walker; if (this.others.get(on.id)?.pair === DOES.indexOf(on.does) + 1) on.heard = t; /* They have gone, or never came. */ if (!free || !other || !two || two.air || two.down || two.held || t - on.heard > (on.from === null ? SILENT : 0.12)) { this.end(walker, list); return null; }
    const [mine, theirs] = on.spots; const goes = (w: Walker, to: Spot): Want => { const [dx, dz] = [to.x - w.x, to.z - w.z]; const far = Math.hypot(dx, dz); if (far < 0.3) return { x: 0, z: 0, own: true, face: to.yaw }; const fast = Math.min(FAST, 2.5 + far * 3.6) / far; return { x: dx * fast, z: dz * fast, own: true }; };
    if (on.from !== null) { if (walker.acts !== on.does || two.acts !== on.does) { this.end(walker, list); return null; } other.meets = { x: 0, z: 0, own: true, face: theirs.yaw }; return { x: 0, z: 0, own: true, face: mine.yaw }; }
    const there = (w: Walker, to: Spot) => Math.hypot(to.x - w.x, to.z - w.z) < 0.4 && w.speed < 1 && w.stands && Math.abs(around(to.yaw - w.yaw)) < 0.09; if (there(walker, mine) && there(two, theirs)) { on.from = t; walker.do(on.does); two.do(on.does); } else if (t - on.since > LONG) { this.end(walker, list); return null; } other.meets = goes(two, theirs); return goes(walker, mine);
  }
  /** Whether somebody beside them wants the same; the nearest of them it is. */
  private begins(t: number, walker: Walker, list: readonly Other[], stands: (x: number, z: number) => number | null) {
    const { own } = this; if (!own) return; const near = list.filter((one) => { const says = this.others.get(one.id); const w = one.walker; return w && says?.pair === own.pair && Math.abs(says.since - own.since) < WAITS + LATE && !w.air && !w.down && !w.held && one.state.duel?.life !== 0 && Math.hypot(w.x - walker.x, w.z - walker.z) < BESIDE && Math.abs(w.y - walker.y) < EVEN; }).sort((a, b) => Math.hypot((a.walker as Walker).x - walker.x, (a.walker as Walker).z - walker.z) - Math.hypot((b.walker as Walker).x - walker.x, (b.walker as Walker).z - walker.z));
    for (const one of near) { const says = this.others.get(one.id) as Says; const does = DOES[own.pair - 1]; const both = spots(does, own, says, walker, one.walker as Walker); const high = both.map(({ x, z }) => stands(x, z)); if (high[0] === null || high[1] === null || Math.abs(high[0] - high[1]) > EVEN) continue; if (walker.acts) walker.stop(); (one.walker as Walker).stop(); this.on = { does, id: one.id, since: t, heard: t, from: null, spots: both }; return; }
  }
}
