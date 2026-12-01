import type { DataConnection, Peer } from 'peerjs';
import { decode64, encode64, hash, importRoomKey, randomBytes, randomId, seal, sign, unseal, verify } from './crypto.ts';
import { cipherSchema, createProposal, makeCertificate, makeInvitation, packetSchema, titleSchema, validCertificate, validateEntry, validateInvitation, type Packet } from './protocol.ts';
import { GardenStorageError, GardenVault } from './vault.ts';
import { imageType, validateImage } from './images.ts';
import { CHUNK_BYTES, MAX_ENTRIES, MAX_IMAGE_BYTES, MAX_MEMBERS, type Entry, type GardenSnapshot, type ImageAsset, type Member, type Profile, type Proposal, type Receipt, type RoomRecord } from './types.ts';

interface Link {
  connection: DataConnection; member: Member | null; nonce: string | null;
  ready: boolean; hostVerified: boolean; lastSeen: number;
  rx: Promise<void>; tx: Promise<void>; queued: number; failures: number;
  timer: ReturnType<typeof setTimeout> | null;
}
interface IncomingAsset {
  link: Link; hash: string; size: number; count: number;
  parts: Map<number, Uint8Array>; total: number; started: number;
}
const textEncoder = new TextEncoder();

export async function createGarden(vault: GardenVault, name: string, requireApproval = false): Promise<RoomRecord> {
  const id = randomId();
  const room = { id, name: titleSchema.parse(name), owner: vault.profile.publicKey, peerId: 'gdn-' + id, createdAt: Date.now(), invitationVersion: 1 };
  const invitation = await makeInvitation(room, encode64(randomBytes(32)), vault.privateKey);
  const record: RoomRecord = { invitation, certificate: null, sequence: 0, updatedAt: Date.now(), requireApproval, revoked: [] };
  await vault.saveRoom(record);
  return record;
}

export async function joinGarden(vault: GardenVault, invitation: RoomRecord['invitation']): Promise<RoomRecord> {
  await validateInvitation(invitation);
  const saved = await vault.read<RoomRecord>('room:' + invitation.room.id);
  if (saved && (saved.invitation.room.owner !== invitation.room.owner || saved.invitation.secret !== invitation.secret)) throw new Error('This invitation does not match the Garden saved on this device.');
  const record: RoomRecord = saved ? { ...saved, invitation, updatedAt: Date.now() } : { invitation, certificate: null, sequence: 0, updatedAt: Date.now(), requireApproval: false, revoked: [] };
  await vault.saveRoom(record);
  return record;
}

export class GardenSession {
  readonly vault: GardenVault;
  record: RoomRecord;
  private peer: Peer | null = null;
  private roomKey: CryptoKey | null = null;
  private links = new Map<string, Link>();
  private people = new Map<string, Member>();
  private entries = new Map<string, Entry>();
  private assets = new Set<string>();
  private incoming = new Map<string, IncomingAsset>();
  private pendingImages = new Map<string, { proposal: Proposal; link: Link; started: number }>();
  private requests = new Map<string, { link: Link; profile: Profile }>();
  private listeners = new Set<() => void>();
  private current: GardenSnapshot;
  private stopped = false;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private operationQueue: Promise<void> = Promise.resolve();
  private sendingAssets = new Set<string>();
  private releaseLock: (() => void) | null = null;
  private hasLease = false;
  private starting = false;
  private accessDenied = false;
  private hostClaimed = false;

  constructor(vault: GardenVault, record: RoomRecord) {
    this.vault = vault; this.record = record;
    this.current = { room: record.invitation.room, role: this.isHost ? 'host' : 'member', connection: 'connecting', entries: [], members: [], assetReady: [], requests: [], error: null, notice: null, transfer: 0 };
  }
  get isHost() { return this.record.invitation.room.owner === this.vault.profile.publicKey; }
  get canManage() { return this.isHost && this.hostClaimed && !this.stopped && this.hasLease && this.current.connection !== 'error'; }
  get canPublish() { return !this.stopped && this.hasLease && !this.accessDenied && this.current.connection !== 'error' && (this.isHost ? this.hostClaimed : Boolean(this.record.certificate)); }
  get snapshot() { return this.current; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(change: Partial<GardenSnapshot> = {}) {
    if (this.stopped) return;
    this.current = { ...this.current, ...change,
      room: this.record.invitation.room,
      entries: [...this.entries.values()].sort((a, b) => (a.receipt?.sequence ?? Number.MAX_SAFE_INTEGER) - (b.receipt?.sequence ?? Number.MAX_SAFE_INTEGER) || a.payload.createdAt - b.payload.createdAt),
      members: [...this.people.values()].map((person) => ({ ...person })),
      assetReady: [...this.assets],
      requests: [...this.requests.values()].map(({ link, profile }) => ({ peerId: link.connection.peer, publicKey: profile.publicKey, name: profile.name })),
    };
    for (const listener of this.listeners) listener();
  }
  private fail(message: string) { this.update({ error: message }); }
  clearError() { this.update({ error: null }); }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const task = this.operationQueue.then(operation);
    this.operationQueue = task.then(() => {}, () => {});
    return task;
  }

