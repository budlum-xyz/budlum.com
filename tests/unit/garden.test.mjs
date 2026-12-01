import 'fake-indexeddb/auto';
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { canonical, decode64, encode64, hash, importRoomKey, objectId, randomBytes, seal, sign, unseal, verify, withoutSignature } from '../../src/garden/crypto.ts';
import { createProposal, invitationCode, invitationURL, makeCertificate, makeInvitation, packetSchema, parseInvitation, validCertificate, validateEntry, validateInvitation } from '../../src/garden/protocol.ts';
import { GardenVault, savedProfile, deleteSavedData } from '../../src/garden/vault.ts';
import { createGarden, GardenSession } from '../../src/garden/session.ts';
import { imageType } from '../../src/garden/images.ts';

const passphrase = 'a test-only garden passphrase';
const image = new Uint8Array(await readFile(new URL('../../public/assets/grid-idle.png', import.meta.url)));
beforeEach(deleteSavedData);
after(deleteSavedData);

async function identity(name) {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  const publicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  return { profile: { id: await hash(publicBytes), name, publicKey: encode64(publicBytes) }, privateKey: keys.privateKey };
}
const owner = await identity('Host');
const guest = await identity('Member');
const room = { id: 'a'.repeat(32), name: 'Protocol test', owner: owner.profile.publicKey, peerId: 'gdn-' + 'a'.repeat(32), createdAt: Date.now(), invitationVersion: 1 };
const input = { kind: 'message', text: 'A signed message.', replyTo: null, asset: null };
const asFile = (value) => new File([typeof value === 'string' ? value : JSON.stringify(value)], 'garden-backup.json', { type: 'application/json' });
function altered(value) { return (value[0] === 'A' ? 'B' : 'A') + value.slice(1); }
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
async function savedFixture() {
  const vault = await GardenVault.create('Saved profile', passphrase);
  const record = await createGarden(vault, 'A private room title');
  const asset = { hash: await hash(image), size: image.length, mime: 'image/png', name: 'tile.png' };
  const proposal = await createProposal(record.invitation.room, vault.profile, vault.privateKey, null, { ...input, kind: 'image', text: 'A private caption for the backup.', asset });
  const body = { scope: 'garden-web:receipt', v: 1, roomId: record.invitation.room.id, id: proposal.id, sequence: 1, receivedAt: Date.now() };
  const entry = { ...proposal, receipt: { ...body, signature: await sign(body, vault.privateKey) } };
  record.sequence = 1;
  await vault.writeMany([{ key: 'room:' + record.invitation.room.id, value: record }, { key: `entry:${record.invitation.room.id}:${entry.id}`, value: entry }]);
  await vault.saveAsset(record.invitation.room.id, asset.hash, image);
  await vault.write('members:' + record.invitation.room.id, [{ publicKey: vault.profile.publicKey, name: vault.profile.name, online: true, certificate: null }]);
  return { vault, record, entry, asset };
}

test('canonical signatures do not depend on object insertion order', async () => {
  const first = { z: [{ b: 2, a: 1 }], A: 'case', a: 'lowercase' };
  const second = { a: 'lowercase', A: 'case', z: [{ a: 1, b: 2 }] };
  assert.equal(canonical(first), canonical(second));
  assert.equal(await objectId(first), await objectId(second));
  assert.equal(await verify(second, await sign(first, owner.privateKey), owner.profile.publicKey), true);
});

test('base64url encoding is lossless and rejects invalid or oversized input', () => {
  const bytes = randomBytes(8000);
  assert.deepEqual(decode64(encode64(bytes), bytes.length), bytes);
  assert.throws(() => decode64(encode64(bytes), 20));
  assert.throws(() => decode64('not valid base64!'));
});

test('signatures reject changed content and a different identity', async () => {
  const signature = await sign(input, owner.privateKey);
  assert.equal(await verify(input, signature, owner.profile.publicKey), true);
  assert.equal(await verify({ ...input, text: 'Changed' }, signature, owner.profile.publicKey), false);
  assert.equal(await verify(input, signature, guest.profile.publicKey), false);
});

test('encryption uses fresh nonces and authenticates both content and record context', async () => {
  const key = await importRoomKey(encode64(randomBytes(32)));
  const first = await seal(input, key, 'first-record');
  const second = await seal(input, key, 'first-record');
  assert.notEqual(first.iv, second.iv);
  assert.notEqual(first.data, second.data);
  assert.deepEqual(await unseal(first, key, 'first-record'), input);
  await assert.rejects(unseal(first, key, 'other-record'));
  await assert.rejects(unseal({ ...first, data: altered(first.data) }, key, 'first-record'));
});

