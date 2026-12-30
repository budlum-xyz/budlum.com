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
import { around, clamp, ease, mix, noted, smooth, TAU, unit, type V3 } from './math.ts';
import { CELL, PERIOD, sparkle, TIP } from './plan.ts';
import { BLOCK, type Bare, type Lay, type Moment, type One, type Plan, type Shown, type Slab, type Spot } from './relief.ts';
import { Spring } from './time.ts';

const cells = (v: number) => v / CELL; const heavy = (at = 0) => new Spring(at, 60, 11);
/** How far inside a sparkle that reaches `tip` cubes from its middle a cube lies, in cubes. */
const deepIn = (x: number, z: number, tip: number) => -sparkle((x + 0.5) / tip, (z + 0.5) / tip) * tip;
/** Every cube of such a sparkle, by its place from the middle. */
const cellsOf = (c: number, r: number, tip: number): { list: Int32Array; deep: Float32Array } => { const list: number[] = []; const deep: number[] = []; for (let z = -tip; z < tip; z++) for (let x = -tip; x < tip; x++) { const d = deepIn(x, z, tip); if (d > 0) { list.push(c + x, r + z); deep.push(d); } } return { list: Int32Array.from(list), deep: Float32Array.from(deep) }; };
/** How near the nearest of them is, in cubes. */
const nearest = (people: readonly One[], c: number, r: number, which: (one: One) => boolean = () => true) => people.reduce((far, one) => (which(one) ? Math.min(far, Math.hypot(cells(one.x) - c, cells(one.z) - r)) : far), 1e9);

/**
 * The star looks round. Again and again its light goes over the world,
 * from one side to the other: a stripe that lies along the way it shines.
 * `where` is the middle of it in the measure of the world, `there` how much of it there is.
 */
export const LOOKS = 100; const PASSES = 80; const FAR = 2300;
export function gaze(t: number): { x: number; there: number } { const u = (t % LOOKS) / PASSES; return u >= 1 ? { x: FAR, there: 0 } : { x: mix(FAR, -FAR, u), there: smooth(0, 0.08, u) * (1 - smooth(0.92, 1, u)) }; }

