/**
 * How those live whose owner is away. They stay on their lot, and there they
 * have a life: they go to their flowers and do something with them, sit down
 * beside them, and look up when it is time for that. And where somebody lives
 * next to them who is at home as well, the two meet at the border: they tell
 * each other something, show each other what they can do with their cards, throw
 * one at each other for fun, and shake hands over the line that neither of them
 * crosses.
 *
 * None of it is told to anybody. It follows from whose lot it is and from the
 * time that everybody has in common, so that two who look at the same lot see
 * the same. Nothing here paints or walks: it only says who is where at a time,
 * which way they look, and what they begin to do. Whatever somebody does has a
 * reason, a beginning, an answer and an end.
 */
import { ACTS, type ActName } from './acts.ts';
import { around, clamp, mix, noted } from './math.ts';
import { layAt } from './places.ts';
import { CELL, placed, PLACES, SPAN } from './plan.ts';
import type { With } from './care.ts';

/** So long one part of a life is, in seconds: in each of them somebody meets one neighbour at the most. */ export const PART = 92;
/** How fast they walk there, in the measure of the world; and how long it takes them to turn and to stand. */ const PACE = 30; const STANDS = 0.7;
/** How far each of two who meet stands from the line between their lots; and a little further where both lay out their cards. */ const GAP = 19; const WIDE = 22;
/** So long two may take until they stand where their hands find each other. */ export const COMES = 2;
/** So much of a lot belongs to whoever lives there: none of them goes over the line. */ export const OWN = SPAN / 2 - 9;

/** Whose life it is, by their address, and in which clearing of the land they live. */
export type Lives = { readonly address: string; readonly i: number; readonly j: number };
/** One thing after the other: from when somebody goes where, which way they look there, and what they do as soon as they stand. Places are counted from the middle of their own lot. */
export type Step = { at: number; x: number; z: number; /** Where they look: a way, in radians. */ yaw: number; act?: ActName; /** How long that lasts. */ long?: number;
  /** With a flower of theirs: which one, in which of the beds round them, and what they do with it. */ with?: { bed: readonly [i: number, j: number]; place: number; does: With };
  /** With their neighbour: the two hold each other's hand, or throw them a card; and whom it is that they look at. */ mate?: string; joins?: 'shake' | 'hug'; throws?: boolean; /** They do it where they stand, wherever that is by now. */ stays?: boolean };
/** What somebody does at one moment: where they are, how fast and which way they go, and which step that is. */
export type Now = { x: number; z: number; yaw: number; speed: number; step: Step | null; /** How long they have been doing it, and how manieth thing it is. */ since: number; nth: number };

const seedOf = (address: string) => Number.parseInt(address.replace(/^0x/, '').slice(0, 8), 16) | 0;
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const keyed = (i: number, j: number) => `${i} ${j}`;

/** Who meets whom in one part of the time, among those who are at home: each of them looks to one of their sides, and where two look at each other they meet. Whoever finds nobody looks once more. It is enough to know who lives round them. */
export function pairs(all: readonly Lives[], part: number): Map<string, Lives> {
  const by = new Map(all.map((one) => [keyed(one.i, one.j), one])); const out = new Map<string, Lives>(); for (let round = 0; round < 3; round++) {
    const wants = new Map<string, Lives>(); for (const one of all) { if (out.has(one.address)) continue; const seed = seedOf(one.address); /* Now and then somebody would rather be alone. */ if (noted(seed, part, 901) < 0.16) continue; const near = SIDES.flatMap(([i, j]) => { const two = by.get(keyed(one.i + i, one.j + j)); return two && !out.has(two.address) && noted(seedOf(two.address), part, 901) >= 0.16 ? [two] : []; }); if (near.length) wants.set(one.address, near[Math.floor(noted(seed, part * 3 + round, 902) * near.length)]); }
    for (const one of all) { const two = wants.get(one.address); if (two && !out.has(one.address) && wants.get(two.address)?.address === one.address) { out.set(one.address, two); out.set(two.address, one); } }
  } return out;
}

/** The flowers somebody can come to from their own lot: those of the four beds round it that stand on their side or on the line, where it is as high as where they would stand. */
type Flower = { bed: readonly [number, number]; place: number; x: number; z: number; row: 0 | 1 | 2 };
const grown = new Map<string, readonly Flower[]>();
export function flowersOf(i: number, j: number): readonly Flower[] {
  const key = keyed(i, j); const had = grown.get(key); if (had) return had; const out: Flower[] = []; const [mx, mz] = [i * SPAN, j * SPAN]; for (const [a, b] of [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]] as const) PLACES.forEach((one, place) => {
    const [px, pz] = placed(a, b, one.x, one.z); const [x, z] = [px - mx, pz - mz]; const far = Math.hypot(x, z); const on = (u: number) => [x * (1 - u / far), z * (1 - u / far)]; if (Math.max(Math.abs(x), Math.abs(z)) > SPAN / 2 + 3 || Math.max(...on(14).map(Math.abs)) > OWN) return; const high = (u: number) => { const [a_, b_] = on(u); return layAt(Math.floor((mx + a_) / CELL), Math.floor((mz + b_) / CELL)); }; if ([7, 13, 19].every((u) => high(u) === high(0))) out.push({ bed: [a, b], place, x, z, row: one.row });
  }); if (grown.size > 400) grown.delete(grown.keys().next().value as string); grown.set(key, out); return out;
}

