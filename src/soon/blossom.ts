/**
 * A flower and all it can do: the one of the garden, with a place on a floor
 * and a side it turns to. It comes up out of the ground, opens, breathes, hops,
 * speaks, nods, laughs and waves with the same lengths and the same curves.
 */
import { around, chance, mix, RAD } from './math.ts';
import type { Tint } from './look.ts';
import { Track, type Curve } from './time.ts';

export type Kind = { n: 4 | 8 | 16; tint: Tint };
/** How far each ring of petals lifts when the flower is open, the front one first; closed, all stand at 82. */
const LIFT: Record<Kind['n'], readonly number[]> = { 4: [24], 8: [32, 14], 16: [40, 30, 18, 8] };
/** How each ring is turned against the first. */
const TURN: Record<Kind['n'], readonly number[]> = { 4: [0], 8: [0, 45], 16: [0, 45, 22.5, 67.5] };
export const SHUT = 82;
/** A bud stands upright on its stem, as it is drawn: here it is seen from every side, and so it looks straight up. */
export const UP = 87;
export type Petal = { ring: number; angle: number; lift: number };
export const petalsOf = (n: Kind['n']): Petal[] => LIFT[n].flatMap((lift, ring) => [0, 1, 2, 3].map((i) => ({ ring, angle: TURN[n][ring] + i * 90, lift })));
/** The petals bend this far at `open`, from 0, closed, to 1. */
export const bent = (lift: number, open: number) => lift + (1 - open) * (SHUT - lift);

/** Where somebody stands: the foot, the side it turns to, how large it is, how long its stem is and how that leans, and where it looks by itself. */
export type Stand = { x: number; z: number; yaw: number; s: number; stem: number; bend: number; rx: number; ry: number; leafAt?: number };
type Ways = { st?: number; d?: number; e?: Curve };
/** Everything of a flower at one moment. Lengths are in the drawing's own units, before `s`. */
export type Pose = {
  x: number; z: number; yaw: number; s: number; n: Kind['n']; petals: readonly Petal[]; /** How far each petal is bent forwards, in degrees. */ bends: Float32Array;
  /** Where it looks: up and to the right are more. */ rx: number; ry: number; head: number; there: number; heart: number;
  /** How much of the stem is there, how long it is and how it leans at the top. */ up: number; stem: number; bend: number; leafAt: number; leafA: number; leafB: number; turnA: number; turnB: number;
  /** The whole of it round its foot: to its side and forwards. */ side: number; fore: number; wide: number; high: number; shade: number; /** How far it is over what it stands on, and how high that is. */ lift: number; base: number; /** Somebody stands so near that the light behind it is seen. */ near?: boolean;
};

