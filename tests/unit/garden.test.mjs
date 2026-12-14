import 'fake-indexeddb/auto';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { canonical, decode64, encode64, fromHex, hash, keyPairFromSeed, objectId, passwordKey, randomBytes, seal, sign, toHex, unseal, verify } from '../../src/garden/crypto.ts';
import {
  Ledger, active, applyCommit, assemble, buildHeader, defaultLimits, deriveChainId, electorate, genesisHash, holders, holdersFor, inviteKeyPair,
  leader, makeGenesis, quorum, signBlock, signJoin, signTx, signVote, smallNetworkPlacement, txId, verifyGenesis, verifyJoin,
} from '../../src/garden/chain.ts';
import { inviteAccepts, inviteLine, inviteURL, parseInvite } from '../../src/garden/invite.ts';
import { GardenVault, commitKey, savedProfile, deleteSavedData } from '../../src/garden/vault.ts';
import { createGarden, joinGarden, validatorName } from '../../src/garden/node.ts';
import { imageType } from '../../src/garden/images.ts';

const passphrase = 'a test-only garden passphrase';
const image = new Uint8Array(await readFile(new URL('../../public/assets/grid-idle.png', import.meta.url)));
beforeEach(deleteSavedData);
after(deleteSavedData);

async function identity(name) {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const key = encode64(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)));
  return { name, key, privateKey: keys.privateKey };
}
const people = await Promise.all(['Host', 'Ada', 'Bo', 'Cem', 'Dee'].map(identity));
const [hostId, ada, bo, cem] = people;
const byKey = new Map(people.map((person) => [person.key, person]));
const token = toHex(randomBytes(32));
const asFile = (value) => new File([typeof value === 'string' ? value : JSON.stringify(value)], 'garden-backup.json', { type: 'application/json' });
function altered(value) { return (value[0] === 'A' ? 'B' : 'A') + value.slice(1); }

async function genesisFor(admission = 'direct', overrides = {}) {
  return makeGenesis({ title: 'Protocol test', host: hostId.key, hostName: 'Host', createdAt: 1_700_000_000_000, nonce: toHex(randomBytes(8)), token, limits: { ...defaultLimits(admission), ...overrides } });
}
async function tx(ledger, person, kind) {
  const state = ledger.state;
  const nonce = state.nonces[person.key] ?? 0;
  return signTx({ chainId: state.genesis.chainId, sender: person.key, nonce, kind }, person.privateKey, person.key);
}
async function joinTx(ledger, person) {
  return tx(ledger, person, { type: 'join', name: person.name, inviteSignature: await signJoin(token, ledger.state.genesis.chainId, person.key) });
}
/** Build the next block by its round-0 leader and collect votes from `voters` (default: the whole electorate). */
async function commitFor(ledger, txs, voters = null, round = 0) {
  const state = ledger.state;
  const proposer = byKey.get(leader(state, round));
  const { header } = await buildHeader(state, txs, proposer.key, round, state.lastTimestamp + 1000);
  const block = { header, txs, signature: await signBlock(header, proposer.privateKey) };
  const electors = voters ?? await electorate(state, txs);
  const votes = await Promise.all(electors.map((key) => signVote(header, byKey.get(key).privateKey, key)));
  return { block, votes };
}
async function finalize(ledger, txs, voters) {
  const commit = await commitFor(ledger, txs, voters);
  await ledger.append(commit);
  return commit;
}
/** A Garden with the host and `members` active. */
async function garden(members = [ada, bo, cem], admission = 'direct') {
  const ledger = await Ledger.create(await genesisFor(admission));
  for (const person of members) await finalize(ledger, [await joinTx(ledger, person)]);
  return ledger;
}

