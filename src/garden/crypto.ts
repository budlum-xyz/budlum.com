import type { CipherBox } from './types.ts';

const encoder = new TextEncoder();
/** Every Garden Web signature carries this prefix and a per-purpose tag, so a
 * signature made for one purpose never verifies for another. */
const signatureDomain = 'BUDLUM_GARDEN_WEB_V2\u0000';
/** Every Garden Web digest carries this prefix and a per-purpose tag. */
const digestDomain = 'BDLM_GARDEN_WEB_V2\u0000';

export const toBuffer = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;
export function randomBytes(length: number) { return crypto.getRandomValues(new Uint8Array(length)); }
export function toHex(bytes: Uint8Array) { return [...bytes].map((value) => value.toString(16).padStart(2, '0')).join(''); }
export function fromHex(value: string) {
  if (!/^(?:[a-f0-9]{2})*$/.test(value)) throw new Error('Invalid hex data.');
  return Uint8Array.from(value.match(/../g) || [], (pair) => parseInt(pair, 16));
}
export function randomId() { return toHex(randomBytes(16)); }
export function encode64(bytes: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function decode64(value: string, maximum = 12 * 1024 * 1024): Uint8Array {
  if (value.length > maximum * 1.4 || !/^[A-Za-z0-9_-]*$/.test(value)) throw new Error('Invalid encoded data.');
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  if (binary.length > maximum) throw new Error('Data is too large.');
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
/** JSON with sorted object keys: the one byte form every node hashes and signs. */
export function canonical(value: unknown): string {
  const ordered = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(ordered);
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).filter(([, entry]) => entry !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, entry]) => [key, ordered(entry)]));
    if (typeof item === 'number' && !Number.isSafeInteger(item)) throw new Error('Only safe integers can be hashed.');
    return item;
  };
  return JSON.stringify(ordered(value));
}
export async function hash(bytes: Uint8Array): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', toBuffer(bytes))));
}
/** Domain-tagged SHA-256 of a canonical value, as lowercase hex. */
export async function digest(tag: string, value: unknown): Promise<string> {
  return hash(encoder.encode(digestDomain + tag + '\u0000' + canonical(value)));
}
export async function objectId(value: unknown) { return hash(encoder.encode(canonical(value))); }

function message(tag: string, value: unknown) { return encoder.encode(signatureDomain + tag + '\u0000' + canonical(value)); }
export async function sign(value: unknown, key: CryptoKey, tag = 'record'): Promise<string> {
  return encode64(new Uint8Array(await crypto.subtle.sign('Ed25519', key, toBuffer(message(tag, value)))));
}
const publicKeys = new Map<string, CryptoKey>();
const verified = new Map<string, boolean>();
async function importPublic(publicKey: string) {
  let key = publicKeys.get(publicKey);
  if (!key) {
    const bytes = decode64(publicKey, 32);
    if (bytes.length !== 32) throw new Error('Invalid public key.');
    key = await crypto.subtle.importKey('raw', toBuffer(bytes), 'Ed25519', false, ['verify']);
    if (publicKeys.size >= 512) publicKeys.delete(publicKeys.keys().next().value!);
    publicKeys.set(publicKey, key);
  }
  return key;
}
/** Verify an Ed25519 signature. Results are remembered, because the same vote
 * or transaction is checked when it arrives and again inside its block. */
export async function verify(value: unknown, signature: string, publicKey: string, tag = 'record'): Promise<boolean> {
  try {
    if (!/^[A-Za-z0-9_-]{86}$/.test(signature) || !/^[A-Za-z0-9_-]{43}$/.test(publicKey)) return false;
    const bytes = message(tag, value);
    const cacheKey = publicKey + signature + await hash(bytes);
    const cached = verified.get(cacheKey);
    if (cached !== undefined) return cached;
    const result = await crypto.subtle.verify('Ed25519', await importPublic(publicKey), toBuffer(decode64(signature, 64)), toBuffer(bytes));
    if (verified.size >= 8192) verified.delete(verified.keys().next().value!);
    verified.set(cacheKey, result);
    return result;
  } catch { return false; }
}
export function withoutSignature<T extends { signature: string }>(value: T): Omit<T, 'signature'> {
  const { signature: _signature, ...body } = value;
  return body;
}

const PKCS8_ED25519 = fromHex('302e020100300506032b657004220420');
/** An Ed25519 key pair from a 32-byte seed. The invite key of a Garden is
 * derived this way from the invite token, so every holder of the token can
 * sign with it and the genesis names only its public half. */
export async function keyPairFromSeed(seed: Uint8Array) {
  if (seed.length !== 32) throw new Error('Invalid key seed.');
  const pkcs8 = new Uint8Array(PKCS8_ED25519.length + 32);
  pkcs8.set(PKCS8_ED25519); pkcs8.set(seed, PKCS8_ED25519.length);
  const exportable = await crypto.subtle.importKey('pkcs8', toBuffer(pkcs8), 'Ed25519', true, ['sign']);
  const jwk = await crypto.subtle.exportKey('jwk', exportable);
  const privateKey = await crypto.subtle.importKey('pkcs8', toBuffer(pkcs8), 'Ed25519', false, ['sign']);
  pkcs8.fill(0);
  if (!jwk.x || !/^[A-Za-z0-9_-]{43}$/.test(jwk.x)) throw new Error('Invalid key seed.');
  return { publicKey: jwk.x, privateKey };
}

export async function passwordKey(password: string, salt: string, iterations = 600000) {
  const material = await crypto.subtle.importKey('raw', toBuffer(encoder.encode(password.normalize('NFKC'))), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: toBuffer(decode64(salt, 16)), iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function seal(value: unknown, key: CryptoKey, context: string): Promise<CipherBox> {
  const iv = randomBytes(12);
  const bytes = encoder.encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toBuffer(iv), additionalData: toBuffer(encoder.encode(context)) }, key, toBuffer(bytes));
  return { v: 1, iv: encode64(iv), data: encode64(new Uint8Array(encrypted)) };
}
export async function unseal(box: CipherBox, key: CryptoKey, context: string, maximum = 12 * 1024 * 1024): Promise<unknown> {
  if (!box || box.v !== 1 || typeof box.iv !== 'string' || typeof box.data !== 'string') throw new Error('Invalid encrypted data.');
  const iv = decode64(box.iv, 12);
  if (iv.length !== 12) throw new Error('Invalid encrypted data.');
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(iv), additionalData: toBuffer(encoder.encode(context)) }, key, toBuffer(decode64(box.data, maximum)));
  return JSON.parse(new TextDecoder().decode(decrypted));
}
export function secureBrowserAvailable() {
  return typeof window !== 'undefined' && window.isSecureContext && Boolean(window.crypto?.subtle) && typeof indexedDB !== 'undefined' && Boolean(navigator.locks) && typeof RTCPeerConnection === 'function' && typeof WebSocket === 'function' && typeof createImageBitmap === 'function';
}
