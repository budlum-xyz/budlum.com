/**
 * The one connection the Garden page makes besides the site itself: the
 * Garden app's listener on this device's loopback address.
 *
 * Pairing: the app opens `https://budlum.com/garden/#paired=<secret>`. The
 * page takes the secret from the fragment, removes it from the address bar
 * and the history, and keeps it in this module's memory alone. Nothing is
 * written to the browser: a tab that is closed or loaded again knows nothing.
 *
 * On a computer the page that asks for the app stays where it is. It makes a
 * key, tells the app the key's digest in the link that opens it, and comes for
 * its secret at the listener with the key itself: so it is let in in its own
 * tab, whichever browser that is in. The tabs of one browser tell each other
 * who is in, and one that is opened beside another comes in through it.
 */
import { heardOf, onLand } from '../soon/lots.ts';

export const LOCAL_PORT = 47613;
export const LOCAL_ORIGIN = `http://127.0.0.1:${LOCAL_PORT}`;
export const LOCAL_EVENTS = `ws://127.0.0.1:${LOCAL_PORT}/v1/events`;
export const LOCAL_LIVE = `ws://127.0.0.1:${LOCAL_PORT}/v1/live`;
export const APP_PACKAGE = 'com.budlum.garden';
export type LoopbackPermission = PermissionState | 'unsupported';

/** Query the browser's loopback permission without a request or a prompt. */
export async function loopbackPermissionState(permissions: Pick<Permissions, 'query'> | null | undefined = typeof navigator === 'undefined' ? undefined : navigator.permissions): Promise<LoopbackPermission> {
  if (!permissions?.query) return 'unsupported';
  // The name since Chrome 145, then the one before it was split in two.
  for (const name of ['loopback-network', 'local-network-access']) {
    try {
      return (await permissions.query({ name } as unknown as PermissionDescriptor)).state;
    } catch { /* This browser does not know the name. */ }
  }
  return 'unsupported';
}

/** A pairing secret is 32 random bytes in base64url: exactly 43 characters. */
const SECRET = /^[A-Za-z0-9_-]{43}$/;
/** An invite is a base64url record; the app reads no longer one. Or it is a short code, twelve letters without those that look alike. */
const INVITE = /^[A-Za-z0-9_-]{16,16384}$/;
const CODE = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
/** A chat of a few by its session, or a garden by its number, where everybody in it was told. */
const SESSION = /^(?:0x)?[0-9a-f]{1,64}$/;

/**
 * What budlum.xyz asks for the wallet with. It opens the app the way an invite
 * does, and the app carries these letters here beside the pairing secret. They
 * are budlum.xyz's own, made for this one time. Behind them it may say which
 * cube the wallet is to stand on, as one reads it there, or bring what a wallet
 * made on that page has signed for a cube of its own.
 */
const ASKS = /^budlum-xyz-([A-Za-z0-9_-]{22})(?:-x(-?\d{1,7})y(-?\d{1,7})|-c([A-Za-z0-9_-]{9904}))?$/;
export const LAND = 'https://budlum.xyz/';
/** The letters budlum.xyz asked with, when that is why the page was opened. */
export const askedBy = (invite: string | null): string | null => (invite ? ASKS.exec(invite)?.[1] ?? null : null);
/** That a wallet stands on a cube, signed by its owner on budlum.xyz: whoever has an app brings it to the chain, and every phone checks it (garden/ffi/src/claim.rs). */
export type Claim = { whose: string; at: [number, number]; when: number; proof: string };
/** What is to be done on the land before the wallet goes there. */
export function takesOf(invite: string | null): { at: [number, number] } | { claim: Claim } | null {
  const [, , x, y, claim] = (invite && ASKS.exec(invite)) || []; if (x !== undefined) { const at = [heardOf(Number(x)) ?? NaN, heardOf(Number(y)) ?? NaN] as [number, number]; return onLand({ x: at[0], y: at[1] }) ? { at } : null; } if (!claim) return null;
  const raw = Uint8Array.from(atob(claim.replace(/-/g, '+').replace(/_/g, '/')), (one) => one.charCodeAt(0)); const view = new DataView(raw.buffer); let proof = ''; for (const one of raw.subarray(48)) proof += String.fromCharCode(one);
  return { claim: { whose: [...raw.subarray(0, 32)].map((one) => one.toString(16).padStart(2, '0')).join(''), at: [view.getInt32(32), view.getInt32(36)], when: Number(view.getBigUint64(40)), proof: btoa(proof) } };
}
/**
 * The address that brings the wallet to budlum.xyz: whose it is and how much
 * is in it, in units, or `-` while the phone is not on the testnet. It stands
 * in the fragment, which no server receives, and budlum.xyz takes it only with
 * the letters it has given out itself. No key, no word and no secret is in it.
 */
