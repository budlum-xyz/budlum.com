import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { call, forget, hello, loopbackPermissionState, pairWith } from '../../src/garden/local.ts';

const releaseSource = await readFile(new URL('../../src/garden/release.ts', import.meta.url), 'utf8');
const appSource = await readFile(new URL('../../src/garden/GardenApp.tsx', import.meta.url), 'utf8');

test('garden_loopback_permission_query_is_safe_on_older_browsers', async () => {
  assert.equal(await loopbackPermissionState(undefined), 'unsupported');
  assert.equal(await loopbackPermissionState({ query: async () => ({ state: 'granted' }) }), 'granted');
  assert.equal(await loopbackPermissionState({ query: async () => { throw new TypeError('unknown permission'); } }), 'unsupported');
});

test('garden_does_not_probe_loopback_on_page_load_before_permission', () => {
  assert.match(releaseSource, /if \(await permission\(\) !== 'granted'\) return downloadState\(release, null\)/);
  assert.match(releaseSource, /permission: \(\) => Promise<LoopbackPermission> = loopbackPermissionState/);
});

test('garden_connect_starts_request_from_user_click_before_permission_query', () => {
  const start = appSource.indexOf('const connect = async () => {');
  const end = appSource.indexOf('\n  };', start);
  const handler = appSource.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(handler.indexOf('await hello(') < handler.indexOf('await loopbackPermissionState()'));
});

test('garden_loopback_fetches_declare_loopback_target_space', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return new Response(JSON.stringify({ app: 'budlum-garden', version: '1.0.0', result: { ok: true } }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    assert.equal((await hello())?.app, 'budlum-garden');
    pairWith('A'.repeat(43));
    assert.deepEqual(await call('status'), { ok: true });
    assert.equal(requests.length, 2);
    for (const request of requests) {
      assert.match(request.url, /^http:\/\/127\.0\.0\.1:47613\/v1\//);
      assert.equal(request.init.targetAddressSpace, 'loopback');
    }
  } finally {
    forget();
    globalThis.fetch = originalFetch;
  }
});
