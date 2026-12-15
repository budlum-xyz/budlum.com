/**
 * Garden Web releases (Garden Protocol v4, section 5.18): the manifest is
 * deterministic, and a deploy with release keys needs two valid signatures by
 * distinct keys over the manifest of the files actually built.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildManifest, canonicalJson, hashFields, manifestDigest } from '../../scripts/release-manifest.mjs';
import { keyId, rawPublicKey } from '../../scripts/release-sign.mjs';
import { releaseDecision } from '../../scripts/release-check.mjs';

const META = { budlumCommit: 'a'.repeat(40), siteCommit: 'b'.repeat(40), version: '4.0.0', created: '2026-12-15', wasmSha256: 'c'.repeat(64) };
function garden(files) {
  const root = mkdtempSync(join(tmpdir(), 'garden-release-'));
  for (const [path, content] of Object.entries(files)) { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), content); }
  return root;
}
const manifestBytes = (dir) => Buffer.from(canonicalJson(buildManifest(dir, META)), 'utf8');
function releaseKey() {
  const { privateKey } = generateKeyPairSync('ed25519');
  const publicKey = rawPublicKey(privateKey);
  return { privateKey, entry: { key_id: keyId(publicKey), public_key: publicKey.toString('hex') } };
}
const signWith = (key, bytes) => ({ key_id: key.entry.key_id, sig: sign(null, manifestDigest(bytes), key.privateKey).toString('hex') });

test('garden_release_manifest_is_deterministic: two builds of the same files give the same manifest bytes, sorted and without whitespace', () => {
  const files = { 'index.html': '<html></html>', 'core/garden_wasm_bg.wasm': 'wasm', 'sw.js': 'self', 'garden-release.json': 'old', 'garden-release.sig': 'old' };
  const first = manifestBytes(garden(files));
  const second = manifestBytes(garden(Object.fromEntries(Object.entries(files).reverse())));
  assert.deepEqual(first, second);
  const manifest = JSON.parse(first.toString('utf8'));
  assert.deepEqual(Object.keys(manifest), ['budlum_commit', 'created', 'files', 'site_commit', 'version', 'wasm_sha256']);
  assert.deepEqual(manifest.files.map((file) => file.path), ['core/garden_wasm_bg.wasm', 'index.html', 'sw.js']);
  assert.ok(!/\s/.test(first.toString('utf8')));
});

test('garden_release_digest_is_length_prefixed_under_its_tag', () => {
  // H(f1, f2): each field is preceded by its length as u64 little-endian.
  const expected = hashFields([Buffer.from('BDLM_GARDEN_RELEASE_V1'), Buffer.from('{}')]);
  assert.deepEqual(manifestDigest(Buffer.from('{}')), expected);
  assert.notDeepEqual(hashFields(['ab', 'c']), hashFields(['a', 'bc']));
});

test('garden_unsigned_build_says_so: with no release key the deploy is unsigned, never silently signed', () => {
  assert.deepEqual(releaseDecision(manifestBytes(garden({ 'a.js': 'a' })), [], []), { signed: false });
});

test('garden_signed_release_needs_two_distinct_keys: one signature, a repeated key or an unknown key refuses the deploy', () => {
  const bytes = manifestBytes(garden({ 'a.js': 'a' }));
  const [one, two, three] = [releaseKey(), releaseKey(), releaseKey()];
  const stranger = releaseKey();
  const keys = [one.entry, two.entry, three.entry];
  assert.throws(() => releaseDecision(bytes, keys, []), /0 valid signature/);
  assert.throws(() => releaseDecision(bytes, keys, [signWith(one, bytes)]), /1 valid signature/);
  assert.throws(() => releaseDecision(bytes, keys, [signWith(one, bytes), signWith(one, bytes)]), /1 valid signature/);
  assert.throws(() => releaseDecision(bytes, keys, [signWith(one, bytes), signWith(stranger, bytes)]), /1 valid signature/);
  const decision = releaseDecision(bytes, keys, [signWith(one, bytes), signWith(three, bytes)]);
  assert.equal(decision.signed, true);
  assert.equal(decision.signatures.length, 2);
});

test('garden_signed_release_refuses_a_modified_file: signatures over one build do not pass for a build with one changed byte', () => {
  const [one, two] = [releaseKey(), releaseKey()];
  const signed = manifestBytes(garden({ 'a.js': 'a', 'b.js': 'b' }));
  const changed = manifestBytes(garden({ 'a.js': 'a', 'b.js': 'B' }));
  const signatures = [signWith(one, signed), signWith(two, signed)];
  assert.equal(releaseDecision(signed, [one.entry, two.entry], signatures).signed, true);
  assert.throws(() => releaseDecision(changed, [one.entry, two.entry], signatures), /0 valid signature/);
});

test('garden_release_keys_must_match_their_ids', () => {
  const one = releaseKey();
  assert.throws(() => releaseDecision(Buffer.from('{}'), [{ ...one.entry, key_id: '00'.repeat(8) }], []), /does not match its public key/);
});
