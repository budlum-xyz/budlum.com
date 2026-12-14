/**
 * The Garden Web validator runtime.
 *
 * One node owns everything a member holds: its key, the finalized chain, the
 * pending transactions, the content it keeps and its peer channels. It
 * proposes when it leads a round, executes and votes on the proposals of the
 * others, and serves blocks and content to the other members.
 *
 * How a block becomes final:
 * 1. The leader of `(height, round)` proposes a block. A leader that stays
 *    silent loses the slot: after `roundMs` the next validator leads.
 * 2. Every validator in the electorate executes the block and signs it.
 * 3. The host signs last, once the other signatures make its own the one
 *    that completes more than two thirds. The host signs one block per
 *    height, so two blocks never become final at the same height.
 *
 * The host has no other power over blocks: it cannot finalize a block the
 * others did not sign, and it proposes only in its own turn.
 */
import { z } from 'zod';
import {
  accountsFor, active, assemble, blockSchema, buildHeader, checkHeader, checkTx, checkTxShape, commitSchema,
  defaultLimits, electorate, genesisHash, genesisSchema, hasRoom, headerHash, holders as placementHolders, holdsContent, inviteKeyPair, isActive,
  isSafeLabel, leader, Ledger, makeGenesis, MAX_CAPTION_BYTES, MAX_NAME_BYTES, nextNonce, presenceSchema, publications, quorum,
  runBlock, signBlock, signedTxSchema, signJoin, signPresence, signTx, signVote, TEXT_MIME, txId, utf8Length, verifyJoin, verifyPresence,
  verifyTx, verifyVote, voteSchema, waiting as waitingCount, type Block, type Commit, type ContentKind, type Genesis, type Key,
  type SignedTx, type State, type TxKind, type Vote,
} from './chain.ts';
import { decode64, encode64, hash, randomBytes, toHex } from './crypto.ts';
import { inviteAccepts, MAX_INVITE_PEERS, type Invite } from './invite.ts';
import { Mesh, debug, type Link } from './net.ts';
import { GardenStorageError, GardenVault, commitKey } from './vault.ts';
import { validateImage } from './images.ts';
import { MAX_IMAGE_BYTES, MAX_TEXT_BYTES, type BlockTrace, type FeedEntry, type GardenRecord, type GardenSnapshot, type Membership } from './types.ts';

const TICK_MS = 200;
const MAX_MEMPOOL = 4096;
const MAX_TX_BYTES = 1024;
const MAX_PROPOSALS = 32;
const MAX_ORPHAN_VOTES = 256;
const MAX_SEEN = 16384;
const MAX_SYNC_COMMITS = 32;
const MAX_SYNC_BYTES = 6 * 1024 * 1024;
const MAX_UNREFERENCED = 64;
const MAX_UNREFERENCED_PER_PEER = 8;
const MAX_TIMESTAMP_AHEAD_MS = 120000;
const FETCH_TIMEOUT = 25000;
const FETCH_FANOUT = 4;
const UNJOINED_GRACE = 90000;
const SNAPSHOT_EVERY = 32;
const MAX_TURNED_AWAY = 4096;
const textEncoder = new TextEncoder();

const textSchema = z.object({ v: z.literal(1), text: z.string(), replyTo: z.string().regex(/^[a-f0-9]{64}$/).nullable() }).strict();
const gossipItem = z.discriminatedUnion('k', [
  z.object({ k: z.literal('tx'), tx: signedTxSchema }).strict(),
  z.object({ k: z.literal('proposal'), block: blockSchema }).strict(),
  z.object({ k: z.literal('vote'), vote: voteSchema }).strict(),
  z.object({ k: z.literal('commit'), commit: commitSchema }).strict(),
  z.object({ k: z.literal('presence'), presence: presenceSchema }).strict(),
]);
type GossipItem = z.infer<typeof gossipItem>;
const hex64 = z.string().regex(/^[a-f0-9]{64}$/);
const wireSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('genesis?') }).strict(),
  z.object({ t: z.literal('genesis'), genesis: genesisSchema, height: z.number().int().nonnegative() }).strict(),
  z.object({ t: z.literal('gossip'), item: gossipItem }).strict(),
  z.object({ t: z.literal('commits?'), from: z.number().int().positive(), max: z.number().int().min(1).max(MAX_SYNC_COMMITS) }).strict(),
  z.object({ t: z.literal('commits'), from: z.number().int().positive(), commits: z.array(commitSchema).max(MAX_SYNC_COMMITS) }).strict(),
  z.object({ t: z.literal('object?'), contentId: hex64 }).strict(),
  z.object({ t: z.literal('object'), contentId: hex64, bytes: z.string().max(Math.ceil(16 * 1024 * 1024 * 1.4)).nullable() }).strict(),
  z.object({ t: z.literal('deposit'), bytes: z.string().max(Math.ceil(16 * 1024 * 1024 * 1.4)) }).strict(),
  z.object({ t: z.literal('admission?') }).strict(),
  z.object({ t: z.literal('admission'), state: z.enum(['pending', 'waiting', 'seated', 'turned-away']) }).strict(),
]);
type Wire = z.infer<typeof wireSchema>;

/** A display name a validator record accepts: 32 bytes, no slashes or control characters. */
export function validatorName(name: string) {
  let value = name.replace(/[\u0000-\u001f\u007f-\u009f/\\]/g, '-').trim();
  while (utf8Length(value) > MAX_NAME_BYTES) value = Array.from(value).slice(0, -1).join('');
  return isSafeLabel(value, MAX_NAME_BYTES) ? value : 'Member';
}

export async function createGarden(vault: GardenVault, title: string, approval = false): Promise<GardenRecord> {
  const clean = title.trim();
  if (!isSafeLabel(clean, 64)) throw new Error('Use a Garden name of up to 64 bytes without slashes or control characters.');
  const token = toHex(randomBytes(32));
  const genesis = await makeGenesis({ title: clean, host: vault.profile.publicKey, hostName: validatorName(vault.profile.name), createdAt: Date.now(), nonce: toHex(randomBytes(8)), token, limits: defaultLimits(approval ? 'host_approval' : 'direct') });
  const record: GardenRecord = { v: 2, chainId: genesis.chainId, genesisHash: await genesisHash(genesis), token, peers: [genesis.host], genesis, title: genesis.title, joinedAt: Date.now(), updatedAt: Date.now() };
  await vault.saveGarden(record);
  return record;
}
export async function joinGarden(vault: GardenVault, invite: Invite): Promise<GardenRecord> {
  const saved = await vault.read<GardenRecord>('garden:' + invite.chainId);
  if (saved && (saved.genesisHash !== invite.genesis || saved.token !== invite.token)) throw new Error('This invitation does not match the Garden saved on this device.');
  const peers = [...new Set([...invite.peers, ...(saved?.peers || [])])].filter((peer) => peer !== vault.profile.publicKey).slice(0, MAX_INVITE_PEERS);
  const record: GardenRecord = saved ? { ...saved, peers: peers.length ? peers : saved.peers, updatedAt: Date.now() } : { v: 2, chainId: invite.chainId, genesisHash: invite.genesis, token: invite.token, peers: invite.peers, genesis: null, title: '', joinedAt: Date.now(), updatedAt: Date.now() };
  await vault.saveGarden(record);
  return record;
}

type Fetch = { started: number; asked: Set<Key>; keep: boolean; waiters: { resolve: (bytes: Uint8Array) => void; reject: (error: Error) => void }[] };
type Leaving = { txId: string | null; deadline: number; sealed: boolean; resolve: (finalized: boolean) => void };

