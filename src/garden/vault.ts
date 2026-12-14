import { z } from 'zod';
import { validateBackupContents, gardenRecordSchema } from './backup.ts';
import { decode64, encode64, hash, passwordKey, randomBytes, seal, sign, toBuffer, unseal, verify } from './crypto.ts';
import type { Commit, SignedTx, State } from './chain.ts';
import type { CipherBox, GardenRecord, Profile } from './types.ts';
import { MAX_LOCAL_BYTES } from './types.ts';

/** Saved profile names: what earlier versions accepted stays readable. */
const savedNameSchema = z.string().trim().min(1).max(32).refine((value) => !/[\u0000-\u001f\u007f]/.test(value));
/** New names are what a Garden validator record accepts: 32 bytes of plain text. */
export const nameSchema = z.string().trim().min(1).max(32).refine((value) => new TextEncoder().encode(value).length <= 32 && !/[\u0000-\u001f\u007f-\u009f/\\]/.test(value) && value !== '.' && value !== '..', 'Use a name of up to 32 bytes without control characters or slashes.');
/** Record keys a vault holds. The first group is the earlier Garden Web
 * edition: kept, unlocked and backed up, but no longer opened. */
export const RECORD_KEY = /^(@profile|room:[a-f0-9]{32}|members:[a-f0-9]{32}|entry:[a-f0-9]{32}:[a-f0-9]{64}|asset:[a-f0-9]{32}:[a-f0-9]{64}|garden:4741[a-f0-9]{12}|state:4741[a-f0-9]{12}|pool:4741[a-f0-9]{12}|commit:4741[a-f0-9]{12}:\d{10}|object:4741[a-f0-9]{12}:[a-f0-9]{64})$/;
const LEGACY = /^(room|members|entry|asset):/;
export const commitKey = (chainId: string, height: number) => `commit:${chainId}:${String(height).padStart(10, '0')}`;

const DATABASE = 'budlum-garden-web';
const STORE = 'records';
type VaultMeta = { version: 1; profile: Profile; salt: string; iterations: number; identity: CipherBox };
type Stored = { key: string; value: unknown };
const metaSchema = z.object({
  version: z.literal(1), iterations: z.literal(600000), salt: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  profile: z.object({ id: z.string().regex(/^[a-f0-9]{64}$/), publicKey: z.string().regex(/^[A-Za-z0-9_-]{43}$/), name: savedNameSchema }).strict(),
  identity: z.object({ v: z.literal(1), iv: z.string().regex(/^[A-Za-z0-9_-]{16}$/), data: z.string().max(4096) }).strict(),
}).strict();
export class GardenStorageError extends Error {}
let connection: Promise<IDBDatabase> | null = null;
function database() {
  if (!connection) connection = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'key' }); };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); connection = null; };
      resolve(request.result);
    };
    request.onerror = () => { connection = null; reject(new GardenStorageError('Private storage is unavailable in this browser.')); };
  });
  return connection;
}
async function getRaw(key: string) {
  const db = await database();
  return new Promise<unknown>((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(key);
    request.onsuccess = () => resolve((request.result as Stored | undefined)?.value);
    request.onerror = () => reject(new GardenStorageError('Saved data could not be read.'));
  });
}
async function rawEntries(prefix = ''): Promise<Stored[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const range = prefix ? IDBKeyRange.bound(prefix, prefix + '\uffff') : undefined;
    const request = db.transaction(STORE).objectStore(STORE).getAll(range);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new GardenStorageError('Saved data could not be read.'));
  });
}
async function rawKeys(prefix = ''): Promise<string[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const range = prefix ? IDBKeyRange.bound(prefix, prefix + '\uffff') : undefined;
    const request = db.transaction(STORE).objectStore(STORE).getAllKeys(range);
    request.onsuccess = () => resolve(request.result as string[]);
    request.onerror = () => reject(new GardenStorageError('Saved data could not be read.'));
  });
}
async function rawSize(): Promise<number> {
  const db = await database();
  return new Promise((resolve, reject) => {
    let total = 0;
    const request = db.transaction(STORE).objectStore(STORE).openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { resolve(total); return; }
      total += JSON.stringify(cursor.value).length;
      cursor.continue();
    };
    request.onerror = () => reject(new GardenStorageError('Saved data could not be read.'));
  });
}
async function putRaw(records: Stored[], remove: string[] = [], insertOnly = false) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    for (const key of remove) store.delete(key);
    for (const record of records) {
      if (insertOnly) store.add(record);
      else store.put(record);
    }
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(new GardenStorageError('There is not enough storage to save this change.'));
    transaction.onabort = () => reject(new GardenStorageError('The change could not be saved.'));
  });
}
function validName(value: unknown): value is string { return typeof value === 'string' && nameSchema.safeParse(value).success; }
function validateMeta(value: unknown): VaultMeta {
  const parsed = metaSchema.safeParse(value);
  if (!parsed.success) throw new Error('The saved profile is invalid.');
  return parsed.data;
}
async function unlockMeta(value: unknown, password: string) {
  const meta = validateMeta(value);
  if (password.length > 1024) throw new Error('The passphrase is too long.');
  if (await hash(decode64(meta.profile.publicKey, 32)) !== meta.profile.id) throw new Error('The saved profile is invalid.');
  const storageKey = await passwordKey(password, meta.salt, meta.iterations);
  const identity = await unseal(meta.identity, storageKey, 'garden-web:identity:' + meta.profile.id) as { publicKey: string; privateKey: string };
  if (!identity || identity.publicKey !== meta.profile.publicKey || typeof identity.privateKey !== 'string') throw new Error('Invalid identity.');
  const bytes = decode64(identity.privateKey, 512);
  const privateKey = await crypto.subtle.importKey('pkcs8', toBuffer(bytes), 'Ed25519', false, ['sign']);
  bytes.fill(0);
  const challenge = { unlock: encode64(randomBytes(16)) };
  if (!await verify(challenge, await sign(challenge, privateKey), meta.profile.publicKey)) throw new Error('Invalid identity.');
  return { meta, storageKey, privateKey };
}
export async function savedProfile(): Promise<Profile | null> {
  const meta = await getRaw('@profile');
  return meta ? validateMeta(meta).profile : null;
}
export async function deleteSavedData() {
  if (connection) (await connection).close();
  connection = null;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(new Error('Garden data could not be removed.'));
    request.onblocked = () => reject(new Error('Close other Garden tabs before removing data.'));
  });
}

