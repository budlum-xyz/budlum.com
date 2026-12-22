/**
 * The one connection the Garden page makes besides the site itself: the
 * Garden app's listener on this device's loopback address.
 *
 * Pairing: the page opens the app with an explicit-package Android intent;
 * the app answers by opening `https://budlum.com/garden/#paired=<secret>`.
 * The page takes the secret from the fragment, removes it from the address
 * bar and the history, and keeps it in this module's memory alone. Closing
 * the tab forgets it.
 */
export const LOCAL_PORT = 47613;
export const LOCAL_ORIGIN = `http://127.0.0.1:${LOCAL_PORT}`;
export const LOCAL_EVENTS = `ws://127.0.0.1:${LOCAL_PORT}/v1/events`;
export const APP_PACKAGE = 'com.budlum.garden';
export type LoopbackPermission = PermissionState | 'unsupported';

/** Query Chrome's loopback permission without triggering a request or prompt. */
export async function loopbackPermissionState(permissions: Pick<Permissions, 'query'> | null | undefined = typeof navigator === 'undefined' ? undefined : navigator.permissions): Promise<LoopbackPermission> {
  if (!permissions?.query) return 'unsupported';
  try {
    const descriptor = { name: 'loopback-network' } as unknown as PermissionDescriptor;
    return (await permissions.query(descriptor)).state;
  } catch {
    // Older browsers do not know the granular Local Network Access permission.
    return 'unsupported';
  }
}

/** A pairing secret is 32 random bytes in base64url: exactly 43 characters. */
const SECRET = /^[A-Za-z0-9_-]{43}$/;

let secret: string | null = null;

/** The intent that opens the app's pairing activity, and nothing else. */
export function pairingIntent(): string {
  return `intent://pair#Intent;scheme=budlum-garden;package=${APP_PACKAGE};S.browser_fallback_url=${encodeURIComponent('https://budlum.com/garden/')};end`;
}

/**
 * Take a pairing secret from `#paired=` and scrub it from the address bar and
 * the history. Returns whether one was taken.
 */
export function takePairing(location: Location, history: History): boolean {
  const hash = location.hash;
  if (!hash.startsWith('#paired=')) return false;
  history.replaceState(null, '', location.pathname + location.search);
  const value = hash.slice('#paired='.length);
  if (!SECRET.test(value)) return false;
  secret = value;
  return true;
}

export function paired(): boolean { return secret !== null; }
export function forget() { secret = null; }
/** For tests: set the secret as a pairing would. */
export function pairWith(value: string) { if (SECRET.test(value)) secret = value; }

export class LocalError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

type LoopbackRequestInit = RequestInit & { targetAddressSpace: 'loopback' };
function fetchLoopback(url: string, init: RequestInit): Promise<Response> {
  // Chrome's Local Network Access model requires declaring the destination
  // space so an HTTPS page can request permission for this HTTP loopback API.
  return fetch(url, { ...init, targetAddressSpace: 'loopback' } as LoopbackRequestInit);
}

/** Whether an error means the app did not answer at all. */
export const isOffline = (error: unknown) => error instanceof LocalError && error.code === 'offline';

/** What the app says before pairing: that it runs, and its version. */
export async function hello(signal?: AbortSignal): Promise<{ app: string; version: string } | null> {
  try {
    const response = await fetchLoopback(`${LOCAL_ORIGIN}/v1/hello`, { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', signal });
    if (!response.ok) return null;
    const body = await response.json() as { app?: unknown; version?: unknown };
    return body.app === 'budlum-garden' && typeof body.version === 'string' ? { app: body.app, version: body.version } : null;
  } catch { return null; }
}

/** Call `method` on the paired app. */
export async function call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  if (!secret) throw new LocalError('unpaired', 'This page is not connected to your phone.');
  let response: Response;
  try {
    response = await fetchLoopback(`${LOCAL_ORIGIN}/v1/call`, {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ method, params }),
    });
  } catch {
    throw new LocalError('offline', 'Your phone does not answer.');
  }
  if (response.status === 401 || response.status === 403) { forget(); throw new LocalError('unpaired', 'The app refused this page. Connect again.'); }
  if (response.status === 429) throw new LocalError('busy', 'Too many attempts. Wait a minute.');
  const body = await response.json().catch(() => null) as { result?: T; error?: { code?: string; message?: string } } | null;
  if (!response.ok || !body || body.error) throw new LocalError(body?.error?.code ?? 'error', body?.error?.message ?? 'The app could not answer.');
  return body.result as T;
}

/**
 * Listen to the app's events. The secret goes in the first message, never in
 * the address, so no log of the address holds it.
 */
export function events(onEvent: (event: { kind: string; [key: string]: unknown }) => void): () => void {
  if (!secret || typeof WebSocket === 'undefined') return () => {};
  const socket = new WebSocket(LOCAL_EVENTS);
  socket.addEventListener('open', () => socket.send(JSON.stringify({ secret })));
  socket.addEventListener('message', (message) => {
    try {
      const event = JSON.parse(String(message.data)) as { kind?: unknown };
      if (typeof event.kind === 'string') onEvent(event as { kind: string });
    } catch { /* A frame that is not an event is ignored. */ }
  });
  return () => socket.close();
}
