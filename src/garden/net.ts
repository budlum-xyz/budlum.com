/**
 * The Garden Web network: direct WebRTC data channels between validators.
 *
 * There is no Garden server. Every byte of Garden data travels on a direct
 * data channel between two members. Opening a channel needs an offer and an
 * answer to cross once; those signals are signed by the sending validator
 * and travel two ways at once:
 *
 * * through the members already connected, each of which relays a signal
 *   one hop to the validator it names, and
 * * through a public WebRTC rendezvous (PeerJS Cloud), which a member needs
 *   only for its first contact and which never sees Garden content.
 *
 * Each side of a channel proves its validator key and the invite before
 * anything else is answered. The proof signs the DTLS fingerprints both
 * sides see, so whoever relays the signals cannot stand in the middle.
 */
import { addressOf, signatureSchema, TAG, type Key } from './chain.ts';
import { encode64, randomBytes, randomId, sign, verify } from './crypto.ts';
import { z } from 'zod';

const FRAME_LIMIT = 60000;
const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;
const MAX_QUEUED_BYTES = 24 * 1024 * 1024;
const MAX_PENDING = 24;
const CONNECT_TIMEOUT = 25000;
const IDLE_TIMEOUT = 30000;
const SIGNAL_MAX_AGE = 120000;
const SIGNALS_PER_SECOND = 60;
export const BROKER = { host: '0.peerjs.com', key: 'peerjs', version: '1.5.5' };
export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
];

const keyPattern = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const envelopeSchema = z.object({
  v: z.literal(1), chainId: z.string().regex(/^4741[a-f0-9]{12}$/), from: keyPattern, to: keyPattern,
  cid: z.string().regex(/^[a-f0-9]{32}$/), kind: z.enum(['offer', 'answer', 'candidate']), data: z.string().max(20000),
  at: z.number().int().nonnegative(), signature: signatureSchema,
}).strict();
type Envelope = z.infer<typeof envelopeSchema>;
const helloSchema = z.object({ t: z.literal('hello'), v: z.literal(2), chainId: z.string(), key: keyPattern, nonce: z.string().regex(/^[A-Za-z0-9_-]{22}$/), proof: signatureSchema }).strict();
const authSchema = z.object({ t: z.literal('auth'), signature: signatureSchema }).strict();
const relaySchema = z.object({ t: z.literal('signal'), envelope: envelopeSchema, ttl: z.number().int().min(0).max(1) }).strict();

export type Link = {
  readonly id: string; key: Key; readonly initiator: boolean; ready: boolean;
  pc: RTCPeerConnection; dc: RTCDataChannel | null;
  nonce: string; peerNonce: string | null; peerKey: Key | null; authSent: boolean; helloSent: boolean;
  lastSeen: number; opened: number; queue: Promise<void>; queued: number; sending: Promise<void>;
  parts: Map<string, { count: number; got: Map<number, string>; size: number }>;
  pendingCandidates: RTCIceCandidateInit[]; timer: ReturnType<typeof setTimeout> | null; closed: boolean;
  signalBudget: { at: number; used: number };
};
export type MeshEvents = {
  ready(link: Link): void;
  message(link: Link, message: unknown): void;
  closed(link: Link): void;
  broker(state: 'connecting' | 'online' | 'offline' | 'taken'): void;
};
export type MeshOptions = {
  chainId: string; me: Key; privateKey: CryptoKey; inviteKey: Key; proof: string;
  events: MeshEvents; iceServers?: RTCIceServer[];
};

/** Diagnostics, off unless `localStorage['garden-debug']` is set on this device. */
const DEBUG = (() => { try { return Boolean(globalThis.localStorage?.getItem('garden-debug')); } catch { return false; } })();
export function debug(...items: unknown[]) { if (DEBUG) console.debug('[garden]', ...items); }

function fingerprint(sdp: string | undefined) {
  const match = /a=fingerprint:(\S+) ([0-9A-Fa-f:]+)/.exec(sdp || '');
  return match ? `${match[1].toLowerCase()} ${match[2].toUpperCase()}` : '';
}

