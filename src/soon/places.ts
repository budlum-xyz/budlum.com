/**
 * The places of the world. In the beginning there was only the star, and round
 * it stones that did not know each other. It did not rule them: it made them
 * see one another, and wherever two of them saw the same, a cube came to rest.
 * That is how the floor was made, and it is not done yet. Every place here
 * shows a piece of that, and none of them says it: a cleft that two stones
 * close for whoever comes, a garden that leaves the ground with those who lie in
 * it, a stair that holds because somebody trusts it, a field that gets up when
 * the star looks at it, ground that listens, and the edge, where the floor is
 * laid under one's feet.
 *
 * All of it is reckoned from where the cubes lie, from the clock everybody has
 * and from who stands where. So it is the same for all who are there, and
 * nobody has to say it.
 */
import { BLOCK, COVER, type Bare, type Cell, type Heard, type Lay, type Moment, type One, type Plan, type Shown, type Slab, type Spot } from './land.ts';
import { around, clamp, ease, mix, noted, smooth, TAU, unit, type V3 } from './math.ts';
import { CELL, HERE, PERIOD, sparkle, TIP } from './plan.ts';
import { Spring } from './time.ts';

const cells = (v: number) => v / CELL; const heavy = (at = 0) => new Spring(at, 60, 11);
/** How far inside a sparkle that reaches `tip` cubes from its middle a cube lies, in cubes. */
const deepIn = (x: number, z: number, tip: number) => -sparkle((x + 0.5) / tip, (z + 0.5) / tip) * tip;
/** Every cube of such a sparkle, by its place from the middle. */
const cellsOf = (c: number, r: number, tip: number): { list: Int32Array; deep: Float32Array } => { const list: number[] = []; const deep: number[] = []; for (let z = -tip; z < tip; z++) for (let x = -tip; x < tip; x++) { const d = deepIn(x, z, tip); if (d > 0) { list.push(c + x, r + z); deep.push(d); } } return { list: Int32Array.from(list), deep: Float32Array.from(deep) }; };
const indexed = (list: ArrayLike<number>) => { const all = new Map<number, number>(); for (let i = 0; i < list.length; i += 2) all.set(keyed(list[i], list[i + 1]), i >> 1); return all; }; const keyed = (c: number, r: number) => (r + 1048576) * 2097152 + c + 1048576;
/** How near the nearest of them is, in cubes. */
const nearest = (people: readonly One[], c: number, r: number, which: (one: One) => boolean = () => true) => people.reduce((far, one) => (which(one) ? Math.min(far, Math.hypot(cells(one.x) - c, cells(one.z) - r)) : far), 1e9);
/** Where the star over the name is, for whoever looks up at it from the ground: a thread that goes there goes this way. */
const STAR: V3 = [0, 980, 3300];

/**
 * The star looks round. Again and again its light goes over the world,
 * from one side to the other: a stripe that lies along the way it shines.
 * `x` is the middle of it in the measure of the world, `there` how much of it there is.
 */
export const LOOKS = 100; const PASSES = 80; const FAR = 2300;
export function gaze(t: number): { x: number; there: number } { const u = (t % LOOKS) / PASSES; return u >= 1 ? { x: FAR, there: 0 } : { x: mix(FAR, -FAR, u), there: smooth(0, 0.08, u) * (1 - smooth(0.92, 1, u)) }; }
/** Seldom, and for everybody at once, every cube there is keeps its word: then the whole floor is in flower as far as one sees, and shuts again. */
export const KEEPS = 2160; const BLOOMS = 46;
export function kept(t: number): number { const u = t % KEEPS - (KEEPS - BLOOMS); return u <= 0 ? 0 : smooth(0, 14, u) * (1 - smooth(BLOOMS - 12, BLOOMS, u)); }

/** One side of a cube, thin as a card, that is not in the ground: where it belongs, how far it is from there, and how it hangs in the air while nobody needs it. */
class Word {
  readonly c: number; readonly r: number; readonly one: Spring; private readonly dice: readonly [number, number, number, number]; private readonly hangs: number; /** When it came to rest, on the clock. */ private rests = -99; private loose = true;
  constructor(c: number, r: number, hangs: number, salt: number) { this.c = c; this.r = r; this.hangs = hangs; this.one = heavy(hangs); this.dice = [0, 1, 2, 3].map((k) => noted(c * 3 + k, r * 5 - k, salt)) as unknown as Word['dice']; }
  /** How much it lies about, from nothing to one. */ get away(): number { return smooth(0.6, Math.min(15, Math.abs(this.hangs)), Math.abs(this.one.x)); }
  /** Whether somebody can stand on it. */ get holds(): boolean { return Math.abs(this.one.x) < 2.4; }
  /** Says whether it has just come to its place. */
  step(t: number, dt: number, wanted: boolean): boolean { const { one } = this; one.step(dt, wanted ? 0 : this.hangs); one.v = clamp(one.v, -150, 150); if (Math.abs(one.x) > Math.min(8, 0.6 * Math.abs(this.hangs))) this.loose = true; else if (this.loose && Math.abs(one.x) < 0.7) { this.loose = false; this.rests = t; return true; } return false; }
  show({ t, calm }: Moment, high: number, into: Shown, kind: number) {
    const { away, dice: [p, q, s, u] } = this; const sways = calm ? 0 : away; const late = t - this.rests; const [x, z] = [(this.c + 0.5) * CELL, (this.r + 0.5) * CELL]; /* As a wind goes over a field. */ const wave = Math.sin(t * 0.8 - this.c * 0.42 - this.r * 0.27);
    /* They do not lie in a heap: each hangs over its own place, beside the next, and all of them tip as one, one after another. */ into.loose.push({ at: [x, high - 0.3 + this.one.x + sways * 1.1 * wave, z], size: CELL * (1 - 0.14 * away), axis: unit([0.42 + 0.2 * (p - 0.5), 0.1 * (s - 0.5), -0.27 + 0.2 * (q - 0.5)]), turn: away * (0.16 + 0.12 * u) + sways * 0.24 * wave, kind, open: 0.6 * away, glow: late >= 0 && late < 2 ? 0.6 * Math.exp(-late * 3.4) : 0, made: 2 });
  }
}

