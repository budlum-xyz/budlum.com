/**
 * What lies over the ground, as the layers of a picture lie over each other.
 * The ground is always there, and on it somebody is alone. Over it there may be
 * their garden, whose lots lie side by side where everybody arrives; and the
 * whole land of budlum.xyz, where every lot lies at its own place. When both are
 * open everybody is at their own place on the land.
 *
 * All of them are one world, and it is counted in clearings. Nobody goes from
 * one world to another when a layer opens or shuts: the clearing somebody
 * stands in is the same one, and if it is the lot of somebody of the garden it
 * is still theirs, wherever that lies now. So what changes is never where they
 * stand, only which clearing of the land that is.
 *
 * The land is far wider than the numbers of a graphics card are fine. So the
 * middle of the painted world is wherever somebody came down, and `home` says
 * which clearing that is.
 */
import { areaOf, canTake, FAR, gathered, inArea, isHome, keyOf, placeFor, spotOf, spreads, type Lot, type Spot } from './lots.ts';
import { SPAN } from './plan.ts';
import type { Lies, Plotted } from './plots.ts';
import { shortOf, type Site } from './state.ts';
import type { Sites } from './company.ts';

/** Where the lots of the land come from: the page asks the app on this device, and nobody else. */
export type Net = {
  /** Who has a lot from one corner of the land to the other. */ lots: (from: Spot, to: Spot) => Promise<readonly Lot[]>;
  /** The lot of somebody, or nothing when they have none. */ find: (address: string) => Promise<Lot | null>;
  /** Where somebody stands who was asked for by name: whoever lives here, and those of the garden. Nothing while that is not known. */ at?: (address: string) => Spot | null;
  /** How often what `at` says has become another. */ turn?: () => number;
  /** Tell when something on the land is another than before, until the answer is called. */ hears?: (changed: () => void) => () => void;
};
/** How far round somebody the lots are asked for, in cubes of the land, and how far they may go until it is done again; and how far round them they are laid out. */
const ASKS = 24; const AGAIN = 8; const LAID = 11;
/** So long what was heard is good for, in seconds; and how soon it is asked again once something is said to be another. */ const FRESH = 20; const SOON = 1.2;

/** Somebody who is shown on a lot, and where that is in the painted world. */
export type Settled = Plotted & { readonly lot: Lot };

/** Which place somebody has among those of a garden: the one they came to it with, or the one they have in the list. */
const seat = (lot: Lot, n: number) => lot.seat ?? n;

export class Layers {
  /** Which clearing of the land, or of the garden, the middle of the painted world is. */ home: Lies = { i: 0, j: 0 };
  /** Those of the garden, in the order in which they came to it; nothing while it is shut. */ garden: readonly Lot[] | null = null;
  net: Net | null = null; /** Those who were heard of on the land, by their place, and when and round where that was asked. */ private land = new Map<string, Lot>(); private asked: { x: number; y: number; t: number } | null = null; private asks = 0;
  /** Something is another one than before. */ changed: () => void = () => undefined; private stale = false; private deaf: (() => void) | null = null;
  /** On whose lot somebody stands as long as it is only reckoned where that is, and which clearing was taken for it. */ private guess: { address: string; at: Lies } | null = null; private turn = 0;
  /** Nobody is told of anything any more. */ end() { this.deaf?.(); this.deaf = null; }

  /** Whether the lots lie side by side: then the clearings are counted in the garden, and not on the land. */ get side(): boolean { return this.garden !== null && !this.net; }
  get alone(): boolean { return this.garden === null && !this.net; }
  /** How many gardens the special places make room for the lots of the group. */ get out(): number { return this.side ? Math.max(0, spreads((this.garden ?? []).reduce((most, lot, n) => Math.max(most, seat(lot, n) + 1), 0)) - 1) : 0; }

