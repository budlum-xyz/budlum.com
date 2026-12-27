/**
 * Who lives on the floor. The flowers stand where cubes are open, most of them
 * together. Each is somebody: one sleeps until it hears steps, one hops along
 * behind, two of them talk. They look whoever walks there in the face, step
 * aside for them, and come closer, cube by cube, when nobody moves.
 */
import { aim, Rig, type Kind, type Stand } from './blossom.ts';
import { broad, CELL, type Cubes } from './floor.ts';
import { TINTS, type Flowerbed } from './flowers.ts';
import type { RGBA } from './look.ts';
import { around, chance, clamp, mix, noted, smooth } from './math.ts';
import { Spring, Track } from './time.ts';

/** Whoever walks there: the place, the height of the eyes, how fast and which way, and how long they have stood still. */
export type Guest = { x: number; z: number; y: number; eye: number; /** How much room they need before them. */ room: number; /** From which side somebody looks at them, if anybody does: nobody stands in the way there. And from how far. */ seen: number | null; far?: number; /** Which way somebody looks at the world. */ ahead?: number; /** Where the eye is that sees all of it. */ eyeAt?: readonly [number, number]; speed: number; way: readonly [number, number]; rest: number };
type Mind = { key: string; rig: Rig; stand: Stand; tint: number; born: number; leaving: boolean; asleep: boolean; sleepy: boolean; curious: number; notice: number; phase: number; see: [Spring, Spring]; push: [Spring, Spring]; sees: Track; held: number; blinks: number; /** When it may do something of its own again, and when it may go somewhere. */ plays: number; goes: number; lonely: number; home: readonly [number, number]; order: number };
/** So many cubes each way have room for one of them. */
const PLOT = 5; const WIDE = PLOT * CELL;

