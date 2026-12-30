/**
 * Everybody in the game sees everybody, also those their own device has no way
 * to. The app says where somebody is to the devices it is connected to, and to
 * no other: of three of whom two cannot reach each other, those two would never
 * meet, and nobody is connected to three hundred. So whoever hears somebody
 * says it on to those who do not.
 *
 * It goes in what a page says of its own user anyway, behind their state, where
 * a page from before does not look:
 *
 *   the state, then
 *   the how manieth it is (4), a mark, whether what follows names who is heard (1)
 *   how many are heard here without anybody between (1), and four bytes of each
 *   whoever is carried: eight bytes of who (8), the how manieth it is (4), how
 *   old in tenths of a second (1), how long (2), and their state as they said it;
 *   nothing of it when they have left
 *   how long all of this is (2), and what it is called (2)
 *
 * Nobody is carried where everybody hears them, so among a few who all have a
 * way to each other nothing goes but the list of who is heard. What somebody
 * says of themselves stands before what others say of them, and each state is
 * said on once: what is old goes no further.
 */
import { lean, read, shortOf } from '../soon/state.ts';

type Bytes = Uint8Array<ArrayBuffer>;
/** The most the app takes in one go, and how much of it whoever is carried may need. */
export const MOST = 1024; const NAMED = 0xc5; const NAME = 0x9a; const FOOT = 4; const HEAD = 6; const ONE = 15; const MARK = 4;
/** Nobody hears of somebody in milliseconds: directly for so long, or at all; and how old something carried may be. */
const DIRECT = 2500; const GONE = 14_000; const OLD = 5000;
/** How often somebody is said on while they move, while they stand, and when nothing of them is new; and how often it is said who is heard. */
const MOVES = 95; const STANDS = 380; const AGAIN = 900; const LISTS = 1000;
/** So many who said it already are enough, and so long after a page said something itself it says something for others. */
const ENOUGH = 3; const QUIET = 250; const PACE = 100;
/** Somebody left when they were heard until then; a way that is lost is noticed so much later. */
const LEFT = 6000;
/** Of more than so many what is long is left out. */
const MANY = 8;

type One = {
  /** Their whole address, once it is known. */ id: string; short: string; mark: number;
  /** The how manieth state this is, or 0 where their page does not count them; when it was said; and the state. Without one they have left. */ seq: number; at: number; state: Uint8Array | null; moves: boolean; /** The count they said last themselves. */ said: number;
  /** When they were heard with nobody between, and when the page was told of them. */ direct: number; told: number;
  /** Whom they hear, as they say; nothing when their page does not carry. */ hears: Set<number> | null;
  /** The state that was said on last, when, and how often others said on the one there is. */ gave: number; gaveAt: number; heard: number;
};
type Ears = { hear: (id: string, state: Uint8Array) => void; left: (id: string) => void; /** The whole address that begins so. */ find: (short: string) => string | null; /** Say it to all this device has a way to. */ say: (body: Uint8Array) => void };

const after = (a: number, b: number) => ((a - b) | 0) > 0;
const bytesOf = (short: string) => Uint8Array.from({ length: 8 }, (_, i) => parseInt(short.slice(i * 2, i * 2 + 2), 16));
const markOf = (short: string) => parseInt(short.slice(8, 16), 16) >>> 0;
/** Whether they go somewhere: their state says how fast, and whether they are in the air. */
const goes = (state: Uint8Array) => state.length > 9 && ((state[2] & 1) > 0 || state[8] + state[9] * 256 > 100);

/** What came apart: the state of whoever said it, and what is behind it. */
export function apart(body: Uint8Array): { state: Uint8Array; behind: Uint8Array | null } {
  const end = body.length; if (end < FOOT + HEAD || body[end - 2] !== NAMED || body[end - 1] !== NAME) return { state: body, behind: null };
  const long = body[end - 4] | (body[end - 3] << 8); if (long < FOOT + HEAD || long > end) return { state: body, behind: null };
  // A state from before may end like this by chance: what is behind one has to come out even, and what is before it has to be a state.
  const state = body.subarray(0, end - long); const behind = body.subarray(end - long, end - FOOT); if (behind[4] > 1 || (!behind[4] && behind[5])) return { state: body, behind: null };
  let at = HEAD + behind[5] * MARK; while (at + ONE <= behind.length) at += ONE + (behind[at + 13] | (behind[at + 14] << 8));
  return at === behind.length && read(state) ? { state, behind } : { state: body, behind: null };
}

