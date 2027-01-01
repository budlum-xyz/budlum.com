/**
 * Whether this page is with the user's app, and what the app says about
 * itself. One store for the whole page; what a column shows of the garden is
 * asked through `use` and asked again when the app tells that it changed.
 * All of it is in memory: nothing here is written to the browser.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { call, come, dropKey, events, forget, handOver, hello, isOffline, joinTabs, letGo, newKey, pairingLink, setLanded, setLively, setRenewed, LANDED, LIVELY, RENEWED, LocalError, loopbackPermissionState, objectPath, paired, throughTab, type Event } from './local';
import { wakeNow } from './now';
import { NEEDS, newer } from './release';
import type { Status } from './types';

/**
 * outside: no app knows this page. waiting: it asked for the app, and stays
 * here until that has let it in. asking: one did, and the browser will ask
 * the user first. blocked: the browser was told no. connecting: on the way.
 * closed: the app opened the page and does not answer now. old: it is a version
 * this page does not know how to talk to. inside: connected.
 */
export type Phase = 'outside' | 'waiting' | 'asking' | 'blocked' | 'connecting' | 'closed' | 'old' | 'inside';
export type Session = { phase: Phase; status: Status | null; live: boolean };

let state: Session = { phase: 'outside', status: null, live: false };
const watchers = new Set<() => void>();
const listeners = new Set<(event: Event) => void>();
function set(change: Partial<Session>) { state = { ...state, ...change }; wakes(); watchers.forEach((watch) => watch()); }

