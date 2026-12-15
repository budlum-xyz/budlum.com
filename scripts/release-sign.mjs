#!/usr/bin/env node
/**
 * Offline signing of a Garden Web release, for the holders of release keys.
 *
 * `node scripts/release-sign.mjs <garden-release.json> <private-key.pem>`
 * prints `{"key_id","sig"}`: the Ed25519 signature, in hex, over the manifest
 * digest H(b"BDLM_GARDEN_RELEASE_V1", manifest bytes), and the key id, the
 * first 8 bytes of SHA-256 of the 32-byte public key in hex. Holders commit
 * their entries to release/signatures/<version>.json. A private key never
 * enters this repository or a workflow.
 */
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { manifestDigest } from './release-manifest.mjs';

/** The key id of a raw 32-byte Ed25519 public key. */
export const keyId = (publicKey) => createHash('sha256').update(publicKey).digest('hex').slice(0, 16);
/** The raw 32-byte public key of a Node KeyObject. */
export const rawPublicKey = (key) => Buffer.from(createPublicKey(key).export({ format: 'jwk' }).x, 'base64url');

const [manifestPath, keyPath] = process.argv.slice(2);
if (manifestPath && keyPath) {
  const privateKey = createPrivateKey(readFileSync(keyPath));
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('A release key is an Ed25519 key.');
  const digest = manifestDigest(readFileSync(manifestPath));
  console.log(JSON.stringify({ key_id: keyId(rawPublicKey(privateKey)), sig: sign(null, digest, privateKey).toString('hex') }));
}
