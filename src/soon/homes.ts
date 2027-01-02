/**
 * Those whose owner is away, as this page sees them: where each is and what
 * they do is known by whose lot it is and what time it is, and here their
 * characters do it. They go there on their own legs as everybody else does,
 * take a flower that really stands there, and when two of them shake hands it
 * is hands that meet. Whoever is far away only goes and stands.
 *
 * Nothing of it is real to anybody: no message goes, nobody loses a petal by
 * it, and none of it is kept.
 */
import { DEEDS, LETS_FLY } from './acts.ts';
import type { Throws } from './cards.ts';
import { flight } from './cards.ts';
import { Care } from './care.ts';
import type { Company, Other } from './company.ts';
import type { Walker, Want } from './gait.ts';
import type { Settled } from './layers.ts';
import { at, COMES, lived, pairs, partOf, rests, seedOf, type Lives, type Now, type Step } from './lives.ts';
import { around, clamp, noted } from './math.ts';
import { finds, spots } from './meet.ts';
import { Hold, type Meadow } from './meadow.ts';
import { SPAN } from './plan.ts';
import { shortOf, type State } from './state.ts';

/** So far away they are there at all, and so near they do all that they do. */ const THERE = 840; const NEAR = 430;
type Life = { steps: readonly Step[]; part: number; mate: string | null; seed: number };
/** What goes on with one of them now, besides where they go. */
type Hands = { care: Care; hold: Hold; /** Which step it was begun for. */ step: Step | null; done: Step | null };
export type Around = { /** The time of this page, and that of everybody. */ t: number; time: number; dt: number; walker: Walker; calm: boolean; company: Company; meadow: Meadow | null; throws: Throws; lots: readonly Settled[]; home: { readonly i: number; readonly j: number }; /** Which character somebody is. */ who: (one: Settled) => Pick<State, 'who' | 'made'>; /** How high the floor is at a place. */ floor: (x: number, z: number) => number };

export class Homes {
  private lives = new Map<string, Life>(); private readonly hands = new Map<string, Hands>(); private met: { part: number; of: string; pairs: Map<string, Lives> } | null = null; private there = new Set<string>();