export function useSession(): Session {
  return useSyncExternalStore(watch, () => state, () => state);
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
/** The same for what is no column: it hears until it says that it does no more. */
export function hear(on: (event: Event) => void): () => void { listeners.add(on); return () => { listeners.delete(on); }; }
const tell = (event: Event) => listeners.forEach((listener) => listener(event));
/** Things may have happened that nobody told this page of: whoever shows something asks for it anew. The app says it too, where more happened than it could tell. */
export const ANEW = 'anew';
/** Something only this phone knows changed by the page's own doing: a pin, a block. */
export const changed = (type: string) => tell({ type });

/** Up to this one an app that was only just switched on, or opened a garden, takes a chat it has not looked at yet for none: what is said in its first moment would begin a second one, or go nowhere. */
const LOOKS_LATE = '1.3.1'; const FIRST_LOOK = 2000; const NEXT_LOOK = 1000; const LAST_LOOK = 15_000;
/** Since when each garden is there, and until when it may still be looking: it tells of each chat it has found. */
const wake = new Map<string, { since: number; until: number }>();
function wakes() {
  const there = new Set(state.live ? state.status?.gardens.filter((one) => one.runs !== false && one.state === 'open').map((one) => one.chain_id) : []);
  for (const one of [...wake.keys()]) if (!there.has(one)) wake.delete(one);
  for (const one of there) if (!wake.has(one)) wake.set(one, { since: Date.now(), until: Date.now() + FIRST_LOOK });
}
function looks({ type, garden }: Event) { if (type === 'chat' || type === 'talk') for (const [name, one] of wake) if ((!garden || garden === name) && Date.now() < one.until) one.until = Math.min(one.since + LAST_LOOK, Math.max(one.until, Date.now() + NEXT_LOOK)); }
/** The app knows the chats of a garden, or has had time enough for it. One that is not there is not waited for. */
export async function settled(garden: string): Promise<void> {
  const last = Date.now() + LAST_LOOK; const looking = () => { const { live, status } = state; return live && status !== null && !newer(status.version, LOOKS_LATE) && status.gardens.some((one) => one.chain_id === garden) && Date.now() < Math.min(last, wake.get(garden)?.until ?? last); };
  while (looking()) await new Promise((done) => { window.setTimeout(done, 100); });
}

let hangUp: (() => void) | null = null;
let again: number | undefined;
let waiting = 500;
/** A page nobody looks at lets go, so the app itself tells of messages. A call keeps it. */
let keep = false;
export function keepListening(on: boolean) { keep = on; /* The call ended where nobody looks: the app tells of what comes from now on. */ if (document.visibilityState !== 'hidden') return; if (!on) rest(); else if (!hangUp && state.phase === 'inside') listen(); }

/** Whether the app tells this page what happens, and whether something was shown while it did not. */
let hears = false; let missed = false;
function rest() { if (hears) missed = true; hears = false; hangUp?.(); hangUp = null; window.clearTimeout(again); }

/** Keep the events coming while the page is looked at. */
function listen() {
  rest();
  if (!paired() || (document.visibilityState === 'hidden' && !keep)) return;
  hangUp = events((event) => {
    waiting = 500;
    // What was taken back leaves this page as it left the phone.
    if (event.type === 'gone' && event.object) letGo(objectPath(event.object));
    looks(event);
    // What a group said last stands in what the app says about itself.
    if (['status', 'members', 'testnet', 'chats', 'chat', 'talk', ANEW].includes(event.type)) soon();
    tell(event);
  }, () => {
    rest(); set({ live: false });
    again = window.setTimeout(() => void refresh().then(listen), waiting);
    waiting = Math.min(waiting * 2, 8000);
  }, () => { hears = true; if (missed) { missed = false; soon(); tell({ type: ANEW }); } });
}

let due = 0;
/** Many things can happen at once: they are asked for once. */
function soon() { if (due) return; due = window.setTimeout(() => { due = 0; void refresh(); }, 60); }

/**
 * What is on its way from the app. The same thing is asked for once at a time,
 * and what is wanted meanwhile is asked for once more after it: so an older
 * answer never comes after a newer one, and many things that happen at once
 * are one question. Whoever only wants it at all, `joins`, takes what comes.
 */
const onWay = new Map<string, { now: Promise<unknown>; next: Promise<unknown> | null }>();
function askFor<T>(method: string, params: string, joins = false): Promise<T> {
  if (!hears && method !== 'status') missed = true;
  const key = `${method} ${params}`; const before = onWay.get(key);
  if (before) return (joins ? before.next ?? before.now : before.next ??= before.now.then(() => undefined, () => undefined).then(() => askFor(method, params))) as Promise<T>;
  const now = call<T>(method, JSON.parse(params) as Record<string, unknown>); const mine = { now, next: null }; onWay.set(key, mine);
  const over = () => { if (onWay.get(key) === mine) onWay.delete(key); }; now.then(over, over); return now;
}

let later = 0; let longer = 500;
async function refresh(): Promise<void> {
  try {
    const status = await askFor<Status>('status', '{}');
    longer = 500; set({ phase: 'inside', status, live: true });
  } catch (error) {
    // The app was switched off, or has let in many others since: this one is out, unless another tab is in.
    if (error instanceof LocalError && error.code === 'unpaired') { if (await throughTab()) await refresh(); else leave(); }
    else if (isOffline(error)) set({ live: false, phase: state.phase === 'inside' ? 'inside' : 'closed' });
    // It is there and has no answer now: it is asked again a little later, and every time it has none after a longer while.
    else if (paired() && !later) { later = window.setTimeout(() => { later = 0; void refresh(); }, longer); longer = Math.min(longer * 2, 8000); }
  }
}
export const refreshStatus = refresh;

function leave() { turn += 1; rest(); missed = false; forget(); answers.clear(); onWay.clear(); set({ phase: 'outside', status: null, live: false }); }
/** Forget the app: the page is what it was before the app opened it. */
export const leaveApp = leave;

/** How long this tab waits for the app, and how often it looks whether it is let in. */
const PATIENCE = 300_000; const LOOKS = 700; let turn = 0; const pause = (long: number) => new Promise((done) => { window.setTimeout(done, long); });
/**
 * Ask for the app on this computer. Its system opens it, and this tab stays as
 * it is and goes in from here: nothing opens beside it, and in no other
 * browser. An app from before that opens a tab, which hands over to this one.
 */
export async function knock(invite: string | null): Promise<void> {
  const mine = ++turn; const page = await newKey(); if (mine !== turn) return; set({ phase: 'waiting', live: false }); window.location.assign(pairingLink(invite, page)); const until = Date.now() + PATIENCE; let old = false;
  while (mine === turn && state.phase === 'waiting') {
    await pause(LOOKS); if (mine !== turn || state.phase !== 'waiting') return; if (Date.now() > until) { dropKey(); set({ phase: 'outside' }); return; } if (old) continue;
    // The browser asks one thing after the other: whether the app may be opened, and whether this page may reach it.
    const permission = await loopbackPermissionState(); if (permission === 'denied') { set({ phase: 'blocked' }); return; } if (permission !== 'granted' && !document.hasFocus()) continue;
    const said = await come(); if (mine !== turn) return; if (said === 'old') old = true; if (said === 'in') { await enter(); return; }
  }
}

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
  setRenewed(!newer(RENEWED, app.version)); setLively(!newer(LIVELY, app.version)); setLanded(!newer(LANDED, app.version)); wakeNow(); listen(); await refresh();
  // Whoever looked away while it opened, and is back, hears it as well.
  if (state.phase === 'inside' && !hangUp) listen();
}

