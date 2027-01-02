import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const page = () => readFile(`${dist}soon/index.html`, 'utf8');

test('the world at /soon/ is a page of its own, and only the first page leads to it, with one quiet word in its last row', async () => {
  const html = await page(); assert.match(html, /<meta name="robots" content="noindex, nofollow" \/>/); assert.doesNotMatch(html, /<a\b|rel="canonical"|og:/);
  const first = await readFile(`${dist}index.html`, 'utf8'); assert.equal([...first.matchAll(/href="\/soon\/"/g)].length, 1); assert.match(first, /<footer class="low">[\s\S]*<a class="low-scan" data-hole="" href="\/scan\/">Scan<\/a><a class="low-soon" data-hole="" href="\/soon\/">Soon<\/a>[\s\S]*<\/footer>/);
  for (const name of ['404.html', 'docs/index.html', 'garden/index.html', 'sitemap.xml', 'robots.txt']) assert.doesNotMatch(await readFile(dist + name, 'utf8'), /\/soon\b/, name);
});

test('its policy lets in nothing but what the site itself serves, and stands before any script or style', async () => {
  const html = await page(); const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/.exec(html); assert.ok(policy); const directives = new Map(policy[1].split(';').map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
  for (const [name, values] of Object.entries({ 'default-src': ["'self'"], 'script-src': ["'self'"], 'connect-src': ["'self'"], 'font-src': ["'self'"], 'worker-src': ["'none'"], 'object-src': ["'none'"], 'base-uri': ["'self'"], 'form-action': ["'none'"] })) assert.deepEqual(directives.get(name), values, name);
  for (const tag of ['<script', '<link rel="stylesheet"', '<style']) { const at = html.indexOf(tag); if (at >= 0) assert.ok(at > policy.index, tag); } for (const match of html.matchAll(/<script\b([^>]*)>/g)) assert.match(match[1], /\bsrc="\/[^"]+"/);
});

test('it brings everything it needs, names no other host and stays light', async () => {
  const files = await readdir(`${dist}soon/assets`); const size = async (match) => { let all = 0; for (const name of files.filter((one) => match.test(one))) all += (await stat(`${dist}soon/assets/${name}`)).size; return all; };
  for (const who of ['lubo', 'bordo', 'green', 'white']) for (const kind of [`${who}-[\\w-]{8}\\.gz`, `${who}-[\\w-]{8}\\.webp`, `${who}-small-[\\w-]{8}\\.webp`]) assert.equal(files.filter((name) => new RegExp(`^${kind}$`).test(name)).length, 1, kind);
  for (const name of files.filter((one) => /\.(js|css)$/.test(one))) for (const match of (await readFile(`${dist}soon/assets/${name}`, 'utf8')).matchAll(/\b(?:https?|wss?):\/\/([a-z0-9.-]+)/gi)) assert.equal(match[1], 'www.w3.org', `${name} names ${match[0]}`);
  // What the first picture needs, and all of it together. The code of the ground and its places is a tenth of that, and comes packed to less than half. What a character of one's own is made with comes to whoever wants one.
  const page = await readFile(`${dist}soon/index.html`, 'utf8'); const late = files.filter((name) => /\.(js|css)$/.test(name) && !page.includes(name)); for (const name of ['maker', 'made', 'wardrobe', 'recipe']) assert.ok(late.some((one) => one.startsWith(`${name}-`)), `${name} waits`); let waits = 0; for (const name of late) waits += (await stat(`${dist}soon/assets/${name}`)).size;
  const first = (await size(/\.(js|css|woff2)$/)) - waits + (await size(/^(lubo-small|cube|eyes|lines|meteor|painting|petal|signs|sparkles|star|stones|valley)-/)) + (await size(/^lubo-[\w-]{8}\.gz$/)); assert.ok(first < 1_200_000, `${first} bytes`); assert.ok((await size(/./)) < 2_660_000);
  // What the painter is told is sent without the remarks that explain it, and on one line.
  for (const name of files.filter((one) => one.endsWith('.js'))) { const script = await readFile(`${dist}soon/assets/${name}`, 'utf8'); if (!late.includes(name)) assert.ok([...script.matchAll(/gl_Position=/g)].length > 10); assert.doesNotMatch(script, /[;{}]\s*\/\/ [A-Z]|\n\s*(?:in|out|uniform|float|vec[234]|if|for|void) /); }
});
