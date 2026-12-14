/**
 * Where a Garden lives on this device.
 *
 * The browser's key store plays the part of Android Keystore: the validator
 * key (Ed25519) and the storage key (AES-GCM) of a Garden are generated here,
 * cannot be exported, and are kept as `CryptoKey` objects in IndexedDB.
 * Nobody types, sees or keeps a secret.
 *
 * A device belongs to one Garden at a time. Everything the Garden leaves on
 * the device is Garden data: the chain, the recipes, the symbols this
 * validator holds, its pending transactions, the staging copy of its own
 * uploads, its keys. All of it sits under the Garden's chain id, every
 * record is sealed with the Garden's storage key, and ending the Garden
 * deletes the records and the keys together, so even a record a crash left
 * behind can no longer be read.
 */
import { z } from 'zod';
import { buffer, concat, Reader, u32 } from './bud/bytes.ts';
import { encode64, randomBytes } from './crypto.ts';
import type { Commit, SignedTx, State } from './chain.ts';
import type { GardenRecord } from './types.ts';

const DATABASE = 'budlum-garden';
const LEGACY_DATABASE = 'budlum-garden-web';
const KEYS = 'keys';
const RECORDS = 'records';
/** The largest share of the device a Garden takes. */
export const MAX_GARDEN_BYTES = 512 * 1024 * 1024;
/** A Garden nobody could reach for this long is treated as over. */
export const STALE_GARDEN_MS = 7 * 24 * 60 * 60 * 1000;

export class GardenStorageError extends Error {}
export const nameSchema = z.string().trim().min(1).max(32).refine((value) => new TextEncoder().encode(value).length <= 32 && !/[\u0000-\u001f\u007f-\u009f/\\]/.test(value) && value !== '.' && value !== '..', 'Use a name of up to 32 bytes without control characters or slashes.');

type Binding = { id: 'binding'; chainId: string; publicKey: string; privateKey: CryptoKey; storageKey: CryptoKey; boundAt: number };
type Settings = { id: 'settings'; name: string };

let connection: Promise<IDBDatabase> | null = null;
function database() {
  if (!connection) connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KEYS)) db.createObjectStore(KEYS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS, { keyPath: 'key' });
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); connection = null; };
      resolve(request.result);
    };
    request.onerror = () => { connection = null; reject(new GardenStorageError('Private storage is unavailable in this browser.')); };
  });
  return connection;
}
function run<T>(store: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  return database().then((db) => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = work(transaction.objectStore(store));
    transaction.oncomplete = () => resolve(request ? request.result : undefined as T);
    transaction.onerror = () => reject(new GardenStorageError(mode === 'readwrite' ? 'There is not enough storage to save this change.' : 'Saved data could not be read.'));
    transaction.onabort = () => reject(new GardenStorageError('The change could not be saved.'));
  }));
}
const range = (prefix: string) => IDBKeyRange.bound(prefix, prefix + '￿');

/** Read several records in one transaction. */
async function getMany(names: string[]) {
  const db = await database();
  return new Promise<({ key: string; value: Uint8Array } | undefined)[]>((resolve, reject) => {
    const transaction = db.transaction(RECORDS, 'readonly');
    const store = transaction.objectStore(RECORDS);
    const requests = names.map((name) => store.get(name) as IDBRequest<{ key: string; value: Uint8Array } | undefined>);
    transaction.oncomplete = () => resolve(requests.map((request) => request.result));
    transaction.onerror = () => reject(new GardenStorageError('Saved data could not be read.'));
  });
}
async function readKey<T>(id: string) { return run<T | undefined>(KEYS, 'readonly', (store) => store.get(id) as IDBRequest<T | undefined>); }

/** The display name of this device's validator. It is a setting of the device, not Garden data. */
export async function deviceName() {
  const settings = await readKey<Settings>('settings');
  if (settings && nameSchema.safeParse(settings.name).success) return settings.name;
  const name = 'Member ' + encode64(randomBytes(3)).replace(/[-_]/g, 'x').slice(0, 4).toUpperCase();
  await run(KEYS, 'readwrite', (store) => { store.put({ id: 'settings', name } satisfies Settings); });
  return name;
}
export async function setDeviceName(name: string) {
  const clean = name.trim();
  if (!nameSchema.safeParse(clean).success) throw new Error('Choose a name of up to 32 characters, without slashes.');
  await run(KEYS, 'readwrite', (store) => { store.put({ id: 'settings', name: clean } satisfies Settings); });
  return clean;
}

/** Whether the earlier Garden Web left a passphrase profile in this browser. */
export async function legacyDataPresent() {
  if (typeof indexedDB.databases !== 'function') return false;
  return (await indexedDB.databases()).some((info) => info.name === LEGACY_DATABASE);
}
export function removeLegacyData() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(LEGACY_DATABASE);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(new Error('The earlier Garden Web data could not be removed.'));
    request.onblocked = () => reject(new Error('Close other Garden tabs before removing data.'));
  });
}