/** What the page can do by itself when it opens: nothing that would make the browser ask. */
export async function begin(/** The app opened this tab for nothing else than to connect. */ plain = true): Promise<void> {
  joinTabs(() => state.phase === 'waiting', () => { turn += 1; void look(); });
  document.addEventListener('visibilitychange', () => {
    if (!paired()) return;
    if (document.visibilityState === 'hidden') { if (!keep) rest(); }
    else if (state.phase === 'inside') void refresh().then(listen);
    // Whoever comes back may have opened the app, or fetched a newer one, or told the browser yes.
    else if (state.phase !== 'connecting') void look();
  });
  // Another tab asked for it: that one goes on, and this one closes where its browser lets it.
  if (paired() && plain && await handOver()) { window.close(); await pause(120); } else if (!paired()) await throughTab();
  // Meanwhile it may have been told more, and be on its way already.
  if (state.phase === 'outside') await look();
}
/** Go in, where the browser asks nobody. */
async function look(): Promise<void> {
  if (!paired()) return; const before = state.phase;
  const permission = await loopbackPermissionState(); if (state.phase !== before) return;
  if (permission === 'denied') set({ phase: 'blocked' });
  else if (permission === 'prompt') set({ phase: 'asking' });
  else await enter();
}

/** Whether a garden of this phone cannot answer yet: its node rests, or it is still on its way in. */
const shut = (garden: unknown) => { const line = state.status?.gardens.find((one) => one.chain_id === garden); return line !== undefined && (line.runs === false || line.state !== 'open'); };
const watch = (on: () => void) => { watchers.add(on); return () => { watchers.delete(on); }; };
/** Somebody looks at a garden: its node runs as long as they do, whether this phone validates it or not. */
export function useLooked(garden: string) {
  const rests = useSyncExternalStore(watch, () => state.status?.gardens.find((one) => one.chain_id === garden)?.runs === false, () => false);
  useEffect(() => { if (rests) void call('garden.open', { chain_id: garden }).catch(() => undefined); }, [rests, garden]);
}

/** What was answered last, so a column opened again shows it at once. */
const answers = new Map<string, unknown>();
export function forgetAnswers() { answers.clear(); }

/** What a tab will show is asked for before it is there, so that it shows it at once. */
export async function foresee<T = unknown>(method: string, params: Record<string, unknown>): Promise<T | null> { const what = JSON.stringify(params); try { const answer = await askFor<T>(method, what); answers.set(`${method} ${what}`, answer); return answer; } catch { /* It asks for it itself. */ return null; } }

/** What nothing changes that the app would tell of. */
const never = () => false; const wants = (event: Event, on: (event: Event) => boolean) => (event.type === ANEW ? on !== never : on(event));