export class GardenVault {
  profile: Profile;
  readonly privateKey: CryptoKey;
  private readonly storageKey: CryptoKey;
  private sizeCache: number | null = null;
  private writes: Promise<void> = Promise.resolve();
  private constructor(profile: Profile, storageKey: CryptoKey, privateKey: CryptoKey) {
    this.profile = profile; this.storageKey = storageKey; this.privateKey = privateKey;
  }
  private mutate<T>(operation: () => Promise<T>): Promise<T> {
    const task = this.writes.then(operation);
    this.writes = task.then(() => {}, () => {});
    return task;
  }
  static async create(name: string, password: string) {
    if (!validName(name.trim())) throw new Error('Choose a display name of up to 32 characters, without slashes.');
    if (await savedProfile()) throw new Error('This browser already has a Garden profile. Unlock it instead.');
    if (password.length < 10 || password.length > 1024) throw new Error('Use a passphrase with at least 10 characters.');
    const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']) as CryptoKeyPair;
    const publicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
    const privateBytes = new Uint8Array(await crypto.subtle.exportKey('pkcs8', keys.privateKey));
    const profile = { id: await hash(publicBytes), name: name.trim(), publicKey: encode64(publicBytes) };
    const salt = encode64(randomBytes(16));
    const storageKey = await passwordKey(password, salt);
    const identity = await seal({ publicKey: profile.publicKey, privateKey: encode64(privateBytes) }, storageKey, 'garden-web:identity:' + profile.id);
    const privateKey = await crypto.subtle.importKey('pkcs8', toBuffer(privateBytes), 'Ed25519', false, ['sign']);
    privateBytes.fill(0);
    const meta: VaultMeta = { version: 1, profile, salt, iterations: 600000, identity };
    await putRaw([{ key: '@profile', value: meta }], [], true);
    return new GardenVault(profile, storageKey, privateKey);
  }
  static async unlock(password: string) {
    const meta = await getRaw('@profile');
    if (!meta) throw new Error('This browser has no saved Garden profile.');
    try {
      const values = await unlockMeta(meta, password);
      return new GardenVault(values.meta.profile, values.storageKey, values.privateKey);
    } catch { throw new Error('Could not unlock Garden. Check your passphrase.'); }
  }
  async read<T>(key: string): Promise<T | undefined> {
    const box = await getRaw(key) as CipherBox | undefined;
    return box ? await unseal(box, this.storageKey, 'garden-web:record:' + key) as T : undefined;
  }
  async write(key: string, value: unknown) { await this.writeMany([{ key, value }]); }
  async writeMany(records: Stored[]) {
    if (records.some((record) => record.key === '@profile' || !RECORD_KEY.test(record.key)) || new Set(records.map((record) => record.key)).size !== records.length) throw new Error('Invalid storage update.');
    return this.mutate(async () => {
      const encrypted = await Promise.all(records.map(async ({ key, value }) => ({ key, value: await seal(value, this.storageKey, 'garden-web:record:' + key) })));
      let size = await this.usage();
      for (const record of encrypted) {
        const previous = await getRaw(record.key);
        if (previous !== undefined) size -= JSON.stringify({ key: record.key, value: previous }).length;
        size += JSON.stringify(record).length;
      }
      if (size > MAX_LOCAL_BYTES) throw new GardenStorageError('Storage is full. Export a backup or remove an unused Garden.');
      await putRaw(encrypted); this.sizeCache = size;
    });
  }
  async list<T>(prefix: string): Promise<T[]> {
    return Promise.all((await rawEntries(prefix)).map(async (record) => await unseal(record.value as CipherBox, this.storageKey, 'garden-web:record:' + record.key) as T));
  }
  async gardens() { return (await this.list<GardenRecord>('garden:')).map((record) => gardenRecordSchema.parse(record) as GardenRecord).sort((a, b) => b.updatedAt - a.updatedAt); }
  async saveGarden(record: GardenRecord) { await this.write('garden:' + record.chainId, record); }
  async commits(chainId: string) {
    const commits = await this.list<Commit>('commit:' + chainId + ':');
    return commits.sort((a, b) => a.block.header.height - b.block.header.height);
  }
  async snapshot(chainId: string) { return this.read<{ state: State }>('state:' + chainId); }
  async pool(chainId: string) { return (await this.read<SignedTx[]>('pool:' + chainId)) || []; }
  async hasObject(chainId: string, contentId: string) { return Boolean(await getRaw(`object:${chainId}:${contentId}`)); }
  async objectKeys(chainId: string) {
    return (await rawKeys('object:' + chainId + ':')).map((key) => key.slice(`object:${chainId}:`.length));
  }
  async object(chainId: string, contentId: string) {
    const value = await this.read<{ bytes: string }>(`object:${chainId}:${contentId}`);
    return value ? decode64(value.bytes, 16 * 1024 * 1024) : null;
  }
  async saveObject(chainId: string, contentId: string, bytes: Uint8Array) {
    if (await this.hasObject(chainId, contentId)) return;
    await this.write(`object:${chainId}:${contentId}`, { bytes: encode64(bytes) });
  }
  async removeObject(chainId: string, contentId: string) {
    return this.mutate(async () => { await putRaw([], [`object:${chainId}:${contentId}`]); this.sizeCache = null; });
  }
  async legacyCount() { return (await rawKeys()).filter((key) => key.startsWith('room:')).length; }
  async removeLegacy() {
    return this.mutate(async () => { await putRaw([], (await rawKeys()).filter((key) => LEGACY.test(key))); this.sizeCache = null; });
  }
  async usage() {
    if (this.sizeCache === null) this.sizeCache = await rawSize();
    return this.sizeCache;
  }
  async removeGarden(chainId: string) {
    return this.mutate(async () => {
      const keys = (await rawKeys()).filter((key) => key === 'garden:' + chainId || key === 'state:' + chainId || key === 'pool:' + chainId || key.startsWith('commit:' + chainId + ':') || key.startsWith('object:' + chainId + ':'));
      await putRaw([], keys); this.sizeCache = null;
    });
  }
  async renameProfile(name: string) {
    if (!validName(name.trim())) throw new Error('Choose a display name of up to 32 characters, without slashes.');
    return this.mutate(async () => {
      const meta = validateMeta(await getRaw('@profile'));
      const profile = { ...this.profile, name: name.trim() };
      await putRaw([{ key: '@profile', value: { ...meta, profile } }]);
      this.profile = profile; this.sizeCache = null;
    });
  }
  async exportBackup() {
    await this.writes;
    return new Blob([JSON.stringify({ format: 'budlum-garden-backup', version: 1, createdAt: Date.now(), records: await rawEntries() })], { type: 'application/json' });
  }
  static async restore(file: File, password: string) {
    if (await savedProfile()) throw new Error('Restore a backup in a browser without an existing Garden profile.');
    if (file.size > MAX_LOCAL_BYTES * 1.5) throw new Error('This backup is too large.');
    let backup: { records: Stored[] };
    try {
      backup = z.object({ format: z.literal('budlum-garden-backup'), version: z.literal(1), createdAt: z.number().int().nonnegative(), records: z.array(z.object({ key: z.string().max(180), value: z.unknown() }).strict()).max(200000) }).strict().parse(JSON.parse(await file.text()));
    } catch { throw new Error('Choose a valid Garden backup file.'); }
    if (JSON.stringify(backup.records).length > MAX_LOCAL_BYTES + 100000) throw new Error('This backup is too large.');
    const profileRecord = backup.records.find((record) => record.key === '@profile');
    if (!profileRecord) throw new Error('The backup profile is missing.');
    let values;
    try { values = await unlockMeta(profileRecord.value, password); }
    catch { throw new Error('The backup could not be unlocked. Check its passphrase.'); }
    const decoded = new Map<string, unknown>();
    for (const record of backup.records) {
      if (decoded.has(record.key) || !RECORD_KEY.test(record.key)) throw new Error('The backup contains an invalid record.');
      decoded.set(record.key, record.key === '@profile' ? values.meta : await unseal(record.value as CipherBox, values.storageKey, 'garden-web:record:' + record.key));
    }
    try { await validateBackupContents(decoded, values.meta.profile); }
    catch { throw new Error('The backup contains content that could not be verified. No data was restored.'); }
    await putRaw(backup.records, [], true);
    return new GardenVault(values.meta.profile, values.storageKey, values.privateKey);
  }
}
