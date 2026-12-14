/**
 * The Garden chain, as every Garden Web validator executes it.
 *
 * This is the browser edition of Budlum's Garden (`src/garden` in the
 * protocol repository): a temporary, isolated Proof-of-Authority chain that
 * people join with an invite. Everyone who joins is a validator. Messages,
 * posts and images travel through the chain:
 *
 * * A Garden has its own chain id (prefix `4741`, "GA") and genesis.
 * * There is no stake, no fee and no reward.
 * * A block is final when more than two thirds of its electorate signed it
 *   and the host is among the signers. The host cannot finalize alone.
 * * State changes only inside finalized blocks.
 * * Validator content is placed on validators by rendezvous hashing.
 *
 * Nothing here reads a clock or a local file: a block is valid or not from
 * the previous state and the block alone, so every validator reaches the
 * same state.
 */
import { z } from 'zod';
import { decode64, digest, keyPairFromSeed, fromHex, sign, verify } from './crypto.ts';

export const TAG = {
  chainId: 'garden-chain-id', domain: 'garden-domain', genesis: 'garden-genesis', tx: 'garden-tx', block: 'garden-block',
  vote: 'garden-vote', invite: 'garden-invite', join: 'garden-join', presence: 'garden-presence', placement: 'garden-placement',
  state: 'garden-state', content: 'garden-content-root', object: 'garden-object', txRoot: 'garden-tx-root', authority: 'garden-authority',
  address: 'garden-address', hello: 'garden-hello', signal: 'garden-signal', ticket: 'garden-ticket', pairing: 'garden-pairing',
} as const;

/** The Garden protocol version. A join must name it, and an invite record carries it. */
export const GARDEN_PROTOCOL = 3;
/** The most validators a Garden can hold. */
export const MAX_GARDEN_VALIDATORS = 64;

export const MAX_NAME_BYTES = 32;
export const MAX_TITLE_BYTES = 64;
export const MIN_PUBLICATION_CHARGE = 4096;
const MAX_PUBLISHED_SHARE = 64 * 1024 * 1024 * 1024;
const MAX_BLOCK_TIMESTAMP_STEP_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_RETAINED_CHAIN_BYTES = 512 * 1024 * 1024;
const TX_CHARGE_BYTES = 512;
const VOTE_CHARGE_BYTES = 160;
const MAX_ORPHAN_NONCES_PER_SEAT = 4;
/** Chain ids carry the Garden prefix in their high 16 bits. */
const GARDEN_CHAIN_PREFIX = '4741';
/** Chain ids of the primary Budlum networks, where Garden transactions are closed. */
const PRIMARY_CHAINS: Record<string, string> = { mainnet: (45260).toString(16).padStart(16, '0'), testnet: (45261).toString(16).padStart(16, '0'), devnet: (45262).toString(16).padStart(16, '0') };

const encoder = new TextEncoder();
export const utf8Length = (value: string) => encoder.encode(value).length;
// eslint-disable-next-line no-control-regex
const hasControl = (value: string) => /[\u0000-\u001f\u007f-\u009f]/.test(value);
export function isSafeLabel(label: string, maxBytes: number) {
  return label.trim().length > 0 && utf8Length(label) <= maxBytes && !hasControl(label) && !/[/\\]/.test(label) && label !== '.' && label !== '..';
}

export const keySchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const signatureSchema = z.string().regex(/^[A-Za-z0-9_-]{86}$/);
export const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const chainIdSchema = z.string().regex(/^4741[a-f0-9]{12}$/);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const timestamp = count;

export type Key = string;
export type Admission = 'direct' | 'host_approval';
export const limitsSchema = z.object({
  maxValidators: count, maxObjectBytes: count, maxBlockTxs: count, maxSenderTxsPerBlock: count,
  roundMs: count, presenceIntervalMs: count, hostTimeoutMs: count, suspendAfterMs: count,
  maxPublishedBytesPerValidator: count, admission: z.enum(['direct', 'host_approval']),
}).strict();
export type Limits = z.infer<typeof limitsSchema>;
/** The Garden's own placement table (B.U.D. profile G0): every active
 * validator holds a share of every object, the symbol space of a segment is
 * `2 (k + 2) + spaceExtra`, and one loss is tolerated from two holders on. */
export const placementSchema = z.object({ profile: z.literal('G0'), symbolSize: z.literal(1024), kMax: z.literal(32), spaceExtra: count, minTolerated: z.literal(1) }).strict();
export type Placement = z.infer<typeof placementSchema>;
export const genesisSchema = z.object({
  v: z.literal(3), protocol: z.literal(GARDEN_PROTOCOL), chainId: chainIdSchema, title: z.string().max(256), host: keySchema, hostName: z.string().max(128),
  createdAt: timestamp, nonce: z.string().regex(/^[a-f0-9]{16}$/), limits: limitsSchema, placement: placementSchema, inviteKey: keySchema,
}).strict();
export type Genesis = z.infer<typeof genesisSchema>;

export type ValidatorStatus = 'Active' | 'Suspended' | 'Left' | 'Waiting';
export type Validator = { key: Key; name: string; status: ValidatorStatus; joinedHeight: number };
export type ContentKind = 'message' | 'post' | 'image';
export type DomainStatus = 'Active' | 'Frozen' | 'Retired';