/** A connection to the public rendezvous. It relays signed signals and nothing else. */
class Broker {
  private socket: WebSocket | null = null;
  private token = randomId();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private stopped = false;
  state: 'connecting' | 'online' | 'offline' | 'taken' = 'connecting';
  private readonly id: string;
  private readonly onEnvelope: (payload: unknown) => void;
  private readonly onState: (state: Broker['state']) => void;
  constructor(id: string, onEnvelope: (payload: unknown) => void, onState: (state: Broker['state']) => void) { this.id = id; this.onEnvelope = onEnvelope; this.onState = onState; }
  start() { this.open(); }
  private set(state: Broker['state']) { if (this.state !== state) { debug('broker', state); this.state = state; this.onState(state); } }
  private open() {
    if (this.stopped) return;
    this.set(this.state === 'taken' ? 'taken' : 'connecting');
    let socket: WebSocket;
    try { socket = new WebSocket(`wss://${BROKER.host}/peerjs?key=${BROKER.key}&id=${this.id}&token=${this.token}&version=${BROKER.version}`); }
    catch { this.schedule(); return; }
    this.socket = socket;
    socket.onmessage = (event) => {
      if (this.socket !== socket || typeof event.data !== 'string' || event.data.length > 100000) return;
      let message: { type?: string; payload?: unknown };
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.type === 'OPEN') { this.attempts = 0; this.set('online'); }
      else if (message.type === 'ID-TAKEN') { this.set('taken'); socket.close(); }
      else if (message.type === 'OFFER' || message.type === 'ANSWER' || message.type === 'CANDIDATE') this.onEnvelope(message.payload);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.heartbeat = null;
      if (this.state !== 'taken') this.set('offline');
      this.schedule();
    };
    socket.onopen = () => {
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'HEARTBEAT' })); }, 5000);
    };
  }
  private schedule() {
    if (this.stopped || this.retry) return;
    const wait = this.state === 'taken' ? 20000 : Math.min(30000, 1000 * 2 ** Math.min(this.attempts++, 5));
    this.retry = setTimeout(() => { this.retry = null; this.open(); }, wait);
  }
  send(dst: string, kind: Envelope['kind'], payload: Envelope) {
    if (this.socket?.readyState !== WebSocket.OPEN || this.state !== 'online') return false;
    this.socket.send(JSON.stringify({ type: kind === 'offer' ? 'OFFER' : kind === 'answer' ? 'ANSWER' : 'CANDIDATE', dst, payload }));
    return true;
  }
  stop() {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.heartbeat) clearInterval(this.heartbeat);
    const socket = this.socket; this.socket = null;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'LEAVE' }));
    socket?.close();
  }
}

export class Mesh {
  readonly links = new Map<string, Link>();
  private broker: Broker | null = null;
  private seen = new Map<string, number>();
  private stopped = false;
  private sweeper: ReturnType<typeof setInterval> | null = null;
  private addresses = new Map<Key, string>();
  private envelopes: Promise<void> = Promise.resolve();
  private readonly options: MeshOptions;
  constructor(options: MeshOptions) { this.options = options; }
  get brokerState() { return this.broker?.state ?? 'offline'; }

  async start() {
    const address = await addressOf(this.options.chainId, this.options.me);
    if (this.stopped) return;
    this.broker = new Broker(address, (payload) => { void this.onEnvelope(payload, null); }, (state) => this.options.events.broker(state));
    this.broker.start();
    this.sweeper = setInterval(() => this.sweep(), 5000);
  }
  stop() {
    this.stopped = true;
    if (this.sweeper) clearInterval(this.sweeper);
    this.broker?.stop();
    for (const link of [...this.links.values()]) this.close(link);
  }
  /** Ready links, one per validator key. */
  ready() { return [...this.links.values()].filter((link) => link.ready && !link.closed); }
  linkTo(key: Key) { return this.ready().find((link) => link.key === key) ?? null; }
  isReachingFor(key: Key) { return [...this.links.values()].some((link) => link.key === key && !link.closed); }
  pending() { return [...this.links.values()].filter((link) => !link.ready && !link.closed).length; }