test('Web invitations round-trip through codes and fragment-only links', async () => {
  const invitation = await makeInvitation(room, encode64(randomBytes(32)), owner.privateKey);
  assert.deepEqual(await parseInvitation(invitationCode(invitation)), invitation);
  const url = invitationURL(invitation, 'https://budlum.com/garden/');
  assert.equal(new URL(url).search, '');
  assert.ok(new URL(url).hash.startsWith('#invite='));
  assert.deepEqual(await parseInvitation(url), invitation);
  await assert.rejects(parseInvitation('budlum-garden:1?example'), /Android Garden/);
  await assert.rejects(parseInvitation('budlum://garden/join#example'), /Android Garden/);
});

test('new invitations must be unexpired and owner-signed', async () => {
  const invitation = await makeInvitation(room, encode64(randomBytes(32)), owner.privateKey);
  await assert.rejects(validateInvitation({ ...invitation, room: { ...room, name: 'Changed name' } }), /verified/);
  const body = { ...withoutSignature(invitation), expiresAt: Date.now() - 1000 };
  const expired = { ...body, signature: await sign(body, owner.privateKey) };
  await assert.rejects(validateInvitation(expired), /expired/);
  assert.deepEqual(await validateInvitation(expired, false), expired);
});

test('membership certificates are bound to their owner, room and member', async () => {
  const certificate = await makeCertificate(room, guest.profile.publicKey, owner.privateKey);
  assert.equal(await validCertificate(certificate, room, guest.profile.publicKey), true);
  assert.equal(await validCertificate(certificate, { ...room, id: 'b'.repeat(32) }, guest.profile.publicKey), false);
  assert.equal(await validCertificate(certificate, room, owner.profile.publicKey), false);
  assert.equal(await validCertificate(await makeCertificate(room, guest.profile.publicKey, guest.privateKey), room, guest.profile.publicKey), false);
  assert.equal(await validCertificate(null, room, owner.profile.publicKey), true);
});

test('content validation enforces signatures, membership and room isolation', async () => {
  const certificate = await makeCertificate(room, guest.profile.publicKey, owner.privateKey);
  const entry = { ...await createProposal(room, guest.profile, guest.privateKey, certificate, input), receipt: null };
  assert.deepEqual(await validateEntry(entry, room), entry);
  await assert.rejects(validateEntry({ ...entry, payload: { ...entry.payload, text: 'Different' } }, room));
  await assert.rejects(validateEntry({ ...entry, certificate: null }, room));
  await assert.rejects(validateEntry(entry, { ...room, id: 'b'.repeat(32) }));
  await assert.rejects(validateEntry(entry, room, true), /not been shared/);
});

test('sharing receipts are verified and cannot be relabeled with another sequence', async () => {
  const proposal = await createProposal(room, owner.profile, owner.privateKey, null, input);
  const body = { scope: 'garden-web:receipt', v: 1, roomId: room.id, id: proposal.id, sequence: 1, receivedAt: Date.now() };
  const receipt = { ...body, signature: await sign(body, owner.privateKey) };
  const entry = { ...proposal, receipt };
  assert.deepEqual(await validateEntry(entry, room, true), entry);
  await assert.rejects(validateEntry({ ...entry, receipt: { ...receipt, sequence: 2 } }, room, true), /receipt/);
});

test('empty messages, mismatched attachments and oversized UTF-8 text are rejected', async () => {
  for (const changed of [{ text: '   ' }, { text: '🌱'.repeat(5000) }, { kind: 'image' }]) {
    const entry = { ...await createProposal(room, owner.profile, owner.privateKey, null, { ...input, ...changed }), receipt: null };
    await assert.rejects(validateEntry(entry, room));
  }
  assert.equal(imageType(image), 'image/png');
  assert.equal(imageType(new TextEncoder().encode('<svg></svg>')), null);
  assert.equal(imageType(image.slice(0, 6)), null);
  assert.equal(packetSchema.safeParse({ type: 'history', before: 0, limit: 51 }).success, false);
});

test('profiles require a passphrase and cannot overwrite an existing identity', async () => {
  await assert.rejects(GardenVault.create('Host', 'short'), /at least 10/);
  const vault = await GardenVault.create('Host', passphrase);
  await assert.rejects(GardenVault.create('Other', passphrase), /already has/);
  assert.deepEqual(await savedProfile(), vault.profile);
  await assert.rejects(crypto.subtle.exportKey('pkcs8', vault.privateKey));
});

test('wrong passphrases leave saved data intact', async () => {
  const { vault } = await savedFixture();
  const before = await rawRecords();
  await assert.rejects(GardenVault.unlock('not the correct passphrase'), /Could not unlock/);
  assert.deepEqual(await rawRecords(), before);
  assert.deepEqual((await GardenVault.unlock(passphrase)).profile, vault.profile);
});

