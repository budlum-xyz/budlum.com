/**
 * Who lives in the gardens. Every flower one sees is somebody: it breathes,
 * blinks, sways in the air that goes over all of them, and now and then
 * stretches, looks over its shoulder or speaks with the one beside it, in the
 * time the garden has. Those near somebody look them in the face. A few come
 * along: one small hop after another, never many at once, and round whoever
 * stands still they gather. Nobody jumps for the sake of it. Wherever one of
 * those stands, its cube is in flower.
 */
import { aim, Rig, type Kind, type Stand } from './blossom.ts';
import type { Cubes } from './cubes.ts';
import { headOf, leavesOf, ROWS, SIZE, sizeOf, STAND, TINTS, type Flowerbed, type Head, type Planted } from './flowers.ts';
import type { Stir } from './light.ts';
import type { RGBA } from './look.ts';
import { around, chance, clamp, ease, mix, noted, RAD, smooth, type V3 } from './math.ts';
import { HERE, away, bedOf, CELL, middle, PLACES, placed, second, SPAN, TIP } from './plan.ts';
import { Spring, Track } from './time.ts';

/** Whoever walks there: the place, the height of the eyes, how fast and which way, and how long they have stood still. */
export type Guest = { x: number; z: number; y: number; eye: number; /** Where the eye is that sees all of it, and from which side of them; nothing if it is their own. */ seen: number | null; far: number; eyeAt: readonly [number, number]; /** Which way somebody looks at the world, and whether at the sky. */ ahead: number; sky: number; speed: number; way: readonly [number, number]; rest: number; };
type Bed = Planted & { /** Where each of its flowers stands: three numbers for each. */ at: Float32Array; /** Places where something else stands. */ never: Uint32Array };
export type Mind = { bed: Bed | null; place: number; rig: Rig; tint: number; born: number; curious: number; phase: number; see: [Spring, Spring]; push: [Spring, Spring]; sees: Track; /** Who has it in their hands. */ by: Hold | null; /** How much of what it looks at moves its head: little while it hops or laughs. */ minds: Track; held: number; blinks: number; /** When it may do something of its own again, and when it may go somewhere. */ plays: number; goes: number; /** It has come along; and which place round them is its own. */ roams: boolean; slot: number; leaving: boolean; /** Its cube, once it stands on it, and when it came down there; and while it hops, from where and since when. */ on: [number, number] | null; lands: number; hop: readonly [x: number, z: number, t: number] | null; sleepy: Spring };
/** So far away one goes home again after it has come up. */
const BACK = 24;
/** From so near they look at somebody; so near the light behind them is seen. */
const LOOKS = 150; const LIT = 170;
/** One hop is three cubes, as in the garden; to keep up with somebody it may be a little more. After it they rest. */
const HOP = CELL * 3; const LEAP = CELL * 5; const RESTS = 0.62; /** And onto a cube that is so much higher or lower, but no more. */ const CLIMBS = 15;
/** The colours of the ring, from garden to garden one after another. */
const ACCENTS = TINTS.length - 4;
export const tintsOfBed = (i: number, j: number): readonly [number, number, number] => { const own = 4 + (((i * 5 + j * 3 + 1) % ACCENTS) + ACCENTS) % ACCENTS; const accent = noted(i, j, 61) < 0.3; return second(i, j) ? [1, 1, accent ? own : 0] : [0, 0, accent ? own : 2]; };
/** Who is there first: how many petals, which colour, and how large. */
const FRIENDS: readonly (readonly [n: Kind['n'], tint: number, size: number])[] = [[8, 0, 1.12], [4, 1, 0.98], [8, 2, 1.06], [16, 0, 1.1], [4, 0, 0.92], [16, 2, 1.04], [8, 1, 0.96], [4, 10, 0.94], [8, 13, 1.02], [16, 1, 1.08], [4, 2, 0.9], [8, 5, 1]];
/** In which of the four colours the cube under one flowers. */
const kindOf = (tint: number) => (tint === 0 ? 1 : tint === 1 ? 0 : tint === 2 ? 3 : tint === 3 ? 2 : tint % 2 ? 3 : 0);
/** The places round somebody, ring after ring: how far, and how far round from straight behind them as they are seen. None is between them and whoever watches. */
const SLOTS: readonly (readonly [far: number, round: number])[] = [25, 38, 51].flatMap((r, k) => { const step = 16.5 / r; const most = [2.05, 1.8, 1.5][k]; const n = Math.floor(most / step); return Array.from({ length: 2 * n + 1 }, (_, i) => [r, (i - n) * step + (k % 2 ? step / 2 : 0)] as const); }).sort((a, b) => a[0] + Math.abs(a[1]) * 5 - b[0] - Math.abs(b[1]) * 5);
/**
 * The one somebody has in their hands, whoever that is: which way over the
 * floor it bows to them and how far, in degrees, and where its head is then. It
 * stays where it is, and looks at nobody else.
 */