test('canonical encoding and signatures do not depend on key order, and are bound to their domain', async () => {
  const first = { z: [{ b: 2, a: 1 }], A: 'case', a: 'lowercase' };
  const second = { a: 'lowercase', A: 'case', z: [{ a: 1, b: 2 }] };
  assert.equal(canonical(first), canonical(second));
  assert.equal(await objectId(first), await objectId(second));
  const signature = await sign(first, ada.privateKey, 'vote');
  assert.equal(await verify(second, signature, ada.key, 'vote'), true);
  assert.equal(await verify(second, signature, ada.key, 'block'), false);
  assert.equal(await verify({ ...second, a: 'changed' }, signature, ada.key, 'vote'), false);
  assert.equal(await verify(second, signature, bo.key, 'vote'), false);
  assert.throws(() => canonical({ value: 2 ** 60 }));
});

test('base64url encoding is lossless and rejects invalid or oversized input', () => {
  const bytes = randomBytes(8000);
  assert.deepEqual(decode64(encode64(bytes), bytes.length), bytes);
  assert.throws(() => decode64(encode64(bytes), 20));
  assert.throws(() => decode64('not valid base64!'));
});

test('encryption uses fresh nonces and authenticates content and record context', async () => {
  const key = await passwordKey('a test password', encode64(randomBytes(16)), 1000);
  const value = { text: 'private' };
  const first = await seal(value, key, 'first-record');
  const second = await seal(value, key, 'first-record');
  assert.notEqual(first.iv, second.iv);
  assert.deepEqual(await unseal(first, key, 'first-record'), value);
  await assert.rejects(unseal(first, key, 'other-record'));
  await assert.rejects(unseal({ ...first, data: altered(first.data) }, key, 'first-record'));
});

test('a key pair from a seed is deterministic and signs for its public key', async () => {
  const seed = randomBytes(32);
  const one = await keyPairFromSeed(seed);
  const two = await keyPairFromSeed(seed.slice());
  assert.equal(one.publicKey, two.publicKey);
  assert.notEqual((await keyPairFromSeed(randomBytes(32))).publicKey, one.publicKey);
  assert.equal(await verify({ a: 1 }, await sign({ a: 1 }, one.privateKey, 'join'), one.publicKey, 'join'), true);
  await assert.rejects(keyPairFromSeed(randomBytes(31)));
});

test('a genesis derives its chain id from host and nonce and is refused when changed', async () => {
  const genesis = await genesisFor();
  assert.match(genesis.chainId, /^4741[a-f0-9]{12}$/);
  assert.equal(genesis.chainId, await deriveChainId(genesis.host, genesis.nonce));
  assert.equal(genesis.inviteKey, (await inviteKeyPair(token)).publicKey);
  await verifyGenesis(genesis);
  await assert.rejects(verifyGenesis({ ...genesis, host: ada.key }));
  await assert.rejects(verifyGenesis({ ...genesis, title: '' }));
  await assert.rejects(verifyGenesis({ ...genesis, title: 'a'.repeat(65) }));
  await assert.rejects(verifyGenesis({ ...genesis, limits: { ...genesis.limits, maxValidators: 0 } }));
  assert.notEqual(await genesisHash(genesis), await genesisHash({ ...genesis, createdAt: genesis.createdAt + 1 }));
});

test('invitations round-trip through lines, codes and fragment-only links and are checked against the genesis', async () => {
  const genesis = await genesisFor();
  const invite = { chainId: genesis.chainId, genesis: await genesisHash(genesis), token, peers: [hostId.key, ada.key] };
  assert.deepEqual(parseInvite(inviteLine(invite)), invite);
  const url = inviteURL(invite, 'https://budlum.com/garden/');
  assert.equal(new URL(url).search, '');
  assert.deepEqual(parseInvite(url), invite);
  assert.deepEqual(parseInvite(new URL(url).hash.slice('#invite='.length)), invite);
  assert.deepEqual(parseInvite(new URL(url).hash.slice(1)), invite);
  await inviteAccepts(invite, genesis);
  await assert.rejects(inviteAccepts({ ...invite, token: toHex(randomBytes(32)) }, genesis), /token/);
  await assert.rejects(inviteAccepts({ ...invite, genesis: 'b'.repeat(64) }, genesis));
  assert.throws(() => parseInvite('budlum://garden/join?x=1'), /Android/);
  assert.throws(() => parseInvite('not an invitation'));
  assert.throws(() => parseInvite(inviteLine(invite) + '&extra=1'));
  assert.throws(() => inviteLine({ ...invite, peers: [] }));
  assert.throws(() => inviteLine({ ...invite, peers: [ada.key, ada.key] }));
  assert.throws(() => inviteLine({ ...invite, chainId: '0000b0cd0000aaaa' }));
});