  /** Everybody who is shown, each with where they live on the land. A place belongs to whoever is on the testnet; those of the garden whom nobody has heard of there stand where their address says; and an example makes room for both. */
  private settled(): Map<string, Lot> {
    if (this.kept_) return this.kept_; const all = new Map<string, Lot>(); const had = new Set<string>(); const put = (lot: Lot) => { all.set(keyOf(lot), lot); had.add(lot.address); }; for (const lot of this.land.values()) if (!lot.example) put(lot);
    for (const one of this.garden ?? []) { if (had.has(one.address)) continue; const spot = this.net?.at?.(one.address) ?? placeFor(one.address, (at) => !all.has(keyOf(at))); put({ ...one, ...spot }); }
    for (const lot of this.land.values()) if (lot.example && !all.has(keyOf(lot))) put(lot); this.kept_ = all; this.places = new Map([...all.values()].map((lot) => { const [i, j] = areaOf(lot); return [lot.address, { i, j }]; })); return all;
  } private kept_: Map<string, Lot> | null = null; private places = new Map<string, Lies>();
  private by = new Map<string, Settled>(); private at_ = new Map<string, Settled>();
  /** All lots that are laid out now, and where each lies in the painted world: `x` and `z` are where somebody is. */
  lays(x: number, z: number): readonly Settled[] {
    const { home } = this; const out: Settled[] = []; if (this.side) (this.garden ?? []).forEach((lot, n) => { const [i, j] = gathered(seat(lot, n)); out.push({ i: i - home.i, j: j - home.j, address: lot.address, role: lot.role, lot }); });
    else if (this.net) { const [ci, cj] = [Math.round(x / SPAN), Math.round(z / SPAN)]; for (const lot of this.settled().values()) { const [i, j] = areaOf(lot); const [a, b] = [i - home.i, j - home.j]; if (Math.abs(a - ci) <= LAID && Math.abs(b - cj) <= LAID) out.push({ i: a, j: b, address: lot.address, role: lot.role, lot }); } }
    this.at_ = new Map(out.map((one) => [`${one.i} ${one.j}`, one])); return out;
  }
  /** Who lives where somebody is. */
  here(x: number, z: number): Settled | null { return this.at_.get(`${Math.round(x / SPAN)} ${Math.round(z / SPAN)}`) ?? null; }
  /** Which cube of the land a place is. Nothing where the lots lie side by side: there is no land then. */
  spot(x: number, z: number): Spot | null { return this.side ? null : spotOf(Math.round(x / SPAN) + this.home.i, Math.round(z / SPAN) + this.home.j); }

  /** The layers that are open from now on. Somebody who stands on a lot of their garden goes along with it, and everybody else stays in the same clearing. Says whether the land under them is another one. */
  opens(garden: readonly Lot[] | null, net: Net | null, x: number, z: number): boolean {
    const was = this.side; const on = this.here(x, z); const before = this.home; this.garden = garden; this.kept_ = null; this.guess = null; if (this.net !== net) { this.net = net; this.asked = null; this.asks += 1; this.stale = false; this.deaf?.(); this.deaf = net?.hears?.(() => { this.stale = true; }) ?? null; if (!net) this.land.clear(); }
    if (on && was !== this.side && !this.alone) { const to = this.where(on.address); if (to) { const [i, j] = [Math.round(x / SPAN), Math.round(z / SPAN)]; this.home = { i: to.i - i, j: to.j - j }; if (net && !net.at?.(on.address)) this.guess = { address: on.address, at: to }; } } return before.i !== this.home.i || before.j !== this.home.j;
  }
  /** In which clearing somebody lives, counted from the middle of the garden or of the land. */
  private where(address: string): Lies | null { if (this.side) { const n = this.garden?.findIndex((one) => one.address === address) ?? -1; if (n < 0) return null; const [i, j] = gathered(seat((this.garden as readonly Lot[])[n], n)); return { i, j }; } this.settled(); const at = this.places.get(address); if (at) return at; const spot = this.net?.at?.(address); if (!spot) return null; const [i, j] = areaOf(spot); return { i, j }; }
  /** Where somebody lives in the painted world. */
  of(address: string): Lies | null { const at = this.where(address); return at && { i: at.i - this.home.i, j: at.j - this.home.j }; }
  /** The middle of the world is the clearing somebody goes to. */
  goes(to: Lies) { this.home = { i: to.i, j: to.j }; this.asked = null; this.guess = null; }
  /** Somebody begins in the middle of the world, for it is not known yet where they live. */
  waits(address: string) { this.guess = { address, at: this.home }; }
  /** What is known of somebody by name may have become another. Whoever stands where it was only reckoned that somebody lives is where they do from then on, unless they have gone on. Says whether the land under them is another one. */
  news(x: number, z: number): boolean {
    const turn = this.net?.turn?.() ?? 0; if (turn === this.turn) return false; this.turn = turn; this.kept_ = null; const { guess, home } = this; const spot = guess && this.net?.at?.(guess.address); if (!guess || !spot) { this.changed(); return false; }
    this.guess = null; const [i, j] = areaOf(spot); const [a, b] = [Math.round(x / SPAN) + home.i, Math.round(z / SPAN) + home.j]; if (a !== guess.at.i || b !== guess.at.j || (a === i && b === j)) { this.changed(); return false; } this.goes({ i: home.i + i - a, j: home.j + j - b }); return true;
  }