/** The part of an invite record the chain checks: who handed it out, until
 * when and for how many people, signed by that validator. The invite secret
 * is not in it: the chain sees only the public invite key of the genesis. */
export const ticketSchema = z.object({ owner: keySchema, expiresAt: timestamp, uses: z.number().int().min(1).max(MAX_GARDEN_VALIDATORS), salt: z.string().regex(/^[a-f0-9]{16}$/), proof: signatureSchema }).strict();
export type Ticket = z.infer<typeof ticketSchema>;
export const txKindSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('join'), name: z.string().max(128), protocol: z.number().int().nonnegative(), inviteSignature: signatureSchema, ticket: ticketSchema }).strict(),
  z.object({ type: z.literal('leave') }).strict(),
  z.object({ type: z.literal('resume') }).strict(),
  z.object({ type: z.literal('suspend'), target: keySchema }).strict(),
  z.object({ type: z.literal('publish'), kind: z.enum(['message', 'post', 'image']), contentId: hashSchema, size: count }).strict(),
  z.object({ type: z.literal('admit'), target: keySchema, accept: z.boolean() }).strict(),
]);
export type TxKind = z.infer<typeof txKindSchema>;
export const txSchema = z.object({ chainId: chainIdSchema, sender: keySchema, nonce: count, kind: txKindSchema }).strict();
export type Tx = z.infer<typeof txSchema>;
export const signedTxSchema = z.object({ tx: txSchema, signature: signatureSchema }).strict();
export type SignedTx = z.infer<typeof signedTxSchema>;
const statusSchema = z.enum(['Active', 'Frozen', 'Retired']);
export const headerSchema = z.object({
  chainId: chainIdSchema, height: count, round: count, parent: hashSchema, proposer: keySchema, timestamp,
  txRoot: hashSchema, stateRoot: hashSchema, contentRoot: hashSchema, authoritySet: hashSchema, nextAuthoritySet: hashSchema, statusAfter: statusSchema,
}).strict();
export type Header = z.infer<typeof headerSchema>;
export const blockSchema = z.object({ header: headerSchema, txs: z.array(signedTxSchema).max(1024), signature: signatureSchema }).strict();
export type Block = z.infer<typeof blockSchema>;
export const voteSchema = z.object({ chainId: chainIdSchema, height: count, block: hashSchema, voter: keySchema, signature: signatureSchema }).strict();
export type Vote = z.infer<typeof voteSchema>;
export const commitSchema = z.object({ block: blockSchema, votes: z.array(voteSchema).max(256) }).strict();
export type Commit = z.infer<typeof commitSchema>;
export const presenceSchema = z.object({ chainId: chainIdSchema, validator: keySchema, window: count, signature: signatureSchema }).strict();
export type Presence = z.infer<typeof presenceSchema>;

export type GardenObject = { contentId: string; kind: ContentKind; author: Key; size: number; txId: string; height: number; leaf: string };
export type State = {
  genesis: Genesis; genesisHash: string; status: DomainStatus; height: number; lastHash: string; lastTimestamp: number;
  validators: Record<Key, Validator>; nonces: Record<Key, number>; orphans: Key[];
  objects: Record<string, GardenObject>; published: Record<Key, number>;
  /** How many keys each invite ticket admitted. */
  tickets: Record<string, number>;
};

export function defaultLimits(admission: Admission = 'direct'): Limits {
  return {
    maxValidators: 32, maxObjectBytes: 5 * 1024 * 1024, maxBlockTxs: 64, maxSenderTxsPerBlock: 8,
    roundMs: 2000, presenceIntervalMs: 2000, hostTimeoutMs: 8000, suspendAfterMs: 20000,
    maxPublishedBytesPerValidator: 256 * 1024 * 1024, admission,
  };
}
export function validateLimits(limits: Limits) {
  const fail = (message: string) => { throw new Error(message); };
  if (limits.maxValidators < 1 || limits.maxValidators > MAX_GARDEN_VALIDATORS) fail(`max_validators must be in 1..=${MAX_GARDEN_VALIDATORS}`);
  if (limits.maxObjectBytes < 1 || limits.maxObjectBytes > 16 * 1024 * 1024) fail('max_object_bytes must be in 1..=16 MiB');
  if (limits.maxBlockTxs < 1 || limits.maxBlockTxs > 1024) fail('max_block_txs must be in 1..=1024');
  if (limits.maxSenderTxsPerBlock < 1 || limits.maxSenderTxsPerBlock > limits.maxBlockTxs) fail('max_sender_txs_per_block must be in 1..=max_block_txs');
  if (limits.maxBlockTxs < limits.maxValidators) fail('max_block_txs must be at least max_validators');
  if (limits.roundMs < 50 || limits.roundMs > 60000) fail('round_ms must be in 50..=60000');
  if (limits.presenceIntervalMs < 20 || limits.presenceIntervalMs > 60000) fail('presence_interval_ms must be in 20..=60000');
  if (limits.hostTimeoutMs <= limits.presenceIntervalMs) fail('host_timeout_ms must exceed presence_interval_ms');
  if (limits.suspendAfterMs <= limits.presenceIntervalMs) fail('suspend_after_ms must exceed presence_interval_ms');
  if (limits.maxPublishedBytesPerValidator < limits.maxObjectBytes || limits.maxPublishedBytesPerValidator > MAX_PUBLISHED_SHARE) fail('max_published_bytes_per_validator must be in max_object_bytes..=64 GiB');
}
/** The placement table a Garden of `maxValidators` carries in its genesis. */
export function gardenPlacement(maxValidators: number): Placement {
  return { profile: 'G0', symbolSize: 1024, kMax: 32, spaceExtra: maxValidators, minTolerated: 1 };
}
function validatePlacement(placement: Placement, limits: Limits) {
  if (placement.spaceExtra !== limits.maxValidators) throw new Error('placement space must cover every validator seat');
}