export type Asked<T> = { data: T | null; error: string | null; loading: boolean; /** Asks anew, and says what it was told: nothing where there was no answer. */ again: () => Promise<T | null> };

/** Ask the app, and ask again on every event `on` accepts. `null` asks nothing. */
export function use<T>(method: string | null, params: Record<string, unknown> = {}, on: (event: Event) => boolean = never): Asked<T> {
  const key = method ? `${method} ${JSON.stringify(params)}` : '';
  const [, draw] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(key);
  latest.current = key;
  const asks = useCallback(async (joins: boolean): Promise<T | null> => {
    if (!method) return null;
    try {
      const answer = await askFor<T>(method, key.slice(method.length + 1), joins);
      answers.set(key, answer);
      if (latest.current === key) { setError(null); draw((n) => n + 1); }
      return answer;
    } catch (reason) {
      if (latest.current === key) setError(reason instanceof LocalError ? reason.code : 'error');
      return null;
    } finally { if (latest.current === key) setLoading(false); }
  }, [method, key]); const again = useCallback(() => asks(false), [asks]);
  useEffect(() => { setLoading(true); setError(null); void asks(true); }, [asks]);
  // What a garden refused while it could not answer is asked for again when it can.
  const waits = useSyncExternalStore(watch, () => shut(params.garden), () => false); const waited = useRef(waits);
  useEffect(() => { if (waited.current && !waits) { setLoading(true); void again(); } waited.current = waits; }, [waits, again]); const rests = waits && error === 'no_garden';
  // What happens in another garden is not asked for here.
  useEvents((event) => { if ((!event.garden || !params.garden || event.garden === params.garden) && wants(event, on)) void again(); });
  return { data: method ? (answers.get(key) as T | undefined) ?? null : null, error: rests ? null : error, loading: loading || rests, again };
}

/** Ask several gardens the same thing. What each of them answered last stays until it answers again. */
export function useEach<T>(method: string | null, gardens: readonly string[], params: Record<string, unknown> = {}, on: (event: Event) => boolean = never): { data: Map<string, T>; error: string | null; loading: boolean; again: (garden?: string) => void } {
  const [, draw] = useState(0); const [errors, setErrors] = useState<Record<string, string>>({}); const [asked, setAsked] = useState(0); const names = gardens.join(' '); const more = JSON.stringify(params); const keyOf = (garden: string) => `${method} ${JSON.stringify({ garden, ...(JSON.parse(more) as object) })}`;
  const latest = useRef(''); latest.current = `${method} ${names} ${more}`;
  const again = useCallback((only?: string, joins = false) => {
    if (!method) return; const turn = `${method} ${names} ${more}`;
    for (const garden of names ? names.split(' ') : []) {
      if (only && only !== garden) continue; const what = JSON.stringify({ garden, ...(JSON.parse(more) as object) }); const key = `${method} ${what}`;
      askFor<T>(method, what, joins).then((answer) => { answers.set(key, answer); if (latest.current === turn) { setErrors(({ [garden]: _, ...rest }) => rest); draw((n) => n + 1); } }, (reason) => { if (latest.current === turn) setErrors((all) => ({ ...all, [garden]: reason instanceof LocalError ? reason.code : 'error' })); }).finally(() => { if (latest.current === turn) setAsked((n) => n + 1); });
    }
  }, [method, names, more]);
  const waits = useSyncExternalStore(watch, () => gardens.filter(shut).join(' '), () => '');
  useEffect(() => { setErrors({}); setAsked(0); again(undefined, true); }, [again, waits]); useEvents((event) => { if (wants(event, on)) again(event.garden); });
  const data = new Map<string, T>(); if (method) for (const garden of gardens) { const answer = answers.get(keyOf(garden)) as T | undefined; if (answer !== undefined) data.set(garden, answer); }
  const wrong = gardens.map((garden) => errors[garden]).filter(Boolean); return { data, error: data.size === 0 && wrong.length > 0 && wrong.length === gardens.length ? wrong[0] : null, loading: gardens.length > 0 && data.size === 0 && asked < gardens.length, again };
}
