/**
 * The others in a shared garden. What each of them says of themselves comes ten
 * times a second, and in between they go on as they went: every one of them is
 * a walker of this page, with legs that stand on this floor, who is drawn
 * towards where they really are. Over each stands their name. Whoever is far
 * away, or out of sight, is shown by a pin: the pointer of the page, turned so
 * that its tip is below, with the name beside it.
 */
import { ACTS, DEEDS, type Act } from './acts.ts';
import type { Coins } from './coin.ts';
import type { Figure } from './figure.ts';
import { DASH, WALK, type Walker, type Want } from './gait.ts';
import type { M44Like } from './gl.ts';
import type { Homes } from './homes.ts';
import type { Layers } from './layers.ts';
import type { Ground as Kind } from './look.ts';
import { clamp, ease, type V3 } from './math.ts';
import type { Plots } from './plots.ts';
import { carried, read, shortOf, write, type Blow, type Site, type State } from './state.ts';
import { ROUND, WORD } from '../own/pointer.ts';

/** What a shared garden needs of the page it is on. */
export type Guests = {
  /** Those who are there, what one gives them, and where they live: the world has nothing of it where one is alone. */ Company: typeof Company; Coins: typeof Coins; Layers: typeof Layers; Plots: typeof Plots; Homes: typeof Homes;
  /** This user's address. */ me: string; /** Which of the four this user is at first, or the name of one of their own; and whom they chose from then on. */ who: number | string; chose: (who: number | string) => void;
  /** Those this user made, in the order they made them: the name the app has for each, and what they are made of. */ made?: () => readonly (readonly [id: string, look: unknown])[]; /** Keep one of them: a new one, or what became of `before`. Its name. */ keep?: (before: string | null, look: unknown) => Promise<string>; /** What somebody else is made of, by its name. */ recipe?: (id: string) => Promise<unknown>; /** Somebody is being made here, or that is over: whatever the page has put over the world makes room. */ makes?: (on: boolean) => void;
  /** The colours the page has, as its addresses say them; and what they are now, when somebody turns them here. */ look: string; looks: (floor: Kind, hue: number) => void; nameOf: (id: string) => string; /** Whoever this user does not want to see. */ hidden: (id: string) => boolean;
  /** Say where this user is, to those of the garden or to everybody near. */ say: (state: Uint8Array, lane: Lane) => void; /** Where this user writes just now, as those who may know it are told. */ writes?: () => string | null; /** Whether this user is in the call of their group. */ calls?: () => boolean; /** How many of them there may be. */ many?: () => number; /** Whether somebody waits to hear of others from here: then it is said as often as if this user walked. */ often?: () => boolean; /** A number, as this user's language writes it. */ count?: (n: number) => string; /** This user wants to speak with whoever stands beside them: with them. */ talks: (id: string) => void;
  /** Where the one who is followed is on the screen now: beside them, how large a step of the world is there, and whether they are in sight. */ at: (x: number, y: number, large: number, seen: boolean) => void;
};
/** To whom something is said: to those of the garden, or to whoever is near on the land. */
export type Lane = 'garden' | 'net';
/** Where lots lie in the world this page paints, which is not the same for everybody: for one of them those of a garden lie side by side, and for another where the land has them. */
export type Sites = {
  /** How far the middle of a lot is from the middle of this world, or nothing while nobody knows where that is. */ of: (site: Site | undefined) => readonly [x: number, z: number] | null;
  /** On which lot a place is, for those of the garden and for everybody on the land, and how far the middle of that is from the middle of this world. Nothing while nobody else is there. */ at: (x: number, z: number) => { lane: Lane; site: Site; x: number; z: number }[];
};
/** How near one stands to speak with somebody or to give them something, and how far one goes away before that is over. */
export const NEAR = 44; export const PARTED = 150; const LEAP = 60;
/** How far somebody is whose name stands over them; whoever is further has a pin. */
const NAMED = 210;
/** After so long somebody of whom nothing is heard is gone, and after so long they are taken to stand. */
const GONE = 13; const STANDS = 0.9;
/** So many of them there may be. */
export const MOST = 400;
/**
 * How many of a crowd are there with all they do: the nearest go at every frame,
 * and as many again and more at every third. The others are known of, and get
 * their body when they come near. A phone has hands for fewer.
 */