export function isPrimaryBudlumChain(chainId: string) { return Object.values(PRIMARY_CHAINS).includes(chainId); }
/** Garden transactions are open only on a Garden chain id. */
export function verifyGardenChain(chainId: string) {
  for (const [network, id] of Object.entries(PRIMARY_CHAINS)) if (id === chainId) throw new Error(`garden transactions are closed on Budlum ${network[0].toUpperCase() + network.slice(1)}`);
  if (!chainIdSchema.safeParse(chainId).success) throw new Error(`chain ${chainId} is not a Garden chain id; garden transactions are refused`);
}
export async function deriveChainId(host: Key, nonce: string) {
  return GARDEN_CHAIN_PREFIX + (await digest(TAG.chainId, { host, nonce })).slice(0, 12);
}
/** The Budlum domain id a Garden would register under: the high bit marks Garden domains. */
export async function gardenDomainId(chainId: string) {
  return (0x80000000 | (parseInt((await digest(TAG.domain, { chainId })).slice(0, 8), 16) & 0x7fffffff)) >>> 0;
}
export async function inviteKeyPair(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Invalid invite token.');
  return keyPairFromSeed(fromHex(await digest(TAG.invite, { token })));
}
export const joinMessage = (chainId: string, joiner: Key) => ({ chainId, joiner });
export async function signJoin(token: string, chainId: string, joiner: Key) {
  return sign(joinMessage(chainId, joiner), (await inviteKeyPair(token)).privateKey, TAG.join);
}
export function verifyJoin(genesis: Genesis, joiner: Key, signature: string) {
  return verify(joinMessage(genesis.chainId, joiner), signature, genesis.inviteKey, TAG.join);
}
/** What a ticket's proof signs. */
export const ticketBody = (genesis: Genesis, genesisHashValue: string, ticket: Omit<Ticket, 'proof'>) => ({
  chainId: genesis.chainId, genesis: genesisHashValue, host: genesis.host, owner: ticket.owner, expiresAt: ticket.expiresAt, uses: ticket.uses, salt: ticket.salt,
});
export async function signTicket(genesis: Genesis, genesisHashValue: string, ticket: Omit<Ticket, 'proof'>, key: CryptoKey): Promise<Ticket> {
  return { ...ticket, proof: await sign(ticketBody(genesis, genesisHashValue, ticket), key, TAG.ticket) };
}
export const ticketId = (ticket: Ticket) => digest(TAG.ticket, ticket);
/** Why a ticket cannot admit anyone at `time`, or null when it can. */
export async function ticketProblem(state: State, ticket: Ticket, time: number): Promise<string | null> {
  if (!ticketSchema.safeParse(ticket).success) return 'this invitation is malformed';
  const owner = state.validators[ticket.owner];
  if (!owner || owner.status === 'Waiting') return 'this invitation was not handed out by a validator of this Garden';
  if (!await verify(ticketBody(state.genesis, state.genesisHash, ticket), ticket.proof, ticket.owner, TAG.ticket)) return 'this invitation is forged';
  if (ticket.uses > state.genesis.limits.maxValidators) return 'this invitation admits more people than the Garden holds';
  if (time > ticket.expiresAt) return 'this invitation has expired';
  if ((state.tickets[await ticketId(ticket)] ?? 0) >= ticket.uses) return 'this invitation has been used up';
  return null;
}
/** The signalling address of a validator. It is derived from the chain id
 * and the key, so every member can reach every validator without a list. */
export async function addressOf(chainId: string, key: Key) {
  return 'gdn-' + (await digest(TAG.address, { chainId, key })).slice(0, 40);
}