/** A cleft in the floor. Its walls are of the blocks that lie under the cubes, and go down by steps. Over its middle a way is laid for whoever comes, word by word, and two stones see to it. */
export class Rift implements Spot {
  readonly name = 'rift'; readonly c: number; readonly r: number; readonly round: number; private readonly long: number; private readonly wide: number; readonly deep: number; private readonly flips: boolean; private readonly seed: number;
  /** The cubes of the way over it, each with how far along it lies. */ private readonly way: { word: Word; a: number; u: number }[] = []; private span = 0; private hung: Slab[] = []; private readonly stones: { at: V3; yaw: Spring; tip: Spring; sees: number }[] = []; private heard: Heard[] = []; /** Where both of them look. */ private goal: V3 | null = null; private readonly starts: number;
  /** Down there, a long way along, lies something of the star; how much it is awake, and how far its song has gone. */ readonly gem: V3; private wakes = 0; private song = -1; private last = -1;
  constructor(c: number, r: number, { long = 150, wide = 22, deep = 14, flips = false, seed = 0 } = {}) {
    this.c = c; this.r = r; this.round = long + 6; this.long = long; this.wide = wide; this.deep = deep; this.flips = flips; this.seed = seed;
    const list: { a: number; b: number }[] = []; for (let a = -4; a < 4; a++) for (let b = -wide - 16; b < wide + 16; b++) if (this.carved(a, b) < 0) list.push({ a, b }); const from = Math.min(...list.map(({ b }) => b)); this.starts = from; this.span = Math.max(...list.map(({ b }) => b)) - from + 1;
    for (const { a, b } of list) { const [x, z] = this.back(a, b); this.way.push({ word: new Word(x, z, CELL * this.carved(a, b) * (0.3 + 0.35 * noted(x, z, 401 + seed)), 402), a, u: b - from }); }
    for (const [a, b] of [[-9, from - 3], [9, from + this.span + 2]] as const) { const [x, z] = this.back(a, b); this.stones.push({ at: [(x + 0.5) * CELL, 74, (z + 0.5) * CELL], yaw: new Spring(0, 14, 5.6), tip: new Spring(0, 18, 6.4), sees: 0 }); }
    const far = Math.round(long * 0.46 * (seed > 3 ? -1 : 1)); const [x, z] = this.back(far, Math.round(this.bend(far))); this.gem = [(x + 0.5) * CELL, this.carved(far, Math.round(this.bend(far))) * CELL, (z + 0.5) * CELL];
  }
  private own(c: number, r: number): [number, number] { return this.flips ? [r - this.r, c - this.c] : [c - this.c, r - this.r]; }
  private back(a: number, b: number): [number, number] { return this.flips ? [this.c + b, this.r + a] : [this.c + a, this.r + b]; }
  /** Where its middle is, as far along it as that. */
  private bend(a: number): number { const far = Math.abs(a); const { seed } = this; return far < 6 ? 0 : (9 * Math.sin(a / 31 + seed) + 4 * Math.sin(a / 13 + 1 + seed * 2) - 9 * Math.sin(seed) - 4 * Math.sin(1 + seed * 2)) * smooth(6, 30, far); }
  /** How deep it is there, in cubes; `a` goes along it and `b` across. */
  private carved(a: number, b: number): number {
    const far = Math.abs(a); if (far >= this.long) return 0; const half = this.wide * (1 - smooth(this.long * 0.52, this.long, far)); const d = half - Math.abs(b + 0.5 - this.bend(a)); if (d <= 0) return 0;
    /* Its walls are steps, one cube each, so that whoever goes on straight goes down and up again; and between them there is a ledge every now and then. */
    return -Math.ceil(Math.min(this.deep, Math.min(d, 5) + clamp(d - 7.5, 0, 4) + Math.max(0, d - 14)));
  }
  lies(c: number, r: number): number | null { const [a, b] = this.own(c, r); if (Math.abs(a) >= this.long || Math.abs(b) > this.wide + 15) return null; const deep = this.carved(a, b); return deep || (Math.abs(b) < this.wide + 6 && Math.abs(a) < this.long * 0.9) ? deep : null; }
  look(c: number, r: number, high: number, out: Cell) {
    if (high > -CELL * 0.5) return; const [a, b] = this.own(c, r); if (Math.abs(a) < this.long && Math.abs(b) <= this.wide + 15) out.cover = COVER.plain;
  }
  step(now: Moment) {
    const { t, dt, people } = now; this.heard = []; const at = people.map((one) => { const [a, b] = this.own(cells(one.x), cells(one.z)); return { a, u: b - this.starts, y: one.y, fast: one.fast }; }).filter((one) => one.y > -2.2 * CELL && Math.abs(one.a) < 16); const [here, there] = [at.some((one) => one.u < 3 && one.u > -14), at.some((one) => one.u > this.span - 3 && one.u < this.span + 14)];
    /* Two who stand on both sides see the same: then all of it is there at once. */ const both = here && there; this.hung = []; const comes: number[] = [0, 0, 0]; let sounds = 0;
    for (const { word, a, u } of this.way) { let wanted = both; if (!wanted) for (const who of at) if (Math.hypot(Math.max(0, Math.abs(a + 0.5 - who.a) - 4), u - who.u) < 7.5 + who.fast * 0.1 + 2.5 * noted(word.c, word.r, 7)) { wanted = true; break; } if (word.step(t, dt, wanted) && sounds < 2) { sounds += 1; this.heard.push({ x: (word.c + 0.5) * CELL, z: (word.r + 0.5) * CELL, far: 0.8, hard: 0 }); } const { x } = word.one; if (wanted && x < -0.8 && x > -26) { comes[0] += (word.c + 0.5) * CELL; comes[1] += (word.r + 0.5) * CELL; comes[2] += 1; } if (word.holds) this.hung.push({ c: word.c, r: word.r, low: x - 0.6, high: Math.abs(x) < 0.02 ? 0 : x, own: true }); }
    /* The stones turn to whoever is there, as one turns to somebody who speaks. */ const [mx, , mz] = this.stones[0].at; const [nx, , nz] = this.stones[1].at; const near = people.filter((one) => Math.hypot(one.x - (mx + nx) / 2, one.z - (mz + nz) / 2) < 420).sort((p, q) => Math.hypot(p.x - mx, p.z - mz) - Math.hypot(q.x - mx, q.z - mz))[0];
    for (const [i, one] of this.stones.entries()) { const [x, y, z] = one.at; const to = near ? [near.x - x, near.y + 26 - y, near.z - z] : [Math.sin(i * 3 + t * 0.05), 0, Math.cos(i * 3 + t * 0.05)]; one.yaw.aim = one.yaw.x + around(Math.atan2(to[0], to[2]) - one.yaw.x); one.tip.aim = near ? Math.atan2(to[1], Math.hypot(to[0], to[2])) * 0.8 : 0; one.yaw.step(dt); one.tip.step(dt); one.sees += ((at.length ? 1 : 0) - one.sees) * ease(2.6, dt); }
    /* What both look at is where the next cube comes; and if none comes, it is whoever they see. */ const who = people.find((p) => { const [a, b] = this.own(cells(p.x), cells(p.z)); return Math.abs(a) < 18 && Math.abs(b) < this.wide + 18 && p.y > -14; }); const goal: V3 | null = comes[2] ? [comes[0] / comes[2], -1, comes[1] / comes[2]] : who ? [who.x, who.y + 3, who.z] : null; if (goal) { const k = ease(7, dt); const had = this.goal ?? goal; this.goal = [mix(had[0], goal[0], k), mix(had[1], goal[1], k), mix(had[2], goal[2], k)]; }
    /* It wakes for whoever stays with it, and its song goes along the walls, both ways. */ const [gx, gy, gz] = this.gem; const stays = people.some((one) => Math.hypot(one.x - gx, one.z - gz) < 5.5 * CELL && Math.abs(one.y - gy) < 24 && one.rest > 0.7); this.wakes += ((stays ? 1 : 0) - this.wakes) * ease(stays ? 1.4 : 0.35, dt); if (stays && this.wakes > 0.6 && this.song < 0) { this.song = 0; this.last = -1; } if (this.song >= 0) { this.song += dt; const far = Math.floor(this.song / 0.16); if (far !== this.last) { this.last = far; const from = this.flips ? cells(gz) - this.r : cells(gx) - this.c; for (const s of far ? [-1, 1] : [1]) { const a = from + s * far * 3.4; if (Math.abs(a) > this.long * 0.92) continue; const [c, r] = this.back(Math.round(a), Math.round(this.bend(a))); this.heard.push({ x: c * CELL, z: r * CELL, far: 13, hard: far < 2 ? 0.3 : 0 }); } } if (this.song > 11) this.song = stays ? 11 : -1; }
  }
  slabs(): readonly Slab[] { return this.hung; }
  shows(now: Moment, into: Shown) {
    const { t, calm } = now; into.heard.push(...this.heard); const [one, two] = this.stones; const bob = (i: number) => (calm ? 0 : 3.2 * Math.sin(t * 0.55 + i * 2.1)); for (const [i, { at, yaw, tip }] of this.stones.entries()) into.stones.push({ at: [at[0], at[1] + bob(i), at[2]], size: 23, yaw: yaw.x, tip: tip.x, cut: i ? 3 : 1 }); for (const { word } of this.way) word.show(now, 0, into, Math.floor(noted(word.c, word.r, 403) * 4));
    const sees = Math.min(one.sees, two.sees); if (sees > 0.01 && this.goal) { for (const [i, { at }] of this.stones.entries()) into.threads.push({ from: [at[0], at[1] + bob(i), at[2]], to: this.goal, there: sees }); into.lamps.push({ at: [this.goal[0], this.goal[1] + 9, this.goal[2]], round: 74, there: 0.6 * sees, kind: 1 }); into.threads.push({ from: [one.at[0], one.at[1] + bob(0), one.at[2]], to: [two.at[0], two.at[1] + bob(1), two.at[2]], there: 0.35 * sees }); }
    /* Down there it is not dark. */ for (const a of [0, -0.38, 0.38]) { const far = Math.round(a * this.long); const [x, z] = this.back(far, Math.round(this.bend(far))); into.lamps.push({ at: [x * CELL, -this.deep * CELL + 24, z * CELL], round: a ? 170 : 200, there: a ? 0.6 : 0.8, kind: a < 0 ? 3 : a ? 1 : 0 }); }
    const [gx, gy, gz] = this.gem; const w = this.wakes; into.stones.push({ at: [gx, gy + mix(3, 21, w) + (calm ? 0 : 1.6 * w * Math.sin(t * 0.9)), gz], size: mix(6, 9, w), yaw: calm ? 0.4 : 0.4 + this.song * 0.5 * w, tip: mix(1.1, 0, w), cut: -1 }); into.lamps.push({ at: [gx, gy + 16, gz], round: mix(46, 170, w), there: mix(0.5, 1.2, w), kind: 1 }); if (w > 0.25) into.threads.push({ from: [gx, gy + 20, gz], to: [mix(gx, STAR[0], w), mix(gy, STAR[1], w), mix(gz, STAR[2], w)], there: smooth(0.25, 1, w) * 0.8 });
  }
}

