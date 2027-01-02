import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir as list, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const text = (path) => readFile(dist + path, 'utf8');
/** What is there, but for the world at /soon/: that is a page of its own, and tests/built/soon.test.mjs looks after it. */
const readdir = async (path) => (await list(path)).filter((name) => name !== 'soon');

test('the deployable tree contains only website and Garden application files', async () => {
  const allowed = new Set(['index.html', '404.html', 'docs', 'garden', 'scan', 'g', 'assets', 'licenses', 'favicon.svg', 'fonts', 'robots.txt', 'sitemap.xml', 'CNAME', '.nojekyll']);
  for (const name of await readdir(dist)) assert.ok(allowed.has(name), `Unexpected public file: ${name}`);
  for (const name of ['verification', 'server', 'deploy', 'src', 'healthz.json', 'package.json']) await assert.rejects(access(dist + name));
});

test('public documents are rendered as HTML and contain no operational explanations', async () => {
  const home = await text('index.html');
  const docs = await text('docs/index.html');
  const garden = await text('garden/index.html');
  assert.match(home, /<h1[^>]*>[\s\S]*?Consensus of consensuses/);
  // The home page is the design's own story. Garden is a word above it and its sign below it, and nothing is said of what it is.
  assert.equal((home.match(/href="\/garden\/"/g) || []).length, 2);
  assert.match(home, /<a class="top-garden"[^>]* href="\/garden\/"[^>]*>Garden<\/a>/); assert.match(home, /<a class="low-garden"[^>]* href="\/garden\/" aria-label="Open Garden">/);
  assert.doesNotMatch(home, /Explore Garden|spotlight|on your own phones/i);
  // What the story says is there in its order before any script has run: what every network does alone, what Budlum does, what is shared, and the one way on, which is the world.
  const words = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); const said = [...home.matchAll(/<p class="said[^"]*" data-said="(\w+)"[^>]*>([\s\S]*?)<\/p>/g)].map(([, name, inside]) => [name, words(inside)]);
  assert.deepEqual(said, [['hands1', 'Every network trusts its own consensus. None accepts another'], ['hands2', 'Budlum brought them together'], ['hands3', 'Every system is a domain. No one touches what is inside'], ['land1', 'Not a shared platform'], ['land2', 'A shared proof'], ['budlum', 'budlum'], ['xyz', 'xyz']]);
  assert.deepEqual([...home.matchAll(/<section class="tale is-(\w+)"/g)].map((found) => found[1]), ['hands', 'land', 'world', 'heart']); assert.equal((home.match(/href="https:\/\/budlum\.xyz\/"/g) || []).length, 1); assert.match(home, /<a class="world" href="https:\/\/budlum\.xyz\/" aria-label="Open budlum\.xyz">/);
  // The docs are his map, whole before any script has run: every word on it opens what it says on this page, and behind that is the whole document.
  assert.match(docs, /<h1 aria-label="Docs">/); const slips = [...docs.matchAll(/<a class="slip" data-spot="([\w-]+)"[^>]* href="#([\w-]+)"/g)]; assert.equal(slips.length, 51); assert.equal((docs.match(/class="slip"/g) || []).length, 51);
  for (const [, spot, at] of slips) { assert.equal(spot, at); assert.equal(docs.split(`<div id="${at}" class="told`).length, 2, at); } for (const [, to] of docs.matchAll(/ href="#([\w-]+)"/g)) assert.ok(docs.includes(` id="${to}"`), `${to} is nowhere on the page`);
  const whole = [...docs.matchAll(/<p class="told-whole"[^>]*><a href="(https:\/\/github\.com\/budlum-xyz\/budlum\/[^"]+)" target="_blank" rel="noopener noreferrer">/g)]; assert.equal(whole.length, 44); for (const [, to] of whole) assert.match(to, /^https:\/\/github\.com\/budlum-xyz\/budlum\/(?:blob\/main\/(?:README|docs\/[\w./-]+)\.md(?:#[\w-]+)?|security\/advisories\/new)$/); assert.doesNotMatch(docs, /Build on Budlum|Architecture|Specification/i);
  // What the documents speak of is a file of its own, and no page brings it along.
  assert.equal((await readdir(dist + 'assets')).filter((name) => /docs-words/.test(name)).length, 1); for (const page of [home, docs, garden]) assert.doesNotMatch(page, /docs-words/);
  assert.match(garden, /<h1 aria-label="Garden">/);
  assert.ok(garden.includes('package=com.budlum.garden'), 'the connect link opens the app by its package');
  // The short address of an invite is the same page, and no search finds it.
  const invited = await text('g/index.html'); assert.match(invited, /<h1 aria-label="Garden">/); assert.ok(invited.includes('name="robots" content="noindex, nofollow"'));
  for (const html of [home, docs, garden, invited]) {
    assert.doesNotMatch(html, /Garden unavailable|No live result|No mainnet launch|sandbox|Vercel|Docker|local lab/i);
  }
});

