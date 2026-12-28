/**
 * How the four of them move. Each is a book with a soft layer in its middle.
 * The book itself is stiff: its covers turn round the spine, and nothing ever
 * makes them longer or wider. What is silicone is the layer, and everything
 * that comes out of it: two legs and an arm below, and the other arm at its open
 * side, where it can also go up and down along the edge. Nothing can come out
 * where the spine is. Those four bend along their whole length and are a little
 * late for everything, their ends the latest. The pages before and behind the
 * layer are not held: they open a little with every step, one after another,
 * and those behind much more when somebody runs into the air. And because it is
 * a book it can do what no one else can: clap its covers together, and fly.
 *
 * Nothing here paints. A foot that stands on the floor stays where it is.
 */
import { ACTS, CROUCH, HOLDS, type Act, type ActName, type Hold, type SignKind, type Thrown, type Touch } from './acts.ts';
import { Face, type Drawn, type MienName } from './face.ts';
import { Arm, BENDS, BONE, BONES, Leg, type Bend, type Ends, type Lines } from './limb.ts';
import { about, after, all, around, chance, clamp, ease, long, mix, moved, put, RAD, smooth, still, sub, TAU, times, turnX, turnY, turnZ, type M34, type V3 } from './math.ts';
import { Spring } from './time.ts';

type Side = 'L' | 'R';
type V2 = readonly [number, number];
export type Build = { sole: number; top: number; book: { x: V2; y: V2; front: number; back: number; inner: number; sil: V2; silx: V2; sily: V2 }; joints: Ends; lines: Lines };

/** How fast they go, in the measure of the figures: Lubo is 52 high. */
export const WALK = 36; export const RUN = 96; /** And whoever runs on straight ahead becomes faster still, up to this. */ export const DASH = 168;
export const LEAP = 118; const WEIGHT = 300; /** How fast one clap of the covers takes them up, how high they may fly, and how fast they come down on open covers. */ const CLAP = 104; export const HEAVEN = 250; const GLIDE = 33;
/** How far a leg can be drawn out, and how near a foot in the air comes to where the leg begins, in the measure of the leg: nearer than that it bends too much, and below `soon` it begins to stay away. */
const GIVE = { most: 1.07, near: 0.76, soon: 0.9 } as const;

/** Each has a way of their own to go. */
/** How far the pages open at the most, in degrees, before the layer and behind it. Hair lies over the covers and holds them: whoever has some opens a little in front, and behind not at all. */
const BARE = [8, 17] as const; const HELD = [3.4, 0] as const;
/** A hand that is up beside the book, in degrees. With hair on both sides an arm goes out under it first, and up beside it. */
type Raised = Partial<Bend> & { up?: number }; const FREE: Record<'B' | 'S', Raised> = { S: { open: 100, out: 60, bend: 80, up: 8 }, B: { out: 82, bend: 32, curl: -8 } }; const ASIDE: Record<'B' | 'S', Raised> = { S: { open: 100, out: 27, bend: 28, curl: 48, swing: 14 }, B: { out: 72, bend: 40, curl: 30, swing: 8 } };
/** And how far the arm at the open side goes down and up along the layer: what hair lies over it cannot come out of. Whoever has their arms lower crouches less: a hand has to come over what it strokes. */
export type Manner = { opens: readonly [front: number, back: number]; raised: Record<'B' | 'S', Raised>; slides: readonly [down: number, up: number]; crouch: number; /** How far they reach behind the middle of the book, with their hair. */ behind: number; pace: number; sway: number; bounce: number; lift: number; arms: number; airy: number };
export const MANNERS: Record<string, Manner> = {
  lubo: { opens: BARE, raised: FREE, slides: [-4, 12], crouch: 1, behind: 2.7, pace: 1, sway: 1, bounce: 1, lift: 1, arms: 1, airy: 1 },
  bordo: { opens: HELD, raised: ASIDE, slides: [-1.2, 0.8], crouch: 0.68, behind: 5.2, pace: 1.05, sway: 0.8, bounce: 0.8, lift: 0.9, arms: 0.85, airy: 0.9 },
  green: { opens: HELD, raised: ASIDE, slides: [-1.4, 0.6], crouch: 0.8, behind: 4.8, pace: 1.03, sway: 1.3, bounce: 1.25, lift: 1.05, arms: 1.15, airy: 1.05 },
  white: { opens: HELD, raised: FREE, slides: [-3.5, 2.6], crouch: 1.12, behind: 5.4, pace: 0.94, sway: 1.12, bounce: 0.85, lift: 1.15, arms: 0.95, airy: 1.1 },
};

/** Whoever runs straight ahead becomes faster with time. Straight is whatever leaves the way they began on by no more than this; whoever turns further runs as before, and may begin again. */
export const STRAIGHT = 12 * RAD; const WARM = 0.9; const RISES = 3.6;
export class Streak {
  private way: number | null = null; private long = 0;
  /** `way` is where they run to, or nothing when they do not run. Says how fast they may be now. */
  step(dt: number, way: number | null, holds = false): number {
    if (way === null) { this.way = null; this.long = 0; return RUN; }
    if (this.way === null || Math.abs(around(way - this.way)) > STRAIGHT) { this.way = way; this.long = 0; } else if (!holds) this.long += dt;
    return mix(RUN, DASH, smooth(WARM, WARM + RISES, this.long));
  }
}
export type Want = { /** Where to, over the floor, as fast as it is long. */ x: number; z: number; /** Pressed right now. */ leap?: boolean; /** Still pressed: the leap goes higher. */ held?: boolean; /** Where to look while nobody goes anywhere. */ face?: number; /** Nobody told them to: they go there because they would like to, and rest as much as before. */ own?: boolean };
type Foot = { side: Side; x: number; z: number; yaw: number; /** Where it left the floor. */ fx: number; fz: number; fyaw: number; down: boolean; /** Right now: how high, and how its sole leans. */ y: number; pitch: number; toe: number; at: V3 };
export type Step = { x: number; z: number; side: Side; hard: number };
type Shank = { hip: V3; ankle: V3; ball: V3; heel: V3; long: number; home: V3; wide: number; soft: Leg };
/** How much what they hold themselves by gives: the book is held firmly, a hand hangs most loosely. */
const HOLDING: Record<string, readonly [pull: number, hold: number]> = { front: [240, 15], back: [240, 15], raise: [120, 14.5], out: [130, 15], swing: [130, 15], open: [120, 14], bend: [104, 11.4], fore: [104, 11.4], twist: [104, 13], curl: [92, 8.6], dip: [92, 8.6] };
const LEFT = { x: 0, z: 0, yaw: 0, y: 0, pitch: 0, toe: 0 }; const LOOSE: Touch = [0.5, 0, 2, 0]; const NOWHERE = {}; const NOTHING: Want = { x: 0, z: 0 }; const held = (key: keyof Hold) => new Spring(0, ...(HOLDING[key] ?? HOLDING[key.slice(0, -1)] ?? [130, 14]));

