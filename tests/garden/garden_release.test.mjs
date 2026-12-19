import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkRelease } from '../../scripts/garden-release.mjs';

const apk = Buffer.from('a signed release, as the deploy step fetched it');
const digest = createHash('sha256').update(apk).digest('hex');
const fingerprint = 'AB'.repeat(32);

test('garden_download_matches_published_digest', () => {
  const release = checkRelease({ apk, sha256File: `${digest}  budlum-garden.apk\n`, version: '1.0.0', fingerprint, expectedFingerprint: fingerprint });
  assert.deepEqual(release, { published: true, version: '1.0.0', sha256: digest, file: 'budlum-garden.apk', fingerprint });
  // A file that is not the published one is not served.
  assert.throws(() => checkRelease({ apk: Buffer.concat([apk, Buffer.from('x')]), sha256File: digest, version: '1.0.0', fingerprint, expectedFingerprint: fingerprint }), /digest/);
  // Nor is one signed by another key, a debug key included.
  assert.throws(() => checkRelease({ apk, sha256File: digest, version: '1.0.0', fingerprint: 'CD'.repeat(32), expectedFingerprint: fingerprint }), /fingerprint/);
  assert.throws(() => checkRelease({ apk, sha256File: digest, version: '1.0.0', fingerprint, expectedFingerprint: '' }), /fingerprint/);
});