/** A cleft in the floor. Its walls show what lies under the cubes: earth, and then stone; stairs lead down along them. Over its middle a way is laid for whoever comes, and two stones see to it. */
export class Rift implements Spot {
  readonly name = 'rift'; readonly cut = true; readonly c: number; readonly r: number; readonly round: number; private readonly long: number; private readonly wide: number; private readonly deep: number; private readonly flips: boolean; private readonly seed: number;
  /** The cubes of the way over it, each with how far along it lies; where they hang while nobody comes; and how far each has come. */ private readonly way: { c: number; r: number; u: number; hangs: number; one: Spring }[] = []; private span = 0; private hung: Slab[] = []; private readonly stones: { at: V3; yaw: Spring; tip: Spring; sees: number }[] = []; private readonly heads: V3[] = [];
  constructor(c: number, r: number, { long = 150, wide = 17, deep = 16, flips = false, seed = 0 } = {}) {
    this.c = c; this.r = r; this.round = long + 6; this.long = long; this.wide = wide; this.deep = deep; this.flips = flips; this.seed = seed;
    const list: { a: number; b: number }[] = []; for (let a = -4; a < 4; a++) for (let b = -wide - 16; b < wide + 16; b++) if (this.carved(a, b) < 0) list.push({ a, b }); const from = Math.min(...list.map(({ b }) => b)); this.span = Math.max(...list.map(({ b }) => b)) - from + 1;
    for (const { a, b } of list) { const [x, z] = this.back(a, b); const dice = noted(x, z, 401 + seed); this.way.push({ c: x, r: z, u: b - from, hangs: -(15 + 17 * dice), one: heavy(-(15 + 17 * dice)) }); }
    for (const [a, b] of [[-9, from - 3], [9, from + this.span + 2]] as const) { const [x, z] = this.back(a, b); this.stones.push({ at: [(x + 0.5) * CELL, 74, (z + 0.5) * CELL], yaw: new Spring(0, 14, 5.6), tip: new Spring(0, 18, 6.4), sees: 0 }); } for (const b of [from, from + this.span - 1]) { const [x, z] = this.back(0, b); this.heads.push([x * CELL, 2, (z + 0.5) * CELL]); }
  }
  private own(c: number, r: number): [number, number] { return this.flips ? [r - this.r, c - this.c] : [c - this.c, r - this.r]; }
  private back(a: number, b: number): [number, number] { return this.flips ? [this.c + b, this.r + a] : [this.c + a, this.r + b]; }
  /** How deep it is there, in cubes; `a` goes along it and `b` across. */
  private carved(a: number, b: number): number {
    const far = Math.abs(a); if (far >= this.long) return 0; const half = this.wide * (1 - smooth(this.long * 0.52, this.long, far)); const bend = far < 6 ? 0 : (9 * Math.sin(a / 31 + this.seed) + 4 * Math.sin(a / 13 + 1 + this.seed * 2) - 9 * Math.sin(this.seed) - 4 * Math.sin(1 + this.seed * 2)) * smooth(6, 30, far); const d = half - Math.abs(b + 0.5 - bend); if (d <= 0) return 0;
    const most = Math.min(this.deep, Math.floor(half * 1.1)); const ledges = d < 1.6 ? 1 : d < 4.4 ? 6 : d < 7.6 ? 11 : 16; let deep = Math.min(ledges, most);
    /* Every so often a stair goes down along the wall, to both sides, and opens at its foot. */ let step = 1e9; for (const at of [-0.56, -0.2, 0.2, 0.56]) step = Math.min(step, Math.abs(a - Math.round(at * this.long))); if (step <= most + 1) { if (d < 4.4) deep = Math.min(most, Math.max(0, step - 1)); } else if (step < most + 9) deep = most;
    return -deep;
  }
  lies(c: number, r: number): number | null { const [a, b] = this.own(c, r); if (Math.abs(a) >= this.long || Math.abs(b) > this.wide + 15) return null; const deep = this.carved(a, b); return deep || (Math.abs(b) < this.wide + 6 && Math.abs(a) < this.long * 0.9) ? deep : null; }
  step({ t, dt, people, calm }: Moment) {
    const at = people.map((one) => { const [a, b] = this.own(cells(one.x), cells(one.z)); return { a, u: b - (this.flips ? this.way[0].c - this.c : this.way[0].r - this.r) + this.way[0].u, y: one.y, fast: one.fast }; }).filter((one) => one.y > -2.2 * CELL && Math.abs(one.a) < 16); const [here, there] = [at.some((one) => one.u < 3 && one.u > -14), at.some((one) => one.u > this.span - 3 && one.u < this.span + 14)];
    /* Two who stand on both sides see the same: then all of it is there at once. */ const both = here && there; this.hung = [];
    for (const one of this.way) { const [a] = this.own(one.c, one.r); let wanted = both; if (!wanted) for (const who of at) if (Math.hypot(Math.max(0, Math.abs(a + 0.5 - who.a) - 4), one.u - who.u) < 7.5 + who.fast * 0.1 + 2.5 * noted(one.c, one.r, 7)) { wanted = true; break; } const { one: up } = one; up.step(dt, wanted ? 0 : one.hangs * 2.1); if (up.v > 150) up.v = 150; const bob = calm ? 0 : smooth(-1, -14, up.x) * 1.6 * Math.sin(t * 0.7 + one.hangs * 9); const high = Math.abs(up.x) < 0.02 ? 0 : up.x + bob; this.hung.push({ c: one.c, r: one.r, low: high - CELL, high }); }
    /* The stones turn to whoever is there, as one turns to somebody who speaks. */ const [mx, , mz] = this.stones[0].at; const [nx, , nz] = this.stones[1].at; const near = people.filter((one) => Math.hypot(one.x - (mx + nx) / 2, one.z - (mz + nz) / 2) < 420).sort((p, q) => Math.hypot(p.x - mx, p.z - mz) - Math.hypot(q.x - mx, q.z - mz))[0];
    for (const [i, one] of this.stones.entries()) { const [x, y, z] = one.at; const to = near ? [near.x - x, near.y + 26 - y, near.z - z] : [Math.sin(i * 3 + t * 0.05), 0, Math.cos(i * 3 + t * 0.05)]; one.yaw.aim = one.yaw.x + around(Math.atan2(to[0], to[2]) - one.yaw.x); one.tip.aim = near ? Math.atan2(to[1], Math.hypot(to[0], to[2])) * 0.8 : 0; one.yaw.step(dt); one.tip.step(dt); one.sees += ((at.length ? 1 : 0) - one.sees) * ease(2.6, dt); }
  }
  slabs(): readonly Slab[] { return this.hung; }
  shows({ t, people, calm }: Moment, into: Shown) {
    const [one, two] = this.stones; const bob = (i: number) => (calm ? 0 : 3.2 * Math.sin(t * 0.55 + i * 2.1)); for (const [i, { at, yaw, tip }] of this.stones.entries()) into.stones.push({ at: [at[0], at[1] + bob(i), at[2]], size: 23, yaw: yaw.x, tip: tip.x, cut: i ? 3 : 1 });
    /* From each of them a thread goes to the place both see: there the next cube comes to rest. */ const sees = Math.min(one.sees, two.sees); if (sees < 0.01) return; const who = people.filter((p) => { const [a, b] = this.own(cells(p.x), cells(p.z)); return Math.abs(a) < 18 && Math.abs(b) < this.wide + 18 && p.y > -14; }); for (const p of who.slice(0, 3)) { const goal: V3 = [p.x, p.y + 1, p.z]; for (const [i, { at }] of this.stones.entries()) into.threads.push({ from: [at[0], at[1] + bob(i), at[2]], to: goal, there: sees }); into.lamps.push({ at: [p.x, p.y + 8, p.z], round: 70, there: 0.55 * sees, kind: 1 }); }
    if (who.length > 1) into.threads.push({ from: [one.at[0], one.at[1] + bob(0), one.at[2]], to: [two.at[0], two.at[1] + bob(1), two.at[2]], there: sees });
    /* Down there it is not dark: the light of the star has gone into the stone. */ const [x, z] = this.back(0, 0); into.lamps.push({ at: [x * CELL, -this.deep * CELL + 26, z * CELL], round: 190, there: 0.7, kind: 0 }); for (const a of [-1, 1]) { const [lx, lz] = this.back(Math.round(a * this.long * 0.38), 0); into.lamps.push({ at: [lx * CELL, -this.deep * CELL + 20, lz * CELL], round: 170, there: 0.5, kind: a < 0 ? 3 : 1 }); }
  }
}

