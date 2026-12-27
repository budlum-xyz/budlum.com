/**
 * Who lives in the beds. Every flower has a cube of its own there. Those far
 * away are pictures of themselves; whoever comes near finds that each of them
 * is somebody: they look one in the face, speak with each other, laugh, hop
 * when somebody lands, and lean aside for whoever walks through them. The most
 * curious climb down from their bed and come along, cube by cube.
 */
import { aim, Rig, type Stand } from './blossom.ts';
import type { Cubes } from './cubes.ts';
import { ROWS, SIZE, STAND, TINTS, type Flowerbed, type Planted } from './flowers.ts';
import type { Stir } from './light.ts';
import type { RGBA } from './look.ts';
import { around, chance, clamp, mix, noted, smooth } from './math.ts';
import { away, bedOf, CELL, middle, PLACES, placed, second, SPAN, TIP } from './plan.ts';
import { Spring, Track } from './time.ts';

/** Whoever walks there: the place, the height of the eyes, how fast and which way, and how long they have stood still. */
export type Guest = { x: number; z: number; y: number; eye: number; /** Where the eye is that sees all of it, and from which side of them; nothing if it is their own. */ seen: number | null; far: number; eyeAt: readonly [number, number]; /** Which way somebody looks at the world. */ ahead: number; speed: number; way: readonly [number, number]; rest: number };
type Bed = Planted & { /** Where each of its flowers stands: three numbers for each. */ at: Float32Array };
type Mind = { bed: Bed; place: number; rig: Rig; tint: number; born: number; curious: number; phase: number; see: [Spring, Spring]; push: [Spring, Spring]; sees: Track; base: Track; held: number; blinks: number; /** When it may do something of its own again, and when it may go somewhere. */ plays: number; goes: number; /** It is on the floor, away from its cube. */ roams: boolean; leaving: boolean; since: number };
/** So near they are there themselves, and so far away they are pictures again. */
export const NEAR = 92; const BACK = 106;
/** The colours of the ring, from bed to bed one after another. */
const ACCENTS = TINTS.length - 4;
export const tintsOfBed = (i: number, j: number): readonly [number, number, number] => { const own = 4 + (((i * 5 + j * 3 + 1) % ACCENTS) + ACCENTS) % ACCENTS; return second(i, j) ? [1, 0, own] : [0, 2, own]; };

