/**
 * What the flowers do. Each of them is somebody: it comes up out of the
 * ground, opens its middle first and then its petals, breathes, looks at the
 * pointer the way a cat does, hops, speaks with the one beside it, closes
 * into itself when its person goes and is gone from the ground when they
 * leave. Every movement is one of the films in the design file, with the same
 * lengths and the same curves.
 */
import { bent, petalsOf, type Kind, type Petal, type Pose } from './flower.ts';
import { chance, clamp, mix, RAD } from './shapes.ts';
import { Spring, Track, type Curve } from './time.ts';

/** Where somebody stands: the foot, how large, how long the stem is and how it leans, and where they look by themselves. */
export type Stand = { x: number; y: number; s: number; stem: number; bend: number; rx: number; ry: number; leafAt?: number };
type Ways = { st?: number; d?: number; e?: Curve };

/** One flower and everything about it that moves. */
export class Rig {
  readonly petals: Petal[]; private readonly bends: Track[]; private readonly line: Track[];
  rx: Track; ry: Track; x: Track; y: Track; s: Track; stem: Track; bend: Track;
  heart = new Track(1); private tilt = new Track(0); private wide = new Track(1); private high = new Track(1); private leafA = new Track(0); private leafB = new Track(0); private grownA = new Track(1); private grownB = new Track(1); private up = new Track(1); private head = new Track(1); private there = new Track(1); private shade = new Track(1); /** How far it is over the ground right now. */ private lift = new Track(0);
  /** How far it is open, and when what it was told last is done. */ amount = 1; until = 0; /** How far up the stem the leaves are. */ leavesAt: Track;
  readonly kind: Kind; private readonly shadow: boolean;
  constructor(kind: Kind, stand: Stand, shadow = true) {
    this.kind = kind; this.shadow = shadow;
    this.petals = petalsOf(kind.n); this.bends = this.petals.map((one) => new Track(one.lift)); this.leavesAt = new Track(stand.leafAt ?? 0.42);
    this.rx = new Track(stand.rx); this.ry = new Track(stand.ry); this.x = new Track(stand.x); this.y = new Track(stand.y); this.s = new Track(stand.s); this.stem = new Track(stand.stem); this.bend = new Track(stand.bend); if (!shadow) this.shade.set(0);
    this.line = [this.rx, this.ry, this.x, this.y, this.s, this.stem, this.bend, this.heart, this.tilt, this.wide, this.high, this.leafA, this.leafB, this.grownA, this.grownB, this.up, this.head, this.there, this.shade, this.lift, this.leavesAt, ...this.bends];
  }
  private done(t: number) { this.until = Math.max(this.until, t); return this; }
  look(t: number, d: number, rx: number, ry: number, e: Curve = 'io') { this.rx.to(t, d, rx, e); this.ry.to(t, d, ry, e); return this.done(t + d); }
  /** 1 is open, 0 a bud. The petals go one after another: outside first when it opens, inside first when it closes. */
  open(t: number, amount: number, { st = 0.028, d = 0.42, e }: Ways = {}) {
    const order = this.petals.map((_, i) => i); if (amount > 0.6) order.reverse();
    order.forEach((i, k) => this.bends[i].to(t + k * st, d, bent(this.petals[i].lift, amount), e ?? (amount > this.amount ? 'b' : 'io'))); this.amount = amount; return this.done(t + order.length * st + d);
  }
  lean(t: number, d: number, degrees: number, e: Curve = 'io') { this.tilt.to(t, d, degrees, e); return this; }
  press(t: number, d: number, wide: number, high: number, e: Curve = 'io') { this.wide.to(t, d, wide, e); this.high.to(t, d, high, e); return this; }
  leaf(t: number, d: number, a: number, b = -a, e: Curve = 'io') { this.leafA.to(t, d, a, e); this.leafB.to(t, d, b, e); return this; }
  blink(t: number) { const { amount } = this; this.open(t, amount * 0.55, { st: 0, d: 0.1, e: 'io' }); this.open(t + 0.13, amount, { st: 0.004, d: 0.2, e: 'o' }); return this; }
  /** Duck, fly, land. Returns when it touches the ground. */
  hop(t: number, dx: number, dy: number, { high, look, fly = 0.36 }: { high?: number; look?: readonly [number, number]; /** How long it is in the air. */ fly?: number } = {}): number {
    const h = high ?? 90 * this.s.end; const duck = 0.13; const side = Math.sign(dx); const [rx, ry] = look ?? [dy < 0 ? 40 : dy > 0 ? -26 : 8, side * 42];
    this.look(t, 0.16, rx, ry); this.press(t, duck, 1.05, 0.86); this.leaf(t, duck, -16, 16); this.lean(t, duck, -side * 5); const up = t + duck; this.press(up, 0.1, 0.96, 1.07, 'o'); this.leaf(up, 0.14, 26, -26, 'o'); this.lean(up, 0.16, side * 9, 'o');
    if (dx) this.x.to(up, fly, this.x.end + dx, 'l'); if (dy) this.y.to(up, fly, this.y.end + dy, 'l'); this.lift.to(up, fly / 2, h, 'up'); this.lift.to(up + fly / 2, fly / 2, 0, 'dn'); const land = up + fly;
    this.leaf(land - 0.1, 0.1, -12, 12, 'i'); this.press(land, 0.08, 1.07, 0.84, 'o'); this.lean(land - 0.06, 0.1, side * 3); this.press(land + 0.08, 0.14, 0.985, 1.03); this.press(land + 0.22, 0.16, 1, 1, 's'); this.leaf(land, 0.16, 7, -7, 'o'); this.leaf(land + 0.16, 0.2, 0, 0, 's'); this.lean(land + 0.06, 0.26, 0, 's');
    this.done(land + 0.38); return land;
  }
  /** Words: the petals close a little and open again with each of them. */
  talk(from: number, to: number, seed = 7) {
    const next = chance(seed); const rx = this.rx.end; const ry = this.ry.end; let t = from; let i = 0;
    while (t < to - 0.2) {
      const d = 0.11 + next() * 0.09; const w = 0.55 + next() * 0.45; const up = i % 2 === 0; const v = up ? 1 - 0.3 * w : 1;
      this.petals.forEach((one, k) => this.bends[k].to(t, d, one.lift + (1 - v) * (82 - one.lift) * (one.ring ? 0.8 : 1) - (up ? 0 : 5 * w), 's')); this.heart.to(t, d, up ? 0.94 : 1.1, 's');
      if (i % 2 === 0) this.look(t, d * 2, rx + (next() - 0.5) * 14, ry + (next() - 0.5) * 12, 's'); if (i % 3 === 0) this.lean(t, d * 3, (next() - 0.5) * 4.4, 's'); t += d; i += 1;
    }
    this.petals.forEach((one, k) => this.bends[k].to(t, 0.24, one.lift, 's')); this.heart.to(t, 0.2, 1, 's'); this.look(Math.max(t, to - 0.25), 0.3, rx, ry, 's'); this.lean(Math.max(t, to - 0.2), 0.3, 0, 's'); return this;
  }
  nod(t: number, times = 2, far = 13) { const rx = this.rx.end; const ry = this.ry.end; for (let i = 0; i < times; i++) { this.look(t + i * 0.3, 0.14, rx + far, ry, 's'); this.look(t + i * 0.3 + 0.14, 0.16, rx - 2, ry, 's'); } this.look(t + times * 0.3, 0.16, rx, ry, 's'); return this; }
  laugh(t: number) { for (let i = 0; i < 4; i++) { const u = t + i * 0.16; this.press(u, 0.08, 1.02, 0.95, 's'); this.press(u + 0.08, 0.08, 0.99, 1.03, 's'); this.leaf(u, 0.08, 9, -9, 's'); this.leaf(u + 0.08, 0.08, -5, 5, 's'); } this.press(t + 0.64, 0.14, 1, 1, 's'); this.leaf(t + 0.64, 0.16, 0, 0, 's'); return this.done(t + 0.8); }
  /** It wakes every part of itself: down, long and thin with its leaves up, and down again. */
  stretch(t: number) { this.press(t, 0.34, 1.04, 0.93); this.press(t + 0.34, 0.5, 0.95, 1.09, 's'); this.leaf(t + 0.3, 0.44, 30, -30, 's'); this.look(t + 0.3, 0.5, 34, this.ry.end * 0.4, 's'); this.press(t + 1.05, 0.34, 1, 1, 's'); this.leaf(t + 1, 0.4, 0, 0, 's'); return this.done(t + 1.45); }
  /** It looks over one shoulder, then over the other, and back. */
  peers(t: number, rx: number, ry: number) { this.look(t, 0.36, 12, -40, 'b'); this.lean(t, 0.36, -3, 's'); this.look(t + 0.95, 0.44, 12, 40, 'b'); this.lean(t + 0.95, 0.44, 3, 's'); this.look(t + 1.85, 0.44, rx, ry, 's'); this.lean(t + 1.85, 0.4, 0, 's'); return this.done(t + 2.3); }
  /** From one leaf to the other, as to a song nobody else hears. */
  sways(t: number) { for (let i = 0; i < 6; i++) { const v = i === 5 ? 0 : i % 2 ? -1 : 1; this.lean(t + i * 0.36, 0.36, v * 5.5, 's'); this.leaf(t + i * 0.36, 0.36, v * 13, v * 13, 's'); } return this.done(t + 2.2); }
  /** Drops off its petals: a quick shake, and they are open again. */
  shakes(t: number) { this.open(t, 0.7, { st: 0, d: 0.16, e: 's' }); for (let i = 0; i < 6; i++) this.lean(t + 0.12 + i * 0.07, 0.07, (i % 2 ? -1 : 1) * (5 - i * 0.7), 's'); this.lean(t + 0.54, 0.14, 0, 's'); this.open(t + 0.5, 1, { st: 0.02, d: 0.42 }); return this.done(t + 1.2); }
  /** It rings: the head swings like a bell and comes to rest. */
  ring(t: number) { for (let i = 0; i < 6; i++) { const v = i === 5 ? 0 : i % 2 ? -1 : 1; this.lean(t + i * 0.13, 0.13, v * (9 - i), 's'); this.leaf(t + i * 0.13, 0.13, v * -15, v * -15, 's'); } return this.done(t + 0.8); }
  /** It waves with one leaf. */
  wave(t: number) { this.leaf(t, 0.16, 24, 4, 'o'); for (let i = 0; i < 4; i++) this.leaf(t + 0.16 + i * 0.13, 0.13, i % 2 ? 24 : 8, 0, 's'); this.leaf(t + 0.7, 0.24, 0, 0, 's'); return this.done(t + 0.95); }
  /** Under the ground. */
  gone() { this.up.set(0); this.head.set(0.12); this.there.set(0); this.heart.set(0); this.rx.set(66); this.ry.set(0); this.bends.forEach((one) => one.set(84)); this.grownA.set(0); this.grownB.set(0); this.leafA.set(-50); this.leafB.set(50); this.shade.set(0); this.amount = 0; return this; }
  /** Out of the ground: the stem, the leaves, the middle, and then the petals. */
  grow(t: number, stand: Pick<Stand, 'rx' | 'ry'>, open = 1) {
    const d = 0.62; if (this.shadow) this.shade.to(t, 0.4, 1, 'o'); this.up.to(t, d, 1, 'o'); this.there.to(t, 0.12, 1, 'l'); this.head.to(t, d, 1, 'o');
    [[this.grownA, this.leafA], [this.grownB, this.leafB]].forEach(([size, turn], i) => { const q = t + 0.2 + i * 0.07; size.to(q, 0.42, 1, 'b'); turn.to(q, 0.5, 0, 'b'); });
    const a = t + d * 0.62; this.heart.to(t + 0.04, 0.22, 0.8, 'o'); this.heart.to(a, 0.3, 1, 'b');
    if (open < 0.5) { this.bends.forEach((one, i) => one.to(a, 0.3, bent(this.petals[i].lift, open), 'io')); this.look(a, 0.5, 58, 0, 'o'); this.amount = open; return this.done(a + 0.6); }
    this.open(a + 0.1, open, { st: 0.03, d: 0.46 }); return this.look(a + 0.06, 0.6, stand.rx, stand.ry, 'o');
  }
  /** Its person has gone: it closes into itself and looks up. */
  doze(t: number) { this.look(t, 0.5, 58, 0); this.open(t + 0.06, 0, { st: 0.02, d: 0.36 }); this.heart.to(t + 0.3, 0.24, 0.8, 'io'); return this; }
  /** They are back. */
  wake(t: number, stand: Pick<Stand, 'rx' | 'ry'>) { this.heart.to(t, 0.3, 1.12, 'o'); this.heart.to(t + 0.3, 0.3, 1, 's'); this.open(t + 0.05, 1, { st: 0.03, d: 0.48 }); return this.look(t + 0.1, 0.55, stand.rx, stand.ry, 'o'); }
  /** They left for good: it closes, and the ground takes it back. Where something needs its place it hurries: `k` of the time. */
  leave(t: number, k = 1) {
    this.look(t, 0.5 * k, 60, 0); this.open(t + 0.08 * k, 0, { st: 0.022 * k, d: 0.34 * k }); const a = t + (0.3 + 0.022 * this.petals.length) * k; this.heart.to(a - 0.2 * k, 0.2 * k, 0.8, 'io'); const d = 0.46 * k;
    [[this.grownA, this.leafA, -50], [this.grownB, this.leafB, 50]].forEach(([size, turn, way]) => { (turn as Track).to(a - 0.12 * k, 0.34 * k, way as number, 'io'); (size as Track).to(a + 0.06 * k, 0.3 * k, 0, 'i'); });
    this.up.to(a + 0.1 * k, d, 0, 'io'); this.head.to(a + 0.1 * k, d, 0.12, 'io'); this.there.to(a + 0.02 * k + d, 0.08 * k, 0, 'l'); this.shade.to(a + 0.2 * k, d, 0, 'io'); return this.done(a + 0.15 * k + d);
  }
  /** Whatever it was doing, it stands as it stood. */
  settle(t: number, stand: Pick<Stand, 'rx' | 'ry'>) { this.lean(t, 0.24, 0, 's'); this.press(t, 0.2, 1, 1, 's'); this.leaf(t, 0.24, 0, 0, 's'); this.heart.to(t, 0.2, 1, 's'); this.petals.forEach((one, i) => this.bends[i].to(t, 0.24, bent(one.lift, this.amount), 's')); this.until = 0; return this.look(t, 0.3, stand.rx, stand.ry, 's'); }
  busy(t: number) { return this.line.some((one) => one.busy(t)); }
  /** How it is now. `more` is what comes on top of what it was told: its breath, the pointer, its voice. */
  pose(t: number, more: { rx?: number; ry?: number; lean?: number; leaf?: number; voice?: number } = {}): Pose {
    const { rx = 0, ry = 0, lean = 0, leaf = 0, voice = 0 } = more; const up = this.rx.now(t) + rx; const side = this.ry.now(t) + ry;
    return {
      kind: this.kind, petals: this.petals, bends: this.bends.map((one, i) => { const p = this.petals[i]; return one.now(t) + voice * 0.3 * (82 - p.lift) * (p.ring ? 0.8 : 1); }), rx: up, ry: side, hx: 30 * Math.sin(side * RAD), hy: -16 * Math.sin((up - 12) * RAD), head: this.head.now(t), there: this.there.now(t), heart: this.heart.now(t) * (1 + voice * 0.14),
      up: this.up.now(t), stem: this.stem.now(t), bend: this.bend.now(t), leafAt: this.leavesAt.now(t), leaves: [{ grown: this.grownA.now(t), turn: this.leafA.now(t) + leaf }, { grown: this.grownB.now(t), turn: this.leafB.now(t) + leaf }], lean: this.tilt.now(t) + lean, wide: this.wide.now(t), high: this.high.now(t), shade: this.shade.now(t), lift: this.lift.now(t) / Math.max(0.01, this.s.at(t)),
    };
  }
}