export function landOf(asked: string, wallet: { address: string; balance: number | null }): string | null {
  const address = /^(?:0x)?([0-9a-f]{64})$/i.exec(wallet.address)?.[1].toLowerCase(); if (!address) return null;
  const units = Number.isSafeInteger(wallet.balance) && Number(wallet.balance) >= 0 ? String(wallet.balance) : '-';
  return `${LAND}#garden/${asked}/${address}/${units}`;
}

/** The page of a wallet there, for one that was made on it. */
export const walletOf = (address: string) => `${LAND}#wallet/${address}`;

let secret: string | null = null;

/** The intent that opens the app's pairing activity, and nothing else. */
export function pairingIntent(invite?: string | null): string {
  const query = invite ? `?invite=${invite}` : '';
  return `intent://pair${query}#Intent;scheme=budlum-garden;package=${APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent('https://budlum.com/garden/')};end`;
}

/** The same for the app on a computer, which its system knows by this address. */
export const pairingLink = (invite?: string | null, page?: string): string => { const says = [...(invite ? [`invite=${invite}`] : []), ...(page ? [`page=${page}`] : [])].join('&'); return `budlum-garden://pair${says && `?${says}`}`; };

/** Safari lets no page reach the app: there the app opens the page in a browser that does. */
export const reachesApp = (agent = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean => !(/Safari\//.test(agent) && !/Chrom(?:e|ium)\/|CriOS\/|FxiOS\/|Android/.test(agent));

/** 32 bytes in base64url. */
const written = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** What this tab shows the app to get its secret, while it waits for it. */
let key: string | null = null;
/** A new key for this tab. What goes into the link is its digest: whoever sees the link cannot come with that. */
export async function newKey(): Promise<string> { key = written(crypto.getRandomValues(new Uint8Array(32))); return written(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))); }
export function dropKey() { key = null; }
/** Whether the app has let this tab in. `old` is an app that does not know the question: it opens a tab of its own. */
export async function come(): Promise<'in' | 'waits' | 'away' | 'old'> {
  const mine = key; if (!mine) return 'waits'; let response: Response; try { response = await fetchLoopback(`${LOCAL_ORIGIN}/v1/come`, { method: 'GET', headers: { Authorization: `Page ${mine}` } }); } catch { return 'away'; }
  if (response.status === 404) return 'old'; if (response.status !== 200) return 'waits'; const said = await response.json().catch(() => null) as { secret?: unknown } | null; if (key !== mine || typeof said?.secret !== 'string' || !SECRET.test(said.secret)) return 'waits'; secret = said.secret; key = null; return 'in';
}

/** The intent that brings the app to the front, where it asks what is still to be confirmed. */
export const approvalIntent = () => `intent://yes#Intent;scheme=budlum-garden;package=${APP_PACKAGE};end`;

/** What the page was opened with, in its fragment. */
export type Opened = { paired: boolean; invite: string | null; chat: string | null };

/**
 * Read `#paired=`, `#invite=` and `#chat=`, and the short code of an invite,
 * which stands alone. A pairing secret is scrubbed from the address bar and
 * the history at once. An invite stays in the address until it is used:
 * whoever has to install the app first comes back to it.
 */