export class Walker {
  x = 0; y = 0; z = 0; yaw = 0; speed = 0; /** How fast it turns. */ spin = 0; private rise = 0; phase = 0.2; air = false; /** How long it has been off the floor, and how long it has stood still. */ aloft = 0; rest = 0; private ready = 0; private buffered = 0; private hung = 0;
  /** How far the covers are open, before the layer and behind it. */ readonly front = new Spring(0, 150, 9.5); readonly back = new Spring(0, 105, 7.2); /** The pages between a cover and the layer come after it: the ones beside the cover first, and those in the middle later. */ private readonly leaves = [new Spring(0, 210, 13), new Spring(0, 120, 10), new Spring(0, 170, 11), new Spring(0, 95, 8.4)] as const; private flap = 0; private flutter = 0;
  /** How much the layer is pressed out. */ readonly press = new Spring(0, 260, 13); /** And where it is between its covers: it is late as well. */ private readonly slip = [new Spring(0, 300, 11), new Spring(0, 260, 10)] as const; private readonly squat = new Spring(0, 240, 17); private readonly nod = new Spring(0, 120, 13); private readonly tilt = new Spring(0, 120, 12); private readonly twist = new Spring(0, 90, 12); private readonly slide = new Spring(0, 120, 14); private readonly up = new Spring(0, 70, 11); private readonly swing = new Spring(1, 60, 14); /** How far the legs, as they stand, let it come up. */ private readonly low = new Spring(0, 620, 44);
  /** Hair hangs after what carries it: to the side, up, and forwards. */ readonly hair = [new Spring(0, 85, 6.5), new Spring(0, 95, 7.5), new Spring(0, 75, 6)] as const; /** And so do the arms, in degrees, and a leg trembles when it comes down. */ private readonly limp = [new Spring(0, 74, 6.4), new Spring(0, 88, 7.4), new Spring(0, 66, 6.2)] as const; private readonly jelly = [new Spring(0, 420, 9), new Spring(0, 350, 8), new Spring(0, 420, 9), new Spring(0, 350, 8)] as const;
  /** How much the eyes are shut. */ blink = 0; private blinks = 2; private glance = { at: 1.5, yaw: 0, nod: 0 }; private readonly gaze = [new Spring(0, 60, 14), new Spring(0, 60, 14)] as const; /** The eyes go first, and the head after them. */ private readonly eyes = [new Spring(0, 900, 54), new Spring(0, 900, 54)] as const; /** Whoever stands for long stands on one leg, and then on the other. */ private readonly weight = new Spring(0, 24, 8.4); private shifts = 2.6;
  /** What is soft is drawn out at every jump, and pressed together when it lands. */ readonly stretch = new Spring(0, 210, 13); /** How far the covers are wings now. */ readonly wing = new Spring(0, 90, 11); private clapped = 9; /** How often they have clapped since they left the floor, and from how high they fell. */ claps = 0; private from = 0; fell = 0;
  /** How often they began to do something, or broke it off, counted round. */ deeds = 0;
  readonly face: Face; /** How they look at things while nothing else is the matter. */ feel: MienName | null = null; /** How long they have been running. */ ran = 0; private act: { name: ActName; /** How far it is, in its own time. */ at: number; sign: number; hop: number; thud: number } | null = null; /** While somebody is thrown: where all of it is, how it was before, and how much they want to go on. */ private thrown: Thrown | null = null; private was = { lean: 0, low: 0, feet: [LEFT, LEFT] }; private hurry = 0; private fallen = -9; /** Where the wall is that they ran into, and whether they slide down it. */ private wall: number | null = null; private slides = false; /** How hard they came down on the floor in this moment with more than their feet, or nothing. */ thud = 0; private readonly holds = Object.fromEntries(HOLDS.map((key) => [key, held(key)])) as Record<keyof Hold, Spring>; /** Where the hands are held, if they are. */ private hands: { B: Touch; S: Touch } = { B: LOOSE, S: LOOSE }; /** Something in the world that the hand at the open side goes to, when they do what needs it. */ touch: V3 | null = null; /** They go somewhere of their own accord. */ strolls = false; /** The signs that come up now. */ readonly says: SignKind[] = []; private squeeze = 0; /** Where the eyes would like to look. */ looks: [number, number] = [0, 0];
  readonly bones = new Float32Array(BONES * 12); readonly feet: readonly [Foot, Foot]; readonly steps: Step[] = []; /** How hard it came down in this moment, or nothing. */ landed = 0; left = false;
  /** The book, as it stands on the legs, and how much lower than it is drawn. */ body: M34 = still(); private lay = 0; private time = 0; private old = { vx: 0, vz: 0 }; private readonly next; readonly build: Build; readonly manner: Manner; private readonly legs: Record<Side, Shank>; private readonly arms: { readonly B: Arm; readonly S: Arm }; /** From the floor to where the legs begin. */ readonly high: number;
  constructor(build: Build, manner: Manner = MANNERS.lubo, seed = 5, drawn?: Drawn) {
    this.face = new Face(drawn); this.next = chance(seed); this.manner = manner; const up = (p: V3): V3 => [p[0], p[1] - build.sole, p[2]]; const j = Object.fromEntries(Object.entries(build.joints).map(([k, p]) => [k, up(p)])) as Ends; const lines = Object.fromEntries(Object.entries(build.lines).map(([k, line]) => [k, { ...line, at: line.at.map(up) }])) as unknown as Lines;
    this.build = { ...build, joints: j, lines, book: { ...build.book, y: [build.book.y[0] - build.sole, build.book.y[1] - build.sole], sily: [build.book.sily[0] - build.sole, build.book.sily[1] - build.sole] }, top: build.top - build.sole, sole: 0 }; this.high = this.build.book.y[0];
    const leg = (s: Side): Shank => { const [hip, ankle] = [j[`hip${s}`], j[`ankle${s}`]]; const line = lines[`leg${s}`]; return { hip, ankle, ball: j[`ball${s}`], heel: j[`heel${s}`], long: line.long, home: [ankle[0], 0, ankle[2]], wide: mix(ankle[0], hip[0], 0.62), soft: new Leg(line, s) }; };
    this.legs = { L: leg('L'), R: leg('R') }; this.arms = { B: new Arm(lines.armB, -1), S: new Arm(lines.armS, 1) }; const foot = (side: Side): Foot => { const h = this.legs[side].home; return { side, x: h[0], z: h[2], yaw: 0, fx: h[0], fz: h[2], fyaw: 0, down: true, y: 0, pitch: 0, toe: 0, at: h }; }; this.feet = [foot('L'), foot('R')]; this.pose(0, 0, 0.62);
  }
  /** Put it somewhere, standing. */
  place(x: number, z: number, yaw: number) { this.x = x; this.z = z; this.yaw = yaw; this.speed = 0; this.y = 0; this.rise = 0; this.air = false; for (const f of this.feet) { [f.x, f.z] = this.over(this.legs[f.side].home[0], this.legs[f.side].home[2]); f.yaw = yaw; f.down = true; f.y = 0; f.pitch = 0; f.toe = 0; } }
  /** Goes on where another was, as fast and as high. */
  follow(was: Walker) { this.place(was.x, was.z, was.yaw); this.speed = was.speed; this.phase = was.phase; if (was.air) { this.y = was.y; this.rise = was.rise; this.air = true; this.aloft = was.aloft; this.hung = was.hung; }
    const take = (one: Spring, two: Spring) => { one.x = two.x; one.v = two.v; }; for (const key of ['front', 'back', 'press', 'squat', 'nod', 'tilt', 'twist', 'slide', 'up', 'swing', 'low', 'stretch', 'wing'] as const) take(this[key], was[key]); for (const key of ['leaves', 'slip', 'hair', 'limp', 'jelly'] as const) this[key].forEach((one, i) => take(one, was[key][i])); this.claps = was.claps; this.from = was.from; this.feet.forEach((f, i) => { const { x, z, yaw, fx, fz, fyaw, down, y, pitch, toe } = was.feet[i]; Object.assign(f, { x, z, yaw, fx, fz, fyaw, down, y, pitch, toe }); });
    const run = smooth(WALK * 1.25, RUN * 0.92, this.speed); this.pose(smooth(0, WALK * 0.7, this.speed), run, mix(0.63, 0.37, run));
  }
  /** How far the covers are open, in radians: what the springs would like, and never more than there is room for. */
  get opens(): [front: number, back: number] { const give = (x: number, most: number) => (most ? most * RAD * (1 - Math.exp(-Math.max(0, x) / (most * RAD))) : 0); return [give(this.front.x, this.manner.opens[0]), give(this.back.x, this.manner.opens[1])]; }
  /** The pages before the layer and those behind it: how far the middle ones are turned and how far the outer ones, how those are bent, and how much they flutter. A page is as long as it is, and there is always a cover over it. */
  get pages(): Float32Array { const [a, b, c, d] = this.leaves; const { opens } = this; return new Float32Array([[a, b], [c, d]].flatMap(([outer, inner], k) => { const far = Math.min(outer.x, opens[k] * 0.96); return [Math.min(inner.x, far * 0.7), far, clamp(-outer.v * 0.055 + (k ? 0.1 * this.flap : 0), -1.1 * far, 1.1 * far), this.flap * 0.02 * smooth(0, 0.12, far)]; })); }
  /** Where they are in their flutter; and where the layer is between the covers: to the side and up. */
  get flutters(): number { return this.flutter; } get slips(): readonly [number, number] { return [clamp(this.slip[0].x, -0.4, 0.4), clamp(this.slip[1].x, -0.5, 0.4)]; }
  /** What they do now besides walking. */
  get acts(): ActName | null { return this.act?.name ?? null; }
  /** Into something that does not give way: `x` and `z` say where it throws them back to, `hard` how fast they were, and `room` how much of it there is behind them: 1 is enough to lie down, a half to sit. Nobody falls twice in a row; and whoever was off the floor slides down first. */
  bump(x: number, z: number, hard: number, room = 1) {
    const stays = !room || this.time - this.fallen < 7; const falls = !stays && !this.air; this.speed = 0; this.press.v += 9 * hard; this.stretch.v -= 1.6 * hard; this.front.v += (falls ? -2 : 1.6) * hard; this.back.v += 2.4 * hard; this.hair[2].v += 40 * hard; this.limp[2].v += 260 * hard; this.x += x * 1.5; this.z += z * 1.5; this.wall = Math.atan2(-x, -z); this.slides = !stays && this.air;
    if (!falls) this.nod.v -= 2.4 * hard; this.do(!falls ? 'bump' : hard > 0.72 && room >= 1 ? 'fall' : 'trip');
  }
  do(name: ActName, at = 0) {
    if (this.thrown) return; this.deeds = (this.deeds + 1) & 255; const one: Act = ACTS[name]; if (one.thrown) { if (one.thuds) this.fallen = this.time; this.ready = 0; this.buffered = 0; this.was = { lean: this.nod.x, low: this.lay, feet: this.feet.map((f) => { const [x, z] = this.own(f.x, f.z); return { x, z, yaw: around(f.yaw - this.yaw), y: f.y, pitch: f.pitch, toe: f.toe }; }) }; this.nod.set(0); }
    if (name !== 'bump' && !one.thuds) this.wall = null; this.act = { name, at, sign: 0, hop: 0, thud: 0 }; this.hurry = 0;
  }
  /** Whether they have lost their feet, and nobody can tell them where to go. */
  get down(): boolean { return this.thrown !== null; }
  /** Where the book is over the floor, and how far it has come down to it: from nothing, for whoever stands, to one. */
  get lies(): readonly [x: number, z: number, low: number] { if (!this.thrown) return [this.x, this.z, 0]; const { book } = this.build; const high = (book.y[0] + book.y[1]) / 2; const [x, y, z] = put(this.body, [(book.x[0] + book.x[1]) / 2, high, 0]); return [...this.over(x, z), clamp(1 - y / high)]; }
  stop() { if (this.thrown) { this.rises(); return; } if (this.act) this.deeds = (this.deeds + 1) & 255; this.act = null; }
  /** Whoever only sits there gets up. */
  private rises() { const { act } = this; const sits = act && (ACTS[act.name] as Act).sits; if (act && sits && act.at > sits[0]) act.at = Math.max(act.at, sits[1]); }
  /** How far somebody crouches, from nothing to one. */
  get crouches(): number { return clamp(-this.holds.low.x / (CROUCH.low * this.manner.crouch)); }
  /** Where something as high as this has to be, to their side and ahead of them, so that a hand comes to it when they crouch: never higher than `top`, where their arm begins. And how long that arm is. */
  grasp(high: number): { side: number; ahead: number; top: number; long: number } { const { long, at } = this.arms.S.line; const [x, y] = at[0]; const up = y - this.high; const lean = CROUCH.nod * RAD; const top = this.high - CROUCH.low * this.manner.crouch + up * Math.cos(lean); const down = Math.max(0, top - high); const far = Math.sqrt(Math.max(30, (long * 0.77) ** 2 - down * down)); return { side: x + far * 0.26, ahead: CROUCH.ahead + up * Math.sin(lean) + far * 0.96, top, long }; }
  /** A place in the world, as it is on the book: how far along it, how high on it, and how far before its cover. */
  private onBook(p: V3): [number, number, number] { const [x, z] = this.own(p[0], p[2]); const m = this.body; const d = [x - m[3], p[1] - this.y - m[7], z - m[11]]; const at = (k: number) => m[k] * d[0] + m[k + 4] * d[1] + m[k + 8] * d[2]; const { book } = this.build; return [(at(0) - book.x[0]) / (book.x[1] - book.x[0]), (at(1) - book.y[0]) / (book.y[1] - book.y[0]), at(2) - book.front]; }
  /** How far a wall is behind them, for whoever leans against one; and whether they do. */ wallAt = 10; private leant = false;
  /** How far a book that leans back like this has to go until its upper edge is at that wall. */
  private gap(nod: number): number { const { book } = this.build; const lean = -nod * RAD; return Math.max(0, this.wallAt - this.manner.behind * Math.cos(lean) - (book.y[1] - book.y[0]) * Math.sin(lean)); }
  /** Out of the air, as when somebody comes. */
  drop(height: number) { this.y = height; this.from = height; this.rise = 0; this.air = true; this.aloft = 0.3; this.ready = 0; for (const f of this.feet) f.down = false; }
  /** From its own measure to the floor. */
  private over(x: number, z: number, yaw = this.yaw, ox = this.x, oz = this.z): [number, number] { const [c, s] = [Math.cos(yaw), Math.sin(yaw)]; return [ox + x * c + z * s, oz - x * s + z * c]; }
  private own(x: number, z: number): [number, number] { const [c, s] = [Math.cos(this.yaw), Math.sin(this.yaw)]; const [dx, dz] = [x - this.x, z - this.z]; return [dx * c - dz * s, dx * s + dz * c]; }