export async function verifyGenesis(genesis: Genesis) {
  genesisSchema.parse(genesis);
  if (await deriveChainId(genesis.host, genesis.nonce) !== genesis.chainId) throw new Error('garden genesis chain id does not derive from host and nonce');
  verifyGardenChain(genesis.chainId);
  if (isPrimaryBudlumChain(genesis.chainId)) throw new Error('garden genesis chain id is not a Garden chain id');
  if (!isSafeLabel(genesis.title, MAX_TITLE_BYTES)) throw new Error('garden title must be 1..=64 bytes without control characters');
  if (!isSafeLabel(genesis.hostName, MAX_NAME_BYTES)) throw new Error('garden host name must be 1..=32 bytes without control characters');
  validateLimits(genesis.limits);
  validatePlacement(genesis.placement, genesis.limits);
  if (decode64(genesis.host, 32).length !== 32 || decode64(genesis.inviteKey, 32).length !== 32) throw new Error('garden genesis keys are invalid');
}
export const genesisHash = (genesis: Genesis) => digest(TAG.genesis, genesis);
export async function makeGenesis(input: { title: string; host: Key; hostName: string; createdAt: number; nonce: string; token: string; limits: Limits }) {
  const genesis: Genesis = {
    v: 3, protocol: GARDEN_PROTOCOL, chainId: await deriveChainId(input.host, input.nonce), title: input.title.trim(), host: input.host, hostName: input.hostName,
    createdAt: input.createdAt, nonce: input.nonce, limits: input.limits, placement: gardenPlacement(input.limits.maxValidators),
    inviteKey: (await inviteKeyPair(input.token)).publicKey,
  };
  await verifyGenesis(genesis);
  return genesis;
}

export const txId = (tx: Tx) => digest(TAG.tx, tx);
export async function signTx(tx: Tx, key: CryptoKey, publicKey: Key): Promise<SignedTx> {
  verifyGardenChain(tx.chainId);
  if (tx.sender !== publicKey) throw new Error('garden transaction sender does not match the signing key');
  return { tx, signature: await sign({ id: await txId(tx) }, key, TAG.tx) };
}
export async function verifyTx(signed: SignedTx, chainId: string) {
  verifyGardenChain(signed.tx.chainId);
  if (signed.tx.chainId !== chainId) throw new Error(`garden transaction is for chain ${signed.tx.chainId}, this Garden is chain ${chainId}`);
  if (!await verify({ id: await txId(signed.tx) }, signed.signature, signed.tx.sender, TAG.tx)) throw new Error('garden transaction signature is invalid');
}
export const headerHash = (header: Header) => digest(TAG.block, header);
export const voteBody = (header: Header, hash: string) => ({ chainId: header.chainId, height: header.height, block: hash });
export async function signVote(header: Header, key: CryptoKey, voter: Key): Promise<Vote> {
  const hash = await headerHash(header);
  return { chainId: header.chainId, height: header.height, block: hash, voter, signature: await sign(voteBody(header, hash), key, TAG.vote) };
}
export async function verifyVote(vote: Vote, header: Header) {
  const hash = await headerHash(header);
  if (vote.chainId !== header.chainId || vote.height !== header.height || vote.block !== hash) throw new Error('garden vote does not name this block');
  if (!await verify(voteBody(header, hash), vote.signature, vote.voter, TAG.vote)) throw new Error('garden vote signature is invalid');
}
export async function signPresence(chainId: string, window: number, key: CryptoKey, validator: Key): Promise<Presence> {
  return { chainId, validator, window, signature: await sign({ chainId, window }, key, TAG.presence) };
}
export async function verifyPresence(signal: Presence, chainId: string) {
  return signal.chainId === chainId && verify({ chainId, window: signal.window }, signal.signature, signal.validator, TAG.presence);
}
export async function txRoot(txs: SignedTx[]) {
  return digest(TAG.txRoot, await Promise.all(txs.map(async (tx) => [await txId(tx.tx), tx.signature])));
}
/** The number of votes that is more than two thirds of `electorate`. */
export const quorum = (electorate: number) => Math.floor(electorate * 2 / 3) + 1;
export const authoritySetHash = (chainId: string, keys: Key[]) => digest(TAG.authority, { chainId, keys: [...keys].sort() });
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function cloneState(state: State): State {
  return {
    ...state,
    validators: Object.fromEntries(Object.entries(state.validators).map(([key, value]) => [key, { ...value }])),
    nonces: { ...state.nonces }, orphans: [...state.orphans], objects: { ...state.objects }, published: { ...state.published }, tickets: { ...state.tickets },
  };
}
export async function genesisState(genesis: Genesis): Promise<State> {
  await verifyGenesis(genesis);
  const hash = await genesisHash(genesis);
  return {
    genesis, genesisHash: hash, status: 'Active', height: 0, lastHash: hash, lastTimestamp: genesis.createdAt,
    validators: { [genesis.host]: { key: genesis.host, name: genesis.hostName, status: 'Active', joinedHeight: 0 } },
    nonces: {}, orphans: [], objects: {}, published: {}, tickets: {},
  };
}

/** Read-only queries over a state. */
export const host = (state: State) => state.genesis.host;
export const active = (state: State) => Object.values(state.validators).filter((v) => v.status === 'Active').map((v) => v.key).sort(compare);
export const isActive = (state: State, key: Key) => state.validators[key]?.status === 'Active';
export const nextNonce = (state: State, key: Key) => state.nonces[key] ?? 0;
export const waiting = (state: State) => Object.values(state.validators).filter((v) => v.status === 'Waiting').length;
export const objectKey = (contentId: string, author: Key) => contentId + ':' + author;
export const publications = (state: State, contentId: string) => Object.values(state.objects).filter((object) => object.contentId === contentId);
export const holdsContent = (state: State, contentId: string) => publications(state, contentId).length > 0;
/** True when a finalized publication declares `size` bytes for this content.
 * A publication is charged the size it declares, so bytes of another size
 * were never paid for. */