/** How high a garden goes that leaves the ground. */ const HIGHEST = 112;
/** A garden that leaves the ground. Whoever stays in it for a while, among the flowers, is carried up with all of it: the cubes, and the blocks under them. It comes down again when nobody is on it. */
export class Rising implements Spot {
  readonly name = 'rising'; readonly c: number; readonly r: number; readonly round = TIP + 2; readonly live: Int32Array; private readonly thick: Float32Array; private readonly index: Map<number, number>; /** How far it is up, and how fast it goes. */ lift = 0; private v = 0; private closes = 0; private first = true; private last = -1e9; private hung: Slab[] = []; private heard: Heard[] = [];
  constructor(i: number, j: number) { this.c = (i + 0.5) * PERIOD; this.r = (j + 0.5) * PERIOD; const { list, deep } = cellsOf(this.c, this.r, TIP); this.live = list; this.index = indexed(list); this.thick = deep.map((d, k) => 2 + Math.floor(d * 1.15 + noted(list[k * 2], list[k * 2 + 1], 411) * 1.3)); }
  private in_(one: One, more = 0) { return deepIn(cells(one.x) - this.c - 0.5, cells(one.z) - this.r - 0.5, TIP) > -more; }
  lies(c: number, r: number): number | null { return deepIn(c - this.c, r - this.r, TIP) > -1 ? 0 : null; }
  look(c: number, r: number, high: number, out: Cell) { if (high < -CELL * 0.4 && this.index.has(keyed(c, r))) out.cover = COVER.plain; }
  step({ t, dt, people, calm }: Moment) {
    /* Whoever comes when it is up already finds it there: those who stand on it say how high that is. */ if (Math.abs(t - this.last) > 2) this.first = true; this.last = t; if (this.first) { const there = people.filter((one) => this.in_(one, 0.6)); const up = Math.min(HIGHEST, Math.max(0, ...there.filter((one) => !one.flies && one.y > 14).map((one) => one.y))); if (there.length) this.first = false; if (up || !there.length) { this.lift = up; this.v = 0; } }
    this.heard = []; const on = people.filter((one) => this.in_(one, 0.6) && one.y > this.lift - 9); const under = people.filter((one) => this.in_(one, 2) && one.y <= this.lift - 9);
    const rests = on.some((one) => one.rest > 3.2 && deepIn(cells(one.x) - this.c - 0.5, cells(one.z) - this.r - 0.5, TIP) > 1.1); const stays = on.length > 0 && (rests || this.lift > 3); const top = calm && !on.some((one) => !one.flies && one.y > 40) ? 34 : HIGHEST; const least = under.length ? Math.max(...under.map((one) => one.y)) + 128 : 0; const was = this.lift;
    /* It does not want to leave at first; and it does not come down on anybody. */ const speed = stays ? (this.lift < top ? mix(2.4, 13, smooth(1, 16, this.lift)) * smooth(top, top - 14, this.lift) + 0.05 : 0) : this.lift > 0 ? -mix(3, 17, smooth(0, 26, this.lift)) * (under.length ? smooth(least, least + 20, this.lift) : 1) : 0; this.v += (speed - this.v) * ease(this.lift < least ? 9 : 1.5, dt); this.lift = Math.max(0, was >= least ? least : 0, this.lift + this.v * dt); if (this.lift === least) this.v = Math.max(0, this.v); if (this.lift === 0) this.v = Math.max(0, this.v); this.closes = this.lift > 0.02 ? 1.6 : Math.max(0, this.closes - dt); if ((was > 0) !== (this.lift > 0) || (was > CELL) !== (this.lift > CELL)) this.heard.push({ x: this.c * CELL, z: this.r * CELL, far: 16, hard: 0.6 });
    this.hung = []; if (this.closes <= 0) return; const sway = calm ? 0 : 0.9 * smooth(20, 70, this.lift) * Math.sin(t * 0.6); const shakes = this.lift < 2.4 && this.v > 0 && !calm ? 0.22 * Math.sin(t * 37) : 0; const high = this.lift + sway + shakes * smooth(0, 0.4, this.lift); for (let i = 0; i < this.thick.length; i++) this.hung.push({ c: this.live[i * 2], r: this.live[i * 2 + 1], low: high - this.thick[i] * CELL, high });
  }
  goes(_c: number, _r: number, i: number): number { return this.lift > 0.02 ? -this.thick[i] * CELL : 0; }
  slabs(): readonly Slab[] { return this.hung; }
  shows({ t, calm }: Moment, into: Shown) {
    into.heard.push(...this.heard); if (this.lift < 0.5) return; const up = smooth(1, 60, this.lift); const [x, z] = [this.c * CELL, this.r * CELL]; into.lamps.push({ at: [x, 6, z], round: 130, there: 1.1 * up, kind: 0 }, { at: [x, this.lift - 52, z], round: 90, there: 0.8 * up, kind: 1 });
    /* And over it cards come along, in a ring, and go back when it does. */ for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12 + (calm ? 0 : t * 0.08); const far = CELL * (13.5 + 2.5 * noted(i, this.c, 5)); into.loose.push({ at: [x + Math.sin(a) * far, this.lift * (0.35 + 0.4 * noted(i, this.r, 6)) + (calm ? 0 : 2 * Math.sin(t * 0.8 + i)), z + Math.cos(a) * far], size: CELL * smooth(0, 0.3, up), axis: unit([noted(i, 1, 8) - 0.5, 0.2, noted(i, 2, 8) - 0.5]), turn: 0.7 + (calm ? 0 : 0.4 * Math.sin(t * 0.5 + i * 2)), kind: i % 4, open: 0.6, glow: 0, made: 2 }); }
    /* And stones that saw it hold it: four threads from its tips. */ for (let k = 0; k < 4; k++) { const a = (k * TAU) / 4; const at: V3 = [x + Math.sin(a) * 104, this.lift + 66 + 22 * (k % 2), z + Math.cos(a) * 104]; into.stones.push({ at, size: 9 * up, yaw: a + Math.PI, tip: -0.3, cut: k }); into.threads.push({ from: at, to: [x + Math.sin(a) * TIP * CELL * 0.92, this.lift, z + Math.cos(a) * TIP * CELL * 0.92], there: up * 0.8 }); }
  }
}