test('canonical metadata and sitemap include the actual Garden application', async () => {
  const paths = [['index.html', '/'], ['docs/index.html', '/docs/'], ['garden/index.html', '/garden/']];
  for (const [file, path] of paths) {
    const html = await text(file);
    assert.ok(html.includes(`rel="canonical" href="https://budlum.com${path}"`));
    assert.ok(html.includes('property="og:image" content="https://budlum.com/assets/budlum-com-social.jpg"'));
    assert.ok(html.includes('name="robots" content="index, follow"'));
  }
  const xml = await text('sitemap.xml');
  for (const [, path] of paths) assert.ok(xml.includes(`<loc>https://budlum.com${path}</loc>`));
  assert.doesNotMatch(xml, /verification|healthz/);
  assert.equal((await text('CNAME')).trim(), 'budlum.com');
  assert.ok((await text('404.html')).includes('name="robots" content="noindex, nofollow"'));
});

test('every page has one ground and nothing drawn by hand in its place', async () => {
  for (const page of ['index.html', 'docs/index.html', 'garden/index.html', '404.html']) {
    const html = await text(page); assert.equal((html.match(/<div class="ground[^"]*"/g) || []).length, 1, page); assert.match(html, /<div class="ground[^"]*" aria-hidden="true"[^>]*><canvas><\/canvas><\/div>/, page);
  }
});

test('every picture is there, and every one that is there is used', async () => {
  const names = await readdir(dist + 'assets'); const code = (await Promise.all(names.filter((name) => /\.(js|css)$/.test(name)).map((name) => text('assets/' + name)))).join('\n') + (await Promise.all(['index.html', 'garden/index.html', 'docs/index.html'].map(text))).join('\n');
  const pictures = names.filter((name) => /\.(webp|avif|svg|png|jpg)$/.test(name) && name !== 'budlum-com-social.jpg'); assert.ok(pictures.length > 15);
  // Some are named by their ground and their width, `hero-` with `-1536`, and some by their layer, `land-`.
  for (const name of pictures) assert.ok(code.includes(name) || /^hero-(art|white)-(1536|3072)\.webp$/.test(name) || /^hero-(art|white)-(1536|2048|3072)\.avif$/.test(name) || (/^land-(whole|soil|stone|grass|small)\.webp$/.test(name) && code.includes('land-')), `${name} is used by nothing`);
  for (const [, name] of code.matchAll(/\/assets\/([a-z0-9-]+\.(?:webp|avif|svg|png))/g)) assert.ok(names.includes(name), `${name} is not there`);
  for (const ground of ['art', 'white']) for (const wide of ['1536', '3072']) assert.ok(names.includes(`hero-${ground}-${wide}.webp`));
  // The new file of a picture is much lighter than the old one of the same width: that is what it is there for.
  for (const ground of ['art', 'white']) for (const wide of ['1536', '3072']) { const [now, before] = await Promise.all(['avif', 'webp'].map(async (kind) => (await readFile(`${dist}assets/hero-${ground}-${wide}.${kind}`)).length)); assert.ok(now < before * 0.8, `hero-${ground}-${wide}: ${now} and ${before} bytes`); }
  // The one beside a link: of the size such a picture has, and light enough for a messenger to show it.
  const beside = await readFile(dist + 'assets/budlum-com-social.jpg'); let at = 2; while (beside[at + 1] < 0xc0 || beside[at + 1] > 0xc3) at += 2 + beside.readUInt16BE(at + 2);
  assert.deepEqual([beside.readUInt16BE(at + 7), beside.readUInt16BE(at + 5)], [1200, 630]); assert.ok(beside.length < 300_000, `${beside.length} bytes`);
});

test('a page names its own files before it waits for a script, and brings nothing of the others', async () => {
  const names = { 'index.html': 'Home', 'docs/index.html': 'Docs', 'garden/index.html': 'GardenPage', 'g/index.html': 'GardenPage', 'scan/index.html': 'Scan', '404.html': 'NotFound' }; const files = await readdir(dist + 'assets'); const weight = {};
  for (const [page, name] of Object.entries(names)) {
    const html = await text(page); const waits = html.indexOf('<script src="/assets/look.js"'); assert.ok(waits > 0, page); const all = (pattern) => [...html.matchAll(pattern)].map((found) => found[1]);
    const scripts = [...new Set([...all(/<link rel="modulepreload"[^>]* href="\/assets\/([^"]+)"/g), ...all(/<script type="module"[^>]* src="\/assets\/([^"]+)"/g)])]; const styles = all(/<link rel="stylesheet"[^>]* href="\/assets\/([^"]+)"/g);
    for (const other of new Set(Object.values(names))) assert.equal(scripts.some((file) => file.startsWith(`${other}-`)), other === name, `${page} and the script of ${other}`);
    if (!/^(GardenPage|Scan)$/.test(name)) assert.ok(![...scripts, ...styles].some((file) => /^garden/i.test(file)), `${page} carries the garden`);
    // The styles come in this order, those of every page first, and all of them are named before anything is waited for.
    assert.ok(styles[0].startsWith('index-')); for (const file of styles) { const at = html.indexOf(`<link rel="preload" as="style" crossorigin href="/assets/${file}"`); assert.ok(at > 0 && at < waits, `${page}: ${file}`); }
    const letters = all(/<link rel="preload" as="font"[^>]* href="\/([^"]+)"/g); assert.equal(letters.length, 2, page); for (const file of letters) await access(dist + file);
    for (const file of [...scripts, ...styles]) assert.ok(files.includes(file), `${page}: ${file} is not there`);
    weight[name] = (await Promise.all([...scripts, ...styles].map(async (file) => (await readFile(`${dist}assets/${file}`)).length))).reduce((sum, one) => sum + one, 0);
  }
  for (const name of ['Home', 'Docs', 'NotFound']) assert.ok(weight[name] < 420_000, `${name}: ${weight[name]} bytes`);
});

