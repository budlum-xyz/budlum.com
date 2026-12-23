/**
 * The Garden design rules, read from the tree: headings, faces, the font
 * file, the frame of every screen, and the node source of every function.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, readdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { METHODS, SCREENS, withoutSource } from '../../src/garden/screens.ts';
import { arrange, read as columnsOf, write as addressOf } from '../../src/garden/columns.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFile(root + path, 'utf8');
const languages = ['en', 'tr-TR'];
const strings = async (language) => JSON.parse(await read(`src/garden/l10n/${language}/strings.json`));
const FONT_SHA256 = 'ea1711a56b70125298f89bf8fa1ece3a4d8c8913d32605a151f24ec33eb00155';
const PUNCTUATION = /[.,;:!?\u2026"'\u201c\u201d\u2018\u2019()\[\]{}\-\u2013\u2014]/u;

test('garden_headings_have_no_punctuation', async () => {
  for (const language of languages) {
    const headings = Object.entries(await strings(language)).filter(([key]) => key.startsWith('heading.'));
    assert.ok(headings.length >= 3);
    for (const [key, value] of headings) assert.doesNotMatch(value, PUNCTUATION, `${language} ${key}: "${value}"`);
  }
  // Headings written in the pages themselves.
  const pages = (await readdir(root + 'src/garden')).filter((name) => name.endsWith('.tsx')).map((name) => `src/garden/${name}`);
  for (const file of ['src/pages/Docs.tsx', 'src/pages/NotFound.tsx', 'src/pages/Home.tsx', ...pages]) {
    const source = await read(file);
    for (const match of source.matchAll(/<h[1-6][^>]*>([^<{]*)<\/h[1-6]>/g)) assert.doesNotMatch(match[1].trim(), PUNCTUATION, `${file}: "${match[1]}"`);
  }
});

test('garden_speaks_both_languages_whole', async () => {
  const [en, tr] = await Promise.all(languages.map(strings));
  assert.deepEqual(Object.keys(en).sort(), Object.keys(tr).sort());
  for (const key of Object.keys(en)) {
    const named = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    assert.deepEqual(named(en[key]), named(tr[key]), key);
    assert.ok(en[key].trim() && tr[key].trim(), key);
  }
});

test('garden_fonts_follow_the_rule', async () => {
  const site = await read('src/styles.css');
  const garden = await read('src/garden/garden.css');
  assert.match(site, /@font-face\s*\{[^}]*font-family:\s*'Budlum'[^}]*url\('\/fonts\/Budlum-Regular\.woff2'\)/);
  assert.match(site, /:root\s*\{[^}]*font-family:\s*'Bricolage Grotesque'/);
  assert.match(site, /h1, h2, h3, h4, h5, h6\s*\{\s*font-family:\s*'Budlum'/);
  assert.match(garden, /\.garden-heading \{[^}]*font-family: 'Budlum'/);
  // The garden itself is set in the face of its page in the design file, and that comes with the site as well.
  assert.match(garden, /\.garden\.is-inside \{[^}]*font-family: 'Mako'/);
  assert.match(await read('src/pages/GardenPage.tsx'), /@fontsource\/mako\/400\.css/);
  // No font comes from anywhere but the site.
  for (const css of [site, garden]) assert.doesNotMatch(css, /@import|fonts\.googleapis|https?:\/\//);
  const main = await read('src/main.tsx');
  assert.match(main, /@fontsource\/bricolage-grotesque/);
});

test('garden_font_matches_the_archive', async () => {
  const file = await readFile(root + 'public/fonts/Budlum-Regular.woff2');
  assert.equal(createHash('sha256').update(file).digest('hex'), FONT_SHA256);
  const archived = execFileSync('unzip', ['-p', root + 'Budlum-Font-v4.1.zip', 'web/Budlum-Regular.woff2']);
  assert.ok(Buffer.compare(file, archived) === 0, 'the font is byte for byte the archive web/Budlum-Regular.woff2');
});

test('garden_every_screen_has_a_frame', async () => {
  const map = JSON.parse(await read('docs/garden/figma-map.json'));
  assert.equal(map.fileKey, 't144j39IzmJn20oI01jtey');
  for (const [key, frame] of Object.entries(map.frames)) {
    assert.match(frame.id, /^\d+:\d+$/, key);
    assert.equal(frame.name, `garden / ${key.split('/').join(' / ')}`, key);
    await access(root + frame.png);
    // What the frame says it shows is what its address opens.
    if (frame.columns) assert.deepEqual(columnsOf(`#/${frame.columns}`).map((one) => one.kind).sort(), [...frame.shows].sort(), key);
  }
  for (const size of ['desktop', 'phone']) for (const screen of SCREENS) assert.ok(Object.entries(map.frames).some(([key, frame]) => key.split('/')[1] === size && frame.shows.includes(screen)), `${screen} on a ${size}`);
  const pngs = (await readdir(root + 'docs/garden/figma')).filter((name) => name.endsWith('.png'));
  assert.equal(pngs.length, Object.keys(map.frames).length);
});

test('garden_never_says_the_testnet_is_still_to_come', async () => {
  for (const language of languages) assert.doesNotMatch(JSON.stringify(await strings(language)), /not (?:yet )?open|testnet_not_open|hen\u00fcz a\u00e7\u0131k/i, language);
  for (const file of ['garden/android/app/src/main/res/values/strings.xml', 'garden/android/app/src/main/res/values-tr/strings.xml']) assert.doesNotMatch(await read(file), /testnet_not_open|not open yet|not yet open|hen\u00fcz a\u00e7\u0131k/i, file);
});

test('garden_columns_are_the_address_of_the_page', () => {
  const at = (hash, room) => arrange(columnsOf(hash), room);
  assert.deepEqual(columnsOf(''), [{ kind: 'feed', rest: '', folded: false }]);
  assert.deepEqual(columnsOf('#/feed/-search/chat=0xab%2F1'), [{ kind: 'feed', rest: '', folded: false }, { kind: 'search', rest: '', folded: true }, { kind: 'chat', rest: '0xab/1', folded: false }]);
  for (const hash of ['#/feed', '#/feed/-search/chat=0xab%2F1', '#/']) assert.equal(addressOf(columnsOf(hash)), hash);
  // What it does not know, says twice or cannot read opens nothing.
  assert.deepEqual(columnsOf('#/pinned/feed/feed/chat=%E0%A4%A/<b>').map((one) => one.kind), ['feed']);
  // They stand in the design's order, and the oldest is folded where there is no room.
  const three = at('#/chats/feed/chat=1', 2); assert.deepEqual(three.columns.map((one) => [one.kind, one.folded]), [['chat', false], ['feed', false], ['chats', true]]); assert.equal(three.newest.kind, 'chat');
  assert.equal(at('#/feed/chats', 1).one, true); assert.equal(at('#/-feed', 3).newest, null);
});

test('garden_drawing_is_one_drawing', () => {
  // The page, the app and the launcher icon are made from one file.
  execFileSync(process.execPath, [root + 'scripts/garden-drawing.mjs', '--check'], { cwd: root, stdio: 'pipe' });
});

test('garden_ui_has_only_functions_with_a_node_source', async () => {
  const pages = (await readdir(root + 'src/garden')).filter((name) => /\.tsx?$/.test(name) && name !== 'screens.ts');
  const source = (await Promise.all(pages.map((name) => read(`src/garden/${name}`)))).join('\n');
  // Whatever stands where a method is named: call(), use(), confirmed() and the method of a list of posts.
  const called = new Set();
  for (const match of source.matchAll(/\b(?:call|use|confirmed)(?:<(?:[^<>()]|<[^<>]*>)*>)?\(([^,()]*(?:\([^()]*\))?[^,()]*)/g)) for (const name of match[1].matchAll(/'([a-z]+(?:\.[a-z]+)?)'/g)) called.add(name[1]);
  for (const match of source.matchAll(/method="([a-z.]+)"/g)) called.add(match[1]);
  const known = Object.keys(METHODS);
  assert.deepEqual([...called].filter((name) => !known.includes(name) && !/^(open|joining|starting|function|pinned)$/.test(name)), [], 'the page calls a method without a source');
  // And the app answers every one of them.
  const native = (await read('garden/ffi/src/methods.rs')) + (await read('garden/ffi/src/lib.rs'));
  for (const name of known) { assert.ok(METHODS[name].trim(), name); assert.ok(native.includes(`"${name}"`), `the app does not answer ${name}`); }
  const said = JSON.stringify(await strings('en'));
  const forbidden = { polls: /\bpolls?\b/i, 'live streaming': /\blive ?stream/i, 'view counts': /\bviews\b/i, buy: /\bbuy\b/i, swap: /\bswap\b/i, stickers: /\bstickers?\b/i, 'a price': /\$|\bprice\b/i };
  for (const [name, pattern] of Object.entries(forbidden)) assert.doesNotMatch(said, pattern, `the interface offers ${name}`);
  assert.doesNotMatch(source, /facingMode: 'environment'|BarcodeDetector|jsqr/i, 'the interface reads codes with the camera');
  assert.ok(withoutSource.length >= 10);
});