const HANDS = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches; export const NEAREST = HANDS ? 14 : 28; export const BODIES = HANDS ? 36 : 84; const TURNS = 3; /** How often it is looked who that is. */ const SORTS = 0.3;
/** Over so many of them stands a name, and so many who are not in sight have a pin. */ const NAMES = 30; const PINS = 10;
/** They are somewhere else altogether: nobody runs there. */
const JUMP = 130;
const NS = 'http://www.w3.org/2000/svg';

export class Other {
  /** What they said, as they said it: where that is can change while they stand there. */ said: State; /** Nobody says anything of them: their owner is away, and they live as their lot has it. And how long they have been doing what they do when one comes to see them. */ alone = false; since = 0;
  readonly id: string; readonly short: string; state: State; came: number; walker: Walker | null = null; who = -1; leaps: number; deeds: number; gifts = new Set<number>(); private leaping = 0;
  /** Which way they are to look while they have to do with somebody. */ faces: { to: () => readonly [number, number]; until: number } | null = null;
  /** They do something together with this user: then both go where this page sees them for it. */ meets: Want | null = null; readonly name: HTMLElement; private readonly word: HTMLElement; private readonly pin: SVGElement; /** Where they are on the screen, for whoever touches them. */ box: [x: number, y: number, wide: number, high: number] | null = null; root: Float32Array | null = null; /** Somebody who is seen in their place, and is not there. */ double: Walker | null = null; get seen(): Walker | null { return this.double ?? this.walker; } private known = new Map<number, number>(); far = 0; /** Which of a crowd this is, the nearest first; whether they have gone on in this frame, and what time they have not gone on for. */ nth = 0; fresh = true; saved = 0; /** They are too far away to have a body. */ out = false; /** The same with how much higher one of the two is than a leap goes: whoever flies over somebody's head does not stand beside them. */ away = 0;
  constructor(id: string, state: State, t: number) {
    this.id = id; this.short = shortOf(id); this.state = state; this.said = state; this.came = t; this.leaps = state.leaps; this.deeds = state.deeds; for (const gift of state.gifts) this.gifts.add(gift.n);
    this.name = document.createElement('span'); this.name.className = 'name'; this.name.dataset.id = id; this.pin = document.createElementNS(NS, 'svg'); this.pin.setAttribute('viewBox', '-34 -40 131 140'); this.pin.setAttribute('class', 'pin'); this.pin.innerHTML = `<g transform="rotate(-133 31.5 30)"><path class="pin-body" d="${WORD}${ROUND}" fill-rule="evenodd"/></g>`; this.word = document.createElement('b'); this.name.append(this.pin, this.word);
  }
  /** What they did that was not heard of yet. What is long over by then nobody needs to see. */
  blows(): Blow[] { const all = this.state.duel?.blows ?? []; const now = this.came; const fresh = all.filter((one) => { const had = this.known.get(one.n); const at = now - one.ago; if (had !== undefined && Math.abs(had - at) < 8) return false; this.known.set(one.n, at); return one.ago < 1.6; }); if (this.known.size > 60) this.known.delete(this.known.keys().next().value as number); return fresh; }
  call(name: string) { if (this.word.textContent !== name) this.word.textContent = name; }
  hears(state: State, t: number) {
    const more = (state.leaps - this.leaps) & 255; if (more && more < 12) this.leaping = Math.min(3, this.leaping + more); this.leaps = state.leaps; this.state = state; this.came = t;
  }
  /** They come out of the crowd: where they are is where they stand. */
  arrives(floor: Floor) { const { walker: w, state } = this; this.out = false; this.saved = 0; if (!w) return; w.base = floor(state.x, state.z, state.y); w.place(state.x, state.z, state.yaw); if (state.air) w.drop(state.y); /* What they did when they were last here may be long over. */ if (this.deeds !== state.deeds && w.acts) w.stop(); this.deeds = state.deeds; this.leaping = 0; }
  step(dt: number, t: number, floor: Floor) {
    const { walker: w, state } = this; if (!w) return; w.base = floor(w.x, w.z, state.air ? w.y : Math.max(w.y, state.y)); w.carries = state.duel?.carries ?? 0; const late = t - this.came; const fast = late > STANDS ? 0 : state.speed; const on = Math.min(0.32, late) * fast; const [s, c] = [Math.sin(state.yaw), Math.cos(state.yaw)]; const [ex, ez] = [state.x + s * on - w.x, state.z + c * on - w.z]; const off = Math.hypot(ex, ez);
    if (this.meets) { this.deeds = state.deeds; this.leaping = 0; w.step(dt, this.meets); return; }
    if (off > JUMP) { w.base = floor(state.x, state.z, state.y); w.place(state.x, state.z, state.yaw); if (state.air) w.drop(state.y); return; } if (state.air && !w.air && state.y > w.base + 26 && late < 0.4) w.drop(state.y);
    // They go as fast as they said, and a little more or less to be where they are; and what is left of the way they are carried.
    let [x, z] = [s * fast + ex * 2.2, c * fast + ez * 2.2]; const wish = Math.hypot(x, z); if (fast < 2) { if (off < 3.5) [x, z] = [0, 0]; else { const k = Math.min(WALK * 1.3, off * 3) / off; [x, z] = [ex * k, ez * k]; } } else if (wish > DASH) { x *= DASH / wish; z *= DASH / wish; }
    if (this.faces && t > this.faces.until) this.faces = null; const to = this.faces?.to(); const face = to ? Math.atan2(to[0] - w.x, to[1] - w.z) : state.yaw; const leap = this.leaping > 0 && (!w.air || w.aloft > 0.22); if (leap) this.leaping -= 1;
    w.step(dt, { x, z, leap, held: state.held, told: true, ...(Math.hypot(x, z) < 1 ? { face } : {}) }); const carried = ease(fast > 2 ? 1.1 : 0.7, dt); w.x += ex * carried; w.z += ez * carried; if (w.air && state.air) w.y = Math.max(w.base + 0.1, w.y + (state.y - w.y) * ease(3, dt));
    // Whoever lies on the floor gets up before anything else, as they have done there.
    if (w.acts === 'rope') w.y = Math.max(w.base, state.y); if ((w.down || w.held) && (this.deeds !== state.deeds || (fast > 2 && state.act === null))) w.stop();
    else if (this.deeds !== state.deeds) { this.deeds = state.deeds; const name = state.act === null ? null : DEEDS[state.act]; /* Whoever has fallen asleep here as well sleeps on. */ if (name && !(name === 'sleep' && w.acts === name)) w.do(name); else if (!name) w.stop(); }
    // A step to where they are breaks off what they do here, and they do it still.
    else if (!w.acts && fast < 2 && Math.hypot(x, z) < 1 && !w.air) { const name = state.act === null ? null : DEEDS[state.act]; const act: Act | null = name && ACTS[name]; if (name && act?.stays) w.do(name); }
    if (state.duel && w.held && w.tries > state.duel.tries && state.duel.tries < 5) w.tries = state.duel.tries; if (state.duel && w.held) for (let i = 0; i < 5 && w.tries < state.duel.tries; i++) w.tug();
  }
}
/** How high the floor is somewhere, for whoever comes from as high as `y`. */
type Floor = (x: number, z: number, y: number) => number;