/** A garden that leaves the ground. Whoever stays in it for a while, among the flowers, is carried up with all of it: the cubes, the earth and the stone under them. It comes down again when nobody is on it. */
export class Rising implements Spot {
  readonly name = 'rising'; readonly c: number; readonly r: number; readonly round = TIP + 2; readonly live: Int32Array; private readonly thick: Float32Array; /** How far it is up, and how fast it goes. */ lift = 0; private v = 0; private closes = 0; private stays = 0; private first = true; private hung: Slab[] = [];
  constructor(i: number, j: number) { this.c = (i + 0.5) * PERIOD; this.r = (j + 0.5) * PERIOD; const { list, deep } = cellsOf(this.c, this.r, TIP); this.live = list; this.thick = deep.map((d, k) => 2 + Math.floor(d * 1.15 + noted(list[k * 2], list[k * 2 + 1], 411) * 1.3)); }
  private in_(one: One, more = 0) { return deepIn(cells(one.x) - this.c - 0.5, cells(one.z) - this.r - 0.5, TIP) > -more; }
  lies(c: number, r: number): number | null { return deepIn(c - this.c, r - this.r, TIP) > -1 ? 0 : null; }
  step({ t, dt, people, calm }: Moment) {
    const on = people.filter((one) => this.in_(one, 0.6) && one.y > this.lift - 9); const under = people.filter((one) => this.in_(one, 2) && one.y <= this.lift - 9);
    /* Whoever comes when it is up already finds it there. */ if (this.first) { this.first = false; const up = on.find((one) => one.y > 14); if (up) this.lift = up.y; }
    const rests = on.some((one) => one.rest > 3.2 && deepIn(cells(one.x) - this.c - 0.5, cells(one.z) - this.r - 0.5, TIP) > 1.1); this.stays = on.length && (rests || this.lift > 3) ? 1 : 0; const top = calm ? 34 : 112; const least = under.length ? Math.max(...under.map((one) => one.y)) + 100 : 0;
    /* It does not want to leave at first; and it does not come down on anybody. */ const speed = this.stays ? (this.lift < top ? mix(2.4, 13, smooth(1, 16, this.lift)) * smooth(top, top - 14, this.lift) + 0.05 : 0) : this.lift > 0 ? (this.lift < least ? 0 : -mix(3, 17, smooth(0, 26, this.lift))) : 0; this.v += (speed - this.v) * ease(1.5, dt); this.lift = Math.max(0, this.lift + this.v * dt); if (this.lift === 0) this.v = Math.max(0, this.v); this.closes = this.lift > 0.02 ? 1.6 : Math.max(0, this.closes - dt);
    this.hung = []; if (this.closes <= 0) return; const sway = calm ? 0 : 0.9 * smooth(20, 70, this.lift) * Math.sin(t * 0.6); const shakes = this.lift < 2.4 && this.v > 0 && !calm ? 0.22 * Math.sin(t * 37) : 0; const high = this.lift + sway + shakes * smooth(0, 0.4, this.lift); for (let i = 0; i < this.thick.length; i++) this.hung.push({ c: this.live[i * 2], r: this.live[i * 2 + 1], low: high - this.thick[i] * CELL, high });
  }
  goes(_c: number, _r: number, i: number): number { return this.lift > 0.02 ? -this.thick[i] * CELL : 0; }
  slabs(): readonly Slab[] { return this.hung; }
  shows({ t, calm }: Moment, into: Shown) {
    if (this.lift < 0.5) return; const up = smooth(1, 60, this.lift); const [x, z] = [this.c * CELL, this.r * CELL]; into.lamps.push({ at: [x, 6, z], round: 120, there: up, kind: 0 });
    /* What breaks off comes along, more and more slowly, and goes back to where it belongs. */ for (let i = 0; i < 26; i++) { const a = i * 2.4; const far = CELL * (3 + 7.5 * noted(i, this.c, 5)); const high = this.lift * (0.15 + 0.6 * noted(i, this.r, 6)); into.loose.push({ at: [x + Math.sin(a) * far, high - 9 + (calm ? 0 : 2 * Math.sin(t * 0.8 + i)), z + Math.cos(a) * far], size: 1.2 + 2.6 * noted(i, 3, 7), axis: unit([noted(i, 1, 8) - 0.5, 0.6, noted(i, 2, 8) - 0.5]), turn: (calm ? 0 : t * 0.25) + i, kind: i % 5 === 0 ? 4 : i % 2 ? 5 : 6, there: up }); }
    /* And stones that saw it hold it: four threads from its tips. */ for (let k = 0; k < 4; k++) { const a = (k * TAU) / 4; const at: V3 = [x + Math.sin(a) * 104, this.lift + 66 + 22 * (k % 2), z + Math.cos(a) * 104]; into.stones.push({ at, size: 9 * up, yaw: a + Math.PI, tip: -0.3, cut: k }); into.threads.push({ from: at, to: [x + Math.sin(a) * TIP * CELL * 0.92, this.lift, z + Math.cos(a) * TIP * CELL * 0.92], there: up * 0.8 }); }
  }
}

