/**
 * What somebody in the shared garden says of themselves, ten times a second
 * and in as few bytes as it takes: who they are, where, which way and how fast,
 * and what they began to do. Whoever hears it moves them from there by their
 * own legs. Nothing in it is a word, and nothing in it is kept.
 *
 * Where somebody is, is said by the lot they are on, and where on it: the lots
 * of a garden lie side by side for one of them and far apart for another, who
 * sees the whole land, and both see them on the same one. A page that is older
 * than the lots says it from the middle of the world.
 */
import { TAU, type V3 } from './math.ts';
import { CELL } from './plan.ts';

/** Coins that one gives to another: the how manieth gift it is, to whom, by the first eight bytes of their address, and how many. */
export type Gift = { n: number; to: string; coins: number };
/** Which lot something is on: so many clearings further than the one of somebody, by the first eight bytes of their address; or the one that lies there on the land, and then it is nobody's. */
export type Site = { of: string | null; i: number; j: number };
export type State = {
  /** Which of the four; or the one after them, and then they are somebody of their own. */ who: number; /** Which one that is, by the first eight bytes of what it is made of: the name the app has for it. */ made?: string | null; /** What `x` and `z` are counted from: the middle of that lot, and otherwise the middle of the world. What they threw and raised is counted from there as well. */ site?: Site; /** Off the floor, and whether the leap is still held. */ air: boolean; held: boolean;
  x: number; y: number; z: number; yaw: number; speed: number;
  /** How often they leapt so far, and how often they began to do something, each counted round; and what that is, or nothing. */ leaps: number; deeds: number; act: number | null;
  gifts: readonly Gift[]; /** What goes on between those who play against each other. */ duel?: Duel; /** What they would like to do with whoever stands beside them, or do: one is to shake hands, and two is a hug. */ pair?: 0 | 1 | 2; /** Where they write right now: eight bytes that only those know who can read it there. */ writes?: string | null; /** Whether they are in the call of their group. */ calls?: boolean; /** What time it is for the ground, on their page. */ clock?: number;
};
/** What somebody did to others, or did besides: the how manieth thing it is, what, how long ago in seconds, to whom if it is for somebody, from where to where, and how far its way bends to a side. */
export type Blow = { n: number; kind: BlowKind; ago: number; to: string | null; from: V3; at: V3; bend: number };
/** Their order is what they are called on the way: a new one goes to the end. */
export const BLOWS = ['card', 'strike', 'pen', 'fist', 'claw', 'rope'] as const; export type BlowKind = (typeof BLOWS)[number];
/** A card that is stuck in somebody's cover: where, from the spine to the open edge and from below to above, how it is turned, on which side, and for how long. */
export type Stuck = { x: number; y: number; turn: number; behind: boolean; ago: number };
/** A cube somebody drew out of the floor: which, how high, and how long ago. */
export type Raised = { c: number; r: number; high: number; ago: number };
export type Duel = { /** What is left of their life, in quarters: forty are whole. */ life: number; /** Which game it is they play: after each of them everybody begins anew. */ round: number; /** Whether a card is in their hand, or one in each. */ carries: number; /** How often they have pulled at what holds them. */ tries: number; blows: readonly Blow[]; stuck: readonly Stuck[]; raised: readonly Raised[] };

const VERSION = 1; /** The same, counted from a lot. */ const SITED = 2; /** Whoever is none of the four. */ export const OWN = 4; const HEAD = 22; const GIFT = 10; const GIFTS = 4;
/** Nobody walks further than this: then the numbers would no longer say where exactly. */
const FAR = 4e6; const HIGH = 1000; const FAST = 400; /** And no lot lies further from another than the land is wide. */ const WIDEST = 2_100_000;
const fits = (v: number, low: number, high: number) => Math.min(high, Math.max(low, Number.isFinite(v) ? v : 0));

/* What comes after the gifts is newer than those: a page that does not know it reads what is before it. */
const MORE = 0xd1; const DUEL = 1; const WRITES = 2; const CLOCK = 4; /** They are lower than the floor lies. */ const LOW = 8; /** They are in the call of their group. */ const CALLS = 16; /** Which lot they are on, and which character they are. */ const SITE = 32; const MADE = 64; const PLACED = 17; const BLOW = 36; const STUCK = 5; const RAISED = 7; export const MOST_BLOWS = 6; export const MOST_STUCK = 8; export const MOST_RAISED = 64;

