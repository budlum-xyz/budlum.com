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
 * * through the rendezvous services the invite record names (the public
 *   PeerJS service unless the record says otherwise), which a member needs
 *   only for its first contact and which never see Garden content, and
 * * with no service at all: a direct pairing carries the offer and the
 *   answer as a QR code or a line of text from one screen to the other,
 *   so two devices on the same network meet without the internet.
 *
 * Each side of a channel proves its validator key and the invite before
 * anything else is answered. The proof signs the DTLS fingerprints both
 * sides see, so whoever relays the signals cannot stand in the middle.
 */
import { addressOf, signatureSchema, TAG, type Key } from './chain.ts';
import { encode64, randomBytes, randomId, sign, verify } from './crypto.ts';
import { b64, unb64, utf8 } from './bud/bytes.ts';
import { deflate, inflateUpTo } from './bud/object.ts';
import { DEFAULT_RELAY } from './invite.ts';
import { z } from 'zod';

const FRAME_LIMIT = 60000;
const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;
const MAX_QUEUED_BYTES = 24 * 1024 * 1024;
const MAX_PENDING = 24;
const CONNECT_TIMEOUT = 25000;
const IDLE_TIMEOUT = 30000;
const SIGNAL_MAX_AGE = 120000;
const SIGNALS_PER_SECOND = 60;
const PAIRING_TIMEOUT = 5 * 60 * 1000;
const PAIRING_PREFIX = 'GP1.';
const PEERJS_VERSION = '1.5.5';
/** Where a `peerjs://host[:port]/path?key=k` relay listens. */
export function relayEndpoint(relay: string) {
  const url = new URL(relay);
  const path = url.pathname.replace(/\/+$/, '');
  return { origin: `wss://${url.host}${path}/peerjs`, key: url.searchParams.get('key') || 'peerjs' };
}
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
const pairingSchema = z.object({
  v: z.literal(1), chainId: z.string().regex(/^4741[a-f0-9]{12}$/), kind: z.enum(['offer', 'answer']), from: keyPattern, to: keyPattern.nullable(),
  cid: z.string().regex(/^[a-f0-9]{32}$/), sdp: z.string().max(16000), at: z.number().int().nonnegative(), signature: signatureSchema,
}).strict();
type Pairing = z.infer<typeof pairingSchema>;