export class Company {
  private readonly all = new Map<string, Other>(); private readonly guests: Guests; readonly layer: HTMLElement; /** Something may stand on the floor that one can stand on. */ floor: Floor = () => 0; private readonly make: (who: number, was: Walker | null) => Walker | null; private readonly number: (one: Pick<State, 'who' | 'made'>) => number | null; follows: string | null = null; private due = 0; private turn = 0; private told = -9; private readonly me: string;
  /** What this user has done that the others have to hear of. */ leaps = 0; private readonly gifts: State['gifts'][number][] = []; private given = 0;
  /** `make` gives a walker of whoever has that number, once their body is there; and `number` says which number somebody has, once that is known. */
  constructor(guests: Guests, make: (who: number, was: Walker | null) => Walker | null, number: (one: Pick<State, 'who' | 'made'>) => number | null = ({ who }) => who) { this.guests = guests; this.make = make; this.number = number; this.me = shortOf(guests.me); this.layer = document.createElement('div'); this.layer.className = 'names'; }
  /** Where the lots lie, if there are any. */ sites: Sites | null = null;
  /** What somebody says of themselves, in the measure of this world. Nothing while nobody knows where that lot is. */
  private lies(said: State): State | null { if (!this.sites) return said.site ? null : said; const at = this.sites.of(said.site); return at && carried(said, at[0], at[1]); }
  hear(id: string, bytes: Uint8Array, t: number) { const said = read(bytes); if (!said || shortOf(id) === this.me) return; /* Whoever is blocked is not even made. */ if (this.guests.hidden(id)) { this.left(id); return; } const state = this.lies(said); if (!state) { this.left(id); return; } this.outs.delete(id); const had = this.all.get(id); if (had) { had.said = said; had.alone = false; had.hears(state, t); return; } if (this.all.size >= MOST) return; const one = new Other(id, state, t); one.said = said; this.all.set(id, one); this.layer.append(one.name); /* Whoever has just come sees this user at once. */ this.due = 0; }
  /** The lots lie elsewhere, or the middle of the world does: everybody is where they say they are. */
  moves() { for (const one of [...this.all.values()]) { if (one.alone) continue; const state = this.lies(one.said); if (!state) { this.left(one.id); continue; } const [x, z] = [state.x - one.state.x, state.z - one.state.z]; one.state = state; if (one.walker && (x || z)) one.walker.carried(x, z); } this.sorted = -9; }
  /** Somebody whose owner is away is there as their lot has it, for every page the same; and as soon as somebody says that it is them they are that. Nothing for whoever is not there any more. */
  lives(id: string, state: State | null, t: number) { const had = this.all.get(id); if (!state) { if (had?.alone) this.left(id); return; } if (had) { if (!had.alone) return; had.said = state; had.hears(state, t); return; } if (this.all.size >= MOST || this.guests.hidden(id) || shortOf(id) === this.me) return; const one = new Other(id, state, t); one.alone = true; this.all.set(id, one); this.layer.append(one.name); }
  left(id: string) { this.outs.delete(id); const one = this.all.get(id); if (!one) return; one.name.remove(); this.all.delete(id); if (this.crowd) this.crowd = this.crowd.filter((other) => other !== one); }
  /** Those who are in the game and so far away that nobody here hears where: their lot is empty meanwhile. */ private readonly outs = new Set<string>();
  /** Somebody is out somewhere else. */ out(id: string) { if (shortOf(id) === this.me) return; this.left(id); this.outs.add(id); } isOut(id: string) { return this.outs.has(id); }
  /** Those with a body: all of them, or the nearest of a crowd. */
  get list(): readonly Other[] { return this.crowd ?? [...this.all.values()]; } private crowd: Other[] | null = null; private sorted = -9;
  private sorts(t: number, own: Walker) {
    if (this.all.size <= NEAREST) { if (this.crowd) { this.crowd = null; for (const one of this.all.values()) { if (one.out) one.arrives(this.floor); one.nth = 0; } } return; } if (this.crowd && t - this.sorted < SORTS) return; this.sorted = t;
    // Whoever has a body keeps it a little longer, and whoever this user has to do with has one.
    const far = (one: Other) => (one.id === this.follows || one.meets || one.double ? 0 : Math.hypot(own.x - one.state.x, own.z - one.state.z) * (one.out || !one.walker ? 1 : 0.9)); const all = [...this.all.values()].map((one) => [one, far(one)] as const).sort((a, b) => a[1] - b[1]).map(([one]) => one);
    all.forEach((one, i) => { one.nth = i; const out = i >= BODIES; if (out) { one.out = true; one.box = null; one.root = null; } else if (one.out) one.arrives(this.floor); }); this.crowd = all.slice(0, BODIES);
  }
  one(id: string): Other | undefined { return this.all.get(id) ?? [...this.all.values()].find((other) => other.short === id); }
  /** Everybody who is there, with a body or without. */ get everyone(): readonly Other[] { return [...this.all.values()]; }
  /** How many say that they are here: nobody counts who only lives here. */ get many() { let n = 0; for (const one of this.all.values()) if (!one.alone) n += 1; return n; }
  /** Whether one speaks with them still, and whether one stands close enough to give them something. */
  beside(id: string) { return (this.one(id)?.away ?? Infinity) < PARTED; }
  close(id: string) { return (this.one(id)?.away ?? Infinity) < NEAR * 1.6; }

