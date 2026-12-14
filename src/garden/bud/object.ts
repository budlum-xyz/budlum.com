/**
 * BOF-1 objects of the Garden profile: compression, sealing and the
 * canonical binary layout.
 *
 * Content becomes an object in this order, as in B.U.D.:
 *
 * 1. The plaintext is compressed (codec 1, deflate) when that makes it
 *    smaller; otherwise it is kept raw (codec 0). Compression runs before
 *    encryption so the ratio does not leak after sealing.
 * 2. The inner frame `varint(len) || varint(codec) || varint(stored_len) ||
 *    stored` is zero padded to its Padme length, so the sealed size leaks
 *    only `O(log log L)` bits.
 * 3. The padded frame is sealed in 64 KiB chunks with AES-GCM. Every object
 *    draws a 32-byte random salt; its keys come from the Garden content key
 *    and that salt. A chunk's nonce binds its index and whether it is the
 *    last one, so a dropped or reordered chunk fails.
 * 4. The object header says `sealed` and writes `content_len = 0`; its
 *    content digest is keyed (HMAC), so the same file sealed twice shares no
 *    value with itself.
 *
 * Layout (integers are minimal LEB128):
 *
 * | field | bytes |
 * |---|---|
 * | magic `BD` | 2 |
 * | version `1` | 1 |
 * | flags (bit 0 sealed) | 1 |
 * | profile | varint |
 * | codec | varint |
 * | dictionary (0) | varint |
 * | content_len (0 when sealed) | varint |
 * | content_digest | 32 |
 * | payload_len | varint |
 * | payload | payload_len |
 */
import { buffer, concat, equal, Reader, utf8, u32, varint } from './bytes.ts';
import { count } from './parts.ts';

export const MAGIC = Uint8Array.of(0x42, 0x44);
export const VERSION = 1;
export const FLAG_SEALED = 1;
/** The Garden profile id: `G0`, 1024-byte symbols, at most 32 per segment. */
export const PROFILE_G0 = 71;
export const CODEC_RAW = 0;
export const CODEC_DEFLATE = 1;
const SEAL_CHUNK = 64 * 1024;
const TAG_BYTES = 16;
const SALT_BYTES = 32;

export type ObjectHeader = { flags: number; profile: number; codec: number; contentLength: number; contentDigest: Uint8Array; payload: Uint8Array };

/** The Padme length of `length`: the next value with at most `log2(log2(L)) + 1` significant bits. */
export function padme(length: number) {
  if (length < 2) return Math.max(length, 1);
  const e = Math.floor(Math.log2(length));
  const s = Math.floor(Math.log2(e)) + 1;
  const lastBits = e - s;
  const mask = 2 ** lastBits - 1;
  return Math.ceil(length / (mask + 1)) * (mask + 1);
}

async function pump(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) { await reader.cancel(); throw new Error('decompressed data is longer than declared'); }
    chunks.push(value);
  }
  return concat(...chunks);
}
export async function deflate(bytes: Uint8Array) {
  return pump(new Blob([buffer(bytes)]).stream().pipeThrough(new CompressionStream('deflate-raw')), bytes.length * 2 + 1024);
}
/** Inflate at most `limit` bytes, for data whose length is not declared. */
export function inflateUpTo(bytes: Uint8Array, limit: number) {
  return pump(new Blob([buffer(bytes)]).stream().pipeThrough(new DecompressionStream('deflate-raw')), limit);
}
export async function inflate(bytes: Uint8Array, length: number) {
  const out = await pump(new Blob([buffer(bytes)]).stream().pipeThrough(new DecompressionStream('deflate-raw')), length);
  if (out.length !== length) throw new Error('decompressed length does not match');
  return out;
}

