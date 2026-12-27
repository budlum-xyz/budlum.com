/**
 * What they do besides going somewhere. An act says where the body wants to be
 * at every moment, in degrees and in the measure of the figures, and springs
 * take it there, so that one can go over into another at any time. The layer
 * in the middle of the book stays straight in all of them: only what hangs on
 * it moves, and no knee or elbow bends more than it can.
 */
import type { MienName } from './face.ts';
import { smooth, TAU } from './math.ts';

/** How the body leans and stands, how each arm is held, and how far the pages are open before and behind. `B` is the arm below, beside the spine, `S` the one at the open side: that one can go up along the edge. */
export type Hold = { nod: number; roll: number; turn: number; low: number; side: number; outB: number; swingB: number; bendB: number; outS: number; swingS: number; bendS: number; up: number; front: number; back: number };
export const HOLDS = ['nod', 'roll', 'turn', 'low', 'side', 'outB', 'swingB', 'bendB', 'outS', 'swingS', 'bendS', 'up', 'front', 'back'] as const satisfies readonly (keyof Hold)[];
/** The small signs that come up beside a head: the brand's own, as they are pressed, its sparkle and its heart. */
export type SignKind = 'flower' | 'shut' | 'more' | 'key' | 'book' | 'clock' | 'bell' | 'eye' | 'word' | 'pencil' | 'sparkle' | 'heart' | 'stars';
export type Act = { /** How long it takes. */ long: number; mien: (t: number) => MienName; hold: (t: number) => Partial<Hold>; /** Which sign comes when. */ signs?: readonly (readonly [at: number, sign: SignKind])[]; /** When it speaks. */ talks?: readonly [from: number, to: number]; /** Where it looks. */ gaze?: readonly [x: number, y: number]; /** It jumps a little: when, and how fast. */ hop?: readonly (readonly [at: number, fast: number])[]; /** It goes on until somebody does something. */ stays?: boolean; /** Those round them take part. */ shared?: boolean };
const wave = (t: number, often: number, late = 0) => Math.sin(TAU * often * t + late);
/** Comes in and goes out again. */
const over = (t: number, long: number, a = 0.18, z = 0.3) => smooth(0, a, t) * smooth(long, long - z, t);

