/**
 * Who is writing right now. It is worth something only now, so it goes from
 * device to device on the way the game has: whoever is in the game says it
 * beside where they are, and whoever is not says only this.
 *
 * Everybody of a group who is here hears it. So of a chat of two it says no
 * more than eight bytes that only those two can tell apart: the others see
 * that somebody writes, and neither where nor to whom.
 *
 * In the same way everybody of a group hears who is in its call, so that
 * whoever comes later finds it and can join.
 */
import { useEffect, useState } from 'react';
import { read } from '../soon/state.ts';
import { isLively } from './local';
import { hearNow, hexOf, holdNow, LAND, LEFT, sayNow } from './now.ts';

/** The first byte of what says only this. Where somebody is begins with another one. */
export const WRITES = 2; const PLACE = 8;
/** The first byte of what says that somebody is in the call of the group, and the last one of what says that they write there meanwhile: the app lets only one of two through; so often it is said, and so long after the last time they are not in it any more. Something goes through every three seconds. */
export const CALLS = 3; const SAID = 1500; const HUNG = 8000;
/** Nobody writes any more so long after their last letter; so often it is said meanwhile; and so long nothing has to be heard until it is over. */
const RESTS = 3500; const AGAIN = 1200; const OVER = 4500;

type Bytes = Uint8Array<ArrayBuffer>;
const EVERYBODY: Bytes = new Uint8Array(PLACE).fill(1);
/** Where somebody writes, as it is said: to everybody, or in a chat, whose name nobody learns from it. */
export async function placeOf(garden: string, session: string | null): Promise<Bytes> { if (!session) return EVERYBODY; const said = new TextEncoder().encode(`writes ${garden} ${session.replace(/^0x/, '')}`); return new Uint8Array(await crypto.subtle.digest('SHA-256', said)).slice(0, PLACE); }
/** What of a frame says it, if anything does: `alone` when they say nothing else, and are in no game. */
export function placeIn(state: Uint8Array): { place: string | null; alone: boolean } | null { if (state[0] === WRITES) return state.length === 1 + PLACE || state.length === 2 + PLACE ? { place: hexOf(state.subarray(1, 1 + PLACE)), alone: true } : null; const game = read(state); return game && { place: game.writes ?? null, alone: false }; }

/* What this user writes. */
let own: { garden: string; session: string | null; place: Bytes | null; until: number } | null = null; let playing: string | null = null; let timer = 0;
/** This page is in the game of a group now, or in none: there the game says it. */
export function writesFrom(garden: string | null) { playing = garden; }
/** Where this user writes now, for the game. */
export const writesNow = (garden: string): Uint8Array | null => (own && own.garden === garden && own.until > Date.now() ? own.place : null);
/** Say where this user writes, and that they are in the call when they are: outside the game that is all of it. */
function says(garden: string, place: Uint8Array | null) { const calls = callsNow(garden); if (place) sayNow(LAND, garden, Uint8Array.of(WRITES), place, calls ? Uint8Array.of(CALLS) : new Uint8Array()); else if (calls) sayNow(LAND, garden, Uint8Array.of(CALLS, 1)); }
function tell() { window.clearTimeout(timer); if (!own) return; const { garden, place, until } = own; if (until <= Date.now()) { ends(garden); return; } if (place && playing !== garden) says(garden, place); timer = window.setTimeout(tell, AGAIN); }
function ends(garden: string) { if (own?.garden !== garden) return; const said = own.place !== null; own = null; window.clearTimeout(timer); if (!said || playing === garden) return; if (callsNow(garden)) says(garden, null); else sayNow(LEFT, garden); }
/** A letter was written there, or nothing is left of what was. */
export function writes(garden: string, session: string | null, some: boolean) {
  if (!isLively()) return; if (!some) { if (own?.garden === garden && own.session === session) ends(garden); return; } const until = Date.now() + RESTS;
  if (own && own.garden === garden && own.session === session) { own.until = until; return; } if (own) ends(own.garden); const mine = { garden, session, place: null as Bytes | null, until }; own = mine; void placeOf(garden, session).then((place) => { if (own !== mine) return; mine.place = place; tell(); }, () => undefined);
}