export const accountsFor = (state: State, contentId: string, size: number) => publications(state, contentId).some((object) => object.size === size);
export const contentIds = (state: State) => [...new Set(Object.values(state.objects).map((object) => object.contentId))].sort(compare);
const seats = (state: State) => Object.keys(state.validators).length - waiting(state);
/** The seat a newcomer takes when all are taken: a key that left and never published. */
function vacantSeat(state: State) {
  return Object.values(state.validators)
    .filter((v) => v.status === 'Left' && v.key !== host(state) && (state.published[v.key] ?? 0) === 0)
    .sort((a, b) => a.joinedHeight - b.joinedHeight || compare(a.key, b.key))[0]?.key ?? null;
}
export const hasRoom = (state: State) => seats(state) < state.genesis.limits.maxValidators || vacantSeat(state) !== null;
function canTakeSeat(state: State) {
  if (seats(state) < state.genesis.limits.maxValidators) return;
  if (vacantSeat(state) === null) throw new Error(`garden is full: at most ${state.genesis.limits.maxValidators} validators`);
}
function takeSeat(state: State) {
  if (seats(state) < state.genesis.limits.maxValidators) return;
  const key = vacantSeat(state);
  if (key === null) throw new Error(`garden is full: at most ${state.genesis.limits.maxValidators} validators`);
  delete state.validators[key];
  recordOrphanNonce(state, key);
}
function recordOrphanNonce(state: State, key: Key) {
  if (!(key in state.nonces)) return;
  state.orphans = state.orphans.filter((item) => item !== key);
  state.orphans.push(key);
  const cap = Math.min(4096, Math.max(4, state.genesis.limits.maxValidators * MAX_ORPHAN_NONCES_PER_SEAT));
  while (state.orphans.length > cap) {
    const oldest = state.orphans.shift()!;
    if (!state.validators[oldest]) delete state.nonces[oldest];
  }
}
/** The validators that may propose. While the host is away it remains a
 * proposer, because the only block that can follow carries its return. */
export function proposers(state: State) {
  const set = new Set(active(state));
  if (state.status === 'Frozen') set.add(host(state));
  return [...set].sort(compare);
}
export function leader(state: State, round: number) {
  const list = proposers(state);
  if (!list.length) return null;
  return list[(state.height + 1 + round) % list.length];
}
/** The validators whose votes finalize a block with these transactions. */
export async function electorate(state: State, txs: SignedTx[]) {
  const set = new Set(active(state));
  for (const signed of txs) {
    const kind = signed.tx.kind;
    if (kind.type === 'suspend') set.delete(kind.target);
    else if (kind.type === 'leave' && signed.tx.sender !== host(state) && set.has(signed.tx.sender) && await validTx(signed, state.genesis.chainId)) set.delete(signed.tx.sender);
    else if (kind.type === 'resume') {
      if (signed.tx.sender === host(state) && state.status === 'Frozen') set.add(host(state));
      else if (isActive(state, signed.tx.sender) && await validTx(signed, state.genesis.chainId)) set.add(signed.tx.sender);
    }
  }
  return [...set].sort(compare);
}
async function validTx(signed: SignedTx, chainId: string) { try { await verifyTx(signed, chainId); return true; } catch { return false; } }

export async function objectLeaf(object: Omit<GardenObject, 'leaf'>) { return digest(TAG.object, object); }
export async function contentRoot(state: State) {
  const leaves = Object.keys(state.objects).sort(compare).map((key) => state.objects[key].leaf);
  return digest(TAG.content, leaves);
}
async function stateRootOver(state: State, content: string) {
  const validators = Object.values(state.validators).sort((a, b) => compare(a.key, b.key)).map((v) => [v.key, v.name, v.status, v.joinedHeight]);
  const nonces = Object.keys(state.nonces).sort(compare).map((key) => [key, state.nonces[key]]);
  const tickets = Object.keys(state.tickets).sort(compare).map((key) => [key, state.tickets[key]]);
  return digest(TAG.state, { genesis: state.genesisHash, status: state.status, validators, nonces, orphans: state.orphans, tickets, content });
}

/** Field checks before any signature runs. Pool admission and block execution both use it. */
export function checkTxShape(state: State, signed: SignedTx) {
  signedTxSchema.parse(signed);
  verifyGardenChain(signed.tx.chainId);
  if (signed.tx.chainId !== state.genesis.chainId) throw new Error(`garden transaction is for chain ${signed.tx.chainId}, this Garden is chain ${state.genesis.chainId}`);
  const kind = signed.tx.kind;
  if (kind.type === 'join' && !isSafeLabel(kind.name, MAX_NAME_BYTES)) throw new Error('validator name must be 1..=32 bytes of plain text');
  if (kind.type === 'publish') {
    const max = state.genesis.limits.maxObjectBytes;
    if (kind.size === 0 || kind.size > max) throw new Error(`object size ${kind.size} is outside 1..=${max} bytes`);
  }
}
export async function checkTx(state: State, signed: SignedTx, time: number) {
  if (state.status === 'Retired') throw new Error('garden is retired; it has no next block');
  await applyTx(cloneState(state), signed, state.height + 1, null, time);
}

