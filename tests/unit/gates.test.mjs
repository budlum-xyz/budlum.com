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
  // Assembled here, so this file itself carries no secret-looking line and no Turkish word.
  ['no_secrets', { 'notes.txt': ['-----BEGIN OPENSSH', 'PRIVATE KEY-----'].join(' ') + '\n' }],
  ['no_unicode_dashes', { 'notes.txt': 'a \u2014 b\n' }],
  ['tree_is_english', { 'notes.txt': ['bu', 'dosya', 'ic' + 'in'].join(' ') + '\n' }],
  ['garden_no_service', { 'src/garden/x.ts': "const url = 'https://tracker.example.net/collect';\n" }],
  ['garden_test_names', { 'tests/garden/x.test.mjs': "test('unnamed', () => {});\n" }],
  ['garden_test_names', { 'garden/ffi/src/x.rs': '#[test]\nfn unnamed() {}\n' }],
  ['garden_no_service', { 'garden/android/app/src/main/java/x/A.kt': 'val url = "https://tracker.example.net/collect"\n' }],
  ['garden_headings', { 'src/garden/l10n/en/strings.json': JSON.stringify({ 'heading.feed': 'Your feed.' }) }],
  ['garden_headings', { 'src/pages/X.tsx': 'export const X = () => <h1>Hello, there</h1>;\n' }],
  ['garden_web_storage', { 'src/garden/x.ts': 'indexedDB.open("posts");\n' }],
  ['garden_web_storage', { 'src/garden/preferences.ts': "window.localStorage.setItem('garden.theme', 'light');\n" }],
  ['garden_web_storage', { 'src/components/Header.tsx': "document.cookie = 'seen=1';\n" }],
  ['garden_web_storage', { 'index.html': '<script>navigator.serviceWorker.register("/x.js")</script>\n' }],
  ['garden_apk_manifest', {
    'garden/android/app/src/main/AndroidManifest.xml': '<manifest><uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" /><application android:allowBackup="true"><service android:name=".S" android:exported="true" /></application></manifest>\n',
    'garden/android/app/build.gradle.kts': 'android { defaultConfig { minSdk = 21 } }\n',
  }],
  ['garden_desktop_rules', {
    'garden/android/gradle.properties': 'gardenVersion=1.2.0\n', 'garden/desktop/Cargo.toml': '[package]\nversion = "1.2.0"\n[dependencies]\nbudlum-garden-ffi = { path = "../ffi" }\n',
    'garden/desktop/tauri.conf.json': JSON.stringify({ version: '1.2.0', identifier: 'com.budlum.garden', app: { security: { csp: "default-src 'none'; script-src 'self'" } } }),
    'garden/desktop/capabilities/main.json': JSON.stringify({ permissions: ['shell:allow-execute'] }), 'garden/desktop/l10n/en/strings.json': '{"on":"On"}\n', 'garden/desktop/l10n/tr-TR/strings.json': '{"on":"On"}\n',
  }],
  ['garden_protocol_pin', { 'garden/ffi/Cargo.toml': '[dependencies]\nbudlum-core = { git = "https://github.com/budlum-xyz/budlum", branch = "main" }\n' }],
  ['garden_protocol_patches', { 'garden/patches/0001-x.patch': 'Subject: [PATCH] some changes\n' }],
  ['garden_figma_map', { 'docs/garden/figma-map.json': JSON.stringify({ fileKey: 't144j39IzmJn20oI01jtey', frames: { 'mix/desktop/dark': { id: '1:2', image: 'docs/garden/figma/missing.webp', shows: ['mix'] } }, app: {} }) }],
];

for (const [gate, files] of canaries) {
  test(`gate ${gate} rejects a tree that breaks it`, () => {
    const bad = run(repository(files), gate);
    assert.equal(bad.status, 1, `${gate} passed a broken tree:\n${bad.stdout}`);
    assert.match(bad.stdout, new RegExp(`FAIL ${gate}`));
  });
}

test('the workflow gates pass a workflow written by the rules', () => {
  const root = repository({ '.github/workflows/a.yml': workflow(pinned), 'scripts/prerender.mjs': "\"script-src 'self'\"\n\"connect-src 'self' http://127.0.0.1:47613 ws://127.0.0.1:47613\"\n<meta http-equiv=\"Content-Security-Policy\" />\n" });
  for (const gate of ['actions_pinned', 'workflow_permissions', 'checkout_no_credentials', 'no_pull_request_target', 'lockfile_integrity', 'content_policy', 'no_secrets']) {
    const result = run(root, gate);
    assert.equal(result.status, 0, `${gate}:\n${result.stdout}`);
  }
});

test('gate content_policy rejects a page that may connect to another host', () => {
  const root = repository({ 'scripts/prerender.mjs': "\"script-src 'self'\"\n\"connect-src 'self' https://collector.example.net\"\n<meta http-equiv=\"Content-Security-Policy\" />\n" });
  const result = run(root, 'content_policy');
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /connect-src allows https:\/\/collector\.example\.net/);
});

test('gate garden_protocol_pin passes the protocol tree by path and rejects one fetched from the network', () => {
  const rev = 'a'.repeat(40);
  const byPath = '[dependencies]\nbudlum-core = { path = "../.protocol" }\nbudlum-wallet-core = { path = "../.protocol/crates/wallet-core" }\n';
  const good = run(repository({ 'garden/ffi/Cargo.toml': byPath, 'protocol/SOURCE': `${rev}\n`, 'protocol/Cargo.toml': '[package]\nname = "budlum-core"\n' }), 'garden_protocol_pin');
  assert.equal(good.status, 0, good.stdout);
  const fetched = run(repository({ 'garden/ffi/Cargo.toml': `[dependencies]\nbudlum-core = { git = "https://github.com/budlum-xyz/budlum", rev = "${rev}" }\n`, 'protocol/SOURCE': `${rev}\n` }), 'garden_protocol_pin');
  assert.equal(fetched.status, 1, fetched.stdout);
  assert.match(fetched.stdout, /fetches budlum from the network/);
  const loose = run(repository({ 'garden/ffi/Cargo.toml': byPath, 'protocol/SOURCE': 'main\n', 'protocol/Cargo.toml': '' }), 'garden_protocol_pin');
  assert.equal(loose.status, 1, loose.stdout);
  assert.match(loose.stdout, /not a full commit/);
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

test('a picture is no text, whatever letters its bytes would be', () => {
  const letters = Buffer.from('\u0130\u011f\u015f\u2014', 'utf8'); for (const gate of ['tree_is_english', 'no_unicode_dashes']) for (const [name, status] of [['a.avif', 0], ['a.webp', 0], ['a.txt', 1]]) assert.equal(run(repository({ [name]: letters }), gate).status, status, `${gate}: ${name}`);
});