  private async address(key: Key) {
    let value = this.addresses.get(key);
    if (!value) { value = await addressOf(this.options.chainId, key); if (this.addresses.size > 512) this.addresses.clear(); this.addresses.set(key, value); }
    return value;
  }
  private createLink(id: string, key: Key, initiator: boolean): Link {
    const pc = new RTCPeerConnection({ iceServers: this.options.iceServers ?? ICE_SERVERS });
    const link: Link = {
      id, key, initiator, ready: false, pc, dc: null, nonce: encode64(randomBytes(16)), peerNonce: null, peerKey: null, authSent: false, helloSent: false,
      lastSeen: Date.now(), opened: Date.now(), queue: Promise.resolve(), queued: 0, sending: Promise.resolve(), parts: new Map(),
      pendingCandidates: [], timer: null, closed: false, signalBudget: { at: 0, used: 0 },
    };
    this.links.set(id, link);
    link.timer = setTimeout(() => { if (!link.ready) this.close(link); }, CONNECT_TIMEOUT);
    pc.onicecandidate = (event) => { if (event.candidate) void this.signal(link, 'candidate', JSON.stringify(event.candidate.toJSON())); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.close(link); };
    pc.ondatachannel = (event) => { if (!initiator && !link.dc && event.channel.label === 'garden-web-v2') this.attachChannel(link, event.channel); else event.channel.close(); };
    return link;
  }
  /** Open a channel to the validator `key`, unless one is open or opening. */
  async dial(key: Key) {
    if (this.stopped || key === this.options.me || this.isReachingFor(key) || this.pending() >= MAX_PENDING) return;
    const link = this.createLink(randomId(), key, true);
    try {
      this.attachChannel(link, link.pc.createDataChannel('garden-web-v2', { ordered: true }));
      await link.pc.setLocalDescription(await link.pc.createOffer());
      // An offer nobody carried is dropped at once, so the dial can be tried again.
      if (!await this.signal(link, 'offer', link.pc.localDescription!.sdp)) this.close(link);
    } catch { this.close(link); }
  }
  /** Send a signed signal through the rendezvous and through every open link,
   * which forwards it one hop. Returns whether any path took it. */
  private async signal(link: Link, kind: Envelope['kind'], data: string) {
    if (link.closed || this.stopped) return false;
    const body = { v: 1 as const, chainId: this.options.chainId, from: this.options.me, to: link.key, cid: link.id, kind, data, at: Date.now() };
    const envelope: Envelope = { ...body, signature: await sign(body, this.options.privateKey, TAG.signal) };
    this.remember(envelope.signature);
    let carried = this.broker?.send(await this.address(link.key), kind, envelope) ?? false;
    debug('signal out', kind, link.key.slice(0, 6), carried, this.ready().length);
    for (const other of this.ready()) if (other !== link && other.key !== link.key) { this.send(other, { t: 'signal', envelope, ttl: 1 }); carried = true; }
    return carried;
  }
  private remember(id: string) {
    this.seen.set(id, Date.now());
    if (this.seen.size > 4096) for (const key of [...this.seen.keys()].slice(0, 1024)) this.seen.delete(key);
  }
  /** Signals are handled one at a time, in arrival order, so a candidate
   * never overtakes the offer of its connection. */
  private onEnvelope(payload: unknown, via: Link | null) {
    const task = this.envelopes.then(() => this.handleEnvelope(payload, via));
    this.envelopes = task.catch(() => {});
    return task;
  }
  private async handleEnvelope(payload: unknown, via: Link | null) {
    const parsed = envelopeSchema.safeParse(payload);
    if (!parsed.success || this.stopped) return;
    const envelope = parsed.data;
    if (envelope.chainId !== this.options.chainId || this.seen.has(envelope.signature) || Math.abs(Date.now() - envelope.at) > SIGNAL_MAX_AGE) return;
    if (envelope.to !== this.options.me) {
      // Relay one hop to the validator the signal names.
      const target = via ? this.linkTo(envelope.to) : null;
      if (target && target !== via) { this.remember(envelope.signature); this.send(target, { t: 'signal', envelope, ttl: 0 }); }
      return;
    }
    const { signature, ...body } = envelope;
    debug('signal in', envelope.kind, envelope.from.slice(0, 6), via ? 'relayed' : 'broker');
    if (!await verify(body, signature, envelope.from, TAG.signal)) return;
    this.remember(signature);
    let link = this.links.get(envelope.cid);
    if (link && link.key !== envelope.from) return;
    try {
      if (envelope.kind === 'offer') {
        if (link || envelope.from === this.options.me || this.pending() >= MAX_PENDING) return;
        link = this.createLink(envelope.cid, envelope.from, false);
        await link.pc.setRemoteDescription({ type: 'offer', sdp: envelope.data });
        await this.flushCandidates(link);
        await link.pc.setLocalDescription(await link.pc.createAnswer());
        if (!await this.signal(link, 'answer', link.pc.localDescription!.sdp)) this.close(link);
      } else if (envelope.kind === 'answer') {
        if (!link || !link.initiator || link.pc.signalingState !== 'have-local-offer') return;
        await link.pc.setRemoteDescription({ type: 'answer', sdp: envelope.data });
        await this.flushCandidates(link);
      } else if (link) {
        const candidate = JSON.parse(envelope.data) as RTCIceCandidateInit;
        if (link.pc.remoteDescription) await link.pc.addIceCandidate(candidate);
        else if (link.pendingCandidates.length < 64) link.pendingCandidates.push(candidate);
      }
    } catch { if (link && !link.ready) this.close(link); }
  }
  private async flushCandidates(link: Link) {
    for (const candidate of link.pendingCandidates.splice(0)) await link.pc.addIceCandidate(candidate).catch(() => {});
  }
  private attachChannel(link: Link, dc: RTCDataChannel) {
    link.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = 256 * 1024;
    dc.onopen = () => { void this.sendHello(link); };
    dc.onclose = () => this.close(link);
    dc.onerror = () => this.close(link);
    dc.onmessage = (event) => {
      if (typeof event.data !== 'string') { this.close(link); return; }
      link.lastSeen = Date.now();
      this.onFrame(link, event.data);
    };
    if (dc.readyState === 'open') void this.sendHello(link);
  }
  private async sendHello(link: Link) {
    // A channel the peer opened can already be open when it arrives, and still fire `open`.
    if (link.closed || link.helloSent) return;
    link.helloSent = true;
    this.rawSend(link, JSON.stringify({ t: 'hello', v: 2, chainId: this.options.chainId, key: this.options.me, nonce: link.nonce, proof: this.options.proof }));
  }
  private authBody(link: Link, signer: Key, peer: Key, nonce: string, local: string, remote: string) {
    return { chainId: this.options.chainId, signer, peer, nonce, local, remote, initiator: link.initiator === (signer === this.options.me) };
  }
  private onFrame(link: Link, frame: string) {
    if (frame.startsWith('\u0001')) {
      const match = /^\u0001([a-f0-9]{16}):(\d{1,4}):(\d{1,4}):/.exec(frame);
      if (!match || !link.ready) { this.close(link); return; }
      const [, id, indexText, countText] = match;
      const index = Number(indexText), total = Number(countText);
      const data = frame.slice(match[0].length);
      let part = link.parts.get(id);
      if (!part) {
        if (link.parts.size >= 8 || total < 2 || total * FRAME_LIMIT > MAX_MESSAGE_BYTES * 1.5) { this.close(link); return; }
        part = { count: total, got: new Map(), size: 0 }; link.parts.set(id, part);
      }
      if (index >= part.count || part.count !== total || part.got.has(index)) { this.close(link); return; }
      part.got.set(index, data); part.size += data.length;
      if (part.size > MAX_MESSAGE_BYTES * 1.5) { this.close(link); return; }
      if (part.got.size < part.count) return;
      link.parts.delete(id);
      let whole = '';
      for (let i = 0; i < part.count; i++) whole += part.got.get(i)!;
      this.deliver(link, whole);
      return;
    }
    this.deliver(link, frame);
  }
  private deliver(link: Link, text: string) {
    if (link.queued + text.length > MAX_QUEUED_BYTES) { this.close(link); return; }
    link.queued += text.length;
    link.queue = link.queue.then(async () => {
      if (link.closed) return;
      let message: unknown;
      try { message = JSON.parse(text); } catch { this.close(link); return; }
      if (!link.ready) { await this.handshake(link, message); return; }
      const relay = relaySchema.safeParse(message);
      if (relay.success) {
        const now = Date.now();
        if (now - link.signalBudget.at > 1000) link.signalBudget = { at: now, used: 0 };
        if (++link.signalBudget.used > SIGNALS_PER_SECOND) return;
        await this.onEnvelope(relay.data.envelope, relay.data.ttl > 0 ? link : null);
        return;
      }
      if ((message as { t?: unknown } | null)?.t === 'ping') return;
      this.options.events.message(link, message);
    }).catch(() => this.close(link)).finally(() => { link.queued -= text.length; });
  }
  private async handshake(link: Link, message: unknown) {
    const hello = helloSchema.safeParse(message);
    if (hello.success) {
      const value = hello.data;
      if (link.peerKey || value.chainId !== this.options.chainId || value.key !== link.key || value.key === this.options.me) { debug('hello refused'); this.close(link); return; }
      if (!await verify({ chainId: this.options.chainId, joiner: value.key }, value.proof, this.options.inviteKey, TAG.join)) { debug('hello proof refused'); this.close(link); return; }
      link.peerKey = value.key; link.peerNonce = value.nonce;
      const local = fingerprint(link.pc.localDescription?.sdp), remote = fingerprint(link.pc.remoteDescription?.sdp);
      if (!local || !remote) { this.close(link); return; }
      const signature = await sign(this.authBody(link, this.options.me, value.key, value.nonce, local, remote), this.options.privateKey, TAG.hello);
      link.authSent = true;
      this.rawSend(link, JSON.stringify({ t: 'auth', signature }));
      return;
    }
    const auth = authSchema.safeParse(message);
    if (!auth.success || !link.peerKey || !link.authSent) { debug('handshake out of order'); this.close(link); return; }
    const local = fingerprint(link.pc.localDescription?.sdp), remote = fingerprint(link.pc.remoteDescription?.sdp);
    // The peer signed what it sees: its local fingerprint is our remote one.
    if (!await verify(this.authBody(link, link.peerKey, this.options.me, link.nonce, remote, local), auth.data.signature, link.peerKey, TAG.hello)) { debug('auth refused'); this.close(link); return; }
    link.ready = true;
    if (link.timer) clearTimeout(link.timer);
    link.timer = null;
    // Two channels to one validator: both sides keep the one the smaller key opened.
    for (const other of [...this.links.values()]) {
      if (other === link || other.key !== link.key || other.closed || !other.ready) continue;
      const preferInitiator = this.options.me < link.key;
      const keepNew = link.initiator === preferInitiator ? (other.initiator !== preferInitiator || link.opened >= other.opened) : false;
      if (keepNew) this.close(other); else { this.close(link); return; }
    }
    debug('ready', link.key.slice(0, 6), link.initiator);
    this.options.events.ready(link);
  }
  private rawSend(link: Link, frame: string) {
    if (link.closed || link.dc?.readyState !== 'open') return false;
    try { link.dc.send(frame); return true; } catch { this.close(link); return false; }
  }
  /** Send one message. Large messages are cut into frames; a busy channel waits. */
  send(link: Link, message: unknown): Promise<boolean> {
    if (link.closed || !link.ready) return Promise.resolve(false);
    const text = JSON.stringify(message);
    if (text.length > MAX_MESSAGE_BYTES) return Promise.resolve(false);
    const work = link.sending.then(async () => {
      const frames: string[] = [];
      if (text.length <= FRAME_LIMIT) frames.push(text);
      else {
        const id = randomId().slice(0, 16), total = Math.ceil(text.length / FRAME_LIMIT);
        for (let i = 0; i < total; i++) frames.push(`\u0001${id}:${i}:${total}:` + text.slice(i * FRAME_LIMIT, (i + 1) * FRAME_LIMIT));
      }
      for (const frame of frames) {
        const dc = link.dc;
        if (!dc || link.closed) return false;
        if (dc.bufferedAmount > 1024 * 1024) {
          const drained = await new Promise<boolean>((resolve) => {
            const done = (value: boolean) => { clearTimeout(timer); dc.removeEventListener('bufferedamountlow', low); resolve(value); };
            const low = () => done(true);
            const timer = setTimeout(() => done(false), 15000);
            dc.addEventListener('bufferedamountlow', low);
          });
          if (!drained) { this.close(link); return false; }
        }
        if (!this.rawSend(link, frame)) return false;
      }
      return true;
    });
    link.sending = work.then(() => {}, () => {});
    return work.catch(() => false);
  }
  close(link: Link) {
    if (link.closed) return;
    debug('close', link.key.slice(0, 6), link.ready);
    link.closed = true;
    if (link.timer) clearTimeout(link.timer);
    this.links.delete(link.id);
    try { link.dc?.close(); } catch { /* already closed */ }
    try { link.pc.close(); } catch { /* already closed */ }
    link.parts.clear();
    if (link.ready) this.options.events.closed(link);
  }
  private sweep() {
    const now = Date.now();
    for (const link of [...this.links.values()]) {
      if (link.ready && now - link.lastSeen > IDLE_TIMEOUT) this.close(link);
      else if (link.ready) this.rawSend(link, JSON.stringify({ t: 'ping' }));
    }
    for (const [id, at] of this.seen) if (now - at > SIGNAL_MAX_AGE * 2) this.seen.delete(id);
  }
}