/** Apply one transaction. Every refusal happens before anything changes, so
 * a refused transaction leaves `state` as it was. `leader` is the proposer
 * of the block the transaction stands in, null outside a block; `time` is
 * the block's timestamp, or the local clock outside a block. */
export async function applyTx(state: State, signed: SignedTx, height: number, leaderKey: Key | null, time: number) {
  checkTxShape(state, signed);
  await verifyTx(signed, state.genesis.chainId);
  const sender = signed.tx.sender;
  const expected = nextNonce(state, sender);
  if (signed.tx.nonce !== expected) throw new Error(`garden transaction nonce is ${signed.tx.nonce}, expected ${expected}`);
  const hostKey = host(state);
  const limits = state.genesis.limits;
  const senderStatus = state.validators[sender]?.status;
  const kind = signed.tx.kind;
  switch (kind.type) {
    case 'join': {
      if (state.status !== 'Active') throw new Error('garden is not running; nobody can join now');
      if (kind.protocol !== state.genesis.protocol) throw new Error(`this device speaks Garden protocol ${kind.protocol}, this Garden speaks ${state.genesis.protocol}`);
      if (senderStatus === 'Waiting') throw new Error('this key already asked to join; the host has not answered');
      if (senderStatus) throw new Error('this key already joined; use resume to return');
      if (!await verifyJoin(state.genesis, sender, kind.inviteSignature)) throw new Error('join request is not signed by the invite');
      const problem = await ticketProblem(state, kind.ticket, time);
      if (problem) throw new Error(problem);
      let status: ValidatorStatus;
      if (limits.admission === 'direct') { canTakeSeat(state); takeSeat(state); status = 'Active'; }
      else {
        if (waiting(state) >= limits.maxValidators) throw new Error(`garden has ${limits.maxValidators} requests waiting for the host; ask again later`);
        status = 'Waiting';
      }
      state.validators[sender] = { key: sender, name: kind.name, status, joinedHeight: height };
      const ticket = await ticketId(kind.ticket);
      state.tickets[ticket] = (state.tickets[ticket] ?? 0) + 1;
      break;
    }
    case 'admit': {
      if (state.status !== 'Active') throw new Error('garden is not running; nobody can be admitted now');
      if (sender !== hostKey) throw new Error('only the host admits a key that waits');
      if (state.validators[kind.target]?.status !== 'Waiting') throw new Error('this key is not waiting to be admitted');
      if (kind.accept) {
        canTakeSeat(state); takeSeat(state);
        state.validators[kind.target].status = 'Active';
        state.validators[kind.target].joinedHeight = height;
      } else {
        delete state.validators[kind.target];
        recordOrphanNonce(state, kind.target);
      }
      break;
    }
    case 'leave': {
      if (senderStatus !== 'Active' && senderStatus !== 'Suspended') throw new Error('only a validator of this Garden can leave it');
      state.validators[sender].status = 'Left';
      if (!active(state).length) state.status = 'Retired';
      else if (sender === hostKey) state.status = 'Frozen';
      break;
    }
    case 'resume': {
      if (senderStatus !== 'Left' && senderStatus !== 'Suspended') throw new Error('only a validator that is away can resume');
      if (state.status === 'Frozen' && sender !== hostKey) throw new Error('garden is frozen until the host returns');
      if (state.status === 'Retired') throw new Error('garden is retired; it has no next block');
      state.validators[sender].status = 'Active';
      if (sender === hostKey) state.status = 'Active';
      break;
    }
    case 'suspend': {
      if (state.status !== 'Active') throw new Error('garden is not running');
      if (senderStatus !== 'Active') throw new Error('only an active validator can report an absence');
      if (leaderKey !== sender) throw new Error('an absence report counts only from the leader of the block it stands in');
      if (kind.target === hostKey) throw new Error('the host is never suspended; its absence freezes the Garden');
      if (kind.target === sender || !isActive(state, kind.target)) throw new Error('suspend target must be another active validator');
      state.validators[kind.target].status = 'Suspended';
      break;
    }
    case 'publish': {
      if (state.status !== 'Active') throw new Error('garden is not running; nothing can be published now');
      if (senderStatus !== 'Active') throw new Error('only an active validator can publish');
      const key = objectKey(kind.contentId, sender);
      if (state.objects[key]) throw new Error('this validator already published this content');
      const used = state.published[sender] ?? 0;
      const after = used + Math.max(kind.size, MIN_PUBLICATION_CHARGE);
      if (after > limits.maxPublishedBytesPerValidator) throw new Error(`this validator used ${used} of its share of ${limits.maxPublishedBytesPerValidator} bytes; the publication does not fit`);
      const id = await txId(signed.tx);
      const object = { contentId: kind.contentId, kind: kind.kind, author: sender, size: kind.size, txId: id, height };
      state.published[sender] = after;
      state.objects[key] = { ...object, leaf: await objectLeaf(object) };
      break;
    }
  }
  state.nonces[sender] = expected + 1;
  if (state.validators[sender]) state.orphans = state.orphans.filter((item) => item !== sender);
}

/** Choose the next block's transactions from `pool`, in pool order. Returns
 * the chosen ones, the ids that can never be valid again, and the state after. */
