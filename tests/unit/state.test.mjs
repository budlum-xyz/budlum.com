import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publicSnapshot, readSnapshot } from '../../server/state.mjs';
import { createApiServer } from '../../server/index.mjs';

const now = Date.parse('2026-12-01T12:00:00Z');
const sample = () => ({
  available: true, updatedAt: new Date(now).toISOString(),
  sourceRevision: 'a'.repeat(40), chainId: '12345678abcdef01',
  hosts: ['host', 'one', 'two'].map((name) => ({ name, role: name === 'host' ? 'HOST' : 'VALIDATOR',
    namespace: `test-${name}`, address: '203.0.113.1', reachable: true, status: 'Active', height: 10, peers: 2, validators: 3 })),
  checks: [{ name: 'Delivery', passed: true, detail: 'Exact content was observed.' }],
});

test('fresh observations from all hosts are available', () => {
  const result = publicSnapshot(sample(), now);
  assert.equal(result.available, true);
  assert.equal(result.hosts.length, 3);
  assert.equal(result.stale, false);
});

test('old success becomes unavailable instead of silently staying green', () => {
  const result = publicSnapshot(sample(), now + 21_000);
  assert.equal(result.available, false);
  assert.equal(result.stale, true);
});

test('a future timestamp cannot imply freshness', () => {
  assert.equal(publicSnapshot(sample(), now - 6_000).available, false);
});

test('missing timestamps and malformed input fail closed', () => {
  for (const input of [null, {}, [], { hosts: [], checks: [] }, { ...sample(), updatedAt: 'invalid' }]) {
    assert.equal(publicSnapshot(input, now).available, false);
  }
});

test('a stopped or missing validator cannot produce a live result', () => {
  const input = sample();
  input.hosts[1].reachable = false;
  assert.equal(publicSnapshot(input, now).available, false);
  input.hosts.pop();
  assert.equal(publicSnapshot(input, now).available, false);
});

test('non-active membership cannot produce a live result', () => {
  const input = sample(); input.hosts[0].status = 'Frozen';
  assert.equal(publicSnapshot(input, now).available, false);
});

test('unknown private fields are never forwarded to the browser', () => {
  const input = sample();
  input.invite = 'PRIVATE-INVITE'; input.secret = 'PRIVATE-KEY'; input.localPath = '/private/internal';
  input.hosts[0].secret = 'PRIVATE-HOST-KEY';
  const serialized = JSON.stringify(publicSnapshot(input, now));
  assert.equal(serialized.includes('PRIVATE'), false);
  assert.equal(serialized.includes('/private/internal'), false);
});

test('negative and invalid metrics are represented as unknown, not fabricated', () => {
  const input = sample(); input.hosts[0].height = -1; input.hosts[0].peers = '2';
  const result = publicSnapshot(input, now);
  assert.equal(result.hosts[0].height, null);
  assert.equal(result.hosts[0].peers, null);
});

test('missing and invalid observation files return explicit unavailable states', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'budlum-state-'));
  try {
    const path = join(directory, 'state.json');
    assert.equal((await readSnapshot(path)).available, false);
    await writeFile(path, '{broken');
    assert.equal((await readSnapshot(path)).available, false);
    await writeFile(path, JSON.stringify(sample()));
    assert.equal((await readSnapshot(path, now)).available, true);
  } finally { await rm(directory, { recursive: true }); }
});

test('status HTTP API is read-only, bounded to known routes, and does not cache', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'budlum-api-'));
  const server = createApiServer({ stateFile: join(directory, 'missing.json') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await fetch(base + '/api/health');
    assert.equal(health.status, 200);
    assert.equal((await health.json()).readOnly, true);
    const missing = await fetch(base + '/api/garden');
    assert.equal(missing.status, 503);
    assert.equal(missing.headers.get('cache-control'), 'no-store');
    assert.equal((await missing.json()).available, false);
    assert.equal((await fetch(base + '/api/garden', { method: 'POST', body: '{}' })).status, 405);
    assert.equal((await fetch(base + '/api/rpc')).status, 404);
    assert.equal((await fetch(base + '/uploads/netrc-.txt')).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true });
  }
});
