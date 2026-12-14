import { z } from 'zod';
import { canonical, decode64, hash } from './crypto.ts';
import { chainIdSchema, commitSchema, genesisHash, genesisSchema, inviteKeyPair, keySchema, Ledger, signedTxSchema, verifyGenesis } from './chain.ts';
import type { Profile } from './types.ts';

export const gardenRecordSchema = z.object({
  v: z.literal(2), chainId: chainIdSchema, genesisHash: z.string().regex(/^[a-f0-9]{64}$/), token: z.string().regex(/^[a-f0-9]{64}$/),
  peers: z.array(keySchema).min(1).max(8), genesis: genesisSchema.nullable(), title: z.string().max(256),
  joinedAt: z.number().int().nonnegative(), updatedAt: z.number().int().nonnegative(),
}).strict();

/** Check every Garden record of a decrypted backup before any of it is stored:
 * the genesis matches its invite, the chain replays from genesis with every
 * signature and vote checked, and every object hashes to its id. */
export async function validateBackupContents(records: Map<string, unknown>, profile: Profile) {
  const gardens = new Map<string, z.infer<typeof gardenRecordSchema>>();
  for (const [key, value] of records) {
    if (!key.startsWith('garden:')) continue;
    const record = gardenRecordSchema.parse(value);
    if (key !== 'garden:' + record.chainId) throw new Error('The backup contains an invalid Garden.');
    if (record.genesis) {
      await verifyGenesis(record.genesis);
      if (record.genesis.chainId !== record.chainId || await genesisHash(record.genesis) !== record.genesisHash || (await inviteKeyPair(record.token)).publicKey !== record.genesis.inviteKey) throw new Error('The backup contains an invalid Garden.');
    }
    gardens.set(record.chainId, record);
  }
  const commits = new Map<string, z.infer<typeof commitSchema>[]>();
  const snapshots = new Map<string, unknown>();
  for (const [key, value] of records) {
    const [kind, chainId, item] = key.split(':');
    if (!['commit', 'state', 'pool', 'object'].includes(kind)) continue;
    const garden = gardens.get(chainId);
    if (!garden) throw new Error('The backup contains content without a Garden.');
    if (kind === 'commit') {
      const commit = commitSchema.parse(value);
      if (commit.block.header.chainId !== chainId || commit.block.header.height !== Number(item)) throw new Error('The backup chain is inconsistent.');
      commits.set(chainId, [...(commits.get(chainId) || []), commit]);
    } else if (kind === 'state') snapshots.set(chainId, value);
    else if (kind === 'pool') {
      const pool = z.array(signedTxSchema).max(4096).parse(value);
      if (pool.some((signed) => signed.tx.chainId !== chainId || signed.tx.sender !== profile.publicKey)) throw new Error('The backup contains invalid pending content.');
    } else {
      const bytes = decode64(z.object({ bytes: z.string() }).strict().parse(value).bytes, 16 * 1024 * 1024);
      if (await hash(bytes) !== item) throw new Error('A backup object could not be verified.');
    }
  }
  for (const [chainId, garden] of gardens) {
    const chain = (commits.get(chainId) || []).sort((a, b) => a.block.header.height - b.block.header.height);
    const snapshot = snapshots.get(chainId);
    if ((chain.length || snapshot) && !garden.genesis) throw new Error('The backup chain has no genesis.');
    if (!garden.genesis) continue;
    const ledger = await Ledger.create(garden.genesis);
    let matched = !snapshot;
    const wanted = snapshot ? z.object({ state: z.object({ height: z.number().int().nonnegative() }).passthrough() }).strict().parse(snapshot) : null;
    for (const commit of chain) {
      await ledger.append(commit);
      if (wanted && ledger.state.height === wanted.state.height) matched = canonical(ledger.state) === canonical(wanted.state);
    }
    if (wanted && wanted.state.height === 0) matched = canonical(ledger.state) === canonical(wanted.state);
    if (!matched) throw new Error('The backup chain state could not be verified.');
  }
}