async function selectTxs(state: State, pool: SignedTx[], room: number, time: number) {
  const limits = state.genesis.limits;
  const height = state.height + 1;
  const scratch = cloneState(state);
  const chosen: SignedTx[] = [];
  const dead: string[] = [];
  const perSender = new Map<Key, number>();
  for (const signed of pool) {
    if (chosen.length >= room) break;
    const used = perSender.get(signed.tx.sender) ?? 0;
    if (used >= limits.maxSenderTxsPerBlock) continue;
    const expected = nextNonce(scratch, signed.tx.sender);
    if (signed.tx.nonce > expected) continue;
    try {
      await applyTx(scratch, signed, height, null, time);
      perSender.set(signed.tx.sender, used + 1);
      chosen.push(signed);
    } catch {
      if (signed.tx.nonce < expected || state.status === 'Active') dead.push(await txId(signed.tx));
    }
  }
  return { chosen, dead, next: scratch };
}

/** The transactions the leader `me` puts in the next block: what the pool
 * offers, and a report for each validator in `absent`. Reports are counted
 * first so a full pool never pushes one out, and written last. With an empty
 * pool the block carries the reports alone. */
export async function assemble(state: State, pool: SignedTx[], me: Key, absent: Key[], signReport: (tx: Tx) => Promise<SignedTx | null>, time: number) {
  const hostKey = host(state);
  const wanted = [...new Set(absent)].filter((key) => key !== hostKey && key !== me && isActive(state, key)).sort(compare);
  const blockRoom = state.genesis.limits.maxBlockTxs;
  const reserved = Math.min(wanted.length, blockRoom - 1);
  const { chosen, dead, next } = await selectTxs(state, pool, blockRoom - reserved, time);
  // A block may carry only absence reports: an idle Garden still drops a validator that went away, so its share is repaired.
  if ((!chosen.length && !wanted.length) || next.status !== 'Active' || !isActive(next, me)) return { txs: chosen, dead };
  const height = state.height + 1;
  for (const target of wanted.slice(0, reserved)) {
    if (!isActive(next, target)) continue;
    const report = await signReport({ chainId: state.genesis.chainId, sender: me, nonce: nextNonce(next, me), kind: { type: 'suspend', target } });
    if (!report) continue;
    try { await applyTx(next, report, height, me, time); chosen.push(report); } catch { /* A report the block cannot carry is left out. */ }
  }
  return { txs: chosen, dead };
}

/** Run the block-level rules and every transaction on a copy. */
async function execute(state: State, txs: SignedTx[], leaderKey: Key, time: number) {
  const limits = state.genesis.limits;
  if (state.status === 'Retired') throw new Error('garden is retired; it has no next block');
  if (state.status === 'Frozen') {
    const first = txs[0];
    if (!first || first.tx.sender !== host(state) || first.tx.kind.type !== 'resume') throw new Error('garden is frozen until the host returns');
  }
  if (!txs.length) throw new Error('a Garden block carries at least one transaction');
  if (txs.length > limits.maxBlockTxs) throw new Error(`block carries ${txs.length} transactions, the limit is ${limits.maxBlockTxs}`);
  const charged = Math.max(1, limits.maxBlockTxs * TX_CHARGE_BYTES + limits.maxValidators * VOTE_CHARGE_BYTES);
  if ((state.height + 1) * charged > MAX_RETAINED_CHAIN_BYTES) throw new Error(`block would take retained Garden chain past ${MAX_RETAINED_CHAIN_BYTES} bytes`);
  const perSender = new Map<Key, number>();
  const next = cloneState(state);
  const height = state.height + 1;
  for (const signed of txs) {
    if (signed.tx.kind.type === 'suspend') {
      if (!isActive(state, signed.tx.kind.target)) throw new Error('an absence report names a validator of this block, not of the last');
    } else {
      const used = (perSender.get(signed.tx.sender) ?? 0) + 1;
      perSender.set(signed.tx.sender, used);
      if (used > limits.maxSenderTxsPerBlock) throw new Error(`one sender has more than ${limits.maxSenderTxsPerBlock} transactions in a block`);
    }
    await applyTx(next, signed, height, leaderKey, time);
  }
  if (!(await electorate(state, txs)).length) throw new Error('block leaves nobody to finalize it');
  return next;
}

/** Execute `txs` on a copy and build the header that commits to the result. */
/** The timestamp a block proposed at `time` carries: after the last block, and never far past it. */
export const blockTime = (state: State, time: number) => Math.min(Math.max(time, state.lastTimestamp + 1), state.lastTimestamp + MAX_BLOCK_TIMESTAMP_STEP_MS);
export async function buildHeader(state: State, txs: SignedTx[], proposer: Key, round: number, time: number) {
  const timestamp = blockTime(state, time);
  const next = await execute(state, txs, proposer, timestamp);
  const content = await contentRoot(next);
  const header: Header = {
    chainId: state.genesis.chainId, height: state.height + 1, round, parent: state.lastHash, proposer,
    timestamp,
    txRoot: await txRoot(txs), stateRoot: await stateRootOver(next, content), contentRoot: content,
    authoritySet: await authoritySetHash(state.genesis.chainId, await electorate(state, txs)),
    nextAuthoritySet: await authoritySetHash(state.genesis.chainId, active(next)), statusAfter: next.status,
  };
  return { header, next };
}
/** The part of block verification that costs one signature: the block
 * extends this chain and the leader of its round signed it. */