/** A stair round a pillar of the ground. Its steps are loose, and hang about each other as words that nobody has said yet; those ahead of somebody who climbs come to rest just in time, and those far behind them are loose again. */
export class Stair implements Spot {
  readonly name = 'stair'; readonly c: number; readonly r: number; readonly round = 14; private readonly steps: { cells: readonly (readonly [number, number])[]; high: number; hangs: number; angle: number; one: Spring }[] = []; private readonly isle: Slab[] = []; private hung: Slab[] = []; private readonly many: number; private readonly begins: number; private readonly turns = 0.32; /** Whether somebody is up there now, and for how long. */ stood = 0;
  constructor(c: number, r: number, many = 26) {
    this.c = c; this.r = r; this.many = many; const last = -Math.PI / 2; this.begins = last - this.turns * many;
    for (let n = 0; n < many; n++) { const a = this.begins + this.turns * n; const [x, z] = [Math.round(Math.cos(a) * 10 - 0.5), Math.round(Math.sin(a) * 10 - 0.5)]; const dice = noted(n, c, 421); const hangs = 9 + 21 * dice; this.steps.push({ cells: [-1, 0, 1].flatMap((j) => [-1, 0, 1].map((i) => [c + x + i, r + z + j] as const)), high: (n + 1) * CELL, hangs, angle: a, one: heavy(hangs) }); }
    const top = (many + 1) * CELL; const { list, deep } = cellsOf(c, r, 8); deep.forEach((d, i) => this.isle.push({ c: list[i * 2], r: list[i * 2 + 1], low: top - (1 + Math.floor(d * 0.9)) * CELL, high: top })); for (let z = -12; z < -6; z++) for (let x = -2; x <= 1; x++) if (deepIn(x, z, 8) <= 0) this.isle.push({ c: c + x, r: r + z, low: top - CELL, high: top });
  }
  /** Where the top of it is. */ get top(): V3 { return [this.c * CELL, (this.many + 1) * CELL, this.r * CELL]; }
  lies(c: number, r: number): number | null { const far = Math.hypot(c + 0.5 - this.c, r + 0.5 - this.r); return far < 3.1 + 0.5 * noted(c, r, 423) ? this.many : far < 14 ? 0 : null; }
  /** Which step somebody is on, or nearest to. */
  private on(one: One): number | null { const [x, z] = [cells(one.x) - this.c, cells(one.z) - this.r]; const far = Math.hypot(x, z); if (far > 21) return null; const h = one.y / CELL - 1; if (h > this.many - 1.5 && far < 12) return this.many; if (h < 0.5) return 0; const round_ = TAU / this.turns; const a = (((Math.atan2(z, x) - this.begins) % TAU) + TAU) % TAU / this.turns; return a + round_ * Math.round((h - a) / round_); }
  step({ t, dt, people, calm }: Moment) {
    const at = people.map((one) => this.on(one)).filter((n): n is number => n !== null); this.hung = [...this.isle]; const up = people.some((one) => one.y > (this.many - 0.5) * CELL && Math.hypot(cells(one.x) - this.c, cells(one.z) - this.r) < 9); this.stood = up ? this.stood + dt : 0;
    this.steps.forEach((step, n) => { const held = at.some((p) => n > p - 6 && n < p + 8.5); const { one } = step; one.step(dt, held ? 0 : step.hangs); if (one.x < 0) { one.x = 0; one.v *= -0.24; } const bob = calm ? 0 : smooth(1, 8, one.x) * 1.7 * Math.sin(t * 0.8 + n * 1.7); const high = step.high + (one.x < 0.02 ? 0 : one.x + bob); for (const [c, r] of step.cells) this.hung.push({ c, r, low: high - CELL, high }); });
  }
  slabs(): readonly Slab[] { return this.hung; }
  shows({ t, calm }: Moment, into: Shown) {
    const [x, y, z] = this.top; const turn = calm ? 0.4 : t * 0.16; into.stones.push({ at: [x, y + 58 + (calm ? 0 : 2.6 * Math.sin(t * 0.7)), z], size: 17, yaw: turn, tip: 0, cut: -1 }); into.lamps.push({ at: [x, y + 40, z], round: 150, there: 0.9, kind: 1 });
    /* Each of the steps holds on to the next: one chain, from the floor to the star that turns up there. */ const mid = (n: number): V3 => { const step = this.steps[n]; const [[c, r]] = [step.cells[4]]; return [(c + 0.5) * CELL, step.high + step.one.x - CELL / 2, (r + 0.5) * CELL]; }; for (let n = 0; n + 1 < this.many; n++) { const there = 1 - smooth(1, 7, Math.max(this.steps[n].one.x, this.steps[n + 1].one.x)); into.threads.push({ from: mid(n), to: mid(n + 1), there: 0.25 + 0.75 * there }); }
    /* Whoever stands up there is seen: a thread goes from it to the star over the name. */ const long_ = smooth(1.2, 4.5, this.stood); if (long_ > 0.01) into.threads.push({ from: [x, y + 58, z], to: [mix(x, 0, long_), mix(y + 58, 620, long_), mix(z, 2400, long_)], there: long_ });
  }
}