test('a join is signed by the invite key and bound to the chain and the joiner', async () => {
  const genesis = await genesisFor();
  const signature = await signJoin(token, genesis.chainId, ada.key);
  assert.equal(await verifyJoin(genesis, ada.key, signature), true);
  assert.equal(await verifyJoin(genesis, bo.key, signature), false);
  assert.equal(await verifyJoin(genesis, ada.key, await signJoin(toHex(randomBytes(32)), genesis.chainId, ada.key)), false);
});

test('members join with the invite, and a block is final with more than two thirds including the host', async () => {
  const ledger = await garden([ada, bo]);
  assert.deepEqual(active(ledger.state), [hostId.key, ada.key, bo.key].sort());
  assert.equal(ledger.state.height, 2);
  assert.equal(quorum(3), 3);
  assert.equal(quorum(4), 3);
  await finalize(ledger, [await joinTx(ledger, cem)]);
  assert.equal(active(ledger.state).length, 4);
  const publish = await tx(ledger, ada, { type: 'publish', kind: 'message', contentId: await hash(new TextEncoder().encode('hi')), size: 2, mime: 'application/vnd.budlum.garden-text+json', caption: '' });
  const withoutHost = await commitFor(ledger, [publish], [ada.key, bo.key, cem.key]);
  await assert.rejects(applyCommit(ledger.state, withoutHost), /host/);
  const tooFew = await commitFor(ledger, [publish], [hostId.key, ada.key]);
  await assert.rejects(applyCommit(ledger.state, tooFew), /votes/);
  await ledger.append(await commitFor(ledger, [publish], [hostId.key, ada.key, cem.key]));
  assert.equal(ledger.locate(await txId(publish.tx))?.height, 4);
  assert.equal(Object.values(ledger.state.objects).length, 1);
  assert.equal(ledger.state.published[ada.key], 4096);
});

test('a block is refused unless its round leader signed it and it extends the chain', async () => {
  const ledger = await garden([ada, bo]);
  const publish = await tx(ledger, bo, { type: 'publish', kind: 'post', contentId: 'c'.repeat(64), size: 10, mime: 'application/vnd.budlum.garden-text+json', caption: '' });
  const good = await commitFor(ledger, [publish]);
  const wrongLeader = people.find((person) => person.key !== good.block.header.proposer && active(ledger.state).includes(person.key));
  const forged = { ...good, block: { ...good.block, header: { ...good.block.header, proposer: wrongLeader.key }, signature: await signBlock({ ...good.block.header, proposer: wrongLeader.key }, wrongLeader.privateKey) } };
  await assert.rejects(applyCommit(ledger.state, forged), /leader/);
  const resigned = { ...good, block: { ...good.block, signature: await signBlock(good.block.header, wrongLeader.privateKey) } };
  await assert.rejects(applyCommit(ledger.state, resigned), /signature/);
  const changed = { ...good, block: { ...good.block, txs: [{ ...publish, tx: { ...publish.tx, nonce: 5 } }] } };
  await assert.rejects(applyCommit(ledger.state, changed));
  const duplicate = { ...good, votes: [...good.votes.slice(0, 2), good.votes[0]] };
  await assert.rejects(applyCommit(ledger.state, duplicate));
  await ledger.append(good);
  await assert.rejects(ledger.append(good), /height/);
});