test('the story comes after the page: no page names what it is told with, and all of it together stays light', async () => {
  const files = await readdir(dist + 'assets'); const size = async (match) => { let all = 0; for (const name of files.filter((one) => match.test(one))) all += (await readFile(`${dist}assets/${name}`)).length; return all; };
  const told = files.filter((name) => /^(tale|stills)-[\w-]{8}\.js$/.test(name)); assert.equal(told.length, 2); const code = await text('assets/' + told.find((name) => name.startsWith('tale-'))); const art = [...new Set([...code.matchAll(/assets\/([\w-]+\.(?:gz|webp))/g)].map((found) => found[1]))]; assert.equal(art.length, 10); for (const name of art) assert.ok(files.includes(name), `${name} is not there`);
  for (const page of ['index.html', 'docs/index.html', 'garden/index.html', '404.html']) { const html = await text(page); for (const name of [...told, ...art]) assert.ok(!html.includes(name), `${page} names ${name}`); }
  // What is modelled is packed, and it is all that a visitor of the first page gets beside the page: his stones, the land, the plot and how they are drawn.
  const weight = (await size(/^tale-[\w-]{8}\.js$/)) + (await Promise.all(art.map(async (name) => (await readFile(`${dist}assets/${name}`)).length))).reduce((sum, one) => sum + one, 0); assert.ok(weight < 1_600_000, `${weight} bytes`);
});