export class Hold {
  held: Mind | null = null; bows: [number, number] = [0, 0]; head: Head | null = null; /** Which way it shows its face meanwhile, and how far up, in degrees, if somebody bows over it. */ faces = 0; lifts: number | null = null; /** Where one can take it by its leaves. */ leaves: readonly [V3, V3] | null = null; /** It is not on its cube now but up there, or on its way: `how` is how far, from nothing to one, and `leans` how far it leans there with what it sits on. */ perch: { at: V3; how: number; leans: readonly [number, number] } | null = null; high = 0; private readonly of: Meadow;
  constructor(of: Meadow) { this.of = of; }
  readonly over = (x: number, z: number) => this.of.over(x, z);
  idle(t: number, x: number, z: number, far: number): Mind[] { return this.of.idle(t, x, z, far); }
  room(x: number, z: number, one: Mind): boolean { return this.of.room(x, z, one); }
  comes(t: number, x: number, z: number, by: readonly [number, number]): boolean { return this.of.comes(t, x, z, by, this.held); }
  glad(t: number) { this.held?.rig.laugh(t); }
  /** Nothing of it is as it was in somebody's hands. */
  lets() { if (this.held) this.held.by = null; this.held = null; this.bows = [0, 0]; this.head = null; this.leaves = null; this.lifts = null; this.perch = null; }
  /** Somebody turns to this one, or to nobody any more: then it goes on with what it does. */
  hold(one: Mind | null, t: number) { this.of.holds(this, one, t); }
  /** It hops down again, back onto its cube. */
  lands(t: number) { const { held, perch } = this; if (!held || !perch) return; if (perch.how > 0.02) { const [x, , z] = this.sits(t); this.perch = null; this.of.drops(held, t, x, z, this.high); } this.perch = null; }
  /** Where it is on its way up there: over the edge first, and then onto it. */
  sits(t: number): V3 { const { held, perch } = this; if (!held) return [0, 0, 0]; const [x, z] = [held.rig.x.at(t), held.rig.z.at(t)]; const y = this.of.over(x, z); if (!perch) return [x, y, z]; const { at, how: u } = perch; return [mix(x, at[0], u), mix(y, at[1], u * (2 - u)) + 9 * Math.sin(Math.PI * u) * u, mix(z, at[2], u)]; }
}
/** What somebody who cares for one of them needs of the meadow: this user, or one of the others who live here. */
export type Tends = Pick<Hold, 'idle' | 'over' | 'room' | 'comes' | 'hold' | 'lands' | 'glad' | 'faces' | 'bows' | 'head' | 'lifts' | 'leaves' | 'perch'>;

