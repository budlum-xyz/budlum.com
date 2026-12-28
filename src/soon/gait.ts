/**
 * How the four of them move. Each is a book with a soft layer in its middle.
 * The layer stays straight, and everything hangs on it: two legs and an arm
 * come out of it below, and the other arm at its open side, where it can also
 * go up and down along the edge. Nothing can come out where the spine is.
 * They are soft, so that knees and elbows bend a little only, and only where
 * they are drawn; what is missing after that is given by the layer and the
 * limbs themselves, which become shorter and wider. The pages before and
 * behind the layer are not held: they open a little with every step, and those
 * behind much more when somebody runs into the air. And because it is a book it
 * can do what no one else can: clap its covers together, and fly.
 *
 * Nothing here paints. A foot that stands on the floor stays where it is.
 */
import { ACTS, HOLDS, type Act, type ActName, type Hold, type SignKind } from './acts.ts';
import { Face, type Drawn, type MienName } from './face.ts';
import { about, after, all, add, around, chance, clamp, cross, dot, drawn, ease, long, mix, moved, put, RAD, scaled, smooth, still, sub, TAU, times, toward, turnOnly, turnX, turnY, turnZ, unit, type M34, type V3 } from './math.ts';
import { Spring } from './time.ts';

type Side = 'L' | 'R';
export type Joints = Record<`${'hip' | 'knee' | 'ankle' | 'ball' | 'heel' | 'toe'}${Side}` | `${'shoulder' | 'elbow' | 'wrist' | 'tip'}${'B' | 'S'}`, V3>;
export type Build = { sole: number; top: number; book: { x: V2; y: V2; front: number; back: number; inner: number; sil: V2; silx: V2; sily: V2 }; joints: Joints };
type V2 = readonly [number, number];
/** The bones, in the order the picture of a figure counts them. */
export const BONE = { body: 0, hipL: 1, kneeL: 2, footL: 3, toeL: 4, hipR: 5, kneeR: 6, footR: 7, toeR: 8, shoulderB: 9, elbowB: 10, handB: 11, shoulderS: 12, elbowS: 13, handS: 14, rootS: 15 } as const;
export const BONES = 16;

/** How fast they go, in the measure of the figures: Lubo is 52 high. */
export const WALK = 36; export const RUN = 96; /** And whoever runs on straight ahead becomes faster still, up to this. */ export const DASH = 168;
export const LEAP = 118; const WEIGHT = 300; /** How fast one clap of the covers takes them up, how high they may fly, and how fast they come down on open covers. */ const CLAP = 104; export const HEAVEN = 250; const GLIDE = 33;
/** The most a knee or an elbow bends more than it is drawn, and how far a limb gives when that is not enough. */
export const BEND = { walk: 26 * RAD, run: 43 * RAD } as const; const GIVE = { least: 0.84, most: 1.07 } as const;

