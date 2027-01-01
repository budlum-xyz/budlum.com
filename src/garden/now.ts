/**
 * What is worth something only now, and goes from device to device on a way of
 * its own: where everybody is in the game of a garden, and what a call says
 * and shows. One socket to the app carries all of it for this page, in bytes,
 * and it is there as long as somebody holds it:
 *
 *   what it is (1 byte), the garden (8), then what is said
 *
 * Nothing of it is asked for again: whatever comes too late is worth nothing.
 */
import { isLively, lively_ } from './local.ts';

/** Where somebody is in the game: a member (32) and their state; from this page the state alone. */
export const LAND = 1;
/** That they left it: a member (32), or nothing for this user. */
export const LEFT = 2;
/** A piece of a call: its session (32), whose it is (32), how long (4), the piece, and its symbol for whoever looks; from this page the session and the piece. */
export const CALL = 3;
/** Whether this page looks at the symbols of a call: its session (32), and one or nothing. */
export const LOOKS = 4;
/** The symbol of one's own piece: the session (32) and the symbol. */
export const SYMBOL = 5;
/** A way could not carry all of it: the next picture of the call (32) has to be a whole one. */
export const WHOLE = 6;
/** This page was too slow, and something of everybody is missing. */
export const MISSED = 7;
/** On which lot of the land this user is now: two whole numbers (4, 4), so that the app knows who is near; nothing for somebody who is not out there. */
export const LOT = 8;
/** What somebody looks like in the game: who (32), the eight bytes it is named by there, and what it says. One of the four has no name, and says which it is. */
export const WEARS = 9;

type Bytes = Uint8Array<ArrayBuffer>;
type Ear = (body: Bytes, garden: string) => void;
const ears = new Map<number, Set<Ear>>(); const opened = new Set<() => void>();
type Way = ReturnType<typeof lively_>; let way: Way | null = null; /** One that is not open yet. */ let coming: Way | null = null; let holders = 0; let again: number | undefined; let there = false; let waiting = 250;

/** Sixty-four hexadecimal digits, or sixteen, as bytes; and back. */
export const bytesOf = (hex: string, long: number): Bytes => { const plain = hex.replace(/^0x/, '').padStart(long * 2, '0'); return Uint8Array.from({ length: long }, (_, i) => parseInt(plain.slice(i * 2, i * 2 + 2), 16)); };
export const hexOf = (bytes: Uint8Array) => { let text = '0x'; for (const byte of bytes) text += byte.toString(16).padStart(2, '0'); return text; };

const hears = (bytes: Bytes) => { if (bytes.length < 9) return; const body = bytes.subarray(9); const garden = hexOf(bytes.subarray(1, 9)); for (const ear of [...(ears.get(bytes[0]) ?? [])]) ear(body, garden); };
/** One way. It is the one that is spoken on from when it opens: whichever was there before goes a moment later, so that nobody is out of the game meanwhile. */
function opens() {
  const before = way; const mine: Way = lively_((bytes) => { if (way === mine || (!way && coming === mine)) hears(bytes); }, () => { if (coming === mine) coming = null; way = mine; there = true; waiting = 250; if (before) window.setTimeout(() => before.close(), 900); for (const on of [...opened]) on(); },
    () => { if (coming === mine) { coming = null; if (way) return; } else if (way !== mine) return; way = null; there = false; window.clearTimeout(again); again = window.setTimeout(wakeNow, waiting); waiting = Math.min(4000, waiting * 2); }); coming = mine;
}
/** Open it, where somebody holds it and it is not open: called as well when the app is known to have it. */
export function wakeNow() { window.clearTimeout(again); if (way || coming || !holders || !isLively()) return; opens(); }
/** Open another one in its place: whoever is not heard over this one may be heard over that. */
export function freshNow() { if (!holders || !isLively() || coming) return; if (way && there) opens(); else wakeNow(); }

/** Hold the way open until the answer is called. `on` is called whenever it has opened: what was said before is forgotten there. */
export function holdNow(on?: () => void): () => void {
  let held = true; holders += 1; if (on) { opened.add(on); if (there) on(); } wakeNow();
  return () => { if (!held) return; held = false; if (on) opened.delete(on); holders -= 1; if (holders) return; window.clearTimeout(again); coming?.close(); way?.close(); coming = null; way = null; there = false; };
}
export function hearNow(kind: number, ear: Ear): () => void { const all = ears.get(kind) ?? new Set<Ear>(); ears.set(kind, all); all.add(ear); return () => { all.delete(ear); }; }
/** Say it. False when the way is not open: then it is gone, or goes another way. */
export function sayNow(kind: number, garden: string, ...parts: Uint8Array[]): boolean {
  if (!way || !there) return false; const out = new Uint8Array(9 + parts.reduce((long, part) => long + part.length, 0));
  out[0] = kind; out.set(bytesOf(garden, 8), 1); let at = 9; for (const part of parts) { out.set(part, at); at += part.length; } return way.send(out);
}
/** How many bytes the app has not taken yet. */
export const waitsNow = () => way?.waits() ?? 0;
