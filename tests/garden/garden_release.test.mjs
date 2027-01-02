import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { checkDesktop, checkRelease, desktopOf, newest, nodesOf } from '../../scripts/garden-release.mjs';
import { deviceOf } from '../../src/garden/device.ts';
import { KINDS, loadRelease } from '../../src/garden/release.ts';

const apk = Buffer.from('a signed file, as it lies in garden/release');
const digest = createHash('sha256').update(apk).digest('hex');
const certificate = 'ab'.repeat(32);
const name = 'budlum-garden-1.0.0.apk';
const good = { name, apk, sha256File: `${digest}  ${name}\n`, pinned: `${certificate}\n`, signer: certificate };

test('garden_site_serves_the_newest_whole_release', () => {
  const whole = (...versions) => versions.flatMap((version) => [`budlum-garden-${version}.apk`, `budlum-garden-${version}.apk.sha256`]);
  assert.equal(newest([...whole('1.2.0', '1.10.0', '1.9.9'), 'budlum-garden-4.0.0.apk', 'budlum-garden-unsigned.apk', 'budlum-garden-unsigned.apk.sha256', 'README.md']), 'budlum-garden-1.10.0.apk');
  assert.equal(newest([]), null);
});

test('garden_download_matches_published_digest', async () => {
  const said = checkRelease(good);
  assert.deepEqual(said, { published: true, version: '1.0.0', file: name, bytes: apk.length, sha256: digest, certificate });
  // The page takes the record the script writes, and nothing less.
  const answer = globalThis.fetch;
  try {
    for (const [body, published] of [[said, true], [{ ...said, sha256: 'x' }, false], [{ ...said, file: 'other.apk' }, false], [{ published: false }, false]]) {
      globalThis.fetch = async () => new Response(JSON.stringify(body), { status: 200 });
      assert.equal((await loadRelease('/')).published, published);
    }
  } finally { globalThis.fetch = answer; }
  // A file that is not the published one is not served, nor one of another key.
  assert.throws(() => checkRelease({ ...good, apk: Buffer.concat([apk, Buffer.from('x')]) }), /digest/);
  assert.throws(() => checkRelease({ ...good, name: 'other.apk' }), /no version/);
  assert.throws(() => checkRelease({ ...good, signer: 'cd'.repeat(32) }), /signed with/);
  assert.throws(() => checkRelease({ ...good, pinned: '' }), /signed with/);
});

test('garden_site_serves_the_files_for_computers', async () => {
  const all = (version) => Object.values(KINDS).flatMap(({ end }) => [`budlum-garden-${version}-${end}`, `budlum-garden-${version}-${end}.sha256`]);
  const found = desktopOf([...all('1.9.0'), ...all('1.10.0'), name, `${name}.sha256`, 'budlum-garden-2.0.0-windows-x64.exe', 'budlum-garden-3.0.0-amiga.lha', 'budlum-garden-3.0.0-amiga.lha.sha256']);
  assert.equal(found.version, '1.10.0'); assert.deepEqual(found.files.map((one) => one.kind), ['exe', 'dmg', 'AppImage', 'deb', 'rpm']);
  assert.equal(desktopOf([name, `${name}.sha256`]), null);
  // One that its system does not know is marked, and the mark reaches the page.
  assert.deepEqual(desktopOf([...all('1.10.0'), 'budlum-garden-1.10.0-windows-x64.exe.unsigned']).files.map((one) => one.unsigned), [true, undefined, undefined, undefined, undefined]);
  const files = found.files.map((one) => checkDesktop(one, apk, digest)); assert.throws(() => checkDesktop(found.files[0], Buffer.from('other'), digest), /digest/);
  // The page takes what the script writes, file by file, with the phone's app or without it.
  const answer = globalThis.fetch; const told = async (body) => { globalThis.fetch = async () => new Response(JSON.stringify(body), { status: 200 }); return loadRelease('/'); };
  try {
    const desktop = { version: '1.10.0', files }; assert.deepEqual(await told({ published: false, desktop }), { published: false, desktop });
    assert.deepEqual(await told({ ...checkRelease(good), desktop }), { ...checkRelease(good), desktop });
    const one = await told({ published: false, desktop: { ...desktop, files: [{ ...files[0], file: 'https://elsewhere.example/a.exe' }, { ...files[1], sha256: 'x' }, files[2]] } }); assert.deepEqual(one.desktop.files, [files[2]]);
    assert.equal((await told({ published: false, desktop: { version: '1.10.0', files: [] } })).desktop, undefined);
  } finally { globalThis.fetch = answer; }
});

test('garden_site_serves_the_node_of_a_server_and_does_not_offer_it', () => {
  const names = ['garden-node-linux-x64.gz', 'garden-node-linux-x64.gz.sha256', 'garden-node-linux-arm64.gz', 'garden-node-windows-x64.gz', 'garden-node-windows-x64.gz.sha256', 'garden-node-linux-x64.gz.sha256.old'];
  assert.deepEqual(nodesOf(names), ['garden-node-linux-x64.gz']); assert.equal(desktopOf(names), null); assert.equal(newest(names), null);
});

test('garden_page_knows_what_it_is_open_on', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
  for (const [agent, touches, device] of [['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0, 'windows'], ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10, 'windows'], [mac, 0, 'macos'], [mac, 5, 'iphone'], ['Mozilla/5.0 (X11; Linux x86_64)', 0, 'linux'], ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)', 0, 'computer'], ['Mozilla/5.0 (Linux; Android 10; K)', 5, 'android'], ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5, 'iphone'], ['', 0, 'computer']]) assert.equal(deviceOf(agent, touches), device, agent);
});
