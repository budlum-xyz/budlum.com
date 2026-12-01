import type { CipherBox } from './types.ts';

const encoder = new TextEncoder();
const signatureDomain = 'BUDLUM_GARDEN_WEB_V1\u0000';
export const toBuffer = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;
export function randomBytes(length: number) { return crypto.getRandomValues(new Uint8Array(length)); }
export function randomId() { return [...randomBytes(16)].map((value) => value.toString(16).padStart(2, '0')).join(''); }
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
export function canonical(value: unknown): string {
  const ordered = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(ordered);
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, entry]) => [key, ordered(entry)]));
    return item;
  };
  return JSON.stringify(ordered(value));
}
export async function hash(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toBuffer(bytes));
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}
export async function objectId(value: unknown) { return hash(encoder.encode(canonical(value))); }
export async function sign(value: unknown, key: CryptoKey): Promise<string> {
  return encode64(new Uint8Array(await crypto.subtle.sign('Ed25519', key, toBuffer(encoder.encode(signatureDomain + canonical(value))))));
}
const publicKeys = new Map<string, CryptoKey>();
export async function verify(value: unknown, signature: string, publicKey: string): Promise<boolean> {
  try {
    const bytes = decode64(publicKey, 32);
    const signatureBytes = decode64(signature, 64);
    if (bytes.length !== 32 || signatureBytes.length !== 64) return false;
    let key = publicKeys.get(publicKey);
    if (!key) {
      key = await crypto.subtle.importKey('raw', toBuffer(bytes), 'Ed25519', false, ['verify']);
      if (publicKeys.size >= 128) publicKeys.delete(publicKeys.keys().next().value!);
      publicKeys.set(publicKey, key);
    }
    return await crypto.subtle.verify('Ed25519', key, toBuffer(signatureBytes), toBuffer(encoder.encode(signatureDomain + canonical(value))));
  } catch { return false; }
}
export function withoutSignature<T extends { signature: string }>(value: T): Omit<T, 'signature'> {
  const { signature: _signature, ...body } = value;
  return body;
}
export async function importRoomKey(secret: string) {
  const bytes = decode64(secret, 32);
  if (bytes.length !== 32) throw new Error('Invalid invitation key.');
  return crypto.subtle.importKey('raw', toBuffer(bytes), 'AES-GCM', false, ['encrypt', 'decrypt']);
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
  return typeof window !== 'undefined' && window.isSecureContext && Boolean(window.crypto?.subtle) && typeof indexedDB !== 'undefined' && Boolean(navigator.locks) && typeof RTCPeerConnection === 'function' && typeof createImageBitmap === 'function';
}