export class GardenNode {
  readonly vault: GardenVault;
  record: GardenRecord;
  private ledger: Ledger | null = null;
  private mesh: Mesh | null = null;
  private key: CryptoKey;
  readonly me: Key;
  private proof = '';
  private listeners = new Set<() => void>();
  private current: GardenSnapshot;
  private stopped = false;
  private hasLease = false;
  private starting = false;
  private releaseLock: (() => void) | null = null;
  private actor: Promise<void> = Promise.resolve();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private ticking = false;
  private dirty = true;
  private lastView = 0;
  private blocked: string | null = null;
  private rendezvous: GardenSnapshot['rendezvous'] = 'connecting';
  private error: string | null = null;
  private notice: string | null = null;
  // Consensus.
  private mempool = new Map<string, SignedTx>();
  private myNextNonce = 0;
  private seen = new Map<string, true>();
  private proposals = new Map<string, Block>();
  private votes = new Map<string, Map<Key, Vote>>();
  private orphanVotes: { from: string | null; vote: Vote }[] = [];
  private myVotes = new Set<string>();
  private hostVoted = false;
  private proposedRounds = new Set<number>();
  private candidateRounds = new Map<Key, number>();
  private heightStarted = Date.now();
  private pendingSince: number | null = null;
  private started = Date.now();
  private lastSeen = new Map<Key, number>();
  private presenceWindows = new Map<Key, number>();
  private myWindows = new Set<number>();
  private myWindow = 0;
  private lastPresence = 0;
  private lastSync = 0;
  private lastDial = 0;
  private lastTick = Date.now();
  private dials = new Map<Key, { next: number; wait: number }>();
  private syncInFlight: { link: string; from: number; at: number } | null = null;
  private synced = false;
  private remoteAdmission: 'pending' | 'waiting' | 'seated' | 'turned-away' | null = null;
  private turnedAway = false;
  private turnedAwayKeys = new Set<Key>();
  private leaving: Leaving | null = null;
  // Content.
  private stored = new Set<string>();
  private wanted = new Set<string>();
  private fetches = new Map<string, Fetch>();
  private deposits = new Map<string, { bytes: Uint8Array; from: Key }>();
  private texts = new Map<string, { text: string; replyTo: string | null } | 'invalid'>();
  private recent = new Map<string, Uint8Array>();
  private transfers = 0;

  constructor(vault: GardenVault, record: GardenRecord) {
    this.vault = vault; this.record = record; this.me = vault.profile.publicKey; this.key = vault.privateKey;
    this.current = this.view();
  }
  get isHost() { return this.record.genesis?.host === this.me; }
  get snapshot() { return this.current; }
  get state(): State | null { return this.ledger?.state ?? null; }
  get canPublish() {
    const state = this.state;
    return Boolean(state && this.hasLease && !this.stopped && !this.blocked && !this.leaving && state.status === 'Active' && isActive(state, this.me));
  }
  get canManage() { return Boolean(this.isHost && this.hasLease && !this.stopped && !this.blocked && this.state?.status === 'Active'); }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private touch() { this.dirty = true; }
  private publishView(force = false) {
    if (this.stopped) return;
    const now = Date.now();
    if (!force && !this.dirty && now - this.lastView < 1000) return;
    this.dirty = false; this.lastView = now;
    this.current = this.view();
    for (const listener of this.listeners) listener();
  }
  clearError() { this.error = null; this.publishView(true); }
  private fail(message: string) { this.error = message; this.publishView(true); }
  /** Run work one piece at a time, as the native node's single task does. */
  private run<T>(work: () => Promise<T>): Promise<T> {
    const task = this.actor.then(work);
    this.actor = task.then(() => {}, () => {});
    return task;
  }

  async start() {
    if (this.starting || this.hasLease || this.stopped) return;
    this.starting = true;
    try {
      const saved = await this.vault.read<GardenRecord>('garden:' + this.record.chainId);
      if (saved) this.record = saved;
      if (navigator.locks) {
        const acquired = await new Promise<boolean>((resolve) => {
          void navigator.locks.request('garden-web:' + this.vault.profile.id, { ifAvailable: true }, async (lock) => {
            if (!lock) { resolve(false); return; }
            await new Promise<void>((release) => { this.releaseLock = release; resolve(true); });
          });
        });
        if (!acquired) { this.blocked = 'Garden is already open in another tab. Close that session first.'; this.publishView(true); return; }
      }
      if (this.stopped) { this.releaseLock?.(); return; }
      this.hasLease = true;
      this.proof = await signJoin(this.record.token, this.record.chainId, this.me);
      if (this.record.genesis) await this.loadLedger(this.record.genesis);
      for (const id of await this.vault.objectKeys(this.record.chainId)) this.stored.add(id);
      if (this.stopped) return;
      this.mesh = new Mesh({
        chainId: this.record.chainId, me: this.me, privateKey: this.key, inviteKey: (await inviteKeyPair(this.record.token)).publicKey, proof: this.proof,
        events: {
          ready: (link) => { void this.run(() => this.onReady(link)); },
          message: (link, message) => { void this.run(() => this.onMessage(link, message)).catch(() => {}); },
          closed: () => { this.touch(); },
          broker: (state) => {
            this.rendezvous = state;
            if (state === 'taken') this.blocked = 'This profile is open on another device. Close Garden there, then try again.';
            else if (this.blocked?.startsWith('This profile is open on another device')) this.blocked = null;
            this.publishView(true);
          },
        },
      });
      await this.mesh.start();
      this.ticker = setInterval(() => {
        if (this.ticking || this.stopped) return;
        this.ticking = true;
        void this.run(() => this.tick()).catch((error) => { debug('tick failed', (error as Error)?.stack); if (error instanceof GardenStorageError) this.fail(error.message); }).finally(() => { this.ticking = false; });
      }, TICK_MS);
      this.publishView(true);
    } finally { this.starting = false; }
  }
  private async loadLedger(genesis: Genesis) {
    const commits = await this.vault.commits(this.record.chainId);
    const saved = await this.vault.snapshot(this.record.chainId);
    this.ledger = await Ledger.load(genesis, commits, saved?.state ?? null);
    this.myNextNonce = nextNonce(this.ledger.state, this.me);
    this.heightStarted = Date.now();
    for (const signed of await this.vault.pool(this.record.chainId)) {
      if (this.admitTx(signed)) this.markSeen('tx:' + await txId(signed.tx));
    }
    this.myNextNonce = Math.max(this.myNextNonce, ...[...this.mempool.values()].filter((tx) => tx.tx.sender === this.me).map((tx) => tx.tx.nonce + 1));
    for (const id of await this.vault.objectKeys(this.record.chainId)) this.stored.add(id);
    if (this.isHost && this.ledger.state.height >= 0) this.synced = this.ledger.state.validators[this.me] !== undefined;
    this.touch();
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true; this.hasLease = false;
    if (this.ticker) clearInterval(this.ticker);
    this.mesh?.stop(); this.mesh = null;
    for (const fetch of this.fetches.values()) for (const waiter of fetch.waiters) waiter.reject(new Error('This Garden session has closed.'));
    this.fetches.clear(); this.listeners.clear();
    this.leaving?.resolve(false); this.leaving = null;
    this.releaseLock?.(); this.releaseLock = null;
  }
  retry() {
    this.error = null;
    if (!this.hasLease && !this.stopped) { this.blocked = null; void this.start().catch(() => this.fail('This Garden could not be opened.')); }
    this.dials.clear(); this.lastDial = 0;
    this.publishView(true);
  }

