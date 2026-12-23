/**
 * Whether this page is with the user's app, and what the app says about
 * itself. One store for the whole page; what a column shows of the garden is
 * asked through `use` and asked again when the app tells that it changed.
 * All of it is in memory: nothing here is written to the browser.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { call, events, forget, hello, isOffline, letGo, LocalError, loopbackPermissionState, objectPath, paired, type Event } from './local';
import { NEEDS, newer } from './release';
import type { Status } from './types';

/**
 * outside: no app opened this page. asking: one did, and the browser will ask
 * the user first. blocked: the browser was told no. connecting: on the way.
 * closed: the app opened the page and does not answer now. old: it is a version
 * this page does not know how to talk to. inside: connected.
 */
export type Phase = 'outside' | 'asking' | 'blocked' | 'connecting' | 'closed' | 'old' | 'inside';
export type Session = { phase: Phase; status: Status | null; live: boolean };

let state: Session = { phase: 'outside', status: null, live: false };
const watchers = new Set<() => void>();
const listeners = new Set<(event: Event) => void>();
function set(change: Partial<Session>) { state = { ...state, ...change }; watchers.forEach((watch) => watch()); }

export function useSession(): Session {
  return useSyncExternalStore((watch) => { watchers.add(watch); return () => watchers.delete(watch); }, () => state, () => state);
}

/** Every event of the app, for a column that needs the event itself. */
export function useEvents(on: (event: Event) => void) {
  const latest = useRef(on);
  useEffect(() => { latest.current = on; });
  useEffect(() => {
    const listener = (event: Event) => latest.current(event);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
}
const tell = (event: Event) => listeners.forEach((listener) => listener(event));
/** Something only this phone knows changed by the page's own doing: a pin, a block. */
export const changed = (type: string) => tell({ type });

let hangUp: (() => void) | null = null;
let again: number | undefined;
let waiting = 500;
/** A page nobody looks at lets go, so the app itself tells of messages. A call keeps it. */
let keep = false;
export function keepListening(on: boolean) { keep = on; }

function rest() { hangUp?.(); hangUp = null; window.clearTimeout(again); }

/** Keep the events coming while the page is looked at. */
function listen() {
  rest();
  if (!paired() || (document.visibilityState === 'hidden' && !keep)) return;
  hangUp = events((event) => {
    waiting = 500;
    // What was taken back leaves this page as it left the phone.
    if (event.type === 'gone' && event.object) letGo(objectPath(event.object));
    if (event.type === 'status' || event.type === 'members' || event.type === 'testnet') void refresh();
    tell(event);
  }, () => {
    hangUp = null; set({ live: false });
    again = window.setTimeout(() => void refresh().then(listen), waiting);
    waiting = Math.min(waiting * 2, 8000);
  });
}

async function refresh(): Promise<void> {
  try {
    const status = await call<Status>('status');
    set({ phase: 'inside', status, live: true });
  } catch (error) {
    // The app paired another page, or was switched off: this one is out.
    if (error instanceof LocalError && error.code === 'unpaired') leave();
    else if (isOffline(error)) set({ live: false, phase: state.phase === 'inside' ? 'inside' : 'closed' });
  }
}
export const refreshStatus = refresh;

function leave() { rest(); forget(); answers.clear(); set({ phase: 'outside', status: null, live: false }); }
/** Forget the app: the page is what it was before the app opened it. */
export const leaveApp = leave;

/** Go in. The first request is what makes the browser ask the user. */
export async function enter(): Promise<void> {
  if (!paired()) { set({ phase: 'outside', live: false }); return; }
  if (state.phase !== 'inside') set({ phase: 'connecting' });
  const app = await hello();
  if (!app) {
    const permission = await loopbackPermissionState();
    set({ phase: permission === 'denied' ? 'blocked' : permission === 'prompt' ? 'asking' : 'closed', live: false });
    return;
  }
  if (newer(NEEDS, app.version)) { set({ phase: 'old', live: false }); return; }
  await refresh(); listen();
}

/** What the page can do by itself when it opens: nothing that would make the browser ask. */
export async function begin(): Promise<void> {
  document.addEventListener('visibilitychange', () => {
    if (!paired()) return;
    if (document.visibilityState === 'hidden') { if (!keep) rest(); }
    else if (state.phase === 'closed') void enter();
    else void refresh().then(listen);
  });
  if (!paired()) return;
  const permission = await loopbackPermissionState();
  if (permission === 'denied') set({ phase: 'blocked' });
  else if (permission === 'prompt') set({ phase: 'asking' });
  else await enter();
}

/** What was answered last, so a column opened again shows it at once. */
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