/** A field of cubes that sleep until the star looks at them. Then they get up one row after another, as high as they can, and lie down again when it has gone by. Whoever stands among them is carried over it as over a wave. */
export class Tide implements Spot {
  readonly name = 'tide'; readonly c: number; readonly r: number; readonly round: number; readonly live: Int32Array; private readonly rests: Float32Array; private readonly much: Float32Array;
  constructor(c: number, r: number, round = 42) { this.c = c; this.r = r; this.round = round; const list: number[] = []; const rests: number[] = []; const much: number[] = []; for (let z = -round; z < round; z++) for (let x = -round; x < round; x++) { const far = Math.hypot(x + 0.5, z + 0.5) / round; const edge = 1 - smooth(0.62, 1, far + 0.14 * (noted(c + x, r + z, 431) - 0.5)); if (edge <= 0.02) continue; list.push(c + x, r + z); /* They sleep in rows, every other one a little deeper. */ const dice = noted(c + x, r + z, 432); rests.push(edge > 0.4 && dice < 0.16 ? 1 : edge > 0.6 && dice > 0.93 ? -1 : 0); much.push(edge * (0.82 + 0.3 * noted((c + x) >> 1, (r + z) >> 2, 433))); } this.live = Int32Array.from(list); this.rests = Float32Array.from(rests); this.much = Float32Array.from(much); this.index = new Map(list.flatMap((_, i) => (i % 2 ? [] : [[`${list[i]} ${list[i + 1]}`, i >> 1] as const]))); }
  private readonly index: Map<string, number>;
  lies(c: number, r: number): number | null { const i = this.index.get(`${c} ${r}`); return i === undefined ? null : this.rests[i]; }
  /** How high the wave is that many cubes before or behind its middle: it comes gently and goes more quickly. */
  static wave(d: number): number { return d > 0 ? 1 - smooth(0, 17, d) : 1 - smooth(0, 25, -d); }
  private now = { t: -1, x: 0, there: 0 };
  goes(c: number, _r: number, i: number, { t, calm }: Moment): number { if (this.now.t !== t) { const { x, there } = gaze(t); this.now = { t, x: cells(x), there }; } const { x, there } = this.now; const d = c + 0.5 - x; const wave = d > 26 || d < -26 ? 0 : Tide.wave(-d); return CELL * (this.rests[i] * (1 - wave) + (calm ? 1.6 : 6.4) * wave * there * this.much[i]); }
  shows({ t }: Moment, into: Shown) { const { x, there } = gaze(t); const near = there * (1 - smooth(this.round * CELL, (this.round + 24) * CELL, Math.abs(x - this.c * CELL))); if (near > 0.01) into.lamps.push({ at: [x, 60, this.r * CELL], round: 210, there: near, kind: 1 }); }
}

/** Ground that listens. The nearer somebody comes to its middle the further it gives way, ring after ring, and shows what it lies on; and at the bottom of it is a piece of the star. When they leave it comes up behind them. */
export class Well implements Spot {
  readonly name = 'well'; readonly c: number; readonly r: number; readonly round: number; readonly live: Int32Array; private readonly far: Float32Array; private readonly deepest: number; private open = new Spring(0, 7, 4.6); private first = true;
  constructor(c: number, r: number, round = 25, deepest = 11) { this.c = c; this.r = r; this.round = round; this.deepest = deepest; const list: number[] = []; const far: number[] = []; for (let z = -round; z < round; z++) for (let x = -round; x < round; x++) { const d = Math.hypot(x + 0.5, z + 0.5); if (d < round) { list.push(c + x, r + z); far.push(d); } } this.live = Int32Array.from(list); this.far = Float32Array.from(far); }
  lies(c: number, r: number): number | null { return Math.hypot(c + 0.5 - this.c, r + 0.5 - this.r) < this.round ? 0 : null; }
  step({ dt, people }: Moment) { const near = 1 - smooth(4, this.round + 1, nearest(people, this.c, this.r)); if (this.first) { this.first = false; this.open.x = near; } this.open.step(dt, near); }
  /** One cube down for every two towards the middle, as far as it is open. */
  goes(c: number, r: number, i: number): number { const deep = Math.max(0, this.round - 1.5 - this.far[i]) * 0.56; const now = this.deepest * clamp(this.open.x * 1.08); /* Not all of a ring goes at once. */ const own = now - 1.1 * noted(c, r, 441) * (1 - this.open.x); return -CELL * Math.floor(Math.max(0, Math.min(deep, own, this.deepest)) + 1e-6); }
  shows({ t, calm }: Moment, into: Shown) { const open = clamp(this.open.x); if (open < 0.02) return; const [x, z] = [this.c * CELL, this.r * CELL]; const floor = -this.deepest * CELL * clamp(open * 1.08); into.stones.push({ at: [x, floor + mix(-16, 15 + (calm ? 0 : 1.4 * Math.sin(t)), smooth(0.35, 0.95, open)), z], size: 11, yaw: calm ? 0 : t * 0.3, tip: 0, cut: -1 }); into.lamps.push({ at: [x, floor + 22, z], round: 150, there: open, kind: 1 }); }
}

