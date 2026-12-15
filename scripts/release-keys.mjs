#!/usr/bin/env node
/**
 * Writes src/garden/host/release-keys.ts from release/keys.json, so the
 * Garden Web release keys are compiled into the page and the service worker
 * of a build. Run before `vite build` (see package.json). With no keys the
 * build is unsigned, and Garden Web says so.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const keys = JSON.parse(readFileSync(new URL('release/keys.json', `file://${root}`), 'utf8'));
if (!Array.isArray(keys) || keys.some((key) => !/^[0-9a-f]{16}$/.test(key.key_id ?? '') || !/^[0-9a-f]{64}$/.test(key.public_key ?? ''))) throw new Error('release/keys.json must list {"key_id", "public_key"} entries in lowercase hex.');
const body = `/** Generated from release/keys.json by scripts/release-keys.mjs; do not edit. */
export type ReleaseKey = { keyId: string; publicKey: string };
/** The Garden Web release keys this build trusts; none means an unsigned build. */
export const RELEASE_KEYS: readonly ReleaseKey[] = ${JSON.stringify(keys.map((key) => ({ keyId: key.key_id, publicKey: key.public_key })))};
/** Signatures by distinct release keys a release needs. */
export const RELEASE_THRESHOLD = 2;
`;
writeFileSync(new URL('src/garden/host/release-keys.ts', `file://${root}`), body);
console.log(`release-keys.ts: ${keys.length} release key(s)`);
