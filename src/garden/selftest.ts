/**
 * The device self-test Garden runs before it binds a device.
 *
 * Every step is something a validator does all the time: keep sealed records,
 * make and use a non-extractable key, open a peer channel, and put content
 * through the whole B.U.D. path. A device that fails a step is told which one,
 * instead of joining a Garden it could not serve.
 */
import { selfTestRoundTrip } from './bud/index.ts';

export type SelfTestStep = { id: 'storage' | 'keys' | 'channel' | 'bud'; label: string; ok: boolean | null; detail: string };
export const SELF_TEST_BUDGET_MS = 15000;

const STEPS: Pick<SelfTestStep, 'id' | 'label'>[] = [
  { id: 'storage', label: 'Private storage' },
  { id: 'keys', label: 'Device keys' },
  { id: 'channel', label: 'Peer channel' },
  { id: 'bud', label: 'B.U.D. round trip' },
];

async function storage() {
  const name = 'budlum-garden-selftest';
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('probe'); };
    request.onerror = () => reject(new Error('IndexedDB is not available.'));
    request.onsuccess = () => {
      const db = request.result;
      const transaction = db.transaction('probe', 'readwrite');
      transaction.objectStore('probe').put(new Uint8Array(4096), 'probe');
      transaction.oncomplete = () => { db.close(); resolve(); };
      transaction.onerror = () => { db.close(); reject(new Error('A record could not be written.')); };
    };
  });
  await new Promise<void>((resolve) => { const request = indexedDB.deleteDatabase(name); request.onsuccess = request.onerror = request.onblocked = () => resolve(); });
  return 'Records are written and removed.';
}
async function keys() {
  const pair = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']) as CryptoKeyPair;
  const message = crypto.getRandomValues(new Uint8Array(32));
  const signature = await crypto.subtle.sign('Ed25519', pair.privateKey, message);
  if (!await crypto.subtle.verify('Ed25519', pair.publicKey, signature, message)) throw new Error('A signature did not verify.');
  if (pair.privateKey.extractable) throw new Error('The private key could be exported.');
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, message);
  const opened = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, sealed));
  if (opened.some((value, index) => value !== message[index])) throw new Error('Sealed data did not open.');
  return 'Ed25519 and AES-GCM keys stay inside the browser.';
}
/** Two peer connections on this device, joined by a data channel: the transport every Garden link uses. */
async function channel() {
  const a = new RTCPeerConnection({ iceServers: [] });
  const b = new RTCPeerConnection({ iceServers: [] });
  try {
    a.onicecandidate = (event) => { if (event.candidate) void b.addIceCandidate(event.candidate).catch(() => {}); };
    b.onicecandidate = (event) => { if (event.candidate) void a.addIceCandidate(event.candidate).catch(() => {}); };
    const sent = a.createDataChannel('selftest');
    const received = new Promise<string>((resolve) => { b.ondatachannel = (event) => { event.channel.onmessage = (message) => resolve(String(message.data)); }; });
    const open = new Promise<void>((resolve) => { sent.onopen = () => resolve(); });
    await a.setLocalDescription(await a.createOffer());
    await b.setRemoteDescription(a.localDescription!);
    await b.setLocalDescription(await b.createAnswer());
    await a.setRemoteDescription(b.localDescription!);
    await withTimeout(open, 8000, 'The peer channel did not open.');
    sent.send('garden');
    if (await withTimeout(received, 4000, 'The peer channel carried nothing.') !== 'garden') throw new Error('The peer channel changed a message.');
    return 'A data channel opens and carries messages.';
  } finally { a.close(); b.close(); }
}
async function bud() {
  const started = performance.now();
  await selfTestRoundTrip();
  return `Seal, code, place, lose, rebuild, QR and text in ${Math.round(performance.now() - started)} ms.`;
}
const RUN: Record<SelfTestStep['id'], () => Promise<string>> = { storage, keys, channel, bud };

function withTimeout<T>(promise: Promise<T>, ms: number, message: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

/** Run every step in order, reporting each as it ends; the whole test stays within its budget. */
export async function runSelfTest(report: (steps: SelfTestStep[]) => void = () => {}) {
  const steps: SelfTestStep[] = STEPS.map((step) => ({ ...step, ok: null, detail: '' }));
  const deadline = Date.now() + SELF_TEST_BUDGET_MS;
  report(steps.map((step) => ({ ...step })));
  for (const step of steps) {
    try { step.detail = await withTimeout(RUN[step.id](), Math.max(1000, deadline - Date.now()), 'This step took too long.'); step.ok = true; }
    catch (error) { step.ok = false; step.detail = error instanceof Error ? error.message : 'This step failed.'; }
    report(steps.map((item) => ({ ...item })));
  }
  return { ok: steps.every((step) => step.ok), steps };
}
