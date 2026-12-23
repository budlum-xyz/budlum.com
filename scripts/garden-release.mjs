#!/usr/bin/env node
/**
 * Put the published Garden APK into the built site, so the page and the file
 * come from one address.
 *
 *   node scripts/garden-release.mjs <dist>
 *
 * The newest garden-v<version> release of this repository carries the APK,
 * its SHA-256 and the SHA-256 of the certificate it is signed with. The file
 * is served only when all three agree, the certificate is the one named in
 * garden/certificate.sha256, and Android's own verifier accepts the file.
 * Without a release the page says that there is none yet.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPOSITORY = 'budlum-xyz/budlum.com';
const APK = 'budlum-garden.apk';
const TAG = /^garden-v(\d+)\.(\d+)\.(\d+)$/;
const DIGEST = /^[0-9a-f]{64}$/;

const parts = (tag) => TAG.exec(tag ?? '')?.slice(1).map(Number) ?? null;
/** The first word of a digest file, as 64 lower case hex digits or nothing. */
const digestIn = (text) => { const word = String(text).trim().split(/\s+/)[0]?.replace(/:/g, '').toLowerCase() ?? ''; return DIGEST.test(word) ? word : null; };

/** The newest published release that carries the APK and both digests. */
export function newest(releases) {
  const whole = releases
    .filter((release) => !release.draft && !release.prerelease && parts(release.tag_name))
    .map((release) => {
      const asset = (name) => release.assets?.find((one) => one.name === name && one.state === 'uploaded')?.browser_download_url;
      return { version: release.tag_name.slice('garden-v'.length), order: parts(release.tag_name), apk: asset(APK), sha256: asset(`${APK}.sha256`), certificate: asset(`${APK}.cert-sha256`) };
    })
    .filter((release) => release.apk && release.sha256 && release.certificate)
    .sort((a, b) => b.order[0] - a.order[0] || b.order[1] - a.order[1] || b.order[2] - a.order[2]);
  return whole[0] ?? null;
}

/** What the page is told of `apk`, or an error naming what does not match. */
export function checkRelease({ apk, version, sha256File, certificateFile, pinned, signer }) {
  const digest = createHash('sha256').update(apk).digest('hex');
  const published = digestIn(sha256File);
  if (published !== digest) throw new Error(`digest ${digest} is not the published ${published}`);
  const release = digestIn(certificateFile); const ours = digestIn(pinned);
  if (!ours || release !== ours) throw new Error(`certificate ${release} is not the pinned ${ours}`);
  if (digestIn(signer) !== ours) throw new Error(`the file is signed with ${digestIn(signer)}, not with ${ours}`);
  if (!parts(`garden-v${version}`)) throw new Error(`version ${version} is not a release version`);
  return { published: true, version, file: `budlum-garden-${version}.apk`, bytes: apk.length, sha256: digest, certificate: ours };
}

/** The certificate Android's verifier finds on the file, once it accepted it. */
function signerOf(file) {
  const tools = join(process.env.ANDROID_HOME ?? '', 'build-tools');
  const found = process.env.APKSIGNER ?? (existsSync(tools) ? readdirSync(tools).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((version) => join(tools, version, 'apksigner')).find((path) => existsSync(path)) : undefined);
  if (!found) throw new Error('no apksigner: set ANDROID_HOME or APKSIGNER');
  const said = execFileSync(found, ['verify', '--min-sdk-version', '29', '--print-certs', file], { encoding: 'utf8' });
  return /certificate SHA-256 digest: ([0-9a-f]{64})/.exec(said)?.[1] ?? '';
}

async function get(url, accept) {
  const headers = { Accept: accept, 'User-Agent': 'budlum.com-garden-release' };
  if (process.env.GITHUB_TOKEN && url.startsWith('https://api.github.com/')) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
}

async function main([dist]) {
  const out = join(dist, 'garden');
  const say = (release) => writeFileSync(join(out, 'release.json'), JSON.stringify(release, null, 2) + '\n');
  const releases = await (await get(`https://api.github.com/repos/${REPOSITORY}/releases?per_page=50`, 'application/vnd.github+json')).json();
  const found = newest(Array.isArray(releases) ? releases : []);
  if (!found) { say({ published: false }); console.log('No signed release yet: the page says so.'); return; }
  const [apk, sha256File, certificateFile] = await Promise.all([
    get(found.apk, 'application/octet-stream').then(async (response) => Buffer.from(await response.arrayBuffer())),
    get(found.sha256, 'text/plain').then((response) => response.text()), get(found.certificate, 'text/plain').then((response) => response.text()),
  ]);
  const room = mkdtempSync(join(tmpdir(), 'garden-release-'));
  try {
    const file = join(room, APK); writeFileSync(file, apk);
    const pinned = readFileSync(fileURLToPath(new URL('../garden/certificate.sha256', import.meta.url)), 'utf8');
    const release = checkRelease({ apk, version: found.version, sha256File, certificateFile, pinned, signer: signerOf(file) });
    writeFileSync(join(out, release.file), apk);
    say(release);
    console.log(`Serving ${release.file}: ${release.bytes} bytes, ${release.sha256}`);
  } finally { rmSync(room, { recursive: true, force: true }); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