export async function checkHeader(state: State, block: Block) {
  blockSchema.parse(block);
  const header = block.header;
  if (header.chainId !== state.genesis.chainId) throw new Error('block is for another Garden');
  if (header.height !== state.height + 1) throw new Error(`block height is ${header.height}, expected ${state.height + 1}`);
  if (header.parent !== state.lastHash) throw new Error('block does not extend the finalized chain');
  if (header.timestamp <= state.lastTimestamp) throw new Error('block timestamp does not advance');
  if (header.timestamp > state.lastTimestamp + MAX_BLOCK_TIMESTAMP_STEP_MS) throw new Error('block timestamp moves the clock too far');
  if (leader(state, header.round) !== header.proposer) throw new Error('block proposer is not the leader of its round');
  if (!await verify({ hash: await headerHash(header) }, block.signature, header.proposer, TAG.block)) throw new Error('block proposer signature is invalid');
}
export async function signBlock(header: Header, key: CryptoKey) { return sign({ hash: await headerHash(header) }, key, TAG.block); }
/** Execute a block whose header passed `checkHeader` and return the state it leads to. */
export async function runBlock(state: State, block: Block) {
  const header = block.header;
  const { header: expected, next } = await buildHeader(state, block.txs, header.proposer, header.round, header.timestamp);
  if (await headerHash(expected) !== await headerHash(header)) throw new Error('block header does not match the executed transactions');
  next.height = header.height;
  next.lastHash = await headerHash(header);
  next.lastTimestamp = header.timestamp;
  return next;
}
/** More than two thirds of the electorate signed, and the host is among them. */
export async function verifyVotes(state: State, block: Block, votes: Vote[]) {
  const voters = new Set(await electorate(state, block.txs));
  if (votes.length > voters.size) throw new Error(`commit carries ${votes.length} votes for an electorate of ${voters.size}`);
  const signers = new Set<Key>();
  for (const vote of votes) {
    if (!voters.has(vote.voter)) throw new Error('vote from outside the electorate');
    if (signers.has(vote.voter)) throw new Error('commit carries more than one vote of a validator');
    await verifyVote(vote, block.header);
    signers.add(vote.voter);
  }
  if (!signers.has(host(state))) throw new Error('block is not signed by the host');
  const needed = quorum(voters.size);
  if (signers.size < needed) throw new Error(`block has ${signers.size} of the ${needed} votes it needs`);
}
/** Verify a finalized block: votes are counted before the block is executed. */
export async function applyCommit(state: State, commit: Commit) {
  commitSchema.parse(commit);
  await checkHeader(state, commit.block);
  await verifyVotes(state, commit.block, commit.votes);
  return runBlock(state, commit.block);
}

/** The finalized chain a validator holds: the state and every commit. */
export class Ledger {
  state: State;
  commits: Commit[] = [];
  private index = new Map<string, { height: number; index: number }>();
  private constructor(state: State) { this.state = state; }
  static async create(genesis: Genesis) { return new Ledger(await genesisState(genesis)); }
  /** Rebuild a ledger from this device's own encrypted records: the saved
   * state at some height, and every commit. Commits after the saved state are
   * executed again; a saved state that does not end on its commit is not used. */
  static async load(genesis: Genesis, commits: Commit[], saved: State | null) {
    const ledger = await Ledger.create(genesis);
    let start = 0;
    if (saved && saved.height <= commits.length && saved.genesisHash === ledger.state.genesisHash
      && (saved.height === 0 || await headerHash(commits[saved.height - 1].block.header) === saved.lastHash)) {
      // Blocks under the saved state are not executed again, so their electorates are not known here.
      for (const commit of commits.slice(0, saved.height)) await ledger.record(commit, null);
      ledger.state = cloneState(saved);
      start = saved.height;
    }
    for (const commit of commits.slice(start)) {
      if (commit.block.header.height !== ledger.state.height + 1) break;
      await ledger.replay(commit);
    }
    return ledger;
  }
  /** Blocks this device executed and checked itself, from votes to state root. */
  executed = 0;
  async append(commit: Commit) {
    const next = await applyCommit(this.state, commit);
    await this.record(commit, await electorate(this.state, commit.block.txs));
    this.state = next;
    this.executed += 1;
  }
  /** Append a commit this device verified before and stored encrypted. Its
   * execution is repeated so the state is rebuilt, not trusted. */
  async replay(commit: Commit) {
    const next = await runBlock(this.state, commit.block);
    await this.record(commit, await electorate(this.state, commit.block.txs));
    this.state = next;
  }
  /** The electorate of every block, as Budlum's PoA adapter needs it; null when it is not known on this device. */
  electorates: (Key[] | null)[] = [];
  private async record(commit: Commit, voters: Key[] | null) {
    this.electorates.push(voters);
    for (const [index, signed] of commit.block.txs.entries()) this.index.set(await txId(signed.tx), { height: commit.block.header.height, index });
    this.commits.push(commit);
  }
  locate(id: string) { return this.index.get(id) ?? null; }
  commitAt(height: number) { return this.commits[height - 1] ?? null; }
}
