/**
 * What was said in a chat and is not there yet. It is in this module's memory
 * while the page is open, so its tab may close over it and come again: what is
 * still on its way is seen there, and what did not go stands there until it
 * goes after all, or is let go of.
 */
import { useSyncExternalStore } from 'react';
import type { Message } from './types';

export type Flying = { key: number; kind: Message['kind']; text: string; /** What was there before it. */ before: ReadonlySet<string>; /** Its codes have become one picture. */ joined: boolean; sent: boolean; /** Why it did not go. */ failed: string | null; /** What it answers to. */ to: string | null; file: File | Blob | null };
/** A chat nobody has written in has no name of its own yet, but the one of whoever it is with. */
const begins = (place: string) => place.startsWith('@');
const NONE: readonly Flying[] = []; const all = new Map<string, readonly Flying[]>(); const watchers = new Set<() => void>(); let numbered = 0;
const watch = (told: () => void) => { watchers.add(told); return () => { watchers.delete(told); }; };
const put = (place: string, some: readonly Flying[]) => { if (some.length) all.set(place, some); else all.delete(place); watchers.forEach((told) => told()); };
export const flyingIn = (place: string): readonly Flying[] => all.get(place) ?? NONE;
export const useFlying = (place: string): readonly Flying[] => useSyncExternalStore(watch, () => flyingIn(place), () => NONE);
/** How many of them are still on their way, or seen on it. */
export const onWay = (place: string): number => flyingIn(place).filter((one) => !one.failed && !(one.sent && one.joined)).length;
export function fly(place: string, one: Pick<Flying, 'kind' | 'text' | 'before' | 'to' | 'file'> & { failed?: string | null }): Flying { const next: Flying = { joined: false, sent: false, failed: null, ...one, key: ++numbered }; put(place, [...flyingIn(place), next]); return next; }
/** Something is known of one of them. When it has gone it is not here any more, but what began a chat stays in sight until the chat is there. */
export function change(key: number, more: Partial<Flying>): void { for (const [place, some] of all) if (some.some((one) => one.key === key)) { put(place, some.flatMap((one) => { if (one.key !== key) return [one]; const next = { ...one, ...more }; return next.sent && next.joined && !begins(place) ? [] : [next]; })); return; } }
export function letGoOf(key: number): void { for (const [place, some] of all) if (some.some((one) => one.key === key)) { put(place, some.filter((one) => one.key !== key)); return; } }
/** Nobody looks on any more: none of them waits for its picture. */
export function unseen(place: string): void { for (const { key, joined } of flyingIn(place)) if (!joined) change(key, { joined: true }); }
/** The chat is there and has a name: what has not gone goes along. */
export function goAlong(from: string, to: string): void { const some = flyingIn(from).filter((one) => !one.sent); put(from, []); if (some.length) put(to, [...flyingIn(to), ...some]); }
