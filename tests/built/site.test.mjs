import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const text = (path) => readFile(dist + path, 'utf8');

test('the deployable tree contains only website and Garden application files', async () => {
  const allowed = new Set(['index.html', '404.html', 'docs', 'garden', 'assets', 'licenses', 'favicon.svg', 'robots.txt', 'sitemap.xml', 'CNAME', '.nojekyll']);
  for (const name of await readdir(dist)) assert.ok(allowed.has(name), `Unexpected public file: ${name}`);
  for (const name of ['verification', 'server', 'deploy', 'src', 'healthz.json', 'package.json']) await assert.rejects(access(dist + name));
});

test('public documents are rendered as HTML and contain no operational explanations', async () => {
  const home = await text('index.html');
  const docs = await text('docs/index.html');
  const garden = await text('garden/index.html');
  assert.match(home, /<h1[^>]*>[\s\S]*?Consensus of consensuses/);
  assert.ok(docs.includes('Build with Budlum.'));
  assert.ok(docs.includes('Getting started'));
  assert.ok(garden.includes('Opening Garden…'));
  assert.ok(garden.includes('Enable JavaScript to use Garden.'));
  for (const html of [home, docs, garden]) {
    assert.doesNotMatch(html, /Garden unavailable|No live result|No mainnet launch|sandbox|Vercel|Docker|local lab/i);
  }
});

test('canonical metadata and sitemap include the actual Garden application', async () => {
  const paths = [['index.html', '/'], ['docs/index.html', '/docs/'], ['garden/index.html', '/garden/']];
  for (const [file, path] of paths) {
    const html = await text(file);
    assert.ok(html.includes(`rel="canonical" href="https://budlum.com${path}"`));
    assert.ok(html.includes('property="og:image" content="https://budlum.com/assets/budlum-com-social.png"'));
    assert.ok(html.includes('name="robots" content="index, follow"'));
  }
  const xml = await text('sitemap.xml');
  for (const [, path] of paths) assert.ok(xml.includes(`<loc>https://budlum.com${path}</loc>`));
  assert.doesNotMatch(xml, /verification|healthz/);
  assert.equal((await text('CNAME')).trim(), 'budlum.com');
  assert.ok((await text('404.html')).includes('name="robots" content="noindex, nofollow"'));
});

test('the grid tiles remain identical to the supplied designs', async () => {
  const hashes = {
    'grid-idle.png': '54e261769ac062fdc5c06084c80671cd52f26f4e2b7dac7284402399c7d2019f',
    'grid-hover.png': '8f33ff85b098fa99f34ed3bb76287d91e3d49dffa7cde374e3083247d3042c31',
  };
  for (const [name, hash] of Object.entries(hashes)) assert.equal(createHash('sha256').update(await readFile(dist + 'assets/' + name)).digest('hex'), hash);
  const html = await text('index.html');
  assert.equal((html.match(/class="interactive-grid"/g) || []).length, 1);
  assert.equal((html.match(/class="grid-highlight"/g) || []).length, 1);
});

test('artwork and social sharing assets are present', async () => {
  for (const name of ['hero-art-1536.webp', 'hero-art-3072.webp', 'emblem.webp', 'wordmark.svg', 'headline.svg']) await access(dist + 'assets/' + name);
  const png = await readFile(dist + 'assets/budlum-com-social.png');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});
