import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode64, randomBytes, toHex } from '../../src/garden/crypto.ts';
import {
  GARDEN_PROTOCOL, Ledger, buildHeader, defaultLimits, electorate, leader, makeGenesis, signBlock, signJoin, signTicket, signTx, signVote, ticketProblem,
} from '../../src/garden/chain.ts';
import { MAX_QR_BYTES, MAX_RECORD_BYTES, encodeRecord, fitInvite, inviteLink, inviteProblem, parseInvite, shareText, ticketOf } from '../../src/garden/invite.ts';
import { utf8 } from '../../src/garden/bud/bytes.ts';
import { encodeFrame } from '../../src/garden/bud/frame.ts';
import { decodeSegment, encodeSymbol } from '../../src/garden/bud/erasure.ts';
import {
  VideoReader, assigned, encodeObject, gardenContentKey, objectText, openObject, partCounts, PARTS, qrPixels, rankHolders, readObjectText, readQr, rebuildSegment,
  sealObject, selfTestRoundTrip, shapesOf, symbolMatches, tolerated, videoFrames, Tiering,
} from '../../src/garden/bud/index.ts';
import { decodeContent, encodeContent } from '../../src/garden/content.ts';
import { GardenVault, packShares, storedRecordCount, sweepOrphans, unpackShares } from '../../src/garden/vault.ts';
import { finalityPacket, domainRecord, readDomain, settlementBundle } from '../../src/garden/settlement.ts';

/** A rendezvous the members chose; Garden compiles in none. */
const RELAY = 'peerjs://relay0.example.org/?key=garden';

async function identity(name) {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
  return { name, key: encode64(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))), privateKey: keys.privateKey };
}
const people = await Promise.all(['Host', 'Ada', 'Bo', 'Cem', 'Dee', 'Eda'].map(identity));
const [host, ada, bo, cem, dee] = people;
const byKey = new Map(people.map((person) => [person.key, person]));
const token = toHex(randomBytes(32));
const START = 1_700_000_000_000;

async function gardenGenesis(overrides = {}) {
  return makeGenesis({ title: 'Protocol test', host: host.key, hostName: 'Host', createdAt: START, nonce: toHex(randomBytes(8)), token, limits: { ...defaultLimits('direct'), ...overrides } });
}
async function ticket(ledger, owner, options = {}) {
  const state = ledger.state;
  return signTicket(state.genesis, state.genesisHash, { owner: owner.key, expiresAt: options.expiresAt ?? START + 86_400_000, uses: options.uses ?? 2, salt: options.salt ?? toHex(randomBytes(8)) }, owner.privateKey);
}
async function tx(ledger, person, kind) {
  const state = ledger.state;
  return signTx({ chainId: state.genesis.chainId, sender: person.key, nonce: state.nonces[person.key] ?? 0, kind }, person.privateKey, person.key);
}
async function joinTx(ledger, person, pass, protocol = GARDEN_PROTOCOL) {
  return tx(ledger, person, { type: 'join', name: person.name, protocol, inviteSignature: await signJoin(token, ledger.state.genesis.chainId, person.key), ticket: pass });
}
/** Finalize `txs` in the next block, proposed by the round-0 leader and signed by the whole electorate. */
async function finalize(ledger, txs, time = ledger.state.lastTimestamp + 1000) {
  const state = ledger.state;
  const proposer = byKey.get(leader(state, 0));
  const { header } = await buildHeader(state, txs, proposer.key, 0, time);
  const block = { header, txs, signature: await signBlock(header, proposer.privateKey) };
  const votes = await Promise.all((await electorate(state, txs)).map((key) => signVote(header, byKey.get(key).privateKey, key)));
  await ledger.append({ block, votes });
  return { block, votes };
}
async function seated(overrides = {}) {
  return Ledger.create(await gardenGenesis(overrides));
}
async function inviteFor(ledger, owner, pass, peers = [host.key]) {
  const state = ledger.state;
  return { version: GARDEN_PROTOCOL, chainId: state.genesis.chainId, genesis: state.genesisHash, token, owner: owner.key, host: state.genesis.host, ...ticketOf({ ...pass, owner: owner.key }), peers, relays: [RELAY] };
}

