/**
 * What those in the garden do to each other, and to its floor. Every click of
 * the mouse throws a card. Whoever holds its button over somebody comes nearer
 * to them, up to twice as near, and the card flies when they let go: the longer
 * they looked the straighter. A key of its own, or a button where there are no
 * keys, is for the rest: whoever only taps it strikes at who stands close; and
 * whoever holds it for four seconds, and then lets go, does what only they can
 * do: to whom they point at, or to whoever is nearest. Lubo takes hold of the
 * cubes of the floor as well. Every page works out the same from what is said:
 * a card flies on each of them, and only the one it hits says that it did.
 */
import { juggled, kept, LANDS, LETS_FLY, plays, ROPE, ROW, DECK, HEALED, type ActName } from './acts.ts';
import { flight, laid, STAYS as CARDS_STAY, Throws, turned, WIDE, type Cards, type Flight } from './cards.ts';
import type { Company, Guests } from './company.ts';
import { ANEW, ASTRAY, bends, CLOSE, COSTS, Duelist, FAN, FOCUS, FORGETS, LATE, later, nextAstray, over, REACH, RESTS, SLIPS, SOON, STRONG, STROKES, TUGS, type Kin } from './duel.ts';
import type { Eyes } from './eyes.ts';
import type { Flowerbed } from './flowers.ts';
import { DASH, RUN, type Walker, type Want } from './gait.ts';
import type { Hands } from './hands.ts';
import type { Line } from './hud.ts';
import type { Ground } from './cubes.ts';
import { add, around, between, clamp, dot, mix, noted, RAD, smooth, sub, times, unit, type V3 } from './math.ts';
import type { Meadow } from './meadow.ts';
import { CELL } from './plan.ts';
import { Land, STEP } from './land.ts';
import { lined, LOW, Raisings, TALL } from './raise.ts';
import type { Signs } from './signs.ts';
import { shortOf, type Blow, type Duel } from './state.ts';
import type { Town } from './towers.ts';

export const KINS = ['lubo', 'bordo', 'green', 'white'] as const satisfies readonly Kin[];
/** So long a key is held before it is no tap any more, and before what somebody holds is more than a card. */
const TAP = 0.24; const SHOWS = 0.1; const LONG = 4; /** So long a card waits for a hand that has just thrown one, and so many do. */ const LATER = 3; const WAIT = 4; /** So long somebody holds a card over one of the others until they are as near to them as they come; and so soon they are where they were when they let go. */ const NEARS = 4.5; const LEAVES = 0.35;
/** How far a card can be thrown at the most. */ const FURTHEST = 1200; /** How far away Lubo builds; how long he holds the floor before he does, if his hand stays where it is; and how long it takes until his wall is one block higher. */ const FAR = 330; const TAKES = 0.22; const GROWS = 0.2; /** So many cubes of the floor he goes over at once, at the most. */ const LONGEST = 120;
type Look = { across: V3; upward: V3; ahead: V3; eye: V3 };
/** Everything of this picture that it needs. */
export type Now = { t: number; dt: number; there: boolean; still: boolean; walker: Walker; who: number; hand: ReturnType<Hands['read']>; look: Look | null; company: Company | null; town: Town; meadow: Meadow; ground: Ground; signs: Signs; eyes: Eyes; /** Somebody turns towards a place for a while. */ faces: (to: () => readonly [number, number], until: number) => void; /** They turn once round themselves in the air. */ twirls: () => void };
type Task = { at: number; act: () => void; /** Whoever began it has to be there still. */ of: Walker | null }; /** Where his hand went over the floor since he took hold of it, and what was there before. */ type Stroke = { at: number; on: boolean; last: readonly [number, number] | null; cells: { c: number; r: number; at: number; had: number }[] };
/** Somebody that this page sees run where they are not. */
type Ghost = { id: string; walker: Walker; until: number; way: number };

export class Arena {
  readonly raised = new Raisings(); readonly throws = new Throws(); readonly duel = new Duelist(); private readonly guests: Guests | null; private readonly me: string; private readonly luck: () => number; private readonly make: (who: number, was: Walker) => Walker | null; readonly land: Land;
  private tasks: Task[] = []; /** Since when a card is held, whether something was thrown with it, and whether it is more than a card already. */ private arm: { at: number; used: boolean; full: boolean; /** How many seconds of it were seen. */ seen: number; /** It is held for what only they can do. */ own: boolean } | null = null; /** When they pulled at what holds them last. */ private pulled = -1e9; private free = 0; private bend = 1; /** Where a card goes as soon as the hand is free again. */ private flings: { id: string | null; at: V3; until: number }[] = []; /** Where they pointed last, while they held one. */ private points: readonly [number, number] | null = null; /** To whom they come nearer, and how much of it. */ private nears: { id: string; much: number; away: number } | null = null; /** At whom they look, how much, and for how long they did not. */ private looksAt: { id: string; much: number; away: number } | null = null;
  private stroke: Stroke | null = null; /** Whom the black book runs at. */ private charge: { id: string; until: number } | null = null; /** Where Ebysa goes on her rope, and from where. */ private ropes: { id: string; from: readonly [number, number]; t: number; high: number } | null = null; /** Somebody has a rope round this user. */ private caught = -1; /** Whom they step up to for a blow. */ private steps: { id: string; until: number } | null = null;
  private binds: { at: number; does: 'bound' | 'kneel' } | null = null; private healed: ActName | null = null; /** What they do now, and for how long: whoever gets up too early has nothing of it. */ private eases: ActName | null = null; private eased = 0; private falling = false; private overAt: number | null = null; private aloneAt: number | null = null; private safe = 0; private astray = 0; ghost: Ghost | null = null; private held: number | null = null;
  constructor(guests: Guests | null, luck: () => number, make: (who: number, was: Walker) => Walker | null, land = new Land()) { this.guests = guests; this.me = guests ? shortOf(guests.me) : ''; this.luck = luck; this.make = make; this.land = land; land.raised = this.raised; this.raised.carries = (c, r) => this.stood(c, r); this.raised.lends = (c, r, to) => this.lies(c, r, to); this.throws.ground = (x, z) => land.at(x, z); }

