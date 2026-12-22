#!/usr/bin/env node
/**
 * Publish metadata for the latest official Garden APK release into the site.
 *
 *   node scripts/garden-release.mjs <dist> --github
 *
 * The APK itself stays on the budlum-xyz/budlum GitHub release. The page
 * links directly to that asset; its public release API record supplies the
 * immutable tag, asset URL, and SHA-256 digest. If no APK release exists,
 * the page reports that honestly.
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
  if (!/^\d+(?:\.\d+){1,2}$/.test(String(version))) throw new Error(`version ${version} is not a release version`);
  return { published: true, version: String(version), sha256: digest, file: FILE, fingerprint: normal(fingerprint) };
}

/** Select a published Garden APK from the canonical Budlum repository release API. */
export function externalRelease(releases) {
  const tagPattern = /^garden-apk-v(\d+(?:\.\d+){1,2})$/;
  const candidates = releases
    .filter((release) => !release.draft && !release.prerelease && tagPattern.test(release.tag_name ?? ''))
    .sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  for (const release of candidates) {
    const version = release.tag_name.match(tagPattern)?.[1];
    const file = `garden-${version}.apk`;
    const asset = release.assets?.find((item) => item.name === file && item.state === 'uploaded');
    const digest = asset?.digest?.match(/^sha256:([0-9a-f]{64})$/i)?.[1]?.toLowerCase();
    const url = asset?.browser_download_url;
    const expectedUrl = `https://github.com/budlum-xyz/budlum/releases/download/${release.tag_name}/${file}`;
    if (!version || !asset || !digest || url !== expectedUrl || release.html_url !== `https://github.com/budlum-xyz/budlum/releases/tag/${release.tag_name}`) continue;
    return { published: true, version, sha256: digest, file, url, releaseUrl: release.html_url };
  }
  return { published: false };
}

async function publishLatest(dist) {
  const response = await fetch('https://api.github.com/repos/budlum-xyz/budlum/releases?per_page=100', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'budlum.com-garden-release' },
  });
  if (!response.ok) throw new Error(`Garden releases API returned ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('Garden releases API returned an unexpected response');
  const release = externalRelease(data);
  const out = join(dist, 'garden');
  writeFileSync(join(out, 'release.json'), JSON.stringify(release, null, 2) + '\n');
  if (release.published) console.log(`Linked Garden ${release.version}: ${release.url} (${release.sha256})`);
  else console.log('No published Garden APK release found.');
}

async function main([dist, mode]) {
  if (mode === '--github') {
    try { await publishLatest(dist); }
    catch (error) { console.error(`Could not determine the published Garden APK: ${error.message}`); process.exitCode = 1; }
    return;
  }
  const out = join(dist, 'garden');
  const unpublished = () => { writeFileSync(join(out, 'release.json'), JSON.stringify({ published: false }, null, 2) + '\n'); console.log('No signed release: the button says not published yet.'); };
  const assets = mode;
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

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
