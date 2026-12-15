/**
 * WebRTC links of the web host (Garden Protocol v4, section 5.12.4-5.12.6).
 *
 * One `RTCPeerConnection` per peer with one ordered data channel labelled
 * `garden-v4` carrying binary frames of at most 16,384 bytes. The host
 * reassembles nothing and decodes nothing: frames go to the core as
 * `PeerFrame` inputs, and the core's `Send` outputs go out unchanged. The
 * host only extracts the two DTLS fingerprints the core binds into the
 * handshake, applies backpressure on `bufferedAmount`, and closes links on
 * the core's word or after the connect timeout. ICE servers come only from
 * the members' contacts and settings: none by default.
 */
export const CHANNEL_LABEL = 'garden-v4';
export const MAX_FRAME_BYTES = 16384;
export const LOW_WATER = 1024 * 1024;
export const HIGH_WATER = 8 * 1024 * 1024;
export const CONNECT_TIMEOUT_MS = 25_000;
export const PAIRING_TIMEOUT_MS = 5 * 60_000;
export const MAX_PENDING_LINKS = 24;
/** What the UI says when two devices without a STUN server cannot see each other (5.12.1). */
export const NO_PATH_TEXT = 'These devices cannot see each other. Add a STUN server in Connections, use the same network, or connect through a member both can reach.';

export type TransportEvents = {
  up(peer: bigint, initiator: boolean, localFingerprint: string, remoteFingerprint: string): void;
  frame(peer: bigint, bytes: Uint8Array): void;
  down(peer: bigint): void;
  signal(peer: bigint, kind: 'offer' | 'answer' | 'candidate', payload: string): void;
};

/** `"<algorithm lowercase> <HEX:UPPER>"` from an SDP `a=fingerprint:` line, or null (the v3 rule). */
export function normalizeFingerprint(sdp: string): string | null {
  const match = /^a=fingerprint:([A-Za-z0-9-]+)\s+([0-9A-Fa-f:]+)\s*$/m.exec(sdp);
  return match ? `${match[1].toLowerCase()} ${match[2].toUpperCase()}` : null;
}

type Link = { peer: bigint; pc: RTCPeerConnection; dc: RTCDataChannel | null; initiator: boolean; queue: Uint8Array[]; timer: ReturnType<typeof setTimeout> | null; up: boolean; closed: boolean };

export class Transport {
  private links = new Map<bigint, Link>();
  private next = 1n;
  private readonly events: TransportEvents;
  private iceServers: RTCIceServer[];
  constructor(events: TransportEvents, iceServers: RTCIceServer[] = []) { this.events = events; this.iceServers = iceServers; }

  /** Replace the ICE servers the members chose; used by links opened from now on. */
  setIceServers(servers: RTCIceServer[]) { this.iceServers = servers.map((server) => ({ ...server })); }
  pendingCount() { return [...this.links.values()].filter((link) => !link.up && !link.closed).length; }

  /** Open a link as the initiator; returns the host handle the core will name it by. */
  async dial(manual = false): Promise<bigint> {
    if (this.pendingCount() >= MAX_PENDING_LINKS) throw new Error('Too many connections are being opened at once.');
    const link = this.create(true, manual);
    link.dc = link.pc.createDataChannel(CHANNEL_LABEL, { ordered: true });
    this.wire(link, link.dc);
    const offer = await link.pc.createOffer();
    await link.pc.setLocalDescription(offer);
    this.events.signal(link.peer, 'offer', offer.sdp ?? '');
    return link.peer;
  }
  /** Answer an offer the core accepted; returns the new link's handle. */
  async answer(sdp: string, manual = false): Promise<bigint> {
    if (this.pendingCount() >= MAX_PENDING_LINKS) throw new Error('Too many connections are being opened at once.');
    const link = this.create(false, manual);
    link.pc.ondatachannel = (event) => { if (event.channel.label !== CHANNEL_LABEL) { event.channel.close(); return; } link.dc = event.channel; this.wire(link, event.channel); };
    await link.pc.setRemoteDescription({ type: 'offer', sdp });
    const answer = await link.pc.createAnswer();
    await link.pc.setLocalDescription(answer);
    this.events.signal(link.peer, 'answer', answer.sdp ?? '');
    return link.peer;
  }
  async accept(peer: bigint, sdp: string) { const link = this.links.get(peer); if (link && !link.closed) await link.pc.setRemoteDescription({ type: 'answer', sdp }); }
  async candidate(peer: bigint, json: string) {
    const link = this.links.get(peer);
    if (!link || link.closed) return;
    const parsed = JSON.parse(json) as RTCIceCandidateInit;
    await link.pc.addIceCandidate(parsed).catch(() => undefined);
  }

  /** Send one frame the core produced; frames wait while the channel is above the high-water mark. */
  send(peer: bigint, bytes: Uint8Array) {
    const link = this.links.get(peer);
    if (!link || link.closed || !link.dc) return false;
    if (bytes.length > MAX_FRAME_BYTES) throw new Error('The Garden core produced a frame above 16,384 bytes.');
    if (link.dc.bufferedAmount > HIGH_WATER || link.queue.length) { link.queue.push(bytes); return true; }
    link.dc.send(bytes as Uint8Array<ArrayBuffer>);
    return true;
  }
  close(peer: bigint) {
    const link = this.links.get(peer);
    if (!link || link.closed) return;
    link.closed = true;
    if (link.timer) clearTimeout(link.timer);
    try { link.dc?.close(); } catch { /* already closed */ }
    try { link.pc.close(); } catch { /* already closed */ }
    this.links.delete(peer);
    if (link.up) this.events.down(peer);
  }
  stop() { for (const peer of [...this.links.keys()]) this.close(peer); }

  private create(initiator: boolean, manual: boolean): Link {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const link: Link = { peer: this.next++, pc, dc: null, initiator, queue: [], timer: null, up: false, closed: false };
    this.links.set(link.peer, link);
    link.timer = setTimeout(() => { if (!link.up) this.close(link.peer); }, manual ? PAIRING_TIMEOUT_MS : CONNECT_TIMEOUT_MS);
    pc.onicecandidate = (event) => { if (event.candidate && !manual) this.events.signal(link.peer, 'candidate', JSON.stringify(event.candidate.toJSON())); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.close(link.peer); };
    return link;
  }
  private wire(link: Link, dc: RTCDataChannel) {
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = LOW_WATER;
    dc.onbufferedamountlow = () => { while (link.queue.length && dc.bufferedAmount <= HIGH_WATER) dc.send(link.queue.shift()! as Uint8Array<ArrayBuffer>); };
    dc.onopen = () => {
      const local = normalizeFingerprint(link.pc.localDescription?.sdp ?? '');
      const remote = normalizeFingerprint(link.pc.remoteDescription?.sdp ?? '');
      if (!local || !remote) { this.close(link.peer); return; }
      link.up = true;
      if (link.timer) { clearTimeout(link.timer); link.timer = null; }
      this.events.up(link.peer, link.initiator, local, remote);
    };
    dc.onmessage = (event) => {
      // Text messages belong to protocol 3; the core answers them by closing with code 3.
      if (!(event.data instanceof ArrayBuffer) || event.data.byteLength > MAX_FRAME_BYTES) { this.close(link.peer); return; }
      this.events.frame(link.peer, new Uint8Array(event.data));
    };
    dc.onclose = () => this.close(link.peer);
  }
}