/* The call this user is in. */
let calling: { garden: string; over: () => void } | null = null;
/** This user is in the call of a group now, or in none. In its game the game says it. */
export function callsIn(garden: string | null) {
  if (calling?.garden === garden) return; calling?.over(); calling = null; if (!garden || !isLively()) return;
  const tells = () => { if (playing !== garden) says(garden, writesNow(garden)); }; const lets = holdNow(tells); const clock = window.setInterval(tells, SAID);
  calling = { garden, over: () => { window.clearInterval(clock); if (playing !== garden) sayNow(LEFT, garden); lets(); } }; tells();
}
/** Whether this user is in the call of this group, for the game. */
export const callsNow = (garden: string) => calling?.garden === garden;

/* What the others write. */
type Writer = { place: string | null; alone: boolean; at: number }; const others = new Map<string, Map<string, Writer>>(); const watchers = new Set<() => void>(); const changed = () => watchers.forEach((watch) => watch());
/** Who is in the call of each group, and when they said so last. */
const callers = new Map<string, Map<string, number>>();
function hears(garden: string, member: string, state: Uint8Array) {
  const only = state[0] === CALLS && state.length === 2; const writing = state[0] === WRITES; const called = only || (writing && state.length === 2 + PLACE); const inGame = !only && !writing && read(state); const all_ = callers.get(garden) ?? new Map<string, number>(); callers.set(garden, all_); const was = all_.has(member);
  if (called || (inGame && inGame.calls)) { all_.set(member, Date.now()); if (!was) changed(); } else if ((inGame || writing) && was) { all_.delete(member); changed(); }
  /* They write no more. */ if (only) { const one = others.get(garden)?.get(member); if (one?.place) { one.place = null; changed(); } return; } const said = placeIn(state); if (!said) return; const all = others.get(garden) ?? new Map<string, Writer>(); others.set(garden, all); const had = all.get(member); all.set(member, { ...said, at: Date.now() }); if (had?.place !== said.place || had.alone !== said.alone) changed(); }
/** What somebody wrote is there: they write no more until they are heard to. */
export function wrote(garden: string, member: string) { const one = others.get(garden)?.get(member); if (one?.place) { one.place = null; changed(); } }
let ears: (() => void)[] | null = null; let held = 0;
/** Listen as long as somebody wants to know. */
function listens(): () => void {
  held += 1; ears ??= [holdNow(), hearNow(LAND, (body, garden) => { if (body.length > 33) hears(garden, hexOf(body.subarray(0, 32)), body.subarray(32)); }), hearNow(LEFT, (body, garden) => { if (body.length < 32) return; const member = hexOf(body.subarray(0, 32)); const [wrote_, called] = [others.get(garden)?.delete(member), callers.get(garden)?.delete(member)]; if (wrote_ || called) changed(); })];
  return () => { held -= 1; if (held) return; ears?.forEach((over) => over()); ears = null; others.clear(); callers.clear(); };
}
/** Hear what is said in this group for as long as somebody wants to know, and forget what is over. */
function useHearing(garden: string, listening: boolean) {
  const [, setTurn] = useState(0); useEffect(() => {
    if (!listening) return; const again = () => setTurn((n) => n + 1); const over = listens(); watchers.add(again);
    const clock = window.setInterval(() => { const now = Date.now(); let late = false; for (const one of others.get(garden)?.values() ?? []) if (one.place && now - one.at > OVER) { one.place = null; late = true; } for (const [member, at] of callers.get(garden) ?? []) if (now - at > HUNG) { callers.get(garden)?.delete(member); late = true; } if (late) changed(); }, 1000);
    return () => { watchers.delete(again); window.clearInterval(clock); over(); };
  }, [garden, listening]);
}
/** Whoever writes in this chat now, and whoever is heard of only because they write or are in a call: those are in no game. */
export function useWriting(garden: string, session: string | null, wants = true): { here: readonly string[]; alone: ReadonlySet<string> } {
  const [place, setPlace] = useState<string | null>(null); const listening = wants && isLively(); useHearing(garden, listening);
  useEffect(() => { let here = true; setPlace(null); if (listening) void placeOf(garden, session).then((found) => { if (here) setPlace(hexOf(found)); }, () => undefined); return () => { here = false; }; }, [garden, session, listening]);
  const all = others.get(garden) ?? new Map<string, Writer>(); const only = [...(callers.get(garden)?.keys() ?? [])].filter((member) => !all.has(member));
  return { here: place ? [...all].filter(([, one]) => one.place === place).map(([member]) => member) : [], alone: new Set([...[...all].filter(([, one]) => one.alone).map(([member]) => member), ...only]) };
}
/** Whoever is in the call of this group now, but this user. */
export function useInCall(garden: string): readonly string[] { useHearing(garden, isLively()); return [...(callers.get(garden)?.keys() ?? [])]; }