  async start() {
    if (this.starting || this.hasLease || this.stopped) return;
    this.starting = true;
    try {
    const saved = await this.vault.read<RoomRecord>('room:' + this.record.invitation.room.id);
    if (saved) this.record = saved;
    this.entries.clear(); this.people.clear(); this.assets.clear();
    await validateInvitation(this.record.invitation, false);
    this.roomKey = await importRoomKey(this.record.invitation.secret);
    for (const entry of await this.vault.entries(this.record.invitation.room.id)) {
      try { this.entries.set(entry.id, await validateEntry(entry, this.record.invitation.room)); } catch { /* Corrupt records never become shared content. */ }
    }
    const savedPeople = await this.vault.read<Member[]>('members:' + this.record.invitation.room.id) || [];
    for (const member of savedPeople) {
      if (!this.record.revoked.includes(member.publicKey) && await validCertificate(member.certificate, this.record.invitation.room, member.publicKey)) this.people.set(member.publicKey, { ...member, online: false });
    }
    this.people.set(this.vault.profile.publicKey, { publicKey: this.vault.profile.publicKey, name: this.vault.profile.name, online: false, certificate: this.record.certificate });
    for (const entry of this.entries.values()) {
      if (entry.receipt) this.record.sequence = Math.max(this.record.sequence, entry.receipt.sequence);
      if (entry.payload.asset && await this.vault.hasAsset(this.record.invitation.room.id, entry.payload.asset.hash)) this.assets.add(entry.payload.asset.hash);
    }
    this.update();
    if (navigator.locks) {
      const acquired = await new Promise<boolean>((resolve) => {
        void navigator.locks.request('garden-web:' + this.vault.profile.id, { ifAvailable: true }, async (lock) => {
          if (!lock) { resolve(false); return; }
          await new Promise<void>((release) => { this.releaseLock = release; resolve(true); });
        });
      });
      if (!acquired) { this.update({ connection: 'error', error: 'Garden is already open in another tab. Close that session first.' }); return; }
    }
    if (this.stopped) { this.releaseLock?.(); return; }
    this.hasLease = true;
    await this.openPeer();
    this.heartbeat = setInterval(() => {
      const now = Date.now();
      for (const link of this.links.values()) {
        if (link.ready && now - link.lastSeen > 45000) link.connection.close();
        else if (link.ready) void this.send(link, { type: 'ping', nonce: randomId() }).catch(() => {});
      }
      for (const [key, asset] of this.incoming) if (now - asset.started > 90000) this.incoming.delete(key);
      for (const [key, pending] of this.pendingImages) if (now - pending.started > 90000) this.pendingImages.delete(key);
    }, 12000);
    } finally { this.starting = false; }
  }

