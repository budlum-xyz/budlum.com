import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkRelease, newest } from '../../scripts/garden-release.mjs';
import { loadRelease } from '../../src/garden/release.ts';

const apk = Buffer.from('a signed release, as the build of the site fetched it');
const digest = createHash('sha256').update(apk).digest('hex');
const certificate = 'ab'.repeat(32);
const good = { apk, version: '1.0.0', sha256File: `${digest}  budlum-garden.apk\n`, certificateFile: `${certificate}\n`, pinned: `${certificate}\n`, signer: certificate };
const assets = (tag, names = ['budlum-garden.apk', 'budlum-garden.apk.sha256', 'budlum-garden.apk.cert-sha256']) => names.map((name) => ({ name, state: 'uploaded', browser_download_url: `https://github.com/budlum-xyz/budlum.com/releases/download/${tag}/${name}` }));
const release = (tag, more = {}) => ({ tag_name: tag, draft: false, prerelease: false, assets: assets(tag), ...more });

test('garden_site_serves_the_newest_whole_release', () => {
  const found = newest([
    release('garden-v1.2.0'), release('garden-v1.10.0'), release('garden-v1.9.9'),
    release('garden-v2.0.0', { draft: true }), release('garden-v3.0.0', { prerelease: true }),
    release('garden-v4.0.0', { assets: assets('garden-v4.0.0', ['budlum-garden.apk']) }), release('garden-apk-v9.0.0'), release('v9.0.0'),
  ]);
  assert.equal(found.version, '1.10.0');
  assert.match(found.apk, /\/garden-v1\.10\.0\/budlum-garden\.apk$/);
  assert.equal(newest([]), null);
});

test('garden_download_matches_published_digest', async () => {
  const said = checkRelease(good);
  assert.deepEqual(said, { published: true, version: '1.0.0', file: 'budlum-garden-1.0.0.apk', bytes: apk.length, sha256: digest, certificate });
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
  assert.throws(() => checkRelease({ ...good, certificateFile: 'cd'.repeat(32) }), /certificate/);
  assert.throws(() => checkRelease({ ...good, signer: 'cd'.repeat(32) }), /signed with/);
  assert.throws(() => checkRelease({ ...good, pinned: '' }), /certificate/);
});
