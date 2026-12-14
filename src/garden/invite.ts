/**
 * The Garden invite record: one packed record that every invite method
 * carries unchanged, the link, the QR code, the clipboard text and a
 * direct pairing.
 *
 *   https://<site>/garden/#join=<base64url record>
 *   budlum://garden/join#<base64url record>      (read as well)
 *
 * What the record carries, and why:
 *
 * * `version`: the Garden protocol. A device on another protocol refuses
 *   the record before it tries anything, and says why.
 * * `chainId` and `genesis` name the Garden. A joiner fetches the genesis
 *   from any member and refuses it unless it hashes to `genesis`.
 * * `token` is the secret that opens the door: the genesis carries only the
 *   public invite key derived from it, every channel proves it, and the
 *   members derive the Garden content key from it. It never reaches the chain.
 * * `owner` is the validator that handed the record out. Inviting is not a
 *   host privilege.
 * * `host` is the host's identity, not an address: a host that moves keeps
 *   its key and is found through any relay or member by that key.
 * * `expiresAt` and `uses` bound the record in time and in people; the chain
 *   counts the uses.
 * * `peers` lists where to knock: the host, other validators, then relays.
 * * `proof` is the owner's signature over the ticket; any validator checks
 *   it against the owner's key, which the chain already holds.
 */
import { GARDEN_PROTOCOL, chainIdSchema, genesisHash, inviteKeyPair, keySchema, ticketSchema, verifyGardenChain, verifyGenesis, type Genesis, type Key, type Ticket } from './chain.ts';
import { b64, concat, hex, Reader, u16, u64, unb64, unhex, utf8 } from './bud/bytes.ts';
import { decode64, encode64 } from './crypto.ts';

export const MAX_RECORD_BYTES = 512;
export const MAX_QR_BYTES = 640;
export const MAX_INVITE_PEERS = 8;
export const DEFAULT_INVITE_TTL_MS = 24 * 60 * 60 * 1000;
/** The public rendezvous a record names when its owner set no other. */
export const DEFAULT_RELAY = 'peerjs://0.peerjs.com/?key=peerjs';
const WEB_FRAGMENT = '#join=';
const APP_LINK = 'budlum://garden/join#';
const FIXED_BYTES = 1 + 8 + 32 + 32 + 32 + 32 + 8 + 2 + 8 + 64 + 1;
const PEER_KEY = 1;
const PEER_RELAY = 2;

export type Invite = {
  version: number; chainId: string; genesis: string; token: string; owner: Key; host: Key;
  expiresAt: number; uses: number; salt: string; proof: string;
  /** Validators to reach first, the host first. */
  peers: Key[];
  /** Rendezvous services that introduce two members, as `peerjs://host[:port]/path?key=k`. */
  relays: string[];
};

export function relayValid(relay: string) {
  try {
    const url = new URL(relay);
    return url.protocol === 'peerjs:' && /^[a-z0-9.-]{1,120}$/i.test(url.hostname) && relay.length <= 160 && !url.username && !url.password && !url.hash;
  } catch { return false; }
}
function check(invite: Invite) {
  if (invite.version !== GARDEN_PROTOCOL) throw new Error(`This invitation is for Garden protocol ${invite.version}; this device speaks protocol ${GARDEN_PROTOCOL}.`);
  verifyGardenChain(invite.chainId);
  if (!chainIdSchema.safeParse(invite.chainId).success) throw new Error('This invitation does not name a Garden.');
  if (!/^[a-f0-9]{64}$/.test(invite.genesis) || !/^[a-f0-9]{64}$/.test(invite.token)) throw new Error('This is not a valid Garden invitation.');
  if (!keySchema.safeParse(invite.owner).success || !keySchema.safeParse(invite.host).success) throw new Error('This invitation names an invalid validator.');
  if (!ticketSchema.safeParse(ticketOf(invite)).success) throw new Error('This invitation is malformed.');
  if (invite.peers.length + invite.relays.length > MAX_INVITE_PEERS || new Set(invite.peers).size !== invite.peers.length || invite.peers.some((peer) => !keySchema.safeParse(peer).success)) throw new Error('This invitation lists an invalid peer.');
  if (invite.relays.some((relay) => !relayValid(relay))) throw new Error('This invitation lists an invalid relay.');
  return invite;
}
/** The ticket a join transaction carries. */
export function ticketOf(invite: Invite): Ticket {
  return { owner: invite.owner, expiresAt: invite.expiresAt, uses: invite.uses, salt: invite.salt, proof: invite.proof };
}

