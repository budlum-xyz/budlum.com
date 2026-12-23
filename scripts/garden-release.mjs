#!/usr/bin/env node
/**
 * Put the signed Garden APK into the built site, so the page and the file
 * come from one address.
 *
 *   node scripts/garden-release.mjs <dist>
 *
 * garden/release/ holds the APK beside its SHA-256; garden/sign.sh writes
 * both. The file is served only when that digest is its own, Android's
 * verifier accepts it, and the certificate it finds is the one named in
 * garden/certificate.sha256. Without a file the page says that there is none
 * yet.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NAME = /^budlum-garden-(\d+)\.(\d+)\.(\d+)\.apk$/;
const DIGEST = /^[0-9a-f]{64}$/;

/** The first word of a digest file, as 64 lower case hex digits or nothing. */
const digestIn = (text) => { const word = String(text).trim().split(/\s+/)[0]?.replace(/:/g, '').toLowerCase() ?? ''; return DIGEST.test(word) ? word : null; };

/** The APK of the newest version among `names` that has its digest beside it. */
export function newest(names) {
  return names
    .filter((name) => names.includes(`${name}.sha256`))
    .map((name) => ({ name, order: NAME.exec(name)?.slice(1).map(Number) }))
    .filter((one) => one.order)
    .sort((a, b) => b.order[0] - a.order[0] || b.order[1] - a.order[1] || b.order[2] - a.order[2])[0]?.name ?? null;
}

/** What the page is told of `apk`, or an error naming what does not match. */
export function checkRelease({ name, apk, sha256File, pinned, signer }) {
  const version = NAME.exec(name)?.slice(1).join('.');
  if (!version) throw new Error(`${name} names no version`);
  const digest = createHash('sha256').update(apk).digest('hex');
  const published = digestIn(sha256File);
  if (published !== digest) throw new Error(`digest ${digest} is not the published ${published}`);
  const ours = digestIn(pinned);
  if (!ours || digestIn(signer) !== ours) throw new Error(`the file is signed with ${digestIn(signer)}, not with ${ours}`);
  return { published: true, version, file: name, bytes: apk.length, sha256: digest, certificate: ours };
}

/** The certificate Android's verifier finds on the file, once it accepted it. */
function signerOf(file) {
  const tools = join(process.env.ANDROID_HOME ?? '', 'build-tools');
  const found = process.env.APKSIGNER ?? (existsSync(tools) ? readdirSync(tools).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((version) => join(tools, version, 'apksigner')).find((path) => existsSync(path)) : undefined);
  if (!found) throw new Error('no apksigner: set ANDROID_HOME or APKSIGNER');
  const said = execFileSync(found, ['verify', '--min-sdk-version', '29', '--print-certs', file], { encoding: 'utf8' });
  return /certificate SHA-256 digest: ([0-9a-f]{64})/.exec(said)?.[1] ?? '';
}

function main([dist]) {
  const garden = fileURLToPath(new URL('../garden/', import.meta.url));
  const from = join(garden, 'release'); const to = join(dist, 'garden');
  const say = (release) => writeFileSync(join(to, 'release.json'), JSON.stringify(release, null, 2) + '\n');
  const name = newest(existsSync(from) ? readdirSync(from) : []);
  if (!name) { say({ published: false }); console.log('No signed APK yet: the page says so.'); return; }
  const file = join(from, name);
  const release = checkRelease({
    name, apk: readFileSync(file), sha256File: readFileSync(`${file}.sha256`, 'utf8'),
    pinned: readFileSync(join(garden, 'certificate.sha256'), 'utf8'), signer: signerOf(file),
  });
  copyFileSync(file, join(to, name));
  say(release);
  console.log(`Serving ${release.file}: ${release.bytes} bytes, ${release.sha256}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