export class Carry {
  private readonly all = new Map<string, One>(); private readonly me: string; private readonly ears: Ears; private readonly now: () => number; private readonly clock: () => number;
  private own: Uint8Array | null = null; private seq = 0; private saidAt = -1e9; private ownAt = -1e9; private listed = -1e9; private lists = '';
  constructor(me: string, ears: Ears, now: () => number = () => performance.now(), clock: () => number = () => Date.now()) { this.me = shortOf(me); this.ears = ears; this.now = now; this.clock = clock; }

  /** How many are known of, and whether this page hears them itself. */
  get many() { return this.all.size; }
  hearsItself(id: string) { const one = this.all.get(shortOf(id)); return !!one && this.now() - one.direct < DIRECT; }

  private one(short: string, id: string): One { let one = this.all.get(short); if (!one) { one = { id, short, mark: markOf(short), seq: 0, at: -1e9, state: null, moves: false, said: -1, direct: -1e9, told: -1e9, hears: null, gave: -1, gaveAt: -1e9, heard: 0 }; this.all.set(short, one); } return one; }
  private tells(one: One, seq: number, at: number, state: Uint8Array | null) {
    one.seq = seq; one.at = at; one.state = state; one.heard = 0; one.moves = state !== null && goes(state); one.told = this.now(); if (state) this.ears.hear(one.id, state); else this.ears.left(one.id);
  }

  /** Somebody said this of themselves. */
  came(id: string, body: Uint8Array) {
    const short = shortOf(id); if (short === this.me) return; const t = this.now(); const { state, behind } = apart(body); const one = this.one(short, id);
    // Their page is from before this one: it is heard, and what it says is no one's to say on.
    if (!behind) { one.direct = t; one.hears = null; one.seq = 0; one.at = t; one.state = null; one.told = t; this.ears.hear(id, state); return; }
    const view = new DataView(behind.buffer, behind.byteOffset, behind.byteLength); const seq = view.getUint32(0, true); const silent = t - one.direct > DIRECT; one.direct = t;
    const next = !one.seq || after(seq, one.seq) ? seq : (one.seq + 1) >>> 0;
    // Said again it only means that they are still there. Those who hear it only over others are to know that too, so it counts as one more: only whoever hears them can say so, and nobody is kept by word that goes round.
    if (seq === one.said) { if (!one.state || t - one.told > 2000) this.tells(one, next, t, state.slice()); }
    // It may have come sooner over somebody else.
    else { one.said = seq; if (one.state && seq === one.seq) one.at = t; else if (!(silent && one.state && one.at > t - DIRECT && after(one.seq, seq))) this.tells(one, next, t, state.slice()); }
    let at = HEAD; if (behind[4] & 1) { const many = behind[5]; if (behind.length < at + many * MARK) return; const hears = new Set<number>(); for (let i = 0; i < many; i++, at += MARK) hears.add(view.getUint32(at, true)); one.hears = hears; }
    else one.hears ??= new Set();
    while (at + ONE <= behind.length) {
      const long = view.getUint16(at + 13, true); if (at + ONE + long > behind.length) break; let who = ''; for (let i = 0; i < 8; i++) who += behind[at + i].toString(16).padStart(2, '0');
      this.carried(who, view.getUint32(at + 8, true), t - behind[at + 12] * 100, long ? behind.subarray(at + ONE, at + ONE + long) : null); at += ONE + long;
    }
    this.goesOn();
  }
  /** Somebody else said this of them. */
  private carried(short: string, seq: number, at: number, state: Uint8Array | null) {
    if (short === this.me) return; const t = this.now(); if (t - at > OLD) return; const had = this.all.get(short); if (had && seq === had.seq) { had.heard += 1; return; }
    // What they say themselves is heard here, and nothing else is needed.
    if (had && t - had.direct < DIRECT) return; if (had && had.at > t - OLD && !after(seq, had.seq)) return;
    if (!state && !had) return; const id = had?.id ?? this.ears.find(short); if (!id) return; this.tells(this.one(short, id), seq, at, state?.slice() ?? null);
  }
  /** The app says that they left, or that nothing is heard of them any more. */
  gone(id: string) {
    const one = this.all.get(shortOf(id)); if (!one) { this.ears.left(id); return; } const t = this.now(); const silent = t - one.direct; one.direct = -1e9; one.hears = null;
    // The way to them is lost, and they are still seen by somebody else.
    if (silent > LEFT && one.state && t - one.at < OLD) return; if (!one.seq) { this.all.delete(one.short); this.ears.left(id); return; }
    // Kept a while: what others still say of them is from before.
    if (!one.state) return;
    // It is more than anybody can have counted meanwhile, and less than they say when they are back.
    this.tells(one, (one.seq + 40) >>> 0, t, null); this.goesOn();
  }

