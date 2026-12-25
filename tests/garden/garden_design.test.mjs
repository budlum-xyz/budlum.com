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
import { read as tabsOf } from '../../src/garden/tabs.ts';
import { tones } from '../../src/own/tones.ts';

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
  const pages = (await Promise.all(['src/garden', 'src/pages', 'src/components', 'src/look', 'src/own'].map(async (folder) => (await readdir(root + folder)).filter((name) => name.endsWith('.tsx')).map((name) => `${folder}/${name}`)))).flat();
  for (const file of pages) {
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
  const site = await read('src/styles.css'); const garden = await read('src/garden/garden.css'); const outside = await read('src/garden/outside.css'); const look = await read('src/look/look.css'); const parts = await read('src/look/parts.css');
  assert.match(site, /@font-face\s*\{[^}]*font-family:\s*'Budlum'[^}]*url\('\/fonts\/Budlum-Regular\.woff2'\)/);
  assert.match(site, /:root\s*\{[^}]*font-family:\s*'Bricolage Grotesque'/);
  assert.match(site, /h1, h2, h3, h4, h5, h6\s*\{\s*font-family:\s*'Budlum'/);
  // The garden is set in the face of the brand's own pages; its letters are for what is large: a name on the first page, a number, somebody's first letter.
  assert.match(garden, /\.garden\.is-inside \{[^}]*font-family: 'Bricolage Grotesque'/);
  for (const [css, what] of [[outside, /\.entry-words h1 \{[^}]*font-family: 'Budlum'/], [garden, /\.figure strong \{[^}]*font-family: 'Budlum'/], [garden, /\.person \{[^}]*font-family: 'Budlum'/]]) assert.match(css, what);
  // No font comes from anywhere but the site.
  for (const css of [site, garden, outside, look, parts]) assert.doesNotMatch(css, /@import|fonts\.googleapis|https?:\/\//);
  const main = await read('src/main.tsx');
  assert.match(main, /@fontsource\/bricolage-grotesque/);
});

test('garden_colours_are_one_ramp_on_the_page_and_in_the_drawings', async () => {
  // The page writes every step as a formula of the hue; the drawings, the app and the pointer compute the same ones.
  const css = await read('src/look/look.css'); const steps = [...css.slice(0, css.indexOf('color-scheme')).matchAll(/--([ms])([1-9]): hsl\((?:var\(--hue\)|calc\(var\(--hue\) ([+-]) ([\d.]+)\)) ([\d.]+)% ([\d.]+)%\)/g)]; assert.equal(steps.filter(([, ramp]) => ramp === 'm').length, 9, 'its own ramp is whole'); assert.ok(steps.length >= 15);
  const part = (h, s, l) => { const a = (s / 100) * Math.min(l / 100, 1 - l / 100); return [0, 8, 4].map((n) => { const k = (n + (((h % 360) + 360) % 360) / 30) % 12; return 255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }); };
  for (const hue of [96, 0, 132, 276, 348]) { const own = tones(hue, 'light');
    for (const [, ramp, step, sign, by, strength, light] of steps) {
      const said = part(hue + (sign === '-' ? -1 : 1) * Number(by ?? 0), Number(strength), Number(light)); const drawn = own[`${ramp}${step}`].match(/[0-9a-f]{2}/g).map((two) => parseInt(two, 16));
      said.forEach((value, i) => assert.ok(Math.abs(value - drawn[i]) <= 1, `${ramp}${step} at ${hue}: ${said.map(Math.round)} and ${drawn}`));
    } }
});

