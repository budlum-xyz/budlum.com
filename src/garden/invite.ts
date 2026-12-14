/**
 * The Garden Web invite: one line of text, which is also the QR content.
 *
 *   budlum-garden-web:1?chain=<hex>&genesis=<hex>&token=<hex>&peer=<key>&peer=<key>
 *
 * * `chain` and `genesis` name the Garden. A joiner fetches the genesis from
 *   any peer and refuses it unless it hashes to `genesis`.
 * * `token` is the invite secret. The genesis carries the public key derived
 *   from it, and a join request must be signed by the matching secret key.
 * * `peer` lists validators to reach first: the host, then other members.
 *   Any one of them is enough to enter the Garden.
 */
import { chainIdSchema, genesisHash, inviteKeyPair, keySchema, verifyGardenChain, verifyGenesis, type Genesis, type Key } from './chain.ts';
import { decode64, encode64 } from './crypto.ts';

const PREFIX = 'budlum-garden-web:1?';
const MAX_INVITE_BYTES = 4096;
export const MAX_INVITE_PEERS = 8;

export type Invite = { chainId: string; genesis: string; token: string; peers: Key[] };

function check(invite: Invite) {
  verifyGardenChain(invite.chainId);
  if (!chainIdSchema.safeParse(invite.chainId).success) throw new Error('This invitation does not name a Garden.');
  if (!/^[a-f0-9]{64}$/.test(invite.genesis) || !/^[a-f0-9]{64}$/.test(invite.token)) throw new Error('Paste a valid Garden Web invitation.');
  if (!invite.peers.length || invite.peers.length > MAX_INVITE_PEERS) throw new Error(`An invitation carries 1 to ${MAX_INVITE_PEERS} peers.`);
  if (new Set(invite.peers).size !== invite.peers.length || invite.peers.some((peer) => !keySchema.safeParse(peer).success)) throw new Error('This invitation lists an invalid peer.');
  return invite;
}
export function inviteLine(invite: Invite) {
  check(invite);
  return `${PREFIX}chain=${invite.chainId}&genesis=${invite.genesis}&token=${invite.token}` + invite.peers.map((peer) => '&peer=' + peer).join('');
}
export function inviteURL(invite: Invite, baseURL: string) {
  return baseURL.split('#')[0] + '#invite=' + encode64(new TextEncoder().encode(inviteLine(invite)));
}
function parseLine(line: string): Invite {
  if (line.length > MAX_INVITE_BYTES) throw new Error('This invitation is too long.');
  if (!line.startsWith(PREFIX)) throw new Error('Paste a valid Garden Web invitation.');
  let chainId: string | null = null, genesis: string | null = null, token: string | null = null;
  const peers: string[] = [];
  for (const pair of line.slice(PREFIX.length).split('&')) {
    const at = pair.indexOf('=');
    if (at < 1) throw new Error('Paste a valid Garden Web invitation.');
    const name = pair.slice(0, at), value = pair.slice(at + 1);
    if (name === 'chain' && chainId === null) chainId = value;
    else if (name === 'genesis' && genesis === null) genesis = value;
    else if (name === 'token' && token === null) token = value;
    else if (name === 'peer') peers.push(value);
    else throw new Error('This invitation has an unknown or repeated field.');
  }
  if (chainId === null || genesis === null || token === null) throw new Error('This invitation is incomplete.');
  return check({ chainId, genesis, token, peers });
}
/** Read an invitation from a link, a code or the line itself. */
export function parseInvite(input: string): Invite {
  let value = input.trim();
  if (value.length > MAX_INVITE_BYTES * 2) throw new Error('This invitation is too long.');
  if (value.startsWith('budlum://') || value.startsWith('budlum-garden:')) throw new Error('This is an Android Garden invitation. Ask for a Garden Web invitation.');
  if (value.startsWith(PREFIX)) return parseLine(value);
  if (/^https?:\/\//.test(value)) {
    try { value = new URLSearchParams(new URL(value).hash.slice(1)).get('invite') || ''; }
    catch { throw new Error('Paste a valid Garden Web invitation.'); }
  } else if (value.startsWith('invite=')) value = value.slice('invite='.length);
  let line: string;
  try { line = new TextDecoder('utf-8', { fatal: true }).decode(decode64(value, MAX_INVITE_BYTES)); }
  catch { throw new Error('Paste a valid Garden Web invitation.'); }
  if (line.startsWith('budlum-garden:')) throw new Error('This is an Android Garden invitation. Ask for a Garden Web invitation.');
  return parseLine(line);
}
/** Check a genesis fetched from a peer against this invite. */
export async function inviteAccepts(invite: Invite, genesis: Genesis) {
  await verifyGenesis(genesis);
  if (genesis.chainId !== invite.chainId || await genesisHash(genesis) !== invite.genesis) throw new Error('A peer sent a genesis that is not the one in the invitation.');
  if ((await inviteKeyPair(invite.token)).publicKey !== genesis.inviteKey) throw new Error('The invitation token does not belong to this Garden.');
}
