#!/usr/bin/env node
/**
 * The Garden Web release manifest (Garden Protocol v4, section 5.18).
 *
 * `node scripts/release-manifest.mjs [--dist dist] [--version x.y.z] [--created YYYY-MM-DD]`
 * writes `dist/garden/garden-release.json` over every file of `dist/garden/`
 * except the manifest and its signature file, and prints its digest.
 *
 * The manifest is canonical JSON: keys sorted, no whitespace, files sorted by
 * path. Its digest is H(b"BDLM_GARDEN_RELEASE_V1", manifest bytes), where H is
 * Budlum's hash_fields: SHA-256 over each field's length as u64 little-endian
 * followed by its bytes. Release keys sign that digest with Ed25519.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RELEASE_TAG = 'BDLM_GARDEN_RELEASE_V1';
export const MANIFEST = 'garden-release.json';
export const SIGNATURES = 'garden-release.sig';
const HEX40 = /^[0-9a-f]{40}$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Budlum's hash_fields: SHA-256 over (u64 little-endian length, bytes) of each field. */
export function hashFields(fields) {
  const hash = createHash('sha256');
  for (const field of fields) {
    const bytes = typeof field === 'string' ? Buffer.from(field, 'utf8') : Buffer.from(field);
    const length = Buffer.alloc(8);
    length.writeBigUInt64LE(BigInt(bytes.length));
    hash.update(length);
    hash.update(bytes);
  }
  return hash.digest();
}
/** The digest release keys sign: H(b"BDLM_GARDEN_RELEASE_V1", manifest bytes). */
export const manifestDigest = (bytes) => hashFields([RELEASE_TAG, bytes]);

/** JSON with sorted keys and no whitespace, the only form a manifest takes. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error(`A manifest holds only integers, not ${value}.`);
  return JSON.stringify(value);
}

function walk(root, dir = root) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(root, path));
    else out.push(relative(root, path).split(sep).join('/'));
  }
  return out;
}

/** The manifest object of a built `garden/` directory. */
export function buildManifest(gardenDir, { budlumCommit, siteCommit, version, created, wasmSha256 }) {
  if (!HEX40.test(budlumCommit)) throw new Error('budlum_commit must be 40 lowercase hex characters.');
  if (!HEX40.test(siteCommit)) throw new Error('site_commit must be 40 lowercase hex characters.');
  if (!SEMVER.test(version)) throw new Error('version must be a semantic version x.y.z.');
  if (!DAY.test(created)) throw new Error('created must be a day YYYY-MM-DD.');
  if (!/^[0-9a-f]{64}$/.test(wasmSha256)) throw new Error('wasm_sha256 must be 64 lowercase hex characters.');
  const files = walk(gardenDir).filter((path) => path !== MANIFEST && path !== SIGNATURES).sort().map((path) => {
    const bytes = readFileSync(join(gardenDir, path));
    return { bytes: bytes.length, path, sha256: createHash('sha256').update(bytes).digest('hex') };
  });
  return { budlum_commit: budlumCommit, created, files, site_commit: siteCommit, version, wasm_sha256: wasmSha256 };
}

function argument(name, fallback) {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : fallback;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dist = resolve(root, argument('dist', 'dist'));
  const lock = JSON.parse(readFileSync(resolve(root, 'garden-core.lock.json'), 'utf8'));
  const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
  const siteCommit = argument('site-commit', process.env.GITHUB_SHA ?? '');
  const created = argument('created', process.env.SOURCE_DATE_EPOCH ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString().slice(0, 10) : '');
  const manifest = buildManifest(join(dist, 'garden'), { budlumCommit: lock.budlum_commit, siteCommit, version: argument('version', pkg.version), created, wasmSha256: lock.wasm_sha256 });
  const bytes = Buffer.from(canonicalJson(manifest), 'utf8');
  writeFileSync(join(dist, 'garden', MANIFEST), bytes);
  console.log(`${MANIFEST} ${manifest.files.length} files, digest ${manifestDigest(bytes).toString('hex')}`);
}