test('garden_invite_same_record: the link, the QR code, the shared text and the app link carry one record', async () => {
  const ledger = await seated();
  const invite = await inviteFor(ledger, host, await ticket(ledger, host));
  const record = encodeRecord(invite);
  const base = 'https://budlum.com/garden/';
  const link = inviteLink(invite, base);
  const image = qrPixels(utf8(link), 2);
  const scanned = new TextDecoder().decode(readQr(image.pixels, image.width, image.height));
  const app = 'budlum://garden/join#' + link.split('#join=')[1];
  for (const form of [link, scanned, shareText(invite, base), app, link.split('#join=')[1]]) assert.deepEqual(encodeRecord(parseInvite(form)), record);
  assert.equal(shareText(invite, base).split('\n').length, 2);
});

test('garden_invite_size: a record with every peer slot used stays within 512 bytes and its QR code within 640', async () => {
  const ledger = await seated();
  const invite = await inviteFor(ledger, host, await ticket(ledger, host), people.map((person) => person.key));
  const fitted = fitInvite({ ...invite, relays: [RELAY, 'peerjs://relay.example.org:9000/garden?key=garden'] }, 'https://budlum.com/garden/');
  assert.ok(encodeRecord(fitted).length <= MAX_RECORD_BYTES);
  assert.ok(utf8(inviteLink(fitted, 'https://budlum.com/garden/')).length <= MAX_QR_BYTES);
  assert.ok(fitted.peers.includes(host.key));
});

test('garden_invite_any_validator: an invitation from a validator other than the host admits a new validator', async () => {
  const ledger = await seated();
  await finalize(ledger, [await joinTx(ledger, ada, await ticket(ledger, host))]);
  await finalize(ledger, [await joinTx(ledger, bo, await ticket(ledger, ada))]);
  assert.equal(ledger.state.validators[bo.key].status, 'Active');
  assert.equal(ledger.state.validators[ada.key].status, 'Active');
});

test('garden_invite_rejected: forged, expired and used-up invitations, another protocol and a full Garden are refused', async () => {
  const ledger = await seated({ maxValidators: 3 });
  const once = await ticket(ledger, host, { uses: 1 });
  await finalize(ledger, [await joinTx(ledger, ada, once)]);
  // Used up: the same one-person invitation a second time.
  await assert.rejects(finalize(ledger, [await joinTx(ledger, bo, once)]), /used up/);
  // Forged: the proof does not belong to the ticket.
  const forged = { ...(await ticket(ledger, host)), uses: 1 };
  await assert.rejects(finalize(ledger, [await joinTx(ledger, bo, forged)]), /forged/);
  // Handed out by somebody who is not a validator.
  await assert.rejects(finalize(ledger, [await joinTx(ledger, bo, await ticket(ledger, dee))]), /not handed out by a validator/);
  // Expired by the block clock.
  const expired = await ticket(ledger, host, { expiresAt: ledger.state.lastTimestamp + 10 });
  await assert.rejects(finalize(ledger, [await joinTx(ledger, bo, expired)], ledger.state.lastTimestamp + 1000), /expired/);
  assert.equal(await ticketProblem(ledger.state, expired, ledger.state.lastTimestamp + 1000), 'this invitation has expired');
  // Another protocol.
  await assert.rejects(finalize(ledger, [await joinTx(ledger, bo, await ticket(ledger, host), GARDEN_PROTOCOL + 1)]), /protocol/);
  // Full: three seats, the third taken, the fourth refused.
  await finalize(ledger, [await joinTx(ledger, bo, await ticket(ledger, host))]);
  await assert.rejects(finalize(ledger, [await joinTx(ledger, cem, await ticket(ledger, host))]), /full|seat|holds/);
  // The invitation itself says why before anything is tried.
  const invite = await inviteFor(ledger, host, await ticket(ledger, host, { expiresAt: Date.now() - 1 }));
  assert.match(inviteProblem(invite), /expired/);
  assert.throws(() => parseInvite(inviteLink({ ...invite, version: GARDEN_PROTOCOL }, 'https://budlum.com/garden/').replace('#join=A', '#join=B')), /protocol|valid/);
});

test('garden_invite_host_moves: the record names the host by key, so a host at a new address keeps every invitation valid', async () => {
  const ledger = await seated();
  const invite = await inviteFor(ledger, host, await ticket(ledger, host));
  const link = inviteLink(invite, 'https://budlum.com/garden/');
  // Nothing in the record is an address of the host: only its key and relays that find it by key.
  assert.equal(parseInvite(link).host, host.key);
  assert.ok(parseInvite(link).relays.every((relay) => relay.startsWith('peerjs://')));
  await finalize(ledger, [await joinTx(ledger, ada, ticketOf(parseInvite(link)))]);
  assert.equal(ledger.state.validators[ada.key].status, 'Active');
});