export type Link = {
  readonly id: string; key: Key; readonly initiator: boolean; ready: boolean;
  pc: RTCPeerConnection; dc: RTCDataChannel | null;
  nonce: string; peerNonce: string | null; peerKey: Key | null; authSent: boolean; helloSent: boolean;
  lastSeen: number; opened: number; queue: Promise<void>; queued: number; sending: Promise<void>;
  parts: Map<string, { count: number; got: Map<number, string>; size: number }>;
  pendingCandidates: RTCIceCandidateInit[]; timer: ReturnType<typeof setTimeout> | null; closed: boolean;
  signalBudget: { at: number; used: number };
  /** Opened by a direct pairing: the peer's key is learnt from its answer or its hello. */
  manual: boolean;
};
export type MeshEvents = {
  ready(link: Link): void;
  message(link: Link, message: unknown): void;
  closed(link: Link): void;
  broker(state: 'connecting' | 'online' | 'offline' | 'taken' | 'off'): void;
};
export type MeshOptions = {
  chainId: string; me: Key; privateKey: CryptoKey; inviteKey: Key; proof: string;
  events: MeshEvents; iceServers?: RTCIceServer[];
  /** Rendezvous services, as `peerjs://` URLs. */
  relays?: string[];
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
  readonly relay: string;
  private readonly endpoint: { origin: string; key: string };
  private token = randomId();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private stopped = false;
  state: 'connecting' | 'online' | 'offline' | 'taken' = 'connecting';
  private readonly id: string;
  private readonly onEnvelope: (payload: unknown) => void;
  private readonly onState: (state: Broker['state']) => void;
  constructor(relay: string, id: string, onEnvelope: (payload: unknown) => void, onState: (state: Broker['state']) => void) {
    this.relay = relay; this.endpoint = relayEndpoint(relay); this.id = id; this.onEnvelope = onEnvelope; this.onState = onState;
  }
  start() { this.open(); }
  /** The network came back: try at once instead of waiting out the backoff. */
  wake() {
    if (this.stopped || this.state === 'online' || this.state === 'taken') return;
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
    this.attempts = 0;
    if (!this.socket) this.open();
  }
  private set(state: Broker['state']) { if (this.state !== state) { debug('broker', state); this.state = state; this.onState(state); } }
  private open() {
    if (this.stopped) return;
    this.set(this.state === 'taken' ? 'taken' : 'connecting');
    let socket: WebSocket;
    try { socket = new WebSocket(`${this.endpoint.origin}?key=${encodeURIComponent(this.endpoint.key)}&id=${this.id}&token=${this.token}&version=${PEERJS_VERSION}`); }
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
  private brokers: Broker[] = [];
  private seen = new Map<string, number>();
  private stopped = false;
  private sweeper: ReturnType<typeof setInterval> | null = null;
  private addresses = new Map<Key, string>();
  private envelopes: Promise<void> = Promise.resolve();
  private readonly options: MeshOptions;
  constructor(options: MeshOptions) { this.options = options; }
  /** The best state of any rendezvous: online if one is. */
  get brokerState(): Broker['state'] | 'off' {
    const states = this.brokers.map((broker) => broker.state);
    if (!states.length) return 'off';
    return states.includes('online') ? 'online' : states.includes('connecting') ? 'connecting' : states.includes('taken') ? 'taken' : 'offline';
  }

  async start() {
    await this.setRelays(this.options.relays ?? [DEFAULT_RELAY]);
    if (this.stopped) return;
    this.sweeper = setInterval(() => this.sweep(), 5000);
  }
  /**
   * Use these rendezvous servers for first contact, or none at all. With none,
   * members reach each other only through members already connected and by
   * direct pairing; nothing leaves this device for a server.
   */
  async setRelays(relays: string[]) {
    const address = await addressOf(this.options.chainId, this.options.me);
    if (this.stopped) return;
    for (const broker of this.brokers) broker.stop();
    this.brokers = [...new Set(relays)].slice(0, 4).map((relay) => new Broker(relay, address, (payload) => { void this.onEnvelope(payload, null); }, () => this.options.events.broker(this.brokerState)));
    for (const broker of this.brokers) broker.start();
    this.options.events.broker(this.brokerState);
  }
  stop() {
    this.stopped = true;
    if (this.sweeper) clearInterval(this.sweeper);
    for (const broker of this.brokers) broker.stop();
    for (const link of [...this.links.values()]) this.close(link);
  }
  /** The device changed networks (Wi-Fi and mobile data) or came back online. */
  networkChanged() {
    for (const broker of this.brokers) broker.wake();
    for (const link of [...this.links.values()]) if (!link.ready) this.close(link);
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
  private createLink(id: string, key: Key, initiator: boolean, manual = false): Link {
    const pc = new RTCPeerConnection({ iceServers: this.options.iceServers ?? ICE_SERVERS });
    const link: Link = {
      id, key, initiator, ready: false, pc, dc: null, nonce: encode64(randomBytes(16)), peerNonce: null, peerKey: null, authSent: false, helloSent: false,
      lastSeen: Date.now(), opened: Date.now(), queue: Promise.resolve(), queued: 0, sending: Promise.resolve(), parts: new Map(),
      pendingCandidates: [], timer: null, closed: false, signalBudget: { at: 0, used: 0 }, manual,
    };
    this.links.set(id, link);
    link.timer = setTimeout(() => { if (!link.ready) this.close(link); }, manual ? PAIRING_TIMEOUT : CONNECT_TIMEOUT);
    pc.onicecandidate = (event) => { if (event.candidate && !link.manual) void this.signal(link, 'candidate', JSON.stringify(event.candidate.toJSON())); };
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
    const address = await this.address(link.key);
    let carried = false;
    for (const broker of this.brokers) carried = broker.send(address, kind, envelope) || carried;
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
      if (link.manual && !link.key) link.key = value.key;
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
  /** Wait until the browser has gathered its addresses, so one offer or answer carries them all. */
  private gathered(pc: RTCPeerConnection) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(done, 4000);
      function done() { clearTimeout(timer); pc.removeEventListener('icegatheringstatechange', check); resolve(); }
      function check() { if (pc.iceGatheringState === 'complete') done(); }
      pc.addEventListener('icegatheringstatechange', check);
    });
  }
  private async pairingText(body: Omit<Pairing, 'signature'>) {
    const signed: Pairing = { ...body, signature: await sign(body, this.options.privateKey, TAG.pairing) };
    return PAIRING_PREFIX + b64(await deflate(utf8(JSON.stringify(signed))));
  }
  private async readPairing(text: string, kind: Pairing['kind']) {
    const value = text.trim();
    if (!value.startsWith(PAIRING_PREFIX) || value.length > 24000) throw new Error('This is not a Garden pairing code.');
    let pairing: Pairing;
    try { pairing = pairingSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await inflateUpTo(unb64(value.slice(PAIRING_PREFIX.length), 16000), 20000)))); }
    catch { throw new Error('This pairing code is damaged.'); }
    if (pairing.chainId !== this.options.chainId) throw new Error('This pairing code is for another Garden.');
    if (pairing.kind !== kind) throw new Error(kind === 'offer' ? 'This is a pairing answer; scan it on the device that showed the first code.' : 'This is a pairing offer, not an answer.');
    if (Math.abs(Date.now() - pairing.at) > PAIRING_TIMEOUT) throw new Error('This pairing code has expired. Make a new one.');
    if (pairing.from === this.options.me) throw new Error('This pairing code came from this device.');
    const { signature, ...body } = pairing;
    if (!await verify(body, signature, pairing.from, TAG.pairing)) throw new Error('This pairing code is not signed by its sender.');
    return pairing;
  }
  /** Start a direct pairing: the code to show the other device. */
  async pairingOffer() {
    const link = this.createLink(randomId(), '', true, true);
    this.attachChannel(link, link.pc.createDataChannel('garden-web-v2', { ordered: true }));
    await link.pc.setLocalDescription(await link.pc.createOffer());
    await this.gathered(link.pc);
    return { cid: link.id, text: await this.pairingText({ v: 1, chainId: this.options.chainId, kind: 'offer', from: this.options.me, to: null, cid: link.id, sdp: link.pc.localDescription!.sdp, at: Date.now() }) };
  }
  /** Answer a pairing offer shown by another device: the code to show back. */
  async acceptPairing(text: string) {
    const offer = await this.readPairing(text, 'offer');
    if (this.links.has(offer.cid)) throw new Error('This pairing is already open.');
    const link = this.createLink(offer.cid, offer.from, false, true);
    try {
      await link.pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
      await link.pc.setLocalDescription(await link.pc.createAnswer());
      await this.gathered(link.pc);
    } catch (error) { this.close(link); throw error; }
    return this.pairingText({ v: 1, chainId: this.options.chainId, kind: 'answer', from: this.options.me, to: offer.from, cid: offer.cid, sdp: link.pc.localDescription!.sdp, at: Date.now() });
  }
  /** Finish a pairing this device started, with the answer the other device shows. */
  async completePairing(text: string) {
    const answer = await this.readPairing(text, 'answer');
    const link = this.links.get(answer.cid);
    if (!link || !link.manual || !link.initiator || answer.to !== this.options.me) throw new Error('This answer is for another pairing. Start again.');
    if (link.pc.signalingState !== 'have-local-offer') throw new Error('This pairing is already complete.');
    link.key = answer.from;
    await link.pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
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