/** A hill in the shape of the sparkle, far out where the floor is not done. Whoever stands on the middle of it for a moment sees that it is a flower. */
export class Crown implements Spot {
  readonly name = 'crown'; readonly c: number; readonly r: number; readonly round: number; readonly live: Int32Array; private readonly shut: Float32Array; private readonly wide: Float32Array; private readonly index: Map<string, number>; readonly open = new Spring(0, 5, 3.6); private held = 0;
  constructor(c: number, r: number, tip = 30) {
    this.c = c; this.r = r; this.round = tip + 4; const { list, deep } = cellsOf(c, r, tip); this.live = list; this.shut = deep.map((d) => Math.min(7, 1 + Math.floor(d / 1.9))); this.index = new Map(Array.from(deep, (_, i) => [`${list[i * 2]} ${list[i * 2 + 1]}`, i] as const));
    /* Open, its middle lies low and its four tips are petals: they rise to the outside, and bend down again at their ends. */ this.wide = deep.map((d, i) => { const [x, z] = [list[i * 2] + 0.5 - c, list[i * 2 + 1] + 0.5 - r]; const far = Math.hypot(x, z) / tip; return Math.round(far < 0.2 ? 0 : 9 * smooth(0.18, 0.62, far) * (1 - 0.72 * smooth(0.66, 1, far)) * mix(0.55, 1, smooth(0, 3, d))); });
  }
  lies(c: number, r: number): number | null { const i = this.index.get(`${c} ${r}`); return i === undefined ? (Math.hypot(c - this.c, r - this.r) < 13 ? 0 : null) : this.shut[i]; }
  step({ dt, people }: Moment) { const near = nearest(people, this.c, this.r); this.held = near < 6 ? this.held + dt : near < this.round ? this.held : 0; this.open.step(dt, this.held > 1.6 ? 1 : 0); }
  goes(_c: number, _r: number, i: number): number { return CELL * mix(this.shut[i], this.wide[i], clamp(this.open.x, 0, 1.04)); }
  shows({ t, calm }: Moment, into: Shown) { const open = clamp(this.open.x); const [x, z] = [this.c * CELL, this.r * CELL]; into.stones.push({ at: [x, mix(96, 62, open) + (calm ? 0 : 2 * Math.sin(t * 0.6)), z], size: mix(13, 24, open), yaw: calm ? 0 : t * mix(0.12, 0.34, open), tip: 0, cut: -1 }); into.lamps.push({ at: [x, 46, z], round: mix(130, 260, open), there: mix(0.5, 1, open), kind: 1 }); for (let k = 0; k < 4; k++) { const a = (k * TAU) / 4; into.lamps.push({ at: [x + Math.sin(a) * 118, 50, z + Math.cos(a) * 118], round: 120, there: open * 0.8, kind: k % 2 ? 3 : 0 }); } }
}

/** The edge of what is done. Behind it nothing is there but light, until somebody goes on: then the floor comes up from below and is there when their foot comes down. */
export class Edge implements Spot {
  readonly name = 'edge'; readonly c: number; readonly r: number; readonly round: number; live = new Int32Array(0); readonly haste = 34; private readonly wide: number; private readonly long: number; private people: readonly One[] = []; private had = new Set<string>();
  static readonly DEEP = 24;
  constructor(c: number, r: number, wide = 230, long = 150) { this.c = c; this.r = r; this.wide = wide; this.long = long; this.round = Math.max(wide, long); }
  private far(c: number, r: number): number { const x = (c - this.c) / this.wide; const z = (r - this.r) / this.long; return (1 - Math.hypot(x, z)) * this.long + 5 * Math.sin(c / 17) + 3 * Math.sin(c / 7 + r / 23); }
  lies(c: number, r: number): number | null {
    const d = this.far(c, r); if (d <= 0) return null; const dice = noted(c, r, 451); /* It thins out: first one cube is missing, and then most of them are. */ if (d < 16) { const gone = dice < (d / 16) ** 1.5; if (!gone) return dice > 0.985 ? 1 : 0; } else { /* Here and there somebody has begun already. */ const [a, b] = [c >> 3, r >> 3]; const isle = noted(a, b, 452); const [x, z] = [(c & 7) - 3.5, (r & 7) - 3.5]; if (isle < 0.09 && Math.hypot(x, z) < 2.2 + 2.2 * noted(a, b, 453) + dice) return Math.round((noted(a, b, 454) - 0.45) * 3); }
    return -Edge.DEEP - Math.floor(6 * dice);
  }
  /** So far round somebody it is floor; and so far beyond that it comes up out of the light. */ private reach(one: One) { return 8 + one.fast * 0.075; } private static readonly LIP = 12;
  step({ people }: Moment) {
    this.people = people.filter((one) => one.y > -60 && this.far(cells(one.x), cells(one.z)) > -30); const now = new Set<string>(); const list: number[] = []; const add = (c: number, r: number) => { const key = `${c} ${r}`; if (now.has(key)) return; now.add(key); list.push(c, r); };
    for (const one of this.people) { const [c, r] = [Math.floor(cells(one.x)), Math.floor(cells(one.z))]; const far = Math.ceil(this.reach(one) + 3 + Edge.LIP); for (let j = -far; j <= far; j++) for (let i = -far; i <= far; i++) if (i * i + j * j <= far * far && this.far(c + i, r + j) > 0) add(c + i, r + j); }
    const keep = new Set(now); for (const key of this.had) if (!now.has(key)) { const [c, r] = key.split(' ').map(Number); list.push(c, r); } this.had = keep; this.live = Int32Array.from(list);
  }
  goes(c: number, r: number): number { const rest = this.lies(c, r) ?? 0; if (rest >= 0) return rest * CELL; const dice = noted(c, r, 455); let near = 1; for (const one of this.people) near = Math.min(near, (Math.hypot(cells(one.x) - c - 0.5, cells(one.z) - r - 0.5) - this.reach(one) - 3 * dice) / Edge.LIP); return near <= 0 ? 0 : rest * CELL * near * near * (3 - 2 * near); }
  shows({ t, people, calm }: Moment, into: Shown) {
    /* What will be floor one day drifts there, and turns. */ for (const one of people.slice(0, 2)) { const [a, b] = [Math.floor(cells(one.x) / 24), Math.floor(cells(one.z) / 24)]; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) for (let k = 0; k < 2; k++) { const [c, r] = [(a + i + noted(a + i, b + j, 456 + k)) * 24, (b + j + noted(a + i, b + j, 458 + k)) * 24]; if (this.far(c, r) < 14) continue; const dice = noted(a + i, b + j, 460 + k); const [x, z] = [c * CELL, r * CELL]; const near = Math.hypot(x - one.x, z - one.z); const there = smooth(640, 480, near) * smooth(60, 110, near); if (there < 0.01 || into.loose.length > 150) continue; into.loose.push({ at: [x, -34 + 120 * dice + (calm ? 0 : 5 * Math.sin(t * 0.3 + dice * 40)), z], size: 3.2 + 4 * noted(a + i, b + j, 462 + k), axis: unit([dice - 0.5, 0.7, 0.5 - noted(c | 0, r | 0, 3)]), turn: (calm ? 0 : t * (0.1 + 0.2 * dice)) + dice * 9, kind: Math.floor(dice * 4), there }); } }
  }
}

