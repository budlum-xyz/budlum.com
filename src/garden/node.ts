/**
 * The Garden validator runtime.
 *
 * One node owns everything this device does for its Garden: its validator
 * key, the finalized chain, the pending transactions, the recipes, the
 * B.U.D. symbols it holds and its peer channels. Every member runs one: it
 * proposes when it leads a round, executes and votes on the proposals of the
 * others, holds its share of every object, serves symbols, audits the other
 * holders and repairs when the validator set changes.
 *
 * How a block becomes final:
 * 1. The leader of `(height, round)` proposes a block. A leader that stays
 *    silent loses the slot: after `roundMs` the next validator leads.
 * 2. Every validator in the electorate executes the block and signs it.
 * 3. The host signs last, once the other signatures make its own the one
 *    that completes more than two thirds. The host signs one block per
 *    height, so two blocks never become final at the same height.
 *
 * How content is kept (B.U.D.):
 * 1. The author seals its content into an object, codes it into segments
 *    and symbols, commits the recipe, and hands every active validator its
 *    share before the chain names the content id.
 * 2. When the publication is final, every active validator makes sure it
 *    holds exactly the symbols the placement gives it, fetching and
 *    rebuilding what it lacks from the others. Every symbol is checked
 *    against the recipe the content id commits to.
 * 3. When the validator set changes, the placement changes and every
 *    validator repairs its share. The author's staging copy goes once every
 *    holder has confirmed its share.
 * 4. A reader collects `k` checked symbols per segment from any holders,
 *    rebuilds the object on its own device, opens it and checks its digest.
 */
import { z } from 'zod';
import {
  active, assemble, blockSchema, blockTime, buildHeader, checkHeader, checkTx, checkTxShape, commitSchema, contentIds, defaultLimits,
  deriveChainId, electorate, GARDEN_PROTOCOL, genesisHash, genesisSchema, hasRoom, headerHash, holdsContent, inviteKeyPair, isActive, isSafeLabel,
  leader, Ledger, makeGenesis, MAX_NAME_BYTES, nextNonce, presenceSchema, publications, quorum, runBlock, signBlock, signedTxSchema, signJoin,
  signPresence, signTicket, signTx, signVote, ticketProblem, txId, utf8Length, verifyJoin, verifyPresence, verifyTx, verifyVote, voteSchema,
  waiting as waitingCount, type Block, type Commit, type ContentKind, type Genesis, type Key, type SignedTx, type State, type TxKind, type Vote,
} from './chain.ts';
import { decode64, encode64, randomBytes, toHex } from './crypto.ts';
import { b64, unb64, unhex } from './bud/bytes.ts';
import {
  assigned, decodeRecipe, encodeObject, encodeRecipe, gardenContentKey, leavesMatch, openObject, rankHolders, rebuildSegment, recipeId,
  sealObject, shapesOf, sourcesFromBytes, spaceSymbols, symbolMatches, SYMBOL_SIZE, Tiering, videoFrames, VideoReader, objectText, readObjectText,
  type Recipe, type SegmentShape,
} from './bud/index.ts';
import { count } from './bud/parts.ts';
import { decodeContent, encodeContent, MAX_IMAGE_BYTES, type Content } from './content.ts';
import { DEFAULT_INVITE_TTL_MS, fitInvite, inviteAccepts, MAX_INVITE_PEERS, ticketOf, type Invite } from './invite.ts';
import { Mesh, debug, type Link } from './net.ts';
import { GardenStorageError, GardenVault, commitKey, packShares, unpackShares } from './vault.ts';
import { validateImage } from './images.ts';
import { settlementBundle } from './settlement.ts';
import type { BlockTrace, Counters, FeedEntry, GardenRecord, GardenSnapshot, Membership, StorageView } from './types.ts';

const TICK_MS = 200;
const MAX_MEMPOOL = 4096;
const MAX_TX_BYTES = 1200;
const MAX_PROPOSALS = 32;
const MAX_ORPHAN_VOTES = 256;
const MAX_SEEN = 16384;
const MAX_SYNC_COMMITS = 32;
const MAX_SYNC_BYTES = 6 * 1024 * 1024;
const MAX_TIMESTAMP_AHEAD_MS = 120000;
const UNJOINED_GRACE = 90000;
const SNAPSHOT_EVERY = 32;
const MAX_TURNED_AWAY = 4096;
const MAX_DEPOSITS = 64;
const MAX_DEPOSITS_PER_PEER = 8;
/** Deposits wait in memory until their publication is final; together they never take more than this. */
const MAX_DEPOSIT_BYTES = 48 * 1024 * 1024;
const JOB_FANOUT = 4;
const JOB_RETRY_MS = 4000;
const MAX_JOBS = 4;
const AUDIT_EVERY_MS = 6000;
const AUDIT_TIMEOUT_MS = 15000;
const STAGING_GRACE_MS = 30 * 60 * 1000;
const OPENED_BUDGET = 48 * 1024 * 1024;
const METERED_SERVE_BYTES_PER_MINUTE = 2 * 1024 * 1024;
const MAX_PLAIN_BYTES = MAX_IMAGE_BYTES + 4096;
const MAX_PACK_CHARS = Math.ceil(16 * 1024 * 1024 * 1.4);
const MAX_DEPOSITS_PER_OBJECT = 3;
/** How long reading content back waits for its block and recipe to reach this device. */
const READ_BACK_WAIT_MS = 15000;
/** A proposal older than this is not signed; its leader proposes again with a fresh time. */
const MAX_TIMESTAMP_BEHIND_MS = 10 * 60 * 1000;
const REQUESTS_PER_SECOND = 40;
const SERVED_BYTES_PER_PEER_MINUTE = 96 * 1024 * 1024;
/** Messages that make this device read its storage or answer at length. */
const REQUESTS = new Set(['genesis?', 'commits?', 'recipe?', 'shares?', 'audit?', 'admission?']);
type Deposit = { recipe: Uint8Array; pack: Uint8Array; from: Key };
export type RequestBudget = { at: number; used: number; bytesAt: number; bytes: number };
export function newBudget(now: number): RequestBudget { return { at: now, used: 0, bytesAt: now, bytes: 0 }; }
/**
 * Spend from a peer's budget: one request when `bytes` is 0, else that many
 * served bytes. Requests refill each second and bytes each minute.
 */
export function spendBudget(budget: RequestBudget, now: number, bytes: number) {
  if (now - budget.at >= 1000) { budget.at = now; budget.used = 0; }
  if (now - budget.bytesAt >= 60000) { budget.bytesAt = now; budget.bytes = 0; }
  if (bytes === 0) {
    if (budget.used >= REQUESTS_PER_SECOND) return false;
    budget.used += 1;
    return true;
  }
  if (budget.bytes + bytes > SERVED_BYTES_PER_PEER_MINUTE) return false;
  budget.bytes += bytes;
  return true;
}

/**
 * Whether a presence signal under this device's own key came from another
 * device. Windows are clock times; a window from before this session began
 * is this device's own signal from an earlier session, echoed back by a peer
 * after a reload, and says nothing about another device.
 */
export function presenceFromAnotherDevice(window: number, sessionStart: number, mine: Set<number>) {
  return window >= sessionStart && !mine.has(window);
}
/**
 * A block's timestamp is signed only when it is at most `aheadMs` ahead of this
 * device's clock and at most `behindMs` behind it.
 */
export function timestampAcceptable(timestamp: number, now: number, aheadMs: number, behindMs: number) {
  return timestamp <= now + aheadMs && timestamp >= now - behindMs;
}
/** Whether a deposited recipe is the one a content id names. */
export async function depositMatches(cid: string, recipe: Uint8Array) {
  try { return await recipeId(decodeRecipe(recipe)) === cid; } catch { return false; }
}
/**
 * Keep a deposit: at most three per object, one per sender, and within the
 * count and byte ceilings over all objects. The oldest objects give way first.
 */
export function keepDeposit(deposits: Map<string, Deposit[]>, cid: string, deposit: Deposit) {
  const out = new Map<string, Deposit[]>([...deposits].map(([id, list]) => [id, [...list]]));
  const list = (out.get(cid) ?? []).filter((item) => item.from !== deposit.from);
  list.push(deposit);
  out.delete(cid);
  out.set(cid, list.slice(-MAX_DEPOSITS_PER_OBJECT));
  const all = () => [...out].flatMap(([id, items]) => items.map((item) => ({ id, item })));
  const remove = (id: string, item: Deposit) => {
    const rest = out.get(id)!.filter((other) => other !== item);
    if (rest.length) out.set(id, rest); else out.delete(id);
  };
  // A sender over its share gives up its own oldest deposits, never another member's.
  for (let mine = all().filter(({ item }) => item.from === deposit.from); mine.length > MAX_DEPOSITS_PER_PEER; mine = mine.slice(1)) remove(mine[0].id, mine[0].item);
  const size = () => all().reduce((sum, { item }) => sum + item.pack.length + item.recipe.length, 0);
  const dropOldest = () => { const [first] = out.keys(); if (first === undefined || first === cid) return false; out.delete(first); return true; };
  while (out.size > MAX_DEPOSITS && dropOldest());
  while (size() > MAX_DEPOSIT_BYTES && dropOldest());
  return out;
}