test('transactions need the next nonce, a valid signature and an active sender', async () => {
  const ledger = await garden([ada]);
  const publish = (person, nonce, contentId = 'd'.repeat(64)) => signTx({ chainId: ledger.state.genesis.chainId, sender: person.key, nonce, kind: { type: 'publish', kind: 'message', contentId, size: 3, mime: 'application/vnd.budlum.garden-text+json', caption: '' } }, person.privateKey, person.key);
  await assert.rejects(commitFor(ledger, [await publish(ada, 3)]), /nonce/);
  await assert.rejects(commitFor(ledger, [await publish(bo, 0)]), /active validator/);
  const signed = await publish(ada, 1);
  await assert.rejects(commitFor(ledger, [{ ...signed, signature: (await publish(ada, 1, 'e'.repeat(64))).signature }]));
  await assert.rejects(commitFor(ledger, [await tx(ledger, bo, { type: 'join', name: 'Bo', inviteSignature: await signJoin(toHex(randomBytes(32)), ledger.state.genesis.chainId, bo.key) })]), /invite/);
  await finalize(ledger, [signed]);
  await assert.rejects(commitFor(ledger, [await publish(ada, 2)]), /already published/);
  await assert.rejects(commitFor(ledger, []), /at least one/);
});

test('host approval keeps a newcomer waiting until the host admits or declines it', async () => {
  const ledger = await garden([], 'host_approval');
  await finalize(ledger, [await joinTx(ledger, ada), await joinTx(ledger, bo)]);
  assert.equal(ledger.state.validators[ada.key].status, 'Waiting');
  assert.deepEqual(active(ledger.state), [hostId.key]);
  await assert.rejects(commitFor(ledger, [await tx(ledger, ada, { type: 'admit', target: bo.key, accept: true })]));
  const accept = await tx(ledger, hostId, { type: 'admit', target: ada.key, accept: true });
  const decline = await signTx({ ...accept.tx, nonce: accept.tx.nonce + 1, kind: { type: 'admit', target: bo.key, accept: false } }, hostId.privateKey, hostId.key);
  await finalize(ledger, [accept, decline]);
  assert.equal(ledger.state.validators[ada.key].status, 'Active');
  assert.equal(ledger.state.validators[bo.key], undefined);
  await finalize(ledger, [await joinTx(ledger, bo)]);
  assert.equal(ledger.state.validators[bo.key].status, 'Waiting');
});

test('the host leaving freezes the Garden until it resumes, and the last to leave retires it', async () => {
  const ledger = await garden([ada, bo]);
  await finalize(ledger, [await tx(ledger, hostId, { type: 'leave' })]);
  assert.equal(ledger.state.status, 'Frozen');
  await assert.rejects(commitFor(ledger, [await tx(ledger, ada, { type: 'publish', kind: 'message', contentId: 'f'.repeat(64), size: 1, mime: 'application/vnd.budlum.garden-text+json', caption: '' })]), /frozen/);
  await assert.rejects(commitFor(ledger, [await tx(ledger, ada, { type: 'leave' })]), /frozen/);
  const resume = await tx(ledger, hostId, { type: 'resume' });
  const electors = await electorate(ledger.state, [resume]);
  assert.ok(electors.includes(hostId.key));
  await finalize(ledger, [resume]);
  assert.equal(ledger.state.status, 'Active');
  await finalize(ledger, [await tx(ledger, ada, { type: 'leave' })]);
  assert.equal(ledger.state.validators[ada.key].status, 'Left');
  await finalize(ledger, [await tx(ledger, bo, { type: 'leave' })]);
  await finalize(ledger, [await tx(ledger, hostId, { type: 'leave' })]);
  assert.equal(ledger.state.status, 'Retired');
  await assert.rejects(commitFor(ledger, [await tx(ledger, ada, { type: 'resume' })]));
});