/** When something falls, and where. Every part of the world has its own hours, and they are the same for everybody. */
export type Strike = { at: number; x: number; z: number; c: number; r: number; seed: number };
export const TILE = 160; export const HOURS = 170; /** How long what came up there stays. */ export const GROWS = 420; const SEVEN = 7;
export function strikeOf(a: number, b: number, hour: number): Strike | null { if (noted(a * 31 + hour, b, 471) < 0.36) return null; const [i, j] = [Math.floor(noted(a, b * 17 + hour, 472) * 4), Math.floor(noted(a + hour * 7, b, 473) * 4)]; const c = (a * 4 + i) * PERIOD + Math.round((noted(a, hour, 474) - 0.5) * 6); const r = (b * 4 + j) * PERIOD + Math.round((noted(b, hour, 475) - 0.5) * 6); return { at: (hour + noted(a + hour, b - hour, 476) * 0.9) * HOURS, x: c * CELL, z: r * CELL, c, r, seed: Math.floor(noted(a * 5 + b, hour, 477) * 1e6) }; }
/** Something of the star came down, and the floor takes it as ground takes a seed: it gives way for a moment, and then a small hill comes up there, in the shape of the sparkle, with flowers on it. After some minutes it is floor again. */
export class Fallen implements Spot {
  readonly name = 'fallen'; readonly c: number; readonly r: number; readonly round = TILE * 0.78; live = new Int32Array(0); private readonly a: number; private readonly b: number; private hour = -1e9; private strikes: Strike[] = []; private whose: Int32Array = new Int32Array(0); private deep = new Float32Array(0); private readonly free: (c: number, r: number) => boolean;
  constructor(a: number, b: number, free: (c: number, r: number) => boolean) { this.a = a; this.b = b; this.c = (a + 0.5) * TILE; this.r = (b + 0.5) * TILE; this.free = free; }
  lies(): number | null { return null; }
  /** All that fell here and is still to be seen, and what falls next. */ get fell(): readonly Strike[] { return this.strikes; }
  step({ t }: Moment) { const hour = Math.floor(t / HOURS); if (hour === this.hour) return; this.hour = hour; this.strikes = []; for (let k = -3; k <= 1; k++) { const one = strikeOf(this.a, this.b, hour + k); if (one && this.free(one.c, one.r) && this.strikes.every((two) => Math.hypot(two.c - one.c, two.r - one.r) > 2 * SEVEN)) this.strikes.push(one); } const list: number[] = []; const whose: number[] = []; const deep: number[] = []; this.strikes.forEach((one, k) => { const made = cellsOf(one.c, one.r, SEVEN); list.push(...made.list); deep.push(...made.deep); for (let i = 0; i < made.deep.length; i++) whose.push(k); }); this.live = Int32Array.from(list); this.whose = Int32Array.from(whose); this.deep = Float32Array.from(deep); }
  goes(c: number, r: number, i: number, { t }: Moment): number { const u = t - this.strikes[this.whose[i]].at; if (u < 0 || u > GROWS) return 0; const d = this.deep[i]; const high = Math.min(3, 1 + Math.floor(d / 1.15)); const late = 1.1 + 0.55 * d + 0.6 * noted(c, r, 478); return CELL * (u < late ? -0.7 * Math.min(1, u * 6) * smooth(0, 1.6, d) : high * smooth(0, 3, u - late) * (1 - smooth(GROWS - 14, GROWS - 2, u + d))); }
  shows({ t }: Moment, into: Shown) { for (const one of this.strikes) { const u = t - one.at; if (u > 0 && u < 30) into.lamps.push({ at: [one.x, 16, one.z], round: 130, there: (1 - smooth(2, 30, u)) * 1.2, kind: 1 }); } }
}

/** What an ordinary garden is like: some are flat, some are a small hill of steps, and some a hollow. */
export const gardenOf = (i: number, j: number): number => { if (i >= -1 && i <= 0 && j >= -1 && j <= 0) return 0; const dice = noted(i, j, 481); return dice < 0.4 ? 0 : dice < 0.76 ? 1 : -1; };
export const lay: Lay = (c, r) => { const [i, j] = [Math.floor(c / PERIOD), Math.floor(r / PERIOD)]; const kind = gardenOf(i, j); if (!kind) return 0; const d = deepIn(c - (i + 0.5) * PERIOD, r - (j + 0.5) * PERIOD, TIP); return d <= 0 ? 0 : kind * Math.min(3, Math.floor(d / 1.5)); };