/** A stair that nothing holds. Its cubes lie about in the air as words that nobody has said yet; those ahead of somebody who climbs come together just in time, and those far behind them are loose again. It goes round a thread of light, up to a piece of land that hangs on it, and there a star turns. */
export class Stair implements Spot {
  readonly name = 'stair'; readonly c: number; readonly r: number; readonly round = 16; private readonly steps: { words: readonly Word[]; high: number; kind: number; comes: number }[] = []; private readonly isle: Slab[] = []; private hung: Slab[] = []; private readonly many: number; private readonly begins: number; private readonly turns = 0.28; private heard: Heard[] = []; /** How long somebody has been up there now. */ stood = 0; private answers = -1;
  constructor(c: number, r: number, many = 26) {
    this.c = c; this.r = r; this.many = many; const last = -Math.PI / 2; this.begins = last - this.turns * many;
    for (let n = 0; n < many; n++) { const a = this.begins + this.turns * n; const [co, si] = [Math.cos(a), Math.sin(a)]; const words: Word[] = []; for (let z = -14; z < 14; z++) for (let x = -14; x < 14; x++) { const [px, pz] = [x + 0.5, z + 0.5]; if (Math.abs(px * co + pz * si - 10.6) < 2.1 && Math.abs(pz * co - px * si) < 1.75) words.push(new Word(c + x, r + z, 5 + 7 * noted(n * 3 + x, c + z, 421), 422 + n)); } this.steps.push({ words, high: (n + 1) * CELL, kind: n % 4, comes: 0 }); }
    const top = (many + 1) * CELL; const { list, deep } = cellsOf(c, r, 9); deep.forEach((d, i) => this.isle.push({ c: list[i * 2], r: list[i * 2 + 1], low: top - (1 + Math.floor(d * 1.1)) * CELL, high: top })); for (let z = -13; z < -6; z++) for (let x = -1; x <= 2; x++) if (deepIn(x, z, 9) <= 0) this.isle.push({ c: c + x, r: r + z, low: top - CELL, high: top });
  }
  /** Where the top of it is. */ get top(): V3 { return [this.c * CELL, (this.many + 1) * CELL, this.r * CELL]; }
  lies(c: number, r: number): number | null { return Math.hypot(c + 0.5 - this.c, r + 0.5 - this.r) < 16 ? 0 : null; }
  look(c: number, r: number, high: number, out: Cell) { const far = Math.hypot(c + 0.5 - this.c, r + 0.5 - this.r); /* Up there it is a garden. */ if (high > this.many * CELL) { const dice = noted(c, r, 423); out.open = 1; out.flower = far < 1.5 ? 1 : dice < 0.3 ? 1 : dice < 0.66 ? 0.56 : 0; out.kind = far < 1.5 ? 1 : dice < 0.3 ? 3 : 0; return; } if (far < 5) { out.open = smooth(5, 1.5, far); out.glow = 0.5 * smooth(5, 1.5, far); } }
  /** Which step somebody is on, or nearest to. */
  private on(one: One): number | null { const [x, z] = [cells(one.x) - this.c, cells(one.z) - this.r]; const far = Math.hypot(x, z); if (far > 22) return null; const h = one.y / CELL - 1; if (h > this.many - 1.5 && far < 13) return this.many; if (h < 0.5) return 0; const round_ = TAU / this.turns; const a = (((Math.atan2(z, x) - this.begins) % TAU) + TAU) % TAU / this.turns; return a + round_ * Math.round((h - a) / round_); }
  step(now: Moment) {
    const { t, dt, people } = now; this.heard = []; const at = people.map((one) => this.on(one)).filter((n): n is number => n !== null); this.hung = [...this.isle]; const up = people.some((one) => one.y > (this.many - 0.5) * CELL && Math.hypot(cells(one.x) - this.c, cells(one.z) - this.r) < 6); this.stood = up ? this.stood + dt : 0; if (this.stood > 3 && this.answers < 0) this.answers = 0; if (this.answers >= 0) { const was = this.answers; this.answers += dt; for (let k = 0; k < 4; k++) if (was <= k * 0.7 && this.answers > k * 0.7) this.heard.push({ x: this.c * CELL, z: this.r * CELL, far: 22, hard: k ? 0 : 0.4 }); if (!up) this.answers = -1; }
    this.steps.forEach((step, n) => { const held = at.some((p) => n > p - 6 && n < p + 8.5); step.words.forEach((word) => { word.step(t, dt, held); if (word.one.x < 0) { word.one.x = 0; word.one.v *= -0.24; } if (word.holds) this.hung.push({ c: word.c, r: word.r, low: step.high - 0.6, high: step.high + (word.one.x < 0.02 ? 0 : word.one.x), own: true }); }); });
  }
  slabs(): readonly Slab[] { return this.hung; }
  shows(now: Moment, into: Shown) {
    const { t, calm } = now; into.heard.push(...this.heard); const [x, y, z] = this.top; const w = smooth(0, 1.4, this.answers); const turn = calm ? 0.4 : t * 0.16; into.stones.push({ at: [x, y + 50 + 8 * w + (calm ? 0 : 2.6 * Math.sin(t * 0.7)), z], size: mix(15, 19, w), yaw: turn, tip: 0, cut: -1 }); into.lamps.push({ at: [x, y + 36, z], round: mix(140, 220, w), there: mix(0.9, 1.5, w), kind: 1 }, { at: [x, 14, z], round: 110, there: 0.8, kind: 0 }); for (const { words, high, kind } of this.steps) for (const word of words) word.show(now, high, into, kind);
    into.threads.push({ from: [x, 0, z], to: [x, y - 6 * CELL, z], there: 0.9 }, { from: [x, y, z], to: [x, y + 50, z], there: 0.7 });
    /* Whoever stands up there is seen: a thread goes from it to the star over the name. */ const long_ = smooth(0.6, 3.4, this.answers); if (long_ > 0.01) into.threads.push({ from: [x, y + 56, z], to: [mix(x, STAR[0], long_), mix(y + 56, STAR[1], long_), mix(z, STAR[2], long_)], there: 1 });
  }
}

/** A field of cubes that sleep until the star looks at them. Then they get up one row after another, as high as they can, and lie down again when it has gone by. Whoever stands among them is carried over it as over a wave. */
export class Tide implements Spot {
  readonly name = 'tide'; readonly c: number; readonly r: number; readonly round: number; readonly live: Int32Array; private readonly rests: Float32Array; private readonly much: Float32Array; private readonly index: Map<number, number>; private now = { t: -1, x: 0, there: 0, calm: false };
  constructor(c: number, r: number, round = 42) { this.c = c; this.r = r; this.round = round; const list: number[] = []; const rests: number[] = []; const much: number[] = []; for (let z = -round; z < round; z++) for (let x = -round; x < round; x++) { const far = Math.hypot(x + 0.5, z + 0.5) / round; const edge = 1 - smooth(0.62, 1, far + 0.14 * (noted(c + x, r + z, 431) - 0.5)); if (edge <= 0.02) continue; list.push(c + x, r + z); const dice = noted(c + x, r + z, 432); rests.push(edge > 0.4 && dice < 0.13 ? 1 : 0); much.push(edge * (0.92 + 0.1 * noted((c + x) >> 1, (r + z) >> 2, 433))); } this.live = Int32Array.from(list); this.rests = Float32Array.from(rests); this.much = Float32Array.from(much); this.index = indexed(list); }
  lies(c: number, r: number): number | null { const i = this.index.get(keyed(c, r)); return i === undefined ? null : this.rests[i]; }
  /** How high the wave is that many cubes before or behind its middle: it comes gently and goes more quickly. */
  static wave(d: number): number { return d > 0 ? 1 - smooth(0, 17, d) : 1 - smooth(0, 25, -d); }
  step({ t, calm }: Moment) { const { x, there } = gaze(t); this.now = { t, x: cells(x), there, calm }; }
  goes(c: number, _r: number, i: number): number { const { x, there, calm } = this.now; const d = x - c - 0.5; const wave = d > 26 || d < -26 ? 0 : Tide.wave(d); return CELL * (this.rests[i] * (1 - wave) + (calm ? 1.6 : 6.4) * wave * there * this.much[i]); }
  /** What gets up shows itself. */
  look(c: number, r: number, high: number, out: Cell) { if (high < CELL * 0.4 || !this.index.has(keyed(c, r))) return; const up = smooth(0.4, 5.6, high / CELL); out.open = up; if (up > 0.5) { out.flower = smooth(0.5, 1, up) * (noted(c, r, 434) < 0.3 ? 0.9 : 0.5); out.kind = Math.floor(noted(c >> 2, r >> 2, 435) * 4); } out.glow = 0.3 * up; }
  shows({ t }: Moment, into: Shown) { const { x, there } = gaze(t); const near = there * (1 - smooth(this.round * CELL, (this.round + 24) * CELL, Math.abs(x - this.c * CELL))); if (near > 0.01) into.lamps.push({ at: [x, 60, this.r * CELL], round: 230, there: 1.1 * near, kind: 1 }); }
}

