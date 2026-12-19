#!/usr/bin/env node
/**
 * Put the signed Garden app into the site output, or say that none is out.
 *
 *   node scripts/garden-release.mjs <dist> [<dir with budlum-garden.apk, .sha256, version, fingerprint>]
 *
 * The deploy step downloads the release assets of the newest `garden-v*` tag
 * into a directory and runs this. The file is served only when its SHA-256
 * equals the published `.sha256` and its signing certificate fingerprint
 * equals GARDEN_SIGNING_FINGERPRINT, the fingerprint of the release key kept
 * in the repository's secrets. Anything else, a debug-signed build included,
 * leaves the button at "not published yet".
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = 'budlum-garden.apk';

/** The release record for `apk`, or an error naming what does not match. */
export function checkRelease({ apk, sha256File, version, fingerprint, expectedFingerprint }) {
  const digest = createHash('sha256').update(apk).digest('hex');
  const published = String(sha256File).trim().split(/\s+/)[0]?.toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(published ?? '') || published !== digest) throw new Error(`digest ${digest} is not the published ${published}`);
  const normal = (value) => String(value ?? '').replace(/[^0-9a-f]/gi, '').toUpperCase();
  if (normal(expectedFingerprint).length !== 64 || normal(fingerprint) !== normal(expectedFingerprint)) throw new Error('signing fingerprint is not the release key');
  if (!/^\d+\.\d+\.\d+$/.test(String(version))) throw new Error(`version ${version} is not a release version`);
  return { published: true, version: String(version), sha256: digest, file: FILE, fingerprint: normal(fingerprint) };
}

function main([dist, assets]) {
  const out = join(dist, 'garden');
  const unpublished = () => { writeFileSync(join(out, 'release.json'), JSON.stringify({ published: false }, null, 2) + '\n'); console.log('No signed release: the button says not published yet.'); };
  if (!assets || !existsSync(join(assets, FILE))) return unpublished();
  try {
    const release = checkRelease({
      apk: readFileSync(join(assets, FILE)),
      sha256File: readFileSync(join(assets, `${FILE}.sha256`), 'utf8'),
      version: readFileSync(join(assets, 'version'), 'utf8').trim(),
      fingerprint: readFileSync(join(assets, 'fingerprint'), 'utf8').trim(),
      expectedFingerprint: process.env.GARDEN_SIGNING_FINGERPRINT,
    });
    copyFileSync(join(assets, FILE), join(out, FILE));
    writeFileSync(join(out, `${FILE}.sha256`), `${release.sha256}  ${FILE}\n`);
    writeFileSync(join(out, 'release.json'), JSON.stringify(release, null, 2) + '\n');
    console.log(`Serving ${FILE} ${release.version} ${release.sha256}`);
  } catch (error) {
    console.error(`Refusing the release: ${error.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
