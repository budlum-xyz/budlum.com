/**
 * What was said in a chat and is not there yet. It is in this module's memory
 * while the page is open, so its tab may close over it and come again: what is
 * still on its way is seen there, and what did not go stands there until it
 * goes after all, or is let go of.
 */
import { useSyncExternalStore } from 'react';
import type { Message } from './types';

export type Flying = { key: number; kind: Message['kind']; text: string; /** What was there before it, or null while nobody has looked: it has not been sent then. */ before: ReadonlySet<string> | null; /** Its codes have become one picture. */ joined: boolean; sent: boolean; /** Why it did not go. */ failed: string | null; /** What it answers to. */ to: string | null; /** In which session that stands. */ of: string | null; file: File | Blob | null };
/** A chat nobody has written in has no name of its own yet, but the one of whoever it is with. */
const begins = (place: string) => place.startsWith('@');
const NONE: readonly Flying[] = []; const all = new Map<string, readonly Flying[]>(); const watchers = new Set<() => void>(); let numbered = 0;
const watch = (told: () => void) => { watchers.add(told); return () => { watchers.delete(told); }; };
const put = (place: string, some: readonly Flying[]) => { if (some.length) all.set(place, some); else all.delete(place); watchers.forEach((told) => told()); };
export const flyingIn = (place: string): readonly Flying[] => all.get(place) ?? NONE;
export const useFlying = (place: string): readonly Flying[] => useSyncExternalStore(watch, () => flyingIn(place), () => NONE);
/** What tells a message from every other one for as long as the chat is there. */
export const standing = (message: Pick<Message, 'id' | 'place'>): string => message.place ?? message.id;
/** What the app has of them already: the message each has become, told by what it says, and never one that was there before it. Of files that are called the same it cannot be said which is which: that is not `sure`. */
export function became(some: readonly Flying[], messages: readonly Message[]): Map<number, { id: string; sure: boolean }> {
  const found = new Map<number, { id: string; sure: boolean }>(); const taken = new Set<string>();
  for (const one of some) {
    const { before } = one; if (!before) continue;
    const could = messages.filter((message) => message.mine && message.kind === one.kind && !before.has(standing(message)) && !taken.has(standing(message)) && (message.to ?? null) === one.to); const same = could.find((message) => alike(one.kind, message.text, one.text)); const it = one.kind === 'text' ? same : same ?? could[0];
    if (it) { taken.add(standing(it)); found.set(one.key, { id: standing(it), sure: same !== undefined && (one.kind === 'text' || some.filter((other) => other.kind === one.kind && other.to === one.to && alike(one.kind, other.text, one.text)).length === 1) }); }
  }
  return found;
}
/** The app keeps the beginning of a long name, on one line and with one space where there were more. What is written stays as it is. */
const called = (text: string) => [...text.replace(/\s+/g, ' ').trim()].slice(0, 100).join('');
const alike = (kind: Message['kind'], one: string, other: string) => (kind === 'text' ? one === other : called(one) === called(other));
/** What ends the question one of them is still asked with: the browser has room for a few at a time, and what is there needs none. */
const asking = new Map<number, AbortController>();
export function asks(key: number): AbortSignal { const stop = new AbortController(); asking.set(key, stop); return stop.signal; }
/** Whether somebody has looked what was there before one of them. */
export const compared = (key: number): boolean => [...all.values()].some((some) => some.some((one) => one.key === key && one.before !== null));
/** Whether one of them is still to go. */
export const flies = (key: number): boolean => [...all.values()].some((some) => some.some((one) => one.key === key && !one.sent));
/** The app has it: it is that message, and none that flies beside it is. */
export function arrived(key: number, id: string): void {
  if (!flies(key)) return;
  for (const [place, some] of all) if (some.some((one) => one.key === key)) put(place, some.map((one) => (one.key === key ? one : { ...one, before: one.before && new Set([...one.before, id]) })));
  change(key, { sent: true, failed: null }); asking.get(key)?.abort(); asking.delete(key);
}
/** How many of them are still on their way, or seen on it. */
export const onWay = (place: string): number => flyingIn(place).filter((one) => !one.failed && !(one.sent && one.joined)).length;
export function fly(place: string, one: Pick<Flying, 'kind' | 'text' | 'before' | 'to' | 'of' | 'file'> & { failed?: string | null }): Flying { const next: Flying = { joined: false, sent: false, failed: null, ...one, key: ++numbered }; put(place, [...flyingIn(place), next]); return next; }
/** Something is known of one of them. When it has gone it is not here any more, but what began a chat stays in sight until the chat is there. */
export function change(key: number, more: Partial<Flying>): void { for (const [place, some] of all) if (some.some((one) => one.key === key)) { put(place, some.flatMap((one) => { if (one.key !== key) return [one]; const next = { ...one, ...more }; return next.sent && next.joined && !begins(place) ? [] : [next]; })); return; } }
export function letGoOf(key: number): void { for (const [place, some] of all) if (some.some((one) => one.key === key)) { put(place, some.filter((one) => one.key !== key)); return; } }
/** Nobody looks on any more: none of them waits for its picture. */
export function unseen(place: string): void { for (const { key, joined } of flyingIn(place)) if (!joined) change(key, { joined: true }); }
/** The chat is there and has a name: what has not gone goes along. */
export function goAlong(from: string, to: string): void { const some = flyingIn(from).filter((one) => !one.sent); put(from, []); if (some.length) put(to, [...flyingIn(to), ...some]); }
