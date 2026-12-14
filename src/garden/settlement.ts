/**
 * The link between a Garden and Budlum.
 *
 * A Garden is a sovereign PoA domain: it registers in Budlum's domain registry
 * with the bridge turned off, and reports its finality with the votes its
 * validators signed. Nothing of value on Budlum depends on a Garden, and a
 * Garden mints and locks nothing.
 *
 * Registering and reporting are Budlum transactions, which a Budlum node
 * signs and sends. Garden Web holds no Budlum account, so it prepares what
 * such a node needs: the domain record and one finality packet per block,
 * both derived from the chain this device verified. A Budlum RPC endpoint,
 * when one is given, is only read: it says whether the domain is known and
 * how far its finality got.
 */
import { active, authoritySetHash, gardenDomainId, headerHash, type Commit, type DomainStatus, type Genesis, type State } from './chain.ts';

export const GARDEN_FINALITY_ADAPTER = 'poa-authority-quorum';

export type DomainRecord = {
  id: number; kind: 'PoA'; status: DomainStatus; domainChainId: string; operator: string;
  configHash: string; validatorSetHash: string; finalityAdapter: typeof GARDEN_FINALITY_ADAPTER;
  minConfirmations: 1; bridgeEnabled: false; blockHashScheme: 'Sha256'; stateRootScheme: 'Sha256'; txRootScheme: 'Sha256';
  lastCommittedHeight: number; lastCommittedHash: string; genesisStateRoot: string;
};
export type FinalityPacket = {
  domainId: number; domainChainId: string; height: number; blockHash: string; parent: string; stateRoot: string; txRoot: string;
  authoritySet: string; nextAuthoritySet: string; statusAfter: DomainStatus;
  proof: { kind: 'PoA'; authorities: string[]; signatures: { authority: string; signature: string }[] };
};

/** The Budlum domain record of a Garden as its host registers it. */
export async function domainRecord(genesis: Genesis, genesisHashValue: string): Promise<DomainRecord> {
  return {
    id: await gardenDomainId(genesis.chainId), kind: 'PoA', status: 'Active', domainChainId: genesis.chainId, operator: genesis.host,
    configHash: genesisHashValue, validatorSetHash: await authoritySetHash(genesis.chainId, [genesis.host]), finalityAdapter: GARDEN_FINALITY_ADAPTER,
    minConfirmations: 1, bridgeEnabled: false, blockHashScheme: 'Sha256', stateRootScheme: 'Sha256', txRootScheme: 'Sha256',
    lastCommittedHeight: 0, lastCommittedHash: genesisHashValue, genesisStateRoot: genesisHashValue,
  };
}
/** The finality packet of one finalized block: the electorate and the votes as they were signed. */
export async function finalityPacket(commit: Commit, electorateKeys: string[]): Promise<FinalityPacket> {
  const header = commit.block.header;
  const set = await authoritySetHash(header.chainId, electorateKeys);
  if (set !== header.authoritySet) throw new Error('the electorate does not match the block');
  return {
    domainId: await gardenDomainId(header.chainId), domainChainId: header.chainId, height: header.height, blockHash: await headerHash(header),
    parent: header.parent, stateRoot: header.stateRoot, txRoot: header.txRoot, authoritySet: header.authoritySet, nextAuthoritySet: header.nextAuthoritySet,
    statusAfter: header.statusAfter, proof: { kind: 'PoA', authorities: [...electorateKeys].sort(), signatures: commit.votes.map((vote) => ({ authority: vote.voter, signature: vote.signature })) },
  };
}
/** The status Budlum shows for the domain: what the chain says, Frozen while the host is away. */
export function domainStatus(state: State, hostPresent: boolean): DomainStatus {
  return state.status === 'Active' && !hostPresent ? 'Frozen' : state.status;
}
/** Everything a Budlum node needs to register this Garden and catch up its finality, from `from` on. */
export async function settlementBundle(state: State, commits: Commit[], electorates: (string[] | null)[], hostPresent: boolean, from = 1) {
  const record = await domainRecord(state.genesis, state.genesisHash);
  const packets: FinalityPacket[] = [];
  // A block whose electorate this device did not execute itself is left out: its packet comes from a member that did.
  for (let index = Math.max(0, from - 1); index < commits.length; index++) { const voters = electorates[index]; if (voters) packets.push(await finalityPacket(commits[index], voters)); }
  return { record: { ...record, status: domainStatus(state, hostPresent), validatorSetHash: await authoritySetHash(state.genesis.chainId, active(state)) }, packets };
}

export type DomainView = { known: boolean; status: DomainStatus | null; lastCommittedHeight: number | null; configMatches: boolean | null };
/**
 * Ask a Budlum node what it records for this Garden. Only the full Garden
 * identity counts: chain id, PoA kind, no bridge, the Garden adapter and the
 * genesis hash, never the 31-bit domain id alone.
 */
/** Reads a response body, giving up as soon as it passes the cap: a hostile node cannot fill the page's memory. */
async function readCapped(response: Response, cap: number) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > cap) { await reader.cancel().catch(() => undefined); throw new Error('The Budlum node answered too much.'); }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder().decode(all);
}

export async function readDomain(endpoint: string, genesis: Genesis, genesisHashValue: string, fetcher: typeof fetch = fetch): Promise<DomainView> {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error('Use an HTTPS Budlum RPC endpoint.');
  const id = await gardenDomainId(genesis.chainId);
  const response = await fetcher(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'bud_getDomainInfo', params: [id] }), signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`The Budlum node answered ${response.status}.`);
  const text = await readCapped(response, 65536);
  const body = JSON.parse(text) as { result?: Record<string, unknown> | null };
  const domain = body.result;
  if (!domain || typeof domain !== 'object') return { known: false, status: null, lastCommittedHeight: null, configMatches: null };
  const field = (...names: string[]) => names.map((name) => domain[name]).find((value) => value !== undefined);
  const chainId = String(field('domain_chain_id', 'domainChainId') ?? '');
  const ours = chainId === genesis.chainId || chainId === String(parseInt(genesis.chainId, 16));
  const kind = String(field('kind') ?? '');
  const adapter = String(field('finality_adapter', 'finalityAdapter') ?? '');
  const bridge = Boolean(field('bridge_enabled', 'bridgeEnabled'));
  if (!ours || kind !== 'PoA' || adapter !== GARDEN_FINALITY_ADAPTER || bridge) return { known: false, status: null, lastCommittedHeight: null, configMatches: null };
  const status = String(field('status') ?? '');
  const height = Number(field('last_committed_height', 'lastCommittedHeight'));
  const config = String(field('config_hash', 'configHash') ?? '').replace(/^0x/, '').toLowerCase();
  return { known: true, status: status === 'Active' || status === 'Frozen' || status === 'Retired' ? status : null, lastCommittedHeight: Number.isSafeInteger(height) ? height : null, configMatches: config === genesisHashValue };
}