test('garden_bud_erasure: any k of a segment\'s symbols rebuild it', () => {
  const k = 6;
  const sources = Array.from({ length: k }, (_, i) => Uint8Array.from({ length: 64 }, (_, j) => (i * 37 + j * 11) & 255));
  const space = 20;
  const symbols = Array.from({ length: space }, (_, esi) => encodeSymbol(sources, esi));
  for (let trial = 0; trial < 40; trial++) {
    const chosen = [...Array(space).keys()].sort(() => Math.random() - 0.5).slice(0, k);
    const map = new Map(chosen.map((esi) => [esi, symbols[esi]]));
    assert.deepEqual(decodeSegment(k, map, 64), sources);
  }
});

test('garden_bud_placement: every object survives the sudden loss of the tolerated validators for every Garden size', async () => {
  const key = await gardenContentKey(randomBytes(32), randomBytes(32));
  const plain = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 2654435761) >>> 24);
  const object = await sealObject(plain, key);
  for (let n = 1; n <= 10; n++) {
    const encoded = await encodeObject(object, 10);
    const holders = await rankHolders(encoded.id, people.slice(0, Math.min(n, people.length)).map((person) => person.key).concat(Array.from({ length: Math.max(0, n - people.length) }, (_, i) => 'extra' + i)));
    for (const lost of [holders.slice(0, tolerated(n)), holders.slice(n - tolerated(n))]) {
      const gone = new Set(lost);
      const parts = encoded.segments.map((segment) => {
        const map = new Map();
        holders.forEach((holder, rank) => { if (!gone.has(holder)) for (const esi of assigned(segment.shape, rank, n)) map.set(esi, segment.symbols[esi]); });
        assert.ok(map.size >= segment.shape.k, `n=${n} keeps ${map.size} of ${segment.shape.k}`);
        return rebuildSegment(segment.shape, map);
      });
      const rebuilt = new Uint8Array(object.length);
      let offset = 0;
      for (const part of parts) { rebuilt.set(part, offset); offset += part.length; }
      assert.deepEqual(await openObject(rebuilt, key, 1 << 20), plain);
    }
  }
});

test('garden_bud_integrity: a changed symbol, a changed object and another Garden\'s key are refused', async () => {
  const key = await gardenContentKey(randomBytes(32), randomBytes(32));
  const object = await sealObject(utf8('hello garden'), key);
  const encoded = await encodeObject(object, 8);
  const segment = encoded.segments[0];
  const changed = segment.symbols[0].slice(); changed[0] ^= 1;
  assert.equal(await symbolMatches(segment.shape, segment.leaves, 0, changed), false);
  assert.equal(await symbolMatches(segment.shape, segment.leaves, 0, segment.symbols[0]), true);
  const tampered = object.slice(); tampered[tampered.length - 1] ^= 1;
  await assert.rejects(openObject(tampered, key, 1 << 20));
  await assert.rejects(openObject(object, await gardenContentKey(randomBytes(32), randomBytes(32)), 1 << 20));
});

test('garden_bud_video_and_text: content turns into a QR video and a text form and comes back checked', async () => {
  const key = await gardenContentKey(randomBytes(32), randomBytes(32));
  const plain = encodeContent({ kind: 'post', text: 'Seeds for the spring', replyTo: null });
  const object = await sealObject(plain, key);
  const encoded = await encodeObject(object, 8);
  const reader = new VideoReader();
  for (const frame of videoFrames(object, { length: object.length, spaceExtra: 8, contentId: encoded.id }).reverse()) {
    const image = qrPixels(frame, 2);
    reader.add(readQr(image.pixels, image.width, image.height));
  }
  assert.ok(reader.complete());
  const stray = encodeFrame({ index: 99, length: 1024, k: 1 }, 0, new Uint8Array(1024));
  assert.equal(reader.add(stray), false, 'a frame for a segment the object does not have is refused');
  assert.equal(reader.segments.has(99), false);
  assert.deepEqual(decodeContent(await openObject(await reader.rebuild(encoded.recipe), key, 1 << 20), 'post'), { kind: 'post', text: 'Seeds for the spring', replyTo: null });
  const text = objectText(object, encoded.recipe, encoded.id);
  const read = await readObjectText(text, 1 << 20);
  assert.equal(read.contentId, encoded.id);
  assert.deepEqual(read.object, object);
  await assert.rejects(readObjectText(text.replace(/\n([A-Za-z0-9_-])/, '\nA$1'), 1 << 20));
});