  step(now: Around) {
    const { lots, company, walker, home, time, t } = now; const part = partOf(time); const away = lots.filter((one) => { const had = company.one(one.address); return had ? had.alone : !company.isOut(one.address); }); const all: Lives[] = away.map((one) => ({ address: one.address, i: one.i + home.i, j: one.j + home.j }));
    /* Who meets whom is looked up once for each part of the time, and again when somebody comes or goes. */ const of = `${part} ${all.map((one) => one.address.slice(2, 10) + one.i + one.j).join()}`; if (this.met?.of !== of) this.met = { part, of, pairs: pairs(all, part) };
    const seen = new Set<string>(); away.forEach((lot, k) => {
      const [x, z] = [lot.i * SPAN, lot.j * SPAN]; if (Math.hypot(x - walker.x, z - walker.z) > THERE) return; const { address } = lot; const mate = this.met?.pairs.get(address) ?? null; let life = this.lives.get(address); if (!life || life.part !== part || life.mate !== (mate?.address ?? null)) { life = { part, mate: mate?.address ?? null, seed: seedOf(address), steps: lived(all[k], mate, part).steps }; this.lives.set(address, life); }
      /* Who asked for less that moves sees them stand. */ const does: Now = now.calm ? { ...rests(life.seed), speed: 0, step: null, since: 0, nth: 0 } : at(life.steps, life.seed, time); seen.add(address); const deed = does.step?.act && does.since >= 0 && does.since < (does.step.long ?? 0) && !does.step.joins ? DEEDS.indexOf(does.step.act) : -1; const [px, pz] = [x + does.x, z + does.z];
      const had = company.one(address); const fresh = !had; company.lives(address, { ...now.who(lot), air: false, held: false, x: px, z: pz, y: now.floor(px, pz), yaw: does.yaw, speed: does.speed, leaps: 0, deeds: (part * 7 + does.nth) & 255, act: deed < 0 ? null : deed, gifts: [] }, t); const one = company.one(address); if (!one) return; if (fresh) one.since = Math.max(0, does.since); this.does(now, one, lot, does);
    });
    for (const id of this.there) if (!seen.has(id)) { const hands = this.hands.get(id); const one = company.one(id); if (hands) { if (one?.walker) hands.care.end(t, one.walker, hands.hold); hands.hold.hold(null, t); this.hands.delete(id); } if (one) { one.meets = null; one.faces = null; } company.lives(id, null, t); this.lives.delete(id); } this.there = seen;
  }
  /** What they do with something, or with somebody: the rest is theirs by themselves. */
  private does(now: Around, one: Other, lot: Settled, { step, since }: Now) {
    const { t, walker, company, meadow, throws } = now; const w = one.walker; if (!w) return; const near = Math.hypot(w.x - walker.x, w.z - walker.z) < NEAR; let hands = this.hands.get(one.id); const begun = step !== null && since >= 0;
    const mate = step?.mate ? company.one(step.mate) : undefined; const two = mate?.alone ? mate.walker : null;
    /* Whoever speaks with somebody looks at them. */ if (two && w.acts !== 'shake' && w.acts !== 'hug') w.mate = { side: 0, B: null, S: null, look: finds(w, two) }; else if (w.mate && w.acts !== 'shake' && w.acts !== 'hug' && w.acts !== 'waltz') w.mate = null;
    if (hands && hands.step !== step) { hands.care.end(t, w, hands.hold); hands.step = null; one.meets = null; } if (!near || !begun || !step) { if (one.meets && !hands?.care.busy) one.meets = null; return; }
    if (step.with && meadow) {
      if (!hands) { const seed = seedOf(one.id); let n = 0; hands = { care: new Care(() => noted(seed, n++, 951)), hold: new Hold(meadow), step: null, done: null }; this.hands.set(one.id, hands); }
      /* They begin while there is still time for all of it. */ if (!hands.care.busy && hands.done !== step && since < 2.2) { const { bed, place, does } = step.with; const flower = meadow.planted(bed[0] - now.home.i, bed[1] - now.home.j, place, t); if (flower && hands.care.tends(t, w, hands.hold, flower, does, step.yaw)) { hands.step = step; hands.done = step; } }
      one.meets = hands.care.busy ? hands.care.step(t, w, hands.hold, () => undefined) : null; return;
    }
    if (step.joins && two && mate) {
      const long = step.long ?? 0; if (since > long) { one.meets = null; return; } /* Both go where their hands find each other, and begin at the same time. */ const [mine] = spots(step.joins, { x: lot.i * SPAN + step.x, z: lot.j * SPAN + step.z, yaw: step.yaw }, { x: mate.state.x, z: mate.state.z, yaw: mate.state.yaw }, w, two); const far = Math.hypot(mine.x - w.x, mine.z - w.z); const want: Want = far < 0.3 ? { x: 0, z: 0, own: true, face: mine.yaw } : { x: ((mine.x - w.x) / far) * Math.min(26, 2.5 + far * 3.6), z: ((mine.z - w.z) / far) * Math.min(26, 2.5 + far * 3.6), own: true }; one.meets = want;
      const stands = (a: Walker) => a.speed < 1.5 && a.stands && !a.acts; if (!w.acts && stands(w) && far < 0.8 && Math.abs(around(mine.yaw - w.yaw)) < 0.12 && since < COMES + 0.3 && stands(two) && mate.meets && Math.hypot(two.x - w.x, two.z - w.z) < 44) { w.do(step.joins); two.do(step.joins); } return;
    }
    if (step.stays && two) { one.meets = { x: 0, z: 0, own: true, face: Math.atan2(two.x - w.x, two.z - w.z) }; if (!hands) { hands = { care: new Care(), hold: new Hold(meadow as Meadow), step: null, done: null }; this.hands.set(one.id, hands); } if (hands.done !== step && step.act && !w.acts && since < 0.6) { hands.done = step; w.do(step.act); } return; }
    if (one.meets) one.meets = null; if (step.throws && two && hands?.done !== step && since >= LETS_FLY[0] && since < LETS_FLY[0] + 0.4) {
      if (!hands) { hands = { care: new Care(), hold: new Hold(meadow as Meadow), step: null, done: null }; this.hands.set(one.id, hands); } hands.done = step; const from = w.grip('S').at; const [x, y, z] = two.heart; /* It is thrown over them, or at their book: nobody is to be hurt by it. */ const over = step.mate && one.id < step.mate ? 15 : -3; throws.add(flight(shortOf(one.id), Math.floor(clamp(noted(seedOf(one.id), Math.floor(step.at), 952)) * 250), from, [x, y + over, z], 0.1, t - (since - LETS_FLY[0])));
    }
  }
  /** Nobody of them is here any more: whoever walks here went somewhere else, or the lots are gone. */
  leave(t: number, company: Company | null) { for (const id of this.there) { const hands = this.hands.get(id); hands?.hold.lets(); const one = company?.one(id); if (one) one.meets = null; company?.lives(id, null, t); } this.there.clear(); this.lives.clear(); this.hands.clear(); this.met = null; }
}
