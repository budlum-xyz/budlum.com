/**
 * The web store of Garden v4 (src/garden/host/store.ts) on an in-memory
 * IndexedDB: records are sealed and bound to their names, StoreThen
 * operations commit together, prefixes delete, and a wipe deletes the keys
 * last.
 */
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DATABASE, GardenStore, openDatabase, sweepOrphans } from '../../src/garden/host/store.ts';

const bytes = (...values) => Uint8Array.from(values);

test('garden_store_binds_records_to_their_names_and_applies_store_then_atomically', async () => {
  const store = await GardenStore.open('47410000000000a1');
  await store.apply([{ op: 'Put', key: 'journal', value: bytes(1, 2) }, { op: 'Put', key: 'snap/1/0', value: bytes(3) }, { op: 'Put', key: 'snap/1/1', value: bytes(4) }]);
  assert.deepEqual(await store.load('journal'), bytes(1, 2));
  await store.apply([{ op: 'DeletePrefix', prefix: 'snap/1/' }]);
  assert.equal(await store.load('snap/1/0'), null);
  assert.equal(await store.load('snap/1/1'), null);
  // A sealed record copied under another name does not open.
  const db = await openDatabase();
  const raw = await new Promise((resolve) => { const req = db.transaction('records').objectStore('records').get('47410000000000a1/journal'); req.onsuccess = () => resolve(req.result); });
  await new Promise((resolve) => { const tx = db.transaction('records', 'readwrite'); tx.objectStore('records').put(raw, '47410000000000a1/pool'); tx.oncomplete = resolve; });
  await assert.rejects(store.load('pool'), /does not open under its name/);
});

test('garden_store_keys_deleted_last: a wipe removes the records, then the storage key, and leaves other Gardens alone', async () => {
  const one = await GardenStore.open('47410000000000b1');
  const two = await GardenStore.open('47410000000000b2');
  await one.apply([{ op: 'Put', key: 'meta/identity', value: bytes(9) }]);
  await two.apply([{ op: 'Put', key: 'meta/identity', value: bytes(8) }]);
  await one.wipe();
  const db = await openDatabase();
  const names = (store) => new Promise((resolve) => { const req = db.transaction(store).objectStore(store).getAllKeys(); req.onsuccess = () => resolve(req.result.map(String)); });
  assert.ok(!(await names('records')).some((name) => name.startsWith('47410000000000b1/')));
  assert.ok(!(await names('keys')).some((name) => name.startsWith('47410000000000b1/')));
  assert.deepEqual(await two.load('meta/identity'), bytes(8));
  assert.equal(DATABASE, 'budlum-garden-v4');
});

test('garden_store_sweeps_records_left_without_their_key', async () => {
  const db = await openDatabase();
  await new Promise((resolve) => { const tx = db.transaction('records', 'readwrite'); tx.objectStore('records').put(bytes(1), '47410000000000c1/orphan'); tx.oncomplete = resolve; });
  assert.ok(await sweepOrphans() >= 1);
});