export function takeFragment(location: Location, history: History): Opened {
  const opened: Opened = { paired: false, invite: null, chat: null };
  // Whatever else was written behind the address is no code: a broken one must not keep the page from beginning.
  let code = ''; try { code = decodeURIComponent(location.hash.slice(1)).toUpperCase(); } catch { /* No code. */ } if (CODE.test(code)) return { ...opened, invite: code };
  if (!/^#(?:paired|invite)=/.test(location.hash)) return opened;
  const parts = new URLSearchParams(location.hash.slice(1));
  const invite = parts.get('invite'); const chat = parts.get('chat'); const value = parts.get('paired');
  if (invite && (INVITE.test(invite) || CODE.test(invite))) opened.invite = invite;
  if (chat && SESSION.test(chat)) opened.chat = chat;
  if (value !== null) {
    history.replaceState(null, '', location.pathname + location.search);
    if (SECRET.test(value)) { secret = value; opened.paired = true; }
  }
  return opened;
}

export function paired(): boolean { return secret !== null; }

/* The tabs of this browser. What they say reaches no other site and no other browser, and is kept nowhere. */
type Said = { /** Who is in? Not with this secret, which is none any more. */ asks?: string; not?: string | null; /** This one, and with this. */ to?: string; /** The app opened this tab. */ opened?: string; /** One that was waiting has taken its secret. */ took?: string; secret?: string };
const TABS = 'budlum-garden'; const ANSWERS = 350; const me = () => crypto.randomUUID(); let tabs: BroadcastChannel | null = null; const ears = new Set<(said: Said) => void>();
/** Listen to the other tabs. `waits` says whether this one waits for the app, and `given` that it does no more. */
export function joinTabs(waits: () => boolean, given: () => void) {
  if (tabs || typeof BroadcastChannel === 'undefined') return; tabs = new BroadcastChannel(TABS);
  tabs.addEventListener('message', ({ data }: MessageEvent<Said>) => {
    if (data.asks && secret && secret !== data.not) tabs?.postMessage({ to: data.asks, secret } satisfies Said);
    if (data.opened && data.secret && SECRET.test(data.secret) && waits()) { secret = data.secret; key = null; tabs?.postMessage({ took: data.opened } satisfies Said); given(); }
    ears.forEach((ear) => ear(data));
  });
}
/** Says something to the others, and waits a moment for the one answer that is meant. */
function hearTabs(says: Said, meant: (said: Said) => boolean): Promise<Said | null> { return new Promise((done) => { if (!tabs) { done(null); return; } const over = (said: Said | null) => { ears.delete(ear); clearTimeout(timer); done(said); }; const ear = (said: Said) => { if (meant(said)) over(said); }; const timer = setTimeout(() => over(null), ANSWERS); ears.add(ear); tabs.postMessage(says); }); }
/** Comes in through another tab, if one is in. */
export async function throughTab(): Promise<boolean> { const id = me(); const had = secret; const said = await hearTabs({ asks: id, not: had }, (one) => one.to === id && typeof one.secret === 'string' && SECRET.test(one.secret)); if (!said?.secret || secret !== had) return secret !== null && secret !== had; secret = said.secret; return true; }
/** The app has opened this tab while another one waits for it: that one takes over. */
export async function handOver(): Promise<boolean> { if (!secret) return false; const id = me(); return await hearTabs({ opened: id, secret }, (one) => one.took === id) !== null; }
/** Nothing the app gave stays in the page either. */
export function forget() { secret = null; key = null; for (const path of [...shown.keys()]) letGo(path); }

export class LocalError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

type LoopbackRequestInit = RequestInit & { targetAddressSpace: 'loopback' };
function fetchLoopback(url: string, init: RequestInit): Promise<Response> {
  // Chrome's Local Network Access model requires declaring the destination
  // space so an HTTPS page can request permission for this HTTP loopback API.
  return fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', ...init, targetAddressSpace: 'loopback' } as LoopbackRequestInit);
}

/** What the app says before pairing: that it runs, and its version. */
export async function hello(signal?: AbortSignal): Promise<{ app: string; version: string } | null> {
  try {
    const response = await fetchLoopback(`${LOCAL_ORIGIN}/v1/hello`, { method: 'GET', signal });
    if (!response.ok) return null;
    const body = await response.json() as { app?: unknown; version?: unknown };
    return body.app === 'budlum-garden' && typeof body.version === 'string' ? { app: body.app, version: body.version } : null;
  } catch { return null; }
}

/**
 * What the app on this device can do. One from before the machine of
 * differences keeps a piece of everything on every phone, takes files up to a
 * size, and hands content over whole; with a newer one what somebody shares
 * stays with them, as it is and however large it is.
 */
export const RENEWED = '1.2.1';
let renewed = false;
export function setRenewed(on: boolean) { renewed = on; }
export const isRenewed = () => renewed;
/** Since then what happens right now goes from device to device on a way of its own: where everybody is in the game, and the pictures and sounds of a call. */
export const LIVELY = '1.2.2';
let lively = false;
export function setLively(on: boolean) { lively = on; }
export const isLively = () => lively;
/** Since then it goes out on the land all wallets of the testnet share: who stands where on it, what one looks like there, and a word with somebody one does not know. */
export const LANDED = '1.5.0';
let landed = false;
export function setLanded(on: boolean) { landed = on; }
export const isLanded = () => landed;

type Answer<T> = { result?: T; error?: { code?: string; message?: string } } | null;

async function ask<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response;
  try { response = await fetchLoopback(LOCAL_ORIGIN + path, init); }
  catch { throw new LocalError('offline', 'The app does not answer.'); }
  if (response.status === 401) { forget(); throw new LocalError('unpaired', 'The app does not know this page.'); }
  if (response.status === 429) throw new LocalError('busy', 'Too many attempts.');
  const body = await response.json().catch(() => null) as Answer<T>;
  if (!response.ok || !body || body.error) throw new LocalError(body?.error?.code ?? 'error', body?.error?.message ?? 'The app could not answer.');
  return body.result as T;
}