export class Meadow {
  private minds: Mind[] = []; private readonly known = new Map<string, Mind>(); private readonly next = chance(1127); private looked = -1; private quiet = 6; private talks = 0; private pair: [Mind, Mind] | null = null; private sown = 0; /** Whom they turn to when they come up. */ private sees: readonly [number, number] = [0, 0];
  /** The floor they stand on: another one, if the picture had to be made again. */ cubes: Cubes; readonly reach: number; readonly most: number; /** Nobody hops for the sake of it. */ calm = false; /** Where one so big would stand before something that is to be read. */ covers: ((x: number, z: number, s?: number) => boolean) | null = null; private tidied = 0;
  constructor(cubes: Cubes, reach: number, most: number) { this.cubes = cubes; this.reach = reach; this.most = most; }
  get size() { return this.minds.length; }
  /** How many of them stand within `far` of a place. */
  near(x: number, z: number, far: number) { return this.minds.reduce((n, { rig, leaving }) => n + (!leaving && Math.hypot(rig.x.end - x, rig.z.end - z) < far ? 1 : 0), 0); }
  /** Who belongs to a part of the floor: always the same one. */
  private whoAt(i: number, j: number): { stand: Stand; kind: Kind; tint: number; dice: (n: number) => number } | null {
    const dice = (n: number) => noted(i, j, 100 + n); const many = smooth(0.4, 0.8, broad((i * PLOT + 2) / 26, (j * PLOT + 2) / 26)); if (dice(0) > 0.09 + 0.74 * many) return null;
    const x = (i * PLOT + 1 + Math.floor(dice(1) * 3) + 0.5) * CELL; const z = (j * PLOT + 1 + Math.floor(dice(2) * 3) + 0.5) * CELL; const n = dice(3) < 0.4 ? 4 : dice(3) < 0.86 ? 8 : 16; const q = dice(4); const tint = q < 0.3 ? 0 : q < 0.44 ? 1 : q < 0.56 ? 2 : q < 0.61 ? 3 : 4 + Math.floor(dice(5) * (TINTS.length - 4));
    const s = dice(6) > 0.965 ? 0.135 + dice(7) * 0.02 : 0.046 + 0.05 * dice(7) ** 1.35; return { stand: { x, z, yaw: Math.atan2(this.sees[0] - x, this.sees[1] - z) + (dice(8) - 0.5) * 1.5, s, stem: 165 + dice(9) * 75, bend: (dice(10) - 0.5) * 46, rx: 10 + dice(11) * 12, ry: 0, leafAt: 0.34 + dice(12) * 0.14 }, kind: { n, tint: TINTS[tint] }, tint, dice };
  }
  private add(key: string, stand: Stand, kind: Kind, tint: number, dice: (n: number) => number, t: number, born: number) {
    const rig = new Rig(kind, stand); const sleepy = dice(13) < 0.26; if (born <= t - 1) { if (sleepy) rig.asleep(); } else rig.gone().grow(born, stand, sleepy ? 0 : 1);
    const mind: Mind = { key, rig, stand, tint, born, leaving: false, asleep: sleepy, sleepy, curious: dice(14), notice: 90 + dice(15) * 150, phase: dice(16) * 6.283, see: [new Spring(stand.rx), new Spring(0)], push: [new Spring(0, 120, 13), new Spring(0, 120, 13)], sees: new Track(0), held: 0, blinks: born + 2 + dice(17) * 6, plays: born + 1.6 + dice(18) * 2, goes: born + 1.4, lonely: 0, home: [stand.x, stand.z], order: Math.floor(dice(19) * 1e6) };
    this.minds.push(mind); this.known.set(key, mind);
  }
  /** Those who come into sight and those who go out of it. `from` is when the first ones come up, if they come up in a ring round this place. */
  private fill(t: number, x: number, z: number, from?: number) {
    const { reach } = this; const [ci, cj] = [Math.floor(x / WIDE), Math.floor(z / WIDE)]; const far = Math.ceil(reach / WIDE);
    const list: [number, number, number][] = []; for (let j = -far; j <= far; j++) for (let i = -far; i <= far; i++) { const d = Math.hypot((ci + i + 0.5) * WIDE - x, (cj + j + 0.5) * WIDE - z); if (d < reach) list.push([d, ci + i, cj + j]); } list.sort((a, b) => a[0] - b[0]);
    // Those who fell behind go first.
    for (const mind of this.minds) if (Math.hypot(mind.rig.x.end - x, mind.rig.z.end - z) > reach * 1.05) { this.known.delete(mind.key); mind.leaving = true; mind.rig.until = 0; } this.minds = this.minds.filter((one) => !one.leaving || one.rig.until > t);
    for (const [d, i, j] of list) { if (this.minds.length >= this.most) break; const key = `${i} ${j}`; if (this.known.has(key)) continue; const who = this.whoAt(i, j); if (!who) continue; if (from !== undefined && (Math.hypot(who.stand.x - x, who.stand.z - z) < 21 || (Math.abs(who.stand.x - x - 8) < 84 && Math.abs(who.stand.z - z - 30) < 24) || this.covers?.(who.stand.x, who.stand.z, who.stand.s))) continue; this.add(key, who.stand, who.kind, who.tint, who.dice, t, from !== undefined ? from + 0.25 + d / 105 : d < reach * 0.55 ? t - 9 : t + this.next() * 0.3); }
  }
  /** Everybody comes up, one ring after another, round the place where somebody arrives. */
  begin(t: number, x: number, z: number, born: number, sees: readonly [number, number] = [x, z]) { this.sees = sees; this.minds = []; this.known.clear(); this.fill(t, x, z, born); this.looked = t + 1; }
  private free(x: number, z: number, but: Mind, room = 11) { return !this.covers?.(x, z, but.rig.s.end) && !this.covers?.((Math.floor(x / CELL) + 0.5) * CELL, (Math.floor(z / CELL) + 0.5) * CELL, but.rig.s.end) && this.minds.every((one) => one === but || Math.hypot(one.rig.x.end - x, one.rig.z.end - z) > room); }
  /** One hop, onto the middle of a cube. The cube opens where it lands. */
  private go(mind: Mind, t: number, x: number, z: number, more: { high?: number; yaw?: number; look?: readonly [number, number] } = {}): number {
    const { rig } = mind; const [cx, cz] = [(Math.floor(x / CELL) + 0.5) * CELL, (Math.floor(z / CELL) + 0.5) * CELL]; const land = rig.hop(t, cx - rig.x.end, cz - rig.z.end, { high: 74 * rig.s.end + 1.2, ...more }); this.cubes.bloom(Math.floor(cx / CELL), Math.floor(cz / CELL), land, 0.9, 0.16, true); return land;
  }
  /** It stands before something that is to be read: it hops to the nearest place where it does not, to the left and away from whoever looks, and only where nothing is free there to the other side. */
  private leave(mind: Mind, t: number, guest: Guest) {
    const { rig } = mind; const s = rig.s.end; const [x, z] = [rig.x.end, rig.z.end]; const left = (guest.ahead ?? (guest.seen ?? 0) + Math.PI) + Math.PI / 2; mind.goes = t + 0.6 + this.next() * 0.6;
    for (const turns of [[0, -0.6, -1.2, 0.5, -1.7], [Math.PI, -2.5, 2.5]]) for (const far of [2, 3, 4, 5, 7, 9, 12]) for (const turn of turns) { const [px, pz] = [x + Math.sin(left + turn) * far * CELL, z + Math.cos(left + turn) * far * CELL]; if (!this.free(px, pz, mind, 9)) continue; this.go(mind, t, px, pz, { high: 4 + 40 * s + far, yaw: Math.atan2(guest.x - px, guest.z - pz) }); return; }
  }
  /** Somebody came down hard: it goes through the floor like a wave, and whoever stands there is thrown up a little. */
  landed(t: number, x: number, z: number, hard: number) {
    const far = 46 + 70 * hard; for (const mind of this.minds) { const { rig } = mind; const [dx, dz] = [rig.x.end - x, rig.z.end - z]; const d = Math.hypot(dx, dz); if (mind.leaving || d > far || t < mind.born + 0.9) continue; const late = t + (d / CELL) * 0.055; const part = (1 - d / far) * hard; if (mind.asleep) { if (d < far * 0.7) { mind.asleep = false; mind.lonely = t; rig.wake(late + 0.1, mind.stand); } else rig.hop(late, 0, 0, { high: 1 + 5 * part }); continue; }
      if (d < 13) this.go(mind, t + 0.02, x + (dx / (d || 1)) * 24 + (this.next() - 0.5) * 8, z + (dz / (d || 1)) * 24 + (this.next() - 0.5) * 8, { high: 9 }); else { if (rig.until > t + 0.2) rig.settle(t, mind.stand); rig.hop(late, 0, 0, { high: 1.5 + 9 * part }); if (this.next() < 0.3 + mind.curious * 0.3) rig.laugh(late + 0.7 + this.next() * 0.4); } mind.plays = late + 1.4 + this.next(); mind.goes = late + 1.2; }
    // Where it was hard enough a new one comes up now and then.
    if (hard > 0.5 && this.minds.length < this.most && this.sown < 40) { for (let k = 0; k < 8; k++) { const a = this.next() * Math.PI * 2; const r = 24 + this.next() * 26; const [px, pz] = [(Math.floor((x + Math.sin(a) * r) / CELL) + 0.5) * CELL, (Math.floor((z + Math.cos(a) * r) / CELL) + 0.5) * CELL]; if (!this.minds.every((one) => Math.hypot(one.rig.x.end - px, one.rig.z.end - pz) > 15)) continue; this.sown += 1; const q = this.next(); const tint = q < 0.4 ? 0 : 4 + Math.floor(this.next() * (TINTS.length - 4)); const seed = Math.floor(this.next() * 1e6); const dice = (n: number) => (n === 13 ? 1 : noted(seed, n)); this.add(`sown ${this.sown}`, { x: px, z: pz, yaw: a + Math.PI, s: 0.042 + this.next() * 0.03, stem: 160 + this.next() * 60, bend: 0, rx: 14, ry: 0 }, { n: this.next() < 0.5 ? 4 : 8, tint: TINTS[tint] }, tint, dice, t, t + 0.35 + (r / CELL) * 0.055); break; } }
  }
  /** Two who stand near each other begin to speak: one says something, the other nods, answers, and now and then both laugh. */
  private converse(t: number, guest: Guest) {
    const all = this.minds.filter((one) => !one.leaving && !one.asleep && one.rig.until < t && t > one.born + 2 && Math.hypot(one.rig.x.end - guest.x, one.rig.z.end - guest.z) < 230); if (all.length < 2) { this.quiet = t + 2; return; }
    const one = all[Math.floor(this.next() * all.length)]; const near = all.filter((two) => two !== one).sort((a, b) => Math.hypot(a.rig.x.end - one.rig.x.end, a.rig.z.end - one.rig.z.end) - Math.hypot(b.rig.x.end - one.rig.x.end, b.rig.z.end - one.rig.z.end)); const two = near[0]; if (Math.hypot(two.rig.x.end - one.rig.x.end, two.rig.z.end - one.rig.z.end) > 62) { this.quiet = t + 0.8; return; }
    // Each turns its foot to the other, and a little of the way with its head.
    const face = (a: Mind, b: Mind) => { const yaw = Math.atan2(b.rig.x.end - a.rig.x.end, b.rig.z.end - a.rig.z.end); const land = Math.abs(around(yaw - a.rig.yaw.end)) > 0.5 ? a.rig.hop(t, 0, 0, { yaw, high: 34 * a.rig.s.end }) : t; const up = b.rig.stem.end * b.rig.s.end - a.rig.stem.end * a.rig.s.end; const [rx] = aim(b.rig.x.end - a.rig.x.end, b.rig.z.end - a.rig.z.end, up, yaw); a.rig.look(land, 0.42, clamp(rx + 6, -20, 40), 0, 'b'); return land; };
    const from = Math.max(face(one, two), face(two, one)); const seed = Math.floor(this.next() * 1e6); const said = 1.2 + this.next() * 1.1; one.rig.talk(from + 0.5, from + 0.5 + said, seed); const a = from + 0.6 + said; two.rig.nod(a - 0.7, 1 + Math.floor(this.next() * 2), 13); const back = 1 + this.next() * 0.9; two.rig.talk(a + 0.3, a + 0.3 + back, seed + 5); const b = a + 0.4 + back; one.rig.nod(b - 0.6, 1, 12);
    if (this.next() < 0.5) { one.rig.laugh(b + 0.1); two.rig.laugh(b + 0.26); } const end = b + 1; for (const mind of [one, two]) { mind.rig.look(end, 0.5, mind.stand.rx, 0, 's'); mind.plays = Math.max(mind.plays, end + 0.5); } this.talks = end + 0.5; this.pair = [one, two]; this.quiet = end + 0.6 + this.next() * 2.4;
  }
  step(t: number, dt: number, guest: Guest) {
    if (guest.eyeAt) this.sees = guest.eyeAt; if (t > this.looked) { this.looked = t + 0.35; this.fill(t, guest.x, guest.z); }
    if (!this.calm && t > this.quiet && t > this.talks) this.converse(t, guest); if (t > this.talks) this.pair = null; let close = 0; let behind = 0; for (const { rig, leaving, asleep } of this.minds) if (!leaving && !asleep && Math.hypot(rig.x.end - guest.x, rig.z.end - guest.z) < 46) close += 1;
    const [vx, vz] = guest.speed > 1 ? [guest.way[0] / guest.speed, guest.way[1] / guest.speed] : [0, 0]; const [sx, sz] = guest.seen === null ? [0, 0] : [Math.sin(guest.seen), Math.cos(guest.seen)]; const lane = guest.far ?? 148;
    for (const mind of this.minds) {
      const { rig, see, push } = mind; const x = rig.x.at(t); const z = rig.z.at(t); const s = rig.s.end; const [dx, dz] = [guest.x - x, guest.z - z]; const d = Math.hypot(dx, dz); const tall = rig.stem.end * s; const awake = !mind.leaving && !mind.asleep && t > mind.born + 1.3; const free = rig.until < t; const inTalk = this.pair !== null && this.pair.includes(mind);
      // One that sleeps wakes when somebody comes near, and falls asleep again long after they have gone.
      if (!mind.leaving && t > mind.born + 1.2 && free) { if (mind.asleep && (d < 58 + mind.curious * 60 || this.covers?.(x, z, s))) { mind.asleep = false; mind.lonely = t; rig.wake(t + this.next() * 0.2, mind.stand); mind.plays = t + 1.2; } else if (mind.sleepy && !mind.asleep) { if (d < 190) mind.lonely = t; else if (t - mind.lonely > 5) { mind.asleep = true; rig.doze(t); } } }
      // Whoever walks past takes the flower along a little, and it springs back.
      const room = 9 + 92 * s; const touch = guest.y < tall ? clamp(1 - d / room) : 0; const part = touch * 30; const yaw = rig.yaw.at(t); const [ax, az] = d > 0.01 ? [-dx / d, -dz / d] : [0, 0]; let [px, pz] = [part * ax, part * az];
      // Whoever is passed on the way between somebody and those who watch them bows aside, and lets them see.
      if (guest.seen !== null) { const along = -dx * sx - dz * sz; const side = -dx * sz + dz * sx; const wide = mix(15, 7, clamp(along / lane)) + 95 * s; if (along > 6 && along < lane + 14) { const bow = 62 * smooth(wide * 1.3, wide * 0.5, Math.abs(side)) * smooth(6, 24, along) * smooth(7, 14, tall) * (side < 0 ? -1 : 1); px += bow * sz; pz -= bow * sx; } }
      const most = Math.min(1, 66 / (Math.hypot(px, pz) || 1)); push[0].step(dt, (px * Math.cos(yaw) - pz * Math.sin(yaw)) * most); push[1].step(dt, (px * Math.sin(yaw) + pz * Math.cos(yaw)) * most);
      const looks = awake && !inTalk && d < mind.notice; /* As in the garden, they show their face to whoever looks at them: half way between the one who walks and the eye. */ const [lx, lz] = guest.eyeAt ? [mix(dx, guest.eyeAt[0] - x, 0.55), mix(dz, guest.eyeAt[1] - z, 0.55)] : [dx, dz];
      if (looks) {
        const [rx, ry] = aim(lx, lz, guest.y + guest.eye - tall, rig.yaw.end);
        // It turns round when it can no longer see them.
        if (Math.abs(ry) > 56 && free && t > mind.held) { rig.hop(t, 0, 0, { yaw: Math.atan2(lx, lz) + (this.next() - 0.5) * 0.4, high: 40 * s + 0.6 }); mind.held = t + 0.5; }
        // The eyes of a cat: they hold a place, and are at the next one at once.
        const [tx, ty] = [clamp(rx + 4, -26, 52), clamp(ry, -56, 56)]; if (t > mind.held && Math.abs(tx - see[0].aim) + Math.abs(ty - see[1].aim) > 5) { see[0].aim = tx; see[1].aim = ty; mind.held = t + 0.07 + this.next() * 0.09; }
      }
      if (looks !== mind.sees.end > 0.5) { mind.sees.to(t, looks ? 0.25 : 0.7, looks ? 1 : 0, 's'); if (looks) { see[0].x = rig.rx.at(t); see[1].x = rig.ry.at(t); see[0].v = 0; see[1].v = 0; } } see[0].step(dt); see[1].step(dt);
      if (awake && t > mind.blinks) { mind.blinks = t + 3.5 + this.next() * 6; if (free) rig.blink(t); }
      if (!awake || !free || inTalk) continue;
      // Somebody walks straight at it: it steps aside in time, and is pleased with itself.
      if (guest.speed > 14 && d < 70) { const along = -dx * vx - dz * vz; const side = dx * vz - dz * vx; if (along > 0 && along < guest.speed * 0.5 + 9 && Math.abs(side) < 9 + 60 * s) { const way = Math.abs(side) < 1 ? (this.next() < 0.5 ? 1 : -1) : -Math.sign(side); for (const far of [19, 26, 13]) { const [px, pz] = [x + vz * -way * -1 * far + vx * 3, z + vx * way * -1 * far + vz * 3]; if (this.free(px, pz, mind)) { const land = this.go(mind, t, px, pz, { high: 5 + 60 * s, yaw: Math.atan2(guest.x + vx * 14 - px, guest.z + vz * 14 - pz) }); if (this.next() < 0.36) rig.laugh(land + 0.45); break; } } mind.goes = t + 1.1; mind.plays = Math.max(mind.plays, t + 1.4); continue; } }
      if (guest.speed < 5 && t > mind.goes && this.covers?.(x, z, s)) { this.leave(mind, t, guest); continue; }
      if (this.calm) continue;
      const goal = 25 + 105 * s + guest.room;
      // Between somebody and whoever watches them there stays room: who stands there goes round to the side.
      const off = guest.seen === null ? 9 : around(Math.atan2(-dx, -dz) - guest.seen); const clear = 0.62 + 2.4 * s; const aside = (px: number, pz: number): [number, number] => { if (guest.seen === null) return [px, pz]; const r = Math.hypot(px - guest.x, pz - guest.z); const b = around(Math.atan2(px - guest.x, pz - guest.z) - guest.seen); if (Math.abs(b) > clear) return [px, pz]; const to = guest.seen + (b < 0 ? -clear : clear); return [guest.x + Math.sin(to) * r, guest.z + Math.cos(to) * r]; };
      if (Math.abs(off) < clear * 0.8 && d < 170 && d > 8 && guest.speed < 60 && t > mind.goes) {
        const from = guest.seen as number; const first = off < 0 ? -1 : 1; mind.goes = t + 0.5 + this.next() * 0.3;
        for (const [way, more, out] of [[first, 2.6, 0], [first, 3.6, 8], [-first, 2.6, 0], [first, 4.6, 16], [-first, 4.2, 12], [first, 6, 24]]) { const to = from + (way === first ? off : 0) + way * ((CELL * more) / d); const r = d + out; const [px, pz] = [guest.x + Math.sin(to) * r, guest.z + Math.cos(to) * r]; if (!this.free(px, pz, mind, 8)) continue; this.go(mind, t, px, pz, { high: 4 + 46 * s, yaw: Math.atan2(guest.x - px, guest.z - pz) }); break; }
        continue; } const step = (to: number, high: number) => { const far = Math.min(d - to, CELL * (2 + Math.round(this.next() * 1.4))); const turn = (this.next() - 0.5) * 0.7; const a = Math.atan2(dx, dz) + turn; const [px, pz] = aside(x + Math.sin(a) * far, z + Math.cos(a) * far); if (!this.free(px, pz, mind)) return false; this.go(mind, t, px, pz, { high, yaw: Math.atan2(guest.x - px, guest.z - pz) }); return true; };
      if (guest.rest > 0.9 && t > mind.goes && d > goal + 6 && d < 60 + mind.curious * 150 && mind.curious > 0.42 && close < 7) { mind.goes = t + (step(goal, 5 + 50 * s) ? 0.55 + this.next() * 0.5 : 1.2); close += d < 52 ? 1 : 0; }
      else if (guest.speed > 4 && guest.speed < 60 && t > mind.goes && mind.curious > 0.8 && d > 44 && d < 150 && behind < 3) { behind += 1; mind.goes = t + (step(36, 5 + 56 * s) ? 0.5 + this.next() * 0.2 : 0.7); }
      else if (t < mind.plays) continue;
      else if (d < 64 + guest.room && guest.rest > 0.4) { const q = this.next(); if (q < 0.3) rig.wave(t); else if (q < 0.5) rig.nod(t, 2); else if (q < 0.7) rig.talk(t, t + 0.9 + this.next(), Math.floor(q * 1e5)); else if (q < 0.86) rig.laugh(t); else rig.ring(t); mind.plays = t + 2 + this.next() * 4.5; }
      else if (d < 330) { const q = this.next(); if (q < 0.42) { const a = this.next() * Math.PI * 2; const far = CELL * (1 + Math.floor(this.next() * 2)); const [px, pz] = [x + Math.sin(a) * far, z + Math.cos(a) * far]; if (Math.hypot(px - mind.home[0], pz - mind.home[1]) < 44 && this.free(px, pz, mind, 15)) this.go(mind, t, px, pz, { yaw: a }); } else if (q < 0.56) rig.ring(t); else if (q < 0.7) rig.wave(t); mind.plays = t + 4 + this.next() * 11; }
      else mind.plays = t + 6;
    }
  }
  /** Hands everybody to the painter as they are now. */
  give(bed: Flowerbed, t: number, still: boolean, shade: RGBA, shine: RGBA, seen: (x: number, y: number, z: number, r: number) => boolean) {
    const tidy = t > this.tidied; if (tidy) this.tidied = t + 2;
    for (const mind of this.minds) {
      const { rig, phase, see, push } = mind; if (t < mind.born) continue; const s = rig.s.end; if (!seen(rig.x.at(t), 170 * s, rig.z.at(t), 330 * s)) { if (tidy) rig.tidy(t); continue; } const part = mind.sees.now(t); const breath = still ? 0 : mind.asleep ? 0.4 : 1; const w = t * 1.85 + phase; const hop = rig.busy(t) && t < rig.until ? 0.25 : 1; const side = clamp(see[1].v * 0.012, -9, 9) * part; const press = clamp(Math.hypot(push[0].x, push[1].x) / 60, 0, 0.4);
      bed.add(rig.pose(t, { rx: (see[0].x - rig.rx.at(t)) * part * hop, ry: (see[1].x - rig.ry.at(t)) * part * hop, side: 1.3 * breath * Math.sin(w) + (see[1].x / 48) * 4.5 * part * hop + push[0].x, fore: 0.8 * breath * Math.sin(w * 0.7 + 2) + push[1].x, leaf: 2 * breath * Math.sin(w - 0.5) + side, shut: press }), mind.tint, shade, shine);
    }
  }
}