/** Where the first of them are. */
export const FIRSTS = { rift: [0, 158], rising: [-2, 1], stair: [80, 40], tide: [-118, 98], well: [0, -120], edge: [0, 500], crown: [0, 470] } as const;
/** And further out one of them is in every part of the world, so that nobody who goes there finds nothing. */
const PARTS = 220;
export class Places {
  readonly first: readonly Spot[]; readonly rift: Rift; readonly rising: Rising; readonly stair: Stair; readonly crown: Crown; private readonly far = new Map<string, Spot | null>(); private readonly falls = new Map<string, Fallen>(); private readonly risings = new Map<string, Rising | null>(); private readonly bare: Bare; private readonly later: number;
  /** `name` is how many cubes away the name stands: the edge lies behind it. */ constructor(bare: Bare = () => null, name = 280) { this.bare = bare; const later = name - 280; this.later = later; this.rift = new Rift(...FIRSTS.rift); this.rising = new Rising(...FIRSTS.rising); this.stair = new Stair(...FIRSTS.stair); this.crown = new Crown(FIRSTS.crown[0], FIRSTS.crown[1] + later); this.first = [this.rift, this.stair, new Tide(...FIRSTS.tide), new Well(...FIRSTS.well), this.crown, new Edge(FIRSTS.edge[0], FIRSTS.edge[1] + later)]; this.risings.set(FIRSTS.rising.join(' '), this.rising); }
  /** One of the parts of the world out there, and what is in it. */
  private wild(a: number, b: number): Spot | null {
    const key = `${a} ${b}`; const had = this.far.get(key); if (had !== undefined) return had; let made: Spot | null = null; const [c, r] = [Math.round((a + 0.3 + 0.4 * noted(a, b, 491)) * PARTS / PERIOD) * PERIOD, Math.round((b + 0.3 + 0.4 * noted(a, b, 492)) * PARTS / PERIOD) * PERIOD];
    if (Math.hypot(c, r) > 330 && !(Math.abs(c) < 330 && r > 0 && r < 760 + this.later)) { const kind = Math.floor(noted(a, b, 493) * 6); const seed = noted(a, b, 494) * 6; made = kind === 0 ? new Rift(c, r, { long: 74, wide: 14, deep: 13, flips: noted(a, b, 495) < 0.5, seed }) : kind === 1 ? new Stair(c, r, 20 + Math.floor(seed * 2)) : kind === 2 ? new Tide(c, r, 34) : kind === 3 ? new Well(c, r, 22, 9) : kind === 4 ? new Crown(c, r, 26) : new Edge(c, r, 78, 70); if (this.bare(c * CELL, r * CELL, made.round * CELL)) made = null; } this.far.set(key, made); if (this.far.size > 160) this.far.delete(this.far.keys().next().value as string); return made;
  }
  private rises(i: number, j: number): Rising | null { const key = `${i} ${j}`; const had = this.risings.get(key); if (had !== undefined) return had; const [c, r] = [(i + 0.5) * PERIOD, (j + 0.5) * PERIOD]; const made = gardenOf(i, j) === 0 && noted(i, j, 496) < 0.22 && !(i >= -1 && i <= 0 && j >= -1 && j <= 0) && this.clear(c, r, TIP) ? new Rising(i, j) : null; this.risings.set(key, made); return made; }
  /** Whether nothing else is there. */
  private clear(c: number, r: number, round: number): boolean { return !this.around(c - round, r - round, c + round, r + round).some((one) => one.lies(c, r) !== null || one.lies(c + round, r) !== null || one.lies(c - round, r) !== null || one.lies(c, r + round) !== null || one.lies(c, r - round) !== null) && !this.bare(c * CELL, r * CELL, round * CELL); }
  private around(c0: number, r0: number, c1: number, r1: number): Spot[] { const reaches = ({ c, r, round }: Spot) => c + round > c0 && c - round < c1 && r + round > r0 && r - round < r1; const out = this.first.filter(reaches); for (let b = Math.floor(r0 / PARTS) - 1; b <= Math.floor(r1 / PARTS) + 1; b++) for (let a = Math.floor(c0 / PARTS) - 1; a <= Math.floor(c1 / PARTS) + 1; a++) { const one = this.wild(a, b); if (one && reaches(one)) out.push(one); } return out; }
  /** Everything that reaches into a part of the floor. */
  readonly plan: Plan = (c0, r0, c1, r1) => {
    const out = this.around(c0, r0, c1, r1); for (let j = Math.floor(r0 / PERIOD); j <= Math.floor((r1 - 1) / PERIOD); j++) for (let i = Math.floor(c0 / PERIOD); i <= Math.floor((c1 - 1) / PERIOD); i++) { const one = this.rises(i, j); if (one) out.push(one); }
    if (r1 - r0 > BLOCK) for (let b = Math.floor(r0 / TILE); b <= Math.floor((r1 - 1) / TILE); b++) for (let a = Math.floor(c0 / TILE); a <= Math.floor((c1 - 1) / TILE); a++) { const key = `${a} ${b}`; let one = this.falls.get(key); if (!one) { one = new Fallen(a, b, (c, r) => Math.hypot(c, r) > 12 && this.clear(c, r, SEVEN)); this.falls.set(key, one); if (this.falls.size > 60) this.falls.delete(this.falls.keys().next().value as string); } out.push(one); }
    return out;
  };
}