  /** Who is nearest to this user, however far that is. */
  get nearest(): Other | null { return this.list.filter((one) => one.walker).sort((a, b) => a.away - b.away)[0] ?? null; }

  /** Who stands beside this user, so that the two can speak. */
  get by(): Other | null { const one = this.nearest; return one && this.close(one.id) ? one : null; }

  /** Everybody goes on; and whoever stands in this user's way makes room for them, as they do. */
  step(dt: number, t: number, own: Walker) {
    this.turn = (this.turn + 1) % TURNS; for (const one of [...this.all.values()]) if (t - one.came > GONE || this.guests.hidden(one.id)) this.left(one.id); this.sorts(t, own);
    for (const one of this.all.values()) {
      if (one.out) { one.far = Math.hypot(own.x - one.state.x, own.z - one.state.z); one.away = Math.hypot(one.far, Math.max(0, Math.abs(own.y - one.state.y) - LEAP)); continue; } const who = this.number(one.state); if (who !== null && one.who !== who) { const made = this.make(who, one.walker); if (made) { const first = !one.walker; if (first) { made.base = this.floor(one.state.x, one.state.z, one.state.y); made.place(one.state.x, one.state.z, one.state.yaw); if (one.state.air) made.drop(one.state.y); } one.walker = made; one.who = who; one.deeds = one.state.deeds; /* Whoever sleeps when one comes is asleep. */ const does = one.state.act === null ? null : DEEDS[one.state.act]; const act: Act | null = does && ACTS[does]; if (does && (act?.stays || (one.alone && first))) made.do(does, one.alone ? one.since : 0); } }
      const w = one.walker; if (!w) continue; one.fresh = one.nth < NEAREST || one.nth % TURNS === this.turn; one.saved += dt; if (one.fresh) { one.step(Math.min(0.1, one.saved), t, this.floor); one.saved = 0; } const [dx, dz] = [own.x - w.x, own.z - w.z]; one.far = Math.hypot(dx, dz); one.away = Math.hypot(one.far, Math.max(0, Math.abs(own.y - w.y) - LEAP)); if (one.far < 21 && !one.meets && !one.double && Math.abs(own.y - w.y) < 40 && own.acts !== 'rope' && w.acts !== 'rope') { const k = (21 - one.far) * ease(9, dt); const [nx, nz] = one.far > 0.1 ? [dx / one.far, dz / one.far] : [1, 0]; own.x += nx * k; own.z += nz * k; }
    }
  }
  /** Tell the others where this user is: ten times a second while something happens, and now and then when nothing does. */
  tell(t: number, own: Walker, who: number, held: boolean, rests = false, more: Pick<State, 'duel' | 'writes' | 'calls' | 'pair' | 'clock' | 'made'> = {}) {
    const busy = own.speed > 1 || own.air || own.acts !== null || own.carries > 0; if (t < this.due && !rests) return; /* The more there are, the less often each of them says it: all of it has to come to every device. */ const often = 0.1 * clamp(this.all.size / 60, 1, 2.5); if (!rests && !busy && this.due > 0 && t - this.told < 0.4 && !this.guests.often?.()) { this.due = t + 0.05; return; } this.told = t; this.due = t + often; const act = own.acts ? DEEDS.indexOf(own.acts) : -1;
    const state: State = { who, held: held && !rests, leaps: this.leaps, act: act < 0 ? null : act, speed: rests ? 0 : own.speed, gifts: this.gifts, ...more, air: own.air, x: own.x, y: own.y, z: own.z, yaw: own.yaw, deeds: own.deeds }; if (!this.sites) { this.guests.say(write(state), 'garden'); return; } for (const { lane, site, x, z } of this.sites.at(own.x, own.z)) { const on = { ...carried(state, -x, -z), site }; /* What goes on in a group is nobody else's. */ this.guests.say(write(lane === 'net' ? { ...on, writes: null, calls: false } : on), lane); }
  }
  /** What time it is for the ground: whoever's address is the lowest of all says it. Nothing where that is this user. */
  first(t: number): number | null { let best: Other | null = null; for (const one of this.all.values()) if (!one.alone && one.state.clock !== undefined && one.short < (best?.short ?? this.me)) best = one; return best ? (best.state.clock as number) + t - best.came : null; }
  /** Something happened that nobody should hear of late. */
  soon() { this.due = 0; }
  /** So many coins for somebody. */
  give(to: string, coins: number) { this.given = (this.given + 1) & 255; this.gifts.push({ n: this.given, to: shortOf(to), coins }); if (this.gifts.length > 3) this.gifts.shift(); this.due = 0; }
  /** Gifts of the others that were not seen yet. */
  news(): { from: Other; to: string; coins: number }[] { const out: { from: Other; to: string; coins: number }[] = []; for (const from of this.all.values()) for (const gift of from.state.gifts) { if (from.gifts.has(gift.n)) continue; from.gifts.add(gift.n); if (from.gifts.size > 40) from.gifts.delete(from.gifts.values().next().value as number); out.push({ from, to: gift.to, coins: gift.coins }); } return out; }