export class Meadow {
  private minds: Mind[] = []; private readonly beds = new Map<string, Bed>(); private readonly next = chance(1127); private looked = -1; private quiet = 5; private talks = 0; private pair: [Mind, Mind] | null = null; private tidied = 0; private called = 0; private yaw = 0; /** When those who are in the air come down. */ private flying: number[] = []; private turnOf = 0; /** What this user does with the one they hold. */ private readonly own = new Hold(this);
  private cubes: Cubes; private readonly stir: Stir; /** How far one sees them, how many at most, and how many come along. */ reach: number; readonly most: number; readonly crowd: number; /** Nobody hops for the sake of it. */ calm = false; /** Before this nobody is there. */ born = Infinity; private from: readonly [number, number] = [0, 0]; private readonly taken: (x: number, z: number) => boolean;
  get held(): Mind | null { return this.own.held; } get head(): Head | null { return this.own.head; } get bows(): [number, number] { return this.own.bows; } set bows(to) { this.own.bows = to; } get faces(): number { return this.own.faces; } set faces(to) { this.own.faces = to; } get lifts(): number | null { return this.own.lifts; } set lifts(to) { this.own.lifts = to; } get leaves(): Hold['leaves'] { return this.own.leaves; } get perch(): Hold['perch'] { return this.own.perch; } set perch(to) { this.own.perch = to; }
  constructor(cubes: Cubes, stir: Stir, reach: number, taken: (x: number, z: number) => boolean, most = 420, crowd = 7) { this.cubes = cubes; this.stir = stir; this.reach = reach; this.most = most; this.crowd = crowd; this.taken = taken; }
  get size() { return this.minds.length; }
  /** How many gardens further the land is than the world that is painted: what stands in a bed is up to the land, so that everybody finds it there. */ home: { readonly i: number; readonly j: number } = HERE;
  /** The world lies elsewhere on the land now, and something else may stand in the way: what is in the beds goes home and comes up anew, from where somebody stands; and who comes along stays. */
  /** How fast they come up after one another, further and further out. */ private pace = 210;
  moves(t: number, home: { readonly i: number; readonly j: number }, x: number, z: number, at = false) { if (at || home.i !== this.home.i || home.j !== this.home.j) { this.born = t + 0.25; this.pace = 560; this.from = [x, z]; for (const mind of this.minds) if (!mind.roams && !mind.leaving && !mind.by) { mind.leaving = true; mind.rig.leave(t); } } this.home = home; this.beds.clear(); this.looked = -1; }
  /** Nobody is there any more: whoever walks here has gone somewhere else. */
  leave() { for (const mind of this.minds) mind.by?.lets(); this.minds = []; this.pair = null; this.flying = []; this.born = Infinity; }
  /** Those who have come along. */
  get along() { return this.minds.reduce((n, one) => n + (one.roams && !one.leaving ? 1 : 0), 0); }
  /** How many of them stand close to a place. */
  close(x: number, z: number, far = 48) { return this.minds.reduce((n, one) => n + (one.roams && !one.leaving && Math.hypot(one.rig.x.end - x, one.rig.z.end - z) < far ? 1 : 0), 0); }
  /** Who stands nearest: the place, and how far away. */
  nearest(x: number, z: number): [number, number, number] | null { let best: [number, number, number] | null = null; for (const { rig, leaving } of this.minds) { if (leaving) continue; const d = Math.hypot(rig.x.end - x, rig.z.end - z); if (!best || d < best[2]) best = [rig.x.end, rig.z.end, d]; } return best; }
  /** Everybody comes up, one ring after another, round the place where somebody arrives; and the first friends right beside them. */
  begin(t: number, x: number, z: number, yaw: number) {
    this.minds = []; for (const bed of this.beds.values()) bed.gone.set(bed.never); this.born = t; this.pace = 210; this.from = [x, z]; this.quiet = t + 5; this.yaw = yaw; const many = Math.min(FRIENDS.length, Math.round(this.crowd * 0.75));
    for (let k = 0; k < many; k++) { const slot = [1, 4, 2, 6, 9, 5, 3, 8, 7, 10, 11, 12][k]; const [px, pz] = this.spot(slot, x, z, 6); if (this.taken(px, pz)) continue; const [n, tint, size] = FRIENDS[k]; this.rise(t, 0.42 + k * 0.21, k, n, tint, size, px, pz, x, z).slot = slot; }
  }
  /** One comes up out of the floor, on a cube that comes into flower for it, and looks at whoever is there. */
  private rise(t: number, late: number, k: number, n: Kind['n'], tint: number, size: number, px: number, pz: number, x: number, z: number): Mind { const mind = this.make(null, k, { n, tint: TINTS[tint] }, tint, { x: px, z: pz, yaw: Math.atan2(x - px, z - pz), s: SIZE * size, ...STAND, bend: STAND.bend * (k % 2 ? -1 : 1) }, t); mind.rig.gone(); mind.rig.grow(t + late, STAND); mind.roams = true; mind.goes = t + late + 1.5 + this.next() * 0.4; mind.plays = mind.goes + this.next() * 2; mind.on = [px, pz]; mind.lands = t + late; this.cubes.keep(px, pz, t + late, kindOf(tint)); return mind; }
  /** New ones come up where something fell, one after another round it, and then they come along as well. */
  sprout(t: number, x: number, z: number, many = 6) { for (let k = 0; k < many; k++) { const a = (k / many) * Math.PI * 2 + 0.4; const r = k % 2 ? 15 : 21; const [px, pz] = [(Math.floor((x + Math.sin(a) * r) / CELL) + 0.5) * CELL, (Math.floor((z + Math.cos(a) * r) / CELL) + 0.5) * CELL]; if (this.taken(px, pz) || this.stands(px, pz)) continue; this.rise(t, 0.35 + k * 0.11, k, ([16, 8, 4] as const)[k % 3], [0, 2, 1, 13, 5, 10][k % 6], 0.95 + 0.14 * this.next(), px, pz, x, z); } }
  /** Nobody is ever alone for long: where no garden is near one comes up beside them, or, while they are on their way, beside the way they go. */
  private call(t: number, guest: Guest, walks: boolean) {
    const { along } = this; if (along >= this.crowd * 0.5) return; this.called = t + 1.3 + this.next() * 0.9; const k = Math.floor(this.next() * FRIENDS.length); const [n, tint, size] = FRIENDS[k]; const used = new Set(this.minds.filter((one) => one.roams && !one.leaving).map((one) => one.slot));
    for (let i = 0; i < 9; i++) { let [px, pz] = [0, 0]; let slot = -1; if (walks) { const side = (this.next() < 0.5 ? 1 : -1) * (21 + 20 * this.next()); const [vx, vz] = [guest.way[0] / guest.speed, guest.way[1] / guest.speed]; const on = guest.speed * (0.62 + 0.5 * this.next()) + 14; [px, pz] = [(Math.floor((guest.x + vx * on - vz * side) / CELL) + 0.5) * CELL, (Math.floor((guest.z + vz * on + vx * side) / CELL) + 0.5) * CELL]; } else { slot = i; if (used.has(slot)) continue; [px, pz] = this.spot(slot, guest.x, guest.z); } if (away(px, pz) < 4 || this.taken(px, pz) || this.stands(px, pz, 10)) continue; const mind = this.rise(t, 0.05, k, n, tint, size, px, pz, guest.x, guest.z); mind.slot = slot; if (walks) mind.goes = t + 1.2; return; }
  }
  /** The middle of the cube where the place round somebody is. */
  private spot(slot: number, x: number, z: number, more = 0): [number, number] { const [r, a] = SLOTS[slot]; const to = this.yaw + a; return [(Math.floor((x + Math.sin(to) * (r + more)) / CELL) + 0.5) * CELL, (Math.floor((z + Math.cos(to) * (r + more)) / CELL) + 0.5) * CELL]; }
  private bed(i: number, j: number): Bed {
    const key = `${i} ${j}`; const had = this.beds.get(key); if (had) return had; const [x, z] = middle(i, j); const at = new Float32Array(PLACES.length * 2); const never = new Uint32Array(3); const near = this.taken(x, z) || [[1, 0], [-1, 0], [0, 1], [0, -1], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([a, b]) => this.taken(x + a * TIP * CELL, z + b * TIP * CELL)); PLACES.forEach((one, k) => { const [px, pz] = placed(i, j, one.x, one.z, this.home); at.set([px, pz], k * 2); if (near && this.taken(px, pz)) never[k >> 5] |= 1 << (k & 31); });
    const made: Bed = { i, j, x, z, gone: never.slice(), never, tints: tintsOfBed(i + this.home.i, j + this.home.j), at }; this.beds.set(key, made); return made;
  }
  /** The gardens round a place, the nearest first. */
  round(x: number, z: number): Bed[] {
    const [ci, cj] = bedOf(x, z); const far = Math.ceil(this.reach / SPAN) + 1; const out: Bed[] = []; for (let j = cj - far; j <= cj + far; j++) for (let i = ci - far; i <= ci + far; i++) { const [mx, mz] = middle(i, j); if (Math.hypot(mx - x, mz - z) < this.reach + TIP * CELL * 0.5) out.push(this.bed(i, j)); }
    if (this.beds.size > 260) for (const [key, one] of this.beds) if (Math.hypot(one.x - x, one.z - z) > this.reach + SPAN * 2) this.beds.delete(key);
    return out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  private make(bed: Bed | null, place: number, kind: Kind, tint: number, stand: Stand, t: number): Mind { const dice = this.next(); const mind: Mind = { bed, place, rig: new Rig(kind, stand), tint, born: t, curious: this.next(), phase: dice * 40, see: [new Spring(stand.rx), new Spring(0)], push: [new Spring(0, 120, 13), new Spring(0, 120, 13)], sees: new Track(0), minds: new Track(1), held: 0, blinks: t + 1 + this.next() * 6, plays: t + 2 + this.next() * 11, goes: t + 0.8 + this.next(), roams: false, slot: -1, leaving: false, on: null, lands: 0, hop: null, by: null, sleepy: new Spring(0, 14, 7) }; this.minds.push(mind); return mind; }
  private wake(bed: Bed, place: number, t: number, guest: Guest) { const [x, z] = bed.at.subarray(place * 2, place * 2 + 2); const one = PLACES[place]; bed.gone[place >> 5] |= 1 << (place & 31); const side = one.dice * 977 % 1 < 0.5 ? 1 : -1; const mind = this.make(bed, place, { n: ROWS[one.row], tint: TINTS[bed.tints[one.row]] }, bed.tints[one.row], { x, z, yaw: Math.atan2(guest.eyeAt[0] - x, guest.eyeAt[1] - z), s: sizeOf(one), ...STAND, bend: STAND.bend * side }, t); if (!this.calm) { mind.rig.gone(); mind.rig.grow(t + this.next() * 0.25, STAND); } mind.curious = noted((bed.i + this.home.i) * 131 + place, bed.j + this.home.j, 301); }
  private sleep(mind: Mind) { if (mind.bed) mind.bed.gone[mind.place >> 5] &= ~(1 << (mind.place & 31)); }
  private lift(mind: Mind, t: number) { const { on } = mind; mind.on = null; if (on && !this.minds.some((one) => one.on !== null && one.on[0] === on[0] && one.on[1] === on[1])) this.cubes.leave(on[0], on[1], t); }
  /** The floor was made again: whoever stands on a cube has it in flower as before. */
  lie(cubes: Cubes, t: number) { this.cubes = cubes; for (const { on, tint, leaving } of this.minds) if (on && !leaving) cubes.keep(on[0], on[1], t, kindOf(tint)); }
  /** Who is in sight and comes up, and who is not any more. */
  private fill(t: number, guest: Guest) {
    const { reach } = this; const back = reach + BACK; const come = (t - this.born) * this.pace - 90;
    this.minds = this.minds.filter((mind) => {
      if (mind.by) return true; const { rig } = mind; const d = Math.hypot(rig.x.end - guest.x, rig.z.end - guest.z); if (mind.leaving) { if (rig.until > t) return true; this.sleep(mind); return false; }
      if (!mind.roams) { if (d >= back) { mind.leaving = true; rig.leave(t); } return true; }
      // Whoever was left behind goes home under the floor.
      if (d > 230) { mind.leaving = true; this.lift(mind, t); rig.leave(t); } return true;
    });
    // When there are too many of them, those who are furthest away go home, one after another.
    if (this.along > this.crowd + 2) { let last: Mind | null = null; let far = 0; for (const mind of this.minds) { if (!mind.roams || mind.leaving || mind.by || mind.rig.until > t || t < mind.born + 3 || (this.pair && this.pair.includes(mind))) continue; const d = Math.hypot(mind.rig.x.end - guest.x, mind.rig.z.end - guest.z); if (d > far) { far = d; last = mind; } } if (last) { last.leaving = true; this.lift(last, t); last.rig.leave(t); } }
    const list: [number, Bed, number][] = []; for (const bed of this.round(guest.x, guest.z)) { for (let k = 0; k < PLACES.length; k++) { if (bed.gone[k >> 5] >>> (k & 31) & 1) continue; const d = Math.hypot(bed.at[k * 2] - guest.x, bed.at[k * 2 + 1] - guest.z); if (d < reach && Math.hypot(bed.at[k * 2] - this.from[0], bed.at[k * 2 + 1] - this.from[1]) < come) list.push([d, bed, k]); } }
    list.sort((a, b) => a[0] - b[0]); for (const [, bed, k] of list) { if (this.minds.length >= this.most) break; this.wake(bed, k, t, guest); }
  }
  /** Whether somebody stands there, or is on the way there. */
  stands(x: number, z: number, room = CELL * 0.9) { return this.minds.some((one) => !one.leaving && Math.hypot(one.rig.x.end - x, one.rig.z.end - z) < room); }
  /** Whether a cube is free for one of them. */
  private free(x: number, z: number, but: Mind, room = 10.5) { return !this.taken(x, z) && Math.abs(this.over(x, z) - this.over(but.rig.x.end, but.rig.z.end)) < CLIMBS && this.minds.every((one) => one === but || one.leaving || !(one.roams || away(x, z) < 4) || Math.hypot(one.rig.x.end - x, one.rig.z.end - z) > (one.roams ? room : 5)); }
  /** One hop, onto the middle of a cube of the floor. The cube flowers where it lands. */
  private go(mind: Mind, t: number, x: number, z: number, { high, yaw }: { high?: number; yaw?: number } = {}): number {
    const { rig } = mind; const [cx, cz] = [(Math.floor(x / CELL) + 0.5) * CELL, (Math.floor(z / CELL) + 0.5) * CELL]; this.lift(mind, t + 0.1); const up = this.over(cx, cz) - this.over(rig.x.end, rig.z.end); mind.hop = [rig.x.end, rig.z.end, t]; const land = rig.hop(t, cx - rig.x.end, cz - rig.z.end, { high: (high ?? 4.5) + Math.max(0, up) * 0.3, ...(yaw === undefined ? {} : { yaw }) }); this.flying.push(land); this.cubes.wave(cx, cz, land, 1.5); this.cubes.keep(cx, cz, land, kindOf(mind.tint)); mind.on = [cx, cz]; mind.lands = land; mind.roams = true; return land;
  }
  /** Whether one more may hop: there is one in the air at most, and the others wait. */
  private quietly(t: number, most: number) { this.flying = this.flying.filter((land) => land > t); return this.flying.length < most; }
  /** Those near a place who stand there and have nothing else to do. */
  idle(t: number, x: number, z: number, far: number): Mind[] { return this.minds.filter((one) => !one.leaving && one.rig.until < t && t > one.born + 1.6 && !(this.pair && this.pair.includes(one)) && Math.hypot(one.rig.x.end - x, one.rig.z.end - z) < far); }
  /** Somebody turns to this one, or to nobody any more: then it goes on with what it does. */
  hold(one: Mind | null, t: number) { this.own.hold(one, t); }
  /** It hops down again, back onto its cube. */
  lands(t: number) { this.own.lands(t); }
  /** Whoever held it, or one of the others who live here, turns to another one. */
  holds(by: Hold, one: Mind | null, t: number) { const was = by.held; if (was === one) return; if (was) { was.by = null; was.goes = Math.max(was.goes, t + 2.4 + this.next()); was.plays = t + 1.6 + this.next() * 3; if (was.rig.until > t && was.rig.lies(t)) was.rig.settle(t, STAND); } by.lands(t); by.lets(); by.held = one; if (one) { one.by = by; one.goes = t; } }
  /** One of them that stands in a bed, at its place there; nothing while it is somewhere else, or with somebody. */
  planted(i: number, j: number, place: number, t: number): Mind | null { return this.minds.find((one) => one.place === place && one.bed !== null && one.bed.i === i && one.bed.j === j && !one.roams && !one.leaving && !one.by && one.rig.until < t && t > one.born + 1.2) ?? null; }
  /** Its cube opens where it comes down again. */
  drops(mind: Mind, t: number, x: number, z: number, high: number) { const { rig } = mind; this.cubes.wave(rig.x.end, rig.z.end, rig.drops(t, x, z, high), 1.8); }
  /** The one that is held comes to the middle of a cube, one hop after another and round whoever stands at `by`. Says whether it is there. */
  comes(t: number, x: number, z: number, by: readonly [number, number], held = this.held): boolean {
    if (!held || held.rig.until > t) return false; const { rig } = held; const [px, pz] = [rig.x.end, rig.z.end]; const [dx, dz] = [x - px, z - pz]; const far = Math.hypot(dx, dz); if (far < 0.5) return true; if (t < held.goes) return false; const [near, wide] = [far <= LEAP + 0.1, Math.min(far, LEAP)];
    // Not through them, and not onto anybody else: not much nearer than where it is to stand.
    const room = Math.min(9, Math.hypot(by[0] - x, by[1] - z) - 2.2, Math.hypot(by[0] - px, by[1] - pz) - 0.2);
    const clear = (qx: number, qz: number) => { const [ex, ez] = [qx - px, qz - pz]; const k = clamp(((by[0] - px) * ex + (by[1] - pz) * ez) / (ex * ex + ez * ez || 1)); return Math.hypot(by[0] - px - ex * k, by[1] - pz - ez * k) > room; };
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) { const a = Math.atan2(dx, dz) + turn; const [qx, qz] = near && !turn ? [x, z] : [px + Math.sin(a) * wide, pz + Math.cos(a) * wide]; if (!clear(qx, qz) || !this.free(qx, qz, held, CELL * 0.9)) continue; const land = this.go(held, t, qx, qz, { high: 2.8 + wide * 0.1, yaw: Math.atan2(by[0] - qx, by[1] - qz) }); held.goes = land + 0.2; return false; } held.goes = t + 0.5; return false;
  }
  /** How high the floor is under one of them now: where nobody says so, as high as the waves that go through it. */ over: (x: number, z: number) => number = (x, z) => this.stir.heave(x, z);
  /** How many of them somebody walks through there. */
  thick(x: number, z: number): number { return this.minds.reduce((n, one) => n + (!one.leaving && Math.hypot(one.rig.x.end - x, one.rig.z.end - z) < 11 ? 1 : 0), 0); }
  /** Whether a cube is free for the one that comes. */
  room(x: number, z: number, one: Mind): boolean { return this.free(x, z, one, CELL * 0.9); }
  /** It is glad about it. */
  glad(t: number) { const one = this.held; if (one) one.rig.laugh(t); }
  /** Somebody came down: it goes through the floor like a wave, and whoever stands near ducks and stands up again. Only who stood right there makes room. */
  landed(t: number, x: number, z: number, hard: number, y?: number) {
    const far = 26 + 40 * hard; for (const mind of this.minds) { const { rig } = mind; if (y !== undefined && Math.abs(this.over(rig.x.end, rig.z.end) - y) > CELL * 3) continue; const [dx, dz] = [rig.x.end - x, rig.z.end - z]; const d = Math.hypot(dx, dz); if (mind.leaving || d > far || t < mind.born + 1 || (this.pair && this.pair.includes(mind) && d > 24)) continue; const late = t + (d / CELL) * 0.055; const part = (1 - d / far) * Math.min(1, hard);
      if (mind.roams && !mind.by && d < 13) { if (rig.until > t + 0.2) rig.settle(t, STAND); const a = Math.atan2(dx, dz); let went = false; for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4]) { const [qx, qz] = [(Math.floor((x + Math.sin(a + turn) * 24) / CELL) + 0.5) * CELL, (Math.floor((z + Math.cos(a + turn) * 24) / CELL) + 0.5) * CELL]; if (!this.free(qx, qz, mind, CELL * 0.9)) continue; this.go(mind, t + 0.02, qx, qz, { high: 5 }); mind.goes = t + 1.6; went = true; break; } if (went) continue; }
      if (rig.until > t) continue; rig.duck(late, part); mind.plays = Math.max(mind.plays, late + 2 + this.next() * 2); }
  }
  /** Two who stand near each other begin to speak: one says something, the other nods, answers, and now and then both laugh. */
  private converse(t: number, guest: Guest) {
    const all = this.minds.filter((one) => !one.leaving && !one.by && one.rig.until < t && t > one.born + 0.6); const close = all.filter((one) => Math.hypot(one.rig.x.end - guest.x, one.rig.z.end - guest.z) < 190); if (close.length < 2) { this.quiet = t + 1; return; } const one = close[Math.floor(this.next() * close.length)]; const near = all.filter((two) => two !== one && two.roams === one.roams).sort((a, b) => Math.hypot(a.rig.x.end - one.rig.x.end, a.rig.z.end - one.rig.z.end) - Math.hypot(b.rig.x.end - one.rig.x.end, b.rig.z.end - one.rig.z.end)); const two = near[0]; if (!two || Math.hypot(two.rig.x.end - one.rig.x.end, two.rig.z.end - one.rig.z.end) > 34 || Math.hypot(one.rig.x.end - guest.x, one.rig.z.end - guest.z) < 16) { this.quiet = t + 0.6; return; }
    // Each turns its foot to the other, and a little of the way with its head; between them the cubes open, as in the garden.
    const face = (a: Mind, b: Mind) => { const yaw = Math.atan2(b.rig.x.end - a.rig.x.end, b.rig.z.end - a.rig.z.end); let land = t; if (Math.abs(around(yaw - a.rig.yaw.end)) > 0.5) { a.rig.turn(t, yaw); land = t + 0.7; } a.rig.look(land, 0.42, 14, 0, 'b'); return land; };
    const from = Math.max(face(one, two), face(two, one)); const [ax, az, bx, bz] = [one.rig.x.end, one.rig.z.end, two.rig.x.end, two.rig.z.end]; const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / CELL); for (let k = 1; k < steps; k++) this.cubes.bloom(Math.floor(mix(ax, bx, k / steps) / CELL), Math.floor(mix(az, bz, k / steps) / CELL), from + 0.3 + k * 0.07, { part: 0.9, hold: 2.6, over: true });
    const seed = Math.floor(this.next() * 1e6); const said = 1.1 + this.next() * 1.1; one.rig.talk(from + 0.5, from + 0.5 + said, seed); const a = from + 0.6 + said; two.rig.nod(a - 0.7, 1 + Math.floor(this.next() * 2), 13); const back = 0.9 + this.next() * 0.9; two.rig.talk(a + 0.3, a + 0.3 + back, seed + 5); const b = a + 0.4 + back; one.rig.nod(b - 0.6, 1, 12);
    if (this.next() < 0.4) { one.rig.laugh(b + 0.1); two.rig.laugh(b + 0.26); } const end = b + 1; for (const mind of [one, two]) { mind.rig.look(end, 0.5, STAND.rx, 0, 's'); mind.plays = Math.max(mind.plays, end + 0.5); mind.goes = Math.max(mind.goes, end); } this.talks = end + 0.5; this.pair = [one, two]; this.quiet = end + 1.4 + this.next() * 3;
  }
  /** Each has a place of its own round them, and gets it back when somebody else took it. */
  private place(mind: Mind, x: number, z: number, walks: boolean): [number, number] | null {
    const used = new Set(this.minds.filter((one) => one !== mind && one.roams && !one.leaving).map((one) => one.slot)); const fits = (k: number) => !used.has(k) && !(walks && Math.abs(SLOTS[k][1]) < 0.62) && (!walks || SLOTS[k][0] > 24); const more = walks ? 5 : 0; let best = mind.slot; let least = Infinity; if (best < 0 || !fits(best)) { best = -1; for (let k = 0; k < Math.min(SLOTS.length, this.crowd + 14); k++) { if (!fits(k)) continue; const [px, pz] = this.spot(k, x, z, more); const d = Math.hypot(px - mind.rig.x.end, pz - mind.rig.z.end) + SLOTS[k][0] * 0.9; if (d < least) { least = d; best = k; } } } mind.slot = best; return best < 0 ? null : this.spot(best, x, z, more);
  }
  step(t: number, dt: number, guest: Guest) {
    if (t < this.born) return; if (t > this.looked) { this.looked = t + 0.1; this.fill(t, guest); } if (!this.calm && t > this.quiet && t > this.talks && guest.speed < 60) this.converse(t, guest); if (t > this.talks) this.pair = null;
    const walks = guest.speed > 7; if (!this.calm && t > this.called && t > this.born + 3.5 && guest.y - this.over(guest.x, guest.z) < 30 && ((walks && guest.speed < 50) || guest.rest > 0.5)) this.call(t, guest, walks);
    const { along } = this; const runs = guest.speed > 50; const [vx, vz] = guest.speed > 1 ? [guest.way[0] / guest.speed, guest.way[1] / guest.speed] : [0, 0]; const [sx, sz] = guest.seen === null ? [0, 0] : [Math.sin(guest.seen), Math.cos(guest.seen)]; const lane = guest.far;
    // The side they gather on is the one away from whoever watches; while somebody walks it is the way they go.
    const to = walks ? Math.atan2(guest.way[0], guest.way[1]) : guest.seen === null ? guest.ahead : guest.seen + Math.PI; this.yaw = around(this.yaw + around(to - this.yaw) * ease(walks ? 3.4 : 2.2, dt)); const [gx, gz] = [guest.x + guest.way[0] * 0.62, guest.z + guest.way[1] * 0.62];
    this.turnOf = (this.turnOf + 1) % 3; let n = 0; for (const mind of this.minds) {
      const { rig, see, push, roams } = mind; n += 1; const x = rig.x.at(t); const z = rig.z.at(t); const s = rig.s.end; const [dx, dz] = [guest.x - x, guest.z - z]; const d = Math.hypot(dx, dz); const awake = !mind.leaving;
      // Far away nobody touches them and they look at nobody. What they do of their own they do there as well.
      if (d > LOOKS + 40 && !roams && !mind.by) { push[0].step(dt, 0); push[1].step(dt, 0); mind.sleepy.step(dt, 0); if (mind.sees.end > 0.5) mind.sees.to(t, 0.8, 0, 's'); if (n % 3 === this.turnOf && awake && !this.calm && !(this.pair && this.pair.includes(mind))) this.alone(mind, t, guest); continue; }
      const tall = rig.stem.end * s; const inTalk = this.pair !== null && this.pair.includes(mind); const free = rig.until < t; const own = mind.by;
      // Whoever walks through them takes the flowers along a little, and they spring back.
      const room = 17; const under = d < LOOKS ? this.over(x, z) : 0; const up_ = guest.y - under; const touch = up_ < tall && up_ > -20 ? clamp(1.25 * (1 - d / room)) : 0; const part = touch * 56; const yaw = rig.yaw.at(t); const [ax, az] = d > 0.01 ? [-dx / d, -dz / d] : [0, 0]; let [px, pz] = [part * (ax * 0.7 + vx * 0.5), part * (az * 0.7 + vz * 0.5)];
      // Whoever is between somebody and those who watch them bows aside, and lets them see.
      if (guest.seen !== null) { const on = -dx * sx - dz * sz; const side = -dx * sz + dz * sx; if (on > 6 && on < lane + 14) { const wide = mix(19, 7, clamp(on / lane)); const bow = 58 * smooth(wide * 1.3, wide * 0.5, Math.abs(side)) * smooth(6, 24, on) * smooth(0.35, 0.8, tall / 11 * mix(0.6, 1.6, on / lane)) * (side < 0 ? -1 : 1); px += bow * sz; pz -= bow * sx; } }
      const most = own ? 1 : Math.min(1, 72 / (Math.hypot(px, pz) || 1)); if (own) [px, pz] = own.bows; push[0].step(dt, (px * Math.cos(yaw) - pz * Math.sin(yaw)) * most); push[1].step(dt, (px * Math.sin(yaw) + pz * Math.cos(yaw)) * most); mind.sleepy.step(dt, 0);
      // As in the garden, they show their face to whoever looks at them: half way between the one who walks and the eye. When somebody looks at the sky, they look there too.
      const looks = awake && !inTalk && (d < LOOKS || own !== null) && t > mind.born + 1.6; const near_ = clamp(d, 30, 120); const [lx, lz] = own ? [Math.sin(own.faces) * near_, Math.cos(own.faces) * near_] : [mix(dx, guest.eyeAt[0] - x, 0.4), mix(dz, guest.eyeAt[1] - z, 0.4)];
      if (looks) {
        const [rx, ry] = aim(lx, lz, (up_ + guest.eye - tall) * 0.6, rig.yaw.end);
        // It turns round when it can no longer see them.
        if (Math.abs(ry) > (own ? 24 : 60) && free && t > mind.held && guest.sky < 0.5) { const back = Math.atan2(lx, lz) + (this.next() - 0.5) * 0.4; if (this.calm) rig.face(t, 0.4, back); else rig.turn(t, back); mind.held = t + 0.5 + this.next() * 0.9; }
        // The eyes of a cat: they hold a place, and are at the next one at once.
        const up = own ? 0 : guest.sky * (mind.curious > 0.18 ? 1 : 0); const [tx, ty] = [own && own.lifts !== null ? own.lifts : mix(clamp(rx + 4, -26, 48), 52, up), mix(clamp(ry, -56, 56), clamp(around(guest.ahead - rig.yaw.end) / RAD, -56, 56), up)]; if (t > mind.held && Math.abs(tx - see[0].aim) + Math.abs(ty - see[1].aim) > 5) { see[0].aim = tx; see[1].aim = ty; mind.held = t + 0.07 + this.next() * 0.09 + up * this.next() * 0.5; }
      }
      if (looks !== mind.sees.end > 0.5) { if (looks && mind.sees.at(t) < 0.01) { see[0].x = rig.rx.at(t); see[1].x = rig.ry.at(t); see[0].v = 0; see[1].v = 0; } mind.sees.to(t, looks ? 0.35 : 0.5, looks ? 1 : 0, 's'); } see[0].step(dt); see[1].step(dt); const minds = rig.busy(t) && t < rig.until ? 0.25 : 1; if (minds !== mind.minds.end) mind.minds.to(t, 0.2, minds, 's');
      if (!awake || !free || inTalk || own || this.calm) continue;
      if (roams) {
        // Somebody walks straight at it: it steps aside in time, and is pleased with itself.
        if (guest.speed > 14 && d < 64) { const on = -dx * vx - dz * vz; const side = dx * vz - dz * vx; if (on > 0 && on < guest.speed * 0.45 + 9 && Math.abs(side) < 11) { const way = Math.abs(side) < 1 ? (this.next() < 0.5 ? 1 : -1) : -Math.sign(side); let went = false; for (const far of [19, 25, 14]) { const [qx, qz] = [x + vz * way * far + vx * 8, z - vx * way * far + vz * 8]; if (!this.free(qx, qz, mind)) continue; this.go(mind, t, qx, qz, { high: 4.5, yaw: Math.atan2(guest.x + vx * 14 - qx, guest.z + vz * 14 - qz) }); went = true; break; } if (went) { mind.goes = t + 0.7; mind.plays = Math.max(mind.plays, t + 1.4); continue; } } }
        if (t > mind.goes && !runs && this.quietly(t, 1)) {
          const goal = this.place(mind, walks ? gx : guest.x, walks ? gz : guest.z, walks); const [hx, hz] = goal ? [goal[0] - rig.x.end, goal[1] - rig.z.end] : [0, 0]; const off = Math.hypot(hx, hz); if (goal && off > (walks ? 17 : 8)) {
            const far = Math.min(off, walks || off > 60 ? LEAP : HOP); let went = false; for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3]) { const a = Math.atan2(hx, hz) + turn; const [qx, qz] = [x + Math.sin(a) * far, z + Math.cos(a) * far]; if (Math.hypot(qx - guest.x, qz - guest.z) < 15 || !this.free(qx, qz, mind)) continue; this.go(mind, t, qx, qz, { high: 2.6 + far * 0.1, yaw: Math.atan2(guest.x + guest.way[0] * 0.5 - qx, guest.z + guest.way[1] * 0.5 - qz) }); went = true; break; }
            mind.goes = t + (went ? 0.59 + RESTS * (walks ? 0.5 : 1) + this.next() * 0.4 : 0.4 + this.next() * 0.4); mind.plays = Math.max(mind.plays, t + 1); if (went) continue; }
        }
      } else if (t > mind.goes && along < this.crowd && t > this.called && d < 80 && !runs && this.quietly(t, 1) && t > this.born + 3.5) {
        // One hops out of its garden, to the nearest cube on the way to them, and comes along.
        mind.goes = t + 0.8 + this.next(); if (mind.curious > 0.3) for (const far of [16, 22, 30]) { const a = Math.atan2(dx, dz) + (this.next() - 0.5) * 0.5; const [qx, qz] = [x + Math.sin(a) * far, z + Math.cos(a) * far]; if (away(qx, qz) < 4 || !this.free(qx, qz, mind) || Math.hypot(qx - guest.x, qz - guest.z) < 16) continue; this.go(mind, t, qx, qz, { high: 3 + far * 0.12, yaw: a }); this.called = t + 1.6 + this.next() * 1.2; break; } if (mind.roams) continue;
      }
      this.alone(mind, t, guest);
    }
  }
  /** What one does of its own, now and then, as in the garden: it stands where it stands. */
  private alone(mind: Mind, t: number, guest: Guest) {
    const { rig } = mind; if (rig.until > t || t < mind.born + 1.6) return; if (t > mind.blinks) { mind.blinks = t + 3.5 + this.next() * 6; rig.blink(t); return; }
    if (t < mind.plays) return; mind.plays = t + 6 + this.next() * 9; const d = Math.hypot(rig.x.end - guest.x, rig.z.end - guest.z); const q = this.next(); if (d < 60 && guest.rest > 0.4 && q < 0.4) { if (q < 0.16) rig.wave(t); else if (q < 0.28) rig.nod(t, 2); else rig.talk(t, t + 0.9 + this.next(), Math.floor(q * 1e5)); return; }
    const which = Math.floor(this.next() * 5); if (which === 0) rig.stretch(t); else if (which === 1) rig.peers(t); else if (which === 2) rig.sways(t); else if (which === 3) rig.shakes(t); else rig.wave(t);
  }
  /** How high what it stands on is; and while it hops, what is between there and where it comes down. */
  private under(mind: Mind, t: number, x: number, z: number): number { const { hop, lands, rig } = mind; if (!hop || t >= lands) return this.over(x, z); const [a, b] = [this.over(hop[0], hop[1]), this.over(rig.x.end, rig.z.end)]; const u = (t - hop[2]) / (lands - hop[2]); return mix(a, b, b > a ? smooth(0.15, 0.7, u) : smooth(0.4, 1, u)); }
  /** Hands everybody to the painter as they are now. */
  give(bed: Flowerbed, t: number, still: boolean, shade: RGBA, shine: RGBA, seen: (x: number, y: number, z: number, r: number) => boolean, eye: readonly [number, number] = [0, 0]) {
    const tidy = t > this.tidied; if (tidy) this.tidied = t + 2;
    for (const mind of this.minds) {
      const { rig, phase, see, push } = mind; const s = rig.s.end; const [x, z] = [rig.x.at(t), rig.z.at(t)]; if (!mind.by && !seen(x, this.over(x, z) + 170 * s + 4, z, 330 * s)) { if (tidy) rig.tidy(t); continue; } const part = mind.sees.now(t); const breath = still ? 0 : 1; const w = t * 1.85 + phase; const hop = mind.minds.now(t); const side = clamp(see[1].v * 0.012, -9, 9) * part; const press = clamp(Math.hypot(push[0].x, push[1].x) / 60, 0, 0.4);
      /* One air goes over all of them, slowly, from one side to the other. */ const air = breath * (0.62 + 0.38 * Math.sin(t * 0.31 + x * 0.004)) * Math.sin(x * 0.019 + z * 0.012 - t * 0.95);
      const pose = rig.pose(t, { rx: (see[0].x - rig.rx.at(t)) * part * hop, ry: (see[1].x - rig.ry.at(t)) * part * hop, side: 1.3 * breath * Math.sin(w) + 2.4 * air * Math.cos(rig.yaw.at(t)) + (see[1].x / 48) * 4.5 * part * hop + push[0].x, fore: 0.8 * breath * Math.sin(w * 0.7 + 2) + 2.4 * air * Math.sin(rig.yaw.at(t)) + push[1].x, leaf: 2 * breath * Math.sin(w - 0.5) + 3 * air + side, shut: Math.min(0.8, press + mind.sleepy.x * (mind.leaving ? 0 : 1)) }); pose.base += this.under(mind, t, x, z); pose.near = Math.hypot(x - eye[0], z - eye[1]) < LIT; const { by } = mind; if (by) { if (by.perch) { const { leans, how } = by.perch; const base = pose.base; [pose.x, pose.base, pose.z] = by.sits(t); by.high = pose.base - base; pose.shade *= smooth(0.3, 0, how); const [c, s_] = [Math.cos(pose.yaw), Math.sin(pose.yaw)]; pose.side += how * (leans[0] * c - leans[1] * s_); pose.fore += how * (leans[0] * s_ + leans[1] * c); } by.head = headOf(pose); by.leaves = leavesOf(pose); } bed.add(pose, mind.tint, shade, shine);
    }
  }
}