test('only the leader reports an absent validator, never the host, and the reported member can resume', async () => {
  const ledger = await garden([ada, bo, cem]);
  const state = ledger.state;
  const me = leader(state, 0);
  const absent = [ada, bo, cem].find((person) => person.key !== me).key;
  const pool = [await tx(ledger, byKey.get(me), { type: 'publish', kind: 'message', contentId: 'a'.repeat(64), size: 1, mime: 'application/vnd.budlum.garden-text+json', caption: '' })];
  const report = (kind) => signTx(kind, byKey.get(me).privateKey, me);
  const { txs } = await assemble(state, pool, me, [absent, hostId.key], report);
  assert.equal(txs.length, 2);
  assert.equal(txs[1].tx.kind.type, 'suspend');
  assert.equal(txs[1].tx.kind.target, absent);
  assert.equal((await electorate(state, txs)).includes(absent), false);
  await finalize(ledger, txs);
  assert.equal(ledger.state.validators[absent].status, 'Suspended');
  const notLeader = active(ledger.state).find((key) => key !== leader(ledger.state, 0) && key !== hostId.key);
  const bogus = await signTx({ chainId: state.genesis.chainId, sender: notLeader, nonce: ledger.state.nonces[notLeader] ?? 0, kind: { type: 'suspend', target: hostId.key } }, byKey.get(notLeader).privateKey, notLeader);
  await assert.rejects(commitFor(ledger, [bogus]));
  await finalize(ledger, [await tx(ledger, byKey.get(absent), { type: 'resume' })]);
  assert.equal(ledger.state.validators[absent].status, 'Active');
});

test('a full Garden refuses newcomers but reuses the seat of a member who left without publishing', async () => {
  const ledger = await Ledger.create(await genesisFor('direct', { maxValidators: 3 }));
  await finalize(ledger, [await joinTx(ledger, ada)]);
  await finalize(ledger, [await joinTx(ledger, bo)]);
  await assert.rejects(commitFor(ledger, [await joinTx(ledger, cem)]), /full/);
  await finalize(ledger, [await tx(ledger, bo, { type: 'leave' })]);
  await finalize(ledger, [await joinTx(ledger, cem)]);
  assert.equal(ledger.state.validators[bo.key], undefined);
  assert.equal(ledger.state.validators[cem.key].status, 'Active');
});

test('content placement picks the same holders everywhere from the active validators', async () => {
  assert.deepEqual(smallNetworkPlacement(32).map((row) => row.holders), [1, 2, 3]);
  assert.equal(holdersFor(smallNetworkPlacement(32), 1), 1);
  assert.equal(holdersFor(smallNetworkPlacement(32), 2), 2);
  assert.equal(holdersFor(smallNetworkPlacement(32), 3), 3);
  assert.equal(holdersFor(smallNetworkPlacement(32), 12), 3);
  const keys = people.map((person) => person.key);
  const first = await holders(smallNetworkPlacement(32), 'a'.repeat(64), keys);
  assert.deepEqual(await holders(smallNetworkPlacement(32), 'a'.repeat(64), [...keys].reverse()), first);
  assert.equal(first.length, holdersFor(smallNetworkPlacement(32), keys.length));
  assert.ok(first.every((key) => keys.includes(key)));
});

test('a ledger reloads from saved commits and an optional snapshot without trusting a stale one', async () => {
  const ledger = await garden([ada, bo]);
  await finalize(ledger, [await tx(ledger, ada, { type: 'publish', kind: 'post', contentId: 'b'.repeat(64), size: 9000, mime: 'application/vnd.budlum.garden-text+json', caption: '' })]);
  const genesis = ledger.state.genesis;
  const plain = await Ledger.load(genesis, ledger.commits, null);
  assert.equal(canonical(plain.state), canonical(ledger.state));
  const midway = await Ledger.load(genesis, ledger.commits.slice(0, 2), null);
  const fromSnapshot = await Ledger.load(genesis, ledger.commits, midway.state);
  assert.equal(canonical(fromSnapshot.state), canonical(ledger.state));
  const stale = { ...midway.state, lastHash: 'f'.repeat(64) };
  assert.equal(canonical((await Ledger.load(genesis, ledger.commits, stale)).state), canonical(ledger.state));
});

