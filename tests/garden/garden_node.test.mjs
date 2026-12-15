/**
 * Tests of the node's defences, one per finding of docs/garden/AUDIT.md.
 * Each test drives the same function the node calls on the path the finding
 * traces, so a regression in that path fails here.
 */
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode64, randomBytes, toHex } from '../../src/garden/crypto.ts';
import { deriveChainId } from '../../src/garden/chain.ts';
import { encodeObject, encodeRecipe, gardenContentKey, sealObject } from '../../src/garden/bud/index.ts';
import { MAX_QR_BYTES, MAX_RECORD_BYTES, encodeRecord, fitInvite, inviteLink } from '../../src/garden/invite.ts';
import { utf8 } from '../../src/garden/bud/bytes.ts';
import {
  depositMatches, joinGarden, keepDeposit, newBudget, presenceFromAnotherDevice, spendBudget, timestampAcceptable,
} from '../../src/garden/node.ts';

/** A rendezvous the members chose; Garden compiles in none. */
const RELAY = 'peerjs://relay0.example.org/?key=garden';

const MINUTE = 60_000;

test('garden_audit_presence_echo: a presence signal of this key from before this session does not block it', () => {
  const started = 1_700_000_000_000;
  // An earlier session's signal, echoed back by a peer after a reload.
  assert.equal(presenceFromAnotherDevice(started - 2000, started, new Set()), false);
  // This session's own signal.
  assert.equal(presenceFromAnotherDevice(started + 4000, started, new Set([started + 4000])), false);
  // A signal of this key, made during this session but not here: another device.
  assert.equal(presenceFromAnotherDevice(started + 6000, started, new Set([started + 4000])), true);
});

test('garden_audit_stale_block: a block is signed only while its timestamp is near this clock', () => {
  const now = 1_700_000_000_000;
  assert.equal(timestampAcceptable(now, now, 2 * MINUTE, 10 * MINUTE), true);
  assert.equal(timestampAcceptable(now - 9 * MINUTE, now, 2 * MINUTE, 10 * MINUTE), true);
  // Back-dated to admit an invitation that has already expired.
  assert.equal(timestampAcceptable(now - 11 * MINUTE, now, 2 * MINUTE, 10 * MINUTE), false);
  assert.equal(timestampAcceptable(now + 3 * MINUTE, now, 2 * MINUTE, 10 * MINUTE), false);
});

async function encoded(length) {
  const key = await gardenContentKey(randomBytes(32), randomBytes(32));
  const object = await sealObject(randomBytes(length), key);
  const result = await encodeObject(object, 8);
  return { id: result.id, recipe: encodeRecipe(result.recipe) };
}

test('garden_audit_deposit_recipe: a deposit is kept only when its recipe is the one its content id names', async () => {
  const real = await encoded(3000);
  const other = await encoded(3000);
  assert.equal(await depositMatches(real.id, real.recipe), true);
  // A member deposits its own recipe under the author's content id.
  assert.equal(await depositMatches(real.id, other.recipe), false);
  assert.equal(await depositMatches(real.id, Uint8Array.of(1, 2, 3)), false);
});

test('garden_audit_deposit_eviction: one sender cannot push out the deposits of others', () => {
  const author = { recipe: new Uint8Array(10), pack: new Uint8Array(100), from: 'author' };
  let deposits = keepDeposit(new Map(), 'a'.repeat(64), author);
  // A flood from one member, under many content ids and under the author's.
  for (let i = 0; i < 200; i++) deposits = keepDeposit(deposits, toHex(randomBytes(32)), { recipe: new Uint8Array(10), pack: new Uint8Array(100), from: 'flood' });
  for (let i = 0; i < 5; i++) deposits = keepDeposit(deposits, 'a'.repeat(64), { recipe: new Uint8Array(10), pack: new Uint8Array(100), from: 'flood' });
  const all = [...deposits.values()].flat();
  assert.ok(all.includes(author), 'the author deposit is still kept');
  assert.ok(all.filter((item) => item.from === 'flood').length <= 8, 'a sender keeps at most its own share');
  assert.equal(deposits.get('a'.repeat(64)).filter((item) => item.from === 'flood').length, 1, 'one deposit per sender and object');
});

test('garden_audit_request_budget: a peer\'s requests and served bytes are limited', () => {
  const budget = newBudget(0);
  let allowed = 0;
  for (let i = 0; i < 1000; i++) if (spendBudget(budget, 10, 0)) allowed++;
  assert.equal(allowed, 40);
  // The next second refills requests.
  assert.equal(spendBudget(budget, 1010, 0), true);
  // Served bytes: 96 MiB a minute, then refused until the minute passes.
  assert.equal(spendBudget(budget, 1010, 96 * 1024 * 1024), true);
  assert.equal(spendBudget(budget, 1020, 1024), false);
  assert.equal(spendBudget(budget, 61_100, 1024), true);
});

const KEY = encode64(new Uint8Array(await crypto.subtle.exportKey('raw', (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])).publicKey)));
const CHAIN = await deriveChainId(KEY, '0'.repeat(16));
const invite = (relays) => ({
  version: 3, chainId: CHAIN, genesis: '1'.repeat(64), token: '2'.repeat(64), owner: KEY, host: KEY,
  expiresAt: Date.now() + 3_600_000, uses: 4, salt: '3'.repeat(16), proof: encode64(new Uint8Array(64)), peers: [KEY], relays,
});

test('garden_audit_serverless_invite: an invitation keeps its only relay, and one with none stays without', () => {
  const base = 'https://budlum.com/garden/';
  const many = fitInvite(invite([RELAY, 'peerjs://relay.example.org:9000/garden?key=garden', 'peerjs://relay2.example.org/x?key=y']), base);
  assert.ok(many.relays.includes(RELAY), 'the first relay is kept');
  assert.ok(encodeRecord(many).length <= MAX_RECORD_BYTES && utf8(inviteLink(many, base)).length <= MAX_QR_BYTES);
  assert.deepEqual(fitInvite(invite([]), base).relays, []);
});

test('garden_audit_serverless_join: a joiner uses exactly the relays of its invitation, none added', async () => {
  const vault = await joinGarden(invite([]));
  try {
    const record = await vault.garden();
    assert.deepEqual(record.relays, [], 'an invitation without a relay makes a Garden record without one');
  } finally { await vault.destroy(); }
});
