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
import { FUNCTIONS, SCREENS, STATES, THEMES, withoutSource } from '../../src/garden/screens.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFile(root + path, 'utf8');
const languages = ['en', 'tr-TR'];
const strings = async (language) => JSON.parse(await read(`src/garden/l10n/${language}/strings.json`));
const FONT_SHA256 = 'ea1711a56b70125298f89bf8fa1ece3a4d8c8913d32605a151f24ec33eb00155';
const PUNCTUATION = /[.,;:!?\u2026"'\u201c\u201d\u2018\u2019()\[\]{}\-\u2013\u2014]/u;

test('garden_headings_have_no_punctuation', async () => {
  for (const language of languages) {
    const table = await strings(language);
    const headings = Object.entries(table).filter(([key]) => key.startsWith('heading.') || key.startsWith('state.') && !key.endsWith('Note'));
    assert.ok(headings.length >= SCREENS.length);
    for (const [key, value] of headings) assert.doesNotMatch(value, PUNCTUATION, `${language} ${key}: "${value}"`);
  }
  // Headings written in the pages themselves.
  for (const file of ['src/pages/Docs.tsx', 'src/pages/NotFound.tsx', 'src/pages/Home.tsx', 'src/garden/GardenApp.tsx']) {
    const source = await read(file);
    for (const match of source.matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/g)) {
      const text = match[1].replace(/<[^>]+>/g, ' ').replace(/\{[^}]*\}/g, '').trim();
      assert.doesNotMatch(text, PUNCTUATION, `${file}: "${text}"`);
    }
  }
});

test('garden_fonts_follow_the_rule', async () => {
  const site = await read('src/styles.css');
  const garden = await read('src/garden/garden.css');
  assert.match(site, /@font-face\s*\{[^}]*font-family:\s*'Budlum'[^}]*url\('\/fonts\/Budlum-Regular\.woff2'\)/);
  assert.match(site, /:root\s*\{[^}]*font-family:\s*'Bricolage Grotesque'/);
  assert.match(site, /h1, h2, h3, h4, h5, h6\s*\{\s*font-family:\s*'Budlum'/);
  for (const selector of ['.garden-heading', '.garden-subheading']) {
    assert.match(garden, new RegExp(`\\${selector} \\{[^}]*font-family: 'Budlum'`), selector);
  }
  assert.match(garden, /\.garden \{[\s\S]*?font-family: 'Bricolage Grotesque'/);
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
  const want = [];
  for (const screen of SCREENS) for (const size of ['desktop', 'phone']) {
    for (const state of STATES) want.push(`${screen}/${state}/${size}/dark`);
    for (const theme of THEMES) if (theme !== 'dark') want.push(`${screen}/ready/${size}/${theme}`);
  }
  for (const key of want) {
    const frame = map.frames[key];
    assert.ok(frame, `no frame for ${key}`);
    assert.match(frame.id, /^\d+:\d+$/, key);
    assert.equal(frame.name, `garden / ${key.split('/')[0]} / ${key.split('/').slice(1).join(' ')}`, key);
    await access(root + frame.png);
  }
  const pngs = await readdir(root + 'docs/garden/figma');
  assert.equal(pngs.filter((name) => name.endsWith('.png')).length, Object.keys(map.frames).length);
});

test('garden_ui_has_only_functions_with_a_node_source', async () => {
  for (const screen of SCREENS) {
    assert.ok(FUNCTIONS[screen].length > 0, screen);
    for (const fn of FUNCTIONS[screen]) assert.ok(fn.source.trim().length > 0, `${screen}.${fn.name} has no node source`);
  }
  const ui = (await read('src/garden/GardenApp.tsx')) + JSON.stringify(await strings('en'));
  const forbidden = { likes: /\blike(s|d)?\b/i, comments: /\bcomments?\b/i, polls: /\bpolls?\b/i, 'live streaming': /\blive ?stream/i,
    'view counts': /\bviews?\b/i, buy: /\bbuy\b/i, swap: /\bswap\b/i, ratings: /\brating/i, 'camera QR reading': /getUserMedia\(\{[^}]*video|facingMode|BarcodeDetector|jsqr/i };
  for (const [name, pattern] of Object.entries(forbidden)) assert.doesNotMatch(ui, pattern, `the interface offers ${name}`);
  assert.ok(withoutSource.length >= 10);
});