/** Seal one record: AES-GCM under the Garden storage key, bound to the record's name. */
async function seal(key: CryptoKey, name: string, plain: Uint8Array) {
  const iv = randomBytes(12);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buffer(iv), additionalData: buffer(new TextEncoder().encode('garden-record:' + name)) }, key, buffer(plain)));
  return concat(iv, data);
}
async function unseal(key: CryptoKey, name: string, sealed: Uint8Array) {
  if (!(sealed instanceof Uint8Array) || sealed.length < 28) throw new GardenStorageError('A saved record is damaged.');
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buffer(sealed.subarray(0, 12)), additionalData: buffer(new TextEncoder().encode('garden-record:' + name)) }, key, buffer(sealed.subarray(12)))); }
  catch { throw new GardenStorageError('A saved record does not open with this Garden\'s key.'); }
}
const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const parse = <T>(bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes)) as T;

export const commitKey = (chainId: string, height: number) => `${chainId}/commit/${String(height).padStart(10, '0')}`;

/** The storage of the one Garden this device belongs to. */
export class GardenVault {
  readonly chainId: string;
  readonly publicKey: string;
  readonly privateKey: CryptoKey;
  private readonly storageKey: CryptoKey;
  private writes: Promise<void> = Promise.resolve();
  private used: number | null = null;
  private constructor(binding: Binding) {
    this.chainId = binding.chainId; this.publicKey = binding.publicKey; this.privateKey = binding.privateKey; this.storageKey = binding.storageKey;
  }

  /** The Garden this device is bound to, if any. */
  static async current(): Promise<GardenVault | null> {
    const binding = await readKey<Binding>('binding');
    return binding ? new GardenVault(binding) : null;
  }
  /**
   * Bind this device to a new Garden: fresh validator and storage keys.
   * A device in a Garden must leave it first.
   */
  static async bind(chainIdFor: (publicKey: string) => Promise<string>): Promise<GardenVault> {
    if (await readKey<Binding>('binding')) throw new Error('This device already belongs to a Garden. Leave it first.');
    const pair = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify']) as CryptoKeyPair;
    const publicKey = encode64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    const storageKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const binding: Binding = { id: 'binding', chainId: await chainIdFor(publicKey), publicKey, privateKey: pair.privateKey, storageKey, boundAt: Date.now() };
    await run(KEYS, 'readwrite', (store) => { store.add(binding); });
    return new GardenVault(binding);
  }

  private mutate<T>(work: () => Promise<T>): Promise<T> {
    const task = this.writes.then(work);
    this.writes = task.then(() => {}, () => {});
    return task;
  }
  private name(key: string) {
    if (!/^[a-z]+(?:\/[A-Za-z0-9_-]{1,80}){0,2}$/.test(key)) throw new Error('Invalid storage key.');
    return `${this.chainId}/${key}`;
  }
  /** Bytes this Garden keeps on the device. */
  async usage() {
    if (this.used === null) {
      const values = await run<{ key: string; value: Uint8Array }[]>(RECORDS, 'readonly', (store) => store.getAll(range(this.chainId + '/')));
      this.used = values.reduce((sum, record) => sum + record.key.length + record.value.length, 0);
    }
    return this.used;
  }
  /** The share of the device this Garden may take: a tenth of the free space, at most 512 MiB. */
  async quota() {
    try {
      const estimate = await navigator.storage?.estimate?.();
      if (estimate?.quota) return Math.max(16 * 1024 * 1024, Math.min(MAX_GARDEN_BYTES, Math.floor((estimate.quota - (estimate.usage ?? 0)) / 10) + await this.usage()));
    } catch { /* Fall back to the fixed share. */ }
    return MAX_GARDEN_BYTES;
  }
  async readBytes(key: string) {
    const name = this.name(key);
    const record = await run<{ key: string; value: Uint8Array } | undefined>(RECORDS, 'readonly', (store) => store.get(name));
    return record ? unseal(this.storageKey, name, record.value) : null;
  }
  async read<T>(key: string): Promise<T | undefined> {
    const bytes = await this.readBytes(key);
    return bytes ? parse<T>(bytes) : undefined;
  }
  /** The keys under `prefix`, which names one kind of record, such as `share/`. */
  async keys(prefix: string) {
    if (!/^[a-z]+\/$/.test(prefix)) throw new Error('Invalid storage prefix.');
    const full = `${this.chainId}/${prefix}`;
    const keys = await run<IDBValidKey[]>(RECORDS, 'readonly', (store) => store.getAllKeys(range(full)));
    return (keys as string[]).map((key) => key.slice(this.chainId.length + 1));
  }
  /** Write records in one transaction. `limit` refuses a write that would take the Garden past its share. */
  async writeMany(records: { key: string; value?: unknown; bytes?: Uint8Array }[], remove: string[] = [], limit = false) {
    const names = records.map((record) => this.name(record.key));
    const removed = remove.map((key) => this.name(key));
    return this.mutate(async () => {
      const sealed = await Promise.all(records.map(async (record, index) => ({ key: names[index], value: await seal(this.storageKey, names[index], record.bytes ?? json(record.value)) })));
      const before = await this.usage();
      const previous = await getMany([...new Set([...names, ...removed])]);
      const freed = previous.reduce((sum, record) => sum + (record ? record.key.length + record.value.length : 0), 0);
      const after = before - freed + sealed.reduce((sum, record) => sum + record.key.length + record.value.length, 0);
      if (limit && after > before && after > await this.quota()) throw new GardenStorageError('This Garden has used its share of this device. New uploads are refused until space is freed.');
      await run(RECORDS, 'readwrite', (store) => { for (const name of removed) store.delete(name); for (const record of sealed) store.put(record); });
      this.used = after;
    });
  }
  write(key: string, value: unknown) { return this.writeMany([{ key, value }]); }
  writeBytes(key: string, bytes: Uint8Array, limit = false) { return this.writeMany([{ key, bytes }], [], limit); }
  remove(keys: string[]) { return keys.length ? this.writeMany([], keys) : Promise.resolve(); }