  // Helpers over the chain.
  private limits() { return this.state!.genesis.limits; }
  private hostKey() { return this.record.genesis?.host ?? null; }
  private markSeen(id: string) {
    if (this.seen.has(id)) return false;
    this.seen.set(id, true);
    if (this.seen.size > MAX_SEEN) for (const key of [...this.seen.keys()].slice(0, MAX_SEEN / 4)) this.seen.delete(key);
    return true;
  }
  private silentFor(key: Key, limit: number) {
    if (key === this.me) return false;
    const seen = this.lastSeen.get(key);
    return (Date.now() - (seen ?? this.started)) >= limit;
  }
  private hostPresent() {
    const state = this.state;
    if (!state) return false;
    if (this.isHost) return true;
    return !this.silentFor(state.genesis.host, state.genesis.limits.hostTimeoutMs);
  }
  private observedStatus() {
    const state = this.state;
    if (!state) return 'Unknown' as const;
    return state.status === 'Active' && !this.hostPresent() ? 'Frozen' as const : state.status;
  }
  /** A key with a seat: everybody recorded except the keys that wait. */
  private seated(key: Key) {
    const status = this.state?.validators[key]?.status;
    return status !== undefined && status !== 'Waiting';
  }
  /** Who may read the chain: seated keys, and under direct admission every invite holder. */
  private mayRead(key: Key) { return this.seated(key) || this.state?.genesis.limits.admission === 'direct'; }
  private async holders(contentId: string) { return placementHolders(this.state!.genesis.placement, contentId, active(this.state!)); }
  private send(link: Link, message: Wire) { return this.mesh?.send(link, message) ?? Promise.resolve(false); }
  private gossip(item: GossipItem, except: Link | null) {
    if (!this.mesh) return;
    for (const link of this.mesh.ready()) {
      if (link === except || link.key === except?.key || !this.mayRead(link.key)) continue;
      void this.send(link, { t: 'gossip', item });
    }
  }

  private async onReady(link: Link) {
    this.dials.delete(link.key);
    this.touch();
    if (!this.ledger) { await this.send(link, { t: 'genesis?' }); return; }
    if (this.state!.genesis.limits.admission === 'host_approval' && !this.seated(this.me)) await this.send(link, { t: 'admission?' });
    else await this.requestSync(link);
    if (this.seated(link.key)) for (const signed of this.mempool.values()) if (signed.tx.sender === this.me) await this.send(link, { t: 'gossip', item: { k: 'tx', tx: signed } });
  }
  private async onMessage(link: Link, raw: unknown) {
    if (this.stopped || link.closed) return;
    const parsed = wireSchema.safeParse(raw);
    if (!parsed.success) return;
    const message = parsed.data;
    const state = this.state;
    debug('in', message.t, link.key.slice(0, 6), message.t === 'gossip' ? message.item.k : '');
    switch (message.t) {
      case 'genesis?':
        if (this.record.genesis) await this.send(link, { t: 'genesis', genesis: this.record.genesis, height: state?.height ?? 0 });
        return;
      case 'genesis': {
        if (this.ledger) return;
        try { await inviteAccepts({ chainId: this.record.chainId, genesis: this.record.genesisHash, token: this.record.token, peers: this.record.peers }, message.genesis); }
        catch { link.closed || this.mesh?.close(link); return; }
        this.record = { ...this.record, genesis: message.genesis, title: message.genesis.title, updatedAt: Date.now() };
        await this.vault.saveGarden(this.record);
        await this.loadLedger(message.genesis);
        await this.onReady(link);
        return;
      }
      case 'gossip':
        if (!state) return;
        if (!this.seated(link.key)) {
          const item = message.item;
          if (item.k !== 'tx' || item.tx.tx.sender !== link.key || item.tx.tx.kind.type !== 'join') return;
        }
        await this.onGossip(message.item, link);
        return;
      case 'commits?': {
        if (!this.ledger || !this.mayRead(link.key)) return;
        const commits: Commit[] = [];
        let bytes = 0;
        for (let height = message.from; height < message.from + message.max; height++) {
          const commit = this.ledger.commitAt(height);
          if (!commit) break;
          bytes += JSON.stringify(commit).length;
          if (commits.length && bytes > MAX_SYNC_BYTES) break;
          commits.push(commit);
        }
        await this.send(link, { t: 'commits', from: message.from, commits });
        return;
      }
      case 'commits': {
        if (!this.ledger) return;
        if (this.syncInFlight?.link === link.id) this.syncInFlight = null;
        if (message.from !== this.state!.height + 1) return;
        for (const commit of message.commits) {
          if (commit.block.header.height !== this.state!.height + 1) break;
          if (!await this.applyCommit(commit, link, false)) break;
        }
        if (message.commits.length >= MAX_SYNC_COMMITS) await this.requestSync(link);
        else if (this.state!.height + 1 > message.from + message.commits.length - 1) { this.synced = true; this.touch(); }
        return;
      }
      case 'object?': {
        if (!state || !this.mayRead(link.key)) { await this.send(link, { t: 'object', contentId: message.contentId, bytes: null }); return; }
        const bytes = await this.localBytes(message.contentId);
        await this.send(link, { t: 'object', contentId: message.contentId, bytes: bytes ? encode64(bytes) : null });
        return;
      }
      case 'object': await this.onObject(link, message.contentId, message.bytes); return;
      case 'deposit': await this.onDeposit(link, message.bytes); return;
      case 'admission?': {
        if (!state) return;
        const status = state.validators[link.key]?.status;
        const verdict = status === 'Waiting' ? 'waiting' : status ? 'seated' : this.turnedAwayKeys.has(link.key) ? 'turned-away' : 'pending';
        await this.send(link, { t: 'admission', state: verdict });
        return;
      }
      case 'admission': {
        if (!state || this.seated(this.me)) return;
        // Only the host's answer, or one that agrees with what this node saw, changes anything.
        if (link.key !== state.genesis.host && message.state === 'turned-away') return;
        this.remoteAdmission = message.state;
        if (message.state === 'turned-away') this.turnedAway = true;
        if (message.state === 'seated') await this.requestSync(link);
        this.touch();
        return;
      }
    }
  }

  private async onGossip(item: GossipItem, from: Link | null) {
    const state = this.state!;
    switch (item.k) {
      case 'tx': {
        const id = 'tx:' + await txId(item.tx.tx);
        if (JSON.stringify(item.tx).length > MAX_TX_BYTES || this.seen.has(id)) return;
        try { checkTxShape(state, item.tx); } catch { return; }
        if (!await this.canAdmitTx(item.tx)) return;
        this.insertTx(item.tx);
        this.markSeen(id);
        this.gossip(item, from);
        return;
      }
      case 'proposal': await this.onProposal(item.block, from); return;
      case 'vote': await this.onVote(item.vote, from); return;
      case 'commit': {
        const id = 'commit:' + await headerHash(item.commit.block.header);
        if (!this.markSeen(id)) return;
        const height = item.commit.block.header.height;
        if (height === state.height + 1) await this.applyCommit(item.commit, from, true);
        else if (height > state.height) await this.requestSync(from);
        return;
      }
      case 'presence': {
        const signal = item.presence;
        if (signal.validator === this.me) {
          if (!this.myWindows.has(signal.window) && await verifyPresence(signal, state.genesis.chainId)) {
            this.blocked = 'This profile is active on another device in this Garden. Close it there before continuing here.';
            this.touch();
          }
          return;
        }
        const newer = (this.presenceWindows.get(signal.validator) ?? -1) < signal.window;
        if (!state.validators[signal.validator] || !newer || !await verifyPresence(signal, state.genesis.chainId)) return;
        if (!this.markSeen(`presence:${signal.validator}:${signal.window}`)) return;
        this.presenceWindows.set(signal.validator, signal.window);
        if (!this.lastSeen.has(signal.validator) || this.silentFor(signal.validator, 1500)) this.touch();
        this.lastSeen.set(signal.validator, Date.now());
        this.gossip(item, from);
      }
    }
  }

