import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkRelease, newest } from '../../scripts/garden-release.mjs';
import { loadRelease } from '../../src/garden/release.ts';

const apk = Buffer.from('a signed file, as it lies in garden/release');
const digest = createHash('sha256').update(apk).digest('hex');
const certificate = 'ab'.repeat(32);
const name = 'budlum-garden-1.0.0.apk';
const good = { name, apk, sha256File: `${digest}  ${name}\n`, pinned: `${certificate}\n`, signer: certificate };

test('garden_site_serves_the_newest_whole_release', () => {
  const whole = (...versions) => versions.flatMap((version) => [`budlum-garden-${version}.apk`, `budlum-garden-${version}.apk.sha256`]);
  assert.equal(newest([...whole('1.2.0', '1.10.0', '1.9.9'), 'budlum-garden-4.0.0.apk', 'budlum-garden-unsigned.apk', 'budlum-garden-unsigned.apk.sha256', 'README.md']), 'budlum-garden-1.10.0.apk');
  assert.equal(newest([]), null);
});

test('garden_download_matches_published_digest', async () => {
  const said = checkRelease(good);
  assert.deepEqual(said, { published: true, version: '1.0.0', file: name, bytes: apk.length, sha256: digest, certificate });
  // The page takes the record the script writes, and nothing less.
  const answer = globalThis.fetch;
  try {
    for (const [body, published] of [[said, true], [{ ...said, sha256: 'x' }, false], [{ ...said, file: 'other.apk' }, false], [{ published: false }, false]]) {
      globalThis.fetch = async () => new Response(JSON.stringify(body), { status: 200 });
      assert.equal((await loadRelease('/')).published, published);
    }
  } finally { globalThis.fetch = answer; }
  // A file that is not the published one is not served, nor one of another key.
  assert.throws(() => checkRelease({ ...good, apk: Buffer.concat([apk, Buffer.from('x')]) }), /digest/);
  assert.throws(() => checkRelease({ ...good, name: 'other.apk' }), /no version/);
  assert.throws(() => checkRelease({ ...good, signer: 'cd'.repeat(32) }), /signed with/);
  assert.throws(() => checkRelease({ ...good, pinned: '' }), /signed with/);
});
