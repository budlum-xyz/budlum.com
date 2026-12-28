/**
 * What somebody in the shared garden says of themselves, ten times a second
 * and in as few bytes as it takes: who they are, where, which way and how fast,
 * and what they began to do. Whoever hears it moves them from there by their
 * own legs. Nothing in it is a word, and nothing in it is kept.
 */
import { TAU } from './math.ts';

/** Coins that one gives to another: the how manieth gift it is, to whom, by the first eight bytes of their address, and how many. */
export type Gift = { n: number; to: string; coins: number };
export type State = {
  /** Which of the four. */ who: number; /** Off the floor, and whether the leap is still held. */ air: boolean; held: boolean;
  x: number; y: number; z: number; yaw: number; speed: number;
  /** How often they leapt so far, and how often they began to do something, each counted round; and what that is, or nothing. */ leaps: number; deeds: number; act: number | null;
  gifts: readonly Gift[];
};

const VERSION = 1; const HEAD = 22; const GIFT = 10; const GIFTS = 4;
/** Nobody walks further than this: then the numbers would no longer say where exactly. */
const FAR = 4e6; const HIGH = 1000; const FAST = 400;
const fits = (v: number, low: number, high: number) => Math.min(high, Math.max(low, Number.isFinite(v) ? v : 0));

/** The first eight bytes of an address, as sixteen digits. */
export const shortOf = (address: string) => address.replace(/^0x/, '').slice(0, 16).toLowerCase().padEnd(16, '0');

export function write(state: State): Uint8Array {
  const gifts = state.gifts.slice(-GIFTS); const out = new Uint8Array(HEAD + gifts.length * GIFT); const view = new DataView(out.buffer); const turn = Math.atan2(Math.sin(state.yaw), Math.cos(state.yaw));
  out[0] = VERSION; out[1] = state.who; out[2] = (state.air ? 1 : 0) | (state.held ? 2 : 0); out[3] = state.leaps & 255; out[4] = state.act === null ? 0 : state.act + 1; out[5] = state.deeds & 255;
  view.setInt16(6, Math.round((turn / TAU) * 65534), true); view.setUint16(8, Math.round(fits(state.speed, 0, FAST) * 100), true); view.setFloat32(10, fits(state.x, -FAR, FAR), true); view.setFloat32(14, fits(state.z, -FAR, FAR), true); view.setUint16(18, Math.round(fits(state.y, 0, HIGH) * 64), true); out[20] = gifts.length;
  gifts.forEach((gift, i) => { const at = HEAD + i * GIFT; out[at] = gift.n & 255; const to = shortOf(gift.to); for (let k = 0; k < 8; k++) out[at + 1 + k] = parseInt(to.slice(k * 2, k * 2 + 2), 16); out[at + 9] = gift.coins; }); return out;
}
/** Nothing when it is not a state, or one of a later page that this one cannot read. */
export function read(bytes: Uint8Array): State | null {
  if (bytes.length < HEAD || bytes[0] !== VERSION || bytes[1] > 3 || bytes[20] > GIFTS || bytes.length < HEAD + bytes[20] * GIFT) return null; const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const [x, z] = [view.getFloat32(10, true), view.getFloat32(14, true)]; if (!(Math.abs(x) <= FAR && Math.abs(z) <= FAR)) return null;
  const gifts = Array.from({ length: bytes[20] }, (_, i): Gift => { const at = HEAD + i * GIFT; let to = ''; for (let k = 0; k < 8; k++) to += bytes[at + 1 + k].toString(16).padStart(2, '0'); return { n: bytes[at], to, coins: Math.min(5, bytes[at + 9]) }; });
  return { who: bytes[1], air: (bytes[2] & 1) > 0, held: (bytes[2] & 2) > 0, leaps: bytes[3], act: bytes[4] ? bytes[4] - 1 : null, deeds: bytes[5], yaw: (view.getInt16(6, true) / 65534) * TAU, speed: Math.min(FAST, view.getUint16(8, true) / 100), x, z, y: Math.min(HIGH, view.getUint16(18, true) / 64), gifts };
}

/** How many coins are thrown for so many BUD: one for ten, two for a hundred, three for a thousand. The coins are always as large. */
export const coinsOf = (bud: number) => Math.min(5, Math.max(1, Math.floor(Math.log10(Math.max(1, bud)) + 1e-9)));