  private async openPeer() {
    if (this.stopped) return;
    this.hostClaimed = false;
    this.update({ connection: 'connecting', error: null });
    const { Peer } = await import('peerjs');
    if (this.stopped) return;
    const id = this.isHost ? this.record.invitation.room.peerId : 'gdn-member-' + randomId();
    const peer = new Peer(id, { secure: true, debug: 0 });
    this.peer = peer;
    peer.on('open', () => {
      if (this.stopped || this.peer !== peer) return;
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = null; this.retries = 0;
      if (this.isHost) {
        this.hostClaimed = true;
        this.setSelfOnline(true); this.update({ connection: 'online', error: null });
        for (const entry of this.entries.values()) if (!entry.receipt && entry.payload.author === this.vault.profile.publicKey && (!entry.payload.asset || this.assets.has(entry.payload.asset.hash))) {
          void this.finalize(entry).catch((error) => this.fail(error instanceof Error ? error.message : 'The saved message could not be shared.'));
        }
      } else this.connectHost();
    });
    peer.on('connection', (connection) => {
      if (!this.isHost || this.links.size >= MAX_MEMBERS + 8 || connection.label !== 'garden-web-v1') { connection.close(); return; }
      this.attach(connection);
    });
    peer.on('disconnected', () => {
      if (this.stopped || this.peer !== peer || this.current.connection === 'error') return;
      this.update({ connection: this.isHost ? 'connecting' : this.current.connection });
      if (this.retries++ < 4) this.retryTimer = setTimeout(() => { this.retryTimer = null; if (!this.stopped && !peer.destroyed && peer.disconnected) peer.reconnect(); }, Math.min(15000, 1500 * 2 ** this.retries));
      else this.fail('The connection service is unavailable. Your saved content is still here.');
    });
    peer.on('error', (error) => {
      if (this.stopped || this.peer !== peer) return;
      if (error.type === 'peer-unavailable') {
        this.update({ connection: 'waiting', error: null, notice: 'Waiting for the host to open this Garden.' });
        this.scheduleRetry();
      } else if (error.type === 'unavailable-id') {
        this.hostClaimed = false;
        this.update({ connection: 'error', error: 'This Garden is already open on another device.' });
      } else if (error.type === 'network' || error.type === 'server-error' || error.type === 'socket-error' || error.type === 'socket-closed') {
        this.update({ connection: 'offline', error: 'Could not reach the connection service. Check your connection and try again.' });
      } else this.fail('A peer connection could not be established. Try connecting again.');
    });
  }
  private setSelfOnline(online: boolean) {
    const member = this.people.get(this.vault.profile.publicKey);
    if (member) this.people.set(member.publicKey, { ...member, name: this.vault.profile.name, online });
  }
  private connectHost() {
    if (this.stopped || !this.peer?.open || [...this.links.values()].some((link) => link.connection.peer === this.record.invitation.room.peerId && link.connection.open)) return;
    const connection = this.peer.connect(this.record.invitation.room.peerId, { label: 'garden-web-v1', reliable: true, serialization: 'binary', metadata: { garden: this.record.invitation.room.id } });
    this.attach(connection);
  }
  private scheduleRetry() {
    if (this.stopped || this.isHost || this.retryTimer || this.retries >= 4) return;
    this.retries++;
    this.retryTimer = setTimeout(() => { this.retryTimer = null; this.connectHost(); }, Math.min(20000, 2000 * 2 ** this.retries));
  }
  retry() {
    if (!this.hasLease) { void this.start().catch(() => this.fail('This Garden could not be opened.')); return; }
    this.retries = 0;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.update({ error: null, notice: null, connection: 'connecting' });
    if (!this.peer || this.peer.destroyed) void this.openPeer().catch(() => this.fail('The connection could not be opened.'));
    else if (this.peer.disconnected) this.peer.reconnect();
    else if (!this.peer.open) {
      this.peer.destroy(); this.peer = null;
      void this.openPeer().catch(() => this.fail('The connection could not be opened.'));
    } else if (this.isHost || this.hostLink()) {
      this.update({ connection: 'online' });
      void this.flushPending().catch((error) => this.fail(error instanceof Error ? error.message : 'The saved messages could not be shared.'));
    } else this.connectHost();
  }
  private attach(connection: DataConnection) {
    const link: Link = { connection, member: null, nonce: null, ready: false, hostVerified: false, lastSeen: Date.now(), rx: Promise.resolve(), tx: Promise.resolve(), queued: 0, failures: 0, timer: null };
    this.links.set(connection.peer, link);
    connection.on('open', () => {
      if (this.stopped) { connection.close(); return; }
      link.timer = setTimeout(() => { if (!link.ready && !this.requests.has(connection.peer)) connection.close(); }, 20000);
      if (this.isHost) {
        link.nonce = encode64(randomBytes(32));
        const body = { scope: 'garden-web:challenge' as const, roomId: this.record.invitation.room.id, nonce: link.nonce, owner: this.vault.profile.publicKey, peerId: connection.peer };
        void sign(body, this.vault.privateKey).then((signature) => this.send(link, { type: 'challenge', body, signature })).catch(() => connection.close());
      }
    });
    connection.on('data', (data: unknown) => {
      const parsed = cipherSchema.safeParse(data);
      if (!parsed.success || link.queued + parsed.data.data.length > 8 * 1024 * 1024) { connection.close(); return; }
      const size = parsed.data.data.length;
      link.queued += size;
      link.rx = link.rx.then(async () => {
        if (this.stopped) return;
        const plain = await unseal(parsed.data, this.roomKey!, 'garden-web:wire:' + this.record.invitation.room.id, 280000);
        const packet = packetSchema.parse(plain);
        link.lastSeen = Date.now();
        await this.receive(link, packet);
      }).catch((error) => {
        if (error instanceof GardenStorageError) this.fail(error.message);
        else if (++link.failures >= 3) connection.close();
      }).finally(() => { link.queued -= size; });
    });
    connection.on('close', () => {
      if (link.timer) clearTimeout(link.timer);
      if (this.links.get(connection.peer) === link) this.links.delete(connection.peer);
      this.requests.delete(connection.peer);
      for (const [key, transfer] of this.incoming) if (transfer.link === link) this.incoming.delete(key);
      for (const [key, pending] of this.pendingImages) if (pending.link === link) this.pendingImages.delete(key);
      if (this.stopped) return;
      if (this.isHost) {
        if (link.member) this.people.set(link.member.publicKey, { ...link.member, online: false });
        void this.announceRoster().catch((error) => this.fail(error instanceof Error ? error.message : 'The member list could not be saved.'));
      } else if (!this.hostLink()) {
        for (const [key, member] of this.people) this.people.set(key, { ...member, online: false });
        this.update({ connection: this.accessDenied ? 'error' : 'waiting', notice: this.accessDenied ? null : 'The host is offline. New messages will wait on this device.' });
        if (!this.accessDenied) this.scheduleRetry();
      }
      this.update();
    });
    connection.on('error', () => connection.close());
  }
  private send(link: Link, packet: Packet): Promise<void> {
    const work = link.tx.then(async () => {
      if (this.stopped || !link.connection.open) throw new Error('The peer is offline.');
      const box = await seal(packet, this.roomKey!, 'garden-web:wire:' + this.record.invitation.room.id);
      const channel = link.connection.dataChannel;
      if (channel?.bufferedAmount > 1024 * 1024) {
        await new Promise<void>((resolve, reject) => {
          channel.bufferedAmountLowThreshold = 128 * 1024;
          const ready = () => { clearTimeout(timer); channel.removeEventListener('bufferedamountlow', ready); resolve(); };
          const timer = setTimeout(() => { channel.removeEventListener('bufferedamountlow', ready); reject(new Error('The connection is busy. Try again.')); }, 10000);
          channel.addEventListener('bufferedamountlow', ready);
          if (channel.bufferedAmount <= channel.bufferedAmountLowThreshold) ready();
        });
      }
      await link.connection.send(box);
    });
    link.tx = work.catch(() => {});
    return work;
  }
  private hostLink() { return [...this.links.values()].find((link) => link.ready && link.connection.open && link.connection.peer === this.record.invitation.room.peerId); }
  private async receive(link: Link, packet: Packet) {
    const room = this.record.invitation.room;
    if (packet.type === 'challenge' && !this.isHost) {
      if (packet.body.roomId !== room.id || packet.body.owner !== room.owner || packet.body.peerId !== this.peer?.id || !await verify(packet.body, packet.signature, room.owner)) { link.connection.close(); return; }
      link.hostVerified = true;
      const body = { scope: 'garden-web:hello' as const, roomId: room.id, nonce: packet.body.nonce, peerId: this.peer!.id, publicKey: this.vault.profile.publicKey, name: this.vault.profile.name };
      await this.send(link, { type: 'hello', body, signature: await sign(body, this.vault.privateKey), invitation: this.record.invitation, certificate: this.record.certificate });
      return;
    }
    if (packet.type === 'hello' && this.isHost && !link.ready) {
      if (!link.nonce || packet.body.nonce !== link.nonce || packet.body.roomId !== room.id || packet.body.peerId !== link.connection.peer || packet.body.publicKey === room.owner || !await verify(packet.body, packet.signature, packet.body.publicKey)) { link.connection.close(); return; }
      link.nonce = null;
      const key = packet.body.publicKey;
      if (this.record.revoked.includes(key)) { await this.reject(link, 'This membership is no longer active.'); return; }
      const returning = await validCertificate(packet.certificate, room, key);
      if (!returning) {
        const invite = await validateInvitation(packet.invitation);
        if (invite.room.id !== room.id || invite.room.owner !== room.owner || invite.secret !== this.record.invitation.secret || invite.room.invitationVersion !== room.invitationVersion) { await this.reject(link, 'Ask the host for a new invitation.'); return; }
      }
      if (!this.people.has(key) && this.people.size >= MAX_MEMBERS) { await this.reject(link, 'This Garden has reached its member limit.'); return; }
      const profile = { id: key, publicKey: key, name: packet.body.name };
      if (this.record.requireApproval && !returning) {
        if (this.requests.size >= 8) { await this.reject(link, 'The host is handling other requests. Try again shortly.'); return; }
        if (link.timer) clearTimeout(link.timer);
        link.timer = setTimeout(() => { this.requests.delete(link.connection.peer); link.connection.close(); this.update(); }, 180000);
        this.requests.set(link.connection.peer, { link, profile });
        await this.send(link, { type: 'waiting' }); this.update();
      } else await this.authorize(link, profile);
      return;
    }
    if (!this.isHost && !link.hostVerified) { link.connection.close(); return; }
    if (packet.type === 'waiting' && !this.isHost) { if (link.timer) clearTimeout(link.timer); this.update({ connection: 'waiting', notice: 'Waiting for the host to approve your request.' }); return; }
    if (packet.type === 'error') {
      if (!this.isHost) {
        this.retries = 4; this.accessDenied = true; link.ready = false;
        this.update({ connection: 'error', error: packet.message, notice: null });
        link.connection.close();
      }
      return;
    }
    if (packet.type === 'welcome' && !this.isHost) {
      const invitation = await validateInvitation(packet.invitation, false);
      if (invitation.room.id !== room.id || invitation.room.owner !== room.owner || invitation.secret !== this.record.invitation.secret || !await validCertificate(packet.certificate, room, this.vault.profile.publicKey)) throw new Error('Invalid welcome.');
      this.record = { ...this.record, invitation, certificate: packet.certificate, updatedAt: Date.now() };
      link.ready = true; if (link.timer) clearTimeout(link.timer);
      for (const person of packet.members) if (await validCertificate(person.certificate, room, person.publicKey)) this.people.set(person.publicKey, person);
      await this.vault.writeMany([{ key: 'room:' + room.id, value: this.record }, { key: 'members:' + room.id, value: [...this.people.values()] }]);
      this.retries = 0; this.accessDenied = false; this.update({ connection: 'online', notice: null, error: null });
      await this.send(link, { type: 'history', before: 0, limit: 50 });
      await this.flushPending();
      return;
    }
    if (!link.ready) return;
    switch (packet.type) {
      case 'ping': await this.send(link, { type: 'pong', nonce: packet.nonce }); return;
      case 'pong': return;
      case 'roster': {
        if (this.isHost || packet.body.roomId !== room.id || !await verify(packet.body, packet.signature, room.owner)) return;
        const people = new Map<string, Member>();
        for (const person of packet.body.members) if (await validCertificate(person.certificate, room, person.publicKey)) people.set(person.publicKey, person);
        this.people = people; await this.vault.write('members:' + room.id, [...people.values()]); this.update(); return;
      }
      case 'proposal': {
        if (!this.isHost || !link.member || packet.proposal.payload.author !== link.member.publicKey) return;
        const checked = await validateEntry({ ...packet.proposal, receipt: null }, room);
        const existing = this.entries.get(checked.id);
        if (existing?.receipt) { await this.send(link, { type: 'entry', entry: existing }); return; }
        if (checked.payload.asset && !this.assets.has(checked.payload.asset.hash)) {
          if (this.pendingImages.size >= 8) throw new Error('Too many attachments.');
          this.pendingImages.set(link.connection.peer + ':' + checked.payload.asset.hash, { proposal: packet.proposal, link, started: Date.now() });
        } else await this.finalize(packet.proposal);
        return;
      }
      case 'entry': {
        if (this.isHost) return;
        const entry = await validateEntry(packet.entry, room, true);
        const conflict = [...this.entries.values()].find((item) => item.receipt?.sequence === entry.receipt!.sequence && item.id !== entry.id);
        if (conflict) {
          this.accessDenied = true; link.ready = false;
          this.update({ connection: 'error', error: 'This host has an older or conflicting history. Ask the host to restore a current backup.', notice: null });
          link.connection.close(); return;
        }
        if (!this.entries.has(entry.id) && this.entries.size >= MAX_ENTRIES) throw new Error('This Garden has reached its saved-message limit.');
        const record = { ...this.record, sequence: Math.max(this.record.sequence, entry.receipt!.sequence), updatedAt: Date.now() };
        await this.vault.writeMany([{ key: `entry:${room.id}:${entry.id}`, value: entry }, { key: 'room:' + room.id, value: record }]);
        this.record = record; this.entries.set(entry.id, entry); this.update();
        if (entry.payload.asset && !this.assets.has(entry.payload.asset.hash)) await this.send(link, { type: 'asset-request', hash: entry.payload.asset.hash });
        return;
      }
      case 'chunk': await this.receiveChunk(link, packet); return;
      case 'asset-request': {
        if (this.isHost) await this.sendAsset(link, packet.hash);
        return;
      }
      case 'history': {
        if (!this.isHost) return;
        const records = [...this.entries.values()].filter((entry) => entry.receipt && (!packet.before || entry.receipt.sequence < packet.before)).sort((a,b) => a.receipt!.sequence - b.receipt!.sequence).slice(-packet.limit);
        for (const entry of records) await this.send(link, { type: 'entry', entry });
        await this.send(link, { type: 'history-end' }); return;
      }
      case 'history-end': this.update({ notice: null }); return;
      case 'profile': {
        if (!this.isHost || !link.member || packet.body.publicKey !== link.member.publicKey || packet.body.roomId !== room.id || !await verify(packet.body, packet.signature, packet.body.publicKey)) return;
        link.member = { ...link.member, name: packet.body.name }; this.people.set(link.member.publicKey, link.member); await this.announceRoster(); return;
      }
      case 'room-update': {
        if (this.isHost) return;
        const invitation = await validateInvitation(packet.invitation, false);
        if (invitation.room.id !== room.id || invitation.room.owner !== room.owner || invitation.secret !== this.record.invitation.secret) return;
        this.record.invitation = invitation; await this.vault.saveRoom(this.record); this.update(); return;
      }
    }
  }