/** Compress when it pays: at least 1/16 smaller, else keep the bytes raw. */
export async function compress(plain: Uint8Array) {
  count('compression');
  if (plain.length >= 64) {
    const packed = await deflate(plain);
    if (packed.length + (plain.length >> 4) < plain.length) return { codec: CODEC_DEFLATE, stored: packed };
  }
  return { codec: CODEC_RAW, stored: plain };
}
export async function decompress(codec: number, stored: Uint8Array, length: number) {
  count('compression');
  if (codec === CODEC_RAW) { if (stored.length !== length) throw new Error('raw content length does not match'); return stored; }
  if (codec === CODEC_DEFLATE) return inflate(stored, length);
  throw new Error(`codec ${codec} is not part of the Garden profile`);
}

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: string, bytes: number) {
  const key = await crypto.subtle.importKey('raw', buffer(ikm), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: buffer(salt), info: buffer(utf8(info)) }, key, bytes * 8));
}
/** The key every member of one Garden derives from the invite secret. */
export async function gardenContentKey(token: Uint8Array, genesisHash: Uint8Array) {
  if (token.length !== 32 || genesisHash.length !== 32) throw new Error('the Garden content key needs a 32-byte secret and genesis hash');
  return hkdf(token, genesisHash, 'BDLM_GARDEN_CONTENT_KEY_V1', 32);
}
async function objectKeys(contentKey: Uint8Array, salt: Uint8Array) {
  if (salt.length !== SALT_BYTES || salt.every((value) => value === 0)) throw new Error('an all-zero or short salt is refused');
  const [aead, nonce, id] = await Promise.all([
    hkdf(contentKey, salt, 'BDLM_BUD_SEAL_KEY_V1', 32), hkdf(contentKey, salt, 'BDLM_BUD_SEAL_NONCE_V1', 7), hkdf(contentKey, salt, 'BDLM_BUD_SEAL_ID_V1', 32),
  ]);
  const aeadKey = await crypto.subtle.importKey('raw', buffer(aead), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const idKey = await crypto.subtle.importKey('raw', buffer(id), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  aead.fill(0); id.fill(0);
  return { aeadKey, noncePrefix: nonce, idKey };
}
const chunkNonce = (prefix: Uint8Array, index: number, last: boolean) => concat(prefix, u32(index), Uint8Array.of(last ? 1 : 0));
const AAD = utf8('BDLM_BUD_SEAL_AAD_V1');

function writeHeader(header: Omit<ObjectHeader, 'payload'>, payload: Uint8Array) {
  if (header.contentDigest.length !== 32) throw new Error('content digest must be 32 bytes');
  return concat(MAGIC, Uint8Array.of(VERSION, header.flags), varint(header.profile), varint(header.codec), varint(0), varint(header.contentLength), header.contentDigest, varint(payload.length), payload);
}
export function parseObject(bytes: Uint8Array): ObjectHeader {
  const reader = new Reader(bytes);
  if (!equal(reader.take(2), MAGIC)) throw new Error('not a BOF-1 object');
  const version = reader.u8();
  if (version !== VERSION) throw new Error(`BOF-1 version ${version} is not supported`);
  const flags = reader.u8();
  if (flags & ~FLAG_SEALED) throw new Error('unknown object flags');
  const profile = reader.varint(2);
  if (profile !== PROFILE_G0) throw new Error(`profile ${profile} is not the Garden profile`);
  const codec = reader.varint(2);
  if (codec !== CODEC_RAW && codec !== CODEC_DEFLATE) throw new Error(`codec ${codec} is not registered`);
  if (reader.varint(4) !== 0) throw new Error('dictionaries are not open in the Garden profile');
  const contentLength = reader.varint(9);
  if ((flags & FLAG_SEALED) && contentLength !== 0) throw new Error('a sealed object writes no content length');
  const contentDigest = reader.take(32).slice();
  const payload = reader.take(reader.varint(9)).slice();
  reader.end();
  return { flags, profile, codec, contentLength, contentDigest, payload };
}

/** Seal `plain` into a BOF-1 object under the Garden content key. */
export async function sealObject(plain: Uint8Array, contentKey: Uint8Array, salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))) {
  count('encryption');
  const { codec, stored } = await compress(plain);
  const frame = concat(varint(plain.length), varint(codec), varint(stored.length), stored);
  const padded = new Uint8Array(padme(frame.length));
  padded.set(frame);
  const keys = await objectKeys(contentKey, salt);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', keys.idKey, buffer(plain)));
  const aad = concat(AAD, digest);
  const chunks: Uint8Array[] = [salt];
  const total = Math.max(1, Math.ceil(padded.length / SEAL_CHUNK));
  for (let index = 0; index < total; index++) {
    const chunk = padded.subarray(index * SEAL_CHUNK, (index + 1) * SEAL_CHUNK);
    chunks.push(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buffer(chunkNonce(keys.noncePrefix, index, index === total - 1)), additionalData: buffer(aad) }, keys.aeadKey, buffer(chunk))));
  }
  return writeHeader({ flags: FLAG_SEALED, profile: PROFILE_G0, codec: 0, contentLength: 0, contentDigest: digest }, concat(...chunks));
}

/** Open a sealed object: every chunk authenticates and the keyed digest matches. */
export async function openObject(bytes: Uint8Array, contentKey: Uint8Array, maxPlain: number) {
  count('encryption');
  const header = parseObject(bytes);
  if (!(header.flags & FLAG_SEALED)) throw new Error('Garden content is always sealed');
  const reader = new Reader(header.payload);
  const salt = reader.take(SALT_BYTES);
  const keys = await objectKeys(contentKey, salt);
  const aad = concat(AAD, header.contentDigest);
  const sealed = reader.take(reader.remaining);
  const step = SEAL_CHUNK + TAG_BYTES;
  const total = Math.ceil(sealed.length / step);
  if (!total) throw new Error('the sealed object has no chunks');
  const parts: Uint8Array[] = [];
  for (let index = 0; index < total; index++) {
    const chunk = sealed.subarray(index * step, (index + 1) * step);
    if (chunk.length <= TAG_BYTES) throw new Error('a sealed chunk is truncated');
    try { parts.push(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buffer(chunkNonce(keys.noncePrefix, index, index === total - 1)), additionalData: buffer(aad) }, keys.aeadKey, buffer(chunk)))); }
    catch { throw new Error('the object does not open under this Garden key'); }
  }
  const padded = concat(...parts);
  const frame = new Reader(padded);
  const length = frame.varint(9);
  if (length > maxPlain) throw new Error('the object is larger than this Garden allows');
  const codec = frame.varint(2);
  const stored = frame.take(frame.varint(9));
  if (padded.subarray(frame.offset).some((value) => value !== 0) || padme(frame.offset) !== padded.length) throw new Error('the object padding is not canonical');
  const plain = await decompress(codec, stored, length);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', keys.idKey, buffer(plain)));
  if (!equal(digest, header.contentDigest)) throw new Error('the content digest does not match');
  return plain;
}
