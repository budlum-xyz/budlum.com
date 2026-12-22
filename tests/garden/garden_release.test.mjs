import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkRelease, externalRelease } from '../../scripts/garden-release.mjs';

const apk = Buffer.from('a signed release, as the deploy step fetched it');
const digest = createHash('sha256').update(apk).digest('hex');
const fingerprint = 'AB'.repeat(32);

test('garden_site_links_to_the_latest_published_APK_from_the_canonical_repository', () => {
  const release = externalRelease([
    { tag_name: 'garden-apk-v0.16', draft: false, prerelease: false, published_at: '2026-10-01T12:00:00Z', html_url: 'https://github.com/budlum-xyz/budlum/releases/tag/garden-apk-v0.16', assets: [{ name: 'garden-0.16.apk', state: 'uploaded', digest: `sha256:${'a'.repeat(64)}`, browser_download_url: 'https://github.com/budlum-xyz/budlum/releases/download/garden-apk-v0.16/garden-0.16.apk' }] },
    { tag_name: 'garden-apk-v0.17', draft: false, prerelease: false, published_at: '2026-11-28T18:03:58Z', html_url: 'https://github.com/budlum-xyz/budlum/releases/tag/garden-apk-v0.17', assets: [{ name: 'garden-0.17.apk', state: 'uploaded', digest: `sha256:${'b'.repeat(64)}`, browser_download_url: 'https://github.com/budlum-xyz/budlum/releases/download/garden-apk-v0.17/garden-0.17.apk' }] },
    { tag_name: 'garden-apk-v9.9.9', draft: true, prerelease: false, published_at: '2026-12-01T12:00:00Z', assets: [] },
  ]);
  assert.deepEqual(release, { published: true, version: '0.17', sha256: 'b'.repeat(64), file: 'garden-0.17.apk', url: 'https://github.com/budlum-xyz/budlum/releases/download/garden-apk-v0.17/garden-0.17.apk', releaseUrl: 'https://github.com/budlum-xyz/budlum/releases/tag/garden-apk-v0.17' });
  assert.deepEqual(externalRelease([{ tag_name: 'garden-apk-v0.17', draft: false, prerelease: false, assets: [] }]), { published: false });
});

test('garden_download_matches_published_digest', () => {
  const release = checkRelease({ apk, sha256File: `${digest}  budlum-garden.apk\n`, version: '1.0.0', fingerprint, expectedFingerprint: fingerprint });
  assert.deepEqual(release, { published: true, version: '1.0.0', sha256: digest, file: 'budlum-garden.apk', fingerprint });
  // A file that is not the published one is not served.
  assert.throws(() => checkRelease({ apk: Buffer.concat([apk, Buffer.from('x')]), sha256File: digest, version: '1.0.0', fingerprint, expectedFingerprint: fingerprint }), /digest/);
  // Nor is one signed by another key, a debug key included.
  assert.throws(() => checkRelease({ apk, sha256File: digest, version: '1.0.0', fingerprint: 'CD'.repeat(32), expectedFingerprint: fingerprint }), /fingerprint/);
  assert.throws(() => checkRelease({ apk, sha256File: digest, version: '1.0.0', fingerprint, expectedFingerprint: '' }), /fingerprint/);
});