  // The pending transaction set.
  private slot(tx: SignedTx) { return tx.tx.sender + '\u0000' + String(tx.tx.nonce).padStart(16, '0'); }
  private insertTx(tx: SignedTx) {
    this.mempool.set(this.slot(tx), tx);
    if (this.pendingSince === null) this.pendingSince = Date.now();
    this.touch();
  }
  /** The keys and kinds a sender may keep pending, as the native node allows. */
  private async senderMayPool(tx: SignedTx) {
    const state = this.state!;
    const kind = tx.tx.kind;
    switch (kind.type) {
      case 'join': {
        if (state.validators[tx.tx.sender] || tx.tx.nonce !== nextNonce(state, tx.tx.sender)) return false;
        const max = state.genesis.limits.maxValidators;
        const room = state.genesis.limits.admission === 'direct' ? hasRoom(state) : waitingCount(state) < max;
        if (!room) return false;
        if ([...this.mempool.values()].filter((queued) => queued.tx.kind.type === 'join').length >= max) return false;
        return verifyJoin(state.genesis, tx.tx.sender, kind.inviteSignature);
      }
      case 'leave': case 'resume': { const status = state.validators[tx.tx.sender]?.status; return status !== undefined && status !== 'Waiting'; }
      case 'publish': return isActive(state, tx.tx.sender);
      case 'admit': return tx.tx.sender === state.genesis.host;
      case 'suspend': return false;
    }
  }
  private async canAdmitTx(tx: SignedTx) {
    const state = this.state;
    if (!state || JSON.stringify(tx).length > MAX_TX_BYTES) return false;
    try { checkTxShape(state, tx); } catch { return false; }
    if (tx.tx.kind.type === 'suspend' || !await this.senderMayPool(tx)) return false;
    if (tx.tx.nonce < nextNonce(state, tx.tx.sender) || this.mempool.size >= MAX_MEMPOOL || this.mempool.has(this.slot(tx))) return false;
    const held = [...this.mempool.values()].filter((queued) => queued.tx.sender === tx.tx.sender).length;
    if (held >= state.genesis.limits.maxSenderTxsPerBlock * 4) return false;
    try { await verifyTx(tx, state.genesis.chainId); return true; } catch { return false; }
  }
  private admitTx(tx: SignedTx) {
    // Used for this node's own saved transactions at start: the full checks run when they enter a block.
    const state = this.state;
    if (!state || tx.tx.sender !== this.me || tx.tx.nonce < nextNonce(state, this.me) || this.mempool.has(this.slot(tx))) return false;
    this.insertTx(tx);
    return true;
  }
  private ownPending() { return [...this.mempool.values()].filter((tx) => tx.tx.sender === this.me); }
  private async savePool() { await this.vault.write('pool:' + this.record.chainId, this.ownPending()); }
  private async submit(kind: TxKind) {
    const state = this.state!;
    const signed = await signTx({ chainId: state.genesis.chainId, sender: this.me, nonce: this.myNextNonce, kind }, this.key, this.me);
    const id = await txId(signed.tx);
    this.markSeen('tx:' + id);
    if (!await this.canAdmitTx(signed)) throw new Error('This device has too many messages waiting. Try again shortly.');
    this.insertTx(signed);
    this.myNextNonce += 1;
    await this.savePool();
    this.gossip({ k: 'tx', tx: signed }, null);
    return id;
  }

  // Proposals and votes.
  private localRound() {
    const base = Math.max(this.pendingSince ?? this.heightStarted, this.heightStarted);
    return Math.floor((Date.now() - base) / Math.max(1, this.limits().roundMs));
  }
  private async onProposal(block: Block, from: Link | null) {
    const state = this.state!;
    const hash = await headerHash(block.header);
    if (!this.markSeen('block:' + hash)) return;
    if (block.header.height > state.height + 1) { await this.requestSync(from); return; }
    try { await checkHeader(state, block); } catch { return; }
    const proposer = block.header.proposer;
    const now = this.localRound();
    if ((this.candidateRounds.get(proposer) ?? -1) >= now) return;
    const held = [...this.proposals.entries()].filter(([, other]) => other.header.proposer === proposer).map(([otherHash, other]) => [otherHash, other.header.round] as const);
    if (held.some(([, round]) => round >= block.header.round && round <= now + 1)) return;
    this.candidateRounds.set(proposer, now);
    try { await runBlock(state, block); } catch { return; }
    for (const [old] of held) { this.proposals.delete(old); this.votes.delete(old); }
    if (this.proposals.size >= Math.max(MAX_PROPOSALS, active(state).length)) return;
    this.proposals.set(hash, block);
    this.gossip({ k: 'proposal', block }, from);
    for (const { from: source, vote } of this.orphanVotes.splice(0)) await this.onVote(vote, source ? this.mesh?.links.get(source) ?? null : null);
    await this.consider(hash);
  }
  private async onVote(vote: Vote, from: Link | null) {
    const state = this.state!;
    if (vote.chainId !== state.genesis.chainId || vote.height !== state.height + 1) return;
    const block = this.proposals.get(vote.block);
    if (!block) {
      if (isActive(state, vote.voter) && this.orphanVotes.length < MAX_ORPHAN_VOTES) {
        const source = from?.id ?? null;
        const fromSource = this.orphanVotes.filter((item) => item.from === source);
        if (fromSource.length < 16 && !fromSource.some((item) => item.vote.block === vote.block && item.vote.voter === vote.voter)) this.orphanVotes.push({ from: source, vote });
      }
      return;
    }
    if (this.seen.has(`vote:${vote.block}:${vote.voter}`)) return;
    if (!(await electorate(state, block.txs)).includes(vote.voter)) return;
    try { await verifyVote(vote, block.header); } catch { return; }
    if (!this.markSeen(`vote:${vote.block}:${vote.voter}`)) return;
    if (!this.votes.has(vote.block)) this.votes.set(vote.block, new Map());
    this.votes.get(vote.block)!.set(vote.voter, vote);
    this.gossip({ k: 'vote', vote }, from);
    await this.consider(vote.block);
  }
  /** Sign the proposal `hash`, and when this node is the host, finalize it once the others signed. */
  private async consider(hash: string) {
    const block = this.proposals.get(hash);
    const state = this.state!;
    if (!block || this.stopped || this.blocked) return;
    const voters = await electorate(state, block.txs);
    if (!voters.includes(this.me)) return;
    if (block.header.timestamp > Date.now() + MAX_TIMESTAMP_AHEAD_MS) return;
    const grace = this.limits().suspendAfterMs / 2;
    if (block.txs.some((tx) => tx.tx.kind.type === 'suspend' && !this.silentFor(tx.tx.kind.target, grace))) return;
    if (block.header.round > this.localRound() + 1) return;
    if (!this.isHost) {
      if (!this.myVotes.has(hash)) {
        this.myVotes.add(hash);
        const vote = await signVote(block.header, this.key, this.me);
        this.markSeen(`vote:${hash}:${this.me}`);
        if (!this.votes.has(hash)) this.votes.set(hash, new Map());
        this.votes.get(hash)!.set(this.me, vote);
        this.gossip({ k: 'vote', vote }, null);
      }
      return;
    }
    if (this.hostVoted) return;
    const others = [...(this.votes.get(hash)?.values() || [])].filter((vote) => vote.voter !== this.me && voters.includes(vote.voter));
    if (others.length + 1 < quorum(voters.length)) return;
    this.hostVoted = true;
    const commit: Commit = { block, votes: [...others, await signVote(block.header, this.key, this.me)] };
    this.markSeen('commit:' + hash);
    if (!await this.applyCommit(commit, null, true)) this.hostVoted = false;
  }
  private async requestSync(from: Link | null) {
    const mesh = this.mesh, state = this.state;
    if (!mesh || !state) return;
    const links = mesh.ready().filter((link) => this.seated(link.key) || link.key === state.genesis.host || state.genesis.limits.admission === 'direct');
    if (!links.length) return;
    const needed = state.height + 1;
    const now = Date.now();
    if (this.syncInFlight && this.syncInFlight.from === needed && mesh.links.has(this.syncInFlight.link) && now - this.syncInFlight.at < 2000) return;
    const link = from && links.includes(from) ? from : links[Math.floor(Math.random() * links.length)];
    this.syncInFlight = { link: link.id, from: needed, at: now };
    await this.send(link, { t: 'commits?', from: needed, max: MAX_SYNC_COMMITS });
  }

