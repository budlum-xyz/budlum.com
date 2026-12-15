/**
 * Large Garden values on the web (symbols, staging copies, snapshots): kept
 * in the Origin Private File System as sealed records of at most 1 MiB, each
 * AES-GCM sealed with the Garden's storage key and bound to its name and
 * record index. Where OPFS is missing, the same sealed records live in
 * IndexedDB (src/garden/host/store.ts). Values have no size ceiling: a value
 * is as many records as it needs.
 */
export const RECORD_BYTES = 1024 * 1024;
const encoder = new TextEncoder();

/** A file name for a store key that reveals nothing about it. */
async function fileName(key: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(`BDLM_GARDEN_STORE_KEY_V4/${key}`)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export class LargeValues {
  private readonly dir: FileSystemDirectoryHandle;
  private readonly sealing: CryptoKey;
  private constructor(dir: FileSystemDirectoryHandle, sealing: CryptoKey) { this.dir = dir; this.sealing = sealing; }

  static async open(chainId: string, sealing: CryptoKey) {
    const root = await navigator.storage.getDirectory();
    const garden = await root.getDirectoryHandle('garden-v4', { create: true });
    return new LargeValues(await garden.getDirectoryHandle(chainId, { create: true }), sealing);
  }

  /** Write a value as sealed 1 MiB records; the file is replaced only once fully written. */
  async put(key: string, value: Uint8Array) {
    const name = await fileName(key);
    const temp = await this.dir.getFileHandle(`${name}.tmp`, { create: true });
    const writable = await temp.createWritable();
    for (let index = 0, at = 0; at < value.length || index === 0; index++, at += RECORD_BYTES) {
      const chunk = value.subarray(at, at + RECORD_BYTES);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(`${key}#${index}`) }, this.sealing, chunk));
      const header = new Uint8Array(4);
      new DataView(header.buffer).setUint32(0, sealed.length, true);
      await writable.write(header);
      await writable.write(iv);
      await writable.write(sealed);
      if (at + RECORD_BYTES >= value.length) break;
    }
    await writable.close();
    await (temp as unknown as { move(name: string): Promise<void> }).move(name);
  }

  /** Read and open a value, or null when there is none. */
  async get(key: string): Promise<Uint8Array | null> {
    let file: File;
    try { file = await (await this.dir.getFileHandle(await fileName(key))).getFile(); } catch { return null; }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const parts: Uint8Array[] = [];
    for (let at = 0, index = 0; at < bytes.length; index++) {
      if (at + 16 > bytes.length) throw new Error(`The large value ${key} is damaged.`);
      const length = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0, true);
      const iv = bytes.slice(at + 4, at + 16);
      const sealed = bytes.slice(at + 16, at + 16 + length);
      if (sealed.length !== length) throw new Error(`The large value ${key} is damaged.`);
      parts.push(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(`${key}#${index}`) }, this.sealing, sealed)));
      at += 16 + length;
    }
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
  }

  async delete(key: string) { await this.dir.removeEntry(await fileName(key)).catch(() => undefined); }
  /** Remove everything of this Garden. */
  async wipe() { for await (const name of (this.dir as unknown as { keys(): AsyncIterable<string> }).keys()) await this.dir.removeEntry(name).catch(() => undefined); }
}