/** Ground that listens. The nearer somebody comes to its middle the further it gives way, ring after ring, and opens; and at the bottom of it is a piece of the star. When they leave it comes up behind them. */
export class Well implements Spot {
  readonly name = 'well'; readonly c: number; readonly r: number; readonly round: number; readonly live: Int32Array; private readonly far: Float32Array; private readonly deepest: number; private readonly open = new Spring(0, 7, 4.6); private first = true; private stays = 0; private heard: Heard[] = [];
  constructor(c: number, r: number, round = 25, deepest = 11) { this.c = c; this.r = r; this.round = round; this.deepest = deepest; const list: number[] = []; const far: number[] = []; for (let z = -round; z < round; z++) for (let x = -round; x < round; x++) { const d = Math.hypot(x + 0.5, z + 0.5); if (d < round) { list.push(c + x, r + z); far.push(d); } } this.live = Int32Array.from(list); this.far = Float32Array.from(far); }
  lies(c: number, r: number): number | null { return Math.hypot(c + 0.5 - this.c, r + 0.5 - this.r) < this.round ? 0 : null; }
  look(c: number, r: number, high: number, out: Cell) { const far = Math.hypot(c + 0.5 - this.c, r + 0.5 - this.r); if (far >= this.round) return; if (high > -CELL * 0.4) { /* A faint ring says that it hears. */ if (far > this.round - 2.4) out.open = Math.max(out.open, 0.55); return; } const deep = clamp(-high / CELL / this.deepest); out.open = 0.35 + 0.65 * deep; out.glow = 0.55 * deep * deep; if (deep > 0.5) { out.flower = smooth(0.5, 1, deep); out.kind = Math.floor(Math.atan2(r + 0.5 - this.r, c + 0.5 - this.c) / (TAU / 4) + 4.5) % 4; } }
  step({ dt, people }: Moment) { this.heard = []; const near = 1 - smooth(4, this.round + 1, nearest(people, this.c, this.r)); if (this.first) { this.first = false; this.open.x = near; } this.open.step(dt, near); const was = this.stays; this.stays = people.some((one) => one.rest > 0.6 && Math.hypot(cells(one.x) - this.c, cells(one.z) - this.r) < 4.5) && this.open.x > 0.9 ? this.stays + dt : 0; for (let k = 0; k < 3; k++) if (was <= 1.2 + k && this.stays > 1.2 + k) this.heard.push({ x: this.c * CELL, z: this.r * CELL, far: 30, hard: k ? 0 : 0.35 }); }
  /** One cube down for every two towards the middle, as far as it is open. */
  goes(c: number, r: number, i: number): number { const deep = Math.max(0, this.round - 1.5 - this.far[i]) * 0.56; const now = this.deepest * clamp(this.open.x * 1.08); /* Not all of a ring goes at once. */ const own = now - 1.1 * noted(c, r, 441) * (1 - this.open.x); return -CELL * Math.floor(Math.max(0, Math.min(deep, own, this.deepest)) + 1e-6); }
  shows({ t, calm }: Moment, into: Shown) { into.heard.push(...this.heard); const open = clamp(this.open.x); if (open < 0.02) return; const [x, z] = [this.c * CELL, this.r * CELL]; const floor = -this.deepest * CELL * clamp(open * 1.08); const w = smooth(1, 3, this.stays); const high = floor + mix(-16, 15 + (calm ? 0 : 1.4 * Math.sin(t)), smooth(0.35, 0.95, open)) + 34 * w; into.stones.push({ at: [x, high, z], size: 11, yaw: calm ? 0 : t * 0.3, tip: 0, cut: -1 }); into.lamps.push({ at: [x, floor + 22, z], round: 160, there: open * mix(1, 1.6, w), kind: 1 }); if (w > 0.02) into.threads.push({ from: [x, high, z], to: [mix(x, STAR[0], w), mix(high, STAR[1], w), mix(z, STAR[2], w)], there: w }); }
}

/** A hill in the shape of the sparkle, far out where the floor is not done. Whoever stands on the middle of it for a moment sees that it is a flower. */
export class Crown implements Spot {
  readonly name = 'crown'; readonly c: number; readonly r: number; readonly round: number; readonly live: Int32Array; private readonly shut: Float32Array; private readonly wide: Float32Array; private readonly index: Map<number, number>; readonly open = new Spring(0, 5, 3.6); private held = 0; private heard: Heard[] = [];
  constructor(c: number, r: number, tip = 30) {
    this.c = c; this.r = r; this.round = tip + 4; const { list, deep } = cellsOf(c, r, tip); this.live = list; this.shut = deep.map((d) => Math.min(7, 1 + Math.floor(d / 1.9))); this.index = indexed(list);
    /* Open, its middle lies low and its four tips are petals: they rise to the outside, and bend down again at their ends. */ this.wide = deep.map((d, i) => { const [x, z] = [list[i * 2] + 0.5 - c, list[i * 2 + 1] + 0.5 - r]; const far = Math.hypot(x, z) / tip; return Math.round(far < 0.2 ? 0 : 9 * smooth(0.18, 0.62, far) * (1 - 0.72 * smooth(0.66, 1, far)) * mix(0.55, 1, smooth(0, 3, d))); });
  }
  lies(c: number, r: number): number | null { const i = this.index.get(keyed(c, r)); return i === undefined ? (Math.hypot(c - this.c, r - this.r) < 13 ? 0 : null) : this.shut[i]; }
  look(c: number, r: number, high: number, out: Cell) { if (!this.index.has(keyed(c, r))) return; const [x, z] = [c + 0.5 - this.c, r + 0.5 - this.r]; const open = clamp(this.open.x); const heart = Math.hypot(x, z) < this.round * 0.19; out.open = 1; out.flower = mix(noted(c, r, 461) < 0.24 ? 0.5 : 0, 1, open); out.kind = heart ? 1 : Math.abs(x) > Math.abs(z) ? 3 : 0; out.glow = open * (heart ? 0.5 : 0.12); void high; }
  step({ dt, people }: Moment) { this.heard = []; const near = nearest(people, this.c, this.r); const was = this.held; this.held = near < 6 ? this.held + dt : near < this.round ? this.held : 0; this.open.step(dt, this.held > 1.6 ? 1 : 0); if (was <= 1.6 && this.held > 1.6) this.heard.push({ x: this.c * CELL, z: this.r * CELL, far: 32, hard: 1 }); }
  /** While it opens or shuts. */ fades(): boolean { return Math.abs(this.open.v) > 0.004; }
  goes(_c: number, _r: number, i: number): number { return CELL * mix(this.shut[i], this.wide[i], clamp(this.open.x, 0, 1.04)); }
  shows({ t, calm }: Moment, into: Shown) { into.heard.push(...this.heard); const open = clamp(this.open.x); const [x, z] = [this.c * CELL, this.r * CELL]; into.stones.push({ at: [x, mix(96, 62, open) + (calm ? 0 : 2 * Math.sin(t * 0.6)), z], size: mix(13, 24, open), yaw: calm ? 0 : t * mix(0.12, 0.34, open), tip: 0, cut: -1 }); into.lamps.push({ at: [x, 46, z], round: mix(130, 260, open), there: mix(0.5, 1, open), kind: 1 }); for (let k = 0; k < 4; k++) { const a = (k * TAU) / 4; into.lamps.push({ at: [x + Math.sin(a) * 118, 50, z + Math.cos(a) * 118], round: 120, there: open * 0.8, kind: k % 2 ? 3 : 0 }); } }
}