export const ACTS = {
  hello: { long: 2.1, mien: (t) => (t < 1.35 ? 'joy' : 'glad'), hop: [[0.12, 46]], talks: [0.3, 1.15], signs: [[0.28, 'word']], hold: (t) => { const k = over(t, 1.95, 0.3, 0.35); return { up: 8 * k, outS: k * (146 + 9 * wave(t, 2.5, 0.6)), bendS: k * 24 * wave(t, 2.5), swingS: k * 7 * wave(t, 2.5, 1), roll: -5 * k + k * 2 * wave(t, 2.5), turn: 5 * k, nod: -3 * k, outB: 10 * k, front: 5 * k, back: 6 * k }; } },
  surprise: { long: 1.35, mien: (t) => (t < 1.05 ? 'surprise' : 'glad'), hop: [[0.07, 60]], signs: [[0.06, 'bell'], [0.12, 'sparkle']], hold: (t) => { const k = smooth(0.03, 0.1, t) * smooth(1.25, 0.72, t); return { nod: -11 * k, outB: 62 * k, outS: 80 * k, up: 5 * k, bendS: -16 * k, bendB: 12 * k, front: 30 * smooth(0.02, 0.08, t) * smooth(0.62, 0.16, t) + 5 * k, back: 34 * smooth(0.02, 0.08, t) * smooth(0.7, 0.16, t) + 6 * k }; } },
  wonder: { long: 3, mien: () => 'wonder', gaze: [0, 0.1], signs: [[0.5, 'eye']], hold: (t) => { const k = over(t, 2.9, 0.5, 0.5); return { nod: -15 * k, low: 0.55 * k, outB: 13 * k, outS: 20 * k, roll: 2.5 * k * wave(t, 0.4), front: 4 * k, back: 5 * k }; } },
  laugh: { long: 1.7, mien: () => 'laugh', signs: [[0.16, 'flower']], hold: (t) => { const k = over(t, 1.6, 0.14, 0.35); return { low: -0.75 * k * Math.abs(wave(t, 2.6)), nod: k * (-8 + 3.5 * wave(t, 5.2)), roll: 2.2 * k * wave(t, 2.6), front: k * (7 + 6 * wave(t, 5.2, 1)), back: k * (8 + 7 * wave(t, 5.2, 2)), outS: 26 * k, bendS: -20 * k, outB: 12 * k }; } },
  love: { long: 2.4, mien: () => 'love', signs: [[0.3, 'heart'], [1.15, 'heart']], hold: (t) => { const k = over(t, 2.3, 0.35, 0.45); return { roll: 8 * k * wave(t, 0.82), side: 1.4 * k * wave(t, 0.82), low: 0.4 * k, up: 3 * k, outS: 24 * k, bendS: -34 * k, outB: 18 * k, turn: 5 * k * wave(t, 0.82, 1), front: 4 * k, back: 5 * k }; } },
  think: { long: 3, mien: (t) => (t < 2.5 ? 'think' : 'glad'), signs: [[0.4, 'more']], hold: (t) => { const k = over(t, 2.8, 0.4, 0.4); return { roll: 6 * k, nod: -3 * k, turn: -8 * k, up: 7 * k, outS: 30 * k, bendS: -40 * k, outB: 7 * k, low: 0.3 * k * wave(t, 0.7) }; } },
  yawn: { long: 3, mien: (t) => (t > 0.35 && t < 1.9 ? 'yawn' : t < 0.35 ? 'calm' : 'glad'), signs: [[0.7, 'clock']], hold: (t) => { const k = smooth(0.15, 0.9, t) * smooth(2.15, 1.75, t); return { nod: -10 * k, low: 1.1 * k - 0.9 * smooth(1.8, 2.05, t) * smooth(2.6, 2.1, t), up: 9 * k, outS: 134 * k, outB: 92 * k, bendS: -8 * k, roll: -4 * k, front: 13 * k, back: 17 * k }; } },
  sleep: { long: 1e6, stays: true, mien: () => 'sleep', signs: [[1.2, 'shut']], hold: (t) => { const k = smooth(0, 1.2, t); const b = wave(t, 0.24); return { nod: k * (13 + 2 * b), low: k * (-1.5 + 0.5 * b), roll: 3 * k, front: k * (1.6 + 1.3 * b), back: k * (2.4 + 2 * b), outB: 3 * k, outS: 2 * k }; } },
  dizzy: { long: 2.3, mien: (t) => (t < 1.9 ? 'dizzy' : 'glad'), signs: [[0.05, 'stars']], hold: (t) => { const k = over(t, 2.2, 0.12, 0.8); return { roll: 9 * k * wave(t, 0.9), nod: 7 * k * wave(t, 0.9, 1.57), side: 1.3 * k * wave(t, 0.9), low: -0.9 * k, outB: 24 * k, outS: 30 * k, front: 6 * k, back: 8 * k }; } },
  dance: { long: 4.2, shared: true, mien: (t) => (t % 2 < 1 ? 'joy' : 'laugh'), hop: [[0.92, 40], [1.84, 40], [2.76, 40], [3.68, 52]], signs: [[0.3, 'sparkle'], [2.2, 'sparkle']], hold: (t) => { const k = over(t, 4.1, 0.2, 0.3); const a = wave(t, 1.087); return { roll: 9 * k * a, side: 1.9 * k * a, low: -1 * k * Math.abs(wave(t, 1.087, 1.57)), turn: 18 * k * wave(t, 0.5435), outB: k * (40 + 28 * a), outS: k * (62 - 44 * a), up: k * (4.5 - 3 * a), bendS: -12 * k, front: k * (6 + 5 * a), back: k * (8 - 6 * a) }; } },
  read: { long: 3, mien: (t) => (t < 2.1 ? 'wonder' : 'laugh'), gaze: [0.1, -0.08], signs: [[0.45, 'book']], hold: (t) => { const k = over(t, 2.8, 0.45, 0.3); return { front: k * (30 + 5 * wave(t, 1.3)), back: k * (7 + 3 * wave(t, 1.3, 2)), nod: 6 * k, turn: -26 * k, up: 4 * k, outS: 44 * k, bendS: k * (-26 + 6 * wave(t, 1.3, 1)), roll: 3 * k }; } },
  wink: { long: 1.5, mien: (t) => (t > 0.25 && t < 1 ? 'wink' : 'glad'), signs: [[0.36, 'sparkle']], hold: (t) => { const k = over(t, 1.4, 0.24, 0.35); return { roll: 7 * k, nod: 3 * k, turn: 7 * k, up: 6 * k, outS: 58 * k, bendS: -32 * k, outB: 8 * k }; } },
  find: { long: 1.9, mien: () => 'joy', hop: [[0.14, 58]], signs: [[0.26, 'key']], hold: (t) => { const k = over(t, 1.75, 0.22, 0.4); return { up: 9 * k, outS: 128 * k, roll: -6 * k, nod: -6 * k, outB: 26 * k, front: 9 * k, back: 11 * k }; } },
  write: { long: 2.6, mien: () => 'think', gaze: [0.12, -0.1], signs: [[0.35, 'pencil']], hold: (t) => { const k = over(t, 2.45, 0.35, 0.35); return { nod: 7 * k, turn: 9 * k, up: 2 * k, outS: k * (46 + 5 * wave(t, 1.9)), bendS: k * (-22 + 11 * wave(t, 3.1)), roll: 2 * k }; } },
} satisfies Record<string, Act>;
export type ActName = keyof typeof ACTS;

