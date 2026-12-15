/**
 * The web store of Garden v4: IndexedDB database `budlum-garden-v4`, one
 * object store of sealed records per Garden and one of keys. Every value is
 * sealed with the device's non-extractable AES-GCM key and bound to its name
 * as associated data, so a record moved to another name does not open. A
 * `StoreThen` of the core is one IndexedDB transaction: all of its
 * operations commit together or none does. Leaving deletes the records
 * first and the keys last, so an interrupted wipe never leaves readable data
 * without the means to finish it.
 */
import type { StoreOp } from '../core/core.ts';

export const DATABASE = 'budlum-garden-v4';
const RECORDS = 'records';
const KEYS = 'keys';
const STORAGE_KEY = 'storage';
const encoder = new TextEncoder();

export class GardenStoreError extends Error {}

function request<T>(req: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error ?? new GardenStoreError('A storage request failed.')); });
}
function done(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new GardenStoreError('A storage transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new GardenStoreError('A storage transaction was aborted.'));
  });
}
export function openDatabase(): Promise<IDBDatabase> {
  const open = indexedDB.open(DATABASE, 1);
  open.onupgradeneeded = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS);
    if (!db.objectStoreNames.contains(KEYS)) db.createObjectStore(KEYS);
  };
  return request(open);
}
/** The name a record is stored under: the Garden's chain id, then the core's key. */
const recordName = (chainId: string, key: string) => `${chainId}/${key}`;

export class GardenStore {
  private readonly db: IDBDatabase;
  private readonly chainId: string;
  private readonly sealing: CryptoKey;
  private constructor(db: IDBDatabase, chainId: string, sealing: CryptoKey) { this.db = db; this.chainId = chainId; this.sealing = sealing; }

  /** Open the store of one Garden, creating its storage key on first use. */
  static async open(chainId: string) {
    if (!/^[0-9a-f]{16}$/.test(chainId)) throw new GardenStoreError('A Garden chain id is 16 lowercase hex characters.');
    const db = await openDatabase();
    const name = `${chainId}/${STORAGE_KEY}`;
    const read = () => request(db.transaction(KEYS).objectStore(KEYS).get(name)) as Promise<CryptoKey | undefined>;
    let sealing = await read();
    if (!sealing) {
      // The key is generated outside any transaction (an await would end it), then added only if no other tab added one first.
      const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const tx = db.transaction(KEYS, 'readwrite');
      tx.objectStore(KEYS).add(fresh, name);
      await done(tx).catch(() => undefined);
      sealing = await read();
      if (!sealing) throw new GardenStoreError('This device could not keep a storage key for the Garden.');
    }
    return new GardenStore(db, chainId, sealing);
  }

  private async seal(name: string, value: Uint8Array) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(name) }, this.sealing, value));
    const out = new Uint8Array(12 + sealed.length);
    out.set(iv);
    out.set(sealed, 12);
    return out;
  }
  private async open(name: string, record: Uint8Array) {
    if (record.length < 28) throw new GardenStoreError(`The record ${name} is damaged.`);
    try {
      return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: record.slice(0, 12), additionalData: encoder.encode(name) }, this.sealing, record.slice(12)));
    } catch {
      throw new GardenStoreError(`The record ${name} does not open under its name: it was moved or damaged.`);
    }
  }

  /** The value of one key, or null. */
  async load(key: string): Promise<Uint8Array | null> {
    const name = recordName(this.chainId, key);
    const record = await request(this.db.transaction(RECORDS).objectStore(RECORDS).get(name)) as Uint8Array | undefined;
    return record ? this.open(name, record) : null;
  }

  /** Apply the operations of one `StoreThen` atomically: sealing happens first, then one transaction commits them all. */
  async apply(ops: StoreOp[]) {
    const sealed = await Promise.all(ops.map(async (op) => op.op === 'Put' ? { ...op, record: await this.seal(recordName(this.chainId, op.key), op.value) } : op));
    const tx = this.db.transaction(RECORDS, 'readwrite');
    const records = tx.objectStore(RECORDS);
    for (const op of sealed) {
      if (op.op === 'Put') records.put((op as { record: Uint8Array }).record, recordName(this.chainId, op.key));
      else if (op.op === 'Delete') records.delete(recordName(this.chainId, op.key));
      else {
        const from = recordName(this.chainId, op.prefix);
        records.delete(IDBKeyRange.bound(from, from + '￿', false, false));
      }
    }
    await done(tx);
  }

  /** Delete every record of this Garden, then its keys: keys go last. */
  async wipe() {
    const prefix = `${this.chainId}/`;
    const range = IDBKeyRange.bound(prefix, prefix + '￿', false, false);
    const records = this.db.transaction(RECORDS, 'readwrite');
    records.objectStore(RECORDS).delete(range);
    await done(records);
    const keys = this.db.transaction(KEYS, 'readwrite');
    keys.objectStore(KEYS).delete(range);
    await done(keys);
  }
}

/** Delete records whose Garden has no storage key any more (left over by an interrupted wipe). */
export async function sweepOrphans() {
  const db = await openDatabase();
  const keyNames = new Set((await request(db.transaction(KEYS).objectStore(KEYS).getAllKeys())).map(String).filter((name) => name.endsWith(`/${STORAGE_KEY}`)).map((name) => name.slice(0, name.indexOf('/'))));
  const names = (await request(db.transaction(RECORDS).objectStore(RECORDS).getAllKeys())).map(String);
  const orphans = names.filter((name) => !keyNames.has(name.slice(0, name.indexOf('/'))));
  if (!orphans.length) return 0;
  const tx = db.transaction(RECORDS, 'readwrite');
  for (const name of orphans) tx.objectStore(RECORDS).delete(name);
  await done(tx);
  return orphans.length;
}