/** The edge of what is done. Behind it nothing is there but light, until somebody goes on: then the floor comes up from below and is there when their foot comes down. */
export class Edge implements Spot {
  readonly name = 'edge'; readonly c: number; readonly r: number; readonly round: number; live = new Int32Array(0); readonly haste = 34; private readonly wide: number; private readonly long: number; private people: readonly One[] = []; private had = new Set<number>(); private places = new Map<number, readonly [number, number]>();
  static readonly DEEP = 24;
  /** Whether a cube is of another place that lies in this one: that goes by itself. */ private readonly others: (c: number, r: number) => boolean;
  constructor(c: number, r: number, wide = 230, long = 150, others: (c: number, r: number) => boolean = () => false) { this.others = others; this.c = c; this.r = r; this.wide = wide; this.long = long; this.round = Math.max(wide, long); }
  private far(c: number, r: number): number { const x = (c - this.c) / this.wide; const z = (r - this.r) / this.long; return (1 - Math.hypot(x, z)) * this.long + 5 * Math.sin(c / 17) + 3 * Math.sin(c / 7 + r / 23); }
  lies(c: number, r: number): number | null {
    const d = this.far(c, r); if (d <= 0) return null; const dice = noted(c, r, 451); /* It thins out: first one cube is missing, and then most of them are. */ if (d < 16) { const gone = dice < (d / 16) ** 1.5; if (!gone) return dice > 0.985 ? 1 : 0; } else { /* Here and there somebody has begun already. */ const [a, b] = [c >> 3, r >> 3]; const isle = noted(a, b, 452); const [x, z] = [(c & 7) - 3.5, (r & 7) - 3.5]; if (isle < 0.09 && Math.hypot(x, z) < 2.2 + 2.2 * noted(a, b, 453) + dice) return Math.round((noted(a, b, 454) - 0.45) * 3); }
    /* Far down it lies in larger pieces: nobody sees more of it than its light. */ return -Edge.DEEP - Math.floor(6 * noted(c >> 2, r >> 2, 455));
  }
  look(c: number, r: number, high: number, out: Cell) { if (high < -Edge.DEEP * CELL * 0.45) { out.cover = COVER.plain; return; } if (Math.abs(high) < CELL * 0.4 && !this.had.has(keyed(c, r))) return; if (this.far(c, r) <= 0) return; const comes = smooth(-Edge.DEEP * 3, 0, high); if (high < -0.5) { out.open = comes; out.glow = 0.8 * (1 - comes); } else out.open = 0.7; }
  /** So far round somebody it is floor; and so far beyond that it comes up out of the light. */ private reach(one: One) { return 9 + one.fast * 0.085; } private static readonly LIP = 12;
  step({ people }: Moment) {
    this.people = people.filter((one) => this.far(cells(one.x), cells(one.z)) > -30); const now = new Map<number, readonly [number, number]>(); const list: number[] = []; const add = (c: number, r: number) => { const key = keyed(c, r); if (now.has(key)) return; now.set(key, [c, r]); list.push(c, r); };
    for (const one of this.people) { const [c, r] = [Math.floor(cells(one.x)), Math.floor(cells(one.z))]; const far = Math.ceil(this.reach(one) + 3 + Edge.LIP); for (let j = -far; j <= far; j++) for (let i = -far; i <= far; i++) if (i * i + j * j <= far * far && this.far(c + i, r + j) > 0 && !this.others(c + i, r + j)) add(c + i, r + j); }
    for (const [key, [c, r]] of this.places) if (!now.has(key)) list.push(c, r); this.places = now; this.had = new Set(now.keys()); this.live = Int32Array.from(list);
  }
  goes(c: number, r: number): number { const rest = (this.lies(c, r) ?? 0) * CELL; if (rest >= -CELL * 3) return rest; const dice = noted(c, r, 455); let high = rest; for (const one of this.people) { const near = clamp((Math.hypot(cells(one.x) - c - 0.5, cells(one.z) - r - 0.5) - this.reach(one) - 3 * dice) / Edge.LIP); /* Whoever is down there is lifted out. */ const to = one.y < -12 ? Math.min(0, one.y + 13) : 0; high = Math.max(high, mix(to, rest, near * near * (3 - 2 * near))); } return high; }
  shows({ t, people, calm }: Moment, into: Shown) {
    /* What will be floor one day drifts there, and turns. */ for (const one of people.slice(0, 2)) { const [a, b] = [Math.floor(cells(one.x) / 24), Math.floor(cells(one.z) / 24)]; let n = 0; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) for (let k = 0; k < 2; k++) { const [c, r] = [(a + i + noted(a + i, b + j, 456 + k)) * 24, (b + j + noted(a + i, b + j, 458 + k)) * 24]; if (n > 90 || this.far(c, r) < 14) continue; const dice = noted(a + i, b + j, 460 + k); const [x, z] = [c * CELL, r * CELL]; const near = Math.hypot(x - one.x, z - one.z); const there = smooth(640, 480, near) * smooth(60, 110, near); if (there < 0.01) continue; n += 1; into.loose.push({ at: [x, -34 + 120 * dice + (calm ? 0 : 5 * Math.sin(t * 0.3 + dice * 40)), z], size: CELL * there, axis: unit([dice - 0.5, 0.7, 0.5 - noted(c | 0, r | 0, 3)]), turn: (calm ? 0 : t * (0.1 + 0.2 * dice)) + dice * 9, kind: Math.floor(dice * 4), open: 0.35 + 0.6 * dice, glow: 0, made: 2 }); } }
  }
}