test('image types are recognized from their bytes', () => {
  assert.equal(imageType(image), 'image/png');
  assert.equal(imageType(new Uint8Array([255, 216, 255, 0])), 'image/jpeg');
  assert.equal(imageType(new TextEncoder().encode('RIFF0000WEBPVP8 ')), 'image/webp');
  assert.equal(imageType(new TextEncoder().encode('<svg></svg>')), null);
});

test('validator names are cleaned to the chain limits', () => {
  assert.equal(validatorName('  Ada / Lovelace '), 'Ada - Lovelace');
  assert.ok(new TextEncoder().encode(validatorName('ğ'.repeat(40))).length <= 32);
  assert.equal(validatorName('\u0000'), '-');
});

test('profiles require a passphrase and cannot overwrite an existing identity', async () => {
  await assert.rejects(GardenVault.create('Host', 'short'), /at least 10/);
  const vault = await GardenVault.create('Host', passphrase);
  await assert.rejects(GardenVault.create('Other', passphrase), /already has/);
  assert.deepEqual(await savedProfile(), vault.profile);
  await assert.rejects(crypto.subtle.exportKey('pkcs8', vault.privateKey));
  await assert.rejects(GardenVault.unlock('not the correct passphrase'), /Could not unlock/);
  assert.deepEqual((await GardenVault.unlock(passphrase)).profile, vault.profile);
});

async function rawRecords() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('budlum-garden-web', 1);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('records').objectStore('records').getAll();
      request.onsuccess = () => { db.close(); resolve(request.result); };
      request.onerror = () => { db.close(); reject(request.error); };
    };
    open.onerror = () => reject(open.error);
  });
}

/** A saved Garden hosted by the vault's own profile with two finalized blocks and an object. */
async function savedFixture() {
  const vault = await GardenVault.create('Saved host', passphrase);
  const record = await createGarden(vault, 'A private Garden title');
  const me = { name: 'Saved host', key: vault.profile.publicKey, privateKey: vault.privateKey };
  byKey.set(me.key, me);
  const ledger = await Ledger.create(record.genesis);
  const sign = (kind) => signTx({ chainId: record.chainId, sender: me.key, nonce: ledger.state.nonces[me.key] ?? 0, kind }, me.privateKey, me.key);
  const contentId = await hash(image);
  for (const signed of [await sign({ type: 'publish', kind: 'image', contentId, size: image.length, mime: 'image/png', caption: 'A private caption' })]) {
    const { header } = await buildHeader(ledger.state, [signed], me.key, 0, ledger.state.lastTimestamp + 1);
    const block = { header, txs: [signed], signature: await signBlock(header, me.privateKey) };
    await ledger.append({ block, votes: [await signVote(header, me.privateKey, me.key)] });
  }
  await vault.writeMany(ledger.commits.map((commit) => ({ key: commitKey(record.chainId, commit.block.header.height), value: commit })));
  await vault.saveObject(record.chainId, contentId, image);
  return { vault, record, ledger, contentId };
}

test('Garden titles, tokens and content are encrypted in storage and backups', async () => {
  const { vault, record } = await savedFixture();
  const raw = JSON.stringify(await rawRecords());
  const backup = await (await vault.exportBackup()).text();
  for (const serialized of [raw, backup]) {
    assert.equal(serialized.includes(record.title), false);
    assert.equal(serialized.includes(record.token), false);
    assert.equal(serialized.includes('A private caption'), false);
  }
  assert.deepEqual(await vault.gardens(), [record]);
});

test('serialized writes preserve updates and refuse unknown keys', async () => {
  const vault = await GardenVault.create('Host', passphrase);
  const record = await createGarden(vault, 'Concurrency test');
  const key = 'pool:' + record.chainId;
  await Promise.all(Array.from({ length: 10 }, (_, index) => vault.write(key, [index])));
  assert.deepEqual(await vault.read(key), [9]);
  await assert.rejects(vault.writeMany([{ key, value: [] }, { key, value: [] }]), /Invalid storage/);
  await assert.rejects(vault.write('@profile', {}), /Invalid storage/);
  await assert.rejects(vault.write('unknown:record', {}), /Invalid storage/);
});