  private async reject(link: Link, message: string) { await this.send(link, { type: 'error', message }).catch(() => {}); setTimeout(() => link.connection.close(), 300); }
  private async authorize(link: Link, profile: Profile) {
    return this.serial(async () => {
      const room = this.record.invitation.room;
      if (!link.connection.open || this.record.revoked.includes(profile.publicKey)) return;
      if (!this.people.has(profile.publicKey) && this.people.size >= MAX_MEMBERS) { await this.reject(link, 'This Garden has reached its member limit.'); return; }
      for (const other of this.links.values()) if (other !== link && other.member?.publicKey === profile.publicKey) other.connection.close();
      const certificate = await makeCertificate(room, profile.publicKey, this.vault.privateKey);
      if (!link.connection.open || this.stopped) return;
      link.member = { publicKey: profile.publicKey, name: profile.name, online: true, certificate };
      link.ready = true; if (link.timer) clearTimeout(link.timer);
      this.requests.delete(link.connection.peer); this.people.set(profile.publicKey, link.member); this.setSelfOnline(true);
      await this.vault.write('members:' + room.id, [...this.people.values()]);
      await this.send(link, { type: 'welcome', invitation: this.record.invitation, certificate, members: [...this.people.values()] });
      await this.announceRoster();
    });
  }
  async approve(peerId: string, accept: boolean) {
    if (!this.canManage) throw new Error('Open the active host session to manage requests.');
    const request = this.requests.get(peerId); if (!request) return;
    this.requests.delete(peerId);
    if (accept) await this.authorize(request.link, request.profile);
    else await this.reject(request.link, 'The host declined this request.');
    this.update();
  }
  private async announceRoster() {
    if (!this.isHost || this.stopped) return;
    for (const [key, member] of this.people) {
      const active = [...this.links.values()].find((link) => link.ready && link.connection.open && link.member?.publicKey === key);
      const online = key === this.vault.profile.publicKey ? Boolean(this.peer?.open || [...this.links.values()].some((link) => link.ready && link.connection.open)) : Boolean(active);
      this.people.set(key, { ...member, ...(active?.member || {}), online });
    }
    const body = { scope: 'garden-web:roster' as const, roomId: this.record.invitation.room.id, members: [...this.people.values()], at: Date.now() };
    const packet: Packet = { type: 'roster', body, signature: await sign(body, this.vault.privateKey) };
    await this.vault.write('members:' + body.roomId, body.members);
    for (const link of this.links.values()) if (link.ready) void this.send(link, packet).catch(() => {});
    this.update();
  }
  private async finalize(proposal: Proposal) {
    return this.serial(async () => {
      if (!this.canManage) throw new Error('Open the active host session before sharing content.');
      const room = this.record.invitation.room;
      const existing = this.entries.get(proposal.id);
      if (existing?.receipt) return existing;
      if (!existing && this.entries.size >= MAX_ENTRIES) throw new Error('This Garden has reached its saved-message limit.');
      await validateEntry({ ...proposal, receipt: null }, room);
      if (this.record.revoked.includes(proposal.payload.author)) throw new Error('This membership is no longer active.');
      if (proposal.payload.asset) {
        const bytes = await this.vault.asset(room.id, proposal.payload.asset.hash);
        if (!bytes || bytes.length !== proposal.payload.asset.size || imageType(bytes) !== proposal.payload.asset.mime || await hash(bytes) !== proposal.payload.asset.hash) throw new Error('The image could not be verified.');
      }
      const body = { scope: 'garden-web:receipt' as const, v: 1 as const, roomId: room.id, id: proposal.id, sequence: this.record.sequence + 1, receivedAt: Date.now() };
      const receipt: Receipt = { ...body, signature: await sign(body, this.vault.privateKey) };
      const entry: Entry = { ...proposal, receipt };
      const record = { ...this.record, sequence: receipt.sequence, updatedAt: Date.now() };
      if (!this.canManage) throw new Error('This host session has closed.');
      await this.vault.writeMany([{ key: 'room:' + room.id, value: record }, { key: `entry:${room.id}:${entry.id}`, value: entry }]);
      this.record = record; this.entries.set(entry.id, entry); this.update();
      for (const link of this.links.values()) if (link.ready) void this.send(link, { type: 'entry', entry }).catch(() => {});
      return entry;
    });
  }