/** The first eight bytes of an address, as sixteen digits. */
export const shortOf = (address: string) => address.replace(/^0x/, '').slice(0, 16).toLowerCase().padEnd(16, '0');

export function write(state: State): Uint8Array {
  const gifts = state.gifts.slice(-GIFTS); const out = new Uint8Array(HEAD + gifts.length * GIFT); const view = new DataView(out.buffer); const turn = Math.atan2(Math.sin(state.yaw), Math.cos(state.yaw));
  out[0] = state.site ? SITED : VERSION; out[1] = state.who; out[2] = (state.air ? 1 : 0) | (state.held ? 2 : 0) | ((state.pair ?? 0) << 2); out[3] = state.leaps & 255; out[4] = state.act === null ? 0 : state.act + 1; out[5] = state.deeds & 255;
  view.setInt16(6, Math.round((turn / TAU) * 65534), true); view.setUint16(8, Math.round(fits(state.speed, 0, FAST) * 100), true); view.setFloat32(10, fits(state.x, -FAR, FAR), true); view.setFloat32(14, fits(state.z, -FAR, FAR), true); view.setUint16(18, Math.round(fits(Math.abs(state.y), 0, HIGH) * 64), true); out[20] = gifts.length;
  gifts.forEach((gift, i) => { const at = HEAD + i * GIFT; out[at] = gift.n & 255; const to = shortOf(gift.to); for (let k = 0; k < 8; k++) out[at + 1 + k] = parseInt(to.slice(k * 2, k * 2 + 2), 16); out[at + 9] = gift.coins; }); const { duel, writes, calls, clock, site, made } = state; const low = state.y < -0.01; if (!duel && !writes && !calls && !low && !site && !made && clock === undefined) return out; const time = Math.floor(fits(clock ?? 0, 0, 2 ** 24 / 100) * 100); const tail = [duel ? told(duel) : null, writes ? hexed(writes, 8) : null, clock === undefined ? null : Uint8Array.of(time & 255, (time >> 8) & 255, (time >> 16) & 255), site ? sited(site) : null, made ? hexed(made, 8) : null]; const long = tail.reduce((n, one) => n + (one?.length ?? 0), 0);
  const all = new Uint8Array(out.length + 2 + long); all.set(out); all[out.length] = MORE; all[out.length + 1] = (duel ? DUEL : 0) | (writes ? WRITES : 0) | (clock === undefined ? 0 : CLOCK) | (low ? LOW : 0) | (calls ? CALLS : 0) | (site ? SITE : 0) | (made ? MADE : 0); let at = out.length + 2; for (const one of tail) if (one) { all.set(one, at); at += one.length; } return all;
}
const hexed = (hex: string, many: number) => { const plain = hex.replace(/^0x/, '').padEnd(many * 2, '0'); return Uint8Array.from({ length: many }, (_, k) => parseInt(plain.slice(k * 2, k * 2 + 2), 16)); }; const said = (bytes: Uint8Array) => [...bytes].reduce((text, byte) => text + byte.toString(16).padStart(2, '0'), '');
function sited({ of, i, j }: Site): Uint8Array { const out = new Uint8Array(PLACED); out[0] = of ? 1 : 0; if (of) out.set(hexed(shortOf(of), 8), 1); const view = new DataView(out.buffer); view.setInt32(9, i, true); view.setInt32(13, j, true); return out; }
function siteIn(bytes: Uint8Array, at: number): Site | undefined { const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const [i, j] = [view.getInt32(at + 9, true), view.getInt32(at + 13, true)]; return Math.abs(i) > WIDEST || Math.abs(j) > WIDEST ? undefined : { of: bytes[at] === 1 ? said(bytes.subarray(at + 1, at + 9)) : null, i, j }; }
const tenths = (seconds: number) => Math.round(fits(seconds, 0, 6000) * 10); const part = (v: number) => Math.round(fits(v, -0.5, 1.5) * 100) + 50;
function told({ life, round, carries, tries, blows, stuck, raised }: Duel): Uint8Array {
  const [b, s, r] = [blows.slice(-MOST_BLOWS), stuck.slice(-MOST_STUCK), raised.slice(-MOST_RAISED)]; const out = new Uint8Array(7 + b.length * BLOW + s.length * STUCK + (r.length ? 8 : 0) + r.length * RAISED); const view = new DataView(out.buffer); out.set([fits(life, 0, 40), round & 255, fits(carries, 0, 2), fits(tries, 0, 255), b.length, s.length, r.length]); let at = 7;
  for (const { n, kind, ago, to, from, at: goes, bend } of b) { out[at] = n & 255; out[at + 1] = BLOWS.indexOf(kind) | (to ? 128 : 0); out[at + 2] = Math.round(fits(ago, 0, 5) * 50); view.setInt8(at + 3, Math.round(fits(bend, -1, 1) * 100)); if (to) out.set(hexed(shortOf(to), 8), at + 4); [...from, ...goes].forEach((v, k) => view.setFloat32(at + 12 + k * 4, k % 3 === 1 ? fits(v, -HIGH, HIGH) : fits(v, -FAR, FAR), true)); at += BLOW; }
  for (const { x, y, turn, behind, ago } of s) { out[at] = part(x); out[at + 1] = part(y); view.setInt8(at + 2, Math.round((Math.atan2(Math.sin(turn), Math.cos(turn)) / TAU) * 254)); view.setUint16(at + 3, Math.min(32767, tenths(ago)) | (behind ? 32768 : 0), true); at += STUCK; }
  if (r.length) { const [c0, r0] = [r[0].c, r[0].r]; view.setInt32(at, c0, true); view.setInt32(at + 4, r0, true); at += 8; for (const one of r) { view.setInt16(at, fits(one.c - c0, -32767, 32767), true); view.setInt16(at + 2, fits(one.r - r0, -32767, 32767), true); out[at + 4] = Math.round(fits(one.high, 0, 63) * 4); view.setUint16(at + 5, tenths(one.ago), true); at += RAISED; } } return out;
}
function duelIn(bytes: Uint8Array, from: number): [Duel, number] | null {
  if (bytes.length < from + 7) return null; const [life, round, carries, tries, nb, ns, nr] = bytes.subarray(from, from + 7); if (life > 40 || nb > MOST_BLOWS || ns > MOST_STUCK || nr > MOST_RAISED || bytes.length < from + 7 + nb * BLOW + ns * STUCK + (nr ? 8 : 0) + nr * RAISED) return null; const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let at = from + 7; const blows: Blow[] = []; const stuck: Stuck[] = []; const raised: Raised[] = [];
  for (let i = 0; i < nb; i++, at += BLOW) { const kind = BLOWS[bytes[at + 1] & 127]; const all = Array.from({ length: 6 }, (_, k) => view.getFloat32(at + 12 + k * 4, true)); if (!kind || !all.every((v) => Math.abs(v) <= FAR)) continue; blows.push({ n: bytes[at], kind, ago: bytes[at + 2] / 50, bend: view.getInt8(at + 3) / 100, to: bytes[at + 1] & 128 ? said(bytes.subarray(at + 4, at + 12)) : null, from: [all[0], all[1], all[2]], at: [all[3], all[4], all[5]] }); }
  for (let i = 0; i < ns; i++, at += STUCK) { const late = view.getUint16(at + 3, true); stuck.push({ x: (bytes[at] - 50) / 100, y: (bytes[at + 1] - 50) / 100, turn: (view.getInt8(at + 2) / 254) * TAU, behind: late > 32767, ago: (late & 32767) / 10 }); }
  if (nr) { const [c0, r0] = [view.getInt32(at, true), view.getInt32(at + 4, true)]; at += 8; for (let i = 0; i < nr; i++, at += RAISED) raised.push({ c: c0 + view.getInt16(at, true), r: r0 + view.getInt16(at + 2, true), high: bytes[at + 4] / 4, ago: view.getUint16(at + 5, true) / 10 }); } return [{ life, round, carries: Math.min(2, carries), tries, blows, stuck, raised }, at];
}
/** Nothing when it is not a state, or one of a later page that this one cannot read. */
export function read(bytes: Uint8Array): State | null {
  if (bytes.length < HEAD || (bytes[0] !== VERSION && bytes[0] !== SITED) || bytes[1] > OWN || bytes[20] > GIFTS || bytes.length < HEAD + bytes[20] * GIFT) return null; const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const [x, z] = [view.getFloat32(10, true), view.getFloat32(14, true)]; if (!(Math.abs(x) <= FAR && Math.abs(z) <= FAR)) return null;
  const gifts = Array.from({ length: bytes[20] }, (_, i): Gift => { const at = HEAD + i * GIFT; let to = ''; for (let k = 0; k < 8; k++) to += bytes[at + 1 + k].toString(16).padStart(2, '0'); return { n: bytes[at], to, coins: Math.min(5, bytes[at + 9]) }; });
  let duel: Duel | undefined; let writes: string | null = null; let clock: number | undefined; let calls = false; let low = 1; let site: Site | undefined; let made: string | null = null; const tail = HEAD + bytes[20] * GIFT; if (bytes[tail] === MORE) { let at = tail + 2; if (bytes[tail + 1] & DUEL) { const found = duelIn(bytes, at); if (found) [duel, at] = found; else at = bytes.length; } if (bytes[tail + 1] & WRITES && bytes.length >= at + 8) { writes = `0x${said(bytes.subarray(at, at + 8))}`; at += 8; } if (bytes[tail + 1] & CLOCK && bytes.length >= at + 3) { clock = (bytes[at] + bytes[at + 1] * 256 + bytes[at + 2] * 65536) / 100; at += 3; } if (bytes[tail + 1] & LOW) low = -1; calls = (bytes[tail + 1] & CALLS) > 0; if (bytes[tail + 1] & SITE && bytes.length >= at + PLACED) { site = siteIn(bytes, at); at += PLACED; } if (bytes[tail + 1] & MADE && bytes.length >= at + 8) { made = said(bytes.subarray(at, at + 8)); at += 8; } }
  /* Somebody who says that they are on a lot and not on which is nowhere, and whoever is none of the four says who they are. */ if ((bytes[0] === SITED) !== (site !== undefined) || (bytes[1] === OWN) !== (made !== null)) return null;
  const pair = (bytes[2] >> 2) & 3; return { ...(duel && { duel }), ...(writes && { writes }), ...(calls && { calls }), ...(clock !== undefined && { clock }), ...(site && { site }), ...(made && { made }), ...((pair === 1 || pair === 2) && { pair }), who: bytes[1], air: (bytes[2] & 1) > 0, held: (bytes[2] & 2) > 0, leaps: bytes[3], act: bytes[4] ? bytes[4] - 1 : null, deeds: bytes[5], yaw: (view.getInt16(6, true) / 65534) * TAU, speed: Math.min(FAST, view.getUint16(8, true) / 100), x, z, y: low * Math.min(HIGH, view.getUint16(18, true) / 64), gifts };
}