export class Meadow {
  private minds: Mind[] = []; private readonly beds = new Map<string, Bed>(); private readonly next = chance(1127); private looked = -1; private quiet = 5; private talks = 0; private pair: [Mind, Mind] | null = null; private tidied = 0; private called = 0;
  cubes: Cubes; private readonly stir: Stir; /** How far one sees them, how near they come alive, and how many at most. */ reach: number; readonly near: number; readonly most: number; /** Nobody hops for the sake of it. */ calm = false; /** Before this nobody is there. */ born = Infinity; private from: readonly [number, number] = [0, 0];
  constructor(cubes: Cubes, stir: Stir, reach: number, near = NEAR, most = 90) { this.cubes = cubes; this.stir = stir; this.reach = reach; this.near = near; this.most = most; }
  get size() { return this.minds.length; }
  /** Those who came down from their beds. */
  get along() { return this.minds.reduce((n, one) => n + (one.roams && !one.leaving ? 1 : 0), 0); }
  /** Everybody comes up, one ring after another, round the place where somebody arrives. */
  begin(t: number, x: number, z: number) { this.minds = []; for (const bed of this.beds.values()) bed.gone.fill(0); this.born = t; this.from = [x, z]; this.quiet = t + 5; }
  private bed(i: number, j: number): Bed {
    const key = `${i} ${j}`; const had = this.beds.get(key); if (had) return had; const [x, z] = middle(i, j); const at = new Float32Array(PLACES.length * 3); PLACES.forEach((one, k) => { const [px, pz] = placed(i, j, one.x, one.z); at.set([px, one.high, pz], k * 3); });
    const made: Bed = { i, j, x, z, gone: new Uint32Array(3), tints: tintsOfBed(i, j), at }; this.beds.set(key, made); return made;
  }
  /** The beds round a place, the nearest first. */
  round(x: number, z: number): Bed[] {
    const [ci, cj] = bedOf(x, z); const far = Math.ceil(this.reach / SPAN) + 1; const out: Bed[] = []; for (let j = cj - far; j <= cj + far; j++) for (let i = ci - far; i <= ci + far; i++) { const [mx, mz] = middle(i, j); if (Math.hypot(mx - x, mz - z) < this.reach + TIP * CELL * 0.5) out.push(this.bed(i, j)); }
    if (this.beds.size > 260) for (const [key, one] of this.beds) if (Math.hypot(one.x - x, one.z - z) > this.reach + SPAN * 2 && !one.gone.some(Boolean)) this.beds.delete(key);
    return out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  private wake(bed: Bed, place: number, t: number, guest: Guest) {
    const [x, high, z] = bed.at.subarray(place * 3, place * 3 + 3); const { row, dice } = PLACES[place]; const own = (n: number) => noted(bed.i * 131 + place, bed.j, 300 + n); const side = dice * 977 % 1 < 0.5 ? 1 : -1;
    const stand: Stand = { x, z, yaw: Math.atan2(guest.eyeAt[0] - x, guest.eyeAt[1] - z), s: SIZE * (0.9 + 0.22 * dice), ...STAND, bend: STAND.bend * side }; const rig = new Rig({ n: ROWS[row], tint: TINTS[bed.tints[row]] }, stand); bed.gone[place >> 5] |= 1 << (place & 31);
    this.minds.push({ bed, place, rig, tint: bed.tints[row], born: t, curious: own(1), phase: dice * 40, see: [new Spring(stand.rx), new Spring(0)], push: [new Spring(0, 120, 13), new Spring(0, 120, 13)], sees: new Track(0), base: new Track(high), held: 0, blinks: t + 1 + own(2) * 6, plays: t + 0.6 + own(3) * 5, goes: t + 0.8 + own(4), roams: false, leaving: false, since: t });
  }
  private sleep(mind: Mind) { mind.bed.gone[mind.place >> 5] &= ~(1 << (mind.place & 31)); }
  /** Who is near enough to be there, and who is not any more. */
  private fill(t: number, guest: Guest) {
    const { near } = this; const back = near + BACK - NEAR; const come = (t - this.born) * 170 - 130;
    this.minds = this.minds.filter((mind) => {
      const { rig } = mind; const d = Math.hypot(rig.x.end - guest.x, rig.z.end - guest.z); if (mind.leaving) { if (rig.until > t) return true; this.sleep(mind); return false; }
      if (!mind.roams) { if (d < back || rig.until > t) return true; this.sleep(mind); return false; }
      // Whoever was left behind goes home under the floor.
      if (d > 230 || (d > 120 && t - mind.since > 26)) { mind.leaving = true; rig.leave(t); } return true;
    });
    const list: [number, Bed, number][] = []; for (const bed of this.round(guest.x, guest.z)) { if (Math.hypot(bed.x - guest.x, bed.z - guest.z) > TIP * CELL + near) continue; for (let k = 0; k < PLACES.length; k++) { if (bed.gone[k >> 5] >>> (k & 31) & 1) continue; const d = Math.hypot(bed.at[k * 3] - guest.x, bed.at[k * 3 + 2] - guest.z); if (d < near && Math.hypot(bed.at[k * 3] - this.from[0], bed.at[k * 3 + 2] - this.from[1]) < come) list.push([d, bed, k]); } }
    list.sort((a, b) => a[0] - b[0]); for (const [, bed, k] of list) { if (this.minds.length >= this.most) break; this.wake(bed, k, t, guest); }
  }
  private free(x: number, z: number, but: Mind, room = 11) { return away(x, z) > 5 && this.minds.every((one) => one === but || !one.roams || Math.hypot(one.rig.x.end - x, one.rig.z.end - z) > room); }
  /** One hop, onto the middle of a cube of the floor. The cube opens where it lands. */
  private go(mind: Mind, t: number, x: number, z: number, more: { high?: number; yaw?: number } = {}): number {
    const { rig } = mind; const [cx, cz] = [(Math.floor(x / CELL) + 0.5) * CELL, (Math.floor(z / CELL) + 0.5) * CELL]; const land = rig.hop(t, cx - rig.x.end, cz - rig.z.end, { high: 78 * rig.s.end + 1.4, ...more }); mind.base.to(t + 0.13, 0.36, 0, 'l'); this.cubes.bloom(Math.floor(cx / CELL), Math.floor(cz / CELL), land, 0.9, 0.16, true); if (!mind.roams) { mind.roams = true; mind.since = t; } return land;
  }
  /** Somebody came down: it goes through the floor like a wave, and whoever stands there is thrown up a little and laughs. */
  landed(t: number, x: number, z: number, hard: number) {
    const far = 34 + 74 * hard; for (const mind of this.minds) { const { rig } = mind; const [dx, dz] = [rig.x.end - x, rig.z.end - z]; const d = Math.hypot(dx, dz); if (mind.leaving || d > far || (this.pair && this.pair.includes(mind) && d > 40)) continue; const late = t + (d / CELL) * 0.055; const part = (1 - d / far) * hard; if (rig.until > t + 0.2) rig.settle(t, STAND); if (mind.roams && d < 13) { this.go(mind, t + 0.02, x + (dx / (d || 1)) * 24 + (this.next() - 0.5) * 8, z + (dz / (d || 1)) * 24 + (this.next() - 0.5) * 8, { high: 9 }); continue; } rig.hop(late, 0, 0, { high: 2 + 10 * part }); if (this.next() < 0.34 + mind.curious * 0.3) rig.laugh(late + 0.6 + this.next() * 0.4); mind.plays = late + 1.6 + this.next(); mind.goes = late + 1.2; }
  }
  /** Two who stand near each other begin to speak: one says something, the other nods, answers, and now and then both laugh. */
  private converse(t: number, guest: Guest) {
    const all = this.minds.filter((one) => !one.leaving && one.rig.until < t && t > one.born + 0.6); if (all.length < 2) { this.quiet = t + 1; return; } const one = all[Math.floor(this.next() * all.length)]; const near = all.filter((two) => two !== one && two.roams === one.roams).sort((a, b) => Math.hypot(a.rig.x.end - one.rig.x.end, a.rig.z.end - one.rig.z.end) - Math.hypot(b.rig.x.end - one.rig.x.end, b.rig.z.end - one.rig.z.end)); const two = near[0]; if (!two || Math.hypot(two.rig.x.end - one.rig.x.end, two.rig.z.end - one.rig.z.end) > 30 || Math.hypot(one.rig.x.end - guest.x, one.rig.z.end - guest.z) < 16) { this.quiet = t + 0.6; return; }
    // Each turns its foot to the other, and a little of the way with its head.
    const face = (a: Mind, b: Mind) => { const yaw = Math.atan2(b.rig.x.end - a.rig.x.end, b.rig.z.end - a.rig.z.end); const land = Math.abs(around(yaw - a.rig.yaw.end)) > 0.5 ? a.rig.hop(t, 0, 0, { yaw, high: 34 * a.rig.s.end }) : t; a.rig.look(land, 0.42, 14 + (b.base.end - a.base.end) * 2.4, 0, 'b'); return land; };
    const from = Math.max(face(one, two), face(two, one)); const seed = Math.floor(this.next() * 1e6); const said = 1.1 + this.next() * 1.1; one.rig.talk(from + 0.5, from + 0.5 + said, seed); const a = from + 0.6 + said; two.rig.nod(a - 0.7, 1 + Math.floor(this.next() * 2), 13); const back = 0.9 + this.next() * 0.9; two.rig.talk(a + 0.3, a + 0.3 + back, seed + 5); const b = a + 0.4 + back; one.rig.nod(b - 0.6, 1, 12);
    if (this.next() < 0.6) { one.rig.laugh(b + 0.1); two.rig.laugh(b + 0.26); } const end = b + 1; for (const mind of [one, two]) { mind.rig.look(end, 0.5, STAND.rx, 0, 's'); mind.plays = Math.max(mind.plays, end + 0.5); mind.goes = Math.max(mind.goes, end); } this.talks = end + 0.5; this.pair = [one, two]; this.quiet = end + 0.4 + this.next() * 2;
  }
  step(t: number, dt: number, guest: Guest) {
    if (t < this.born) return; if (t > this.looked) { this.looked = t + 0.1; this.fill(t, guest); } if (!this.calm && t > this.quiet && t > this.talks) this.converse(t, guest); if (t > this.talks) this.pair = null;
    let close = 0; const { along } = this; for (const { rig, leaving, roams } of this.minds) if (roams && !leaving && Math.hypot(rig.x.end - guest.x, rig.z.end - guest.z) < 46) close += 1;
    const [vx, vz] = guest.speed > 1 ? [guest.way[0] / guest.speed, guest.way[1] / guest.speed] : [0, 0]; const [sx, sz] = guest.seen === null ? [0, 0] : [Math.sin(guest.seen), Math.cos(guest.seen)]; const lane = guest.far;
    for (const mind of this.minds) {
      const { rig, see, push, roams } = mind; const x = rig.x.at(t); const z = rig.z.at(t); const s = rig.s.end; const [dx, dz] = [guest.x - x, guest.z - z]; const d = Math.hypot(dx, dz); const tall = rig.stem.end * s; const base = mind.base.at(t); const awake = !mind.leaving; const free = rig.until < t; const inTalk = this.pair !== null && this.pair.includes(mind);
      // Whoever walks through them takes the flowers along a little, and they spring back.
      const room = 15; const touch = guest.y < tall + base ? clamp(1.25 * (1 - d / room)) : 0; const part = touch * 52; const yaw = rig.yaw.at(t); const [ax, az] = d > 0.01 ? [-dx / d, -dz / d] : [0, 0]; let [px, pz] = [part * (ax * 0.7 + vx * 0.5), part * (az * 0.7 + vz * 0.5)];
      // Whoever is between somebody and those who watch them bows aside, and lets them see.
      if (guest.seen !== null) { const on = -dx * sx - dz * sz; const side = -dx * sz + dz * sx; if (on > 6 && on < lane + 14) { const wide = mix(17, 6, clamp(on / lane)); const bow = 58 * smooth(wide * 1.3, wide * 0.5, Math.abs(side)) * smooth(6, 24, on) * smooth(0.35, 0.8, (tall + base) / 11 * mix(0.6, 1.6, on / lane)) * (side < 0 ? -1 : 1); px += bow * sz; pz -= bow * sx; } }
      const most = Math.min(1, 72 / (Math.hypot(px, pz) || 1)); push[0].step(dt, (px * Math.cos(yaw) - pz * Math.sin(yaw)) * most); push[1].step(dt, (px * Math.sin(yaw) + pz * Math.cos(yaw)) * most);
      // As in the garden, they show their face to whoever looks at them: half way between the one who walks and the eye.
      const looks = awake && !inTalk; const [lx, lz] = [mix(dx, guest.eyeAt[0] - x, 0.55), mix(dz, guest.eyeAt[1] - z, 0.55)];
      if (looks) {
        const [rx, ry] = aim(lx, lz, (guest.y + guest.eye - tall - base) * 0.6, rig.yaw.end);
        // It turns round when it can no longer see them.
        if (Math.abs(ry) > 60 && free && t > mind.held) { const to = Math.atan2(lx, lz) + (this.next() - 0.5) * 0.4; if (this.calm) rig.face(t, 0.4, to); else rig.hop(t, 0, 0, { yaw: to, high: 40 * s + 0.6 }); mind.held = t + 0.5 + this.next() * 0.5; }
        // The eyes of a cat: they hold a place, and are at the next one at once.
        const [tx, ty] = [clamp(rx + 4, -26, 48), clamp(ry, -56, 56)]; if (t > mind.held && Math.abs(tx - see[0].aim) + Math.abs(ty - see[1].aim) > 5) { see[0].aim = tx; see[1].aim = ty; mind.held = t + 0.07 + this.next() * 0.09; }
      }
      if (looks !== mind.sees.end > 0.5) { mind.sees.to(t, looks ? 0.35 : 0.5, looks ? 1 : 0, 's'); if (looks) { see[0].x = rig.rx.at(t); see[1].x = rig.ry.at(t); see[0].v = 0; see[1].v = 0; } } see[0].step(dt); see[1].step(dt);
      if (awake && t > mind.blinks) { mind.blinks = t + 3.5 + this.next() * 6; if (free) rig.blink(t); }
      if (!awake || !free || inTalk || this.calm) continue;
      if (roams) {
        // Somebody walks straight at it: it steps aside in time, and is pleased with itself.
        if (guest.speed > 14 && d < 70) { const on = -dx * vx - dz * vz; const side = dx * vz - dz * vx; if (on > 0 && on < guest.speed * 0.5 + 9 && Math.abs(side) < 11) { const way = Math.abs(side) < 1 ? (this.next() < 0.5 ? 1 : -1) : -Math.sign(side); for (const far of [19, 26, 13]) { const [qx, qz] = [x - vz * way * -1 * far + vx * 3, z + vx * way * -1 * far + vz * 3]; if (this.free(qx, qz, mind)) { const land = this.go(mind, t, qx, qz, { high: 7, yaw: Math.atan2(guest.x + vx * 14 - qx, guest.z + vz * 14 - qz) }); if (this.next() < 0.4) rig.laugh(land + 0.45); break; } } mind.goes = t + 1.1; mind.plays = Math.max(mind.plays, t + 1.4); continue; } }
        // It comes along, in jumps of two or three cubes, and stays out of the way of whoever watches.
        const goal = 27 + mind.curious * 14; const off = guest.seen === null ? 9 : around(Math.atan2(-dx, -dz) - guest.seen); const clear = 0.72; const aside = (qx: number, qz: number): [number, number] => { if (guest.seen === null) return [qx, qz]; const r = Math.hypot(qx - guest.x, qz - guest.z); const b = around(Math.atan2(qx - guest.x, qz - guest.z) - guest.seen); if (Math.abs(b) > clear) return [qx, qz]; const to = guest.seen + (b < 0 ? -clear : clear); return [guest.x + Math.sin(to) * r, guest.z + Math.cos(to) * r]; };
        if (t > mind.goes && (d > goal + 8 || Math.abs(off) < clear * 0.8)) { const far = Math.min(Math.max(d - goal, 10), CELL * (guest.speed > 30 ? 4 : 2 + Math.round(this.next() * 1.4))); let went = false; for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) { const a = Math.atan2(dx, dz) + turn + (this.next() - 0.5) * 0.3; const [qx, qz] = aside(x + Math.sin(a) * far, z + Math.cos(a) * far); if (!this.free(qx, qz, mind)) continue; this.go(mind, t, qx, qz, { high: 5 + far * 0.18, yaw: Math.atan2(guest.x - qx, guest.z - qz) }); went = true; break; } mind.goes = t + (went ? (guest.speed > 30 ? 0.5 : 0.52 + this.next() * 0.4) : 0.8); continue; }
      } else if (t > mind.goes && mind.curious > 0.6 && along < 5 && close < 6 && t > this.called && d < 84 && (guest.rest > 0.8 || (guest.speed > 4 && guest.speed < 60))) {
        // The curious one climbs down: to the nearest cube of the floor on the way to them.
        mind.goes = t + 1 + this.next(); for (const far of [14, 20, 27, 34]) { const a = Math.atan2(dx, dz) + (this.next() - 0.5) * 0.5; const [qx, qz] = [x + Math.sin(a) * far, z + Math.cos(a) * far]; if (!this.free(qx, qz, mind) || Math.hypot(qx - guest.x, qz - guest.z) < 14) continue; this.go(mind, t, qx, qz, { high: 8 + far * 0.12, yaw: a }); this.called = t + 0.7 + this.next() * 1.4; break; } if (mind.roams) continue;
      }
      if (t < mind.plays) continue; const q = this.next(); if (d < 64 && guest.rest > 0.4) { if (q < 0.28) rig.wave(t); else if (q < 0.46) rig.nod(t, 2); else if (q < 0.64) rig.talk(t, t + 0.9 + this.next(), Math.floor(q * 1e5)); else if (q < 0.84) rig.laugh(t); else rig.ring(t); mind.plays = t + 2.5 + this.next() * 5; } else { if (q < 0.5) rig.hop(t, 0, 0, { high: 60 * s }); else if (q < 0.66) rig.ring(t); else if (q < 0.8) rig.wave(t); mind.plays = t + 4 + this.next() * 9; }
    }
  }
  /** Hands everybody to the painter as they are now. */
  give(bed: Flowerbed, t: number, still: boolean, shade: RGBA, shine: RGBA, seen: (x: number, y: number, z: number, r: number) => boolean) {
    const tidy = t > this.tidied; if (tidy) this.tidied = t + 2; const { stir } = this;
    for (const mind of this.minds) {
      const { rig, phase, see, push } = mind; const s = rig.s.end; const [x, z] = [rig.x.at(t), rig.z.at(t)]; if (!seen(x, 170 * s + 4, z, 330 * s)) { if (tidy) rig.tidy(t); continue; } const part = mind.sees.now(t); const breath = still ? 0 : 1; const w = t * 1.85 + phase; const hop = rig.busy(t) && t < rig.until ? 0.25 : 1; const side = clamp(see[1].v * 0.012, -9, 9) * part; const press = clamp(Math.hypot(push[0].x, push[1].x) / 60, 0, 0.4);
      const pose = rig.pose(t, { rx: (see[0].x - rig.rx.at(t)) * part * hop, ry: (see[1].x - rig.ry.at(t)) * part * hop, side: 1.3 * breath * Math.sin(w) + (see[1].x / 48) * 4.5 * part * hop + push[0].x, fore: 0.8 * breath * Math.sin(w * 0.7 + 2) + push[1].x, leaf: 2 * breath * Math.sin(w - 0.5) + side, shut: press }); const heave = stir.heave(x, z); pose.base = mind.base.now(t) * (1 - stir.sunk(x, z)) + heave; pose.lift += heave * 0.7; bed.add(pose, mind.tint, shade, shine);
    }
  }
}