  async publish(kind: 'message' | 'post' | 'image', text: string, file?: File, replyTo: string | null = null) {
    if (!this.canPublish) throw new Error('Open this Garden in its active, admitted session before sending.');
    if (this.entries.size >= MAX_ENTRIES) throw new Error('This Garden has reached its saved-message limit.');
    if (textEncoder.encode(text).length > 16384) throw new Error('This message is too long.');
    let asset: ImageAsset | null = null;
    if (kind === 'image') {
      if (!file || file.size > MAX_IMAGE_BYTES || file.size === 0) throw new Error('Choose an image smaller than 4 MB.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mime = await validateImage(bytes);
      const digest = await hash(bytes);
      asset = { hash: digest, size: bytes.length, mime, name: file.name.replace(/[\u0000-\u001f/\\]/g, '').slice(0, 100) || 'image' };
      if (!this.canPublish) throw new Error('This Garden session has closed.');
      await this.vault.saveAsset(this.record.invitation.room.id, digest, bytes); this.assets.add(digest);
    } else if (!text.trim()) throw new Error('Write something first.');
    const proposal = await createProposal(this.record.invitation.room, this.vault.profile, this.vault.privateKey, this.record.certificate, { kind, text: text.trim(), asset, replyTo });
    const entry: Entry = { ...proposal, receipt: null };
    if (!this.canPublish) throw new Error('This Garden session has closed.');
    await this.vault.saveEntry(this.record.invitation.room.id, entry); this.entries.set(entry.id, entry); this.update({ error: null });
    try {
      if (this.isHost) await this.finalize(proposal);
      else {
        const host = this.hostLink();
        if (host && this.record.certificate) {
          await this.send(host, { type: 'proposal', proposal });
          if (asset) await this.sendAsset(host, asset.hash);
        } else this.update({ notice: 'Saved on this device. It will be shared when the host is back.' });
      }
    } catch (error) {
      this.fail(error instanceof GardenStorageError ? error.message : 'Your message is saved on this device. Try again to share it.');
    }
  }
  private async flushPending() {
    if (this.isHost) {
      for (const entry of this.entries.values()) if (!entry.receipt && entry.payload.author === this.vault.profile.publicKey && (!entry.payload.asset || this.assets.has(entry.payload.asset.hash))) await this.finalize(entry);
      return;
    }
    const host = this.hostLink(); if (!host) return;
    for (const entry of this.entries.values()) {
      if (entry.receipt || entry.payload.author !== this.vault.profile.publicKey) continue;
      const proposal = { id: entry.id, payload: entry.payload, signature: entry.signature, certificate: this.record.certificate };
      await this.send(host, { type: 'proposal', proposal });
      if (entry.payload.asset) await this.sendAsset(host, entry.payload.asset.hash);
    }
  }
  private async sendAsset(link: Link, digest: string) {
    const key = link.connection.peer + ':' + digest;
    if (this.sendingAssets.has(key)) return;
    const bytes = await this.vault.asset(this.record.invitation.room.id, digest);
    if (!bytes) return;
    this.sendingAssets.add(key); this.update({ transfer: this.current.transfer + 1 });
    try {
      const count = Math.ceil(bytes.length / CHUNK_BYTES);
      for (let index = 0; index < count; index++) {
        await this.send(link, { type: 'chunk', hash: digest, index, count, data: encode64(bytes.subarray(index * CHUNK_BYTES, (index + 1) * CHUNK_BYTES)) });
      }
    } finally { this.sendingAssets.delete(key); this.update({ transfer: Math.max(0, this.current.transfer - 1) }); }
  }
  private async receiveChunk(link: Link, packet: Extract<Packet, { type: 'chunk' }>) {
    if (this.assets.has(packet.hash)) return;
    const waiting = this.isHost ? this.pendingImages.get(link.connection.peer + ':' + packet.hash) : undefined;
    const entry = waiting?.proposal || [...this.entries.values()].find((item) => item.payload.asset?.hash === packet.hash);
    const metadata = entry?.payload.asset;
    if (!metadata || (this.isHost && waiting?.link !== link) || packet.count !== Math.ceil(metadata.size / CHUNK_BYTES) || packet.index >= packet.count) return;
    const key = link.connection.peer + ':' + packet.hash;
    let transfer = this.incoming.get(key);
    if (!transfer) {
      if (this.incoming.size >= 8) throw new Error('Too many image transfers.');
      transfer = { link, hash: packet.hash, size: metadata.size, count: packet.count, parts: new Map(), total: 0, started: Date.now() };
      this.incoming.set(key, transfer);
    }
    if (transfer.parts.has(packet.index)) return;
    const bytes = decode64(packet.data, CHUNK_BYTES);
    if (bytes.length !== Math.min(CHUNK_BYTES, metadata.size - packet.index * CHUNK_BYTES)) throw new Error('Invalid image part.');
    transfer.parts.set(packet.index, bytes); transfer.total += bytes.length;
    if (transfer.parts.size !== transfer.count) return;
    const full = new Uint8Array(transfer.size);
    for (let index = 0; index < transfer.count; index++) full.set(transfer.parts.get(index)!, index * CHUNK_BYTES);
    this.incoming.delete(key);
    if (await hash(full) !== packet.hash || imageType(full) !== metadata.mime) throw new Error('The image could not be verified.');
    await validateImage(full);
    if (this.stopped || !link.connection.open) return;
    await this.vault.saveAsset(this.record.invitation.room.id, packet.hash, full); this.assets.add(packet.hash); this.update();
    if (waiting) {
      for (const [pendingKey, pending] of [...this.pendingImages]) {
        if (pending.proposal.payload.asset?.hash !== packet.hash) continue;
        this.pendingImages.delete(pendingKey);
        await this.finalize(pending.proposal);
      }
      for (const [transferKey, transfer] of this.incoming) if (transfer.hash === packet.hash) this.incoming.delete(transferKey);
    }
  }
  async loadOlder() {
    const host = this.hostLink(); if (!host) return;
    const before = Math.min(...[...this.entries.values()].filter((entry) => entry.receipt).map((entry) => entry.receipt!.sequence));
    if (before === 1) return;
    await this.send(host, { type: 'history', before: Number.isFinite(before) ? before : 0, limit: 50 });
  }
  async invitation() {
    if (!this.isHost) return this.record.invitation;
    if (!this.canManage) throw new Error('Open this Garden in its active host tab first.');
    return this.serial(async () => {
      if (this.record.invitation.expiresAt < Date.now() + 24 * 60 * 60 * 1000) {
        const invitation = await makeInvitation(this.record.invitation.room, this.record.invitation.secret, this.vault.privateKey);
        if (!this.canManage) throw new Error('This host session has closed.');
        const record = { ...this.record, invitation };
        await this.vault.saveRoom(record); this.record = record;
      }
      return this.record.invitation;
    });
  }
  private async invalidateRequests() {
    const waiting = [...this.requests.values()]; this.requests.clear();
    for (const { link } of waiting) await this.reject(link, 'Ask the host for a new invitation.');
  }
  private async updateSettings(name: string, requireApproval: boolean, rotate: boolean) {
    if (!this.canManage) throw new Error('Open the active host session to change settings.');
    const room = { ...this.record.invitation.room, name: titleSchema.parse(name), invitationVersion: this.record.invitation.room.invitationVersion + (rotate ? 1 : 0) };
    const invitation = await makeInvitation(room, this.record.invitation.secret, this.vault.privateKey);
    const record = { ...this.record, invitation, requireApproval };
    if (!this.canManage) throw new Error('This host session has closed.');
    await this.vault.saveRoom(record); this.record = record;
    if (rotate) await this.invalidateRequests();
    for (const link of this.links.values()) if (link.ready) void this.send(link, { type: 'room-update', invitation }).catch(() => {});
    this.update({ notice: rotate ? 'The previous invitation is no longer valid for new members.' : 'Garden settings saved.' });
  }
  async changeSettings(name: string, requireApproval: boolean, rotate = false) {
    if (!this.canManage) throw new Error('Open the host session to change Garden settings.');
    return this.serial(() => this.updateSettings(name, requireApproval, rotate));
  }
  async removeMember(key: string) {
    if (!this.canManage || key === this.record.invitation.room.owner) throw new Error('Open the active host session to change membership.');
    return this.serial(async () => {
      if (this.record.revoked.length >= 1024) throw new Error('Create a new Garden before changing more memberships.');
      const room = { ...this.record.invitation.room, invitationVersion: this.record.invitation.room.invitationVersion + 1 };
      const invitation = await makeInvitation(room, this.record.invitation.secret, this.vault.privateKey);
      const record = { ...this.record, invitation, revoked: [...new Set([...this.record.revoked, key])] };
      const members = [...this.people.values()].filter((member) => member.publicKey !== key);
      if (!this.canManage) throw new Error('This host session has closed.');
      await this.vault.writeMany([{ key: 'room:' + room.id, value: record }, { key: 'members:' + room.id, value: members }]);
      this.record = record; this.people.delete(key);
      for (const link of this.links.values()) if (link.member?.publicKey === key) {
        link.member = null; link.ready = false;
        await this.reject(link, 'The host removed your access to this Garden.');
      }
      await this.invalidateRequests();
      for (const link of this.links.values()) if (link.ready) void this.send(link, { type: 'room-update', invitation }).catch(() => {});
      await this.announceRoster();
      this.update({ notice: 'Membership removed. The invitation has been replaced.' });
    });
  }
  async changeProfile(name: string) {
    if (this.stopped || !this.hasLease || this.current.connection === 'error') throw new Error('Edit your profile from the active Garden tab.');
    await this.vault.renameProfile(name);
    const own = this.people.get(this.vault.profile.publicKey);
    if (own) this.people.set(own.publicKey, { ...own, name: this.vault.profile.name });
    if (this.isHost) await this.announceRoster();
    else {
      const link = this.hostLink();
      if (link) {
        const body = { scope: 'garden-web:profile' as const, roomId: this.record.invitation.room.id, publicKey: this.vault.profile.publicKey, name: this.vault.profile.name, at: Date.now() };
        await this.send(link, { type: 'profile', body, signature: await sign(body, this.vault.privateKey) });
      }
    }
    this.update();
  }
  async image(digest: string, mime: string) {
    const bytes = await this.vault.asset(this.record.invitation.room.id, digest);
    return bytes ? new Blob([new Uint8Array(bytes).buffer], { type: mime }) : null;
  }
  stop() {
    if (this.stopped) return;
    this.stopped = true; this.hasLease = false;
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    for (const link of this.links.values()) { if (link.timer) clearTimeout(link.timer); link.connection.close(); }
    this.peer?.destroy(); this.peer = null;
    this.links.clear(); this.incoming.clear(); this.pendingImages.clear(); this.listeners.clear();
    this.releaseLock?.(); this.releaseLock = null;
  }
}