  /** Whether somebody here does not hear them, as far as it is known. */
  private lacking(one: One, near: readonly One[]) { return near.some((other) => other !== one && !(other.hears as Set<number>).has(one.mark)); }
  private near(t: number): One[] { const near: One[] = []; for (const one of this.all.values()) { if (t - Math.max(one.at, one.direct) > GONE) this.all.delete(one.short); else if (one.hears && t - one.direct < GONE) near.push(one); } return near; }
  /** Who is to be said on now, those first who waited longest. */
  private due(t: number): One[] {
    const near = this.near(t); if (!near.length) return []; const all: [One, number][] = [];
    for (const one of this.all.values()) {
      if (!one.seq || t - one.at > OLD) continue; const fresh = one.gave !== one.seq; const since = t - one.gaveAt; const gap = !fresh ? AGAIN : !one.state ? 0 : one.moves ? MOVES : STANDS;
      if (since < gap || (fresh && one.heard >= ENOUGH && since < AGAIN) || !this.lacking(one, near)) continue; all.push([one, since / Math.max(20, gap)]);
    }
    return all.sort((a, b) => b[1] - a[1]).map(([one]) => one);
  }
  /** Whether somebody waits to be said on: then this user is said as often as if they walked. */
  get busy(): boolean { return this.due(this.now()).some((one) => one.gave !== one.seq); }

  /** This user's state, to everybody. */
  say(state: Uint8Array) { this.own = state; this.ownAt = this.now(); this.seq = Math.max(this.seq + 1, Math.floor(this.clock() / 20) % 2 ** 32) >>> 0; this.send(); }
  /** This user is there no more. */
  end() { this.own = null; this.all.clear(); }
  /** What others are to hear waits for nobody who stands still, or whose page is behind another one. */
  private goesOn() { const t = this.now(); if (!this.own || t - this.ownAt < QUIET || t - this.saidAt < PACE || !this.busy) return; this.send(); }

  private send() {
    if (!this.own) return; const t = this.now(); this.saidAt = t; const due = this.due(t); const own = this.own; const room = MOST - own.length - FOOT - HEAD; if (room < 0) { this.ears.say(own); return; }
    const out = new Uint8Array(MOST); const view = new DataView(out.buffer); out.set(own); const from = own.length; view.setUint32(from, this.seq, true); let at = from + HEAD; const end = MOST - FOOT;
    const direct = [...this.all.values()].filter((one) => t - one.direct < DIRECT && one.hears).slice(0, 255); const lists = direct.map((one) => one.short).join();
    if ((t - this.listed >= LISTS || lists !== this.lists) && at + direct.length * MARK <= end) { this.listed = t; this.lists = lists; out[from + 4] = 1; out[from + 5] = direct.length; for (const one of direct) { view.setUint32(at, one.mark, true); at += MARK; } }
    for (const one of due) {
      let state = one.state ?? new Uint8Array(); if (due.length > MANY || at + ONE + state.length > end) state = lean(state); if (at + ONE + state.length > end) continue;
      out.set(bytesOf(one.short), at); view.setUint32(at + 8, one.seq, true); out[at + 12] = Math.min(255, Math.round((t - one.at) / 100)); view.setUint16(at + 13, state.length, true); out.set(state, at + ONE); at += ONE + state.length; one.gave = one.seq; one.gaveAt = t;
    }
    view.setUint16(at, at + FOOT - from, true); out[at + 2] = NAMED; out[at + 3] = NAME; this.ears.say(out.slice(0, at + FOOT) as Bytes);
  }
}