  /** Append a finalized block, store it, then pass it on. False when the chain refuses it. */
  private async applyCommit(commit: Commit, from: Link | null, spread: boolean) {
    const ledger = this.ledger!;
    const before = active(ledger.state);
    try { await ledger.append(commit); } catch (error) { debug('commit refused', commit.block.header.height, (error as Error).message); return false; }
    const hash = await headerHash(commit.block.header);
    this.markSeen('commit:' + hash);
    const state = ledger.state;
    const records = [{ key: commitKey(state.genesis.chainId, state.height), value: commit }];
    if (state.height % SNAPSHOT_EVERY === 0) records.push({ key: 'state:' + state.genesis.chainId, value: { state } as never });
    // A block is stored before it is passed on: the host never shows a block it could lose.
    await this.vault.writeMany(records);
    this.proposals.clear(); this.candidateRounds.clear(); this.votes.clear(); this.orphanVotes = [];
    this.myVotes.clear(); this.proposedRounds.clear(); this.hostVoted = false; this.heightStarted = Date.now();
    let poolChanged = false;
    for (const [slot, tx] of this.mempool) if (tx.tx.nonce < nextNonce(state, tx.tx.sender)) { this.mempool.delete(slot); if (tx.tx.sender === this.me) poolChanged = true; }
    this.pendingSince = this.mempool.size ? Date.now() : null;
    this.myNextNonce = Math.max(this.myNextNonce, nextNonce(state, this.me));
    for (const signed of commit.block.txs) {
      const kind = signed.tx.kind;
      if (kind.type === 'publish') {
        for (const [cid, deposit] of this.deposits) if (cid === kind.contentId && deposit.bytes.length !== kind.size) this.deposits.delete(cid);
        const mine = (await this.holders(kind.contentId)).includes(this.me);
        if (signed.tx.sender !== this.me && !mine && this.stored.has(kind.contentId) && !this.ownPending().some((tx) => tx.tx.kind.type === 'publish' && tx.tx.kind.contentId === kind.contentId)) {
          const keep = publications(state, kind.contentId).some((object) => object.author === this.me);
          if (!keep) { this.stored.delete(kind.contentId); await this.vault.removeObject(state.genesis.chainId, kind.contentId); }
        }
      }
      if (kind.type === 'join' || kind.type === 'resume') this.lastSeen.set(signed.tx.sender, Date.now());
      if (kind.type === 'admit') {
        this.lastSeen.set(kind.target, Date.now());
        if (kind.accept) this.turnedAwayKeys.delete(kind.target);
        else {
          this.turnedAwayKeys.add(kind.target);
          if (this.turnedAwayKeys.size > MAX_TURNED_AWAY) this.turnedAwayKeys.delete(this.turnedAwayKeys.values().next().value!);
          if (kind.target === this.me) { this.turnedAway = true; this.remoteAdmission = 'turned-away'; }
        }
      }
    }
    const changed = before.join() !== active(state).join();
    for (const signed of commit.block.txs) if (signed.tx.kind.type === 'publish' && !changed) await this.wantIfHolder(signed.tx.kind.contentId);
    if (changed) for (const id of new Set(Object.values(state.objects).map((object) => object.contentId))) await this.wantIfHolder(id);
    if (poolChanged) await this.savePool();
    if (spread) this.gossip({ k: 'commit', commit }, from);
    if (this.leaving?.txId && ledger.locate(this.leaving.txId) && !this.leaving.sealed) {
      this.leaving.sealed = true;
      this.leaving.deadline = Date.now() + Math.max(1500, this.limits().roundMs);
    }
    this.touch();
    return true;
  }

  // Content.
  private async wantIfHolder(contentId: string) {
    const state = this.state!;
    if (this.stored.has(contentId)) return;
    const deposit = this.deposits.get(contentId);
    if (deposit && accountsFor(state, contentId, deposit.bytes.length) && (await this.holders(contentId)).includes(this.me)) {
      await this.keep(contentId, deposit.bytes); this.deposits.delete(contentId); return;
    }
    if ((await this.holders(contentId)).includes(this.me)) this.wanted.add(contentId);
  }
  private async keep(contentId: string, bytes: Uint8Array) {
    if (this.stored.has(contentId)) return;
    await this.vault.saveObject(this.record.chainId, contentId, bytes);
    this.stored.add(contentId); this.wanted.delete(contentId); this.touch();
  }
  private remember(contentId: string, bytes: Uint8Array) {
    this.recent.delete(contentId); this.recent.set(contentId, bytes);
    let total = 0;
    for (const value of this.recent.values()) total += value.length;
    while (this.recent.size > 1 && (this.recent.size > 256 || total > 48 * 1024 * 1024)) {
      const [oldest, value] = this.recent.entries().next().value!;
      this.recent.delete(oldest); total -= value.length;
    }
  }
  private async localBytes(contentId: string) {
    if (this.recent.has(contentId)) return this.recent.get(contentId)!;
    if (this.stored.has(contentId)) {
      const bytes = await this.vault.object(this.record.chainId, contentId);
      if (bytes) { this.remember(contentId, bytes); return bytes; }
      this.stored.delete(contentId);
    }
    return this.deposits.get(contentId)?.bytes ?? null;
  }
  private async onDeposit(link: Link, encoded: string) {
    const state = this.state;
    if (!state || !this.seated(link.key)) return;
    let bytes: Uint8Array;
    try { bytes = decode64(encoded, state.genesis.limits.maxObjectBytes); } catch { return; }
    if (!bytes.length) return;
    const contentId = await hash(bytes);
    if (this.stored.has(contentId) || this.deposits.has(contentId)) return;
    if (holdsContent(state, contentId)) {
      if (accountsFor(state, contentId, bytes.length) && (await this.holders(contentId)).includes(this.me)) await this.keep(contentId, bytes);
      return;
    }
    const fromPeer = [...this.deposits.entries()].filter(([, deposit]) => deposit.from === link.key);
    if (fromPeer.length >= MAX_UNREFERENCED_PER_PEER) this.deposits.delete(fromPeer[0][0]);
    if (this.deposits.size >= MAX_UNREFERENCED) this.deposits.delete(this.deposits.keys().next().value!);
    this.deposits.set(contentId, { bytes, from: link.key });
  }
  private objectIsValid(contentId: string, bytes: Uint8Array, digestValue: string) {
    return digestValue === contentId && accountsFor(this.state!, contentId, bytes.length);
  }
  private async onObject(link: Link, contentId: string, encoded: string | null) {
    const fetch = this.fetches.get(contentId);
    if (!fetch || !fetch.asked.has(link.key) || !this.state) return;
    fetch.asked.delete(link.key);
    if (encoded) {
      let bytes: Uint8Array | null = null;
      try { bytes = decode64(encoded, this.state.genesis.limits.maxObjectBytes); } catch { bytes = null; }
      if (bytes && this.objectIsValid(contentId, bytes, await hash(bytes))) {
        this.fetches.delete(contentId);
        this.transfers = Math.max(0, this.transfers - 1);
        this.remember(contentId, bytes);
        if (fetch.keep && (await this.holders(contentId)).includes(this.me)) await this.keep(contentId, bytes);
        else this.wanted.delete(contentId);
        for (const waiter of fetch.waiters) waiter.resolve(bytes);
        this.touch();
        return;
      }
    }
    if (!fetch.asked.size) await this.askMore(contentId, fetch);
  }
  private async askMore(contentId: string, fetch: Fetch) {
    const mesh = this.mesh;
    if (!mesh || !this.state) return;
    const preferred = new Set(await this.holders(contentId));
    for (const object of publications(this.state, contentId)) preferred.add(object.author);
    const links = mesh.ready().filter((link) => (this.seated(link.key) || link.key === this.state!.genesis.host) && !fetch.asked.has(link.key));
    links.sort((a, b) => Number(preferred.has(b.key)) - Number(preferred.has(a.key)));
    for (const link of links.slice(0, FETCH_FANOUT)) { fetch.asked.add(link.key); await this.send(link, { t: 'object?', contentId }); }
  }
  /** Get the bytes of published content: from this device, or from the members that hold it. */
  async resolve(contentId: string): Promise<Uint8Array> {
    // The fetch is started inside the node's queue and awaited outside it:
    // the answer that completes it is handled by that same queue.
    const pending = await this.run(async () => {
      const state = this.state;
      if (!state || !holdsContent(state, contentId) && !this.ownPending().some((tx) => tx.tx.kind.type === 'publish' && tx.tx.kind.contentId === contentId)) throw new Error('This content is not published in the Garden.');
      const local = await this.localBytes(contentId);
      if (local) return { local };
      let waiter!: Fetch['waiters'][number];
      const arrived = new Promise<Uint8Array>((resolve, reject) => { waiter = { resolve, reject }; });
      await this.startFetch(contentId, false, waiter);
      return { arrived };
    });
    return pending.local ?? pending.arrived!;
  }
  private async startFetch(contentId: string, keep: boolean, waiter: Fetch['waiters'][number] | null) {
    let fetch = this.fetches.get(contentId);
    if (!fetch) {
      fetch = { started: Date.now(), asked: new Set(), keep, waiters: [] };
      this.fetches.set(contentId, fetch); this.transfers += 1; this.touch();
      await this.askMore(contentId, fetch);
    } else if (keep) fetch.keep = true;
    if (waiter) fetch.waiters.push(waiter);
  }