export class Rig {
  readonly petals: Petal[]; private readonly bends: Track[]; private readonly line: Track[]; private readonly held: Float32Array;
  rx: Track; ry: Track; x: Track; z: Track; yaw: Track; s: Track; stem: Track; bend: Track;
  heart = new Track(1); private side = new Track(0); private fore = new Track(0); private wide = new Track(1); private high = new Track(1); private leafA = new Track(0); private leafB = new Track(0); private grownA = new Track(1); private grownB = new Track(1); private up = new Track(1); private head = new Track(1); private there = new Track(1); private shade = new Track(1); private lift = new Track(0);
  /** How far it is open, and when what it was told last is done. */ amount = 1; until = 0; leafAt: number; readonly kind: Kind;
  constructor(kind: Kind, stand: Stand) {
    this.kind = kind; this.petals = petalsOf(kind.n); this.bends = this.petals.map((one) => new Track(one.lift)); this.held = new Float32Array(this.petals.length); this.leafAt = stand.leafAt ?? 0.42;
    this.rx = new Track(stand.rx); this.ry = new Track(stand.ry); this.x = new Track(stand.x); this.z = new Track(stand.z); this.yaw = new Track(stand.yaw); this.s = new Track(stand.s); this.stem = new Track(stand.stem); this.bend = new Track(stand.bend);
    this.line = [this.rx, this.ry, this.x, this.z, this.yaw, this.s, this.stem, this.bend, this.heart, this.side, this.fore, this.wide, this.high, this.leafA, this.leafB, this.grownA, this.grownB, this.up, this.head, this.there, this.shade, this.lift, ...this.bends];
  }
  private done(t: number) { this.until = Math.max(this.until, t); return this; }
  look(t: number, d: number, rx: number, ry: number, e: Curve = 'io') { this.rx.to(t, d, rx, e); this.ry.to(t, d, ry, e); return this.done(t + d); }
  /** Turns to a side of the world, the short way round. */
  face(t: number, d: number, yaw: number, e: Curve = 'io') { this.yaw.to(t, d, this.yaw.end + around(yaw - this.yaw.end), e); return this; }
  /** 1 is open, 0 a bud. The petals go one after another: outside first when it opens, inside first when it closes. */
  open(t: number, amount: number, { st = 0.028, d = 0.42, e }: Ways = {}) {
    const order = this.petals.map((_, i) => i); if (amount > 0.6) order.reverse();
    order.forEach((i, k) => this.bends[i].to(t + k * st, d, bent(this.petals[i].lift, amount), e ?? (amount > this.amount ? 'b' : 'io'))); this.amount = amount; return this.done(t + order.length * st + d);
  }
  lean(t: number, d: number, side: number, fore = 0, e: Curve = 'io') { this.side.to(t, d, side, e); this.fore.to(t, d, fore, e); return this; }
  press(t: number, d: number, wide: number, high: number, e: Curve = 'io') { this.wide.to(t, d, wide, e); this.high.to(t, d, high, e); return this; }
  leaf(t: number, d: number, a: number, b = -a, e: Curve = 'io') { this.leafA.to(t, d, a, e); this.leafB.to(t, d, b, e); return this; }
  blink(t: number) { const { amount } = this; this.open(t, amount * 0.55, { st: 0, d: 0.1, e: 'io' }); this.open(t + 0.13, amount, { st: 0.004, d: 0.2, e: 'o' }); return this; }
  /** Duck, fly, land. Returns when it touches the floor. */
  hop(t: number, dx: number, dz: number, { high, look, yaw, fly = 0.46 }: { high?: number; look?: readonly [number, number]; yaw?: number; /** How long it is in the air: as long as in the garden. */ fly?: number } = {}): number {
    const h = high ?? 60 * this.s.end; const duck = 0.13; const far = Math.hypot(dx, dz) || 1; const to = yaw ?? this.yaw.end; const [side, fore] = Math.hypot(dx, dz) < 0.01 ? [0, 0] : [(dx * Math.cos(to) - dz * Math.sin(to)) / far, (dx * Math.sin(to) + dz * Math.cos(to)) / far];
    if (look) this.look(t, 0.16, look[0], look[1]); this.press(t, duck, 1.05, 0.86); this.leaf(t, duck, -16, 16); this.lean(t, duck, -side * 5, -fore * 5); const up = t + duck; this.press(up, 0.1, 0.96, 1.07, 'o'); this.leaf(up, 0.14, 26, -26, 'o'); this.lean(up, 0.16, side * 9, fore * 9, 'o'); if (yaw !== undefined) this.face(up, fly * 0.8, yaw, 's');
    if (dx) this.x.to(up, fly, this.x.end + dx, 'l'); if (dz) this.z.to(up, fly, this.z.end + dz, 'l'); this.lift.to(up, fly / 2, h, 'up'); this.lift.to(up + fly / 2, fly / 2, 0, 'dn'); const land = up + fly;
    this.leaf(land - 0.1, 0.1, -12, 12, 'i'); this.press(land, 0.08, 1.07, 0.84, 'o'); this.lean(land - 0.06, 0.1, side * 3, fore * 3); this.press(land + 0.08, 0.14, 0.985, 1.03); this.press(land + 0.22, 0.16, 1, 1, 's'); this.leaf(land, 0.16, 7, -7, 'o'); this.leaf(land + 0.16, 0.2, 0, 0, 's'); this.lean(land + 0.06, 0.26, 0, 0, 's');
    this.done(land + 0.38); return land;
  }
  /** Words: the petals close a little and open again with each of them. */
  talk(from: number, to: number, seed = 7) {
    const next = chance(seed); const rx = this.rx.end; const ry = this.ry.end; let t = from; let i = 0;
    while (t < to - 0.2) {
      const d = 0.11 + next() * 0.09; const w = 0.55 + next() * 0.45; const up = i % 2 === 0; const v = up ? 1 - 0.3 * w : 1;
      this.petals.forEach((one, k) => this.bends[k].to(t, d, one.lift + (1 - v) * (82 - one.lift) * (one.ring ? 0.8 : 1) - (up ? 0 : 5 * w), 's')); this.heart.to(t, d, up ? 0.94 : 1.1, 's');
      if (i % 2 === 0) this.look(t, d * 2, rx + (next() - 0.5) * 14, ry + (next() - 0.5) * 12, 's'); if (i % 3 === 0) this.lean(t, d * 3, (next() - 0.5) * 4.4, 0, 's'); t += d; i += 1;
    }
    this.petals.forEach((one, k) => this.bends[k].to(t, 0.24, one.lift, 's')); this.heart.to(t, 0.2, 1, 's'); this.look(Math.max(t, to - 0.25), 0.3, rx, ry, 's'); this.lean(Math.max(t, to - 0.2), 0.3, 0, 0, 's'); return this;
  }
  nod(t: number, times = 2, far = 13) { const rx = this.rx.end; const ry = this.ry.end; for (let i = 0; i < times; i++) { this.look(t + i * 0.3, 0.14, rx + far, ry, 's'); this.look(t + i * 0.3 + 0.14, 0.16, rx - 2, ry, 's'); } this.look(t + times * 0.3, 0.16, rx, ry, 's'); return this; }
  laugh(t: number) { for (let i = 0; i < 4; i++) { const u = t + i * 0.16; this.press(u, 0.08, 1.02, 0.95, 's'); this.press(u + 0.08, 0.08, 0.99, 1.03, 's'); this.leaf(u, 0.08, 9, -9, 's'); this.leaf(u + 0.08, 0.08, -5, 5, 's'); } this.press(t + 0.64, 0.14, 1, 1, 's'); this.leaf(t + 0.64, 0.16, 0, 0, 's'); return this.done(t + 0.8); }
  /** It rings: the head swings like a bell and comes to rest. */
  ring(t: number) { for (let i = 0; i < 6; i++) { const v = i === 5 ? 0 : i % 2 ? -1 : 1; this.lean(t + i * 0.13, 0.13, v * (9 - i), 0, 's'); this.leaf(t + i * 0.13, 0.13, v * -15, v * -15, 's'); } return this.done(t + 0.8); }
  /** Whether it is on the floor. */
  lies(t: number) { return this.lift.at(t) < 0.01 && this.lift.end === 0; }
  /** Something breathes at its petals: they tremble, each for itself. */
  trembles(t: number, long: number) { const n = Math.max(1, Math.round(long / 0.075)); this.petals.forEach((one, k) => { for (let i = 0; i < n; i++) this.bends[k].to(t + i * 0.075, 0.075, bent(one.lift, this.amount) + ((i + k) % 2 ? 6 : -5) * (i % 5 < 3 ? 1 : 0.4), 's'); this.bends[k].to(t + n * 0.075, 0.16, bent(one.lift, this.amount), 's'); }); return this.done(t + long + 0.16); }
  /** It stretches until its head is so high on its stem, or draws itself in. */
  rises(t: number, d: number, stem: number) { this.stem.to(t, d, stem, 's'); return this.done(t + d); }
  /** Once all the way round, without leaving the floor: its leaves fly out. */
  twirls(t: number, long: number) { const { end } = this.yaw; this.yaw.to(t, long, end + 2 * Math.PI, 's'); this.press(t, long * 0.3, 0.97, 1.05, 's'); this.press(t + long * 0.7, long * 0.4, 1, 1, 's'); return this.done(t + long); }
  /** Down from somewhere, back to where it belongs. Returns when it is there. */
  drops(t: number, x: number, z: number, high: number): number { const [hx, hz] = [this.x.end, this.z.end]; this.x.set(x); this.z.set(z); this.lift.set(high); const fly = 0.3 + Math.min(0.3, high * 0.007); this.x.to(t, fly, hx, 'l'); this.z.to(t, fly, hz, 'l'); this.lift.to(t, fly * 0.3, high + 2.5, 'up'); this.lift.to(t + fly * 0.3, fly * 0.7, 0, 'dn'); const land = t + fly; this.leaf(t, 0.16, 30, -30, 'o'); this.leaf(land - 0.06, 0.12, -12, 12, 'i'); this.leaf(land + 0.08, 0.3, 0, 0, 's'); this.press(t, 0.12, 0.97, 1.06, 'o'); this.press(land, 0.08, 1.08, 0.82, 'o'); this.press(land + 0.08, 0.14, 0.985, 1.03); this.press(land + 0.22, 0.16, 1, 1, 's'); this.done(land + 0.38); return land; }
  /** It waves with one leaf. */
  wave(t: number) { this.leaf(t, 0.16, 24, 4, 'o'); for (let i = 0; i < 4; i++) this.leaf(t + 0.16 + i * 0.13, 0.13, i % 2 ? 24 : 8, 0, 's'); this.leaf(t + 0.7, 0.24, 0, 0, 's'); return this.done(t + 0.95); }
  /** Under the floor. */
  gone() { this.up.set(0); this.head.set(0.12); this.there.set(0); this.heart.set(0); this.rx.set(66); this.ry.set(0); this.bends.forEach((one) => one.set(84)); this.grownA.set(0); this.grownB.set(0); this.leafA.set(-50); this.leafB.set(50); this.shade.set(0); this.amount = 0; return this; }
  /** Out of the floor: the stem, the leaves, the middle, and then the petals. */
  grow(t: number, stand: Pick<Stand, 'rx' | 'ry'>, open = 1) {
    const d = 0.62; this.shade.to(t, 0.4, 1, 'o'); this.up.to(t, d, 1, 'o'); this.there.to(t, 0.12, 1, 'l'); this.head.to(t, d, 1, 'o');
    [[this.grownA, this.leafA], [this.grownB, this.leafB]].forEach(([size, turn], i) => { const q = t + 0.2 + i * 0.07; size.to(q, 0.42, 1, 'b'); turn.to(q, 0.5, 0, 'b'); });
    const a = t + d * 0.62; this.heart.to(t + 0.04, 0.22, 0.8, 'o'); this.heart.to(a, 0.3, 1, 'b');
    if (open < 0.5) { this.bends.forEach((one, i) => one.to(a, 0.3, bent(this.petals[i].lift, open), 'io')); this.look(a, 0.5, UP, 0, 'o'); this.amount = open; return this.done(a + 0.6); }
    this.open(a + 0.1, open, { st: 0.03, d: 0.46 }); return this.look(a + 0.06, 0.6, stand.rx, stand.ry, 'o');
  }
  /** It sleeps from the first moment on. */
  asleep() { this.rx.set(UP); this.ry.set(0); this.heart.set(0.8); this.bends.forEach((one, i) => one.set(bent(this.petals[i].lift, 0))); this.amount = 0; return this; }
  /** It closes into itself and looks up. */
  doze(t: number) { this.look(t, 0.5, UP, 0); this.open(t + 0.06, 0, { st: 0.02, d: 0.36 }); this.heart.to(t + 0.3, 0.24, 0.8, 'io'); return this; }
  wake(t: number, stand: Pick<Stand, 'rx' | 'ry'>) { this.heart.to(t, 0.3, 1.12, 'o'); this.heart.to(t + 0.3, 0.3, 1, 's'); this.open(t + 0.05, 1, { st: 0.03, d: 0.48 }); return this.look(t + 0.1, 0.55, stand.rx, stand.ry, 'o'); }
  /** It goes for good: it closes, and the floor takes it back. */
  leave(t: number) {
    this.look(t, 0.5, 60, 0); this.open(t + 0.08, 0, { st: 0.022, d: 0.34 }); const a = t + 0.3 + 0.022 * this.petals.length; this.heart.to(a - 0.2, 0.2, 0.8, 'io'); const d = 0.46;
    [[this.grownA, this.leafA, -50], [this.grownB, this.leafB, 50]].forEach(([size, turn, way]) => { (turn as Track).to(a - 0.12, 0.34, way as number, 'io'); (size as Track).to(a + 0.06, 0.3, 0, 'i'); });
    this.up.to(a + 0.1, d, 0, 'io'); this.head.to(a + 0.1, d, 0.12, 'io'); this.there.to(a + 0.1 + d - 0.08, 0.08, 0, 'l'); this.shade.to(a + 0.2, d, 0, 'io'); return this.done(a + 0.15 + d);
  }
  /** Whatever it was doing, it stands as it stood. */
  settle(t: number, stand: Pick<Stand, 'rx' | 'ry'>) { this.lean(t, 0.24, 0, 0, 's'); this.press(t, 0.2, 1, 1, 's'); this.leaf(t, 0.24, 0, 0, 's'); this.heart.to(t, 0.2, 1, 's'); this.petals.forEach((one, i) => this.bends[i].to(t, 0.24, bent(one.lift, this.amount), 's')); this.until = 0; return this.look(t, 0.3, stand.rx, stand.ry, 's'); }
  /** It wakes every part of itself: down, long and thin with its leaves up, and down again. */
  stretch(t: number) { const [rx, ry] = [this.rx.end, this.ry.end]; this.press(t, 0.34, 1.04, 0.93); this.press(t + 0.34, 0.5, 0.95, 1.09, 's'); this.leaf(t + 0.3, 0.44, 30, -30, 's'); this.look(t + 0.3, 0.5, 34, ry * 0.4, 's'); this.look(t + 1.05, 0.4, rx, ry, 's'); this.press(t + 1.05, 0.34, 1, 1, 's'); this.leaf(t + 1, 0.4, 0, 0, 's'); return this.done(t + 1.45); }
  /** It looks over one shoulder, then over the other, and back. */
  peers(t: number) { const [rx, ry] = [this.rx.end, this.ry.end]; this.look(t, 0.36, 12, ry - 40, 'b'); this.lean(t, 0.36, -3, 0, 's'); this.look(t + 0.95, 0.44, 12, ry + 40, 'b'); this.lean(t + 0.95, 0.44, 3, 0, 's'); this.look(t + 1.85, 0.44, rx, ry, 's'); this.lean(t + 1.85, 0.4, 0, 0, 's'); return this.done(t + 2.3); }
  /** From one leaf to the other, as to a song nobody else hears. */
  sways(t: number) { for (let i = 0; i < 6; i++) { const v = i === 5 ? 0 : i % 2 ? -1 : 1; this.lean(t + i * 0.36, 0.36, v * 5.5, 0, 's'); this.leaf(t + i * 0.36, 0.36, v * 13, v * 13, 's'); } return this.done(t + 2.2); }
  /** Drops off its petals: a quick shake, and they are open again. */
  shakes(t: number) { const { amount } = this; this.open(t, amount * 0.7, { st: 0, d: 0.16, e: 's' }); for (let i = 0; i < 6; i++) this.lean(t + 0.12 + i * 0.07, 0.07, (i % 2 ? -1 : 1) * (5 - i * 0.7), 0, 's'); this.lean(t + 0.54, 0.14, 0, 0, 's'); this.open(t + 0.5, amount, { st: 0.02, d: 0.42 }); return this.done(t + 1.2); }
  /** Without leaving the floor it turns to another side, its leaves a little behind it. */
  turn(t: number, yaw: number) { const way = Math.sign(around(yaw - this.yaw.end)) || 1; this.face(t, 0.8, yaw, 's'); this.lean(t, 0.4, way * -3, 0, 's'); this.lean(t + 0.4, 0.44, 0, 0, 's'); this.leaf(t, 0.4, way * 9, way * 9, 's'); this.leaf(t + 0.4, 0.44, 0, 0, 's'); return this.done(t + 0.8); }
  /** The floor shook: it ducks a little, and stands up again. */
  duck(t: number, hard: number) { this.press(t, 0.1, 1 + 0.05 * hard, 1 - 0.1 * hard, 'o'); this.press(t + 0.1, 0.2, 0.99, 1.02, 's'); this.press(t + 0.3, 0.2, 1, 1, 's'); this.leaf(t, 0.12, 14 * hard, -14 * hard, 'o'); this.leaf(t + 0.14, 0.34, 0, 0, 's'); return this.done(t + 0.5); }
  busy(t: number) { return this.line.some((one) => one.busy(t)); }
  /** Whoever nobody sees goes on too, and what is over is forgotten there as well. */
  tidy(t: number) { for (const one of this.line) one.now(t); }
  /** How it is now. `more` is what comes on top of what it was told: its breath, whom it looks at, who brushes past it. */
  pose(t: number, more: { rx?: number; ry?: number; side?: number; fore?: number; leaf?: number; shut?: number } = {}): Pose {
    const { rx = 0, ry = 0, side = 0, fore = 0, leaf = 0, shut = 0 } = more; for (let i = 0; i < this.held.length; i++) { const now = this.bends[i].now(t); this.held[i] = shut ? mix(now, SHUT, shut) : now; }
    return {
      x: this.x.now(t), z: this.z.now(t), yaw: this.yaw.now(t), s: this.s.now(t), n: this.kind.n, petals: this.petals, bends: this.held, rx: this.rx.now(t) + rx, ry: this.ry.now(t) + ry, head: this.head.now(t), there: this.there.now(t), heart: this.heart.now(t), up: this.up.now(t), stem: this.stem.now(t), bend: this.bend.now(t), leafAt: this.leafAt,
      leafA: this.grownA.now(t), leafB: this.grownB.now(t), turnA: this.leafA.now(t) + leaf, turnB: this.leafB.now(t) + leaf, side: this.side.now(t) + side, fore: this.fore.now(t) + fore, wide: this.wide.now(t), high: this.high.now(t), shade: this.shade.now(t), lift: this.lift.now(t), base: 0,
    };
  }
}
/** Which way a flower at a place, turned to `yaw`, has to look to see another place that is `up` over its head. */
export const aim = (dx: number, dz: number, up: number, yaw: number): [number, number] => [Math.atan2(up, Math.hypot(dx, dz)) / RAD, around(Math.atan2(dx, dz) - yaw) / RAD];
