/**
 * Optional Budlum rendezvous (Garden Protocol v4, section 5.12.8): a JSON-RPC
 * WebSocket client for `bud_rendezvousSubscribe` and `bud_rendezvousSend`
 * on a Budlum node the members chose. Payloads are sealed signal envelopes
 * the core produced; the node learns IP addresses, opaque topics, sizes and
 * timing, and can neither read nor forge an envelope. Nothing here is used
 * unless a member added a rendezvous URL; there is no default.
 */
import { fromHex, toHex } from '../core/gce.ts';

export const MAX_TOPICS = 4;
export const MAX_PAYLOAD_BYTES = 20480;
export const MAX_ANSWER_BYTES = 64 * 1024;
export const SENDS_PER_MINUTE = 60;
const BACKOFF_MAX_MS = 60_000;

export type RendezvousState = 'off' | 'connecting' | 'online' | 'offline';

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
function fromBase64url(text: string) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** Check a member-chosen Budlum rendezvous address: a `wss://` URL (or `ws://` on localhost for tests). */
export function rendezvousUrl(text: string) {
  const url = new URL(text.trim());
  if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('A Budlum rendezvous is a wss:// address.');
  return url.href;
}

export class BudlumRendezvous {
  state: RendezvousState = 'off';
  private socket: WebSocket | null = null;
  private topics: string[] = [];
  private nextId = 1;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sends: number[] = [];
  private stopped = false;
  private readonly url: string;
  private readonly onPayload: (topic: Uint8Array, payload: Uint8Array) => void;
  private readonly onState: (state: RendezvousState) => void;
  constructor(url: string, onPayload: (topic: Uint8Array, payload: Uint8Array) => void, onState: (state: RendezvousState) => void) {
    this.url = rendezvousUrl(url);
    this.onPayload = onPayload;
    this.onState = onState;
  }
  start() { this.stopped = false; this.connect(); }
  stop() { this.stopped = true; if (this.timer) clearTimeout(this.timer); this.socket?.close(); this.socket = null; this.setState('off'); }

  /** Subscribe to at most four 32-byte topics; a new list replaces the old one. */
  subscribe(topics: Uint8Array[]) {
    this.topics = topics.slice(0, MAX_TOPICS).map((topic) => { if (topic.length !== 32) throw new Error('A rendezvous topic is 32 bytes.'); return toHex(topic); });
    this.sendSubscribe();
  }
  /** Send one sealed payload to a topic, within the node's rate limit. */
  publish(topic: Uint8Array, payload: Uint8Array) {
    if (topic.length !== 32) throw new Error('A rendezvous topic is 32 bytes.');
    if (payload.length > MAX_PAYLOAD_BYTES) throw new Error('A rendezvous payload is at most 20,480 bytes.');
    const now = Date.now();
    this.sends = this.sends.filter((at) => now - at < 60_000);
    if (this.sends.length >= SENDS_PER_MINUTE || this.socket?.readyState !== WebSocket.OPEN) return false;
    this.sends.push(now);
    this.socket.send(JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method: 'bud_rendezvousSend', params: [toHex(topic), base64url(payload)] }));
    return true;
  }

  private setState(state: RendezvousState) { if (this.state !== state) { this.state = state; this.onState(state); } }
  private sendSubscribe() {
    if (this.socket?.readyState !== WebSocket.OPEN || !this.topics.length) return;
    this.socket.send(JSON.stringify({ jsonrpc: '2.0', id: this.nextId++, method: 'bud_rendezvousSubscribe', params: [this.topics] }));
  }
  private connect() {
    if (this.stopped) return;
    this.setState('connecting');
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.onopen = () => { this.attempt = 0; this.setState('online'); this.sendSubscribe(); };
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string' || event.data.length > MAX_ANSWER_BYTES) return;
      let message: { method?: string; params?: { result?: { topic?: string; payload?: string } } };
      try { message = JSON.parse(event.data); } catch { return; }
      const result = message.method === 'bud_rendezvous' ? message.params?.result : undefined;
      if (!result || typeof result.topic !== 'string' || typeof result.payload !== 'string') return;
      try {
        const topic = fromHex(result.topic);
        const payload = fromBase64url(result.payload);
        if (topic.length === 32 && payload.length <= MAX_PAYLOAD_BYTES) this.onPayload(topic, payload);
      } catch { /* a malformed notification is dropped */ }
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.stopped) return;
      this.setState('offline');
      const delay = Math.min(BACKOFF_MAX_MS, 1000 * 2 ** this.attempt++);
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }
}