  /** Who lives round somebody is asked anew when they have gone far enough, and now and then. */
  asksFor(t: number, x: number, z: number) {
    const { net } = this; if (!net) return; const at = spotOf(Math.round(x / SPAN) + this.home.i, Math.round(z / SPAN) + this.home.j); const { asked } = this; if (asked && Math.abs(asked.x - at.x) <= AGAIN && Math.abs(asked.y - at.y) <= AGAIN && t - asked.t < (this.stale ? SOON : FRESH)) return;
    this.stale = false; this.asked = { ...at, t }; const nth = ++this.asks; /* Nothing lies further out than the land goes. */ const ends = (v: number) => Math.max(-FAR, Math.min(FAR, v)); const [from, to] = [{ x: ends(at.x - ASKS), y: ends(at.y - ASKS) }, { x: ends(at.x + ASKS), y: ends(at.y + ASKS) }]; net.lots(from, to).then((lots) => { if (nth !== this.asks) return; this.hears(lots, from, to); }, () => { if (nth === this.asks) this.asked = { ...at, t: t - FRESH + 3 }; });
  }
  private hears(lots: readonly Lot[], from: Spot, to: Spot) { const next = new Map<string, Lot>(); for (const lot of lots) { const key = keyOf(lot); const had = next.get(key); if (!had || had.example) next.set(key, lot); } const same = (a: Lot | undefined, b: Lot) => a?.address === b.address && a.role === b.role && a.name === b.name && a.look === b.look && a.hidden === b.hidden; let other = next.size !== this.land.size; for (const [key, lot] of next) if (!same(this.land.get(key), lot)) { other = true; break; } this.from = from; this.to = to; if (!other) return; this.land = next; this.kept_ = null; this.changed(); }
  /** What is known of the land reaches from here to there. */ from: Spot = { x: 0, y: 0 }; to: Spot = { x: 0, y: 0 };

  /** How this page finds where the others are. `address` tells whose the first eight bytes are. */
  sites(me: string): Sites {
    const middle = ({ i, j }: Lies): readonly [number, number] => [i * SPAN, j * SPAN]; const shorts = () => { if (!this.by.size || this.by_ !== this.at_) { this.by_ = this.at_; this.by = new Map([...this.at_.values()].map((one) => [shortOf(one.address), one])); } return this.by; };
    const of = (short: string): Lies | null => { const near = shorts().get(short); if (near) return near; const one = (this.garden ?? []).find((lot) => shortOf(lot.address) === short); return one ? this.of(one.address) : null; };
    return {
      of: (site) => { if (!site) { /* A page that knows of no lots: the middle of its world is the one of the garden. */ return middle({ i: -this.home.i, j: -this.home.j }); } if (site.of === null) return this.side ? null : middle({ i: site.i - this.home.i, j: site.j - this.home.j }); const lot = of(site.of.replace(/^0x/, '')); return lot && middle({ i: lot.i + site.i, j: lot.j + site.j }); },
      at: (x, z) => {
        const [i, j] = [inArea(x)[0], inArea(z)[0]]; const [mx, mz] = [i * SPAN, j * SPAN]; const out: ReturnType<Sites['at']> = []; if (this.net) out.push({ lane: 'net', site: { of: null, i: i + this.home.i, j: j + this.home.j }, x: mx, z: mz }); if (!this.garden) return out;
        /* For those of a garden it is said by whose lot is nearest: each of them knows all of those, however they lie. */ let best: Site = { of: null, i: i + this.home.i, j: j + this.home.j }; let least = Infinity; for (const one of this.garden) { const lies = this.of(one.address); if (!lies) continue; const far = Math.hypot(i - lies.i, j - lies.j) + (one.address === me ? 0 : 0.01); if (far < least) { least = far; best = { of: shortOf(one.address), i: i - lies.i, j: j - lies.j }; } }
        out.push({ lane: 'garden', site: best, x: mx, z: mz }); return out;
      },
    };
  } private by_: unknown = null;
}

/** Whether somebody can have a lot there, and whose it is otherwise. */
export const ours = (spot: Spot) => isHome(spot) && !canTake(spot);