test('private content and invitation secrets are encrypted in storage and backups', async () => {
  const { vault, record, entry } = await savedFixture();
  const raw = JSON.stringify(await rawRecords());
  const backup = await (await vault.exportBackup()).text();
  for (const serialized of [raw, backup]) {
    assert.equal(serialized.includes(record.invitation.room.name), false);
    assert.equal(serialized.includes(record.invitation.secret), false);
    assert.equal(serialized.includes(entry.payload.text), false);
  }
  assert.deepEqual(await vault.entries(record.invitation.room.id), [entry]);
});

test('serialized writes preserve updates and account for replaced records', async () => {
  const vault = await GardenVault.create('Host', passphrase);
  const record = await createGarden(vault, 'Concurrency test');
  const key = 'members:' + record.invitation.room.id;
  await Promise.all(Array.from({ length: 10 }, (_, index) => vault.write(key, { index })));
  assert.deepEqual(await vault.read(key), { index: 9 });
  const expected = (await rawRecords()).reduce((total, value) => total + JSON.stringify(value).length, 0);
  assert.equal(await vault.usage(), expected);
  await assert.rejects(vault.writeMany([{ key, value: [] }, { key, value: [] }]), /Invalid storage/);
  await assert.rejects(vault.write('@profile', {}), /Invalid storage/);
});

test('restoring an encrypted backup retains identity, content, membership and image bytes', async () => {
  const { vault, record, entry, asset } = await savedFixture();
  const profile = vault.profile;
  const file = asFile(await (await vault.exportBackup()).text());
  await deleteSavedData();
  const restored = await GardenVault.restore(file, passphrase);
  assert.deepEqual(restored.profile, profile);
  assert.deepEqual(await restored.rooms(), [record]);
  assert.deepEqual(await restored.entries(record.invitation.room.id), [entry]);
  assert.deepEqual(await restored.asset(record.invitation.room.id, asset.hash), image);
  const proof = { restored: true };
  assert.equal(await verify(proof, await sign(proof, restored.privateKey), profile.publicKey), true);
});

test('failed backup unlocks do not insert partial data', async () => {
  const { vault } = await savedFixture();
  const file = asFile(await (await vault.exportBackup()).text());
  await deleteSavedData();
  await assert.rejects(GardenVault.restore(file, 'the wrong test passphrase'), /could not be unlocked/);
  assert.equal(await savedProfile(), null);
  assert.deepEqual(await rawRecords(), []);
  await GardenVault.restore(file, passphrase);
});

test('changed ciphertext and duplicate records reject the whole backup', async () => {
  const { vault } = await savedFixture();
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
});

test('authenticated but malformed saved records also reject the whole backup', async () => {
  const { vault, record } = await savedFixture();
  await vault.write('room:' + record.invitation.room.id, { ...record, updatedAt: 'not a date' });
  const file = asFile(await (await vault.exportBackup()).text());
  await deleteSavedData();
  await assert.rejects(GardenVault.restore(file, passphrase), /No data was restored/);
  assert.equal(await savedProfile(), null);
  assert.deepEqual(await rawRecords(), []);
});

test('incorrect image hashes in an authenticated backup are rejected', async () => {
  const { vault, record, asset } = await savedFixture();
  const bytes = image.slice(); bytes[bytes.length - 1] ^= 1;
  await vault.write(`asset:${record.invitation.room.id}:${asset.hash}`, { bytes: encode64(bytes) });
  const file = asFile(await (await vault.exportBackup()).text());
  await deleteSavedData();
  await assert.rejects(GardenVault.restore(file, passphrase), /No data was restored/);
  assert.deepEqual(await rawRecords(), []);
});

test('malformed backup files and replacing an existing profile are refused', async () => {
  for (const value of ['not JSON', 'null', '{}']) await assert.rejects(GardenVault.restore(asFile(value), passphrase), /valid Garden backup/);
  const vault = await GardenVault.create('Existing', passphrase);
  await assert.rejects(GardenVault.restore(asFile('{}'), passphrase), /existing Garden profile/);
  assert.deepEqual(await savedProfile(), vault.profile);
});

test('removing a Garden deletes only its local content', async () => {
  const { vault, record, asset } = await savedFixture();
  const other = await createGarden(vault, 'Keep this Garden');
  await vault.removeRoom(record.invitation.room.id);
  assert.deepEqual(await vault.rooms(), [other]);
  assert.deepEqual(await vault.entries(record.invitation.room.id), []);
  assert.equal(await vault.asset(record.invitation.room.id, asset.hash), null);
  assert.deepEqual(await savedProfile(), vault.profile);
});

test('inactive sessions cannot publish or change owner settings', async () => {
  const vault = await GardenVault.create('Host', passphrase);
  const session = new GardenSession(vault, await createGarden(vault, 'Lease test'));
  assert.equal(session.canPublish, false);
  assert.equal(session.canManage, false);
  await assert.rejects(session.publish('message', 'Not active'));
  await assert.rejects(session.changeSettings('Changed', false));
  session.stop();
});