/** When something falls, and where. Every part of the world has its own hours, and they are the same for everybody. */
export type Strike = { at: number; x: number; z: number; c: number; r: number; seed: number };
export const TILE = 160; export const HOURS = 330; /** How long what came up there stays. */ export const GROWS = 420; const SEVEN = 7;
export function strikeOf(a: number, b: number, hour: number): Strike | null { if (noted(a * 31 + hour, b, 471) < 0.36) return null; const [i, j] = [Math.floor(noted(a, b * 17 + hour, 472) * 4), Math.floor(noted(a + hour * 7, b, 473) * 4)]; const c = (a * 4 + i) * PERIOD + Math.round((noted(a, hour, 474) - 0.5) * 6); const r = (b * 4 + j) * PERIOD + Math.round((noted(b, hour, 475) - 0.5) * 6); return { at: (hour + noted(a + hour, b - hour, 476) * 0.9) * HOURS, x: c * CELL, z: r * CELL, c, r, seed: Math.floor(noted(a * 5 + b, hour, 477) * 1e6) }; }
/** Something of the star came down, and the floor takes it as ground takes a seed: it gives way for a moment, and then a small hill comes up there, in the shape of the sparkle, with flowers on it. After some minutes it is floor again. */
export class Fallen implements Spot {
  readonly name = 'fallen'; readonly c: number; readonly r: number; readonly round = TILE * 0.78; live = new Int32Array(0); private readonly a: number; private readonly b: number; private hour = -1e9; private strikes: Strike[] = []; private whose = new Int32Array(0); private deep = new Float32Array(0); private index = new Map<number, number>(); private readonly free: (c: number, r: number) => boolean; private now = 0;
  private readonly home: { readonly i: number; readonly j: number };
  constructor(a: number, b: number, free: (c: number, r: number) => boolean, home: { readonly i: number; readonly j: number } = HERE) { this.a = a; this.b = b; this.home = home; this.c = (a + 0.5) * TILE - home.i * PERIOD; this.r = (b + 0.5) * TILE - home.j * PERIOD; this.free = free; }
  lies(): number | null { return null; }
  look(c: number, r: number, high: number, out: Cell) { if (!this.index.size || !high) return; const i = this.index.get(keyed(c, r)); if (i === undefined) return; const one = this.strikes[this.whose[i]]; if (high < 0) { out.cover = COVER.plain; return; } out.open = 1; out.flower = smooth(0, 1, high / CELL) * (this.deep[i] > 2.6 ? 1 : 0.56); out.kind = (one.seed + (this.deep[i] > 2.6 ? 1 : 0)) % 4; out.glow = 0.6 * (1 - smooth(3, 24, this.now - one.at)); }
  /** What came from the star glows for a while. */ fades(c: number, r: number, far: number): boolean { return this.strikes.some((one) => { const u = this.now - one.at; return u > 2 && u < 25 && Math.hypot(one.c - c, one.r - r) < SEVEN + far; }); }
  /** All that fell here and is still to be seen, and what falls next. */ get fell(): readonly Strike[] { return this.strikes; }
  step({ t }: Moment) { this.now = t; const hour = Math.floor(t / HOURS); if (hour === this.hour) return; this.hour = hour; this.strikes = []; for (let k = -2; k <= 1; k++) { const all = strikeOf(this.a, this.b, hour + k); const [hc, hr] = [this.home.i * PERIOD, this.home.j * PERIOD]; const one = all && { ...all, c: all.c - hc, r: all.r - hr, x: all.x - hc * CELL, z: all.z - hr * CELL }; if (one && this.free(one.c, one.r) && this.strikes.every((two) => Math.hypot(two.c - one.c, two.r - one.r) > 2 * SEVEN)) this.strikes.push(one); } const list: number[] = []; const whose: number[] = []; const deep: number[] = []; this.strikes.forEach((one, k) => { const made = cellsOf(one.c, one.r, SEVEN); list.push(...made.list); deep.push(...made.deep); for (let i = 0; i < made.deep.length; i++) whose.push(k); }); this.live = Int32Array.from(list); this.index = indexed(list); this.whose = Int32Array.from(whose); this.deep = Float32Array.from(deep); }
  goes(c: number, r: number, i: number, { t }: Moment): number { const u = t - this.strikes[this.whose[i]].at; if (u < 0 || u > GROWS) return 0; const d = this.deep[i]; const high = Math.min(3, 1 + Math.floor(d / 1.15)); const late = 1.1 + 0.55 * d + 0.6 * noted(c, r, 478); return CELL * (u < late ? -0.7 * Math.min(1, u * 6) * smooth(0, 1.6, d) : high * smooth(0, 3, u - late) * (1 - smooth(GROWS - 14, GROWS - 2, u + d))); }
  shows({ t }: Moment, into: Shown) { for (const one of this.strikes) { const u = t - one.at; if (u > 0 && u < 30) into.lamps.push({ at: [one.x, 16, one.z], round: 130, there: (1 - smooth(2, 30, u)) * 1.2, kind: 1 }); } }
}

/**
 * A piece of land that never came to rest. It goes by high over the world, once
 * in a long while, in the same shape as every garden: whoever stands under it
 * sees what is under their own feet.
 */
export const RETURNS = 840; const PASSES_BY = 170; const LANE = 2400; 
export function driftOf(t: number, lane: number): { x: number; y: number; z: number; there: number } | null { const own = t + noted(lane, 0, 481) * RETURNS; const n = Math.floor(own / RETURNS); const u = (own - n * RETURNS) / PASSES_BY; if (u >= 1) return null; const way = noted(lane, n, 482) < 0.5 ? 1 : -1; return { x: way * mix(-2100, 2100, u), y: 205 + 12 * Math.sin(t * 0.21), z: (lane + 0.28 + 0.3 * noted(lane, n, 483)) * LANE, there: smooth(0, 0.12, u) * smooth(1, 0.88, u) }; }
const DRIFT = (() => { const { list, deep } = cellsOf(0, 0, 17); const index = indexed(list); const thick = (x: number, z: number) => { const i = index.get(keyed(x, z)); return i === undefined ? 0 : Math.min(7, 1 + Math.floor(deep[i] * 1.05)); }; /* Only of those that somebody sees who stands under it. */ return Array.from(deep).flatMap((_, i) => { const [x, z] = [list[i * 2], list[i * 2 + 1]]; const high = thick(x, z); const least = Math.min(thick(x + 1, z), thick(x - 1, z), thick(x, z + 1), thick(x, z - 1)); return Array.from({ length: high }, (_, k) => k).filter((k) => k >= least || k === high - 1).map((k) => ({ x: x + 0.5, z: z + 0.5, k })); }); })();
/** What of it there is to be seen from a place. */
export function drifts({ t, calm }: Moment, z: number, into: Shown) {
  if (calm) return; const lane = Math.floor(z / LANE); for (const one of [lane - 1, lane, lane + 1]) {
    const at = driftOf(t, one); if (!at) continue; const a = t * 0.02; const [c, s] = [Math.cos(a), Math.sin(a)]; for (const { x, z: z_, k } of DRIFT) into.loose.push({ at: [at.x + (x * c + z_ * s) * CELL, at.y - k * CELL, at.z + (z_ * c - x * s) * CELL], size: CELL * smooth(0, 0.5, at.there), axis: [0, 1, 0], turn: a, kind: k % 4, open: 0, glow: 0, made: k ? 1 : 0 });
    for (let k = 0; k < 3; k++) { const b = t * 0.09 + (k * TAU) / 3; const p: V3 = [at.x + Math.sin(b) * 210, at.y + 70 + 18 * Math.sin(t * 0.4 + k * 2), at.z + Math.cos(b) * 210]; into.stones.push({ at: p, size: 12 * at.there, yaw: b, tip: 0.3, cut: k + 1 }); into.threads.push({ from: p, to: [at.x, at.y, at.z], there: at.there }); } into.lamps.push({ at: [at.x, 60, at.z], round: 170, there: 0.8 * at.there, kind: 1 });
  }
}

/** What an ordinary garden is like: some are flat, some are a small hill of steps, and some a hollow. */
export const gardenOf = (i: number, j: number): number => { if (i >= -1 && i <= 0 && j >= -1 && j <= 0) return 0; const dice = noted(i, j, 486); return dice < 0.46 ? 0 : dice < 0.78 ? 1 : -1; };
export const lay: Lay = (c, r) => layAt(c, r);
/** The same where the land is so many gardens further than the world that is painted. */
export const layAt = (c0: number, r0: number, home: { readonly i: number; readonly j: number } = HERE): number => { const [c, r] = [c0 + home.i * PERIOD, r0 + home.j * PERIOD]; const [i, j] = [Math.floor(c / PERIOD), Math.floor(r / PERIOD)]; const kind = gardenOf(i, j); if (!kind) return 0; const d = deepIn(c - (i + 0.5) * PERIOD, r - (j + 0.5) * PERIOD, TIP); return d <= 0 ? 0 : kind * Math.min(3, Math.floor(d / 1.5)); };

