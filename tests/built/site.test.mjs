import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
const text = (path) => readFile(dist + path, 'utf8');

test('the deployable tree contains only website and Garden application files', async () => {
  const allowed = new Set(['index.html', '404.html', 'docs', 'garden', 'g', 'assets', 'licenses', 'favicon.svg', 'fonts', 'robots.txt', 'sitemap.xml', 'CNAME', '.nojekyll']);
  for (const name of await readdir(dist)) assert.ok(allowed.has(name), `Unexpected public file: ${name}`);
  for (const name of ['verification', 'server', 'deploy', 'src', 'healthz.json', 'package.json']) await assert.rejects(access(dist + name));
});

test('public documents are rendered as HTML and contain no operational explanations', async () => {
  const home = await text('index.html');
  const docs = await text('docs/index.html');
  const garden = await text('garden/index.html');
  assert.match(home, /<h1[^>]*>[\s\S]*?Consensus of consensuses/);
  // The home page is the design's own scene. Garden is a word in its corner, once, and nothing below.
  assert.equal((home.match(/href="\/garden\/"/g) || []).length, 1);
  assert.match(home, /<a class="cell-box garden-launch" href="\/garden\/"[^>]*><span>Garden<\/span><\/a>/);
  assert.doesNotMatch(home, /Explore Garden|spotlight|class="drawing/i);
  assert.ok(docs.includes('Build with Budlum'));
  assert.ok(docs.includes('Getting started'));
  assert.match(garden, /<h1>Garden<\/h1>/);
  assert.ok(garden.includes('package=com.budlum.garden'), 'the connect link opens the app by its package');
  // The short address of an invite is the same page, and no search finds it.
  const invited = await text('g/index.html'); assert.match(invited, /<h1>Garden<\/h1>/); assert.ok(invited.includes('name="robots" content="noindex, nofollow"'));
  for (const html of [home, docs, garden, invited]) {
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
  for (const name of ['hero-art-1536.webp', 'hero-art-3072.webp', 'hero-art-rest-1536.webp', 'hero-art-rest-3072.webp', 'hero-white-1536.webp', 'hero-white-3072.webp', 'hero-white-rest-1536.webp', 'hero-white-rest-3072.webp', 'emblem.webp', 'wordmark.svg', 'headline.svg']) await access(dist + 'assets/' + name);
  const png = await readFile(dist + 'assets/budlum-com-social.png');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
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
      // Namespace and library documentation addresses are not connections.
      if (['www.w3.org', 'reactjs.org', 'react.dev', 'github.com', 'budlum.com'].includes(host)) continue;
      assert.equal(host, '127.0.0.1', `${name} names ${match[0]}`);
    }
  }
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
