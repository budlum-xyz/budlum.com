/**
 * Canaries for the repository gates: each gate is run on a small repository
 * that breaks it on purpose and must fail there. A gate that passes a tree it
 * was written to reject proves nothing when it passes the real one.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/garden-gates.mjs', import.meta.url));

function repository(files) {
  const root = mkdtempSync(join(tmpdir(), 'gates-'));
  for (const [path, content] of Object.entries({ 'package-lock.json': '{"packages":{}}', ...files })) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '-A'], { cwd: root });
  return root;
}
const run = (root, gate) => spawnSync(process.execPath, [script, gate], { cwd: root, encoding: 'utf8' });

const workflow = (body) => `name: x\non: push\npermissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n${body}`;
const pinned = '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n        with:\n          persist-credentials: false\n';

const canaries = [
  ['actions_pinned', { '.github/workflows/a.yml': workflow('      - uses: actions/checkout@v4\n        with:\n          persist-credentials: false\n') }],
  ['workflow_permissions', { '.github/workflows/a.yml': 'name: x\non: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true\n' }],
  ['checkout_no_credentials', { '.github/workflows/a.yml': workflow('      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n      - run: true\n') }],
  ['no_pull_request_target', { '.github/workflows/a.yml': workflow(pinned).replace('on: push', 'on: pull_request_target') }],
  ['lockfile_integrity', { 'package-lock.json': JSON.stringify({ packages: { '': {}, 'node_modules/x': { resolved: 'https://evil.example/x.tgz', integrity: 'sha1-abc' } } }) }],
  ['content_policy', { 'scripts/prerender.mjs': 'const tags = [];\n' }],
  ['content_policy', { 'scripts/prerender.mjs': "\"script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval'\"\n<meta http-equiv=\"Content-Security-Policy\" />\n" }],
  // Assembled here, so this file itself carries no secret-looking line and no Turkish word.
  ['no_secrets', { 'notes.txt': ['-----BEGIN OPENSSH', 'PRIVATE KEY-----'].join(' ') + '\n' }],
  ['no_unicode_dashes', { 'notes.txt': 'a \u2014 b\n' }],
  ['tree_is_english', { 'notes.txt': ['bu', 'dosya', 'ic' + 'in'].join(' ') + '\n' }],
  ['garden_no_service', { 'src/garden/x.ts': "const url = 'https://tracker.example.net/collect';\n" }],
  ['garden_no_service', { 'src/garden/y.ts': "const relay = 'peerjs://0.peerjs.com/?key=peerjs';\n" }],
  ['garden_no_service', { 'src/garden/z.ts': "const ice = [{ urls: 'stun:stun.example.net:19302' }];\n" }],
  ['garden_test_names', { 'tests/garden/x.test.mjs': "test('unnamed', () => {});\n" }],
  ['no_planning_files', { 'docs/GARDEN_PLAN.md': 'x\n' }],
  ['no_new_documents', { 'docs/notes.md': 'x\n' }],
  ['garden_core_pinned', { 'garden-core.lock.json': JSON.stringify({ budlum_commit: 'a'.repeat(40), rust: '1.97.1', wasm_bindgen: '0.2.130', wasm_sha256: '0'.repeat(64), js_sha256: '0'.repeat(64) }), 'public/garden/core/garden_wasm_bg.wasm': 'x', 'public/garden/core/garden_wasm.js': 'x' }],
  ['garden_release_signed', { 'package.json': '{"version":"4.0.0"}', 'release/keys.json': JSON.stringify([{ key_id: '0011223344556677', public_key: '00'.repeat(32) }]) }],
];

for (const [gate, files] of canaries) {
  test(`gate ${gate} rejects a tree that breaks it`, () => {
    const bad = run(repository(files), gate);
    assert.equal(bad.status, 1, `${gate} passed a broken tree:\n${bad.stdout}`);
    assert.match(bad.stdout, new RegExp(`FAIL ${gate}`));
  });
}

test('the workflow gates pass a workflow written by the rules', () => {
  const root = repository({ '.github/workflows/a.yml': workflow(pinned), 'scripts/prerender.mjs': "\"script-src 'self' 'wasm-unsafe-eval'\"\n<meta http-equiv=\"Content-Security-Policy\" />\n" });
  for (const gate of ['actions_pinned', 'workflow_permissions', 'checkout_no_credentials', 'no_pull_request_target', 'lockfile_integrity', 'content_policy', 'no_secrets']) {
    const result = run(root, gate);
    assert.equal(result.status, 0, `${gate}:\n${result.stdout}`);
  }
});

test('gate new_dependencies rejects a package that adds an install script, and passes one that does not', () => {
  const lock = (packages) => JSON.stringify({ packages: { '': {}, ...packages } });
  const root = repository({ 'package-lock.json': lock({ 'node_modules/a': { version: '1.0.0', integrity: 'sha512-a' } }) });
  execFileSync('git', ['-c', 'user.email=gate@example.invalid', '-c', 'user.name=gate', 'commit', '-qm', 'base'], { cwd: root });
  const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const check = (packages) => {
    writeFileSync(join(root, 'package-lock.json'), lock(packages));
    return spawnSync(process.execPath, [script, 'new_dependencies'], { cwd: root, encoding: 'utf8', env: { ...process.env, GATE_BASE: base } });
  };
  const bad = check({ 'node_modules/a': { version: '1.0.0', integrity: 'sha512-a' }, 'node_modules/b': { version: '1.0.0', integrity: 'sha512-b', hasInstallScript: true } });
  assert.equal(bad.status, 1, bad.stdout);
  assert.match(bad.stdout, /node_modules\/b: brings an install script/);
  const good = check({ 'node_modules/a': { version: '1.0.1', integrity: 'sha512-c' } });
  assert.equal(good.status, 0, good.stdout);
  assert.match(good.stdout, /changed node_modules\/a 1\.0\.1/);
});

test('gates no_planning_files and no_new_documents pass Playwright specs, ordinary names and the baseline documents', () => {
  const root = repository({ 'tests/a.spec.ts': 'x\n', 'src/explanation.rs': 'x\n', 'src/inspect.ts': 'x\n', 'README.md': 'x\n', 'docs/garden/AUDIT.md': 'x\n' });
  for (const gate of ['no_planning_files', 'no_new_documents']) {
    const result = run(root, gate);
    assert.equal(result.status, 0, `${gate}:\n${result.stdout}`);
  }
});

test('gate no_planning_files splits names at punctuation and case changes, and no_new_documents refuses any new README', () => {
  for (const [gate, file] of [['no_planning_files', 'src/DesignNotes.txt'], ['no_planning_files', 'src/upload-progress.ts'], ['no_planning_files', 'crates/x/DESIGN.txt'], ['no_new_documents', 'crates/x/README.md']]) {
    const bad = run(repository({ [file]: 'x\n' }), gate);
    assert.equal(bad.status, 1, `${gate} passed ${file}:\n${bad.stdout}`);
  }
});
