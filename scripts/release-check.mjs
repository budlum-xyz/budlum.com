#!/usr/bin/env node
/**
 * The deploy rule for Garden Web releases (Garden Protocol v4, section 5.18).
 *
 * `node scripts/release-check.mjs [--dist dist]` reads the manifest the build
 * wrote and release/keys.json. With no release keys the build is unsigned:
 * no signature file is published and Garden Web says so. With keys, at least
 * two valid Ed25519 signatures by distinct listed keys over the manifest
 * digest must be committed in release/signatures/<version>.json; they are
 * copied to dist/garden/garden-release.sig, and anything less refuses the
 * deploy. Browsers verify again with the Garden core, never with WebCrypto.
 */
import { createPublicKey, verify } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANIFEST, SIGNATURES, manifestDigest } from './release-manifest.mjs';
import { keyId } from './release-sign.mjs';

export const THRESHOLD = 2;
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

/** Valid signatures by distinct listed keys over a manifest; strict hex and lengths, unknown keys ignored. */
export function validSigners(manifestBytes, keys, signatures) {
  const digest = manifestDigest(manifestBytes);
  const byId = new Map();
  for (const entry of keys) {
    const publicKey = Buffer.from(entry.public_key ?? '', 'hex');
    if (publicKey.length !== 32 || entry.key_id !== keyId(publicKey)) throw new Error(`release/keys.json: key ${entry.key_id} does not match its public key.`);
    byId.set(entry.key_id, publicKey);
  }
  const signers = new Set();
  for (const { key_id: id, sig } of signatures) {
    const publicKey = byId.get(id);
    if (!publicKey || !/^[0-9a-f]{128}$/.test(sig ?? '')) continue;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, publicKey]), format: 'der', type: 'spki' });
    if (verify(null, digest, key, Buffer.from(sig, 'hex'))) signers.add(id);
  }
  return signers;
}

/** The deploy decision: `{ signed: false }`, `{ signed: true, signatures }`, or an error. */
export function releaseDecision(manifestBytes, keys, signatures) {
  if (!keys.length) return { signed: false };
  const signers = validSigners(manifestBytes, keys, signatures ?? []);
  if (signers.size < THRESHOLD) throw new Error(`The release has ${signers.size} valid signature(s) by distinct release keys; ${THRESHOLD} are required.`);
  return { signed: true, signatures: (signatures ?? []).filter((entry) => signers.has(entry.key_id)) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const at = process.argv.indexOf('--dist');
  const garden = join(resolve(root, at >= 0 ? process.argv[at + 1] : 'dist'), 'garden');
  const manifestBytes = readFileSync(join(garden, MANIFEST));
  const { version } = JSON.parse(manifestBytes.toString('utf8'));
  const keys = JSON.parse(readFileSync(resolve(root, 'release/keys.json'), 'utf8'));
  const signaturesPath = resolve(root, 'release/signatures', `${version}.json`);
  const signatures = existsSync(signaturesPath) ? JSON.parse(readFileSync(signaturesPath, 'utf8')) : [];
  const decision = releaseDecision(manifestBytes, keys, signatures);
  if (!decision.signed) { console.log('release/keys.json lists no release key: this Garden Web build is published unsigned.'); process.exit(0); }
  writeFileSync(join(garden, SIGNATURES), JSON.stringify(decision.signatures));
  console.log(`Release ${version} carries ${decision.signatures.length} valid signatures.`);
}