function bearer(): string {
  if (!secret) throw new LocalError('unpaired', 'This page is not connected.');
  return `Bearer ${secret}`;
}

/** Call `method` on the paired app. With `stop` nobody waits for the answer any more: what was asked is done all the same. */
export async function call<T = Record<string, never>>(method: string, params: Record<string, unknown> = {}, stop?: AbortSignal): Promise<T> {
  return ask<T>('/v1/call', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: bearer() }, body: JSON.stringify({ method, params }), signal: stop,
  });
}

/** Hand the app a file. It stays on this device until something is shared with it. */
export async function upload(file: Blob): Promise<{ upload: string; bytes: number }> {
  return ask('/v1/upload', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Authorization: bearer() }, body: file });
}

/**
 * The bytes of an object or of a chat message, as an address this page can
 * show. The newest are kept while the page is open, as many as that and as
 * much as that, and let go after that.
 */
const shown = new Map<string, Promise<string>>(); const weighs = new Map<string, number>();
const SHOWN = 160; const HELD = 256 * 1024 * 1024;
/**
 * A browser asks one address six things at a time, and the next one waits. A
 * picture that still lies on another phone takes one of the six until it is
 * there: a few of them, and nothing that is said would leave the page. So this
 * many are fetched at once, and the last one that was wanted is the next. The
 * codes of something have a place of their own, and do not wait for pictures.
 */
function fewAtOnce(most: number) {
  let now = 0; const inLine: (() => void)[] = [];
  return async <T,>(gets: () => Promise<T>): Promise<T> => {
    if (now >= most) await new Promise<void>((next) => { inLine.push(next); }); else now += 1;
    try { return await gets(); } finally { const next = inLine.pop(); if (next) next(); else now -= 1; }
  };
}
const fetched = fewAtOnce(3); const filmed = fewAtOnce(2);
/** Let go of the oldest, but not of what has only just come or is still to: whoever asked for it has not seen it yet. */
function makeRoom(come: string) {
  let all = 0; for (const bytes of weighs.values()) all += bytes;
  for (const oldest of [...shown.keys()].slice(0, -1)) { if (shown.size <= SHOWN && all <= HELD) return; if (oldest === come || !weighs.has(oldest)) continue; all -= weighs.get(oldest) ?? 0; letGo(oldest); }
}
export function content(path: string): Promise<string> {
  const known = shown.get(path);
  if (known) { shown.delete(path); shown.set(path, known); return known; }
  const wanted = fetched(async () => {
    let response: Response;
    try { response = await fetchLoopback(LOCAL_ORIGIN + path, { method: 'GET', headers: { Authorization: bearer() } }); }
    catch { throw new LocalError('offline', 'The app does not answer.'); }
    if (!response.ok) {
      const body = await response.json().catch(() => null) as Answer<never>;
      throw new LocalError(body?.error?.code ?? 'away', 'It cannot be read now.');
    }
    const blob = await response.blob(); if (shown.has(path)) { weighs.set(path, blob.size); makeRoom(path); }
    return URL.createObjectURL(blob);
  });
  shown.set(path, wanted); makeRoom(path);
  wanted.catch(() => { if (shown.get(path) === wanted) shown.delete(path); });
  return wanted;
}
/**
 * Where a film can be read a part at a time, while it plays: an address with a
 * pass for this one path, which its element can ask for by itself.
 */
export async function passage(path: string): Promise<string> {
  const { pass } = await ask<{ pass: string }>('/v1/pass', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: bearer() }, body: JSON.stringify({ path }) });
  return `${LOCAL_ORIGIN}${path}?pass=${encodeURIComponent(pass)}`;
}
/** Let go of something that was taken back: no copy of it stays in the page. */
export function letGo(path: string) {
  const address = shown.get(path);
  if (!address) return;
  shown.delete(path); weighs.delete(path);
  void address.then((url) => URL.revokeObjectURL(url), () => undefined);
}

/** One QR symbol: its side in modules, and a bit for each, row by row. */
export type Symbol = { side: number; bits: Uint8Array };

