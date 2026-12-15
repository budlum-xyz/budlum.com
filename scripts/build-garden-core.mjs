#!/usr/bin/env node
/**
 * Build the Garden core for the browser from a Budlum checkout, reproducibly.
 *
 * `node scripts/build-garden-core.mjs --budlum <path> [--check]`
 *
 * Builds `crates/garden-wasm` of the checkout with Rust 1.97.1 for
 * wasm32-unknown-unknown (release, one codegen unit, paths remapped to
 * /budlum), runs wasm-bindgen 0.2.130 with `--target web --out-name
 * garden_wasm`, and writes `public/garden/core/garden_wasm_bg.wasm` and
 * `public/garden/core/garden_wasm.js` with `garden-core.lock.json`. With
 * `--check` it writes nothing and fails when the built files differ from the
 * committed ones: the site ships exactly the core of the pinned commit.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RUST = '1.97.1';
export const WASM_BINDGEN = '0.2.130';
export const MAX_WASM_BYTES = 8 * 1024 * 1024;
const root = fileURLToPath(new URL('../', import.meta.url));
const out = join(root, 'public', 'garden', 'core');
const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

function argument(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
}

const budlum = argument('budlum');
if (!budlum) { console.error('Usage: node scripts/build-garden-core.mjs --budlum <path to a budlum checkout> [--check]'); process.exit(2); }
const checkout = resolve(budlum);
const crate = join(checkout, 'crates', 'garden-wasm');
if (!existsSync(join(crate, 'Cargo.toml'))) { console.error(`${crate} has no Cargo.toml: this checkout has no Garden core.`); process.exit(1); }
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim();
const env = { ...process.env, RUSTFLAGS: `--remap-path-prefix=${checkout}=/budlum`, CARGO_PROFILE_RELEASE_CODEGEN_UNITS: '1', CARGO_INCREMENTAL: '0' };
execFileSync('cargo', [`+${RUST}`, 'build', '--locked', '--release', '--target', 'wasm32-unknown-unknown', '--manifest-path', join(crate, 'Cargo.toml')], { stdio: 'inherit', env });
const built = join(crate, 'target', 'wasm32-unknown-unknown', 'release', 'garden_wasm.wasm');
const staging = join(crate, 'target', 'garden-web');
mkdirSync(staging, { recursive: true });
const version = execFileSync('wasm-bindgen', ['--version'], { encoding: 'utf8' }).trim();
if (version !== `wasm-bindgen ${WASM_BINDGEN}`) { console.error(`Need wasm-bindgen ${WASM_BINDGEN}, found "${version}".`); process.exit(1); }
execFileSync('wasm-bindgen', ['--target', 'web', '--out-name', 'garden_wasm', '--out-dir', staging, built], { stdio: 'inherit' });
const wasm = join(staging, 'garden_wasm_bg.wasm');
const js = join(staging, 'garden_wasm.js');
if (readFileSync(wasm).length > MAX_WASM_BYTES) { console.error(`garden_wasm_bg.wasm is larger than ${MAX_WASM_BYTES} bytes.`); process.exit(1); }
const lock = { budlum_commit: commit, js_sha256: sha256(js), rust: RUST, wasm_bindgen: WASM_BINDGEN, wasm_sha256: sha256(wasm) };
console.log(JSON.stringify(lock, null, 2));
if (process.argv.includes('--check')) {
  const committed = JSON.parse(readFileSync(join(root, 'garden-core.lock.json'), 'utf8'));
  const same = committed.budlum_commit === lock.budlum_commit && committed.wasm_sha256 === lock.wasm_sha256 && committed.js_sha256 === lock.js_sha256;
  if (!same) { console.error('The Garden core built from the pinned commit differs from the committed lock: the build is not reproducible or the lock is stale.'); process.exit(1); }
  console.log('The committed Garden core is the reproducible build of its pinned commit.');
} else {
  mkdirSync(out, { recursive: true });
  copyFileSync(wasm, join(out, 'garden_wasm_bg.wasm'));
  copyFileSync(js, join(out, 'garden_wasm.js'));
  writeFileSync(join(root, 'garden-core.lock.json'), JSON.stringify(lock, null, 2) + '\n');
}