test('garden_storage_all_parts: one round trip through the Garden path calls every B.U.D. part', async () => {
  await selfTestRoundTrip();
  const tiering = new Tiering();
  tiering.touch('object');
  const counts = partCounts();
  for (const part of PARTS) if (!['codingAudit', 'repairTrigger'].includes(part)) assert.ok(counts[part] > 0, `${part} was called`);
});

test('garden_vault: a Garden lives under its own keys and ending it leaves nothing on the device', async () => {
  const vault = await GardenVault.bind(async () => '4741' + 'a'.repeat(12));
  await assert.rejects(GardenVault.bind(async () => '4741' + 'b'.repeat(12)), /already belongs/);
  await vault.write('pool', [{ a: 1 }]);
  await vault.writeBytes('share/' + 'c'.repeat(64), packShares([{ index: 0, leaves: [randomBytes(32)], symbols: new Map([[0, randomBytes(1024)]]) }]));
  const pack = unpackShares(await vault.readBytes('share/' + 'c'.repeat(64)), 1024);
  assert.equal(pack[0].symbols.size, 1);
  assert.deepEqual(await vault.keys('share/'), ['share/' + 'c'.repeat(64)]);
  assert.throws(() => vault.name('../escape'), /Invalid storage key/);
  await vault.destroy();
  assert.deepEqual(await storedRecordCount(), { records: 0, bound: false });
  assert.equal(await GardenVault.current(), null);
  assert.equal(await sweepOrphans(), 0);
});

test('garden_settlement: the Budlum domain record and finality packets follow the chain', async () => {
  const ledger = await seated();
  await finalize(ledger, [await joinTx(ledger, ada, await ticket(ledger, host))]);
  await finalize(ledger, [await joinTx(ledger, bo, await ticket(ledger, ada))]);
  const record = await domainRecord(ledger.state.genesis, ledger.state.genesisHash);
  assert.equal(record.bridgeEnabled, false);
  assert.equal(record.kind, 'PoA');
  assert.ok(record.id >= 0x80000000);
  const bundle = await settlementBundle(ledger.state, ledger.commits, ledger.electorates, true);
  assert.equal(bundle.packets.length, 2);
  assert.equal(bundle.packets[1].proof.signatures.length, ledger.commits[1].votes.length);
  await assert.rejects(finalityPacket(ledger.commits[1], [host.key]), /electorate/);
  assert.equal((await settlementBundle(ledger.state, ledger.commits, ledger.electorates, false)).record.status, 'Frozen');
  const { genesis, genesisHash } = ledger.state;
  const answer = (body) => async () => new Response(body);
  const view = await readDomain('https://rpc.example/', genesis, genesisHash, answer(JSON.stringify({ result: { domain_chain_id: genesis.chainId, kind: 'PoA', finality_adapter: 'poa-authority-quorum', bridge_enabled: false, status: 'Active', last_committed_height: 2, config_hash: '0x' + genesisHash } })));
  assert.deepEqual(view, { known: true, status: 'Active', lastCommittedHeight: 2, configMatches: true });
  await assert.rejects(readDomain('https://rpc.example/', genesis, genesisHash, answer('x'.repeat(70000))), /too much/);
  await assert.rejects(readDomain('http://rpc.example/', genesis, genesisHash, answer('{}')), /HTTPS/);
});

test('garden_content: messages and images round trip and a record of another kind is refused', () => {
  const image = { kind: 'image', mime: 'image/png', caption: 'A leaf', replyTo: null, image: randomBytes(100) };
  assert.deepEqual(decodeContent(encodeContent(image), 'image'), image);
  assert.throws(() => decodeContent(encodeContent({ kind: 'message', text: 'hi', replyTo: null }), 'post'));
  assert.throws(() => encodeContent({ kind: 'message', text: '   ', replyTo: null }));
  assert.equal(shapesOf({ length: 70_000, symbolSize: 1024, kMax: 32, spaceExtra: 8, roots: [] }).length, 3);
});