/** Read symbols the way the app packs them: a side, then the modules. */
export function symbolsOf(bytes: Uint8Array, from = 0): Symbol[] {
  const found: Symbol[] = [];
  for (let at = from; at < bytes.length;) {
    const side = bytes[at]; const length = Math.ceil((side * side) / 8);
    if (side < 21 || at + 1 + length > bytes.length) break;
    found.push({ side, bits: bytes.subarray(at + 1, at + 1 + length) });
    at += 1 + length;
  }
  return found;
}

/**
 * The QR video something travels as: how many symbols it has, and those from
 * `from` on. `of` is an object, or a chat's session and a message in it.
 */
export async function film(of: { object: string } | { session: string; message: string }, from: number): Promise<{ total: number; symbols: Symbol[] }> {
  const path = 'object' in of ? `/v1/film/${of.object.replace(/^0x/, '')}/${from}` : `/v1/film/${of.session}/${of.message}:${from}`;
  const bytes = await filmed(async () => {
    let response: Response;
    try { response = await fetchLoopback(LOCAL_ORIGIN + path, { method: 'GET', headers: { Authorization: bearer() } }); }
    catch { throw new LocalError('offline', 'The app does not answer.'); }
    if (!response.ok) throw new LocalError('away', 'It cannot be read now.');
    return new Uint8Array(await response.arrayBuffer());
  });
  const total = Number(new DataView(bytes.buffer).getBigUint64(0));
  return { total, symbols: symbolsOf(bytes, 8) };
}

export const objectPath = (object: string) => `/v1/object/${object.replace(/^0x/, '')}`;
export const messagePath = (session: string, message: string) => `/v1/chat/${session}/${message}`;

/** What the app tells of as it happens. */
export type Event = { type: string; /** In which garden. */ garden?: string; session?: string; object?: string; from?: string; with?: string[]; video?: boolean; group?: boolean; post?: number; /** Of something that is coming: how much of it is there. */ have?: number; of?: number };

/**
 * Listen to the app's events. The secret goes in the first message, never in
 * the address, so no log of the address holds it. `onHere` is told when the
 * app listens to this page as well. A page in which a call goes on stays open
 * where nobody sees it: the app is told, and rings for messages itself then.
 */
export function events(onEvent: (event: Event) => void, onEnd: () => void, onHere: () => void = () => undefined): () => void {
  if (!secret || typeof WebSocket === 'undefined') return () => {};
  const mine = secret;
  const socket = new WebSocket(LOCAL_EVENTS);
  let over = false; const hidden = () => document.visibilityState === 'hidden';
  const seen = () => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ seen: !hidden() })); }; document.addEventListener('visibilitychange', seen);
  socket.addEventListener('open', () => { socket.send(JSON.stringify({ secret: mine })); if (hidden()) seen(); onHere(); });
  socket.addEventListener('message', (message) => {
    try {
      const event = JSON.parse(String(message.data)) as Event;
      if (typeof event.type === 'string') onEvent(event);
    } catch { /* A frame that is not an event is ignored. */ }
  });
  socket.addEventListener('close', () => { document.removeEventListener('visibilitychange', seen); if (!over) onEnd(); });
  return () => { over = true; document.removeEventListener('visibilitychange', seen); socket.close(); };
}

/**
 * The way for what is worth something only now. It carries bytes and no words,
 * and what is late is not waited for. The secret goes first here as well.
 */
export function lively_(onBytes: (bytes: Uint8Array<ArrayBuffer>) => void, onOpen: () => void, onEnd: () => void): { send: (bytes: Uint8Array<ArrayBuffer>) => boolean; waits: () => number; close: () => void } {
  /* No app yet, or none any more: this way is over before it began, and whoever holds it tries again. */ if (!secret || typeof WebSocket === 'undefined') { const timer = setTimeout(onEnd); return { send: () => false, waits: () => 0, close: () => clearTimeout(timer) }; } const mine = secret; const socket = new WebSocket(LOCAL_LIVE); socket.binaryType = 'arraybuffer'; let over = false; let there = false;
  socket.addEventListener('open', () => { socket.send(JSON.stringify({ secret: mine })); there = true; onOpen(); }); socket.addEventListener('message', (message) => { if (message.data instanceof ArrayBuffer) onBytes(new Uint8Array(message.data)); }); socket.addEventListener('close', () => { there = false; if (!over) onEnd(); });
  return { send: (bytes) => { if (!there || socket.readyState !== WebSocket.OPEN) return false; socket.send(bytes); return true; }, waits: () => socket.bufferedAmount, close: () => { over = true; socket.close(); } };
}

/** Whether an error means the app did not answer at all. */
export const isOffline = (error: unknown) => error instanceof LocalError && error.code === 'offline';