  paint(figures: readonly (Figure | undefined)[], paint: (figure: Figure, one: Walker, root: Float32Array, small: number) => void, sees: (x: number, y: number, z: number, r: number) => boolean) { for (const one of this.list) { const figure = figures[one.who]; const w = one.seen; if (!figure || !w || one.far > 760 || !sees(w.x, w.y + 26, w.z, 40)) { one.root = null; continue; } one.root = w.root(); if (one.far < 240) void figure.sharpen(); paint(figure, w, one.root, one.far); } }

  /** Where the names and the pins stand. `ahead` tells what is before the eye. */
  mark(view: M44Like, eye: V3, wide: number, high: number, on: Kind, own: boolean, /** How much of a name is there, for whoever does not see everybody. */ there: (far: number) => number = () => 1) {
    const project = (x: number, y: number, z: number): [number, number, number] => { const w = view[3] * x + view[7] * y + view[11] * z + view[15]; const [px, py] = [view[0] * x + view[4] * y + view[8] * z + view[12], view[1] * x + view[5] * y + view[9] * z + view[13]]; return [(px / Math.abs(w || 1e-6) * 0.5 + 0.5) * wide, (0.5 - (py / Math.abs(w || 1e-6)) * 0.5) * high, w]; };
    if (this.layer.dataset.on !== on) this.layer.dataset.on = on; const follows = this.follows ? this.one(this.follows) : undefined;
    for (const one of this.all.values()) {
      const w = one.seen; const { name } = one; if (!w || one.out || one.nth >= NAMES) { if (name.style.display !== 'none') name.style.display = 'none'; if (!w || one.out) continue; } else if (name.style.display) name.style.display = ''; one.call(this.guests.nameOf(one.id)); const top = w.y + w.build.top + 7; const [hx, hy, hw] = project(w.x, top, w.z); const [, fy] = project(w.x, w.y, w.z); const before = hw > 1; const far = Math.hypot(w.x - eye[0], w.z - eye[2]); const edge = 26; const within = before && hx > edge && hx < wide - edge && hy > 48 && hy < high - edge;
      one.box = within || (before && fy > 0 && hy < high) ? [hx, hy, Math.max(18, (fy - hy) * 0.42), fy - hy] : null; const pinned = far > NAMED || !within; name.classList.toggle('is-far', pinned); let [x, y] = [hx, hy]; let turn = 0;
      if (!within) {
        // Out of sight: at the edge, on the side where they are, with the tip towards them.
        let [dx, dy] = [hx - wide / 2, hy - high / 2]; if (!before) { dy = Math.abs(dy) + high; } const k = Math.min((wide / 2 - 58) / Math.max(1, Math.abs(dx)), (high / 2 - 62) / Math.max(1, Math.abs(dy))); dx *= Math.min(1, k); dy *= Math.min(1, k); [x, y] = [wide / 2 + dx, high / 2 + dy]; turn = Math.atan2(-dx, dy);
      }
      name.classList.toggle('is-left', pinned && x > wide * 0.72); /* A pin leads to somebody who is here. Who only lives here has a name for whoever comes near. */ name.style.opacity = (own && one.far < 12) || (pinned && (one.nth >= PINS || one.alone) && one !== follows) ? '0' : there(one.far).toFixed(2); name.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; name.style.setProperty('--turn', `${turn.toFixed(3)}rad`); name.style.setProperty('--small', `${(pinned ? 1 : clamp(1.12 - far / 640, 0.86, 1)).toFixed(3)}`);
      if (one === follows) { const [mx, my] = project(w.x, w.y + w.build.top * 0.62, w.z); this.guests.at(mx, my, (fy - hy) / w.build.top, before && mx > -60 && mx < wide + 60 && my > -60 && my < high + 60); }
    }
    if (this.follows && !follows?.walker) this.guests.at(wide / 2, high / 2, 1, false);
  }
  /** Who is under a finger. */
  under(x: number, y: number): string | null { let found: string | null = null; let far = Infinity; for (const one of this.all.values()) { const at = one.box; if (!at || one.far > far) continue; if (Math.abs(x - at[0]) < at[2] && y > at[1] - 16 && y < at[1] + at[3] + 6) { found = one.id; far = one.far; } } return found; }
  end() { for (const one of [...this.all.values()]) one.name.remove(); this.all.clear(); this.layer.remove(); }
}