test('garden_words_are_readable_at_every_place_of_the_ring', async () => {
  // Every colour that is written with, on what it is written on, for all thirty places of the ring: at least 4.5 to 1.
  const css = await read('src/look/look.css'); const block = (selector) => { const at = css.indexOf(`${selector} {`); assert.ok(at >= 0, selector); return css.slice(at, css.indexOf('\n}', at) < 0 ? undefined : Math.min(...[css.indexOf('\n}', at), css.indexOf(' }\n', at)].filter((n) => n > 0))); };
  const values = (text) => Object.fromEntries([...text.matchAll(/--([a-z0-9-]+): ([^;]+?)(?=;|\s*$)/g)].map(([, name, value]) => [name, value]));
  const grounds = { light: [':root'], 'light, coloured words': [':root', "[data-ground='light'][data-ink='colored']"], dark: [':root', "[data-ground='dark']"], 'dark, coloured words': [':root', "[data-ground='dark']", "[data-ground='dark'][data-ink='colored']"], colored: [':root', "[data-ground='colored']"], 'colored, black words': [':root', "[data-ground='colored']", "[data-ground='colored'][data-ink='dark']"] };
  const hex = (value) => value.match(/[0-9a-f]/gi).length === 3 ? [...value.slice(1)].map((one) => parseInt(one + one, 16)) : value.slice(1).match(/../g).map((two) => parseInt(two, 16));
  const colour = (value, all, hue, under = [0, 0, 0]) => {
    const text = value.trim(); let found = /^var\(--([a-z0-9-]+)\)$/.exec(text); if (found) return colour(all[found[1]], all, hue, under); if (text.startsWith('#')) return hex(text);
    found = /^hsl\((?:var\(--hue\)|calc\(var\(--hue\) ([+-]) ([\d.]+)\)) ([\d.]+)% ([\d.]+)%\)$/.exec(text);
    if (found) { const h = ((hue + (found[1] === '-' ? -1 : 1) * Number(found[2] ?? 0)) % 360 + 360) % 360; const [s, l] = [Number(found[3]) / 100, Number(found[4]) / 100]; const a = s * Math.min(l, 1 - l); return [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }); }
    found = /^color-mix\(in srgb, (.+) ([\d.]+)%, (transparent|.+)\)$/.exec(text); assert.ok(found, `cannot read ${text}`); const [over, part] = [colour(found[1], all, hue, under), Number(found[2]) / 100]; const below = found[3] === 'transparent' ? under : colour(found[3], all, hue, under); return over.map((v, i) => v * part + below[i] * (1 - part));
  };
  const light = (rgb) => { const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; const apart = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const weak = [];
  for (const [name, selectors] of Object.entries(grounds)) {
    const all = Object.assign({}, ...selectors.map((selector) => values(block(selector))));
    for (let hue = 0; hue < 360; hue += 12) {
      const card = colour(all.card, all, hue); const well = colour(all.well, all, hue, card); const lit = colour(all.lit, all, hue);
      for (const [what, over, under] of [['words', all.ink, card], ['quiet words', all.soft, card], ['a warning', all.danger, card], ['words on a chosen line', all.ink, well], ['quiet words on a chosen line', all.soft, well], ['words on a lit button', all['on-lit'], lit]]) { const by = apart(colour(over, all, hue), under); if (by < 4.5) weak.push(`${name}, ${hue}: ${what} at ${by.toFixed(2)} to 1`); }
    }
  }
  assert.deepEqual(weak, []);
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
    if (frame.tabs !== undefined) assert.deepEqual((frame.tabs ? tabsOf(`#/${frame.tabs}`).map((one) => one.kind) : ['feed']).sort(), [...frame.shows].sort(), key);
  }
  for (const size of ['desktop', 'phone']) for (const screen of SCREENS) assert.ok(Object.entries(map.frames).some(([key, frame]) => key.split('/')[1] === size && frame.shows.includes(screen)), `${screen} on a ${size}`);
  const pngs = (await readdir(root + 'docs/garden/figma')).filter((name) => name.endsWith('.png'));
  assert.equal(pngs.length, Object.keys(map.frames).length);
});

test('garden_never_says_the_testnet_is_still_to_come', async () => {
  for (const language of languages) assert.doesNotMatch(JSON.stringify(await strings(language)), /not (?:yet )?open|testnet_not_open|hen\u00fcz a\u00e7\u0131k/i, language);
  for (const file of ['garden/android/app/src/main/res/values/strings.xml', 'garden/android/app/src/main/res/values-tr/strings.xml']) assert.doesNotMatch(await read(file), /testnet_not_open|not open yet|not yet open|hen\u00fcz a\u00e7\u0131k/i, file);
});

test('garden_drawing_is_one_drawing', () => {
  // The page, the app and the icon of the app are one drawing: what the app computes is held against what the page draws.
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