/** What somebody finds under their feet, and what else is there. */
export type Scene = { t: number; rest: number; /** What lies on the floor where they stand. */ sign: string | null; /** How many flowers have come along. */ along: number; /** A key falls through the sky. */ falls: boolean; /** Nobody looks at them from outside. */ alone: boolean };
/** Which act the floor asks for. */
const ASKS: Record<string, readonly ActName[]> = { sparkle: ['wonder', 'dance'], heart: ['love'], flower: ['laugh', 'dance'], key: ['find'], cross: ['think'], letter: ['write', 'read'] };
const OWN: readonly ActName[] = ['wonder', 'wink', 'read', 'think', 'dance', 'hello', 'laugh', 'yawn'];
/** What they feel like while nobody tells them where to go. */
export class Mood {
  private next = 2.4; private last: ActName | null = null; private met = 0; private turn = 0; private asked = ''; private readonly luck: () => number;
  constructor(luck: () => number) { this.luck = luck; }
  /** Somebody walks on: the next thing begins from the beginning. */
  reset() { this.next = 1.5 + this.luck() * 1.2; this.turn = 0; this.asked = ''; }
  step({ rest, sign, along, falls, alone }: Scene): ActName | null {
    if (rest < 0.7) { this.met = Math.min(this.met, along); return null; } const say = (one: ActName, after: number): ActName => { this.last = one; this.next = rest + ACTS_LONG[one] + after; return one; };
    if (falls) return say('wonder', 2); if (along > this.met && rest > 1) { this.met = along; if (this.luck() < 0.6) return say(this.luck() < 0.5 ? 'hello' : 'love', 3); }
    if (rest < this.next || alone) return null; this.turn += 1;
    const asks = sign ? ASKS[sign.length === 1 ? 'letter' : sign] : undefined; if (asks && this.asked !== sign) { this.asked = sign as string; return say(asks[Math.floor(this.luck() * asks.length)], 2.5 + this.luck() * 2); }
    if (this.turn > 7 && rest > 38) return say('sleep', 0); for (let k = 0; k < 6; k++) { const one = OWN[Math.floor(this.luck() * OWN.length)]; if (one === this.last || (one === 'yawn' && rest < 14) || (one === 'hello' && rest > 12)) continue; return say(one, 2.2 + this.luck() * 3.4); } return null;
  }
}
const ACTS_LONG: Record<ActName, number> = Object.fromEntries(Object.entries(ACTS).map(([name, act]) => [name, act.long])) as Record<ActName, number>;