  async garden() { return this.read<GardenRecord>('garden'); }
  saveGarden(record: GardenRecord) { return this.write('garden', record); }
  async commits() {
    const out: Commit[] = [];
    for (const key of (await this.keys('commit/')).sort()) { const commit = await this.read<Commit>(key); if (commit) out.push(commit); }
    return out;
  }
  async snapshot() { return this.read<{ state: State }>('state'); }
  async pool() { return (await this.read<SignedTx[]>('pool')) || []; }

  /**
   * End this Garden on this device: delete every record and then the keys.
   * Deleting the keys last means a record that survived a crash between the
   * two steps can never be opened again.
   */
  async destroy() {
    await this.writes;
    await run(RECORDS, 'readwrite', (store) => { store.delete(range(this.chainId + '/')); });
    await run(KEYS, 'readwrite', (store) => { store.delete('binding'); });
    this.used = 0;
  }
}

/**
 * Remove every Garden record this device holds whose keys are gone: what a
 * Garden that ended while the device was closed, or a crash, left behind.
 */
export async function sweepOrphans() {
  const binding = await readKey<Binding>('binding');
  const keys = await run<IDBValidKey[]>(RECORDS, 'readonly', (store) => store.getAllKeys());
  const stray = (keys as string[]).filter((key) => !binding || !key.startsWith(binding.chainId + '/'));
  if (stray.length) await run(RECORDS, 'readwrite', (store) => { for (const key of stray) store.delete(key); });
  return stray.length;
}
/** Every byte any Garden keeps in this browser, for the tests and the cleanup check. */
export async function storedRecordCount() {
  const keys = await run<IDBValidKey[]>(RECORDS, 'readonly', (store) => store.getAllKeys());
  const binding = await readKey<Binding>('binding');
  return { records: keys.length, bound: Boolean(binding) };
}

/** Pack held symbols: per segment its index, its committed leaves, and the symbols. */
export function packShares(segments: { index: number; leaves: Uint8Array[]; symbols: Map<number, Uint8Array> }[]) {
  const parts: Uint8Array[] = [u32(segments.length)];
  for (const segment of segments) {
    parts.push(u32(segment.index), Uint8Array.of(segment.leaves.length), ...segment.leaves, Uint8Array.of(segment.symbols.size));
    for (const [esi, data] of [...segment.symbols].sort((a, b) => a[0] - b[0])) parts.push(Uint8Array.of(esi), data);
  }
  return concat(...parts);
}
export function unpackShares(bytes: Uint8Array, symbolSize: number) {
  const reader = new Reader(bytes);
  const total = reader.u32();
  if (total > 1 << 16) throw new Error('too many segments');
  const segments: { index: number; leaves: Uint8Array[]; symbols: Map<number, Uint8Array> }[] = [];
  for (let i = 0; i < total; i++) {
    const index = reader.u32();
    const leafCount = reader.u8();
    const leaves = Array.from({ length: leafCount }, () => reader.take(32).slice());
    const symbolCount = reader.u8();
    const symbols = new Map<number, Uint8Array>();
    for (let j = 0; j < symbolCount; j++) { const esi = reader.u8(); symbols.set(esi, reader.take(symbolSize).slice()); }
    segments.push({ index, leaves, symbols });
  }
  reader.end();
  return segments;
}
