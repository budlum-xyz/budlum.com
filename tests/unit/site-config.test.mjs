import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const site = JSON.parse(await readFile(new URL('site.config.json', root), 'utf8'));
const packageInfo = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));

test('the site and repository use the canonical product name', async () => {
  assert.equal(packageInfo.name, 'budlum.com');
  assert.equal(site.websiteRepository, 'https://github.com/budlum-xyz/budlum.com');
  assert.equal(site.url, 'https://budlum.com');
  assert.equal((await readFile(new URL('CNAME', root), 'utf8')).trim(), site.domain);
});

test('the product has no local-network runtime or retired deployment provider', async () => {
  for (const path of ['server', 'verification', 'deploy', 'vercel.json', 'Dockerfile', 'scripts/garden']) {
    await assert.rejects(access(new URL(path, root)));
  }
  assert.equal(packageInfo.scripts.api, undefined);
  assert.equal(packageInfo.scripts['garden:lab'], undefined);
});

test('the Pages workflow publishes only the production output', async () => {
  const workflow = await readFile(new URL('.github/workflows/site.yml', root), 'utf8');
  assert.match(workflow, /path: dist/);
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /pages: write/);
  assert.match(workflow, /id-token: write/);
  assert.doesNotMatch(workflow, /path: ['"]?\.['"]?\s*$/m);
});