test('restoring a backup replays and verifies the chain and keeps identity, records and objects', async () => {
  const { vault, record, ledger, contentId } = await savedFixture();
  const profile = vault.profile;
  const file = asFile(await (await vault.exportBackup()).text());
  await deleteSavedData();
  const restored = await GardenVault.restore(file, passphrase);
  assert.deepEqual(restored.profile, profile);
  assert.deepEqual(await restored.gardens(), [record]);
  assert.equal((await restored.commits(record.chainId)).length, ledger.commits.length);
  assert.deepEqual(await restored.object(record.chainId, contentId), image);
  const proof = { restored: true };
  assert.equal(await verify(proof, await sign(proof, restored.privateKey), profile.publicKey), true);
});

test('backups with changed ciphertext, duplicate records, a broken chain or a wrong object are refused whole', async () => {
  const { vault, record, ledger, contentId } = await savedFixture();
  const original = JSON.parse(await (await vault.exportBackup()).text());
  for (const change of [
    (backup) => { backup.records[1].value.data = altered(backup.records[1].value.data); },
    (backup) => { backup.records.push(backup.records[1]); },
    (backup) => { backup.records.push({ key: 'unexpected:record', value: {} }); },
  ]) {
    await deleteSavedData();
    const backup = structuredClone(original); change(backup);
    await assert.rejects(GardenVault.restore(asFile(backup), passphrase));
    assert.equal(await savedProfile(), null);
    assert.deepEqual(await rawRecords(), []);
  }
  await deleteSavedData();
  for (const tamper of [
    async (target) => { const commit = structuredClone(ledger.commits[0]); commit.votes = []; await target.write(commitKey(record.chainId, 1), commit); },
    async (target) => { const bytes = image.slice(); bytes[bytes.length - 1] ^= 1; await target.write(`object:${record.chainId}:${contentId}`, { bytes: encode64(bytes) }); },
    async (target) => { await target.write('garden:' + record.chainId, { ...record, token: 'a'.repeat(64) }); },
  ]) {
    const { vault: fresh } = await savedFixture();
    await tamper(fresh);
    const file = asFile(await (await fresh.exportBackup()).text());
    await deleteSavedData();
    await assert.rejects(GardenVault.restore(file, passphrase), /No data was restored|could not|invalid/i);
    assert.deepEqual(await rawRecords(), []);
  }
});

test('malformed backup files and replacing an existing profile are refused', async () => {
  for (const value of ['not JSON', 'null', '{}']) await assert.rejects(GardenVault.restore(asFile(value), passphrase), /valid Garden backup/);
  const vault = await GardenVault.create('Existing', passphrase);
  await assert.rejects(GardenVault.restore(asFile('{}'), passphrase), /existing Garden profile/);
  assert.deepEqual(await savedProfile(), vault.profile);
});

test('joining saves the invitation, and removing a Garden deletes only its local records', async () => {
  const { vault, record, contentId } = await savedFixture();
  const other = await genesisFor();
  const invite = { chainId: other.chainId, genesis: await genesisHash(other), token, peers: [hostId.key] };
  const joined = await joinGarden(vault, invite);
  assert.equal(joined.genesis, null);
  assert.deepEqual(joined.peers, [hostId.key]);
  await assert.rejects(joinGarden(vault, { ...invite, token: toHex(randomBytes(32)) }), /does not match/);
  await vault.removeGarden(record.chainId);
  assert.deepEqual((await vault.gardens()).map((item) => item.chainId), [other.chainId]);
  assert.deepEqual(await vault.commits(record.chainId), []);
  assert.equal(await vault.object(record.chainId, contentId), null);
  assert.deepEqual(await savedProfile(), vault.profile);
});

test('hex helpers round-trip', () => {
  const bytes = randomBytes(20);
  assert.deepEqual(fromHex(toHex(bytes)), bytes);
});
