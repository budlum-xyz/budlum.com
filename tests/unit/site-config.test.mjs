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

test('no merge stops the site that is on its way to being published', async () => {
  const [all, site] = await Promise.all(['all', 'site'].map((name) => readFile(new URL(`.github/workflows/${name}.yml`, root), 'utf8')));
  const whole = (workflow) => /^concurrency:\n(?: .*\n)+/m.exec(workflow)?.[0] ?? '';
  assert.match(whole(all), /group: all-\$\{\{ github\.event_name == 'pull_request' && github\.ref \|\| github\.run_id \}\}/);
  assert.match(whole(all), /cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
  assert.match(whole(site), /cancel-in-progress: \$\{\{ github\.ref != 'refs\/heads\/main' \}\}/);
  // And what is published was tried in every browser first.
  assert.match(site, /\n {2}deploy:\n(?: {4}.*\n)*? {4}needs: \[build, browser\]\n/);
});
