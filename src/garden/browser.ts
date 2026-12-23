/**
 * How the browser that was paired once comes back without the app opening it
 * again: a key pair of its own. The private half cannot be read out, not even
 * by this page, and the app keeps the public half until the user forgets the
 * browser in the settings. It is all the page keeps of a garden: no name, no
 * post, no message and no pairing secret is ever written here.
 */
import { call, challenge, pairWith, resume } from './local';

type Known = { browser: string; key: CryptoKey };
const DATABASE = 'garden-browser';
const STORE = 'key';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transact<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  const database = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(database.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result as T);
      request.onerror = () => reject(request.error);
    });
  } finally { database.close(); }
}

/** Whether this browser was paired before. A private window never was. */
export async function known(): Promise<Known | null> {
  try { return await transact<Known | undefined>('readonly', (store) => store.get(STORE)) ?? null; } catch { return null; }
}

const base64url = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');

/** A name the user will know this browser by in the settings. */
function name(): string {
  const agent = navigator.userAgent;
  const browser = /Firefox\//.test(agent) ? 'Firefox' : /SamsungBrowser\//.test(agent) ? 'Samsung Internet' : /EdgA?\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /Chrome\//.test(agent) ? 'Chrome' : 'Browser';
  return browser;
}

/** Make this browser known to the paired app, once. */
export async function remember(): Promise<void> {
  try {
    if (!window.crypto?.subtle || await known()) return;
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    const key = hex(await crypto.subtle.exportKey('raw', pair.publicKey));
    const { browser } = await call<{ browser: string }>('browser.remember', { key, name: name() });
    await transact('readwrite', (store) => store.put({ browser, key: pair.privateKey } satisfies Known, STORE));
  } catch { /* Without it the app opens the page the next time too. */ }
}

/** Let the app know it is this browser again. */
export async function comeBack(mine: Known): Promise<void> {
  const { challenge: asked } = await challenge();
  const signed = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, mine.key, new TextEncoder().encode(`BUDLUM_GARDEN_RESUME_V1|${location.origin}|${asked}`));
  const { secret } = await resume({ browser: mine.browser, challenge: asked, signature: base64url(signed) });
  pairWith(secret);
}

export async function forgetBrowser(): Promise<void> {
  try { await transact('readwrite', (store) => store.delete(STORE)); } catch { /* Nothing was kept. */ }
}