/** Where the first of them are. */
export const FIRSTS = { rift: [0, 158], rising: [-2, 1], stair: [80, 40], tide: [-118, 98], well: [0, -120], edge: [0, 500], crown: [0, 480] } as const;
/** And further out one of them is in every part of the world, so that nobody who goes there finds nothing. */
const PARTS = 220;
export class Places {
  readonly first: readonly Spot[]; readonly rift: Rift; readonly rising: Rising; readonly stair: Stair; readonly crown: Crown; private readonly far = new Map<string, Spot | null>(); private readonly falls = new Map<string, Fallen>(); private readonly risings = new Map<string, Rising | null>(); private readonly bare: Bare; private readonly later: number; private readonly out: number; private readonly home: { readonly i: number; readonly j: number }; private readonly lives: (c: number, r: number) => boolean;
  /** `name` is how many cubes away the name stands: the edge lies behind it. `out` is how many gardens further from the middle all of it lies, for the lots of a group have the room before it; `home` how many gardens further the land is than the world that is painted; and `free` whether nobody lives there. */ constructor(bare: Bare = () => null, name = 280, out = 0, home: { readonly i: number; readonly j: number } = HERE, free: (c: number, r: number) => boolean = () => true) {
    this.bare = bare; this.out = out; this.home = home; this.lives = free; const later = Math.round((name - 280) / PERIOD) * PERIOD; this.later = later; const [hc, hr] = [home.i * PERIOD, home.j * PERIOD]; const at = ([c, r]: readonly [number, number], by = PERIOD, [oc, or] = [hc, hr]): [number, number] => [c + Math.sign(c) * out * by - oc, r + Math.sign(r) * out * by - or];
    this.rift = new Rift(...at(FIRSTS.rift)); const rising: [number, number] = [FIRSTS.rising[0] - out, FIRSTS.rising[1] + out]; this.rising = new Rising(rising[0] - home.i, rising[1] - home.j); this.stair = new Stair(...at(FIRSTS.stair)); this.crown = new Crown(...at([FIRSTS.crown[0], FIRSTS.crown[1] + later])); const [ec, er] = at([FIRSTS.edge[0], FIRSTS.edge[1] + later]); this.first = [this.rift, this.stair, new Tide(...at(FIRSTS.tide)), new Well(...at(FIRSTS.well)), this.crown, new Edge(ec, er, undefined, undefined, (c, r) => this.crown.lies(c, r) !== null)]; this.risings.set(rising.join(' '), this.rising);
  }
  /** One of the parts of the world out there, and what is in it. */
  private wild(a: number, b: number): Spot | null {
    const key = `${a} ${b}`; const had = this.far.get(key); if (had !== undefined) return had; let made: Spot | null = null; const [c, r] = [Math.round((a + 0.3 + 0.4 * noted(a, b, 491)) * PARTS / PERIOD) * PERIOD, Math.round((b + 0.3 + 0.4 * noted(a, b, 492)) * PARTS / PERIOD) * PERIOD];
    const more = this.out * PERIOD; if (Math.hypot(c, r) > 330 + more && !(Math.abs(c) < 330 && r > 0 && r < 760 + more + this.later)) { const kind = Math.floor(noted(a, b, 493) * 6); const seed = noted(a, b, 494) * 6; const [x, z] = [c - this.home.i * PERIOD, r - this.home.j * PERIOD]; made = kind === 0 ? new Rift(x, z, { long: 74, wide: 18, deep: 10, flips: noted(a, b, 495) < 0.5, seed }) : kind === 1 ? new Stair(x, z, 20 + Math.floor(seed * 2)) : kind === 2 ? new Tide(x, z, 34) : kind === 3 ? new Well(x, z, 22, 9) : kind === 4 ? new Crown(x, z, 26) : new Edge(x, z, 78, 70); if (this.bare(x * CELL, z * CELL, made.round * CELL)) made = null; } this.far.set(key, made); if (this.far.size > 160) this.far.delete(this.far.keys().next().value as string); return made;
  }
  private rises(i: number, j: number): Rising | null { const key = `${i} ${j}`; const had = this.risings.get(key); if (had !== undefined) return had; const { home, out } = this; const [c, r] = [(i - home.i + 0.5) * PERIOD, (j - home.j + 0.5) * PERIOD]; const made = gardenOf(i, j) === 0 && noted(i, j, 496) < 0.22 && !(i >= -1 - out && i <= out && j >= -1 - out && j <= out) && this.clear(c, r, TIP) ? new Rising(i - home.i, j - home.j) : null; this.risings.set(key, made); return made; }
  /** Whether nothing else is there. */
  private clear(c: number, r: number, round: number): boolean { return !this.around(c - round, r - round, c + round, r + round).some((one) => one.lies(c, r) !== null || one.lies(c + round, r) !== null || one.lies(c - round, r) !== null || one.lies(c, r + round) !== null || one.lies(c, r - round) !== null) && !this.bare(c * CELL, r * CELL, round * CELL); }
  private around(c0: number, r0: number, c1: number, r1: number): Spot[] { const reaches = ({ c, r, round }: Spot) => c + round > c0 && c - round < c1 && r + round > r0 && r - round < r1; const out = this.first.filter(reaches); const [hc, hr] = [this.home.i * PERIOD, this.home.j * PERIOD]; for (let b = Math.floor((r0 + hr) / PARTS) - 1; b <= Math.floor((r1 + hr) / PARTS) + 1; b++) for (let a = Math.floor((c0 + hc) / PARTS) - 1; a <= Math.floor((c1 + hc) / PARTS) + 1; a++) { const one = this.wild(a, b); if (one && reaches(one)) out.push(one); } return out; }
  /** What falls in one part of the world. */
  private falling(a: number, b: number): Fallen { const key = `${a} ${b}`; let one = this.falls.get(key); if (!one) { one = new Fallen(a, b, (c, r) => Math.hypot(c + this.home.i * PERIOD, r + this.home.j * PERIOD) > 12 && this.lives(c, r) && this.clear(c, r, SEVEN), this.home); this.falls.set(key, one); if (this.falls.size > 90) this.falls.delete(this.falls.keys().next().value as string); } return one; }
  /** What falls next within so far of a place, and when: whoever sees it coming sees it on every page. */
  next(t: number, x: number, z: number, far: number): Strike | null { let best: Strike | null = null; const [a0, b0] = [Math.floor((cells(x) + this.home.i * PERIOD) / TILE), Math.floor((cells(z) + this.home.j * PERIOD) / TILE)]; for (let b = b0 - 1; b <= b0 + 1; b++) for (let a = a0 - 1; a <= a0 + 1; a++) for (const one of this.falling(a, b).fell) if (one.at > t && Math.hypot(one.x - x, one.z - z) < far && (!best || one.at < best.at)) best = one; return best; }
  /** Everything that reaches into a part of the floor. */
  readonly plan: Plan = (c0, r0, c1, r1) => {
    const out = this.around(c0, r0, c1, r1); const { i: hi, j: hj } = this.home; for (let j = Math.floor(r0 / PERIOD); j <= Math.floor((r1 - 1) / PERIOD); j++) for (let i = Math.floor(c0 / PERIOD); i <= Math.floor((c1 - 1) / PERIOD); i++) { const one = this.rises(i + hi, j + hj); if (one) out.push(one); }
    const more = r1 - r0 > BLOCK ? 0 : SEVEN; const [hc, hr] = [hi * PERIOD, hj * PERIOD]; for (let b = Math.floor((r0 + hr - more) / TILE); b <= Math.floor((r1 + hr - 1 + more) / TILE); b++) for (let a = Math.floor((c0 + hc - more) / TILE); a <= Math.floor((c1 + hc - 1 + more) / TILE); a++) out.push(this.falling(a, b)); return out;
  };
}
