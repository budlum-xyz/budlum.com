/**
 * The rules of those who play against each other, as numbers and nothing else.
 * Everybody keeps their own life: whoever is hit says so, and nobody says it
 * for them. A life has ten cubes, and a cube four petals: a petal is the
 * smallest thing one can lose. Each of the four is strong in one thing and has
 * something that holds them back.
 */
import type { V3 } from './math.ts';
import type { Blow, BlowKind, Duel, Raised, Stuck } from './state.ts';

export type Kin = 'lubo' | 'bordo' | 'green' | 'white';
/** A whole life, in petals; and what each blow costs: a card half a cube, and the rest what whoever strikes is able to. */
export const WHOLE = 40; export const COSTS: Record<BlowKind, number> = { card: 2, strike: 1, pen: 2, fist: 4, claw: 2, rope: 8 };
/** What flowers give back: to whoever strokes one, and to whoever lies among them. */
export const STROKES = 2; export const RESTS = 4;
/** How near Lubo has to be for his large fist, and how much further whoever is struck may have gone meanwhile; and how far each of the strong things reaches. */
export const REACH = 40; export const LATE = 14; export const STRONG = { rope: [26, 185], fan: 325, claw: 380 } as const;
/** So long each of them needs until they can do again what only they can do: until then a click is a card, whoever stands there. */
export const COOLS: Record<Kin, number> = { lubo: 10, bordo: 30, green: 10, white: 10 };
/** So often somebody has to pull at what holds them, one after another: whoever waits longer than this between two of them begins anew. Nothing else lets them go. */
export const TUGS = 5; export const SOON = 1.2;
/** After so many moves the floor wants something back from Lubo. A blow with his large hand counts for two. */
export const MOVES = 4; /** And at every so manieth blow the black book is tired, and goes down on its knees. */ export const KNEELS = 4;
/** So long after only one is left standing everybody begins anew. */
export const ANEW = 20; /** How long a card stays in a cover. */ export const STAYS = 30;
/** Where the four cards of Stella go, in degrees from where she looks. */
export const FAN = [0, -10, 10, -20] as const;

type Said = Blow & { t: number }; type Card = Stuck & { t: number };
export class Duelist {
  life = WHOLE; round = 0; readonly stuck: Card[] = []; private blows: Said[] = []; private n = 0; private moves = 0; private struck = 0; private readonly did: Partial<Record<Kin, number>> = {};
  get lost(): boolean { return this.life <= 0; }
  /** Say what was done, so that the others see it. */
  say(t: number, kind: BlowKind, to: string | null, from: V3, at: V3, bend = 0): number { this.n = (this.n + 1) & 255; this.blows.push({ n: this.n, kind, ago: 0, to, from, at, bend, t }); return this.n; }
  /** Lubo did something that takes strength. Says whether the floor holds him for it. */
  moved(many = 1): boolean { this.moves += many; if (this.moves < MOVES) return false; this.moves = 0; return true; }
  /** Whether they can do now what only they can do; and that they have just done it. */
  ready(kin: Kin | null, t: number): kin is Kin { return kin !== null && t - (this.did[kin] ?? -1e9) >= COOLS[kin]; }
  spent(kin: Kin, t: number) { this.did[kin] = t; }
  /** Somebody was hit: what comes of it. */
  hurt(petals: number, kin: Kin | null): 'lost' | 'kneels' | 'hit' | null { if (this.lost) return null; this.life = Math.max(0, this.life - petals); if (this.lost) return 'lost'; if (kin === 'white') { this.struck += 1; if (this.struck % KNEELS === 0) return 'kneels'; } return 'hit'; }
  /** Says whether it did them any good. */
  heal(petals: number): boolean { if (this.lost || this.life >= WHOLE) return false; this.life = Math.min(WHOLE, this.life + petals); return true; }
  sticks(t: number, card: Omit<Stuck, 'ago'>) { this.stuck.push({ ...card, ago: 0, t }); if (this.stuck.length > 8) this.stuck.shift(); }
  anew(round: number) { this.life = WHOLE; this.round = round & 255; this.stuck.length = 0; this.moves = 0; this.struck = 0; }
  /** What the others have to know now. */
  told(t: number, carries: number, tries: number, raised: readonly Raised[]): Duel { while (this.stuck.length && t - this.stuck[0].t > STAYS) this.stuck.shift(); this.blows = this.blows.filter((one) => t - one.t < 4); return { life: this.life, round: this.round, carries, tries, raised, blows: this.blows.map(({ t: at, ...one }) => ({ ...one, ago: t - at })), stuck: this.stuck.map(({ t: at, ...one }) => ({ ...one, ago: t - at })) }; }
}
/** Which of two games is the later one: they are counted round. */
export const later = (a: number, b: number) => { const d = (a - b) & 255; return d > 0 && d < 128; };
/** Whether the game is over: at least two play it, and at most one of them still stands. */
export const over = (lives: readonly number[]) => lives.length > 1 && lives.filter((life) => life > 0).length <= 1;
/** When Ebysa sees somebody next who is not there, so many seconds from now; and how long. */
const AFTER = [12, 18, 6, 40, 36, 24, 9, 30] as const; export const ASTRAY = 4; export const nextAstray = (luck: number) => AFTER[Math.floor(luck * AFTER.length) % AFTER.length];
/** Stella does not see what is far from her: up to the first of these everything is as it is, and from the last on it is nothing but large points. How large those become, of the height of the picture. */
export const FAR_SIGHT = [165, 218, 293] as const; export const POINT = 1 / 60;
/** How large a point is for somebody's eyes, so far away from them: nothing where they see everything. Every step is twice as large as the one before, so that the small ones lie in the large ones. */
export const pointOf = (kin: Kin | null, far: number) => (kin !== 'green' || far < FAR_SIGHT[0] ? 0 : far < FAR_SIGHT[1] ? POINT / 4 : far < FAR_SIGHT[2] ? POINT / 2 : POINT);
/** So long somebody has to look at one of the others until a card flies straight at them; so long they may slip off; and so long it takes until it is forgotten. */
export const FOCUS = 1.8; export const SLIPS = 0.6; export const FORGETS = 2.4;
/** How far to the side a card flies, for somebody who has looked at whom they mean for so long. */
export const bends = (luck: number, focus: number) => (0.62 + 0.3 * luck) * (1 - 0.95 * focus);