/** The same, with everything that lies somewhere so much further on. */
export function carried(state: State, x: number, z: number): State {
  const { duel } = state; const [c, r] = [Math.round(x / CELL), Math.round(z / CELL)]; const on = ([a, b, d]: V3): V3 => [a + x, b, d + z]; return { ...state, x: state.x + x, z: state.z + z, ...(duel && { duel: { ...duel, blows: duel.blows.map((one) => ({ ...one, from: on(one.from), at: on(one.at) })), raised: duel.raised.map((one) => ({ ...one, c: one.c + c, r: one.r + r })) } }) };
}

/** The same state without what is long in it and moves nobody: the cards that are stuck in somebody, and the cubes they drew out of the floor. */
export function lean(bytes: Uint8Array): Uint8Array { if (bytes.length < HEAD + 40) return bytes; const state = read(bytes); return state?.duel && (state.duel.raised.length || state.duel.stuck.length) ? write({ ...state, duel: { ...state.duel, raised: [], stuck: [] } }) : bytes; }

/** How many coins are thrown for so many BUD: one for ten, two for a hundred, three for a thousand. The coins are always as large. */
export const coinsOf = (bud: number) => Math.min(5, Math.max(1, Math.floor(Math.log10(Math.max(1, bud)) + 1e-9)));