const gossipItem = z.discriminatedUnion('k', [
  z.object({ k: z.literal('tx'), tx: signedTxSchema }).strict(),
  z.object({ k: z.literal('proposal'), block: blockSchema }).strict(),
  z.object({ k: z.literal('vote'), vote: voteSchema }).strict(),
  z.object({ k: z.literal('commit'), commit: commitSchema }).strict(),
  z.object({ k: z.literal('presence'), presence: presenceSchema }).strict(),
]);
type GossipItem = z.infer<typeof gossipItem>;
const hex64 = z.string().regex(/^[a-f0-9]{64}$/);
const b64Schema = (max: number) => z.string().regex(/^[A-Za-z0-9_-]*$/).max(max);
const wireSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('genesis?') }).strict(),
  z.object({ t: z.literal('genesis'), genesis: genesisSchema, height: z.number().int().nonnegative() }).strict(),
  z.object({ t: z.literal('gossip'), item: gossipItem }).strict(),
  z.object({ t: z.literal('commits?'), from: z.number().int().positive(), max: z.number().int().min(1).max(MAX_SYNC_COMMITS) }).strict(),
  z.object({ t: z.literal('commits'), from: z.number().int().positive(), commits: z.array(commitSchema).max(MAX_SYNC_COMMITS) }).strict(),
  z.object({ t: z.literal('recipe?'), cid: hex64 }).strict(),
  z.object({ t: z.literal('recipe'), cid: hex64, recipe: b64Schema(8192).nullable() }).strict(),
  z.object({ t: z.literal('shares?'), cid: hex64 }).strict(),
  z.object({ t: z.literal('shares'), cid: hex64, pack: b64Schema(MAX_PACK_CHARS).nullable() }).strict(),
  z.object({ t: z.literal('deposit'), cid: hex64, recipe: b64Schema(8192), pack: b64Schema(MAX_PACK_CHARS) }).strict(),
  z.object({ t: z.literal('stored'), cid: hex64 }).strict(),
  z.object({ t: z.literal('audit?'), cid: hex64, segment: z.number().int().nonnegative(), esi: z.number().int().min(0).max(254), nonce: z.string().regex(/^[a-f0-9]{16}$/) }).strict(),
  z.object({ t: z.literal('audit'), nonce: z.string().regex(/^[a-f0-9]{16}$/), data: b64Schema(2048).nullable() }).strict(),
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

/** Create a Garden on this device: it becomes the host and the first validator. */
/** The most rendezvous helpers one device uses at once. */
export const MAX_RENDEZVOUS = 4;
/**
 * Check a list of member-chosen rendezvous addresses (`peerjs://[host]/[path]?key=[key]`):
 * each must parse, duplicates are dropped, and at most MAX_RENDEZVOUS remain.
 */
export function rendezvousList(relays: string[]): string[] {
  const chosen: string[] = [];
  for (const relay of relays) {
    const value = relay.trim();
    let url: URL;
    try { url = new URL(value); } catch { throw new Error(`"${value}" is not a rendezvous address; use peerjs://[host]/[path]?key=[key].`); }
    if (url.protocol !== 'peerjs:' || !url.host) throw new Error(`"${value}" is not a rendezvous address; use peerjs://[host]/[path]?key=[key].`);
    if (!chosen.includes(value)) chosen.push(value);
  }
  if (chosen.length > MAX_RENDEZVOUS) throw new Error(`Use at most ${MAX_RENDEZVOUS} rendezvous helpers.`);
  return chosen;
}
export async function createGarden(name: string, options: { title?: string; approval?: boolean; limits?: Partial<ReturnType<typeof defaultLimits>>; relays?: string[] } = {}): Promise<GardenVault> {
  const hostName = validatorName(name);
  const title = (options.title ?? `${hostName}'s Garden`).trim().slice(0, 64);
  if (!isSafeLabel(title, 64)) throw new Error('Use a Garden name of up to 64 bytes without slashes or control characters.');
  const token = toHex(randomBytes(32));
  const nonce = toHex(randomBytes(8));
  const vault = await GardenVault.bind((publicKey) => deriveChainId(publicKey, nonce));
  try {
    const now = Date.now();
    const genesis = await makeGenesis({ title, host: vault.publicKey, hostName, createdAt: now, nonce, token, limits: { ...defaultLimits(options.approval ? 'host_approval' : 'direct'), ...options.limits } });
    const record: GardenRecord = { v: 3, chainId: genesis.chainId, genesisHash: await genesisHash(genesis), token, invite: null, peers: [genesis.host], relays: rendezvousList(options.relays ?? []), genesis, title: genesis.title, joinedAt: now, updatedAt: now, lastContact: now };
    await vault.saveGarden(record);
    return vault;
  } catch (error) { await vault.destroy(); throw error; }
}
/** Bind this device to the Garden an invitation opens. */
export async function joinGarden(invite: Invite): Promise<GardenVault> {
  const vault = await GardenVault.bind(async () => invite.chainId);
  const now = Date.now();
  const record: GardenRecord = { v: 3, chainId: invite.chainId, genesisHash: invite.genesis, token: invite.token, invite, peers: invite.peers, relays: invite.relays, genesis: null, title: '', joinedAt: now, updatedAt: now, lastContact: now };
  await vault.saveGarden(record);
  return vault;
}

type Job = {
  cid: string; purpose: 'hold' | 'read'; started: number; askedAt: number; asked: Set<Key>;
  leaves: Map<number, Uint8Array[]>; symbols: Map<number, Map<number, Uint8Array>>;
  waiters: { resolve: (content: Content) => void; reject: (error: Error) => void }[];
};
type Leaving = { txId: string | null; deadline: number; sealed: boolean; resolve: (finalized: boolean) => void };
type Audit = { peer: Key; cid: string; segment: number; esi: number; at: number };
type Pack = ReturnType<typeof unpackShares>;

export class GardenNode {
  readonly vault: GardenVault;
  record: GardenRecord;
  readonly me: Key;
  name: string;
  private ledger: Ledger | null = null;
  private mesh: Mesh | null = null;
  private key: CryptoKey;
  private proof = '';
  private contentKey: Uint8Array | null = null;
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
  private ended: 'left' | 'retired' | null = null;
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
  private refusal: string | null = null;
  private leaving: Leaving | null = null;
  // Content (B.U.D.).
  private recipes = new Map<string, Recipe>();
  private held = new Map<string, number>();
  private staged = new Set<string>();
  private stagedAcks = new Map<string, Set<Key>>();
  private finalAt = new Map<string, number>();
  private deposits = new Map<string, Deposit[]>();
  private requestBudget = new WeakMap<Link, RequestBudget>();
  private jobs = new Map<string, Job>();
  private balanced = new Set<string>();
  private wantRecipes = new Set<string>();
  private opened = new Map<string, Content | 'invalid'>();
  private openedBytes = 0;
  private reading = new Set<string>();
  private tiering = new Tiering();
  private audits = new Map<string, Audit>();
  private auditScore = new Map<Key, { passed: number; failed: number }>();
  private lastAudit = 0;
  private served = 0;
  private servedWindow = { at: 0, bytes: 0 };
  private usedBytes = 0;
  private quotaBytes = 0;