  /** How high the floor is for somebody there, and whether something small is in anything. */
  floor(town: Town, x: number, z: number, y: number): number { const on = town.floor(x, z, y, STEP); const ground = this.land.floor(x, z, y); return on > 0 ? Math.max(on, ground) : ground; }
  private solid(town: Town, p: V3): boolean { return this.land.inside(p[0], p[1], p[2]) || town.inside(p[0], p[1], p[2]); }
  get petals() { return this.duel.life; }
  /** Nobody else is left, and they are. */ get won(): boolean { return this.overAt !== null && !this.duel.lost; }
  /** Whether nothing else should come over them now. */
  get busy(): boolean { return this.arm !== null || this.charge !== null || this.stroke !== null || this.ropes !== null || this.binds !== null || this.duel.lost || this.caught > this.nowAt; }
  /** How often they have pulled at what holds them, or nothing. */
  get tries(): number | null { return this.held; }
  private later(at: number, act: () => void, of: Walker | null = null) { this.tasks.push({ at, act, of }); }

  /** What somebody presses, before they go anywhere. */
  presses(now: Now) {
    if (this.land.t !== now.t) this.land.begin(now.t, now.t, now.walker.x, now.walker.z); const { t, walker, hand, there } = now; const kin = KINS[now.who]; const holds = walker.held && !this.duel.lost && walker.acts !== 'lost'; const may = there && !walker.held && !this.duel.lost; const can = may && !walker.down && this.caught < t && !this.charge && !this.ropes;
    for (let i = 0; i < hand.pulls; i++) { if (holds) { if (t - this.pulled > SOON) walker.tries = 0; this.pulled = t; walker.tug(); now.eyes.jolt(0.35); if (walker.tries >= TUGS) this.loose(now); } else if (may) this.arm = { at: t, used: false, full: false, seen: 0, own: hand.own }; }
    if (!may) { this.arm = null; this.flings = []; } this.focuses(now, can); if (hand.aim) this.points = hand.aim;
    /* Every click is a card, however soon after the one before it. */ if (this.arm && now.look && !this.stroke?.on) for (const shot of hand.shots) { const { arm } = this; const aim = this.aims(now, ...shot); if (!(arm.own && arm.full && can && this.strongest(now, kin, aim.id))) this.flies(now, aim); arm.used = true; arm.at = t; arm.full = false; arm.seen = 0; }
    if (this.arm && !hand.card) { const { arm } = this; this.arm = null; if (arm.own && !arm.used && can && now.look) { const [x, y] = this.points ?? [innerWidth / 2, innerHeight / 2]; const id = now.company?.under(x, y) ?? null; if (!(arm.full && this.strongest(now, kin, id))) { if (t - arm.at < TAP && this.close(now)) this.strikes(now, kin); else this.flies(now, id || this.points ? this.aims(now, x, y) : this.before(now)); } } } if (!hand.card) this.points = null;
    this.flings = this.flings.filter((one) => t <= one.until); if (this.flings.length && can && t > this.free) { const { id, at } = this.flings.shift() as { id: string | null; at: V3 }; this.throw(now, kin, { id, at: (id && this.leads(now, id)) || at }); }
    const { arm } = this; walker.carries = (arm && t - arm.at > SHOWS) || this.flings.length ? (kin === 'lubo' ? 2 : 1) : 0; if (arm?.own && !arm.full && t - arm.at > arm.seen + 1) { arm.seen += 1; arm.full = arm.seen >= LONG; const { at } = walker.grip('S'); now.signs.burst(t, at[0], at[1], at[2], now.still ? 0 : arm.full ? 14 : 2 + arm.seen, arm.full ? 24 : 12, 0.7, 0.8); }
    this.grips(now, kin, can);
  }
  /** Whoever looks at one of the others while they aim sees them clearer and clearer. A slip is nothing; somebody else is somebody else. */
  private focuses(now: Now, can: boolean) { const { dt, hand, company } = now; const on = can && hand.aim ? company?.under(...hand.aim) ?? null : null; this.comesNear(now, on); let one = this.looksAt; if (on && one?.id !== on) one = this.looksAt = { id: on, much: 0, away: 0 }; if (!one) return; if (on) { one.much = Math.min(1, one.much + dt / FOCUS); one.away = 0; return; } one.away += dt; if (one.away > SLIPS) one.much -= dt / FORGETS; if (one.much <= 0 || !company?.one(one.id)) this.looksAt = null; }
  /** One more goes there, as soon as the hand is free. Whoever lies there gets up for it. */
  private flies({ t, walker }: Now, aim: { id: string | null; at: V3 }) { if (this.flings.length < WAIT) this.flings.push({ ...aim, until: t + LATER }); if (walker.down) walker.stop(); }
  /** Where a card goes that nobody aims: to whoever stands before them, or straight on. */
  private before(now: Now): { id: string | null; at: V3 } { const { look, company, walker } = now; const [ax, , az] = (look as Look).ahead; const l = Math.hypot(ax, az) || 1; let best: string | null = null; let least = 420; for (const one of company?.list ?? []) { const w = one.walker; if (!w || one.state.duel?.life === 0) continue; const [dx, dz] = [w.x - walker.x, w.z - walker.z]; const far = Math.hypot(dx, dz); if (far < least && (dx * ax + dz * az) / l > 0.87 * far) { best = one.id; least = far; } } const to = best && this.leads(now, best); if (to) return { id: best, at: to }; const [x, y, z] = walker.heart; return { id: null, at: [x + (ax / l) * 170, y - 14, z + (az / l) * 170] }; }
  /** Whoever holds a card over somebody comes nearer to them, more and more; and goes back as soon as it is gone. */
  private comesNear({ t, dt, hand }: Now, on: string | null) { const holds = this.arm !== null && hand.card; let one = this.nears; if (holds && on && one?.id !== on && (!one || one.away > SLIPS)) one = this.nears = { id: on, much: one?.much ?? 0, away: 0 }; if (!one) return; if (holds && on === one.id) { one.away = 0; if (t > this.free) one.much = Math.min(1, one.much + dt / NEARS); return; } one.away += dt; if (!holds || one.away > SLIPS) one.much -= dt / (holds ? 1.2 : LEAVES); if (one.much <= 0) this.nears = null; }
  /** To whom they come nearer now, and how much, up to one. */
  get nearer(): { readonly id: string; readonly much: number } | null { return this.nears; }
  /** At whom they look now, and how much, up to one. */
  get focus(): { readonly id: string; readonly much: number } | null { return this.looksAt; }
  /** Where somebody will be when a card comes to them. */
  private leads({ company, walker }: Now, id: string): V3 | null { const one = company?.one(id); const seen = one && (this.ghost?.id === id ? this.ghost.walker : one.walker); if (!seen) return null; const at = seen.heart; const far = Math.hypot(at[0] - walker.x, at[2] - walker.z); const lead = (far / 235) * 0.75 * (seen.speed > 6 ? seen.speed : 0); return [at[0] + Math.sin(seen.yaw) * lead, at[1], at[2] + Math.cos(seen.yaw) * lead]; }
  /** Where somebody aims: at one of the others, at something, or at the floor. */
  private aims(now: Now, x: number, y: number): { id: string | null; at: V3 } {
    const { look, company, town, walker } = now; const id = company?.under(x, y) ?? null; const goes = id && this.leads(now, id); if (goes) return { id, at: goes };
    const way = this.ray(look as Look, x, y); const { eye } = look as Look; const most = 420; const ground = this.land.seen(eye, way, most); for (let far = 20; far < (ground?.far ?? most); far += 3) { const p = add(eye, times(way, far)); if (Math.hypot(p[0] - walker.x, p[2] - walker.z) > 14 && town.inside(p[0], p[1], p[2])) return { id: null, at: p }; } return { id: null, at: add(eye, times(way, ground?.far ?? most)) };
  }
  private ray({ across, upward, ahead }: Look, x: number, y: number): V3 { const [u, v] = [(x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2]; return unit([0, 1, 2].map((i) => ahead[i] + across[i] * u + upward[i] * v) as unknown as V3); }
  private toward(now: Now, at: V3) { const { walker, t } = now; if (walker.speed < 8) now.faces(() => [at[0], at[2]], t + 0.7); }

  /** A card, or Lubo's two. It leaves the hand a moment later, and where the hand is then. */
  private throw(now: Now, kin: Kin, { id, at }: { id: string | null; at: V3 }) {
    const { t, walker } = now; const two = kin === 'lubo'; this.free = t + (two ? 0.72 : 0.42); walker.do(two ? 'twin' : 'throw'); this.toward(now, at); if (walker.air) now.twirls(); this.bend = -this.bend; const one = this.looksAt; const bend = this.bend * bends(this.luck(), one && (id ?? one.id) === one.id ? one.much : 0); this.looksAt = null; /* The next one is aimed anew. */
    const goes = (hand: 'S' | 'B', late: number, bend_: number) => this.later(t + late, () => { if (this.duel.lost) return; const from = walker.grip(hand).at; const when = t + late; const n = this.duel.say(when, 'card', null, from, at, bend_); this.throws.add(flight(this.me, n, from, at, bend_, when)); }, walker); goes('S', LETS_FLY[0], bend); if (!two) return; goes('B', LETS_FLY[1], -bend); if (this.duel.moved()) this.seizes(now, 1.1);
  }
  /** The floor wants something back: vines come out of it and take hold of him. */
  private seizes({ walker }: Now, late: number) { const t = this.nowAt; const tries = (at: number) => this.later(at, () => { if (this.duel.lost || walker !== this.own) return; if (walker.air || walker.down || walker.held) { tries(at + 0.2); return; } this.stroke = null; this.arm = null; this.bind('bound', at); }); tries(t + late); }
  private bind(does: 'bound' | 'kneel', t: number) { const { own } = this; if (!own) return; own.do(does); if (own.acts === does) this.binds = { at: t, does }; }
  private own: Walker | null = null; private nowAt = 0;
  private loose({ walker, signs, t, still }: Now) { walker.stop(); this.binds = null; const [x, y, z] = walker.heart; signs.burst(t, x, y - 14, z, still ? 0 : 12, 34, 0.7, 0.9); }

  /** Who stands close enough to be struck. */
  private close({ company, walker }: Now): string | null { let best: string | null = null; let least = REACH; for (const one of company?.list ?? []) { const w = one.walker; if (!w || one.state.duel?.life === 0) continue; const far = Math.hypot(w.x - walker.x, w.z - walker.z, Math.max(0, Math.abs(w.y - walker.y) - 16)); if (far < least) { least = far; best = one.id; } } return best; }
  private strikes(now: Now, kin: Kin) {
    const { t, walker, company } = now; if (t < this.free) return; const does = CLOSE[kin]; const id = this.close(now); this.free = t + (does === 'fist' ? 1.45 : does === 'pen' ? 0.85 : 0.6); walker.do(does); const target = id ? company?.one(id)?.walker : null; if (target) now.faces(() => [target.x, target.z], t + 0.9); const from = walker.heart; this.duel.say(t, does, id, from, target?.heart ?? from);
    if (target && id) { this.steps = { id, until: t + (does === 'fist' ? 0.5 : 0.24) }; this.later(t + LANDS[does], () => this.sparks(now, target.heart, does === 'fist' ? 14 : 7)); if (does === 'fist' && this.duel.moved(2)) this.seizes(now, 1.5); }
  }
  private sparks({ signs, still }: Now, [x, y, z]: V3, many: number) { signs.burst(this.nowAt, x, y, z, still ? 0 : many, 34, 0.6, 1); }
  /** The same to whom they mean, or else to the nearest it can be done to: nobody has to look at them for it. */
  private strongest(now: Now, kin: Kin, meant: string | null): boolean { const { company, walker } = now; const far = ({ x, z }: Walker) => Math.hypot(x - walker.x, z - walker.z); const all = (company?.list ?? []).flatMap((one) => (one.walker && one.state.duel?.life !== 0 ? [{ id: one.id, far: one.id === meant ? -1 : far(one.walker) }] : [])).sort((a, b) => a.far - b.far); return all.some(({ id }) => this.strong(now, kin, id)); }
  /** What only one of them can do, to somebody who is near enough for it. False when it cannot be done now. */
  private strong(now: Now, kin: Kin, id: string): boolean {
    const { t, walker, company } = now; const target = company?.one(id)?.walker; if (!target) return false; const far = Math.hypot(target.x - walker.x, target.z - walker.z);
    if (kin === 'bordo') { if (far < STRONG.rope[0] || far > STRONG.rope[1] || !this.duel.ropeFree(t) || walker.air) return false; this.duel.roped(t); walker.do('rope'); walker.roped = () => target.heart; this.ropes = { id, from: [walker.x, walker.z], t, high: walker.y }; this.duel.say(t, 'rope', id, walker.heart, target.heart); now.faces(() => [target.x, target.z], t + ROPE.back); this.later(t + ROPE.kicks, () => { this.sparks(now, target.heart, 16); now.eyes.jolt(0.8); }); this.free = t + 2; return true; }
    if (kin === 'green') { if (far > STRONG.fan) return false; this.free = t + 0.95; now.faces(() => [target.x, target.z], t + 1); FAN.forEach((aside, i) => this.later(t + i * 0.13, () => { walker.do('throw'); this.later(this.nowAt + LETS_FLY[0], () => { const from = walker.grip('S').at; const to = sub(target.heart, from); const a = aside * RAD; const at: V3 = [from[0] + to[0] * Math.cos(a) + to[2] * Math.sin(a), from[1] + to[1], from[2] - to[0] * Math.sin(a) + to[2] * Math.cos(a)]; const bend = aside ? Math.sign(aside) * 0.5 : 0.25; const n = this.duel.say(this.nowAt, 'card', null, from, at, bend); this.throws.add(flight(this.me, n, from, at, bend, this.nowAt)); }, walker); }, walker)); return true; }
    if (kin === 'white') { if (far > STRONG.claw) return false; this.charge = { id, until: t + 3 }; this.free = t + 2.6; return true; } return false;
  }

  /** Which cube of the floor is there, where somebody points, if he can reach it. What he has built hides nothing from him. */
  finds({ look, walker, town }: Now, x: number, y: number): [number, number] | null { if (!look) return null; const seen = this.land.seen(look.eye, this.ray(look, x, y), 900, true); /* On what hangs in the air he builds nothing. */ if (!seen || seen.hangs) return null; const at: [number, number] = [seen.c, seen.r]; const [px, pz] = [(at[0] + 0.5) * CELL, (at[1] + 0.5) * CELL]; return Math.hypot(px - walker.x, pz - walker.z) > FAR || town.taken(px, pz) ? null : at; }
  /** Lubo and the floor: wherever his hand goes over it a wall gets up, and as long as he holds it, it grows. He does not have to go there: the cubes come when he calls them. */
  private grips(now: Now, kin: Kin, can: boolean) {
    const { t, walker, hand } = now; if (kin !== 'lubo' || !can || this.arm || !hand.grip) { if (this.stroke) { const { on } = this.stroke; this.stroke = null; if (walker.acts === 'lift') walker.stop(); if (on && can && this.duel.moved()) this.seizes(now, 0.7); } return; }
    const one = (this.stroke ??= { at: t, on: false, last: null, cells: [] }); for (const [x, y] of hand.trail.length ? hand.trail : one.cells.length ? [] : [hand.grip]) { const at = this.finds(now, x, y); /* Where his hand goes out of his reach and comes back the wall goes on, and has no gap there. */ if (!at) continue; for (const [c, r] of lined(one.last ?? at, at)) if (one.cells.length < LONGEST && !one.cells.some((had) => had.c === c && had.r === r) && !now.town.taken((c + 0.5) * CELL, (r + 0.5) * CELL)) one.cells.push({ c, r, at: t, had: this.raised.many(c, r) }); one.last = at; }
    if (!one.on && (one.cells.length > 1 || t - one.at > TAKES)) { one.on = true; for (const cell of one.cells) cell.at = t; } if (!one.on || !one.cells.length) return; for (const { c, r, at, had } of one.cells) this.raised.draw(t, c, r, Math.min(TALL, Math.max(LOW, had + 1) + Math.floor((t - at) / GROWS)) * CELL);
    const end = one.cells[one.cells.length - 1]; now.faces(() => [(end.c + 0.5) * CELL, (end.r + 0.5) * CELL], t + 0.4); if (walker.speed < 6 && !walker.air && !walker.acts) walker.do('lift'); else if (walker.speed > 14 && walker.acts === 'lift') walker.stop();
  }
  /** Whether somebody or a flower stands on a cube, so that it has to come up with them; and whether one lies there that can be taken away. */
  private stood(c: number, r: number): boolean { const { last } = this; if (!last) return false; const [x, z] = [(c + 0.5) * CELL, (r + 0.5) * CELL]; const on = (one: Walker | null) => !!one && Math.abs(one.x - x) < 6 && Math.abs(one.z - z) < 6; return on(last.walker) || (last.company?.list ?? []).some((one) => on(one.walker)) || last.meadow.stands(x, z, 4); }
  private lies(c: number, r: number, to: readonly [number, number]): boolean { const { last } = this; if (!last) return true; const [x, z] = [(c + 0.5) * CELL, (r + 0.5) * CELL]; return Math.abs(this.land.low(c, r) - this.land.low(...to)) < 3 && !last.meadow.stands(x, z, 6) && !last.town.taken(x, z) && this.land.whole(c, r); }

  /** Where they would like to go now, if that is not up to who plays. */
  wants(now: Now, asked: Want): Want | null {
    const { walker, t, company } = now;
    if (this.caught > t) return { x: 0, z: 0, face: asked.face };
    if (this.charge) { const one = company?.one(this.charge.id)?.walker; if (!one || t > this.charge.until || walker.held || walker.down) { this.charge = null; return null; } const [dx, dz] = [one.x - walker.x, one.z - walker.z]; const far = Math.hypot(dx, dz) || 1; if (far > 27) return { x: (dx / far) * DASH, z: (dz / far) * DASH, leap: !walker.air && this.land.hit(walker.x + (dx / far) * 16, walker.z + (dz / far) * 16, walker.y, 8) !== null }; const { id } = this.charge; this.charge = null; walker.speed = 0; walker.do('claw'); this.duel.say(t, 'claw', id, walker.heart, one.heart); for (const at of LANDS.claw) this.later(t + at, () => this.sparks(this.last ?? now, one.heart, 5)); this.later(t + 1.42, () => { if (!this.duel.lost && walker === this.own) this.kneels(t + 1.42); }); return { x: 0, z: 0, face: Math.atan2(dx, dz) }; }
    if (this.steps) { const one = company?.one(this.steps.id)?.walker; if (!one || t > this.steps.until) this.steps = null; else { const [dx, dz] = [one.x - walker.x, one.z - walker.z]; const far = Math.hypot(dx, dz) || 1; if (far > 24) return { x: (dx / far) * RUN, z: (dz / far) * RUN }; } }
    return null;
  }
  private kneels(t: number) { const tries = (at: number) => { const { own } = this; if (!own || this.duel.lost) return; if (own.air || own.down || own.held) { this.later(at + 0.15, () => tries(at + 0.15)); return; } this.bind('kneel', at); }; tries(t); }

  /** Somebody was hit, and it is this user. */
  private takes(now: Now, petals: number) {
    if (now.t < this.safe || this.duel.lost) return; const { walker, t, eyes } = now; const came = this.duel.hurt(petals, KINS[now.who]); if (!came) return; eyes.jolt(petals >= 4 ? 1.1 : 0.6); this.sparks(now, walker.heart, petals >= 4 ? 13 : 6);
    if (came === 'lost') { this.falling = true; this.arm = null; this.charge = null; this.stroke = null; this.binds = null; this.overAt = null; return; } if (came === 'kneels' && !walker.held) { this.arm = null; this.charge = null; this.kneels(t); return; } if (!walker.held && !walker.down) walker.do('hit');
  }
  private hears(now: Now, one: NonNullable<ReturnType<Company['one']>>, blow: Blow) {
    const { t, walker, company } = now; const { kind, ago } = blow; const began = t - ago; if (kind === 'card') { /* Nobody throws further than they can see. */ if (Math.hypot(blow.at[0] - blow.from[0], blow.at[1] - blow.from[1], blow.at[2] - blow.from[2]) <= FURTHEST) this.throws.add(flight(one.short, blow.n, blow.from, blow.at, blow.bend, began)); return; } const mine = blow.to === this.me && this.me !== ''; const target = () => (mine ? walker : blow.to ? company?.one(blow.to)?.walker ?? null : null);
    const near = () => { const [w, own] = [one.walker, this.own ?? walker]; return !!w && Math.hypot(w.x - own.x, w.z - own.z) < REACH + LATE && Math.abs(w.y - own.y) < 34; };
    if (kind === 'rope') { const w = one.walker; if (w) { if (w.acts !== 'rope') w.do('rope', ago); w.roped = () => target()?.heart ?? blow.at; } if (mine) { this.caught = Math.max(this.caught, began + ROPE.kicks); this.later(began + ROPE.kicks, () => { this.takes(this.last ?? now, COSTS.rope); const from = one.walker; if (from && !walker.held && !walker.down) { const [dx, dz] = [walker.x - from.x, walker.z - from.z]; const l = Math.hypot(dx, dz) || 1; walker.x += (dx / l) * 4; walker.z += (dz / l) * 4; } }); } else this.later(began + ROPE.kicks, () => { const w_ = target(); if (w_) this.sparks(now, w_.heart, 14); }); return; }
    const times_ = kind === 'claw' ? LANDS.claw : [LANDS[kind]]; for (const at of times_) if (at - ago > -0.6) this.later(began + at, () => { const w = target(); if (!w) return; if (mine) { if (near()) this.takes(this.last ?? now, COSTS[kind]); } else this.sparks(now, w.heart, kind === 'fist' ? 12 : 5); });
  }

  /** Everything goes on, after everybody has moved. */
  step(now: Now) {
    const { t, dt, walker, company, town, signs, still, ground } = now; this.own = walker; this.nowAt = t; this.last = now; const kin = KINS[now.who];
    for (const one of company?.list ?? []) { const { duel } = one.state; if (duel) { for (const blow of one.blows()) this.hears(now, one, blow); for (const { c, r, high, ago } of duel.raised) this.raised.draw(t, c, r, high, one.short, ago); if (later(duel.round, this.duel.round)) this.renews(now, duel.round); } }
    if (this.tasks.length) { const due = this.tasks.filter((one) => t >= one.at); this.tasks = this.tasks.filter((one) => t < one.at); for (const one of due) if (!one.of || one.of === this.own) one.act(); }
    this.raised.step(t, dt); let heard = 0; for (const { c, r, first } of this.raised.fresh) { const [x, z] = [(c + 0.5) * CELL, (r + 0.5) * CELL]; const near = Math.hypot(x - walker.x, z - walker.z) < 90; if (first) ground.cubes.over(this.land.spreads(x, z, this.land.low(c, r), 1.6), t, 1.6); if (!still && (first || (heard < 4 && near))) { heard += 1; signs.burst(t, x, this.land.at(x, z) + 0.5, z, first ? 4 : 2, 15, 0.5, 0.6); } if (near && first) now.eyes.jolt(0.16); } this.raised.fresh = [];
    // On her rope Ebysa goes where it leads, and leaps back from there.
    if (this.ropes) { const { id, from, t: began, high } = this.ropes; const one = company?.one(id)?.walker; const u = t - began; if (!one || walker.acts !== 'rope') { this.ropes = null; walker.roped = null; } else { const [dx, dz] = [from[0] - one.x, from[1] - one.z]; const far = Math.hypot(dx, dz) || 1; const [nx, nz] = [dx / far, dz / far]; const to = u < ROPE.kicks ? mix(far, 19, smooth(ROPE.holds, ROPE.pulls, u)) : mix(19, 50, smooth(ROPE.kicks, ROPE.back - 0.1, u)); if (u > ROPE.holds) { walker.x = one.x + nx * to; walker.z = one.z + nz * to; walker.y = Math.max(walker.base, mix(high, one.y, smooth(ROPE.holds, ROPE.pulls, u) * smooth(ROPE.back, ROPE.kicks, u))); } walker.yaw = around(walker.yaw + around(Math.atan2(-nx, -nz) - walker.yaw) * Math.min(1, dt * 14)); } }
    // Whoever stops pulling begins anew; and whoever fell from the last blow sits down as soon as they are on the floor.
    if (this.binds && (!walker.held || walker.acts !== this.binds.does)) this.binds = null; if (this.binds && walker.tries && walker.tries < TUGS && t - this.pulled > SOON) walker.tries = 0; this.held = this.binds && walker.held ? walker.tries : null; if (this.falling && !walker.air) { this.falling = false; walker.falls(); } if (this.duel.lost && !this.falling && !walker.air && walker.acts !== 'lost') walker.falls();
    // Flowers do them good.
    const does = walker.acts; if (does !== this.eases) { this.eases = does; this.eased = 0; } this.eased += dt; if (!does || !(does in HEALED)) this.healed = null; else if (this.healed !== does && this.eased > HEALED[does as keyof typeof HEALED]) { this.healed = does; if (this.duel.heal(does === 'lie' ? RESTS : STROKES)) { const [x, y, z] = walker.heart; signs.pop('heart', t); signs.burst(t, x, y, z, still ? 0 : 10, 18, 1.1, 0.8); } }
    this.throws.step(t, (p) => this.solid(town, p), (one, a, b) => this.meets(now, one, a, b), (p) => { const [on] = this.land.spreads(p[0], p[2], p[1], 0.5); if (on && Math.abs(p[1] - on.high) < 4) ground.cubes.step(p[0], p[2], t, 0.9, on.up); signs.burst(t, p[0], p[1] + 0.6, p[2], still ? 0 : 5, 16, 0.6, 0.6); });
    // When only one is left the game is over, and after a while everybody begins anew.
    const lives = [...(company?.list ?? [])].flatMap((one) => (one.state.duel ? [one.state.duel.life] : [])); if (over([this.duel.life, ...lives])) { this.overAt ??= t; if (t - this.overAt > ANEW) this.renews(now, Math.max(this.duel.round, ...(company?.list ?? []).map((one) => one.state.duel?.round ?? 0)) + 1); } else this.overAt = null; if (!lives.length && this.duel.life < 40) { this.aloneAt ??= t; if (t - this.aloneAt > 6) this.renews(now, this.duel.round); } else this.aloneAt = null;
    this.sees(now, kin);
  }
  private last: Now | null = null;
  private renews({ walker, t, signs, still }: Now, round: number) { const was = this.duel.lost; this.duel.anew(round); this.overAt = null; this.aloneAt = null; this.falling = false; this.safe = t + 1.5; this.binds = null; if (was || walker.held) walker.stop(); if (was) { const [x, y, z] = walker.heart; signs.burst(t, x, y, z, still ? 0 : 16, 40, 0.9, 1.1); signs.pop('sparkle', t); } }
  /** Whether a card has found somebody. */
  private meets(now: Now, one: Flight, a: V3, b: V3): boolean {
    const { t, walker, company } = now; const through = (w: Walker): V3 | null => { const lies = w.lies[2]; const [cx, cz] = lies > 0.2 ? [w.lies[0], w.lies[1]] : [w.x, w.z]; const d = sub(b, a); const k = clamp(((cx - a[0]) * d[0] + (cz - a[2]) * d[2]) / (d[0] * d[0] + d[2] * d[2] || 1)); const p = add(a, times(d, k)); const high = w.build.top * (1 - 0.62 * lies) + 1; return Math.hypot(p[0] - cx, p[2] - cz) < 8 + 6 * lies && p[1] > w.y + 1 && p[1] < w.y + high ? p : null; };
    if (one.of !== this.me && !this.duel.lost && now.there) { const p = through(walker); if (p) { const way = sub(b, a); const { x, y, behind } = walker.struck(p, way); this.duel.sticks(t, { x, y, behind, turn: one.n * 1.7 }); this.takes(now, COSTS.card); return true; } }
    for (const other of company?.list ?? []) { const w = other.walker; if (!w || other.short === one.of || other.state.duel?.life === 0) continue; const p = through(w); if (p) { this.sparks(now, p, 6); return true; } } return false;
  }

  /** Two of them do not see everything as it is: from afar Stella sees nothing but points, which is up to who paints the world, and Ebysa sees somebody run where nobody does. */
  private sees(now: Now, kin: Kin) {
    const { t, dt, company, walker, look, town } = now; const others = company?.list.filter((one) => one.walker) ?? [];
    const { ghost } = this; if (ghost) { const real = company?.one(ghost.id); if (t > ghost.until || !real?.walker || kin !== 'bordo') { if (real) real.double = null; this.ghost = null; this.astray = t + nextAstray(this.luck()); if (!now.still) this.sparks(now, ghost.walker.heart, 8); } else { const { walker: w } = ghost; const goes = ghost.way + 0.35 * Math.sin(t * 1.3); w.base = this.floor(town, w.x, w.z, w.y); w.step(dt, { x: Math.sin(goes) * RUN, z: Math.cos(goes) * RUN }); const wall = town.hit(w.x, w.z, w.y, 9) ?? this.land.hit(w.x, w.z, w.y, 8); if (wall) { w.x = wall.x; w.z = wall.z; ghost.way += 1.2 * dt * 60 * 0.05; } } return; }
    if (kin !== 'bordo' || !others.length) { this.astray = t + 8; return; } if (!this.astray) this.astray = t + 8; if (t < this.astray || !look) return;
    // Whomever she looks at.
    let best: (typeof others)[number] | null = null; let most = 0.82; for (const one of others) { const w = one.walker as Walker; const to = unit(sub(w.heart, look.eye)); const k = to[0] * look.ahead[0] + to[1] * look.ahead[1] + to[2] * look.ahead[2]; if (k > most && one.far < 420 && one.state.duel?.life !== 0 && !w.down && !w.held) { most = k; best = one; } } if (!best?.walker) { this.astray = t + 1.5; return; }
    const made = this.make(best.who, best.walker); if (!made) return; const goes = best.walker.speed > 6 ? best.walker.yaw : Math.atan2(best.walker.x - walker.x, best.walker.z - walker.z); this.ghost = { id: best.id, walker: made, until: t + ASTRAY, way: goes + (this.luck() < 0.5 ? 1 : -1) * (1.1 + 1.3 * this.luck()) }; best.double = made;
  }
  /** Somebody else walks on for this user: nothing of what was begun stays. */
  another() { this.arm = null; this.flings = []; this.nears = null; this.looksAt = null; this.charge = null; this.stroke = null; this.ropes = null; this.binds = null; this.healed = null; }

  /** What is told to the others. */
  told(t: number, walker: Walker): Duel { return this.duel.told(t, walker.carries, walker.held ? walker.tries : 0, this.raised.told(t)); }
  lines(company: Company | null): Line[] { if (!company || !this.guests) return []; const { guests } = this; return [{ id: guests.me, name: guests.nameOf(guests.me), life: this.duel.life, own: true }, ...company.list.map((one) => ({ id: one.id, name: guests.nameOf(one.id), life: one.state.duel?.life ?? null, own: false }))]; }

  /** Hands everything to the painters: the cards, and the vines that hold somebody. */
  give(cards: Cards, bed: Flowerbed, t: number, walker: Walker, bare: boolean, company: Company | null) {
    cards.begin(); this.throws.give(cards, t); if (!bare) holds(cards, walker, (this.arm?.own && this.arm.full) ?? false, 1); stuckIn(cards, walker, this.duel.stuck.map((one) => ({ ...one, ago: t - one.t }))); vines(bed, walker);
    for (const one of company?.list ?? []) { const w = one.seen; if (!w || one.far > 620) continue; holds(cards, w, false, one.who + 2); const { duel } = one.state; if (duel) stuckIn(cards, w, duel.stuck.map((card) => ({ ...card, ago: card.ago + t - one.came }))); vines(bed, w); }
  }
}
/** The cards that are in somebody's hands, and those that lie before them. */
function holds(cards: Cards, w: Walker, full: boolean, seed: number) {
  const { acts, since } = w; const out_ = WIDE * 0.42; const one = (hand: 'S' | 'B', n: number, fan = 0) => { const { at, way, out } = w.grip(hand); const side = unit([way[1] * out[2] - way[2] * out[1], way[2] * out[0] - way[0] * out[2], way[0] * out[1] - way[1] * out[0]]); cards.add(turned(add(at, add(times(way, out_), times(out, 0.7 + fan * 0.12))), side, way, fan * 0.24), n); };
  if (w.deck) tricks(cards, w, seed); if (acts === 'cards' || acts === 'lost') return;
  if (!w.carries) return; const flown = (i: number) => (acts === 'throw' && !i) || acts === 'twin' ? since > LETS_FLY[i] && since < LETS_FLY[i] + 0.3 : false; const face = Math.floor(noted(Math.floor(w.deeds / 2), seed, 7) * 12); if (!flown(0)) { if (full && w.carries < 2) for (let i = 0; i < 4; i++) one('S', face + i, i - 1.5); else one('S', face); } if (w.carries > 1 && !flown(1)) one('B', face + 5);
}
/** A card somewhere: its middle, and which ways its side and its upper edge are. */
type Lies = { at: V3; side: V3; up: V3 };
/** How far one is turned after another in a fan, in degrees; how thick each is with a little air; how far its middle is from the hand that has it; and how far it leans to whoever holds it, so that they see what is on it. */
const FANS = 7.2; const THICK = 0.1; const HANDLE = 2.3; const TIPS = 24 * RAD;
/** From one place to another, on the way over a third one if there is one. */
const goes = (a: Lies, b: Lies, u: number, over_: V3 = between(a.at, b.at, 0.5)): Lies => { if (u <= 0) return a; if (u >= 1) return b; const v = 1 - u; return { at: [0, 1, 2].map((k) => v * v * a.at[k] + 2 * u * v * over_[k] + u * u * b.at[k]) as unknown as V3, side: unit(between(a.side, b.side, u)), up: unit(between(a.up, b.up, u)) }; };
/**
 * The cards of whoever plays with them. Each is somewhere at every moment, in
 * the book, in a hand, in the air or on the floor, and goes from one to the
 * other: none is suddenly there, and none is suddenly gone.
 */
function tricks(cards: Cards, w: Walker, seed: number) {
  const { deck } = w; if (!deck || deck.away >= 1) return; const play = deck.sits ? plays(deck.at) : null; const { out, held } = play ?? kept(deck.at); if (out <= 0) return; const { at } = juggled(play ? (play.trick ?? 0) : deck.at); const fan = play?.fan ?? 0;
  const { side, up, out: ahead } = w.cover(0.5, 0.5, 0); const tall = add(times(up, Math.cos(TIPS)), times(ahead, Math.sin(TIPS))); const before = add(times(ahead, Math.cos(TIPS)), times(up, -Math.sin(TIPS))); const hands = { S: w.grip('S').at, B: w.grip('B').at }; const wide = Math.hypot(...sub(hands.S, hands.B)); const [s, c] = [Math.sin(w.yaw), Math.cos(w.yaw)];
  const inHand = (hand: 'S' | 'B', a: number, off: number): Lies => { const high = add(times(tall, Math.cos(a)), times(side, -Math.sin(a))); return { at: add(hands[hand], add(times(high, HANDLE), times(before, off))), side: add(times(side, Math.cos(a)), times(tall, Math.sin(a))), up: high }; };
  const taken = Array.from({ length: ROW }, (_, i) => { if (!play) return 0; const [drawn, , , joined] = play.row(i); return drawn * (1 - joined); }); const left = DECK - taken.reduce((all, one) => all + one, 0);
  for (let i = 0; i < DECK; i++) {
    const inBook = w.cover(0.76, 0.6, -0.9 - i * 0.04); const here = i - taken.slice(0, i).reduce((all, one) => all + one, 0); const off = (DECK - 1 - i) * THICK - 0.9; let one = inHand('B', 0.1 + fan * FANS * RAD * (here - (left - 1) / 2), off); if (held < 1) one = goes(inHand('S', -0.06, off), one, held); if (out < 1) one = goes(inBook, one, out);
    if (play && i < ROW) {
      const [drawn, down, rises, joined] = play.row(i); if (drawn > 0 && joined < 1) {
        const had = inHand('S', -0.16, i * THICK - 0.4); let lies = goes(one, had, drawn);
        if (down > 0) { const turn = w.yaw + (noted(i, seed, 3) - 0.5) * 0.34; const [x, z] = [(i - (ROW - 1) / 2) * (WIDE + 0.9), 17]; const far = 1 - (1 - down) ** 2; const spin = turn - 1.5 * (1 - far); const flat: Lies = { at: [w.x + x * c + z * s, w.y + 0.16, w.z - x * s + z * c], side: [Math.cos(spin), 0, -Math.sin(spin)], up: [Math.sin(spin), 0, Math.cos(spin)] }; const u = smooth(0, 0.62, down); const { side: a, up: b } = goes(lies, flat, u); const [px, , pz] = between(lies.at, flat.at, mix(down * down, far, down)); lies = { at: [px, mix(lies.at[1], flat.at[1], smooth(0, 0.7, down) ** 1.4), pz], side: a, up: b }; }
        if (rises > 0) lies = goes(lies, had, smooth(0, 1, rises), add(between(lies.at, had.at, 0.4), [0, 3.4, 0])); one = goes(lies, one, joined);
      }
    }
    const flies = at(i); if (flies > 0) { const u = mix(flies, smooth(0, 1, flies), 0.5); const there = inHand('S', -0.1, i * THICK - 0.9); if (u >= 1) one = there; else { const { at: p } = goes(one, there, u, add(between(one.at, there.at, 0.5), add(times(up, 1.5 + wide * 0.32), times(ahead, 3)))); const a = 0.8 * Math.sin(2 * Math.PI * u); one = { at: p, side: add(times(side, Math.cos(a)), times(tall, Math.sin(a))), up: add(times(tall, Math.cos(a)), times(side, -Math.sin(a))) }; } }
    if (deck.away > 0) one = goes(one, inBook, smooth(0, 1, deck.away), w.cover(1.3, 0.6, 0).at); const level = unit(sub(one.up, times(one.side, dot(one.up, one.side)))); cards.add(laid(one.at, one.side, level), seed + i);
  }
}
/** Those in their cover: the edge is in it, and one sees the rest. */
function stuckIn(cards: Cards, w: Walker, all: readonly { x: number; y: number; turn: number; behind: boolean; ago: number }[]) { for (const { x, y, turn, behind, ago } of all) { if (ago > CARDS_STAY) continue; const { at, side, up, out } = w.cover(x, y, 1, behind); const across = unit(add(times(side, Math.cos(turn)), times(up, Math.sin(turn)))); const tilt = unit(add(out, times(across, 0.85))); const level = unit(sub(across, times(tilt, across[0] * tilt[0] + across[1] * tilt[1] + across[2] * tilt[2]))); cards.add(turned(at, level, tilt, 0.5), Math.round(turn * 10), smooth(0, 0.6, CARDS_STAY - ago) * mix(1.25, 1, smooth(0, 0.14, ago))); } }
/** Vines come out of the floor behind somebody, wind round their arms and draw them back, and round their legs. */
function vines(bed: Flowerbed, w: Walker) {
  if (w.acts !== 'bound') return; const grown = smooth(0, 0.6, w.since) * (1 - w.freed); if (grown < 0.02) return; const [s, c] = [Math.sin(w.yaw), Math.cos(w.yaw)]; const to = (x: number, z: number, y = -0.6): V3 => [w.x + x * c + z * s, w.y + y, w.z - x * s + z * c];
  const wind = (line: readonly V3[], from: number, till: number, round: number, r: number, turn: number): V3[] => Array.from({ length: round * 5 + 1 }, (_, i) => { const u = i / (round * 5); const x = mix(from, till, u) * (line.length - 1); const k = Math.min(line.length - 2, Math.floor(x)); const p = add(line[k], times(sub(line[k + 1], line[k]), x - k)); const way = unit(sub(line[k + 1], line[k])); const a = turn + u * round * Math.PI * 2; const one = unit([way[2], 0, -way[0] + 1e-5]); const two: V3 = [way[1] * one[2] - way[2] * one[1], way[2] * one[0] - way[0] * one[2], way[0] * one[1] - way[1] * one[0]]; return add(p, add(times(one, Math.cos(a) * r), times(two, Math.sin(a) * r))); });
  const arm = (limb: 'armS' | 'armB', side: number, seed: number) => { const line = w.trail(limb); const root = to(side * 25, -27); const hand = line[line.length - 1]; const coil = wind(line, 0.98, 0.46, 2, 2.5, seed); const mid = (u: number, up: number): V3 => { const p = add(root, times(sub(hand, root), u)); return [p[0], p[1] + up * Math.sin(Math.PI * u), p[2]]; }; bed.vine([root, mid(0.2, 3), mid(0.42, 5), mid(0.64, 5), mid(0.84, 3), ...coil], 1.05, grown, seed); };
  const leg = (limb: 'legL' | 'legR', side: number, seed: number) => { const line = w.trail(limb); bed.vine([to(side * 13, -9), to(side * 10, -5, 1.4), to(side * 7.4, 1.5, 1.9), ...wind(line, 1, 0.34, 3, 3.5, seed)], 1.15, grown, seed); }; arm('armS', 1, 1); arm('armB', -1, 2); leg('legL', -1, 3); leg('legR', 1, 4);
}
