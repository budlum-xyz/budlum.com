/**
 * Whether this page is with the user's app, and what the app says about
 * itself. One store for the whole page; what a screen shows of the garden is
 * asked through `use` and asked again when the app tells that it changed.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { call, events, forget, hello, isOffline, LocalError, loopbackPermissionState, paired, type Event } from './local';
import { comeBack, forgetBrowser, known, remember } from './browser';
import type { Status } from './types';

/**
 * outside: this browser is not connected to an app. asking: it could be, and
 * the browser will ask the user first. blocked: the browser was told no.
 * connecting: on the way. closed: it knows its app, and the app is off.
 * inside: connected.
 */
export type Phase = 'outside' | 'asking' | 'blocked' | 'connecting' | 'closed' | 'inside';
export type Session = { phase: Phase; status: Status | null; live: boolean };

let state: Session = { phase: 'outside', status: null, live: false };
const watchers = new Set<() => void>();
const listeners = new Set<(event: Event) => void>();
function set(change: Partial<Session>) { state = { ...state, ...change }; watchers.forEach((watch) => watch()); }

export function useSession(): Session {
  return useSyncExternalStore((watch) => { watchers.add(watch); return () => watchers.delete(watch); }, () => state, () => state);
}

/** Every event of the app, for a screen that needs the event itself. */
export function useEvents(on: (event: Event) => void) {
  const latest = useRef(on);
  useEffect(() => { latest.current = on; });
  useEffect(() => { const listener = (event: Event) => latest.current(event); listeners.add(listener); return () => { listeners.delete(listener); }; }, []);
}
const tell = (event: Event) => listeners.forEach((listener) => listener(event));
/** Something only this phone knows changed by the page's own doing: a pin, a block. */
export const changed = (type: string) => tell({ type });

let hangUp: (() => void) | null = null;
let again: number | undefined;
let waiting = 500;

/** Keep the events coming while the page is looked at. */
function listen() {
  hangUp?.(); window.clearTimeout(again);
  if (!paired() || document.visibilityState === 'hidden' && !keep) return;
  hangUp = events((event) => {
    waiting = 500;
    if (event.type === 'status' || event.type === 'members') void refresh();
    tell(event);
  }, () => { hangUp = null; set({ live: false }); again = window.setTimeout(() => void refresh().then(listen), waiting); waiting = Math.min(waiting * 2, 8000); });
}

/** A page nobody looks at lets go, so the app itself tells of messages. A call keeps it. */
let keep = false;
export function keepListening(on: boolean) { keep = on; }

async function refresh(): Promise<void> {
  try {
    const status = await call<Status>('status');
    set({ phase: 'inside', status, live: true });
  } catch (error) {
    if (error instanceof LocalError && error.code === 'unpaired') { set({ phase: await known() ? 'closed' : 'outside', live: false }); if (state.phase === 'closed') void enter(); }
    else if (isOffline(error)) set({ live: false, phase: state.phase === 'inside' ? 'inside' : 'closed' });
  }
}
export const refreshStatus = refresh;

/** Go in. Called at the start when the browser lets the page through, and by the button when it has to ask the user. */
export async function enter(): Promise<void> {
  if (state.phase !== 'inside') set({ phase: 'connecting' });
  // The first request is what makes the browser ask.
  const there = await hello();
  if (!there) {
    const permission = await loopbackPermissionState();
    set({ phase: permission === 'denied' ? 'blocked' : permission === 'prompt' ? 'asking' : 'closed', live: false });
    return;
  }
  if (!paired()) {
    const mine = await known();
    try { if (mine) await comeBack(mine); } catch (error) {
      // The user forgot this browser in the app, or the app is a new one.
      if (error instanceof LocalError && error.code === 'unpaired') await forgetBrowser();
    }
  }
  if (!paired()) { set({ phase: 'outside', live: false }); return; }
  await refresh(); listen(); void remember();
}

/** What the page can do by itself when it opens: nothing that would make the browser ask. */
export async function begin(): Promise<void> {
  document.addEventListener('visibilitychange', () => {
    if (!paired()) { if (document.visibilityState === 'visible' && state.phase === 'closed') void enter(); return; }
    if (document.visibilityState === 'hidden') { if (!keep) { hangUp?.(); hangUp = null; window.clearTimeout(again); } }
    else void refresh().then(listen);
  });
  const mine = paired() || await known() !== null;
  if (!mine) return;
  const permission = await loopbackPermissionState();
  if (permission === 'denied') set({ phase: 'blocked' });
  else if (permission === 'prompt') set({ phase: 'asking' });
  else await enter();
}

export async function leaveApp(): Promise<void> {
  hangUp?.(); hangUp = null; forget(); await forgetBrowser(); answers.clear();
  set({ phase: 'outside', status: null, live: false });
}

/** What was answered last, so a screen opened again shows it at once. */
const answers = new Map<string, unknown>();
export function forgetAnswers() { answers.clear(); }

export type Asked<T> = { data: T | null; error: string | null; loading: boolean; again: () => Promise<void> };

/** Ask the app, and ask again on every event `on` accepts. `null` asks nothing. */
export function use<T>(method: string | null, params: Record<string, unknown> = {}, on: (event: Event) => boolean = () => false): Asked<T> {
  const key = method ? `${method} ${JSON.stringify(params)}` : '';
  const [, draw] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(key);
  latest.current = key;
  const again = useCallback(async () => {
    if (!method) return;
    try {
      const answer = await call<T>(method, JSON.parse(key.slice(method.length + 1)) as Record<string, unknown>);
      answers.set(key, answer);
      if (latest.current === key) { setError(null); draw((n) => n + 1); }
    } catch (reason) {
      if (latest.current === key) setError(reason instanceof LocalError ? reason.code : 'error');
    } finally { if (latest.current === key) setLoading(false); }
  }, [method, key]);
  useEffect(() => { setLoading(true); setError(null); void again(); }, [again]);
  useEvents((event) => { if (on(event)) void again(); });
  return { data: method ? (answers.get(key) as T | undefined) ?? null : null, error, loading, again };
}