/** Where a flower looks to see a place that is `dx`, `dy` from its head. */
export const aim = (dx: number, dy: number, s: number): [number, number] => { const r = Math.hypot(dx, dy) || 1; const m = Math.min(1, r / (208 * s)); return [8 - (dy / r) * 38 * m, (dx / r) * 48 * m]; };

export type Somebody = { id: string; kind: Kind; here: boolean };
/** A pointer over the flowers: where it is, how fast it goes and when it moved last. */
export type Pointer = { x: number; y: number; speed: number; at: number };
type Mind = { who: Somebody; rig: Rig; stand: Stand; born: number; leaving: boolean; phase: number; see: [Spring, Spring]; held: number; sees: Track; blinks: number; plays: number; stroked: number; voice: number; /** When it does something of its own next, and which way it has turned its head from what somebody reads. */ idles: number; away: number; /** How much of what it looks at moves its head: little while it hops or laughs. */ minds: Track };
/** How fast they breathe, and how much time at most goes by for them between two pictures, in seconds. */
const BREATH = 1.85; const LONGEST = 0.1;
/** How long they take to make room, as the film of a call in the design has it. */
export const GLIDES = 0.5;

/** Everybody who stands somewhere, and what they do there. */
export class Flowers {
  private minds: Mind[] = []; private readonly next = chance(11); private talks = 0; private last = 0; private quiet = 0; private pairs: [Mind, Mind] | null = null; private turns = 0;
  private readonly shadow: boolean; constructor(shadow = true) { this.shadow = shadow; }
  get size() { return this.minds.length; }
  /** Who is there now, and where each of them stands. `grown` puts them there at once; `first` is when the first comes up. */
  set(people: readonly Somebody[], stands: readonly Stand[], t: number, { grown = false, hurry, first = 0, high, fly, glide = false }: { grown?: boolean; /** Whoever leaves takes so much of the time. */ hurry?: number; first?: number; /** How far over the way there they fly; by itself it is as the way is long. */ high?: number; /** How long they are in the air. */ fly?: number; /** They make room without a hop, all of them in the same moment, and whoever comes grows where there is room then. */ glide?: boolean } = {}) {
    let late = 0; const goes = people.some((one) => !this.minds.some((mind) => mind.who.id === one.id && !mind.leaving)); const leaves = this.minds.some((mind) => !mind.leaving && !people.some((one) => one.id === mind.who.id)); /* Who is gone is under the ground before the others take the room. */ const from = glide && leaves && !goes ? t + 0.85 : t;
    for (const mind of this.minds) if (!mind.leaving && !people.some((one) => one.id === mind.who.id)) { mind.leaving = true; if (grown) mind.rig.until = 0; else mind.rig.leave(t + late++ * 0.13, hurry); }
    if (grown) this.minds = this.minds.filter((mind) => !mind.leaving);
    people.forEach((who, i) => {
      const stand = stands[i]; const mind = this.minds.find((one) => one.who.id === who.id && !one.leaving); if (!stand) return;
      if (mind) {
        const { rig } = mind; const far = Math.hypot(stand.x - rig.x.end, stand.y - rig.y.end);
        if (grown) { rig.x.set(stand.x); rig.y.set(stand.y); } else if (glide) { rig.x.to(from, GLIDES, stand.x, 'd'); rig.y.to(from, GLIDES, stand.y, 'd'); if (mind.stand.rx !== stand.rx || mind.stand.ry !== stand.ry) rig.look(Math.max(from, rig.until), 0.4, stand.rx, stand.ry, 'b'); rig.leavesAt.to(from, GLIDES, stand.leafAt ?? 0.42, 'd'); } else if (far > 1) { const land = rig.hop(Math.max(t, Math.min(t + 0.6, rig.until)) + late++ * 0.09, stand.x - rig.x.end, stand.y - rig.y.end, { high: high ?? Math.min(120 * stand.s, 30 * stand.s + far * 0.3), ...(fly ? { fly } : {}) }); rig.look(land + 0.2, 0.4, stand.rx, stand.ry); }
        for (const key of ['s', 'stem', 'bend'] as const) if (rig[key].end !== stand[key]) { if (grown) rig[key].set(stand[key]); else rig[key].to(from, glide ? GLIDES : 0.6, stand[key], 'd'); }
        if (who.here !== mind.who.here) { if (who.here) rig.wake(Math.max(t, rig.until), stand); else rig.doze(Math.max(t, Math.min(rig.until, t + 0.5))); }
        mind.who = who; mind.stand = stand; return;
      }
      const rig = new Rig(who.kind, stand, this.shadow); const born = t + Math.max(first, glide && this.minds.length ? GLIDES * 0.5 : 0) + late++ * 0.21;
      if (grown) { if (!who.here) { rig.open(t - 9, 0, { st: 0, d: 0.01 }); rig.rx.set(58); rig.ry.set(0); rig.heart.set(0.8); } } else rig.gone().grow(born, stand, who.here ? 1 : 0);
      this.minds.push({ who, rig, stand, born: grown ? t - 9 : born, leaving: false, phase: this.next() * 6.283, see: [new Spring(stand.rx), new Spring(stand.ry)], held: 0, sees: new Track(0), blinks: t + 2 + this.next() * 6, plays: t + 1.5, stroked: 0, voice: 0, idles: t + 5 + this.next() * 6, away: 0, minds: new Track(1) });
    });
    // They stand in the order they are told of in: what is said of the first of them, as how loud they are, is said of the same one here.
    const order = new Map(people.map((one, i) => [one.id, i])); const place = (mind: Mind) => (mind.leaving ? people.length : order.get(mind.who.id) ?? people.length); this.minds.sort((a, b) => place(a) - place(b));
    this.quiet = Math.max(this.quiet, t + first + late * 0.21 + 1.6);
  }
  /** The ground they stand on has another size: each of them is at the same place of it, and goes on from there. */
  moves(t: number, wide: number, down: number) { for (const { rig } of this.minds) { rig.x.set(rig.x.now(t) * wide); rig.y.set(rig.y.now(t) + down); } }
  private awake(mind: Mind, t: number) { return !mind.leaving && mind.who.here && t > mind.born + 1.3; }
  /** Two who stand near each other begin to speak: one says something, the other nods, answers, and now and then both laugh. */
  private converse(t: number) {
    const all = this.minds.filter((one) => this.awake(one, t) && one.rig.until < t); if (all.length < 2) { this.quiet = t + 2; return; }
    const one = all[Math.floor(this.next() * all.length)]; const near = all.filter((two) => two !== one).sort((a, b) => Math.hypot(a.stand.x - one.stand.x, a.stand.y - one.stand.y) - Math.hypot(b.stand.x - one.stand.x, b.stand.y - one.stand.y)); const two = near[Math.floor(this.next() * Math.min(2, near.length))];
    const face = (a: Mind, b: Mind) => { const [rx, ry] = aim(b.stand.x - a.stand.x, (b.stand.y - b.stand.stem * b.stand.s - (a.stand.y - a.stand.stem * a.stand.s)) * 0.7, a.stand.s); a.rig.look(t, 0.42, clamp(rx, -14, 34), clamp(ry, -40, 40), 'b'); };
    face(one, two); face(two, one); const seed = Math.floor(this.next() * 1e6); const said = 1.2 + this.next() * 1.1; one.rig.talk(t + 0.5, t + 0.5 + said, seed); const a = t + 0.6 + said; two.rig.nod(a - 0.7, 1 + Math.floor(this.next() * 2), 13); const back = 1 + this.next() * 0.9; two.rig.talk(a + 0.3, a + 0.3 + back, seed + 5); const b = a + 0.4 + back; one.rig.nod(b - 0.6, 1, 12);
    if (this.next() < 0.4) { one.rig.laugh(b + 0.1); two.rig.laugh(b + 0.26); } const end = b + 1; for (const mind of [one, two]) mind.rig.look(end, 0.5, mind.stand.rx, mind.stand.ry, 's'); this.talks = end + 0.5; this.pairs = [one, two]; this.quiet = end + 1.4 + this.next() * 3;
  }
  private hush(t: number) { if (!this.pairs || t > this.talks) { this.pairs = null; return; } for (const mind of this.pairs) if (!mind.leaving && mind.who.here) mind.rig.settle(t, mind.stand); this.pairs = null; this.talks = 0; }
  /** Nobody saw them for so long: they go on where they were. They breathe on from the same breath, and what each of them had in mind is as far off as it was, so that not all of them blink at once. */
  private rested(by: number) { for (const mind of this.minds) { mind.phase -= by * BREATH; mind.blinks += by; mind.idles += by; mind.plays += by; } this.quiet += by; }
  /** What happens between the last picture and this one. */
  step(t: number, { pointer = null, voices, plays = true, away = 0 }: { pointer?: Pointer | null; voices?: readonly number[]; plays?: boolean; /** Somebody looks for something on this side of it, -1 or 1: it looks the other way. */ away?: number } = {}) {
    const since = this.last ? t - this.last : 0.016; const dt = Math.min(LONGEST, since); if (since > LONGEST) this.rested(since - LONGEST); this.last = t; const near = pointer && !away && t - pointer.at < 3.2 ? pointer : null;
    if (near) this.hush(t); else if (!voices && t > this.quiet && t > this.talks) this.converse(t);
    // Only one of them jumps after the pointer: the one it comes nearest to.
    let nearest: Mind | null = null; if (near && plays) { let best = 260; for (const mind of this.minds) { if (!this.awake(mind, t)) continue; const s = mind.rig.s.at(t); const d = Math.hypot(near.x - mind.rig.x.at(t) - mind.rig.bend.at(t) * s, near.y - mind.rig.y.at(t) + mind.rig.stem.at(t) * s) / s; if (d < best) { best = d; nearest = mind; } } }
    const loud = voices ? voices.reduce((best, v, i) => (v > (voices[best] ?? 0) ? i : best), 0) : -1;
    this.minds.forEach((mind, i) => {
      const { rig, stand, see } = mind; const awake = this.awake(mind, t); const s = rig.s.now(t); let looks = false;
      if (awake && away !== mind.away) { mind.away = away; mind.idles = t + 4.5 + this.next() * 4; if (away) { rig.look(t, 0.5, 6, -away * 46, 'b'); rig.lean(t, 0.24, -away * 5, 'o').lean(t + 0.24, 0.4, 0, 's'); rig.leaf(t + 0.06, 0.2, 14, -14, 'o').leaf(t + 0.28, 0.3, 0, 0, 's'); } else rig.look(t, 0.45, stand.rx, stand.ry, 'b'); }
      // Left to itself it does something now and then; turned away it takes a quick look, and is not seen doing it.
      if (awake && !near && t > mind.idles && rig.until < t && t > this.talks && !voices) {
        mind.idles = t + 6 + this.next() * 8; if (mind.away) { rig.look(t, 0.2, 14, mind.away * 26, 'o'); rig.look(t + 0.5, 0.26, 6, -mind.away * 46, 's'); }
        else if (plays) { const which = Math.floor(this.next() * 5); if (which === 0) rig.stretch(t); else if (which === 1) rig.peers(t, stand.rx, stand.ry); else if (which === 2) rig.sways(t); else if (which === 3) rig.shakes(t); else rig.wave(t); }
      }
      if (awake && near) {
        const dx = near.x - (rig.x.now(t) + rig.bend.now(t) * s); const dy = near.y - (rig.y.now(t) - rig.stem.now(t) * s); looks = true;
        // The eyes of a cat: they hold a place, and are at the next one at once.
        if (t > mind.held) { const [rx, ry] = aim(dx, dy, s); if (Math.abs(rx - see[0].aim) + Math.abs(ry - see[1].aim) > 5) { see[0].aim = rx; see[1].aim = ry; mind.held = t + 0.07 + this.next() * 0.09; } }
        const far = Math.hypot(dx, dy) / s; if (plays && rig.until < t) {
          // It is stroked: it draws its petals in, and leans into the hand.
          if (far < 62 && near.speed < 260) { if (!mind.stroked) { mind.stroked = t; rig.open(t + 0.1, 0.62, { st: 0.006, d: 0.3, e: 's' }); rig.lean(t + 0.14, 0.3, 5, 's').lean(t + 0.44, 0.3, -4, 's').lean(t + 0.74, 0.3, 0, 's'); } }
          else if (mind.stroked) { mind.stroked = 0; rig.open(t, 1, { st: 0.012, d: 0.4 }); mind.plays = Math.max(mind.plays, t + 1.2); }
          // Something quick close by: it ducks, wriggles, and jumps after it.
          else if (mind === nearest && t > mind.plays && near.speed > 900) { rig.press(t, 0.18, 1.05, 0.88); rig.leaf(t, 0.2, -12, 12); for (let k = 0; k < 4; k++) rig.lean(t + 0.12 + k * 0.13, 0.13, k % 2 ? -3.4 : 3.4, 's'); const land = rig.hop(t + 0.66, 0, 0, { high: 70 * s, look: [clamp(see[0].aim, -10, 40), see[1].aim] }); if (this.next() < 0.4) rig.wave(land + 0.5); for (const one of this.minds) one.plays = Math.max(one.plays, t + 1.6 + this.next() * 2); mind.plays = t + 5 + this.next() * 5; }
        }
      } else if (mind.stroked) { mind.stroked = 0; rig.open(t, 1, { st: 0.012, d: 0.4 }); }
      if (awake && voices && !near && loud >= 0 && loud !== i && (voices[loud] ?? 0) > 0.12 && this.minds[loud]) { const other = this.minds[loud]; const [rx, ry] = aim(other.stand.x - stand.x, (other.stand.y - stand.y) * 0.5, s); see[0].aim = clamp(rx, -6, 26); see[1].aim = clamp(ry, -36, 36); looks = true; }
      if (looks !== mind.sees.end > 0.5) { if (looks && mind.sees.at(t) < 0.01) { see[0].x = rig.rx.now(t); see[1].x = rig.ry.now(t); see[0].v = 0; see[1].v = 0; } mind.sees.to(t, looks ? 0.25 : 0.7, looks ? 1 : 0, 's'); }
      const minds = rig.busy(t) && t < rig.until ? 0.25 : 1; if (minds !== mind.minds.end) mind.minds.to(t, 0.2, minds, 's');
      see[0].step(dt); see[1].step(dt); const said = voices?.[i] ?? 0; mind.voice += (said - mind.voice) * Math.min(1, dt * 22);
      if (awake && t > mind.blinks) { mind.blinks = t + 3.5 + this.next() * 6; if (rig.until < t && !mind.stroked && !(voices && said > 0.1)) rig.blink(t); }
      if (mind.leaving && t > rig.until) mind.born = Infinity;
    });
    this.minds = this.minds.filter((mind) => mind.born !== Infinity); this.turns += 1;
  }
  /** Everybody as they are, those at the back first. */
  poses(t: number, calm = false, /** How deep they breathe, from 0 to 1. */ deep = 1): { id: string; pose: Pose; x: number; y: number; s: number }[] {
    return this.minds.map((mind) => {
      const { rig, phase, see, who } = mind; const part = calm ? 0 : mind.sees.now(t); const breath = calm ? 0 : deep * (who.here ? 1 : 0.4); const w = t * BREATH + phase; const x = rig.x.now(t); const hop = mind.minds.now(t); const side = clamp(see[1].v * 0.012, -9, 9) * part;
      const pose = rig.pose(t, { rx: (see[0].x - rig.rx.at(t)) * part * hop, ry: (see[1].x - rig.ry.at(t)) * part * hop, lean: 1.3 * breath * Math.sin(w) + (see[1].x / 48) * 4.5 * part * hop, leaf: 2 * breath * Math.sin(w - 0.5) + side, voice: calm ? 0 : mind.voice });
      return { id: who.id, pose, x, y: rig.y.now(t), s: rig.s.now(t) };
    }).sort((a, b) => a.y - b.y);
  }
  /** Whether somebody moves in a way that every picture counts for. */
  busy(t: number): boolean { return this.minds.some((mind) => mind.leaving || mind.rig.busy(t) || mind.sees.busy(t) || (mind.sees.end > 0.5 && !(mind.see[0].still && mind.see[1].still)) || mind.voice > 0.02); }
  /** Somebody of whom it is known what they do now. */
  find(id: string): Rig | undefined { return this.minds.find((one) => one.who.id === id)?.rig; }
  /** Whose flower is at a place, the nearest to the eye first. */
  hit(x: number, y: number, t: number): string | null {
    for (const mind of [...this.minds].sort((a, b) => b.rig.y.at(t) - a.rig.y.at(t))) { const s = mind.rig.s.at(t); const top = mind.rig.y.at(t) - mind.rig.stem.at(t) * s; const cx = mind.rig.x.at(t) + mind.rig.bend.at(t) * s; if (Math.hypot(x - cx, y - top) < 105 * s || (Math.abs(x - mind.rig.x.at(t)) < 60 * s && y > top && y < mind.rig.y.at(t))) return mind.who.id; }
    return null;
  }
}
/** Which flower somebody is, always the same one: how many petals, and of which colour. */
const KINDS: readonly Kind[] = [{ n: 8, tint: 'white' }, { n: 8, tint: 'purple' }, { n: 4, tint: 'green' }, { n: 16, tint: 'white' }, { n: 8, tint: 'green' }, { n: 4, tint: 'purple' }, { n: 16, tint: 'purple' }, { n: 4, tint: 'white' }, { n: 8, tint: 'deep' }, { n: 16, tint: 'green' }];
export const kindOf = (number: number): Kind => KINDS[number % KINDS.length];
/** Places on his land for up to six, as the design has them; for more, further ones on the grass. Both are parts of its width. */
const PLACES: Record<number, readonly (readonly [number, number])[]> = {
  1: [[0.5, 0.3]], 2: [[0.355, 0.285], [0.645, 0.285]], 3: [[0.5, 0.165], [0.33, 0.305], [0.67, 0.305]], 4: [[0.5, 0.15], [0.305, 0.262], [0.695, 0.262], [0.5, 0.41]], 5: [[0.5, 0.12], [0.27, 0.245], [0.73, 0.245], [0.385, 0.375], [0.615, 0.375]], 6: [[0.42, 0.13], [0.6, 0.15], [0.25, 0.25], [0.75, 0.25], [0.4, 0.37], [0.6, 0.39]],
};
/** The grass of his painting as it lies: the brand's sparkle, its tips at the edges. */
const grass = (u: number, v: number) => { const a = Math.abs((u - 0.5) / 0.46); const b = Math.abs((v - 0.258) / 0.23); return Math.sqrt(a) + Math.sqrt(b) < 1.16 && a < 0.92 && b < 0.9; };
const spots = new Map<number, readonly (readonly [number, number])[]>();
function places(count: number): readonly (readonly [number, number])[] {
  if (PLACES[count]) return PLACES[count]; const had = spots.get(count); if (had) return had; const next = chance(count * 31 + 7); const pool: [number, number][] = []; while (pool.length < 700) { const p: [number, number] = [next(), next() * 0.6]; if (grass(...p)) pool.push(p); }
  const out: [number, number][] = [[0.5, 0.4]]; while (out.length < count) { let best = pool[0]; let far = -1; for (const p of pool) { const d = Math.min(...out.map((q) => Math.hypot(p[0] - q[0], (p[1] - q[1]) * 1.7))); if (d > far) { far = d; best = p; } } out.push(best); }
  spots.set(count, out); return out;
}
/** Where `count` people stand on the land when it is `wide`: they turn to its middle, and are smaller where there are many. */
export function onLand(count: number, wide: number): Stand[] {
  const size = (0.86 * wide) / 1080 * (count <= 6 ? 1 : Math.max(0.5, Math.sqrt(6 / count) * 1.04)); const next = chance(count + 3);
  return places(count).map(([u, v]) => ({ x: u * wide, y: v * wide, s: size, stem: count <= 6 ? 205 : mix(150, 235, next()), bend: (u - 0.5) * -60, rx: 14, ry: clamp((0.5 - u) * 110, -40, 40) }));
}