  step(dt: number, want: Want) {
    dt = Math.min(dt, 0.05); this.time += dt; this.steps.length = 0; this.landed = 0; this.thud = 0; this.left = false; const { manner } = this; const wants = Math.hypot(want.x, want.z) > 1 || !!want.leap; if (this.act && (ACTS[this.act.name] as Act).thrown) want = this.wall !== null && this.act.at < 0.6 ? { ...NOTHING, face: this.wall } : NOTHING; const asked = Math.hypot(want.x, want.z); const goal = Math.min(DASH, asked);
    // It turns to where it goes, slower the faster it is, and goes where it looks.
    const way = asked > 1 ? Math.atan2(want.x, want.z) : (want.face ?? this.yaw); let off = around(way - this.yaw); if (asked <= 1 && Math.abs(off) < (want.face !== undefined ? 0.12 : this.rest > 0.1 ? 0.55 : 0.02)) off = 0; const before = this.spin; const quick = this.air ? 3.4 : mix(13, 7.5, Math.min(1.3, this.speed / RUN)); const turn = off * ease(asked > 1 ? quick : 5, dt); this.yaw = around(this.yaw + turn); this.spin = mix(this.spin, turn / Math.max(dt, 1e-4), ease(18, dt));
    const free = asked > 1 ? smooth(2.6, 0.5, Math.abs(off)) : 0; const speed = goal * mix(0.25, 1, free); const was = this.speed; const rate = this.air ? 40 : speed > was ? (goal > WALK * 1.3 ? 190 : 150) : was > RUN ? 170 : 330; this.speed += clamp(speed - was, -rate * dt, rate * dt);
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]; this.x += s * this.speed * dt; this.z += c * this.speed * dt; const v = this.speed; const walk = smooth(0, WALK * 0.7, v); const run = smooth(WALK * 1.25, RUN * 0.92, v); const dash = smooth(RUN * 1.04, DASH, v);
    // Up and down: it bends first, and then it is off the floor.
    if (want.leap) this.buffered = 0.14; this.buffered -= dt; if (this.buffered > 0 && !this.air && !this.ready) { this.ready = 0.085; this.buffered = 0; }
    if (this.ready) { this.ready -= dt; this.squat.aim = 6.2; if (this.ready <= 0) { this.ready = 0; this.lift(LEAP * manner.lift ** 0.5); this.squat.v = -70; this.press.v -= 2.4; this.stretch.v += 2.3; this.slip[1].v -= 7; this.limp[1].v -= 150; } }
    if (this.act) { const { hop, thrown }: Act = ACTS[this.act.name]; const next = hop?.[this.act.hop]; if (wants && thrown) this.rises(); this.hurry += ((wants && thrown && this.act.at > 0.95 ? 1 : 0) - this.hurry) * ease(7, dt); this.act.at += dt * (1 + 1.7 * this.hurry); if (next && this.act.at > next[0]) { this.act.hop += 1; if (!this.air) { this.lift(next[1]); this.stretch.v += 1.1; } } }
    this.clapped += dt;
    if (this.air) {
      this.aloft += dt; this.from = Math.max(this.from, this.y); if (want.held && this.rise > 0 && this.hung < 0.16 && !this.claps) { this.hung += dt; this.rise += 130 * dt; }
      // It claps its covers together, and is thrown up by the air between them; the higher it is the less.
      if (this.buffered > 0 && this.aloft > 0.16 && this.clapped > 0.2 && this.y > 2) { this.buffered = 0; this.clapped = 0; this.claps += 1; this.rise = Math.max(this.rise * 0.45, -20) + CLAP * smooth(HEAVEN, HEAVEN - 110, this.y); this.wing.v -= 13; this.stretch.v += 1.7; this.press.v += 4; this.limp[1].v -= 420; this.slip[1].v -= 5; }
      const glides = want.held && this.rise < 0 && this.aloft > 0.34; this.rise -= WEIGHT * dt * (glides ? 0.34 : this.rise < 0 ? 1.12 : this.claps ? 0.86 : 1); if (glides && this.rise < -GLIDE) this.rise += (-GLIDE - this.rise) * ease(7, dt); this.rise = Math.max(this.rise, -330); this.y += this.rise * dt; this.wing.aim = glides ? 1 : this.claps && this.clapped < 0.55 ? 0.8 : 0;
      if (this.y <= 0 && this.rise < 0) { const hard = clamp(-this.rise / LEAP, 0.2, 1.6); this.fell = this.from; this.from = 0; this.claps = 0; this.y = 0; this.air = false; this.landed = hard; this.rise = 0; this.squat.v += (this.slides ? 40 : 128) * Math.min(hard, 1.35); this.press.v += 12 * hard; this.stretch.v -= 3.1 * Math.min(hard, 1.3); this.nod.v += 1.8 * hard; this.front.v += 1.1 * hard; this.back.v += 1.1 * hard; this.hair[1].v -= 44 * hard; this.limp[1].v -= 330 * hard; this.slip[1].v -= 10 * hard;  this.squeeze = 0.12 + 0.1 * hard; for (const f of this.feet) this.plant(f, hard); this.phase = v > 6 ? 0.04 : this.phase; if (this.slides) { this.slides = false; this.do('trip', 0.13); } }
    } else this.wing.aim = 0;
    this.wing.step(dt); if (this.wing.x < 0) { this.wing.x = 0; this.wing.v *= -0.2; }
    this.squat.step(dt, this.ready ? 6.2 : 0); this.strolls = !!want.own; this.rest = (v < 1 || want.own) && !this.air && !this.thrown ? this.rest + dt : 0;
    // The clock of the steps goes as long as somebody goes, or a foot is not at its place.
    const away = !this.thrown && this.feet.some((f) => this.lost(f)); const strides = mix(mix(asked <= 1 && away ? 2.3 : 1.3, 1.92, smooth(4, WALK, v)), 3.12, smooth(WALK, RUN, v)) * manner.pace * (1 + 0.34 * dash); const duty = mix(mix(0.63, 0.37, run), 0.27, dash); const cycle = 2 / strides; const going = v > 2 || away; if (going && !this.air) this.phase = (this.phase + dt / cycle) % 1;
    if (this.thrown) this.toss(); else if (!this.air) this.feet.forEach((f, i) => this.tread(f, (this.phase + i * 0.5) % 1, duty, cycle, v, run, going)); else this.feet.forEach((f, i) => this.float(f, i, dt));
    this.low.step(dt, this.air || this.thrown ? 0 : Math.min(0, ...this.feet.filter((f) => f.down).map((f) => this.reach(f))) - 0.22 * walk);
    // What hangs loose follows what carries it.
    const q = this.phase * TAU; const beat = Math.cos(2 * q); const [vx, vz] = [s * v, c * v]; const ax = clamp((vx - this.old.vx) / dt, -900, 900); const az = clamp((vz - this.old.vz) / dt, -900, 900); this.old = { vx, vz }; const [side, ahead] = [ax * c - az * s, ax * s + az * c]; const wind = Math.min(1.4, v / RUN); const fall = this.air ? clamp(-this.rise / LEAP, -1, 1.3) : 0; const breath = Math.sin(this.time * 1.9); const whirl = Math.min(1, Math.abs(this.spin) / 9); const air = manner.airy;
    const flap = run * (Math.sin(this.time * 31) * 0.55 + Math.sin(this.time * 47 + 1) * 0.35);
    const wing = Math.max(0, this.wing.x); const flutter = wing * (1.4 * Math.sin(this.time * 9) + 0.6 * Math.sin(this.time * 15 + 1)); const hold = this.holds;
    const before1 = 0.6 + 0.35 * breath + walk * (1 - run) * (1.9 + 1.5 * beat) * air + run * (3.1 + 2.3 * beat) + 2.8 * whirl + clamp(-ahead / 330, 0, 1) * 4 + Math.min(1.5, Math.max(0, fall)) * 2.6 + (this.air && fall <= 0 ? 0.8 : 0) + 7 * wing + flutter + hold.front.aim;
    const behind = 0.6 + 0.35 * breath + walk * (1 - run) * (2.7 - 1.8 * beat) * air + run * (12.5 + 3 * Math.cos(2 * q + 1.1) + 1.1 * flap + 6 * dash) * air + 2.8 * whirl + clamp(ahead / 330, 0, 1) * 4 + Math.min(1.5, Math.max(0, fall)) * 3 + (this.air && fall <= 0 ? 1.2 + 3 * wind : 0) + 15 * wing - flutter + hold.back.aim;
    this.front.step(dt, before1 * RAD); this.back.step(dt, behind * RAD); if (this.front.x < 0) { this.front.x = 0; this.front.v *= -0.25; } if (this.back.x < 0) { this.back.x = 0; this.back.v *= -0.25; }
    // The pages come after their covers, and the arms after the book.
    const [f1, b1] = this.opens; this.leaves[0].step(dt, f1 * 0.94); this.leaves[1].step(dt, this.leaves[0].x * 0.52); this.leaves[2].step(dt, b1 * 0.94); this.leaves[3].step(dt, this.leaves[2].x * 0.52); this.leaves.forEach((leaf, i) => { const most = i < 2 ? f1 : b1; if (leaf.x > most) { leaf.x = most; leaf.v = Math.min(leaf.v, 0); } else if (leaf.x < 0) { leaf.x = 0; leaf.v *= -0.2; } }); this.flap = run * (0.7 + 0.5 * dash) + (this.air ? 0.5 * Math.min(1, Math.abs(this.rise) / LEAP) : 0); this.flutter = (this.flutter + dt * (17 + 12 * run)) % TAU;
    this.limp[0].step(dt, clamp(-side / 13, -24, 24) - clamp(this.spin, -8, 8) * 2.4); this.limp[1].step(dt, Math.max(0, fall) * 15 - (this.air && this.rise > 0 ? 9 * Math.min(1, this.rise / LEAP) : 0) + whirl * 16 + run * 3 * beat); this.limp[2].step(dt, clamp(-ahead / 15, -26, 26) - wind * 7); this.slip[0].step(dt, clamp(-side / 1400, -0.3, 0.3)); this.slip[1].step(dt, run * 0.12 * -beat); this.jelly.forEach((one) => one.step(dt, 0));
    this.press.step(dt, this.air ? -0.24 * clamp(this.rise / LEAP) : (walk * 0.09 + run * 0.13) * beat); this.stretch.step(dt, this.ready ? -0.07 : this.air ? 0.055 * Math.min(1.2, Math.abs(this.rise) / LEAP) - 0.02 * wing : (walk * 0.008 + run * 0.022) * -beat); this.hair[0].step(dt, clamp(-side / 140, -3, 3) - this.spin * 0.42 + walk * 0.95 * Math.sin(q) + hold.roll.x * -0.075); this.hair[1].step(dt, Math.max(0, fall) * 6 - (this.air && this.rise > 0 ? 2.2 : 0) + walk * 0.35 * beat + run * 1.1 * beat); this.hair[2].step(dt, clamp(-ahead / 150, -3.2, 3.2) - wind * 3.3 + hold.nod.x * 0.07);
    // Eyes and a glance, for whoever stands.
    // Lids are quick to shut and slower to open, and now and then they do it twice.
    this.blinks -= dt; if (this.blinks < -0.24) this.blinks = this.next() < 0.18 ? 0.07 : 1.9 + this.next() * 4.4; this.blink = this.blinks < 0 ? smooth(0, 0.07, -this.blinks) * smooth(0.24, 0.1, -this.blinks) : 0;
    if (this.rest > 0.8) { this.glance.at -= dt; if (this.glance.at < 0) { const looks = this.next() < 0.62; const was = this.glance.yaw; this.glance = { at: 1.1 + this.next() * 2.6, yaw: looks ? (this.next() - 0.5) * 0.5 : 0, nod: looks ? (this.next() - 0.6) * 0.16 : 0 }; if (Math.abs(this.glance.yaw - was) > 0.2 && this.next() < 0.45) this.blinks = 0; } } else this.glance = { at: 1.2, yaw: 0, nod: 0 };
    if (this.rest > 1.4 && !this.act) { this.shifts -= dt; if (this.shifts < 0) { this.shifts = 3.4 + this.next() * 4.2; this.weight.aim = this.weight.aim > 0 ? (this.next() < 0.3 ? 0 : -1) : 1; } } else { this.shifts = Math.min(this.shifts, 1.6); this.weight.aim = 0; } this.weight.step(dt);
    this.gaze[0].step(dt, this.glance.yaw); this.gaze[1].step(dt, this.glance.nod); this.nod.step(dt, clamp(ahead / 330, -1, 1) * 0.13 + walk * 0.045 + run * 0.17 * (1 + 0.16 * beat) + 0.07 * dash + (this.air ? -0.10 * clamp(this.rise / LEAP) + 0.11 * Math.min(1.2, Math.max(0, fall)) + wing * 0.26 : 0)); this.tilt.step(dt, clamp(-(this.spin - (this.spin - before) * 0.2) * v * (this.air ? 0.0016 : 0.00095), -0.34, 0.34)); this.twist.step(dt, clamp(off, -0.6, 0.6) * 0.35);
    // What they do besides going: an act is over when its time is, or when somebody wants to go on.
    this.says.length = 0; this.squeeze -= dt; if (this.act && (asked > 1 || want.leap) && this.act.name !== 'surprise' && this.act.name !== 'bump') this.stop(); this.thrown = null; const { act } = this; let goal_: Partial<Hold> = {}; let touch: { B?: Touch; S?: Touch } = NOWHERE; let mien: MienName = this.squeeze > 0 ? 'shut' : this.air ? (this.rise < -150 && this.from - this.y > 50 ? 'fright' : this.rise > 0 || wing > 0.3 ? 'joy' : 'glad') : run > 0.5 ? 'will' : (this.feel ?? (walk > 0.3 ? 'glad' : 'calm')); let talks = 0; let look: readonly [number, number] = [clamp(this.glance.yaw * 3.1 - this.gaze[0].x * 1.3 + clamp(off, -1, 1) * 0.6, -0.8, 0.8) + this.looks[0], this.gaze[1].x * 2 - this.glance.nod * 6 + this.looks[1]];
    if (act) { const one: Act = ACTS[act.name]; const { at } = act; if (!one.stays && at > one.long) { this.act = null; this.wall = null; } else { this.thrown = one.thrown?.(at, this.high) ?? null; const thud = one.thuds?.[act.thud]; if (thud && at > thud[0]) { act.thud += 1; const hard = thud[1]; this.thud = hard; this.front.v += 3 * hard; this.press.v += 10 * hard; this.hair[1].v += 26 * hard; this.hair[2].v -= 46 * hard; this.limp[2].v -= 240 * hard; this.jelly.forEach((k, i) => { k.v += (i % 2 ? 2.4 : 6) * hard; }); } goal_ = one.hold(at); touch = one.hands?.(at) ?? NOWHERE; if (one.grasps) goal_ = { ...goal_, low: (goal_.low ?? 0) * manner.crouch }; if (one.leans) goal_ = { ...goal_, ahead: -this.gap(goal_.nod ?? 0) * one.leans(at) }; if (one.grasps && this.touch) touch = { ...touch, S: [...this.onBook(this.touch), one.grasps(at)] }; mien = one.mien(at); if (one.talks && at > one.talks[0] && at < one.talks[1]) talks = 1; if (one.gaze) look = one.gaze; const sign = one.signs?.[act.sign] ?? (one.stays && one.signs && at > one.signs[0][0] + act.sign * 2.7 ? one.signs[0] : undefined); if (sign && (act.sign >= (one.signs?.length ?? 0) || at > sign[0])) { this.says.push(sign[1]); act.sign += 1; } } }
    for (const side of ['B', 'S'] as const) { const [was, to] = [this.hands[side], touch[side]]; this.hands[side] = to ? was[3] < 0.01 ? to : [mix(was[0], to[0], ease(16, dt)), mix(was[1], to[1], ease(16, dt)), mix(was[2], to[2], ease(16, dt)), mix(was[3], to[3], ease(20, dt))] : [was[0], was[1], was[2], was[3] * Math.exp(-9 * dt)]; }
    const haste = this.thrown && act ? mix(3, 1, smooth(0.12, 0.5, act.at)) : 1; for (const key of HOLDS) this.holds[key].step(dt * haste, goal_[key] ?? 0); this.face.talks = talks; this.face.gaze = [this.eyes[0].step(dt, clamp(look[0], -1, 1)), this.eyes[1].step(dt, clamp(look[1], -1, 1))]; this.face.step(dt, mien, this.acts === 'sleep' ? 0 : this.blink); this.ran = run > 0.5 ? this.ran + dt : this.rest > 0.6 ? 0 : this.ran;
    /* The arms are left behind on the way up, float out at the top, and rise as it comes down. */ this.up.step(dt, this.air ? mix(0.16, 0.66, smooth(0.8, -0.5, this.rise / LEAP)) + 0.34 * wing : 0); this.slide.step(dt, this.air ? 7.5 : run * 1.8); this.swing.step(dt, this.air ? 0 : 1); this.pose(walk, run, duty);
  }
  /** How much higher or lower the hips could be over a foot that stands there, with its leg nearly straight. */
  private reach(f: Foot): number { const leg = this.legs[f.side]; const [x, z] = this.own(f.x, f.z); const [c, s] = [Math.cos(f.pitch), Math.sin(f.pitch)]; const pivot = f.pitch > 0 ? leg.ball : leg.heel; const [dy, dz] = [leg.ankle[1] - 0.35, leg.ankle[2] - pivot[2]]; const y = 0.35 + dy * c - dz * s; const ahead = z - leg.home[2] + pivot[2] + dy * s + dz * c; const whole = leg.long * 0.978; return y + Math.sqrt(Math.max(200, whole * whole - (x - leg.hip[0]) ** 2 - ahead * ahead)) - leg.hip[1]; }
  /** Whether a foot stands somewhere it does not belong. */
  private lost(f: Foot) { if (!f.down) return true; const [x, z] = this.over(this.legs[f.side].home[0], this.legs[f.side].home[2]); return Math.hypot(f.x - x, f.z - z) > 1.3 || Math.abs(around(f.yaw - this.yaw)) > 0.3; }
  /** Off the floor, as fast as this. */
  private lift(fast: number) { this.air = true; this.aloft = 0; this.hung = 0; this.claps = 0; this.from = 0; this.rise = fast; this.left = true; this.squat.aim = 0; for (const f of this.feet) { f.down = false; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; } }
  private plant(f: Foot, hard: number) { f.down = true; f.y = 0; f.pitch = 0; f.toe = 0; this.steps.push({ x: f.x, z: f.z, side: f.side, hard }); const i = f.side === 'L' ? 0 : 2; this.jelly[i].v -= 5 * hard ** 1.5; this.jelly[i + 1].v += 3 * hard ** 1.5; }
  /** A foot at the part `p` of its round: first it stands, then it goes to where it will be needed next. */
  private tread(f: Foot, p: number, duty: number, cycle: number, v: number, run: number, going: boolean) {
    const leg = this.legs[f.side]; const moves = smooth(1, WALK * 0.6, v);
    if (!going) { if (!f.down) this.plant(f, 0.25); f.pitch = f.side === 'R' ? -this.holds.tap.x * RAD : 0; f.toe = 0; f.y = 0; return; }
    if (p < duty) { // On the floor. Its heel comes up before it leaves.
      if (!f.down) this.plant(f, mix(0.35, 0.8, run)); const u = p / duty; const strike = moves * mix(13, 5, run) * smooth(0.16, 0, u); const off = moves * mix(26, 34, run) * smooth(mix(0.62, 0.5, run), 1, u); f.pitch = (off - strike) * RAD; f.toe = off * 0.72 * RAD; f.y = 0; return;
    }
    if (f.down) { f.down = false; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; } const u = (p - duty) / (1 - duty); const wait = (1 - u) * (1 - duty) * cycle; const reach = v * duty * cycle * 0.5; const yaw = around(this.yaw + clamp(this.spin, -5, 5) * wait * 0.6); const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    // At rest the feet go back to where they are drawn, one before the other.
    const wide = mix(leg.home[0], leg.wide, moves); const front = mix(leg.home[2], 0, moves); const [tx, tz] = this.over(wide, front, yaw, this.x + s * (v * wait + reach), this.z + c * (v * wait + reach)); const e = smooth(0, 1, u) * 0.55 + (1 - (1 - u) ** 2.4) * 0.45;
    f.x = mix(f.fx, tx, e); f.z = mix(f.fz, tz, e); f.yaw = f.fyaw + around(yaw - f.fyaw) * smooth(0, 0.8, u); const high = mix(1.5, mix(2.5, 7.2, run), moves) * this.manner.bounce ** 0.4; f.y = high * Math.sin(Math.PI * u ** mix(0.82, 0.7, run)); f.pitch = moves * (mix(26, 40, run) * smooth(0.62, 0, u) - mix(13, 5, run) * smooth(0.55, 1, u)) * RAD; f.toe = moves * mix(18, 24, run) * smooth(0.3, 0, u) * RAD;
  }
  /** Off the floor the legs hang: stretched on the way up, drawn in at the top, and looking for the floor on the way down. */
  private float(f: Foot, i: number, dt: number) {
    const leg = this.legs[f.side]; const up = clamp(this.rise / LEAP, -1.2, 1.2); const wind = Math.min(1.25, this.speed / RUN); const tuck = smooth(0.75, 0, up) * smooth(-1.05, -0.15, up); const sign = i ? -1 : 1; const x = mix(leg.home[0], leg.wide, 0.3); const z = sign * mix(2.6, 8.4 * smooth(-1.1, 0.6, up) + 2, wind) + wind * (up < 0 ? 4 * -up : -3 * up); const y = -1.4 * clamp(up) + tuck * (i ? 4.4 : 6.4) + (up < 0 ? 0.9 * tuck : 0);
    const [tx, tz] = this.over(x, z); const k = ease(18, dt); const near = this.y < 4 && this.rise < 0 ? 1 : k; f.x += (tx - f.x) * near + this.speed * Math.sin(this.yaw) * dt * (1 - near); f.z += (tz - f.z) * near + this.speed * Math.cos(this.yaw) * dt * (1 - near); f.yaw += around(this.yaw - f.yaw) * k; f.y = Math.max(-this.y, mix(f.y, y, k)); f.pitch = mix(f.pitch, (up > 0 ? 34 * up : 6 * up + (i ? 14 : 4) * tuck) * RAD, k); f.toe = mix(f.toe, up > 0 ? 0.12 : 0, k);
  }

  /** The feet of somebody who is thrown: from where they were to where they are flung. */
  private toss() { const { thrown, was, act } = this; if (!thrown || !act) return; const k = smooth(0, 0.16, act.at); this.feet.forEach((f, i) => { const [up, ahead, toes, out] = thrown.feet[i]; const from = was.feet[i]; const { home } = this.legs[f.side]; const side = i ? 1 : -1; [f.x, f.z] = this.over(mix(from.x, home[0] + side * 0.05 * out, k), mix(from.z, home[2] + ahead, k)); f.yaw = around(this.yaw + mix(from.yaw, side * out * RAD, k)); f.y = mix(from.y, 0, k) + up; f.pitch = mix(from.pitch, 0, k) - toes * RAD; f.toe = mix(from.toe, 0, k); f.down = true; }); }

  /** Where all of it stands. Nothing here makes it larger or smaller: a book is stiff. */
  root(turn = 0): M34 { return after(moved(this.x, this.y, this.z), turnY(this.yaw + turn)); }
  /** All the bones, for how things are now. */
  private pose(walk: number, run: number, duty: number) {
    const { build, manner, holds: h } = this; const { book } = build; const q = (this.phase - duty / 2) * TAU; const lone = Math.cos(q); const beat = Math.cos(2 * q); const on = this.air ? 0 : 1; // Walking, it goes over the leg it stands on as over a stick. Running, it sinks into that leg and flies on to the next.
    const bob = on * (this.low.x * (1 - run) + walk * (1 - run) * manner.bounce * 0.45 * -beat - run * manner.bounce * (1.5 + 2.5 * beat)); const rests = on * (1 - walk) * this.weight.x; const sway = on * manner.sway * -lone * (walk * mix(1.7, 0.8, run)) + h.side.x + rests * 1.35 * manner.sway; const middle: V3 = [(book.x[0] + book.x[1]) / 2, book.y[0], 0]; const breath = Math.sin(this.time * 1.9); const { thrown, was, act } = this; const since = thrown && act ? smooth(0.09, 0, act.at) : 0;
    const pitch = (thrown ? was.lean * since - thrown.tip * RAD : 0) + this.nod.x + this.gaze[1].x + this.squat.x * 0.016 + h.nod.x * RAD; const roll = this.tilt.x + on * manner.sway * lone * walk * mix(4.6, 2.6, run) * RAD + (1 - walk) * 0.6 * RAD * Math.sin(this.time * 0.95) + rests * 2.1 * RAD - h.roll.x * RAD; const yaw = this.twist.x + this.gaze[0].x + on * walk * mix(6.6, 10, run) * RAD * Math.sin(q) - rests * 3 * RAD + h.turn.x * RAD;
    const low = bob - this.squat.x + (1 - walk) * on * 0.24 * breath - Math.abs(rests) * 0.35 + h.low.x + (thrown ? thrown.y - this.high + was.low * since : 0); this.lay = low; /* A wall does not give way either. */ this.leant = !!(act && (ACTS[act.name] as Act).leans) || (this.leant && h.ahead.x < -0.1); const back = this.leant ? Math.max(h.ahead.x, -this.gap(pitch / RAD)) : h.ahead.x; const body = all(moved(sway, low, back + (thrown?.z ?? 0)), about(middle, all(turnY(yaw), turnX(pitch), turnZ(roll)))); this.body = body; this.set(BONE.body, body);
    const deep = smooth(5, 16, -low); for (const f of this.feet) this.leg(f, body, deep);
    // Arms go against the legs, and each part of them a little later than the one before it. The one below hangs from the edge beside the spine; the one at the open side comes out of the layer there, and goes along it.
    const w = this.swing.x; const lifted = this.up.x; const arms = w * manner.arms * walk; const round = this.phase * TAU; const goes = (late: number) => Math.cos(round - late); const idle = (1 - walk) * w; const airs = (late: number) => idle * Math.sin(this.time * 1.15 - late); const [aside, up, ahead] = this.limp; const give = 1 + clamp(this.stretch.x, -0.12, 0.14) * 0.8;
    const { slides } = manner; const S = this.build.lines.armS.at[0]; const along = clamp(clamp(this.slide.x + w * (run * 2.4 + walk * 0.7) * goes(0) + h.up.x + h.raiseS.x * (manner.raised.S.up ?? 0), slides[0], slides[1]), book.sily[0] + 1 - S[1], book.sily[1] - 2 - S[1]); const root = after(body, moved(0, along, 0)); this.set(BONE.rootS, root);
    const bent = (side: 'B' | 'S', own: Bend): Bend => { const to = side === 'B' ? -1 : 1; const raise = h[`raise${side}`].x; const raised = manner.raised[side]; const late: Bend = { out: to * aside.x * 0.3 + up.x * 0.45, bend: to * aside.x * 0.45 + up.x * 0.4, curl: to * aside.x * 0.5 + up.x * 0.35, open: 0, swing: ahead.x * 0.35, fore: ahead.x * 0.45, dip: ahead.x * 0.5, twist: 0 }; const now = Object.fromEntries(BENDS.map((key) => [key, (own[key] + late[key] + h[`${key}${side}`].x + raise * (raised[key] ?? 0)) * (key === 'open' ? 0.01 : RAD)])) as Bend;
      // A hand that is somewhere on the book is brought there by what is soft in the arm.
      const at = this.hands[side]; if (at[3] < 0.004) return now; const [bx, by] = [book.x[1] - book.x[0], book.y[1] - book.y[0]]; const found = this.arms[side].reach([book.x[0] + at[0] * bx, book.y[0] + at[1] * by - (side === 'S' ? along : 0), book.front + at[2]], now); for (const key of ['out', 'bend', 'swing', 'fore'] as const) now[key] = mix(now[key], found[key], at[3]); return now; };
    this.arms.B.put(this.bones, body, bent('B', { out: w * (walk * 2 + run * 5) + lifted * 46 + 1.1 * airs(0), bend: lifted * 34 + 1.5 * airs(0.7), curl: lifted * -12 + 1.8 * airs(1.4), open: 0, swing: -arms * mix(23, 36, run) * goes(0.1) + idle * 1.6 * breath, fore: -arms * mix(12, 20, run) * goes(0.8) + arms * mix(8, 34, run), dip: -arms * mix(9, 15, run) * goes(1.4), twist: 0 }), give);
    this.arms.S.put(this.bones, root, bent('S', { out: w * (walk * 5 + run * 14) + lifted * 44 + 1.2 * airs(0.4), bend: lifted * 30 + 1.5 * airs(1.1), curl: 1.8 * airs(1.8), open: w * (walk * 10 + run * 26) + lifted * 70, swing: arms * mix(16, 34, run) * goes(0.1), fore: arms * mix(9, 18, run) * goes(0.8) + arms * mix(4, 24, run), dip: arms * mix(7, 14, run) * goes(1.4), twist: 0 }), give);
  }
  /** One leg, from the book to a foot. `deep` is how far somebody crouches: then the knees go to the sides. */
  private leg(f: Foot, body: M34, deep: number) {
    const { hip, ankle, ball, heel, home, soft, long: whole } = this.legs[f.side]; const [fx, fz] = this.own(f.x, f.z); const turned = around(f.yaw - this.yaw); const pivot = f.pitch > 0 ? ball : heel; let foot = all(moved(fx, f.y, fz), turnY(turned), moved(-home[0], 0, -home[2]), about([pivot[0], 0.35, pivot[2]], turnX(f.pitch)));
    // Out of reach: the foot comes along. And in the air it does not come nearer than something soft lets it.
    const way = sub(put(foot, ankle), put(body, hip)); const d = long(way) || 1; const [far, near, soon] = [whole * GIVE.most, whole * GIVE.near, whole * GIVE.soon]; if (d > far) foot = after(moved(...times(way, far / d - 1)), foot); else if (!f.down && d < soon) { const shift = times(way, (near + (soon - near) * Math.exp((d - soon) / (soon - near))) / d - 1); foot = after(moved(shift[0], Math.max(shift[1], 0.25 - f.y - (this.air ? this.y : 0)), shift[2]), foot); }
    const out = f.side === 'L' ? -1 : 1; const i = f.side === 'L' ? 0 : 2; soft.put(this.bones, body, foot, clamp(out * mix(0.14, 0.7, deep) + this.holds.knees.x * RAD, -1.2, 1.2), [this.jelly[i].x, this.jelly[i + 1].x * out]); const first = f.side === 'L' ? BONE.footL : BONE.footR; this.set(first, foot); this.set(first + 1, after(foot, about(ball, turnX(-f.toe)))); f.at = put(foot, ankle);
  }
  private set(i: number, m: M34) { this.bones.set(m, i * 12); }
}
