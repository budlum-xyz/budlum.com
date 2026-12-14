/** Byte helpers shared by the Garden B.U.D. profile. */

const encoder = new TextEncoder();

export const utf8 = (text: string) => encoder.encode(text);
export const buffer = (bytes: Uint8Array): ArrayBuffer => bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength && bytes.buffer instanceof ArrayBuffer ? bytes.buffer : new Uint8Array(bytes).buffer;

export function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}
export function equal(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
export function hex(bytes: Uint8Array) { return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join(''); }
export function unhex(value: string) {
  if (!/^(?:[a-f0-9]{2})*$/.test(value)) throw new Error('invalid hex');
  return Uint8Array.from(value.match(/../g) || [], (pair) => parseInt(pair, 16));
}

/** Unsigned LEB128, at most `maxBytes` long and below 2^53. */
export function varint(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('varint out of range');
  const out: number[] = [];
  let rest = value;
  do {
    let byte = rest % 128;
    rest = Math.floor(rest / 128);
    if (rest > 0) byte |= 0x80;
    out.push(byte);
  } while (rest > 0);
  return Uint8Array.from(out);
}
export class Reader {
  offset = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) { this.bytes = bytes; }
  get remaining() { return this.bytes.length - this.offset; }
  take(length: number) {
    if (!Number.isSafeInteger(length) || length < 0 || length > this.remaining) throw new Error('truncated data');
    const out = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return out;
  }
  u8() { return this.take(1)[0]; }
  u16() { const b = this.take(2); return (b[0] << 8) | b[1]; }
  u32() { const b = this.take(4); return ((b[0] << 24) >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3]; }
  u64() { const high = this.u32(), low = this.u32(); const value = high * 2 ** 32 + low; if (!Number.isSafeInteger(value)) throw new Error('integer out of range'); return value; }
  varint(maxBytes = 8) {
    let value = 0, scale = 1;
    for (let i = 0; i < maxBytes; i++) {
      const byte = this.u8();
      value += (byte & 0x7f) * scale;
      if (!Number.isSafeInteger(value)) throw new Error('varint out of range');
      if (!(byte & 0x80)) {
        // The shortest form only: a trailing zero group would give one value two encodings.
        if (i > 0 && byte === 0) throw new Error('varint is not minimal');
        return value;
      }
      scale *= 128;
    }
    throw new Error('varint too long');
  }
  end() { if (this.remaining) throw new Error('trailing data'); }
}
export function u16(value: number) { return Uint8Array.of((value >>> 8) & 255, value & 255); }
export function u32(value: number) { return Uint8Array.of((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255); }
export function u64(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('integer out of range');
  return concat(u32(Math.floor(value / 2 ** 32)), u32(value % 2 ** 32));
}

export async function sha256(bytes: Uint8Array) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', buffer(bytes)));
}
/** SHA-256 over a domain tag and the parts, each part length prefixed. */
export async function tagged(tag: string, ...parts: Uint8Array[]) {
  const pieces: Uint8Array[] = [utf8(tag), Uint8Array.of(0)];
  for (const part of parts) pieces.push(u32(part.length), part);
  return sha256(concat(...pieces));
}

/** Base64url without padding. */
export function b64(bytes: Uint8Array) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export function unb64(value: string, maximum = 64 * 1024 * 1024) {
  if (!/^[A-Za-z0-9_-]*$/.test(value) || value.length % 4 === 1 || value.length > Math.ceil(maximum * 4 / 3) + 4) throw new Error('invalid base64url');
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  if (binary.length > maximum) throw new Error('data is too large');
  const out = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  // Reject non-canonical forms: the text of an object is exactly one string.
  if (b64(out) !== value) throw new Error('base64url is not canonical');
  return out;
}
