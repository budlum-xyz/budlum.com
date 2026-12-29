/**
 * What was begun and not sent yet stays while the page is open, wherever its
 * tab went. What was sent and heard by nobody is there again to be sent once
 * more, and a chat that began goes on being written in under its new name.
 */
import { useSyncExternalStore } from 'react';

const kept = new Map<string, string>(); const watchers = new Set<() => void>(); /** Whose field has the cursor, and which one takes it over. */ let writes: string | null = null; let takes: string | null = null;
const watch = (told: () => void) => { watchers.add(told); return () => { watchers.delete(told); }; };
export const draftOf = (key: string) => kept.get(key) ?? '';
export function keepDraft(key: string, text: string) { if (text) kept.set(key, text); else kept.delete(key); watchers.forEach((told) => told()); }
export const useDraftOf = (key: string): string => useSyncExternalStore(watch, () => draftOf(key), () => '');
/** It stands before what was begun since. */
export const giveBack = (key: string, text: string) => keepDraft(key, [text, draftOf(key)].filter(Boolean).join('\n'));
export function writesIn(key: string, on: boolean) { if (on) writes = key; else if (writes === key) writes = null; }
/** What is written under one name goes on under another, and so does whoever writes it just now. */
export function goOn(from: string, to: string) { const text = draftOf(from); keepDraft(from, ''); if (text) giveBack(to, text); if (writes === from) takes = to; }
/** Whether somebody was writing it when it got this name. It is said once. */
export function wentOn(key: string): boolean { const on = takes === key; if (on) takes = null; return on; }