/** Each has a way of their own to go. */
/** How far the pages open at the most, in degrees, before the layer and behind it. Hair lies over the covers and holds them: whoever has some opens a little in front, and behind not at all. */
const BARE = [8, 17] as const; const HELD = [3.4, 0] as const;
export type Manner = { opens: readonly [front: number, back: number]; pace: number; sway: number; bounce: number; lift: number; arms: number; airy: number };
export const MANNERS: Record<string, Manner> = {
  lubo: { opens: BARE, pace: 1, sway: 1, bounce: 1, lift: 1, arms: 1, airy: 1 },
  bordo: { opens: HELD, pace: 1.05, sway: 0.8, bounce: 0.8, lift: 0.9, arms: 0.85, airy: 0.9 },
  green: { opens: HELD, pace: 1.03, sway: 1.3, bounce: 1.25, lift: 1.05, arms: 1.15, airy: 1.05 },
  white: { opens: HELD, pace: 0.94, sway: 1.12, bounce: 0.85, lift: 1.15, arms: 0.95, airy: 1.1 },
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
export type Want = { /** Where to, over the floor, as fast as it is long. */ x: number; z: number; /** Pressed right now. */ leap?: boolean; /** Still pressed: the leap goes higher. */ held?: boolean; /** Where to look while nobody goes anywhere. */ face?: number };
type Foot = { side: Side; x: number; z: number; yaw: number; /** Where it left the floor. */ fx: number; fz: number; fyaw: number; down: boolean; /** Right now: how high, and how its sole leans. */ y: number; pitch: number; toe: number; at: V3 };
export type Step = { x: number; z: number; side: Side; hard: number };

export class Walker {
  x = 0; y = 0; z = 0; yaw = 0; speed = 0; /** How fast it turns. */ spin = 0; private rise = 0; phase = 0.2; air = false; /** How long it has been off the floor, and how long it has stood still. */ aloft = 0; rest = 0; private ready = 0; private buffered = 0; private hung = 0;
  /** How far the pages before the layer are open, and those behind it. */ readonly front = new Spring(0, 150, 9.5); readonly back = new Spring(0, 105, 7.2);
  /** How much the layer is pressed out. */ readonly press = new Spring(0, 260, 13); private readonly squat = new Spring(0, 240, 17); private readonly nod = new Spring(0, 120, 13); private readonly tilt = new Spring(0, 120, 12); private readonly twist = new Spring(0, 90, 12); private readonly slide = new Spring(0, 120, 14); private readonly up = new Spring(0, 70, 11); private readonly swing = new Spring(1, 60, 14); /** How far the legs, as they stand, let it come up. */ private readonly low = new Spring(0, 620, 44);
  /** Hair hangs after what carries it: to the side, up, and forwards. */ readonly hair = [new Spring(0, 85, 6.5), new Spring(0, 95, 7.5), new Spring(0, 75, 6)] as const;
  /** How much the eyes are shut. */ blink = 0; private blinks = 2; private glance = { at: 1.5, yaw: 0, nod: 0 }; private readonly gaze = [new Spring(0, 60, 14), new Spring(0, 60, 14)] as const; /** The eyes go first, and the head after them. */ private readonly eyes = [new Spring(0, 900, 54), new Spring(0, 900, 54)] as const; /** Whoever stands for long stands on one leg, and then on the other. */ private readonly weight = new Spring(0, 24, 8.4); private shifts = 2.6;
  /** Taller and thinner, or the other way: what is soft does it at every jump. */ readonly stretch = new Spring(0, 210, 13); /** How far the covers are wings now. */ readonly wing = new Spring(0, 90, 11); private clapped = 9; /** How often they have clapped since they left the floor, and from how high they fell. */ claps = 0; private from = 0; fell = 0;
  /** How often they began to do something, or broke it off, counted round. */ deeds = 0;
  readonly face: Face; /** How they look at things while nothing else is the matter. */ feel: MienName | null = null; /** How long they have been running. */ ran = 0; private act: { name: ActName; from: number; sign: number; hop: number } | null = null; private readonly holds = Object.fromEntries(HOLDS.map((key) => [key, new Spring(0, key === 'front' || key === 'back' ? 240 : 130, key === 'front' || key === 'back' ? 15 : 14)])) as Record<keyof Hold, Spring>; /** The signs that come up now. */ readonly says: SignKind[] = []; private squeeze = 0; /** Where the eyes would like to look. */ looks: [number, number] = [0, 0];
  readonly bones = new Float32Array(BONES * 12); readonly feet: readonly [Foot, Foot]; readonly steps: Step[] = []; /** How hard it came down in this moment, or nothing. */ landed = 0; left = false;
  /** The book, as it stands on the legs. */ body: M34 = still(); private time = 0; private old = { vx: 0, vz: 0 }; private readonly next; readonly build: Build; readonly manner: Manner; private readonly legs: Record<Side, { hip: V3; knee: V3; ankle: V3; ball: V3; heel: V3; a: number; b: number; way1: V3; way2: V3; home: V3; wide: number }>; /** From the floor to where the legs begin. */ readonly high: number;
  constructor(build: Build, manner: Manner = MANNERS.lubo, seed = 5, drawn?: Drawn) {
    this.face = new Face(drawn); this.next = chance(seed); this.manner = manner; const up = (p: V3): V3 => [p[0], p[1] - build.sole, p[2]]; const j = Object.fromEntries(Object.entries(build.joints).map(([k, p]) => [k, up(p)])) as Joints;
    this.build = { ...build, joints: j, book: { ...build.book, y: [build.book.y[0] - build.sole, build.book.y[1] - build.sole], sily: [build.book.sily[0] - build.sole, build.book.sily[1] - build.sole] }, top: build.top - build.sole, sole: 0 }; this.high = this.build.book.y[0];
    const leg = (s: Side) => { const [hip, knee, ankle, ball, heel] = [j[`hip${s}`], j[`knee${s}`], j[`ankle${s}`], j[`ball${s}`], j[`heel${s}`]]; const [one, two] = [sub(knee, hip), sub(ankle, knee)]; return { hip, knee, ankle, ball, heel, a: long(one), b: long(two), way1: unit(one), way2: unit(two), home: [ankle[0], 0, ankle[2]] as V3, wide: mix(ankle[0], hip[0], 0.62) }; };
    this.legs = { L: leg('L'), R: leg('R') }; const foot = (side: Side): Foot => { const h = this.legs[side].home; return { side, x: h[0], z: h[2], yaw: 0, fx: h[0], fz: h[2], fyaw: 0, down: true, y: 0, pitch: 0, toe: 0, at: h }; }; this.feet = [foot('L'), foot('R')]; this.pose(0, 0, 0.62);
  }
  /** Put it somewhere, standing. */
  place(x: number, z: number, yaw: number) { this.x = x; this.z = z; this.yaw = yaw; this.speed = 0; this.y = 0; this.rise = 0; this.air = false; for (const f of this.feet) { [f.x, f.z] = this.over(this.legs[f.side].home[0], this.legs[f.side].home[2]); f.yaw = yaw; f.down = true; f.y = 0; f.pitch = 0; f.toe = 0; } }
  /** Goes on where another was, as fast and as high. */
  follow(was: Walker) { this.place(was.x, was.z, was.yaw); this.speed = was.speed; this.phase = was.phase; if (was.air) { this.y = was.y; this.rise = was.rise; this.air = true; this.aloft = was.aloft; this.hung = was.hung; }
    for (const key of ['front', 'back', 'press', 'squat', 'nod', 'tilt', 'twist', 'slide', 'up', 'swing', 'low', 'stretch', 'wing'] as const) { this[key].x = was[key].x; this[key].v = was[key].v; } this.claps = was.claps; this.from = was.from; this.feet.forEach((f, i) => { const { x, z, yaw, fx, fz, fyaw, down, y, pitch, toe } = was.feet[i]; Object.assign(f, { x, z, yaw, fx, fz, fyaw, down, y, pitch, toe }); });
    const run = smooth(WALK * 1.25, RUN * 0.92, this.speed); this.pose(smooth(0, WALK * 0.7, this.speed), run, mix(0.63, 0.37, run));
  }
  /** How far the pages are open, in radians: what the springs would like, and never more than there is room for. */
  get opens(): [front: number, back: number] { const give = (x: number, most: number) => (most ? most * RAD * (1 - Math.exp(-Math.max(0, x) / (most * RAD))) : 0); return [give(this.front.x, this.manner.opens[0]), give(this.back.x, this.manner.opens[1])]; }
  /** How the pages behind trail after their cover. */
  get bow(): number { return this.manner.opens[1] ? clamp(this.back.v * 0.012, -0.22, 0.22) : 0; }
  /** What they do now besides walking. */
  get acts(): ActName | null { return this.act?.name ?? null; }
  /** Into something that does not give way: `x` and `z` say where it throws them back to, and `hard` how fast they were. */
  bump(x: number, z: number, hard: number) { this.speed = 0; this.press.v += 9 * hard; this.stretch.v -= 1.6 * hard; this.front.v += 1.6 * hard; this.back.v += 2.4 * hard; this.nod.v -= 2.4 * hard; this.hair[2].v += 40 * hard; this.x += x * 1.5; this.z += z * 1.5; this.do('bump'); }
  do(name: ActName) { this.deeds = (this.deeds + 1) & 255; this.act = { name, from: this.time, sign: 0, hop: 0 }; }
  stop() { if (this.act) this.deeds = (this.deeds + 1) & 255; this.act = null; }
  /** Out of the air, as when somebody comes. */
  drop(height: number) { this.y = height; this.from = height; this.rise = 0; this.air = true; this.aloft = 0.3; this.ready = 0; for (const f of this.feet) f.down = false; }
  /** From its own measure to the floor. */
  private over(x: number, z: number, yaw = this.yaw, ox = this.x, oz = this.z): [number, number] { const [c, s] = [Math.cos(yaw), Math.sin(yaw)]; return [ox + x * c + z * s, oz - x * s + z * c]; }
  private own(x: number, z: number): [number, number] { const [c, s] = [Math.cos(this.yaw), Math.sin(this.yaw)]; const [dx, dz] = [x - this.x, z - this.z]; return [dx * c - dz * s, dx * s + dz * c]; }

  step(dt: number, want: Want) {
    dt = Math.min(dt, 0.05); this.time += dt; this.steps.length = 0; this.landed = 0; this.left = false; const { manner } = this; const asked = Math.hypot(want.x, want.z); const goal = Math.min(DASH, asked);
    // It turns to where it goes, slower the faster it is, and goes where it looks.
    const way = asked > 1 ? Math.atan2(want.x, want.z) : (want.face ?? this.yaw); let off = around(way - this.yaw); if (asked <= 1 && Math.abs(off) < (want.face !== undefined ? 0.12 : this.rest > 0.1 ? 0.55 : 0.02)) off = 0; const before = this.spin; const quick = this.air ? 3.4 : mix(13, 7.5, Math.min(1.3, this.speed / RUN)); const turn = off * ease(asked > 1 ? quick : 5, dt); this.yaw = around(this.yaw + turn); this.spin = mix(this.spin, turn / Math.max(dt, 1e-4), ease(18, dt));
    const free = asked > 1 ? smooth(2.6, 0.5, Math.abs(off)) : 0; const speed = goal * mix(0.25, 1, free); const was = this.speed; const rate = this.air ? 40 : speed > was ? (goal > WALK * 1.3 ? 190 : 150) : was > RUN ? 170 : 330; this.speed += clamp(speed - was, -rate * dt, rate * dt);
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)]; this.x += s * this.speed * dt; this.z += c * this.speed * dt; const v = this.speed; const walk = smooth(0, WALK * 0.7, v); const run = smooth(WALK * 1.25, RUN * 0.92, v); const dash = smooth(RUN * 1.04, DASH, v);
    // Up and down: it bends first, and then it is off the floor.
    if (want.leap) this.buffered = 0.14; this.buffered -= dt; if (this.buffered > 0 && !this.air && !this.ready) { this.ready = 0.085; this.buffered = 0; }
    if (this.ready) { this.ready -= dt; this.squat.aim = 6.2; if (this.ready <= 0) { this.ready = 0; this.lift(LEAP * manner.lift ** 0.5); this.squat.v = -70; this.press.v -= 2.4; this.stretch.v += 2.3; } }
    if (this.act) { const { hop }: Act = ACTS[this.act.name]; const next = hop?.[this.act.hop]; if (next && this.time - this.act.from > next[0]) { this.act.hop += 1; if (!this.air) { this.lift(next[1]); this.stretch.v += 1.1; } } }
    this.clapped += dt;
    if (this.air) {
      this.aloft += dt; this.from = Math.max(this.from, this.y); if (want.held && this.rise > 0 && this.hung < 0.16 && !this.claps) { this.hung += dt; this.rise += 130 * dt; }
      // It claps its covers together, and is thrown up by the air between them; the higher it is the less.
      if (this.buffered > 0 && this.aloft > 0.16 && this.clapped > 0.2 && this.y > 2) { this.buffered = 0; this.clapped = 0; this.claps += 1; this.rise = Math.max(this.rise * 0.45, -20) + CLAP * smooth(HEAVEN, HEAVEN - 110, this.y); this.wing.v -= 13; this.stretch.v += 1.7; this.press.v += 4; }
      const glides = want.held && this.rise < 0 && this.aloft > 0.34; this.rise -= WEIGHT * dt * (glides ? 0.34 : this.rise < 0 ? 1.12 : this.claps ? 0.86 : 1); if (glides && this.rise < -GLIDE) this.rise += (-GLIDE - this.rise) * ease(7, dt); this.rise = Math.max(this.rise, -330); this.y += this.rise * dt; this.wing.aim = glides ? 1 : this.claps && this.clapped < 0.55 ? 0.8 : 0;
      if (this.y <= 0 && this.rise < 0) { const hard = clamp(-this.rise / LEAP, 0.2, 1.6); this.fell = this.from; this.from = 0; this.claps = 0; this.y = 0; this.air = false; this.landed = hard; this.rise = 0; this.squat.v += 128 * Math.min(hard, 1.35); this.press.v += 12 * hard; this.stretch.v -= 3.1 * Math.min(hard, 1.3); this.nod.v += 1.8 * hard; this.front.v += 1.1 * hard; this.back.v += 1.1 * hard; this.hair[1].v -= 44 * hard; this.squeeze = 0.12 + 0.1 * hard; for (const f of this.feet) this.plant(f, hard); this.phase = v > 6 ? 0.04 : this.phase; }
    } else this.wing.aim = 0;
    this.wing.step(dt); if (this.wing.x < 0) { this.wing.x = 0; this.wing.v *= -0.2; }
    this.squat.step(dt, this.ready ? 6.2 : 0); this.rest = v < 1 && !this.air ? this.rest + dt : 0;
    // The clock of the steps goes as long as somebody goes, or a foot is not at its place.
    const away = this.feet.some((f) => this.lost(f)); const strides = mix(mix(asked <= 1 && away ? 2.3 : 1.3, 1.92, smooth(4, WALK, v)), 3.12, smooth(WALK, RUN, v)) * manner.pace * (1 + 0.34 * dash); const duty = mix(mix(0.63, 0.37, run), 0.27, dash); const cycle = 2 / strides; const going = v > 2 || away; if (going && !this.air) this.phase = (this.phase + dt / cycle) % 1;
    if (!this.air) this.feet.forEach((f, i) => this.tread(f, (this.phase + i * 0.5) % 1, duty, cycle, v, run, going)); else this.feet.forEach((f, i) => this.float(f, i, dt));
    this.low.step(dt, this.air ? 0 : Math.min(0, ...this.feet.filter((f) => f.down).map((f) => this.reach(f))) - 0.22 * walk);
    // What hangs loose follows what carries it.
    const q = this.phase * TAU; const beat = Math.cos(2 * q); const [vx, vz] = [s * v, c * v]; const ax = clamp((vx - this.old.vx) / dt, -900, 900); const az = clamp((vz - this.old.vz) / dt, -900, 900); this.old = { vx, vz }; const [side, ahead] = [ax * c - az * s, ax * s + az * c]; const wind = Math.min(1.4, v / RUN); const fall = this.air ? clamp(-this.rise / LEAP, -1, 1.3) : 0; const breath = Math.sin(this.time * 1.9); const whirl = Math.min(1, Math.abs(this.spin) / 9); const air = manner.airy;
    const flap = run * (Math.sin(this.time * 31) * 0.55 + Math.sin(this.time * 47 + 1) * 0.35);
    const wing = Math.max(0, this.wing.x); const flutter = wing * (1.4 * Math.sin(this.time * 9) + 0.6 * Math.sin(this.time * 15 + 1)); const hold = this.holds;
    const before1 = 0.6 + 0.35 * breath + walk * (1 - run) * (1.9 + 1.5 * beat) * air + run * (3.1 + 2.3 * beat) + 2.8 * whirl + clamp(-ahead / 330, 0, 1) * 4 + Math.min(1.5, Math.max(0, fall)) * 2.6 + (this.air && fall <= 0 ? 0.8 : 0) + 7 * wing + flutter + hold.front.aim;
    const behind = 0.6 + 0.35 * breath + walk * (1 - run) * (2.7 - 1.8 * beat) * air + run * (12.5 + 3 * Math.cos(2 * q + 1.1) + 1.1 * flap + 6 * dash) * air + 2.8 * whirl + clamp(ahead / 330, 0, 1) * 4 + Math.min(1.5, Math.max(0, fall)) * 3 + (this.air && fall <= 0 ? 1.2 + 3 * wind : 0) + 15 * wing - flutter + hold.back.aim;
    this.front.step(dt, before1 * RAD); this.back.step(dt, behind * RAD); if (this.front.x < 0) { this.front.x = 0; this.front.v *= -0.25; } if (this.back.x < 0) { this.back.x = 0; this.back.v *= -0.25; }
    this.press.step(dt, this.air ? -0.24 * clamp(this.rise / LEAP) : (walk * 0.09 + run * 0.13) * beat); this.stretch.step(dt, this.ready ? -0.07 : this.air ? 0.055 * Math.min(1.2, Math.abs(this.rise) / LEAP) - 0.02 * wing : (walk * 0.008 + run * 0.022) * -beat); this.hair[0].step(dt, clamp(-side / 140, -3, 3) - this.spin * 0.42 + walk * 0.95 * Math.sin(q) + hold.roll.x * -0.075); this.hair[1].step(dt, Math.max(0, fall) * 6 - (this.air && this.rise > 0 ? 2.2 : 0) + walk * 0.35 * beat + run * 1.1 * beat); this.hair[2].step(dt, clamp(-ahead / 150, -3.2, 3.2) - wind * 3.3 + hold.nod.x * 0.07);
    // Eyes and a glance, for whoever stands.
    // Lids are quick to shut and slower to open, and now and then they do it twice.
    this.blinks -= dt; if (this.blinks < -0.24) this.blinks = this.next() < 0.18 ? 0.07 : 1.9 + this.next() * 4.4; this.blink = this.blinks < 0 ? smooth(0, 0.07, -this.blinks) * smooth(0.24, 0.1, -this.blinks) : 0;
    if (this.rest > 0.8) { this.glance.at -= dt; if (this.glance.at < 0) { const looks = this.next() < 0.62; const was = this.glance.yaw; this.glance = { at: 1.1 + this.next() * 2.6, yaw: looks ? (this.next() - 0.5) * 0.5 : 0, nod: looks ? (this.next() - 0.6) * 0.16 : 0 }; if (Math.abs(this.glance.yaw - was) > 0.2 && this.next() < 0.45) this.blinks = 0; } } else this.glance = { at: 1.2, yaw: 0, nod: 0 };
    if (this.rest > 1.4 && !this.act) { this.shifts -= dt; if (this.shifts < 0) { this.shifts = 3.4 + this.next() * 4.2; this.weight.aim = this.weight.aim > 0 ? (this.next() < 0.3 ? 0 : -1) : 1; } } else { this.shifts = Math.min(this.shifts, 1.6); this.weight.aim = 0; } this.weight.step(dt);
    this.gaze[0].step(dt, this.glance.yaw); this.gaze[1].step(dt, this.glance.nod); this.nod.step(dt, clamp(ahead / 330, -1, 1) * 0.13 + walk * 0.045 + run * 0.17 * (1 + 0.16 * beat) + 0.07 * dash + (this.air ? -0.10 * clamp(this.rise / LEAP) + 0.11 * Math.min(1.2, Math.max(0, fall)) + wing * 0.26 : 0)); this.tilt.step(dt, clamp(-(this.spin - (this.spin - before) * 0.2) * v * (this.air ? 0.0016 : 0.00095), -0.34, 0.34)); this.twist.step(dt, clamp(off, -0.6, 0.6) * 0.35);
    // What they do besides going: an act is over when its time is, or when somebody wants to go on.
    this.says.length = 0; this.squeeze -= dt; if (this.act && (asked > 1 || want.leap) && this.act.name !== 'surprise' && this.act.name !== 'bump') this.act = null; const { act } = this; let goal_: Partial<Hold> = {}; let mien: MienName = this.squeeze > 0 ? 'shut' : this.air ? (this.rise < -150 && this.from - this.y > 50 ? 'fright' : this.rise > 0 || wing > 0.3 ? 'joy' : 'glad') : run > 0.5 ? 'will' : (this.feel ?? (walk > 0.3 ? 'glad' : 'calm')); let talks = 0; let look: readonly [number, number] = [clamp(this.glance.yaw * 3.1 - this.gaze[0].x * 1.3 + clamp(off, -1, 1) * 0.6, -0.8, 0.8) + this.looks[0], this.gaze[1].x * 2 - this.glance.nod * 6 + this.looks[1]];
    if (act) { const one: Act = ACTS[act.name]; const at = this.time - act.from; if (!one.stays && at > one.long) this.act = null; else { goal_ = one.hold(at); mien = one.mien(at); if (one.talks && at > one.talks[0] && at < one.talks[1]) talks = 1; if (one.gaze) look = one.gaze; const sign = one.signs?.[act.sign] ?? (one.stays && one.signs && at > one.signs[0][0] + act.sign * 2.7 ? one.signs[0] : undefined); if (sign && (act.sign >= (one.signs?.length ?? 0) || at > sign[0])) { this.says.push(sign[1]); act.sign += 1; } } }
    for (const key of HOLDS) this.holds[key].step(dt, goal_[key] ?? 0); this.face.talks = talks; this.face.gaze = [this.eyes[0].step(dt, clamp(look[0], -1, 1)), this.eyes[1].step(dt, clamp(look[1], -1, 1))]; this.face.step(dt, mien, this.acts === 'sleep' ? 0 : this.blink); this.ran = run > 0.5 ? this.ran + dt : this.rest > 0.6 ? 0 : this.ran;
    /* The arms are left behind on the way up, float out at the top, and rise as it comes down. */ this.up.step(dt, this.air ? mix(0.16, 0.66, smooth(0.8, -0.5, this.rise / LEAP)) + 0.34 * wing : 0); this.slide.step(dt, this.air ? 7.5 : run * 1.8); this.swing.step(dt, this.air ? 0 : 1); this.pose(walk, run, duty);
  }
  /** How much higher or lower the hips could be over a foot that stands there, with its leg nearly straight. */
  private reach(f: Foot): number { const leg = this.legs[f.side]; const [x, z] = this.own(f.x, f.z); const [c, s] = [Math.cos(f.pitch), Math.sin(f.pitch)]; const pivot = f.pitch > 0 ? leg.ball : leg.heel; const [dy, dz] = [leg.ankle[1] - 0.35, leg.ankle[2] - pivot[2]]; const y = 0.35 + dy * c - dz * s; const ahead = z - leg.home[2] + pivot[2] + dy * s + dz * c; const whole = (leg.a + leg.b) * 0.992; return y + Math.sqrt(Math.max(200, whole * whole - (x - leg.hip[0]) ** 2 - ahead * ahead)) - leg.hip[1]; }
  /** Whether a foot stands somewhere it does not belong. */
  private lost(f: Foot) { if (!f.down) return true; const [x, z] = this.over(this.legs[f.side].home[0], this.legs[f.side].home[2]); return Math.hypot(f.x - x, f.z - z) > 1.3 || Math.abs(around(f.yaw - this.yaw)) > 0.3; }
  /** Off the floor, as fast as this. */
  private lift(fast: number) { this.air = true; this.aloft = 0; this.hung = 0; this.claps = 0; this.from = 0; this.rise = fast; this.left = true; this.squat.aim = 0; for (const f of this.feet) { f.down = false; f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; } }
  private plant(f: Foot, hard: number) { f.down = true; f.y = 0; f.pitch = 0; f.toe = 0; this.steps.push({ x: f.x, z: f.z, side: f.side, hard }); }
  /** A foot at the part `p` of its round: first it stands, then it goes to where it will be needed next. */
  private tread(f: Foot, p: number, duty: number, cycle: number, v: number, run: number, going: boolean) {
    const leg = this.legs[f.side]; const moves = smooth(1, WALK * 0.6, v);
    if (!going) { if (!f.down) this.plant(f, 0.25); f.pitch = 0; f.toe = 0; f.y = 0; return; }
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

  /** Where all of it stands. What is soft is taller and thinner now, or the other way, and its feet stay on the floor. */
  root(turn = 0): M34 { const tall = 1 + clamp(this.stretch.x, -0.16, 0.14); const wide = 1 - clamp(this.stretch.x, -0.16, 0.14) * 0.55; return all(moved(this.x, this.y, this.z), turnY(this.yaw + turn), scaled(wide, tall, wide)); }
  /** All the bones, for how things are now. */
  private pose(walk: number, run: number, duty: number) {
    const { build, manner } = this; const { joints: j, book } = build; const q = (this.phase - duty / 2) * TAU; const lone = Math.cos(q); const beat = Math.cos(2 * q); const on = this.air ? 0 : 1; // Walking, it goes over the leg it stands on as over a stick. Running, it sinks into that leg and flies on to the next.
    const { holds: h } = this; const turned = (v: number) => v * RAD; const bob = on * (this.low.x * (1 - run) + walk * (1 - run) * manner.bounce * 0.45 * -beat - run * manner.bounce * (2 + 2.7 * beat)); const rests = on * (1 - walk) * this.weight.x; const sway = on * manner.sway * -lone * (walk * mix(1.7, 0.8, run)) + h.side.x + rests * 1.35 * manner.sway; const middle: V3 = [(book.x[0] + book.x[1]) / 2, book.y[0], 0]; const breath = Math.sin(this.time * 1.9);
    const pitch = this.nod.x + this.gaze[1].x + this.squat.x * 0.016 + turned(h.nod.x); const roll = this.tilt.x + on * manner.sway * lone * walk * mix(4.6, 2.6, run) * RAD + (1 - walk) * 0.6 * RAD * Math.sin(this.time * 0.95) + rests * 2.1 * RAD - turned(h.roll.x); const yaw = this.twist.x + this.gaze[0].x + on * walk * mix(6.6, 10, run) * RAD * Math.sin(q) - rests * 3 * RAD + turned(h.turn.x);
    const low = bob - this.squat.x + (1 - walk) * on * 0.24 * breath - Math.abs(rests) * 0.35 + h.low.x; const body = all(moved(sway, low, 0), about(middle, all(turnY(yaw), turnX(pitch), turnZ(roll)))); this.body = body; this.set(BONE.body, body);
    for (const f of this.feet) this.leg(f, body, run);
    // Arms: the one below hangs from the edge beside the spine; the one at the open side slides along the layer.
    const w = this.swing.x; const lifted = this.up.x; const stride = Math.cos(this.phase * TAU); const idle = (1 - walk) * w; const arms = manner.arms;
    { const swing = w * arms * -stride * walk * mix(25, 44, run) * RAD + idle * 2 * RAD * breath + turned(h.swingB.x); const out = (w * run * 8 + lifted * 56 + idle * 1.2 * Math.sin(this.time * 1.15) + h.outB.x) * RAD; const S = add(j.shoulderB, [0, 0, 0]); const m = after(body, about(S, all(turnX(-swing + lifted * 0.2), turnZ(-out)))); this.set(BONE.shoulderB, m); const bend = (w * (walk * 7 + run * 15 + Math.max(0, -stride) * (walk * 6 + run * 9)) + lifted * 13 + h.bendB.x) * RAD; const e = after(m, about(j.elbowB, all(turnX(-bend), turnZ(-lifted * 9 * RAD)))); this.set(BONE.elbowB, e); this.set(BONE.handB, after(e, about(j.wristB, turnX(-(w * swing * 0.35 + run * 0.1)))));
    }
    { const swing = w * arms * stride * mix(walk * 13, 38, run) * RAD + turned(h.swingS.x); const out = (w * (run * 16 + walk * 4) + lifted * 52 + idle * 1.4 * breath + h.outS.x) * RAD; const along = this.slide.x + w * (run * 2.4 + walk * 0.7) * stride + h.up.x; const S = j.shoulderS; const to: V3 = [S[0], clamp(S[1] + along, book.sily[0] + 1, book.sily[1] - 2), S[2]]; this.set(BONE.rootS, after(body, about(S, still(), to))); const m = after(body, about(S, all(turnZ(out), turnX(-swing)), to)); this.set(BONE.shoulderS, m); const bend = (-w * run * 14 * stride - lifted * 24 + w * walk * 3 * stride + h.bendS.x) * RAD; const axis = unit(cross(sub(j.wristS, j.elbowS), sub(j.shoulderS, j.elbowS))); const e = after(m, about(j.elbowS, round(axis, bend))); this.set(BONE.elbowS, e); this.set(BONE.handS, after(e, about(j.wristS, turnZ(lifted * 0.25)))); }
  }
  private leg(f: Foot, body: M34, run: number) {
    const leg = this.legs[f.side]; const [fx, fz] = this.own(f.x, f.z); const turned = around(f.yaw - this.yaw); const down: V3 = [leg.home[0], 0, leg.home[2]]; const pivot = f.pitch > 0 ? leg.ball : leg.heel; let foot = all(moved(fx, f.y, fz), turnY(turned), moved(-down[0], 0, -down[2]), about([pivot[0], 0.35, pivot[2]], turnX(f.pitch)));
    const hip = put(body, leg.hip); let ankle = put(foot, leg.ankle); let way = sub(ankle, hip); let d = long(way) || 1; const whole = leg.a + leg.b; const far = whole * GIVE.most;
    // Out of reach: the foot comes along.
    if (d > far) { const shift = times(way, far / d - 1); foot = after(moved(shift[0], shift[1], shift[2]), foot); ankle = add(ankle, shift); way = sub(ankle, hip); d = far; }
    const bend = mix(BEND.walk, BEND.run, Math.max(run, this.air ? 1 : 0, clamp(this.squat.x / 6))); const least = Math.sqrt(leg.a * leg.a + leg.b * leg.b + 2 * leg.a * leg.b * Math.cos(bend));
    // A foot in the air does not come nearer than a soft knee lets it.
    const near = least * GIVE.least * 0.97; if (!f.down && d < near) { const shift = times(way, near / d - 1); const push: V3 = [shift[0], Math.max(shift[1], 0.25 - f.y - (this.air ? this.y : 0)), shift[2]]; foot = after(moved(push[0], push[1], push[2]), foot); ankle = add(ankle, push); way = sub(ankle, hip); d = long(way); }
    const give = d < least ? Math.max(GIVE.least * 0.9, d / least) : d > whole * 0.9995 ? d / (whole * 0.9995) : 1; const [a, b] = [leg.a * give, leg.b * give]; const k = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1); const dir = unit(way); const ahead = turnOnly(turnY(turned * 0.6), [f.side === 'L' ? -0.12 : 0.12, 0, 1]); const front = unit(sub(ahead, times(dir, dot(ahead, dir)))); const knee = add(hip, add(times(dir, a * k), times(front, a * Math.sqrt(Math.max(0, 1 - k * k)))));
    const thick = Math.min(1.16, 1 / Math.sqrt(give)); const first = f.side === 'L' ? BONE.hipL : BONE.hipR; const lean = turnY(turned * 0.35);
    const bone = (from: V3, to: V3, rest: V3, was: V3) => { const now = unit(sub(to, from)); return about(rest, all(toward(was, now), lean, drawn(was, give, thick)), from); };
    this.set(first, bone(hip, knee, leg.hip, leg.way1)); this.set(first + 1, bone(knee, ankle, leg.knee, leg.way2)); this.set(first + 2, foot); this.set(first + 3, after(foot, about(leg.ball, turnX(-f.toe)))); f.at = ankle;
  }
  private set(i: number, m: M34) { this.bones.set(m, i * 12); }
}
/** A turn round a direction of its own. */
function round([x, y, z]: V3, a: number): M34 { const [c, s] = [Math.cos(a), Math.sin(a)]; const t = 1 - c; return new Float32Array([t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0]); }