  // The periodic work, one tick at a time.
  private async tick() {
    if (this.stopped || !this.mesh) return;
    const now = Date.now();
    const gap = now - this.lastTick;
    this.lastTick = now;
    const state = this.state;
    if (state && gap >= state.genesis.limits.suspendAfterMs / 2) {
      // A node that stood still heard nobody for that long; that says nothing about the others.
      for (const key of Object.keys(state.validators)) if (key !== state.genesis.host && key !== this.me) this.lastSeen.set(key, now);
    }
    for (const link of this.mesh.ready()) {
      if (state && !this.seated(link.key) && now - link.opened > UNJOINED_GRACE) this.mesh.close(link);
    }
    if (state && !this.blocked && state.validators[this.me] && now - this.lastPresence >= state.genesis.limits.presenceIntervalMs) {
      this.lastPresence = now;
      this.myWindow = Math.max(this.myWindow + 1, now);
      this.myWindows.add(this.myWindow);
      if (this.myWindows.size > 64) this.myWindows.delete(this.myWindows.values().next().value!);
      const signal = await signPresence(state.genesis.chainId, this.myWindow, this.key, this.me);
      this.markSeen(`presence:${this.me}:${this.myWindow}`);
      this.gossip({ k: 'presence', presence: signal }, null);
    }
    const roundMs = state?.genesis.limits.roundMs ?? 2000;
    if (now - this.lastSync >= Math.max(roundMs, 1000)) {
      this.lastSync = now;
      if (!state) { for (const link of this.mesh.ready()) await this.send(link, { t: 'genesis?' }); }
      else if (state.genesis.limits.admission === 'host_approval' && !this.seated(this.me) && !this.turnedAway) {
        const links = this.mesh.ready();
        const target = links.find((link) => link.key === state.genesis.host) ?? links[0];
        if (target) await this.send(target, { t: 'admission?' });
      } else await this.requestSync(null);
      const fetching = [...this.fetches.values()].filter((fetch) => fetch.keep).length;
      for (const id of [...this.wanted].filter((id) => !this.fetches.has(id)).slice(0, Math.max(0, FETCH_FANOUT - fetching))) await this.startFetch(id, true, null);
      for (const [id, fetch] of this.fetches) if (!fetch.asked.size) await this.askMore(id, fetch);
    }
    if (now - this.lastDial >= Math.max(roundMs, 1000)) await this.dialKnown();
    for (const [id, fetch] of [...this.fetches]) {
      if (now - fetch.started < FETCH_TIMEOUT) continue;
      this.fetches.delete(id); this.transfers = Math.max(0, this.transfers - 1); this.touch();
      for (const waiter of fetch.waiters) waiter.reject(new Error('This content could not be fetched from the members online.'));
    }
    if (state && !this.blocked) {
      await this.ensureMembership();
      await this.renewDeparture();
      await this.tryPropose();
      for (const hash of [...this.proposals.keys()]) await this.consider(hash);
    }
    if (this.leaving && now >= this.leaving.deadline) await this.finishLeave();
    if (this.texts.size < 100000 && state) await this.readTexts();
    this.publishView();
  }
  private async readTexts() {
    const state = this.state!;
    const missing = Object.values(state.objects).filter((object) => object.kind !== 'image' && !this.texts.has(object.contentId));
    for (const signed of this.ownPending()) if (signed.tx.kind.type === 'publish' && signed.tx.kind.kind !== 'image' && !this.texts.has(signed.tx.kind.contentId)) missing.push({ contentId: signed.tx.kind.contentId } as never);
    let started = 0;
    for (const object of missing) {
      const local = await this.localBytes(object.contentId);
      if (local) { this.decodeText(object.contentId, local); continue; }
      if (this.fetches.has(object.contentId) || started >= FETCH_FANOUT) continue;
      started++;
      await this.startFetch(object.contentId, false, { resolve: (bytes) => this.decodeText(object.contentId, bytes), reject: () => {} });
    }
  }
  private decodeText(contentId: string, bytes: Uint8Array) {
    try {
      const value = textSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
      this.texts.set(contentId, { text: value.text, replyTo: value.replyTo });
    } catch { this.texts.set(contentId, 'invalid'); }
    this.touch();
  }
  private async dialKnown() {
    const mesh = this.mesh!;
    const now = Date.now();
    this.lastDial = now;
    const state = this.state;
    const targets: Key[] = [];
    const consider = (key: Key) => {
      if (key === this.me || targets.includes(key) || mesh.linkTo(key) || mesh.isReachingFor(key)) return;
      const record = this.dials.get(key);
      if (record && now < record.next) return;
      const wait = Math.min(60000, record ? record.wait * 2 : Math.max(2000, (state?.genesis.limits.roundMs ?? 2000) * 2));
      this.dials.set(key, { next: now + wait, wait });
      targets.push(key);
    };
    if (state) for (const validator of Object.values(state.validators)) if (validator.status !== 'Left' && validator.status !== 'Waiting') consider(validator.key);
    if (!mesh.ready().length || !state) for (const peer of this.record.peers) consider(peer);
    if (this.record.genesis) consider(this.record.genesis.host);
    for (const key of targets.slice(0, 8)) await mesh.dial(key);
  }
  /** Enter or re-enter the validator record when this node is not active. */
  private async ensureMembership() {
    const state = this.state!;
    if (this.leaving || state.status === 'Retired') return;
    const record = state.validators[this.me];
    if (record?.status === 'Active' || record?.status === 'Waiting') return;
    let kind: TxKind;
    if (!record) {
      if (this.turnedAway || this.observedStatus() !== 'Active') return;
      if (state.genesis.limits.admission === 'direct' ? !this.synced : this.remoteAdmission !== 'pending') return;
      if (this.remoteAdmission === 'waiting') return;
      kind = { type: 'join', name: validatorName(this.vault.profile.name), inviteSignature: this.proof };
    } else {
      if (!this.synced && !this.isHost) return;
      if (state.status === 'Frozen' && !this.isHost) return;
      kind = { type: 'resume' };
    }
    if (this.ownPending().some((tx) => tx.tx.kind.type === 'join' || tx.tx.kind.type === 'resume')) return;
    this.myNextNonce = nextNonce(state, this.me);
    for (const [slot, tx] of this.mempool) if (tx.tx.sender === this.me) this.mempool.delete(slot);
    debug('membership', kind.type);
    try { await this.submit(kind); } catch (error) { debug('membership failed', (error as Error).message); }
  }
  /** Propose a block when this node leads the current round. */
  private async tryPropose() {
    const state = this.state!;
    if (state.status === 'Retired' || !this.mempool.size || this.hostVoted) return;
    if (!this.isHost && !this.hostPresent()) return;
    const round = this.localRound();
    if (leader(state, round) !== this.me || this.proposedRounds.has(round)) return;
    const host = state.genesis.host;
    const sorted = [...this.mempool.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, tx]) => tx);
    const pool = [...sorted.filter((tx) => tx.tx.sender === host), ...sorted.filter((tx) => tx.tx.sender !== host)];
    const absent = active(state).filter((key) => key !== host && this.silentFor(key, state.genesis.limits.suspendAfterMs));
    const { txs, dead } = await assemble(state, pool, this.me, absent, async (tx) => { try { return await signTx(tx, this.key, this.me); } catch { return null; } });
    if (dead.length) {
      let own = false;
      for (const [slot, tx] of this.mempool) if (dead.includes(await txId(tx.tx))) { this.mempool.delete(slot); own ||= tx.tx.sender === this.me; }
      if (own) { this.myNextNonce = nextNonce(state, this.me) + this.ownPending().length; await this.savePool(); }
    }
    if (!txs.length) { if (!this.mempool.size) this.pendingSince = null; return; }
    let built;
    try { built = await buildHeader(state, txs, this.me, round, Date.now()); } catch (error) { debug('propose failed', (error as Error).message); return; }
    const block: Block = { header: built.header, txs, signature: await signBlock(built.header, this.key) };
    const hash = await headerHash(block.header);
    this.proposedRounds.add(round);
    this.markSeen('block:' + hash);
    for (const [old, held] of [...this.proposals]) if (held.header.proposer === this.me) { this.proposals.delete(old); this.votes.delete(old); }
    this.proposals.set(hash, block);
    this.gossip({ k: 'proposal', block }, null);
    await this.consider(hash);
  }

  // Commands from the interface.
  async publish(kind: ContentKind, text: string, file?: File, replyTo: string | null = null) {
    return this.run(async () => {
      if (!this.canPublish) throw new Error(this.state && !isActive(this.state, this.me) ? 'You can share once you are an active member of this Garden.' : 'Open this Garden in its active session before sending.');
      const state = this.state!;
      let bytes: Uint8Array, mime: string, caption = '';
      if (kind === 'image') {
        if (!file || file.size === 0 || file.size > Math.min(MAX_IMAGE_BYTES, state.genesis.limits.maxObjectBytes)) throw new Error('Choose an image smaller than 4 MB.');
        bytes = new Uint8Array(await file.arrayBuffer());
        mime = await validateImage(bytes);
        caption = text.trim();
        if (utf8Length(caption) > MAX_CAPTION_BYTES || /[\u0000-\u001f\u007f-\u009f]/.test(caption)) throw new Error('Use a caption of up to 128 bytes on one line.');
      } else {
        const body = text.trim();
        if (!body) throw new Error('Write something first.');
        if (textEncoder.encode(body).length > MAX_TEXT_BYTES) throw new Error('This message is too long.');
        bytes = textEncoder.encode(JSON.stringify({ v: 1, text: body, replyTo }));
        mime = TEXT_MIME;
      }
      const contentId = await hash(bytes);
      const txKind: TxKind = { type: 'publish', kind, contentId, size: bytes.length, mime, caption };
      const probe = await signTx({ chainId: state.genesis.chainId, sender: this.me, nonce: nextNonce(state, this.me), kind: txKind }, this.key, this.me);
      await checkTx(state, probe);
      if (this.ownPending().some((tx) => tx.tx.kind.type === 'publish' && tx.tx.kind.contentId === contentId)) throw new Error('This content is already waiting to be shared.');
      await this.keep(contentId, bytes);
      this.remember(contentId, bytes);
      if (kind !== 'image') this.decodeText(contentId, bytes);
      // Hand the bytes to the validators that will hold them before the chain names them.
      const holderKeys = await this.holders(contentId);
      for (const link of this.mesh?.ready() || []) if (holderKeys.includes(link.key)) void this.send(link, { t: 'deposit', bytes: encode64(bytes) });
      await this.submit(txKind);
      if (!this.hostPresent()) this.notice = 'Saved on this device. It is finalized when the host is back.';
      this.publishView(true);
    });
  }
  async admit(target: Key, accept: boolean) {
    return this.run(async () => {
      if (!this.canManage) throw new Error('Only the host of this Garden admits people who wait.');
      const state = this.state!;
      if (state.validators[target]?.status !== 'Waiting') throw new Error('This person is not waiting to join.');
      if (this.ownPending().some((tx) => tx.tx.kind.type === 'admit' && tx.tx.kind.target === target)) throw new Error('This request is already being answered.');
      const probe = await signTx({ chainId: state.genesis.chainId, sender: this.me, nonce: nextNonce(state, this.me), kind: { type: 'admit', target, accept } }, this.key, this.me);
      await checkTx(state, probe);
      await this.submit({ type: 'admit', target, accept });
      this.publishView(true);
    });
  }
  /** Sign a departure, wait for its block, then wipe this Garden from the device. */
  async leave(): Promise<boolean> {
    let resolve!: (finalized: boolean) => void;
    const done = new Promise<boolean>((settle) => { resolve = settle; });
    // The departure is set up inside the node's queue and awaited outside it,
    // so the ticks that finalize it keep running.
    await this.run(async () => {
      const state = this.state;
      const member = state && (state.validators[this.me]?.status === 'Active' || state.validators[this.me]?.status === 'Suspended');
      const canFinalize = Boolean(member && state!.status === 'Active' && this.hostPresent() && !this.blocked);
      this.leaving = { txId: null, deadline: Date.now() + Math.max(8 * (state?.genesis.limits.roundMs ?? 2000), 15000), sealed: false, resolve };
      if (!canFinalize) { await this.finishLeave(); return; }
      for (const [slot, tx] of this.mempool) if (tx.tx.sender === this.me) this.mempool.delete(slot);
      this.myNextNonce = nextNonce(state!, this.me);
      try { this.leaving.txId = await this.submit({ type: 'leave' }); }
      catch { await this.finishLeave(); return; }
      this.publishView(true);
    });
    return done;
  }
  private async renewDeparture() {
    const leaving = this.leaving, state = this.state!;
    if (!leaving?.txId || leaving.sealed || this.ledger!.locate(leaving.txId) || state.validators[this.me]?.status !== 'Active' || state.status !== 'Active') return;
    if (this.ownPending().some((tx) => tx.tx.kind.type === 'leave')) return;
    this.myNextNonce = nextNonce(state, this.me);
    try { leaving.txId = await this.submit({ type: 'leave' }); } catch { /* Tried again on the next tick. */ }
  }
  private async finishLeave() {
    const leaving = this.leaving;
    if (!leaving) return;
    this.leaving = null;
    const finalized = Boolean(leaving.txId && this.ledger?.locate(leaving.txId));
    await this.vault.removeGarden(this.record.chainId).catch(() => {});
    this.stop();
    leaving.resolve(finalized);
  }
  async invite(): Promise<Invite> {
    return this.run(async () => {
      const state = this.state;
      if (!state) throw new Error('Wait until this Garden has connected once.');
      const peers: Key[] = [];
      const host = state.validators[state.genesis.host];
      if (host && host.status !== 'Left') peers.push(host.key);
      if (state.validators[this.me]?.status === 'Active' && !peers.includes(this.me)) peers.push(this.me);
      for (const validator of Object.values(state.validators)) {
        if (peers.length >= MAX_INVITE_PEERS) break;
        if (validator.status === 'Active' && !peers.includes(validator.key) && (this.mesh?.linkTo(validator.key) || !this.silentFor(validator.key, state.genesis.limits.hostTimeoutMs))) peers.push(validator.key);
      }
      if (!peers.length) peers.push(state.genesis.host);
      return { chainId: state.genesis.chainId, genesis: state.genesisHash, token: this.record.token, peers };
    });
  }
  async image(contentId: string, mime: string) {
    return new Blob([new Uint8Array(await this.resolve(contentId)).buffer], { type: mime });
  }
  async trace(id: string): Promise<BlockTrace | null> {
    return this.run(async () => {
      const ledger = this.ledger;
      if (!ledger) return null;
      const state = ledger.state;
      const nameOf = (key: Key) => state.validators[key]?.name ?? '';
      const location = ledger.locate(id);
      if (!location) {
        const pending = [...this.mempool.values()];
        for (const tx of pending) if (await txId(tx.tx) === id) return { txId: id, stage: 'pending', kind: tx.tx.kind.type === 'publish' ? tx.tx.kind.kind : tx.tx.kind.type, sender: tx.tx.sender, senderName: nameOf(tx.tx.sender), nonce: tx.tx.nonce };
        return null;
      }
      const commit = ledger.commitAt(location.height)!;
      const tx = commit.block.txs[location.index];
      const before = location.height === 1 ? await Ledger.create(state.genesis).then((value) => value.state) : null;
      const voters = before ? await electorate(before, commit.block.txs) : commit.votes.map((vote) => vote.voter);
      return {
        txId: id, stage: 'final', kind: tx.tx.kind.type === 'publish' ? tx.tx.kind.kind : tx.tx.kind.type, sender: tx.tx.sender, senderName: nameOf(tx.tx.sender), nonce: tx.tx.nonce,
        height: commit.block.header.height, round: commit.block.header.round, index: location.index, hash: await headerHash(commit.block.header), parent: commit.block.header.parent,
        proposer: commit.block.header.proposer, proposerName: nameOf(commit.block.header.proposer), timestamp: commit.block.header.timestamp, stateRoot: commit.block.header.stateRoot,
        electorate: Math.max(voters.length, commit.votes.length), needed: quorum(Math.max(voters.length, commit.votes.length)), signers: commit.votes.map((vote) => ({ key: vote.voter, name: nameOf(vote.voter) })),
      };
    });
  }

  private view(): GardenSnapshot {
    const state = this.state;
    const mesh = this.mesh;
    const ready = mesh?.ready() || [];
    const connected = new Set(ready.map((link) => link.key));
    let membership: Membership = 'none';
    const own = state?.validators[this.me]?.status;
    if (own) membership = own;
    else if (this.turnedAway) membership = 'turned-away';
    else if (this.remoteAdmission === 'waiting') membership = 'waiting';
    else if (this.ownPending().some((tx) => tx.tx.kind.type === 'join') || this.record.genesis === null || state) membership = 'joining';
    const entries: FeedEntry[] = [];
    if (state && this.ledger) {
      for (const object of Object.values(state.objects)) {
        const location = this.ledger.locate(object.txId);
        const text = this.texts.get(object.contentId);
        const commit = location ? this.ledger.commitAt(location.height) : null;
        entries.push({
          id: object.txId, contentId: object.contentId, kind: object.kind, author: object.author, name: state.validators[object.author]?.name ?? 'Member',
          size: object.size, mime: object.mime, caption: object.caption, stage: 'final', height: object.height, index: location?.index ?? 0,
          time: commit?.block.header.timestamp ?? 0, text: text && text !== 'invalid' ? text.text : null, replyTo: text && text !== 'invalid' ? text.replyTo : null,
          ready: this.stored.has(object.contentId) || this.recent.has(object.contentId),
        });
      }
      for (const signed of this.ownPending()) {
        const kind = signed.tx.kind;
        if (kind.type !== 'publish') continue;
        const text = this.texts.get(kind.contentId);
        entries.push({
          id: 'pending:' + signed.tx.nonce, contentId: kind.contentId, kind: kind.kind, author: this.me, name: state.validators[this.me]?.name ?? validatorName(this.vault.profile.name),
          size: kind.size, mime: kind.mime, caption: kind.caption, stage: 'pending', height: null, index: signed.tx.nonce, time: Number.MAX_SAFE_INTEGER,
          text: text && text !== 'invalid' ? text.text : null, replyTo: text && text !== 'invalid' ? text.replyTo : null, ready: this.stored.has(kind.contentId),
        });
      }
      entries.sort((a, b) => (a.height ?? Number.MAX_SAFE_INTEGER) - (b.height ?? Number.MAX_SAFE_INTEGER) || (a.index ?? 0) - (b.index ?? 0));
    }
    const presence = state?.genesis.limits.hostTimeoutMs ?? 6000;
    const validators = state ? Object.values(state.validators).map((validator) => ({
      key: validator.key, name: validator.name, status: validator.status, host: validator.key === state.genesis.host,
      present: validator.key === this.me ? !this.blocked : !this.silentFor(validator.key, presence) && this.lastSeen.has(validator.key),
      connected: validator.key === this.me || connected.has(validator.key), joinedHeight: validator.joinedHeight, publishedBytes: state.published[validator.key] ?? 0,
    })).sort((a, b) => Number(b.host) - Number(a.host) || a.joinedHeight - b.joinedHeight || (a.key < b.key ? -1 : 1)) : [];
    const error = this.blocked ?? this.error;
    let connection: GardenSnapshot['connection'] = 'connecting';
    if (this.blocked) connection = 'error';
    else if (this.hasLease && (ready.length || (this.isHost && state))) connection = 'online';
    else if (this.hasLease && this.rendezvous === 'offline' && !ready.length) connection = 'offline';
    let notice = this.notice;
    if (!error && state) {
      if (state.status === 'Retired') notice = 'This Garden has ended. Everyone has left.';
      else if (membership === 'waiting') notice = 'Waiting for the host to approve your request.';
      else if (membership === 'turned-away') notice = 'The host declined this request.';
      else if (state.status === 'Frozen') notice = 'The host left this Garden. It is frozen until the host returns.';
      else if (!this.hostPresent()) notice = 'The host is away. New messages wait until the host is back.';
      else if (membership === 'Suspended') notice = 'You were away for a while. Rejoining the validators…';
      else if (membership === 'joining' || membership === 'none') notice = 'Joining the Garden…';
      else if (notice && this.hostPresent() && !this.ownPending().length) notice = null;
    } else if (!error && !state) notice = ready.length ? 'Receiving the Garden genesis…' : 'Looking for members of this Garden…';
    if (notice !== this.notice && state && this.notice && this.hostPresent() && !this.ownPending().length) this.notice = null;
    return {
      chainId: this.record.chainId, title: state?.genesis.title || this.record.title || 'Garden', host: this.hostKey(), me: this.me, isHost: this.isHost,
      status: this.observedStatus(), chainStatus: state?.status ?? 'Unknown', hostPresent: this.hostPresent(), height: state?.height ?? 0,
      admission: state?.genesis.limits.admission ?? null, connection, rendezvous: this.rendezvous, membership, validators,
      connectedPeers: ready.length, entries, pending: this.ownPending().length, transfer: this.transfers, storedBytes: this.stored.size,
      error, notice,
    };
  }
}