/** Where somebody stands who has nothing to do: on the sign of their lot, each in a place of their own. */
export function rests(seed: number): { x: number; z: number; yaw: number } { const a = noted(seed, 3, 911) * Math.PI * 2; const r = 8 + 20 * noted(seed, 4, 912); return { x: Math.sin(a) * r, z: Math.cos(a) * r, yaw: Math.PI + (noted(seed, 5, 913) - 0.5) * 1.6 }; }
const walks = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.hypot(to.x - from.x, to.z - from.z) / PACE;

/** What two who live beside each other do when they meet, one thing after the other, and how long all of it takes. `first` is whoever begins: it is the same for both of them. */
type Turn = { at: number; /** Who does it: whoever began, or the other one. */ who: 0 | 1; act: ActName; long: number; joins?: 'shake' | 'hug'; throws?: boolean; stays?: boolean };
const ANSWERS: readonly ActName[] = ['laugh', 'surprise', 'wonder', 'love', 'laugh', 'roar'];
export function together(seed: number, part: number): { turns: Turn[]; long: number; gap: number } {
  const dice = (k: number) => noted(seed, part * 7 + k, 921); const turns: Turn[] = []; let t = 0.5; const does = (who: 0 | 1, act: ActName, at: number, more: Partial<Turn> = {}) => { /* Before two take each other's hand they have to come to where it can be reached. */ const long = ACTS[act].long + (more.joins ? COMES : 0); turns.push({ at, who, act, long, ...more }); return at + long; };
  // They greet, one after the other.
  t = does(0, 'hello', t) - 1.1; t = does(1, 'hello', t) + 0.5; const kind = dice(0);
  if (kind < 0.52) { /* Whoever has something to tell tells it, the other one listens and answers; and then it is the other way round. */ const many = 2 + Math.floor(dice(1) * 2); for (let k = 0; k < many; k++) { const who = (k % 2) as 0 | 1; const other = (1 - who) as 0 | 1; does(other, 'hears', t + 0.1); t = does(who, 'tells', t) + 0.35; t = does(other, ANSWERS[Math.floor(dice(2 + k) * ANSWERS.length)], t) + 0.55; } }
  else if (kind < 0.78) { /* One shows what they can do with their cards, and the other one sees it. */ for (let k = 0; k < 2; k++) { const who = (k % 2) as 0 | 1; const other = (1 - who) as 0 | 1; const shown = does(who, 'cards', t); does(other, 'wonder', t + 1.6); does(other, dice(3 + k) < 0.5 ? 'surprise' : 'laugh', shown - 1.5); t = shown + 0.9; } }
  else { /* One throws a card at the other, for fun. They duck, and throw one back; and that one is caught with the book. */ t = does(0, 'throw', t, { throws: true }); does(1, 'ducks', t - 0.5); does(0, 'laugh', t + 0.5); t += 2.9; t = does(1, 'throw', t, { throws: true }); does(0, 'hit', t - 0.24); t = Math.max(does(0, 'roar', t + 0.55), does(1, 'laugh', t + 0.7)) + 0.6; }
  // And at the end they shake hands over the line, or hug: both do that at the same time.
  const joins = dice(5) < 0.3 ? 'hug' : 'shake'; t += 0.5; does(0, joins, t, { joins }); t = does(1, joins, t, { joins }) + 0.3; does(0, 'hello', t, { stays: true }); t = does(1, 'hello', t + 0.5, { stays: true }) + 0.2; return { turns, long: t, gap: kind >= 0.52 && kind < 0.78 ? WIDE : GAP };
}