test('every built page carries a content security policy before any script or style', async () => {
  const pages = ['index.html', '404.html', 'docs/index.html', 'garden/index.html', 'g/index.html'];
  for (const page of pages) {
    const html = await text(page);
    const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/.exec(html);
    assert.ok(policy, `${page} has no content security policy`);
    const directives = new Map(policy[1].split(';').map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
    assert.deepEqual(directives.get('script-src'), ["'self'"], `${page}: scripts come only from the site`);
    assert.deepEqual(directives.get('object-src'), ["'none'"]);
    assert.deepEqual(directives.get('base-uri'), ["'self'"]);
    assert.ok(!policy[1].includes('unsafe-eval'), `${page}: no eval`);
    const at = policy.index;
    for (const tag of ['<script', '<link rel="stylesheet"', '<style']) {
      const found = html.indexOf(tag);
      if (found >= 0) assert.ok(found > at, `${page}: ${tag} comes before the policy`);
    }
    // Inline scripts would be blocked; only data blocks are inline.
    for (const match of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)) assert.match(match[1], /type="application\/ld\+json"/, `${page}: inline script`);
  }
});

test('every page connects only to the site and the loopback listener', async () => {
  for (const page of ['index.html', 'docs/index.html', 'garden/index.html', 'g/index.html', '404.html']) {
    const html = await text(page);
    const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/.exec(html)?.[1] ?? '';
    const connect = policy.split(';').map((part) => part.trim()).find((part) => part.startsWith('connect-src'));
    assert.equal(connect, "connect-src 'self' http://127.0.0.1:47613 ws://127.0.0.1:47613", `${page}: ${connect}`);
    assert.doesNotMatch(policy, /https:(?!\/\/)|wss:(?!\/\/)|\*/, `${page}: a wildcard source`);
  }
  // The built scripts name no host but the site's own and the loopback listener.
  const assets = await readdir(dist + 'assets');
  for (const name of assets.filter((file) => file.endsWith('.js'))) {
    const source = await readFile(dist + 'assets/' + name, 'utf8');
    for (const match of source.matchAll(/\b(?:https?|wss?):\/\/([a-z0-9.-]+)(?::\d+)?/gi)) {
      const host = match[1].toLowerCase();
      // Namespace and library documentation addresses are not connections, nor is budlum.xyz: the page is left for it, and connect-src above does not let it be asked.
      if (['www.w3.org', 'reactjs.org', 'react.dev', 'github.com', 'budlum.com', 'budlum.xyz'].includes(host)) continue;
      assert.equal(host, '127.0.0.1', `${name} names ${match[0]}`);
    }
  }
});

test('the built Garden page says nothing about the app before it has read which one there is', async () => {
  for (const page of ['garden/index.html', 'g/index.html']) assert.doesNotMatch(await text(page), /on its way|not published|yolda/, page);
});

test('the site serves the Garden APK its release file describes, or says there is none', async () => {
  const release = JSON.parse(await text('garden/release.json'));
  const files = (await readdir(dist + 'garden')).filter((name) => name.endsWith('.apk'));
  if (!release.published) {
    assert.deepEqual(release, { published: false });
    assert.deepEqual(files, [], 'an APK that no release describes');
    return;
  }
  assert.match(release.version, /^\d+\.\d+\.\d+$/);
  assert.equal(release.file, `budlum-garden-${release.version}.apk`);
  assert.deepEqual(files, [release.file]);
  const apk = await readFile(dist + 'garden/' + release.file);
  assert.equal(apk.length, release.bytes);
  assert.equal(createHash('sha256').update(apk).digest('hex'), release.sha256);
  const pinned = await readFile(new URL('../../garden/certificate.sha256', import.meta.url), 'utf8');
  assert.equal(release.certificate, pinned.trim());
});