  constructor(vault: GardenVault, record: GardenRecord, name: string) {
    this.vault = vault; this.record = record; this.me = vault.publicKey; this.key = vault.privateKey; this.name = validatorName(name);
    this.current = this.view();
  }
  get isHost() { return this.record.genesis?.host === this.me; }
  get snapshot() { return this.current; }
  get state(): State | null { return this.ledger?.state ?? null; }
  get hasEnded() { return this.ended; }
  get canPublish() {
    const state = this.state;
    return Boolean(state && this.hasLease && !this.stopped && !this.blocked && !this.leaving && state.status === 'Active' && isActive(state, this.me));
  }
  get canManage() { return Boolean(this.isHost && this.hasLease && !this.stopped && !this.blocked && this.state?.status === 'Active'); }
  get canInvite() { const status = this.state?.validators[this.me]?.status; return Boolean(this.state && status && status !== 'Waiting' && this.state.status !== 'Retired'); }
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
      const saved = await this.vault.garden();
      if (saved) this.record = saved;
      if (navigator.locks) {
        const acquired = await new Promise<boolean>((resolve) => {
          void navigator.locks.request('budlum-garden', { ifAvailable: true }, async (lock) => {
            if (!lock) { resolve(false); return; }
            await new Promise<void>((release) => { this.releaseLock = release; resolve(true); });
          });
        });
        if (!acquired) { this.blocked = 'Garden is already open in another tab. Close that tab first.'; this.publishView(true); return; }
      }
      if (this.stopped) { this.releaseLock?.(); return; }
      this.hasLease = true;
      this.proof = await signJoin(this.record.token, this.record.chainId, this.me);
      this.contentKey = await gardenContentKey(unhex(this.record.token), unhex(this.record.genesisHash));
      if (this.record.genesis) await this.loadLedger(this.record.genesis);
      await this.loadContent();
      if (this.stopped) return;
      this.mesh = new Mesh({
        chainId: this.record.chainId, me: this.me, privateKey: this.key, inviteKey: (await inviteKeyPair(this.record.token)).publicKey, proof: this.proof, relays: this.record.relays,
        events: {
          ready: (link) => { void this.run(() => this.onReady(link)); },
          message: (link, message) => { void this.run(() => this.onMessage(link, message)).catch((error) => debug('message failed', (error as Error)?.stack)); },
          closed: () => { this.touch(); },
          broker: (state) => {
            this.rendezvous = state;
            // An address still held by the rendezvous (a page that was just reloaded) is not
            // another device: the validator key cannot leave this browser. Presence decides that.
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
    const commits = await this.vault.commits();
    const saved = await this.vault.snapshot();
    this.ledger = await Ledger.load(genesis, commits, saved?.state ?? null);
    this.myNextNonce = nextNonce(this.ledger.state, this.me);
    this.heightStarted = Date.now();
    for (const signed of await this.vault.pool()) if (this.admitTx(signed)) this.markSeen('tx:' + await txId(signed.tx));
    this.myNextNonce = Math.max(this.myNextNonce, ...[...this.mempool.values()].filter((tx) => tx.tx.sender === this.me).map((tx) => tx.tx.nonce + 1));
    if (this.isHost) this.synced = this.ledger.state.validators[this.me] !== undefined;
    this.touch();
  }
  /** Read what this device keeps, and check every symbol it holds against its committed leaf. */
  private async loadContent() {
    for (const key of await this.vault.keys('recipe/')) {
      const bytes = await this.vault.readBytes(key);
      if (!bytes) continue;
      try { const recipe = decodeRecipe(bytes); if (await recipeId(recipe) === key.slice(7)) this.recipes.set(key.slice(7), recipe); } catch { /* A damaged recipe is fetched again. */ }
    }
    for (const key of await this.vault.keys('share/')) {
      const cid = key.slice(6);
      const pack = await this.readPack(key);
      if (!pack) continue;
      const checked = await this.checkedPack(cid, pack);
      const total = checked.reduce((sum, segment) => sum + segment.symbols.size, 0);
      if (total !== pack.reduce((sum, segment) => sum + segment.symbols.size, 0)) await this.vault.writeBytes(key, packShares(checked));
      this.held.set(cid, total);
    }
    for (const key of await this.vault.keys('staging/')) this.staged.add(key.slice(8));
    await this.refreshUsage();
  }
  private async refreshUsage() {
    this.usedBytes = await this.vault.usage();
    this.quotaBytes = await this.vault.quota();
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true; this.hasLease = false;
    if (this.ticker) clearInterval(this.ticker);
    this.mesh?.stop(); this.mesh = null;
    for (const job of this.jobs.values()) for (const waiter of job.waiters) waiter.reject(new Error('This Garden session has closed.'));
    this.jobs.clear(); this.listeners.clear();
    this.leaving?.resolve(false); this.leaving = null;
    this.releaseLock?.(); this.releaseLock = null;
    this.contentKey?.fill(0);
  }
  retry() {
    this.error = null;
    if (!this.hasLease && !this.stopped) { this.blocked = null; void this.start().catch(() => this.fail('This Garden could not be opened.')); }
    this.dials.clear(); this.lastDial = 0;
    this.publishView(true);
  }
  /** The device moved between networks or came back online. */
  networkChanged() {
    this.mesh?.networkChanged();
    this.dials.clear(); this.lastDial = 0;
    this.touch();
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
  private send(link: Link, message: Wire) { return this.mesh?.send(link, message) ?? Promise.resolve(false); }
  private gossip(item: GossipItem, except: Link | null) {
    if (!this.mesh) return;
    for (const link of this.mesh.ready()) {
      if (link === except || link.key === except?.key || !this.mayRead(link.key)) continue;
      void this.send(link, { t: 'gossip', item });
    }
  }
  private get metered() {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } }).connection;
    return Boolean(connection?.saveData || connection?.type === 'cellular');
  }

  private async onReady(link: Link) {
    this.dials.delete(link.key);
    if (this.record.lastContact < Date.now() - 60000) { this.record = { ...this.record, lastContact: Date.now() }; await this.vault.saveGarden(this.record); }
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
    if (REQUESTS.has(message.t) && !this.allowRequest(link)) return;
    debug('in', message.t, link.key.slice(0, 6), message.t === 'gossip' ? message.item.k : '');
    switch (message.t) {
      case 'genesis?':
        if (this.record.genesis) await this.send(link, { t: 'genesis', genesis: this.record.genesis, height: state?.height ?? 0 });
        return;
      case 'genesis': {
        if (this.ledger) return;
        try { await inviteAccepts({ chainId: this.record.chainId, genesis: this.record.genesisHash, token: this.record.token }, message.genesis); }
        catch { if (!link.closed) this.mesh?.close(link); return; }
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
      case 'recipe?': {
        const recipe = this.recipes.get(message.cid);
        await this.send(link, { t: 'recipe', cid: message.cid, recipe: recipe && this.mayRead(link.key) ? b64(encodeRecipe(recipe)) : null });
        return;
      }
      case 'recipe': {
        if (!message.recipe || this.recipes.has(message.cid) || !this.wantRecipes.has(message.cid)) return;
        await this.acceptRecipe(message.cid, unb64(message.recipe, 8192));
        return;
      }
      case 'shares?': await this.serveShares(link, message.cid); return;
      case 'shares': await this.onShares(link, message.cid, message.pack); return;
      case 'deposit': await this.onDeposit(link, message.cid, message.recipe, message.pack); return;
      case 'stored': {
        if (!this.staged.has(message.cid) || !this.seated(link.key)) return;
        const acks = this.stagedAcks.get(message.cid) ?? new Set<Key>();
        acks.add(link.key); this.stagedAcks.set(message.cid, acks);
        return;
      }
      case 'audit?': await this.answerAudit(link, message); return;
      case 'audit': await this.onAudit(link, message.nonce, message.data); return;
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
          if (presenceFromAnotherDevice(signal.window, this.started, this.myWindows) && await verifyPresence(signal, state.genesis.chainId)) {
            this.blocked = 'This Garden is active on another device. Close it there before continuing here.';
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
  /** Why a sender may not keep this transaction pending, or null when it may. */
  private async poolProblem(tx: SignedTx): Promise<string | null> {
    const state = this.state!;
    const kind = tx.tx.kind;
    switch (kind.type) {
      case 'join': {
        if (state.validators[tx.tx.sender]) return 'already recorded';
        if (tx.tx.nonce !== nextNonce(state, tx.tx.sender)) return 'stale nonce';
        if (kind.protocol !== state.genesis.protocol) return `this device speaks Garden protocol ${kind.protocol}, this Garden speaks ${state.genesis.protocol}`;
        const max = state.genesis.limits.maxValidators;
        const room = state.genesis.limits.admission === 'direct' ? hasRoom(state) : waitingCount(state) < max;
        if (!room) return `this Garden is full: it holds at most ${max} validators`;
        if ([...this.mempool.values()].filter((queued) => queued.tx.kind.type === 'join').length >= max) return 'too many people are joining at once';
        if (!await verifyJoin(state.genesis, tx.tx.sender, kind.inviteSignature)) return 'the join is not signed by the invitation';
        return ticketProblem(state, kind.ticket, Date.now());
      }
      case 'leave': case 'resume': { const status = state.validators[tx.tx.sender]?.status; return status !== undefined && status !== 'Waiting' ? null : 'not a validator'; }
      case 'publish': return isActive(state, tx.tx.sender) ? null : 'not an active validator';
      case 'admit': return tx.tx.sender === state.genesis.host ? null : 'only the host admits';
      case 'suspend': return 'absence reports are written by the leader';
    }
  }
  private async canAdmitTx(tx: SignedTx) {
    const state = this.state;
    if (!state || JSON.stringify(tx).length > MAX_TX_BYTES) return false;
    try { checkTxShape(state, tx); } catch { return false; }
    if (await this.poolProblem(tx)) return false;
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
  private async savePool() { await this.vault.write('pool', this.ownPending()); }
  private async submit(kind: TxKind) {
    const state = this.state!;
    const signed = await signTx({ chainId: state.genesis.chainId, sender: this.me, nonce: this.myNextNonce, kind }, this.key, this.me);
    const id = await txId(signed.tx);
    this.markSeen('tx:' + id);
    if (!await this.canAdmitTx(signed)) {
      const problem = await this.poolProblem(signed);
      throw new Error(problem ? problem[0].toUpperCase() + problem.slice(1) + '.' : 'This device has too many messages waiting. Try again shortly.');
    }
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
    // A block is signed only while its clock is near this device's: an old timestamp would
    // let a leader admit an invitation that has already expired.
    if (!timestampAcceptable(block.header.timestamp, Date.now(), MAX_TIMESTAMP_AHEAD_MS, MAX_TIMESTAMP_BEHIND_MS)) return;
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
    const before = active(ledger.state).join();
    try { await ledger.append(commit); } catch (error) { debug('commit refused', commit.block.header.height, (error as Error).message); return false; }
    const hash = await headerHash(commit.block.header);
    this.markSeen('commit:' + hash);
    const state = ledger.state;
    const records: { key: string; value: unknown }[] = [{ key: commitKey(state.genesis.chainId, state.height).slice(state.genesis.chainId.length + 1), value: commit }];
    if (state.height % SNAPSHOT_EVERY === 0) records.push({ key: 'state', value: { state } });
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
      if (kind.type === 'publish') { this.finalAt.set(kind.contentId, Date.now()); this.balanced.delete(kind.contentId); }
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
    if (before !== active(state).join()) {
      // The validator set changed: the placement of every object changes with it.
      count('repairTrigger');
      this.balanced.clear();
    }
    if (poolChanged) await this.savePool();
    if (spread) this.gossip({ k: 'commit', commit }, from);
    if (this.leaving?.txId && ledger.locate(this.leaving.txId) && !this.leaving.sealed) {
      this.leaving.sealed = true;
      this.leaving.deadline = Date.now() + Math.max(1500, this.limits().roundMs);
    }
    if (state.status === 'Retired' && !this.leaving) await this.end('retired');
    this.touch();
    return true;
  }

  // Content: recipes.
  private async acceptRecipe(cid: string, bytes: Uint8Array) {
    try {
      const recipe = decodeRecipe(bytes);
      if (await recipeId(recipe) !== cid || !holdsContent(this.state!, cid) || recipe.spaceExtra !== this.state!.genesis.placement.spaceExtra) return false;
      const size = publications(this.state!, cid)[0]?.size;
      if (size !== recipe.length) return false;
      await this.vault.writeBytes('recipe/' + cid, bytes);
      this.recipes.set(cid, recipe); this.wantRecipes.delete(cid);
      count('recipe');
      this.touch();
      return true;
    } catch { return false; }
  }

  // Content: what this validator holds.
  private async readPack(key: string): Promise<Pack | null> {
    const bytes = await this.vault.readBytes(key);
    if (!bytes) return null;
    try { return unpackShares(bytes, SYMBOL_SIZE); } catch { return null; }
  }
  /** Keep only the leaves that match the recipe and the symbols that match their leaves. */
  private async checkedPack(cid: string, pack: Pack): Promise<Pack> {
    const recipe = this.recipes.get(cid);
    if (!recipe) return pack;
    const shapes = shapesOf(recipe);
    const out: Pack = [];
    for (const segment of pack) {
      const shape = shapes[segment.index];
      if (!shape || !await leavesMatch(recipe, shape, segment.leaves)) continue;
      const symbols = new Map<number, Uint8Array>();
      for (const [esi, data] of segment.symbols) if (await symbolMatches(shape, segment.leaves, esi, data)) symbols.set(esi, data);
      out.push({ index: segment.index, leaves: segment.leaves, symbols });
    }
    return out;
  }
  /** The symbols the placement gives this validator, per segment. */
  private async assignment(cid: string, recipe: Recipe) {
    const state = this.state!;
    const holders = await rankHolders(cid, active(state));
    const rank = holders.indexOf(this.me);
    return shapesOf(recipe).map((shape) => ({ shape, esis: rank < 0 ? [] : assigned(shape, rank, holders.length) }));
  }
  /** Make sure this validator holds exactly its share of `cid`; start a repair when it does not. */
  private async balance(cid: string) {
    const state = this.state!;
    const recipe = this.recipes.get(cid);
    if (!recipe) { this.wantRecipes.add(cid); return; }
    if (!isActive(state, this.me)) { this.balanced.add(cid); return; }
    const wanted = await this.assignment(cid, recipe);
    const pack = await this.readPack('share/' + cid) ?? [];
    const have = new Map(pack.map((segment) => [segment.index, segment]));
    const complete = wanted.every(({ shape, esis }) => esis.every((esi) => have.get(shape.index)?.symbols.has(esi)));
    if (complete) {
      const trimmed: Pack = wanted.map(({ shape, esis }) => {
        const segment = have.get(shape.index)!;
        return { index: shape.index, leaves: segment.leaves, symbols: new Map(esis.map((esi) => [esi, segment.symbols.get(esi)!])) };
      });
      const total = trimmed.reduce((sum, segment) => sum + segment.symbols.size, 0);
      if (total !== (this.held.get(cid) ?? 0)) { await this.vault.writeBytes('share/' + cid, packShares(trimmed)); this.held.set(cid, total); await this.refreshUsage(); }
      this.balanced.add(cid);
      this.acknowledge(cid, state);
      return;
    }
    if (!this.jobs.has(cid) && this.jobs.size < (this.metered ? 1 : MAX_JOBS)) await this.startJob(cid, 'hold');
  }
  private acknowledge(cid: string, state: State) {
    const author = publications(state, cid)[0]?.author;
    const link = author && author !== this.me ? this.mesh?.linkTo(author) : null;
    if (link) void this.send(link, { t: 'stored', cid });
  }

  // Content: collecting symbols, for a repair or a read.
  private async startJob(cid: string, purpose: Job['purpose'], waiter?: Job['waiters'][number]) {
    let job = this.jobs.get(cid);
    if (!job) {
      job = { cid, purpose, started: Date.now(), askedAt: 0, asked: new Set(), leaves: new Map(), symbols: new Map(), waiters: [] };
      this.jobs.set(cid, job);
      // What this device already has: its own share, its staging copy, a deposit.
      for (const key of ['share/' + cid, 'staging/' + cid]) { const pack = await this.readPack(key); if (pack) await this.collect(job, pack); }
      for (const deposit of this.deposits.get(cid) ?? []) { try { await this.collect(job, unpackShares(deposit.pack, SYMBOL_SIZE)); } catch { /* A broken deposit is ignored. */ } }
      this.touch();
    } else if (purpose === 'hold') job.purpose = 'hold';
    if (waiter) job.waiters.push(waiter);
    if (!await this.finishJob(job)) await this.askForShares(job);
  }
  private async collect(job: Job, pack: Pack) {
    const recipe = this.recipes.get(job.cid);
    if (!recipe) return;
    const shapes = shapesOf(recipe);
    for (const segment of pack) {
      const shape = shapes[segment.index];
      if (!shape) continue;
      let leaves = job.leaves.get(shape.index);
      if (!leaves) {
        if (!await leavesMatch(recipe, shape, segment.leaves)) continue;
        leaves = segment.leaves; job.leaves.set(shape.index, leaves);
      }
      const symbols = job.symbols.get(shape.index) ?? new Map<number, Uint8Array>();
      for (const [esi, data] of segment.symbols) {
        if (symbols.size >= shape.k && job.purpose === 'read') break;
        if (!symbols.has(esi) && await symbolMatches(shape, leaves, esi, data)) symbols.set(esi, data);
      }
      job.symbols.set(shape.index, symbols);
    }
  }
  private jobReady(job: Job, recipe: Recipe) { return shapesOf(recipe).every((shape) => (job.symbols.get(shape.index)?.size ?? 0) >= shape.k && job.leaves.has(shape.index)); }
  private async askForShares(job: Job) {
    const mesh = this.mesh, state = this.state;
    if (!mesh || !state) return;
    const now = Date.now();
    if (now - job.askedAt < JOB_RETRY_MS && job.asked.size) return;
    if (now - job.askedAt >= JOB_RETRY_MS) job.asked.clear();
    const links = mesh.ready().filter((link) => this.seated(link.key) && !job.asked.has(link.key));
    const holders = new Set(active(state));
    links.sort((a, b) => Number(holders.has(b.key)) - Number(holders.has(a.key)));
    for (const link of links.slice(0, JOB_FANOUT)) { job.asked.add(link.key); await this.send(link, { t: 'shares?', cid: job.cid }); }
    job.askedAt = now;
  }
  private async onShares(link: Link, cid: string, encoded: string | null) {
    const job = this.jobs.get(cid);
    if (!job || !job.asked.has(link.key) || !encoded) return;
    let pack: Pack;
    try { pack = unpackShares(unb64(encoded, 16 * 1024 * 1024), SYMBOL_SIZE); } catch { return; }
    await this.collect(job, pack);
    await this.finishJob(job);
  }
  /** Rebuild what a job collected: store this validator's share, or open the content. */
  private async finishJob(job: Job) {
    const recipe = this.recipes.get(job.cid);
    const state = this.state;
    if (!recipe || !state || !this.jobReady(job, recipe)) return false;
    const segments = shapesOf(recipe).map((shape) => ({ shape, bytes: rebuildSegment(shape, job.symbols.get(shape.index)!) }));
    if (job.purpose === 'hold' && isActive(state, this.me)) {
      const wanted = await this.assignment(job.cid, recipe);
      const pack: Pack = [];
      for (const { shape, esis } of wanted) {
        const bytes = segments[shape.index].bytes;
        const leaves = job.leaves.get(shape.index)!;
        const sources = sourcesFromBytes(bytes, shape);
        const symbols = new Map<number, Uint8Array>();
        const all = spaceSymbols(sources, Math.max(...esis, 0) + 1);
        for (const esi of esis) {
          // A rebuilt symbol is kept only when it is the committed one.
          if (!await symbolMatches(shape, leaves, esi, all[esi])) throw new Error('a rebuilt symbol does not match its commitment');
          symbols.set(esi, all[esi]);
        }
        pack.push({ index: shape.index, leaves, symbols });
      }
      const total = pack.reduce((sum, segment) => sum + segment.symbols.size, 0);
      await this.vault.writeBytes('share/' + job.cid, packShares(pack));
      this.held.set(job.cid, total);
      this.balanced.add(job.cid);
      this.acknowledge(job.cid, state);
      await this.refreshUsage();
    }
    this.jobs.delete(job.cid);
    this.deposits.delete(job.cid);
    const object = new Uint8Array(recipe.length);
    for (const { shape, bytes } of segments) object.set(bytes, shape.offset);
    await this.openContent(job.cid, object, job.waiters);
    this.touch();
    return true;
  }
  private async openContent(cid: string, object: Uint8Array, waiters: Job['waiters']) {
    const kind = publications(this.state!, cid)[0]?.kind ?? this.ownPublish(cid)?.kind;
    let content: Content | 'invalid' = 'invalid';
    try { if (kind) content = decodeContent(await openObject(object, this.contentKey!, MAX_PLAIN_BYTES), kind); } catch { content = 'invalid'; }
    this.keepOpened(cid, content);
    for (const waiter of waiters) content === 'invalid' ? waiter.reject(new Error('This content does not open with this Garden\'s key.')) : waiter.resolve(content);
  }
  private ownPublish(cid: string) {
    for (const tx of this.ownPending()) if (tx.tx.kind.type === 'publish' && tx.tx.kind.contentId === cid) return tx.tx.kind;
    return null;
  }
  private keepOpened(cid: string, content: Content | 'invalid') {
    const size = (value: Content | 'invalid') => value !== 'invalid' && value.kind === 'image' ? value.image.length : 256;
    const previous = this.opened.get(cid);
    if (previous) this.openedBytes -= size(previous);
    this.opened.delete(cid); this.opened.set(cid, content); this.openedBytes += size(content);
    // The Living Threshold decides what stays decoded: cold images go first.
    for (const [id, value] of [...this.opened]) {
      if (this.openedBytes <= OPENED_BUDGET) break;
      if (id === cid || value === 'invalid' || value.kind !== 'image' || this.tiering.tier(id) === 'hot') continue;
      this.opened.delete(id); this.openedBytes -= size(value);
    }
  }
  private async serveShares(link: Link, cid: string) {
    if (!this.state || !this.mayRead(link.key) || !this.seated(link.key)) { await this.send(link, { t: 'shares', cid, pack: null }); return; }
    // At most k symbols of a segment go out in one answer: enough to rebuild it, and always within one message.
    const recipe = this.recipes.get(cid);
    const shapes = recipe ? shapesOf(recipe) : [];
    const merged = new Map<number, Pack[number]>();
    for (const key of ['share/' + cid, 'staging/' + cid]) {
      for (const segment of await this.readPack(key) ?? []) {
        const k = shapes[segment.index]?.k ?? 0;
        const into = merged.get(segment.index) ?? { index: segment.index, leaves: segment.leaves, symbols: new Map<number, Uint8Array>() };
        merged.set(segment.index, into);
        for (const [esi, data] of segment.symbols) if (into.symbols.size < k) into.symbols.set(esi, data);
      }
    }
    const pack = [...merged.values()];
    const symbols = pack.reduce((sum, segment) => sum + segment.symbols.size, 0);
    if (!symbols) { await this.send(link, { t: 'shares', cid, pack: null }); return; }
    if (this.metered) {
      const now = Date.now();
      if (now - this.servedWindow.at > 60000) this.servedWindow = { at: now, bytes: 0 };
      if (this.servedWindow.bytes + symbols * SYMBOL_SIZE > METERED_SERVE_BYTES_PER_MINUTE) { await this.send(link, { t: 'shares', cid, pack: null }); return; }
      this.servedWindow.bytes += symbols * SYMBOL_SIZE;
    }
    if (!this.allowRequest(link, symbols * SYMBOL_SIZE)) { await this.send(link, { t: 'shares', cid, pack: null }); return; }
    if (await this.send(link, { t: 'shares', cid, pack: b64(packShares(pack)) })) { this.served += symbols; this.touch(); }
  }
  private async onDeposit(link: Link, cid: string, recipe: string, pack: string) {
    if (!this.state || !this.seated(link.key) || this.recipes.has(cid) && this.held.has(cid)) return;
    let recipeBytes: Uint8Array, packBytes: Uint8Array;
    try { recipeBytes = unb64(recipe, 8192); packBytes = unb64(pack, 16 * 1024 * 1024); } catch { return; }
    if (packBytes.length > MAX_DEPOSIT_BYTES / 4) return;
    // A deposit is kept only when its recipe is the one the content id commits to, so a
    // member cannot push out the author's deposit with a recipe of its own.
    if (!await depositMatches(cid, recipeBytes)) return;
    this.deposits = keepDeposit(this.deposits, cid, { recipe: recipeBytes, pack: packBytes, from: link.key });
    if (holdsContent(this.state, cid)) { await this.acceptRecipe(cid, recipeBytes); this.balanced.delete(cid); }
  }
  /**
   * Counts a request from a peer (bytes 0) or the symbol bytes about to be served to it,
   * and says whether that stays within its budget.
   */
  private allowRequest(link: Link, bytes = 0) {
    const budget = this.requestBudget.get(link) ?? newBudget(Date.now());
    const allowed = spendBudget(budget, Date.now(), bytes);
    this.requestBudget.set(link, budget);
    return allowed;
  }

  // Content: audits. Every validator asks the others for symbols they should hold and checks them.
  private async startAudit() {
    const state = this.state, mesh = this.mesh;
    if (!state || !mesh || !isActive(state, this.me)) return;
    const candidates = [...this.held.keys()].filter((cid) => this.recipes.has(cid) && holdsContent(state, cid));
    const peers = mesh.ready().filter((link) => isActive(state, link.key));
    if (!candidates.length || !peers.length) return;
    const cid = candidates[Math.floor(Math.random() * candidates.length)];
    const link = peers[Math.floor(Math.random() * peers.length)];
    const recipe = this.recipes.get(cid)!;
    const holders = await rankHolders(cid, active(state));
    const rank = holders.indexOf(link.key);
    const pack = await this.readPack('share/' + cid);
    if (rank < 0 || !pack?.length) return;
    const segment = pack[Math.floor(Math.random() * pack.length)];
    const shape = shapesOf(recipe)[segment.index];
    const esis = assigned(shape, rank, holders.length);
    if (!esis.length) return;
    const nonce = toHex(randomBytes(8));
    this.audits.set(nonce, { peer: link.key, cid, segment: shape.index, esi: esis[Math.floor(Math.random() * esis.length)], at: Date.now() });
    const audit = this.audits.get(nonce)!;
    await this.send(link, { t: 'audit?', cid, segment: audit.segment, esi: audit.esi, nonce });
  }
  private async answerAudit(link: Link, message: Extract<Wire, { t: 'audit?' }>) {
    if (!this.state || !this.seated(link.key)) return;
    const pack = await this.readPack('share/' + message.cid);
    const data = pack?.find((segment) => segment.index === message.segment)?.symbols.get(message.esi) ?? null;
    if (await this.send(link, { t: 'audit', nonce: message.nonce, data: data ? b64(data) : null }) && data) { this.served += 1; this.touch(); }
  }
  private async onAudit(link: Link, nonce: string, data: string | null) {
    const audit = this.audits.get(nonce);
    if (!audit || audit.peer !== link.key) return;
    this.audits.delete(nonce);
    const recipe = this.recipes.get(audit.cid);
    const pack = await this.readPack('share/' + audit.cid);
    const leaves = pack?.find((segment) => segment.index === audit.segment)?.leaves;
    if (!recipe || !leaves) return;
    let passed = false;
    try { passed = Boolean(data) && await symbolMatches(shapesOf(recipe)[audit.segment], leaves, audit.esi, unb64(data!, 2048)); } catch { passed = false; }
    const score = this.auditScore.get(link.key) ?? { passed: 0, failed: 0 };
    if (passed) score.passed++; else score.failed++;
    this.auditScore.set(link.key, score);
    // A holder that cannot show what it should hold is repaired by itself once its set is checked again.
    this.touch();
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
      if (this.myWindows.size > 4096) this.myWindows.delete(this.myWindows.values().next().value!);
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
      if (state) await this.contentWork(state);
    }
    if (now - this.lastDial >= Math.max(roundMs, 1000)) await this.dialKnown();
    if (state && !this.blocked) {
      await this.ensureMembership();
      await this.renewDeparture();
      await this.tryPropose();
      for (const hash of [...this.proposals.keys()]) await this.consider(hash);
      if (now - this.lastAudit >= AUDIT_EVERY_MS) { this.lastAudit = now; await this.startAudit(); }
    }
    for (const [nonce, audit] of this.audits) if (now - audit.at > AUDIT_TIMEOUT_MS) this.audits.delete(nonce);
    if (this.leaving && now >= this.leaving.deadline) await this.finishLeave();
    this.publishView();
  }
  /** Recipes, shares, repairs, staging and the texts the feed shows. */
  private async contentWork(state: State) {
    const mesh = this.mesh!;
    const links = mesh.ready().filter((link) => this.seated(link.key));
    for (const cid of [...this.wantRecipes].slice(0, 8)) {
      const deposit = this.deposits.get(cid)?.[0];
      if (deposit && await this.acceptRecipe(cid, deposit.recipe)) continue;
      for (const link of links.slice(0, 2)) await this.send(link, { t: 'recipe?', cid });
    }
    let started = 0;
    for (const cid of contentIds(state)) {
      if (this.balanced.has(cid) || this.jobs.has(cid)) continue;
      await this.balance(cid);
      if (++started >= 8) break;
    }
    for (const job of [...this.jobs.values()]) if (!await this.finishJob(job)) await this.askForShares(job);
    // The staging copy goes once every holder confirmed, or after a grace with no one left to confirm.
    for (const cid of [...this.staged]) {
      if (!holdsContent(state, cid)) continue;
      const others = active(state).filter((key) => key !== this.me);
      const acks = this.stagedAcks.get(cid) ?? new Set<Key>();
      const finalAt = this.finalAt.get(cid) ?? Date.now();
      if (!this.finalAt.has(cid)) this.finalAt.set(cid, finalAt);
      if (others.length && (others.every((key) => acks.has(key)) || Date.now() - finalAt > STAGING_GRACE_MS && acks.size >= others.length - Math.floor(others.length / 3))) {
        await this.vault.remove(['staging/' + cid]);
        this.staged.delete(cid); this.stagedAcks.delete(cid);
        await this.refreshUsage();
      }
    }
    // Texts are shown in the feed, so they are read as soon as they are known.
    let reads = 0;
    for (const object of Object.values(state.objects)) {
      if (object.kind === 'image' || this.opened.has(object.contentId) || this.reading.has(object.contentId) || !this.recipes.has(object.contentId)) continue;
      if (reads++ >= 4) break;
      this.reading.add(object.contentId);
      void this.content(object.contentId).catch(() => {}).finally(() => this.reading.delete(object.contentId));
    }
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
    if (record?.status === 'Active' || record?.status === 'Waiting') { this.refusal = null; return; }
    let kind: TxKind;
    if (!record) {
      if (this.turnedAway || this.observedStatus() !== 'Active') return;
      if (state.genesis.limits.admission === 'direct' ? !this.synced : this.remoteAdmission !== 'pending') return;
      if (this.remoteAdmission === 'waiting' || !this.record.invite) return;
      kind = { type: 'join', name: this.name, protocol: GARDEN_PROTOCOL, inviteSignature: this.proof, ticket: ticketOf(this.record.invite) };
    } else {
      if (!this.synced && !this.isHost) return;
      if (state.status === 'Frozen' && !this.isHost) return;
      kind = { type: 'resume' };
    }
    if (this.ownPending().some((tx) => tx.tx.kind.type === 'join' || tx.tx.kind.type === 'resume')) return;
    this.myNextNonce = nextNonce(state, this.me);
    for (const [slot, tx] of this.mempool) if (tx.tx.sender === this.me) this.mempool.delete(slot);
    debug('membership', kind.type);
    try { await this.submit(kind); this.refusal = null; }
    catch (error) {
      // The joiner sees why it cannot enter: a full Garden, an expired or used-up invitation, another protocol.
      this.refusal = (error as Error).message;
      this.touch();
    }
  }
  /** Propose a block when this node leads the current round. */
  private async tryPropose() {
    const state = this.state!;
    if (state.status === 'Retired' || this.hostVoted) return;
    if (!this.isHost && !this.hostPresent()) return;
    const host = state.genesis.host;
    // A validator whose presence stopped is absent; the leader reports it even when nothing else is pending.
    const absent = active(state).filter((key) => key !== host && key !== this.me && this.silentFor(key, state.genesis.limits.suspendAfterMs));
    if (!this.mempool.size && !absent.length) return;
    const round = this.localRound();
    if (leader(state, round) !== this.me || this.proposedRounds.has(round)) return;
    const sorted = [...this.mempool.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, tx]) => tx);
    const pool = [...sorted.filter((tx) => tx.tx.sender === host), ...sorted.filter((tx) => tx.tx.sender !== host)];
    const time = blockTime(state, Date.now());
    const { txs, dead } = await assemble(state, pool, this.me, absent, async (tx) => { try { return await signTx(tx, this.key, this.me); } catch { return null; } }, time);
    if (dead.length) {
      let own = false;
      for (const [slot, tx] of this.mempool) if (dead.includes(await txId(tx.tx))) { this.mempool.delete(slot); own ||= tx.tx.sender === this.me; }
      if (own) { this.myNextNonce = nextNonce(state, this.me) + this.ownPending().length; await this.savePool(); }
    }
    if (!txs.length) { if (!this.mempool.size) this.pendingSince = null; return; }
    let built;
    try { built = await buildHeader(state, txs, this.me, round, time); } catch (error) { debug('propose failed', (error as Error).message); return; }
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
  /**
   * Share a message, a post or an image. The content is sealed, coded and
   * committed on this device; every active validator receives its share
   * before the chain names the content id.
   */
  async publish(kind: ContentKind, text: string, file?: File, replyTo: string | null = null) {
    // Coding a photo takes a moment; it runs before the node's queue so consensus keeps going.
    let content: Content;
    if (kind === 'image') {
      if (!file || file.size === 0 || file.size > MAX_IMAGE_BYTES) throw new Error('Choose an image smaller than 4 MB.');
      const image = new Uint8Array(await file.arrayBuffer());
      content = { kind: 'image', mime: await validateImage(image), caption: text.trim(), replyTo, image };
    } else content = { kind, text, replyTo };
    const plain = encodeContent(content);
    if (!this.contentKey || !this.state) throw new Error('Open this Garden before sharing.');
    const object = await sealObject(plain, this.contentKey);
    const encoded = await encodeObject(object, this.state.genesis.placement.spaceExtra);
    return this.run(async () => {
      if (!this.canPublish) throw new Error(this.state && !isActive(this.state, this.me) ? 'You can share once you are an active member of this Garden.' : 'Open this Garden in its active session before sending.');
      const state = this.state!;
      const txKind: TxKind = { type: 'publish', kind, contentId: encoded.id, size: object.length };
      const probe = await signTx({ chainId: state.genesis.chainId, sender: this.me, nonce: nextNonce(state, this.me), kind: txKind }, this.key, this.me);
      await checkTx(state, probe, Date.now());
      if (this.ownPublish(encoded.id)) throw new Error('This content is already waiting to be shared.');
      const recipeBytes = encodeRecipe(encoded.recipe);
      // The staging copy: every source symbol and every leaf, until the holders confirm.
      const staging = packShares(encoded.segments.map((segment) => ({ index: segment.shape.index, leaves: segment.leaves, symbols: new Map(segment.symbols.slice(0, segment.shape.k).map((data, esi) => [esi, data])) })));
      const holders = await rankHolders(encoded.id, active(state));
      const shareOf = (rank: number) => packShares(encoded.segments.map((segment) => ({ index: segment.shape.index, leaves: segment.leaves, symbols: new Map(assigned(segment.shape, rank, holders.length).map((esi) => [esi, segment.symbols[esi]])) })));
      const mine = holders.indexOf(this.me);
      const records = [{ key: 'recipe/' + encoded.id, bytes: recipeBytes }, { key: 'staging/' + encoded.id, bytes: staging }];
      if (mine >= 0) records.push({ key: 'share/' + encoded.id, bytes: shareOf(mine) });
      await this.vault.writeMany(records, [], true);
      this.recipes.set(encoded.id, encoded.recipe);
      this.staged.add(encoded.id);
      if (mine >= 0) this.held.set(encoded.id, encoded.segments.reduce((sum, segment) => sum + assigned(segment.shape, mine, holders.length).length, 0));
      await this.refreshUsage();
      this.keepOpened(encoded.id, content);
      // Hand every other validator its share before the chain names the content.
      for (const link of this.mesh?.ready() || []) {
        const rank = holders.indexOf(link.key);
        if (rank >= 0) void this.send(link, { t: 'deposit', cid: encoded.id, recipe: b64(recipeBytes), pack: b64(shareOf(rank)) });
      }
      await this.submit(txKind);
      if (!this.hostPresent()) this.notice = 'Saved on this device. It is finalized when the host is back.';
      this.publishView(true);
      return encoded.id;
    });
  }
  /** Open shared content on this device, from the symbols the validators hold. */
  async content(cid: string): Promise<Content> {
    const pending = await this.run(async () => {
      const state = this.state;
      if (!state || !holdsContent(state, cid) && !this.ownPublish(cid)) throw new Error('This content is not published in the Garden.');
      this.tiering.touch(cid);
      const opened = this.opened.get(cid);
      if (opened && opened !== 'invalid') { this.opened.delete(cid); this.opened.set(cid, opened); return { local: opened }; }
      if (opened === 'invalid') throw new Error('This content does not open with this Garden\'s key.');
      if (!this.recipes.has(cid)) { this.wantRecipes.add(cid); }
      let waiter!: Job['waiters'][number];
      const arrived = new Promise<Content>((resolve, reject) => { waiter = { resolve, reject }; });
      if (this.recipes.has(cid)) await this.startJob(cid, 'read', waiter);
      else this.recipeWaiters(cid, waiter);
      return { arrived };
    });
    if (pending.local) return pending.local;
    return withTimeout(pending.arrived!, 30000, 'This content could not be gathered from the members online.');
  }
  private recipeWaiters(cid: string, waiter: Job['waiters'][number]) {
    const started = Date.now();
    const poll = () => {
      if (this.stopped) { waiter.reject(new Error('This Garden session has closed.')); return; }
      if (this.recipes.has(cid)) { void this.run(() => this.startJob(cid, 'read', waiter)); return; }
      if (Date.now() - started > 30000) { waiter.reject(new Error('The recipe of this content is not available yet.')); return; }
      setTimeout(poll, 500);
    };
    setTimeout(poll, 500);
  }
  async image(cid: string) {
    const content = await this.content(cid);
    if (content.kind !== 'image') throw new Error('This is not an image.');
    return new Blob([new Uint8Array(content.image)], { type: content.mime });
  }
  /** The sealed object of `cid`, rebuilt from the validators' symbols: what the QR video and the text form show. */
  async object(cid: string) {
    await this.content(cid);
    return this.run(async () => {
      const recipe = this.recipes.get(cid);
      if (!recipe) throw new Error('The recipe of this content is not here yet.');
      const job: Job = { cid, purpose: 'read', started: Date.now(), askedAt: 0, asked: new Set(), leaves: new Map(), symbols: new Map(), waiters: [] };
      for (const key of ['share/' + cid, 'staging/' + cid]) { const pack = await this.readPack(key); if (pack) await this.collect(job, pack); }
      if (!this.jobReady(job, recipe)) {
        this.jobs.set(cid, job);
        await this.askForShares(job);
        return { recipe, pending: job };
      }
      return { recipe, bytes: this.assemble(recipe, job) };
    }).then(async (result) => {
      if ('bytes' in result) return { recipe: result.recipe, object: result.bytes! };
      const recipe = result.recipe;
      const job = result.pending!;
      const deadline = Date.now() + 30000;
      while (!this.jobReady(job, recipe)) {
        if (Date.now() > deadline || this.stopped) throw new Error('The symbols of this content could not be gathered.');
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      return { recipe, object: this.assemble(recipe, job) };
    });
  }
  private assemble(recipe: Recipe, job: Job) {
    const object = new Uint8Array(recipe.length);
    for (const shape of shapesOf(recipe)) object.set(rebuildSegment(shape, job.symbols.get(shape.index)!), shape.offset);
    return object;
  }
  /** The QR video of shared content: every frame, lead first. */
  async qrVideo(cid: string) {
    const { recipe, object } = await this.object(cid);
    return videoFrames(object, { length: object.length, spaceExtra: recipe.spaceExtra, contentId: cid });
  }
  /** The canonical text of shared content. */
  async objectText(cid: string) {
    const { recipe, object } = await this.object(cid);
    return objectText(object, recipe, cid);
  }
  /** Read content back from scanned QR frames, checked against the recipe the chain commits to. */
  async readVideo(reader: VideoReader): Promise<{ cid: string; content: Content }> {
    if (!reader.lead) throw new Error('No Garden QR video was read yet.');
    const cid = reader.lead.contentId;
    const recipe = await this.awaitContent(cid, true, 'This QR video is not content of this Garden.');
    const object = await reader.rebuild(recipe!);
    const kind = publications(this.state!, cid)[0].kind;
    return { cid, content: decodeContent(await openObject(object, this.contentKey!, MAX_PLAIN_BYTES), kind) };
  }
  /**
   * Wait until this device's chain names the content and, when asked, its
   * recipe has arrived here: content read from a screen or a file can be
   * newer than the last block or recipe this device has received.
   */
  private async awaitContent(cid: string, needRecipe: boolean, unknown: string) {
    const deadline = Date.now() + READ_BACK_WAIT_MS;
    for (;;) {
      const known = this.state !== null && holdsContent(this.state, cid);
      const recipe = this.recipes.get(cid);
      if (known && (recipe || !needRecipe)) return recipe;
      if (this.stopped || Date.now() >= deadline) throw new Error(known ? 'The recipe of this content has not reached this device yet. Try again in a moment.' : unknown);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  /** Read content back from its text form, checked against the chain. */
  async readText(text: string): Promise<{ cid: string; content: Content }> {
    if (!this.state) throw new Error('Open this Garden first.');
    const read = await readObjectText(text, this.state.genesis.limits.maxObjectBytes);
    await this.awaitContent(read.contentId, false, 'This object is not content of this Garden.');
    const kind = publications(this.state!, read.contentId)[0].kind;
    return { cid: read.contentId, content: decodeContent(await openObject(read.object, this.contentKey!, MAX_PLAIN_BYTES), kind) };
  }

  async admit(target: Key, accept: boolean) {
    return this.run(async () => {
      if (!this.canManage) throw new Error('Only the host of this Garden admits people who wait.');
      const state = this.state!;
      if (state.validators[target]?.status !== 'Waiting') throw new Error('This person is not waiting to join.');
      if (this.ownPending().some((tx) => tx.tx.kind.type === 'admit' && tx.tx.kind.target === target)) throw new Error('This request is already being answered.');
      const probe = await signTx({ chainId: state.genesis.chainId, sender: this.me, nonce: nextNonce(state, this.me), kind: { type: 'admit', target, accept } }, this.key, this.me);
      await checkTx(state, probe, Date.now());
      await this.submit({ type: 'admit', target, accept });
      this.publishView(true);
    });
  }
  /** Sign a departure, wait for its block, then remove this Garden from the device. */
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
    await this.end('left');
    leaving.resolve(finalized);
  }
  /** The Garden is over for this device: wipe it, keys last. */
  private async end(reason: 'left' | 'retired') {
    if (this.ended) return;
    this.ended = reason;
    // Others still need what this validator held for a moment: the departure is final, so the repair has started.
    await this.vault.destroy().catch(() => {});
    const listeners = [...this.listeners];
    this.publishView(true);
    this.stop();
    for (const listener of listeners) listener();
  }

  /** A signed invitation from this validator: any validator invites. */
  async invite(options: { uses?: number; ttlMs?: number; base?: string } = {}): Promise<Invite> {
    return this.run(async () => {
      const state = this.state;
      if (!state) throw new Error('Wait until this Garden has connected once.');
      if (!this.canInvite) throw new Error('Only a validator of this Garden can invite.');
      const limits = state.genesis.limits;
      const uses = Math.max(1, Math.min(options.uses ?? limits.maxValidators, limits.maxValidators));
      const expiresAt = Date.now() + Math.max(60000, Math.min(options.ttlMs ?? DEFAULT_INVITE_TTL_MS, 7 * DEFAULT_INVITE_TTL_MS));
      const ticket = await signTicket(state.genesis, state.genesisHash, { owner: this.me, expiresAt, uses, salt: toHex(randomBytes(8)) }, this.key);
      const peers: Key[] = [];
      const host = state.validators[state.genesis.host];
      if (host && host.status !== 'Left') peers.push(host.key);
      if (!peers.includes(this.me)) peers.push(this.me);
      for (const validator of Object.values(state.validators)) {
        if (peers.length >= MAX_INVITE_PEERS - Math.min(1, this.record.relays.length)) break;
        if (validator.status === 'Active' && !peers.includes(validator.key) && (this.mesh?.linkTo(validator.key) || !this.silentFor(validator.key, limits.hostTimeoutMs))) peers.push(validator.key);
      }
      const invite: Invite = { version: GARDEN_PROTOCOL, chainId: state.genesis.chainId, genesis: state.genesisHash, token: this.record.token, owner: this.me, host: state.genesis.host, expiresAt, uses: ticket.uses, salt: ticket.salt, proof: ticket.proof, peers, relays: this.record.relays.slice(0, 1) };
      return fitInvite(invite, options.base ?? 'https://budlum.com/garden/');
    });
  }
  /** Whether this device uses any rendezvous for first contact. */
  get usesRendezvous() { return this.record.relays.length > 0; }
  /** The rendezvous helpers the members chose for this device, in order; none by default. */
  get rendezvous() { return [...this.record.relays]; }
  /**
   * Use exactly these rendezvous helpers for first contact, or none at all.
   * There is no default: with none, nothing leaves this device for any
   * server; members connect through members already connected, or by direct
   * pairing, and invitations from here list no helper.
   */
  async setRendezvous(relays: string[]) {
    const chosen = rendezvousList(relays);
    return this.run(async () => {
      this.record = { ...this.record, relays: chosen, updatedAt: Date.now() };
      await this.vault.saveGarden(this.record);
      await this.mesh?.setRelays(this.record.relays);
      this.publishView(true);
    });
  }
  /** Direct pairing without any rendezvous: the code to show, and how to finish it. */
  pairingOffer() { if (!this.mesh) throw new Error('Open this Garden first.'); return this.mesh.pairingOffer(); }
  acceptPairing(text: string) { if (!this.mesh) throw new Error('Open this Garden first.'); return this.mesh.acceptPairing(text); }
  completePairing(text: string) { if (!this.mesh) throw new Error('Open this Garden first.'); return this.mesh.completePairing(text); }

  async trace(id: string): Promise<BlockTrace | null> {
    return this.run(async () => {
      const ledger = this.ledger;
      if (!ledger) return null;
      const state = ledger.state;
      const nameOf = (key: Key) => state.validators[key]?.name ?? '';
      const location = ledger.locate(id);
      if (!location) {
        for (const tx of this.mempool.values()) if (await txId(tx.tx) === id) return { txId: id, stage: 'pending', kind: tx.tx.kind.type === 'publish' ? tx.tx.kind.kind : tx.tx.kind.type, sender: tx.tx.sender, senderName: nameOf(tx.tx.sender), nonce: tx.tx.nonce };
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
  /** The finalized commits this device holds, newest last, for the chain view and the Budlum link. */
  commits(from = 1, to?: number) { return this.ledger ? this.ledger.commits.slice(Math.max(0, from - 1), to) : []; }
  /** The Budlum domain record and the finality packets of the blocks this device executed. */
  async settlement(from = 1) {
    return this.run(async () => {
      const ledger = this.ledger;
      if (!ledger) throw new Error('Wait until this Garden has connected once.');
      return settlementBundle(ledger.state, ledger.commits, ledger.electorates, this.hostPresent(), from);
    });
  }
  /** What this device holds of `cid`: per segment the symbol ids. */
  async holdings(cid: string) {
    const pack = await this.readPack('share/' + cid);
    const recipe = this.recipes.get(cid) ?? null;
    const holders = this.state && recipe ? await rankHolders(cid, active(this.state)) : [];
    return { recipe, holders, segments: (pack ?? []).map((segment) => ({ index: segment.index, esis: [...segment.symbols.keys()].sort((a, b) => a - b) })), shapes: recipe ? shapesOf(recipe) as SegmentShape[] : [] };
  }
  /** Whether this validator holds exactly its share of every object, with no repair pending. */
  get settled() {
    const state = this.state;
    return Boolean(state) && contentIds(state!).every((cid) => this.balanced.has(cid)) && ![...this.jobs.values()].some((job) => job.purpose === 'hold');
  }
  counters(): Counters {
    return { heldSymbols: [...this.held.values()].reduce((sum, value) => sum + value, 0), executedBlocks: this.ledger?.executed ?? 0, servedSymbols: this.served };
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
    else if (this.refusal) membership = 'refused';
    else if (this.remoteAdmission === 'waiting') membership = 'waiting';
    else if (this.ownPending().some((tx) => tx.tx.kind.type === 'join') || this.record.genesis === null || state) membership = 'joining';
    const entries: FeedEntry[] = [];
    const describe = (cid: string) => {
      const content = this.opened.get(cid);
      if (!content || content === 'invalid') return { text: null, caption: null, mime: null, replyTo: null, ready: false };
      return content.kind === 'image'
        ? { text: null, caption: content.caption, mime: content.mime, replyTo: content.replyTo, ready: true }
        : { text: content.text, caption: null, mime: null, replyTo: content.replyTo, ready: true };
    };
    if (state && this.ledger) {
      for (const object of Object.values(state.objects)) {
        const location = this.ledger.locate(object.txId);
        const commit = location ? this.ledger.commitAt(location.height) : null;
        entries.push({
          id: object.txId, contentId: object.contentId, kind: object.kind, author: object.author, name: state.validators[object.author]?.name ?? 'Member', size: object.size,
          stage: 'final', height: object.height, index: location?.index ?? 0, time: commit?.block.header.timestamp ?? 0, ...describe(object.contentId),
        });
      }
      for (const signed of this.ownPending()) {
        const kind = signed.tx.kind;
        if (kind.type !== 'publish') continue;
        entries.push({
          id: 'pending:' + signed.tx.nonce, contentId: kind.contentId, kind: kind.kind, author: this.me, name: state.validators[this.me]?.name ?? this.name, size: kind.size,
          stage: 'pending', height: null, index: signed.tx.nonce, time: Number.MAX_SAFE_INTEGER, ...describe(kind.contentId),
        });
      }
      entries.sort((a, b) => (a.height ?? Number.MAX_SAFE_INTEGER) - (b.height ?? Number.MAX_SAFE_INTEGER) || (a.index ?? 0) - (b.index ?? 0));
    }
    const presence = state?.genesis.limits.hostTimeoutMs ?? 6000;
    const validators = state ? Object.values(state.validators).map((validator) => ({
      key: validator.key, name: validator.name, status: validator.status, host: validator.key === state.genesis.host,
      present: validator.key === this.me ? !this.blocked : !this.silentFor(validator.key, presence) && this.lastSeen.has(validator.key),
      connected: validator.key === this.me || connected.has(validator.key), joinedHeight: validator.joinedHeight, publishedBytes: state.published[validator.key] ?? 0,
      audits: this.auditScore.get(validator.key) ?? { passed: 0, failed: 0 },
    })).sort((a, b) => Number(b.host) - Number(a.host) || a.joinedHeight - b.joinedHeight || (a.key < b.key ? -1 : 1)) : [];
    const error = this.blocked ?? this.error;
    let connection: GardenSnapshot['connection'] = 'connecting';
    if (this.blocked) connection = 'error';
    else if (this.hasLease && (ready.length || (this.isHost && state))) connection = 'online';
    else if (this.hasLease && (this.rendezvous === 'offline' || this.rendezvous === 'off') && !ready.length) connection = 'offline';
    let notice = this.notice;
    if (this.ended) notice = this.ended === 'retired' ? 'This Garden has ended. Everyone has left, and nothing of it remains on this device.' : 'You left this Garden. Nothing of it remains on this device.';
    else if (!error && state) {
      if (state.status === 'Retired') notice = 'This Garden has ended. Everyone has left.';
      else if (membership === 'refused') notice = `This device cannot join: ${this.refusal}`;
      else if (membership === 'waiting') notice = 'Waiting for the host to approve your request.';
      else if (membership === 'turned-away') notice = 'The host declined this request.';
      else if (state.status === 'Frozen') notice = 'The host left this Garden. It is frozen until the host returns.';
      else if (!this.hostPresent()) notice = 'The host is away. New messages wait until the host is back.';
      else if (membership === 'Suspended') notice = 'You were away for a while. Rejoining the validators…';
      else if (membership === 'joining' || membership === 'none') notice = 'Joining the Garden…';
      else if (this.usedBytes > this.quotaBytes && this.quotaBytes) notice = 'This Garden has used its share of this device. New uploads are refused.';
      else if (notice && this.hostPresent() && !this.ownPending().length) notice = null;
    } else if (!error && !state) notice = ready.length ? 'Receiving the Garden genesis…' : 'Looking for members of this Garden…';
    if (notice !== this.notice && state && this.notice && this.hostPresent() && !this.ownPending().length) this.notice = null;
    const storage: StorageView = {
      objects: state ? contentIds(state).length : 0, recipes: this.recipes.size, heldSymbols: this.counters().heldSymbols, usedBytes: this.usedBytes,
      quotaBytes: this.quotaBytes, repairing: [...this.jobs.values()].filter((job) => job.purpose === 'hold').length, staging: this.staged.size,
    };
    return {
      chainId: this.record.chainId, title: state?.genesis.title || this.record.title || 'Garden', host: this.hostKey(), me: this.me, isHost: this.isHost,
      status: this.observedStatus(), chainStatus: state?.status ?? 'Unknown', hostPresent: this.hostPresent(), height: state?.height ?? 0,
      admission: state?.genesis.limits.admission ?? null, connection, rendezvous: this.rendezvous, membership, refusal: this.refusal, validators,
      connectedPeers: ready.length, entries, pending: this.ownPending().length, transfer: this.jobs.size,
      counters: this.counters(), storage, metered: this.metered, error, notice,
    };
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}
export { decode64, encode64 };