/** What somebody does of their own accord between two moments, from one place to another: what there is to do for a book with flowers round it. */
function alone(one: Lives, seed: number, part: number, salt: number, from: number, to: number, start: { x: number; z: number; yaw: number }, out: Step[]): { x: number; z: number; yaw: number; t: number } {
  let t = from; let at = start; const home = rests(seed); const all = flowersOf(one.i, one.j); const back = (p: { x: number; z: number }) => walks(p, home) + STANDS; for (let k = 0; k < 9; k++) {
    const dice = (n: number) => noted(seed + n * 31, part * 11 + k + salt * 5, 931); const left = to - t; const pick = dice(0); let step: Step | null = null; let long = 0;
    if (pick < 0.66 && all.length) {
      const flower = all[Math.floor(dice(1) * all.length)]; const does: With = flower.row === 2 ? (['sniff', 'waltz', 'pet'] as const)[Math.floor(dice(2) * 3)] : flower.row === 1 ? (['pet', 'sniff', 'crown', 'waltz'] as const)[Math.floor(dice(2) * 4)] : (['kiss', 'crown', 'pet'] as const)[Math.floor(dice(2) * 3)];
      /* They come to it from the middle of their lot, a little from the side. */ const yaw = around(Math.atan2(flower.x, flower.z) + (dice(3) - 0.5) * 0.9); const spot = { x: flower.x - Math.sin(yaw) * 22, z: flower.z - Math.cos(yaw) * 22 }; long = ACTS[does].long + 2.6; step = { at: t, ...spot, yaw, with: { bed: flower.bed, place: flower.place, does }, long };
    } else if (pick < 0.86 && all.length) {
      /* They sit down beside their flowers, with their back to them, or lie down there. */ const flower = all[Math.floor(dice(1) * all.length)]; const far = Math.hypot(flower.x, flower.z) || 1; const [nx, nz] = [flower.x / far, flower.z / far]; const act: ActName = dice(2) < 0.68 ? 'sit' : 'lie'; const room = act === 'sit' ? 26 : 40; long = ACTS[act].long + 0.4; step = { at: t, x: flower.x - nx * room, z: flower.z - nz * room, yaw: around(Math.atan2(-nx, -nz) + (dice(3) - 0.5) * 0.7), act, long };
    } else { /* They look up to the star, or write down what came to their mind, and read it once more. */ const act = (['awe', 'write', 'read'] as const)[Math.floor(dice(1) * 3)]; long = ACTS[act].long + 0.3; step = { at: t, x: mix(at.x, home.x, 0.5), z: mix(at.z, home.z, 0.5), yaw: act === 'awe' ? 0 : home.yaw, act, long }; }
    const takes = walks(at, step) + STANDS + long + 1.2 + 2.6 * dice(4); if (takes + back(step) > left) break; out.push(step); t += takes; at = { x: step.x, z: step.z, yaw: step.yaw };
  } return { x: at.x, z: at.z, yaw: at.yaw, t };
}

/** All that somebody does in one part of the time. It begins and ends where they stand when they have nothing to do, so that each part fits to the one before. */
export function lived(one: Lives, mate: Lives | null, part: number): { steps: Step[]; from: number } {
  const seed = seedOf(one.address); const from = part * PART; const steps: Step[] = []; const home = rests(seed); const begins = from + 1 + 9 * noted(seed, part, 941); const ends = from + PART - 1.5; let at: { x: number; z: number; yaw: number } = home; let t = begins;
  if (mate) {
    const first = one.address < mate.address; const [a, b] = first ? [one, mate] : [mate, one]; const both = seedOf(a.address) ^ Math.imul(seedOf(b.address), 31); const { turns, long, gap } = together(both, part); const start = from + 16 + noted(both, part, 942) * Math.max(0, PART - 16 - long - 11); const who = first ? 0 : 1;
    const [di, dj] = [mate.i - one.i, mate.j - one.j]; const along = (noted(both, part, 943) - 0.5) * 44; const side = { x: di * (SPAN / 2 - gap) + (dj ? along : 0), z: dj * (SPAN / 2 - gap) + (di ? along : 0), yaw: Math.atan2(di, dj) };
    /* Whoever lives further away from the line sets out sooner: both are there at the same time. */ const goes = (p: { x: number; z: number }) => start - walks(p, side) - STANDS; at = alone(one, seed, part, 1, t, start - (OWN * 2.4) / PACE - 1.2, at, steps); steps.push({ at: Math.max(t, goes(at)), ...side, mate: mate.address }); for (const turn of turns) if (turn.who === who) steps.push({ at: start + turn.at, ...side, act: turn.act, long: turn.long, mate: mate.address, ...(turn.joins && { joins: turn.joins }), ...(turn.throws && { throws: true }), ...(turn.stays && { stays: true }) }); at = side; t = start + long + 0.4;
  }
  const last = alone(one, seed, part, 2, t, ends - 1, at, steps); if (steps.length) steps.push({ at: last.t, ...home }); return { steps, from };
}
/** Where somebody is at a time, out of all that they do in that part of it. */
export function at(steps: readonly Step[], seed: number, t: number): Now {
  let from: { x: number; z: number; yaw: number } = rests(seed); let k = -1; while (k + 1 < steps.length && steps[k + 1].at <= t) { if (k >= 0) from = steps[k]; k += 1; } const acted = steps.slice(0, Math.max(0, k)).reduce((n, one) => n + (one.act ? 1 : 0), 0); if (k < 0) return { ...from, speed: 0, step: null, since: 0, nth: 0 };
  const step = steps[k]; const way = walks(from, step); const u = way > 0.01 ? clamp((t - step.at) / way) : 1; const goes = u < 1; const yaw = goes ? Math.atan2(step.x - from.x, step.z - from.z) : step.yaw; const since = t - step.at - way - (way > 0.05 ? STANDS : 0); return { x: mix(from.x, step.x, u), z: mix(from.z, step.z, u), yaw, speed: goes ? PACE : 0, step, since, nth: acted + (step.act && since >= 0 ? 1 : 0) };
}
/** Which part of the time it is, and how far into all of it. */
export const partOf = (time: number) => Math.floor(time / PART);
export { seedOf };
