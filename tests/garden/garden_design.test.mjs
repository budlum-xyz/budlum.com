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

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFile(root + path, 'utf8');
const languages = ['en', 'tr-TR'];
const strings = async (language) => JSON.parse(await read(`src/garden/l10n/${language}/strings.json`));
const FONT_SHA256 = 'ea1711a56b70125298f89bf8fa1ece3a4d8c8913d32605a151f24ec33eb00155';
const PUNCTUATION = /[.,;:!?\u2026"'\u201c\u201d\u2018\u2019()\[\]{}\-\u2013\u2014]/u;

test('garden_headings_have_no_punctuation', async () => {
  for (const language of languages) {
    const headings = Object.entries(await strings(language)).filter(([key]) => key.startsWith('heading.'));
    assert.ok(headings.length >= 2);
    for (const [key, value] of headings) assert.doesNotMatch(value, PUNCTUATION, `${language} ${key}: "${value}"`);
  }
  // Headings written in the pages themselves.
  const pages = (await Promise.all(['src/garden', 'src/pages', 'src/components', 'src/look'].map(async (folder) => (await readdir(root + folder)).filter((name) => name.endsWith('.tsx')).map((name) => `${folder}/${name}`)))).flat();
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

/** The rules of look.css: every selector with the values it sets. */
const looks = async () => {
  const css = (await read('src/look/look.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, name, body]) => [name.trim().split(/,\s*/), Object.fromEntries([...body.matchAll(/--([a-z0-9-]+): ([^;]+);/g)].map(([, key, value]) => [key, value]))]);
  return (selector) => { const found = blocks.filter(([names]) => names.includes(selector)); assert.ok(found.length, selector); return Object.assign({}, ...found.map(([, values]) => values)); };
};

test('garden_every_word_is_used', async () => {
  const folders = ['src', 'src/garden', 'src/pages', 'src/components', 'src/look'];
  const files = (await Promise.all(folders.map(async (folder) => (await readdir(root + folder)).filter((name) => /\.tsx?$/.test(name)).map((name) => `${folder}/${name}`)))).flat();
  const source = (await Promise.all(files.map(read))).join('\n'); const keys = Object.keys(await strings('en'));
  // Some words are named by what the app says: the last part stands for it, and `.one` for a single thing.
  const made = [...source.matchAll(/t\(`([a-z.]+\.)\$\{[^`]*\}`/g)].map((match) => match[1]).concat('error.');
  const unused = keys.filter((key) => { const plain = key.replace(/\.one$/, ''); return !source.includes(`'${plain}'`) && !source.includes(`"${plain}"`) && !made.some((start) => key.startsWith(start)); });
  assert.deepEqual(unused, []);
});

test('garden_fonts_follow_the_rule', async () => {
  const site = await read('src/styles.css'); const home = await read('src/pages/home.css'); const story = await read('src/story/story.css'); const told = await read('src/components/docs.css'); const garden = await read('src/garden/garden.css'); const outside = await read('src/garden/outside.css'); const look = await read('src/look/look.css'); const parts = await read('src/look/parts.css');
  assert.match(site, /@font-face\s*\{[^}]*font-family:\s*'Budlum'[^}]*url\('\/fonts\/Budlum-Regular\.woff2'\)/);
  // What is read is set in one face. The letters of the brand are for what is looked at: a name, a number, somebody's first letter.
  assert.match(site, /:root\s*\{[^}]*--text-face:\s*'Bricolage Grotesque'[^}]*font-family:\s*var\(--text-face\)/);
  for (const [css, what] of [[home, /\.say \{[^}]*'Budlum'/], [site, /\.docs-name h1 \{[^}]*'Budlum'/], [outside, /\.entry-name h1 \{[^}]*'Budlum'/], [garden, /\.figure strong \{[^}]*'Budlum'/], [garden, /\.face \{[^}]*font-family: 'Budlum'/]]) assert.match(css, what);
  // Wherever it stands it is drawn as the brand writes it, and no other face is named.
  for (const css of [site, home, story, told, garden, outside, look, parts]) {
    assert.doesNotMatch(css, /@import|fonts\.googleapis|https?:\/\//);
    for (const [, face] of css.matchAll(/font(?:-family)?:[^;}]*?'([^']+)'/g)) assert.ok(['Budlum', 'Bricolage Grotesque'].includes(face), face);
  }
  const main = await read('src/main.tsx');
  assert.match(main, /@fontsource\/bricolage-grotesque\/400\.css/); assert.match(main, /@fontsource\/bricolage-grotesque\/500\.css/);
});

test('garden_every_ground_has_every_colour', async () => {
  const of = await looks(); const names = (values) => Object.keys(values).sort(); const all = names(of("[data-ground='light']"));
  assert.ok(all.length > 50, `${all.length} colours`);
  for (const ground of ['dark', 'colored']) assert.deepEqual(names(of(`[data-ground='${ground}']`)), all, ground);
  // The words of another colour change what is written, never what it is written on.
  for (const words of ["[data-ground='light'][data-ink='colored']", "[data-ground='dark'][data-ink='colored']", "[data-ground='colored'][data-ink='light']"]) for (const name of names(of(words))) assert.ok(all.includes(name), `${words} ${name}`);
  // The grass is painted: no ground and no hue changes it.
  const grass = names(of("[data-ground='light']")).filter((name) => /soil|grass/.test(name)); assert.deepEqual(grass, []);
});

test('garden_words_are_readable_at_every_place_of_the_ring', async () => {
  // Every colour that is written with, on the washed ground it is written on, for all thirty places of the ring: at least 4.5 to 1.
  // A large letter needs 3 to 1. A code is white on a colour, and what reads one looks at each part of it by itself.
  const of = await looks(); const hex = /^#([0-9a-f]{6})$/i; const rgb = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/; const hsl = /^hsl\((?:var\(--hue\)|calc\(var\(--hue\) ([+-]) ([\d.]+)\)) ([\d.]+)% ([\d.]+)%(?: \/ ([\d.]+))?\)$/;
  const colour = (text, hue) => {
    const six = hex.exec(text); if (six) return [...six[1].match(/../g).map((two) => parseInt(two, 16)), 1];
    const plain = rgb.exec(text); if (plain) return [Number(plain[1]), Number(plain[2]), Number(plain[3]), Number(plain[4] ?? 1)];
    const ring = hsl.exec(text); assert.ok(ring, `cannot read ${text}`);
    const h = (((hue + (ring[1] === '-' ? -1 : 1) * Number(ring[2] ?? 0)) % 360) + 360) % 360; const s = ring[3] / 100; const l = ring[4] / 100; const a = s * Math.min(l, 1 - l);
    return [...[0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }), Number(ring[5] ?? 1)];
  };
  const over = (a, b, part = a[3]) => [0, 1, 2].map((i) => a[i] * part + b[i] * (1 - part)).concat(1);
  const light = ([r, g, b]) => { const of255 = (value) => { const x = value / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * of255(r) + 0.7152 * of255(g) + 0.0722 * of255(b); };
  const apart = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  // The four washes: where each lies and how far it goes, in parts of the page.
  const washes = [[0.02, 0, 0.475, 0.575], [1, 0, 0.525, 0.675], [0.98, 1, 0.45, 0.525], [0, 1, 0.55, 0.65]];
  const at = (all, hue, x, y) => washes.reduceRight((ground, [cx, cy, rx, ry], i) => { const far = Math.hypot((x - cx) / rx, (y - cy) / ry); if (far >= 1) return ground; const glow = colour(all[`glow-${i + 1}`], hue); return over(glow, ground, glow[3] * (1 - far) ** 2); }, colour(all.ground, hue));
  const six = { 'white, black words': ["[data-ground='light']"], 'white, coloured words': ["[data-ground='light']", "[data-ground='light'][data-ink='colored']"], 'black, white words': ["[data-ground='dark']"], 'black, coloured words': ["[data-ground='dark']", "[data-ground='dark'][data-ink='colored']"], 'colour, black words': ["[data-ground='colored']"], 'colour, white words': ["[data-ground='colored']", "[data-ground='colored'][data-ink='light']"] };
  // Where tabs stand on a wide page and on a phone.
  const places = [[0.2, 0.8, 0.08, 0.97], [0.055, 0.945, 0.1, 0.9]].flatMap(([left, right, top, end]) => Array.from({ length: 49 }, (_, i) => [left + (right - left) * (i % 7) / 6, top + (end - top) * Math.floor(i / 7) / 6]));
  const weak = new Map(); const see = (look, what, by, hue) => { if (by < (what === 'a code' ? 1.7 : what.startsWith('letter') ? 3 : 4.5) && by < (weak.get(`${look}: ${what}`)?.[0] ?? 21)) weak.set(`${look}: ${what}`, [Number(by.toFixed(2)), hue]); };
  for (const [look, selectors] of Object.entries(six)) {
    const all = Object.assign({}, ...selectors.map(of));
    for (let hue = 0; hue < 360; hue += 12) {
      for (const [x, y] of places) {
        const ground = at(all, hue, x, y); const well = over(colour(all.well, hue), ground);
        for (const [what, name, under] of [['words', 'ink', ground], ['quiet words', 'ink-2', ground], ['quieter words', 'ink-3', ground], ['a warning', 'warn', ground], ['a sign', 'sign', ground], ['a code', 'qr', ground], ['words in a field or on a chosen line', 'ink', well], ['quiet words in a field', 'ink-2', well]]) see(look, what, apart(over(colour(all[name], hue), under), under), hue);
      }
      for (const [what, name, under] of [['words on a button', 'on-main', 'main'], ['what one says oneself', 'on-mine', 'mine'], ['words on a slip of the docs', 'ink', 'slip'], ['quiet words on one', 'on-slip', 'slip'], ...[1, 2, 3, 4, 5, 6].map((n) => [`letter ${n}`, `on-face-${n}`, `face-${n}`])]) see(look, what, apart(colour(all[name], hue), colour(all[under], hue)), hue);
    }
  }
  assert.deepEqual([...weak], []);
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
    await access(root + frame.image);
    // What the frame says it shows is what its address opens.
    if (frame.tabs !== undefined) assert.deepEqual((frame.tabs ? tabsOf(`#/${frame.tabs}`).map((one) => one.kind) : ['empty']).sort(), [...frame.shows].sort(), key);
  }
  for (const size of ['desktop', 'phone']) for (const screen of SCREENS) assert.ok(Object.entries(map.frames).some(([key, frame]) => key.split('/')[1] === size && frame.shows.includes(screen)), `${screen} on a ${size}`);
  // The gate asks for the same screens.
  const asked = /const SCREENS = \[([^\]]+)\]/.exec(await read('scripts/garden-gates.mjs'))[1].match(/'([a-z]+)'/g).map((name) => name.slice(1, -1)); assert.deepEqual(asked, [...SCREENS]);
  // A picture beside the map is a frame of the map, or one of the app's moments on a phone or a computer.
  const pictures = (await readdir(root + 'docs/garden/figma')).map((name) => `docs/garden/figma/${name}`).sort();
  assert.deepEqual(pictures, [...Object.values(map.frames), ...Object.values(map.app), ...Object.values(map.desktop)].map((frame) => frame.image).sort());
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
  const native = (await Promise.all(['methods', 'lib', 'out'].map((name) => read(`garden/ffi/src/${name}.rs`)))).join('\n');
  for (const name of known) { assert.ok(METHODS[name].trim(), name); assert.ok(native.includes(`"${name}"`), `the app does not answer ${name}`); }
  const said = JSON.stringify(await strings('en'));
  const forbidden = { polls: /\bpolls?\b/i, 'live streaming': /\blive ?stream/i, 'view counts': /\bviews\b/i, buy: /\bbuy\b/i, swap: /\bswap\b/i, stickers: /\bstickers?\b/i, 'a price': /\$|\bprice\b/i };
  for (const [name, pattern] of Object.entries(forbidden)) assert.doesNotMatch(said, pattern, `the interface offers ${name}`);
  assert.doesNotMatch(source, /facingMode: 'environment'|BarcodeDetector|jsqr/i, 'the interface reads codes with the camera');
  assert.ok(withoutSource.length >= 10);
});