export function encodeRecord(invite: Invite) {
  check(invite);
  const peers = [
    ...invite.peers.map((peer) => concat(Uint8Array.of(PEER_KEY), decode64(peer, 32))),
    ...invite.relays.map((relay) => { const bytes = utf8(relay); return concat(Uint8Array.of(PEER_RELAY, bytes.length), bytes); }),
  ];
  const record = concat(
    Uint8Array.of(invite.version), unhex(invite.chainId), unhex(invite.genesis), unhex(invite.token), decode64(invite.owner, 32), decode64(invite.host, 32),
    u64(invite.expiresAt), u16(invite.uses), unhex(invite.salt), decode64(invite.proof, 64), Uint8Array.of(peers.length), ...peers,
  );
  if (record.length > MAX_RECORD_BYTES) throw new Error('This invitation is too long.');
  return record;
}
export function decodeRecord(bytes: Uint8Array): Invite {
  if (bytes.length > MAX_RECORD_BYTES || bytes.length < FIXED_BYTES) throw new Error('This is not a valid Garden invitation.');
  const reader = new Reader(bytes);
  const version = reader.u8();
  if (version !== GARDEN_PROTOCOL) throw new Error(`This invitation is for Garden protocol ${version}; this device speaks protocol ${GARDEN_PROTOCOL}.`);
  const invite: Invite = {
    version, chainId: hex(reader.take(8)), genesis: hex(reader.take(32)), token: hex(reader.take(32)), owner: encode64(reader.take(32)), host: encode64(reader.take(32)),
    expiresAt: reader.u64(), uses: reader.u16(), salt: hex(reader.take(8)), proof: encode64(reader.take(64)), peers: [], relays: [],
  };
  const total = reader.u8();
  for (let i = 0; i < total; i++) {
    const type = reader.u8();
    if (type === PEER_KEY) invite.peers.push(encode64(reader.take(32)));
    else if (type === PEER_RELAY) invite.relays.push(new TextDecoder('utf-8', { fatal: true }).decode(reader.take(reader.u8())));
    else throw new Error('This invitation lists an unknown kind of peer.');
  }
  reader.end();
  return check(invite);
}

/** The web link of a record. `base` is the Garden page, such as `https://budlum.com/garden/`. */
export function inviteLink(invite: Invite, base: string) {
  return base.split('#')[0] + WEB_FRAGMENT + b64(encodeRecord(invite));
}
/** The QR content: the link itself, so a phone's own camera opens the Garden page. */
export const inviteQr = inviteLink;
/** What the share button sends: the Garden page, then the link. */
export function shareText(invite: Invite, base: string) {
  return `${base.split('#')[0]}\n${inviteLink(invite, base)}`;
}
/** Drop extra relays, then the last peers, until the record and the QR content fit their ceilings. */
export function fitInvite(invite: Invite, base: string): Invite {
  const fitted = { ...invite, peers: [...invite.peers], relays: [...invite.relays] };
  // The last relay is kept: an invitation that lists one would otherwise leave its
  // reader without the first contact its maker chose.
  while (fitted.relays.length > 1 && fitted.peers.length + fitted.relays.length > MAX_INVITE_PEERS) fitted.relays.pop();
  while (fitted.peers.length > 1 && fitted.peers.length + fitted.relays.length > MAX_INVITE_PEERS) fitted.peers.pop();
  const size = () => { const record = encodeRecord(fitted); return { record: record.length, qr: utf8(inviteLink(fitted, base)).length }; };
  for (let measured = size(); measured.record > MAX_RECORD_BYTES || measured.qr > MAX_QR_BYTES; measured = size()) {
    if (fitted.relays.length > 1) fitted.relays.pop();
    else if (fitted.peers.length > 1) fitted.peers.pop();
    else throw new Error('This invitation does not fit in a QR code.');
  }
  return fitted;
}

/** Read an invitation from a link, a QR payload, pasted text or the bare record. */
export function parseInvite(input: string): Invite {
  const value = input.trim();
  if (value.length > 4 * MAX_QR_BYTES) throw new Error('This invitation is too long.');
  let encoded: string | null = null;
  const fragment = value.indexOf(WEB_FRAGMENT);
  if (value.startsWith(APP_LINK)) encoded = value.slice(APP_LINK.length);
  else if (fragment >= 0 && /^https?:\/\//.test(value)) encoded = value.slice(fragment + WEB_FRAGMENT.length);
  else if (/^[A-Za-z0-9_-]+$/.test(value)) encoded = value;
  else {
    // A shared message: the page address on one line and the link on the next.
    const line = value.split(/\s+/).find((part) => part.startsWith(APP_LINK) || part.includes(WEB_FRAGMENT));
    if (line) return parseInvite(line);
  }
  if (!encoded) throw new Error('Paste a Garden invitation link.');
  let bytes: Uint8Array;
  try { bytes = unb64(encoded, MAX_RECORD_BYTES); } catch { throw new Error('This is not a valid Garden invitation.'); }
  return decodeRecord(bytes);
}
/** True when `text` holds a Garden invitation, without saying why not. */
export function looksLikeInvite(text: string) { try { parseInvite(text); return true; } catch { return false; } }

/** Why this device should not try the invitation now, or null. */
export function inviteProblem(invite: Invite, now = Date.now()) {
  if (invite.version !== GARDEN_PROTOCOL) return `This invitation is for Garden protocol ${invite.version}; this device speaks protocol ${GARDEN_PROTOCOL}.`;
  if (now > invite.expiresAt) return 'This invitation has expired. Ask for a new one.';
  return null;
}
/** Check a genesis fetched from a peer against this invitation. */
export async function inviteAccepts(invite: Pick<Invite, 'chainId' | 'genesis' | 'token'>, genesis: Genesis) {
  await verifyGenesis(genesis);
  if (genesis.chainId !== invite.chainId || await genesisHash(genesis) !== invite.genesis) throw new Error('A peer sent a genesis that is not the one in the invitation.');
  if ((await inviteKeyPair(invite.token)).publicKey !== genesis.inviteKey) throw new Error('The invitation secret does not belong to this Garden.');
}
