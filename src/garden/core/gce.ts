/**
 * Garden canonical encoding (GCE, Garden Protocol v4 section 5.1), the host
 * side. The core in WebAssembly is the normative decoder; this module only
 * frames the inputs the host sends and reads the outputs it executes, with
 * the same rules: fixed-width little-endian integers, `u32` length prefixes
 * checked against their bound and the remaining input before anything is
 * allocated, `0`/`1` booleans and option tags, and no trailing bytes.
 */

export class GceError extends Error {}

/** Characters a GCE `Text` may not hold. */
const FORBIDDEN_TEXT = /[\u0000-\u001f\u007f-\u009f؜​-‏‪-‮⁠-⁩﻿]/;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export class Writer {
  private parts: Uint8Array[] = [];
  private length = 0;
  private push(bytes: Uint8Array) { this.parts.push(bytes); this.length += bytes.length; return this; }
  u8(value: number) { if (!Number.isInteger(value) || value < 0 || value > 0xff) throw new GceError(`u8 out of range: ${value}`); return this.push(Uint8Array.of(value)); }
  u16(value: number) { if (!Number.isInteger(value) || value < 0 || value > 0xffff) throw new GceError(`u16 out of range: ${value}`); const out = new Uint8Array(2); new DataView(out.buffer).setUint16(0, value, true); return this.push(out); }
  u32(value: number) { if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new GceError(`u32 out of range: ${value}`); const out = new Uint8Array(4); new DataView(out.buffer).setUint32(0, value, true); return this.push(out); }
  u64(value: bigint) { if (value < 0n || value > 0xffffffffffffffffn) throw new GceError(`u64 out of range: ${value}`); const out = new Uint8Array(8); new DataView(out.buffer).setBigUint64(0, value, true); return this.push(out); }
  bool(value: boolean) { return this.u8(value ? 1 : 0); }
  fixed(bytes: Uint8Array, size: number) { if (bytes.length !== size) throw new GceError(`expected ${size} bytes, got ${bytes.length}`); return this.push(bytes.slice()); }
  bytes(bytes: Uint8Array, max: number) { if (bytes.length > max) throw new GceError(`${bytes.length} bytes exceed the bound ${max}`); this.u32(bytes.length); return this.push(bytes.slice()); }
  text(value: string, max: number) { if (FORBIDDEN_TEXT.test(value)) throw new GceError('text holds a control or invisible character'); return this.bytes(encoder.encode(value), max); }
  option<T>(value: T | null | undefined, write: (writer: Writer, item: T) => void) { if (value === null || value === undefined) return this.u8(0); this.u8(1); write(this, value); return this; }
  vec<T>(items: readonly T[], max: number, write: (writer: Writer, item: T) => void) { if (items.length > max) throw new GceError(`${items.length} items exceed the bound ${max}`); this.u32(items.length); for (const item of items) write(this, item); return this; }
  finish() { const out = new Uint8Array(this.length); let at = 0; for (const part of this.parts) { out.set(part, at); at += part.length; } return out; }
}

export class Reader {
  private at = 0;
  private readonly view: DataView;
  private readonly input: Uint8Array;
  constructor(input: Uint8Array) { this.input = input; this.view = new DataView(input.buffer, input.byteOffset, input.byteLength); }
  private need(count: number) { if (count > this.input.length - this.at) throw new GceError(`needs ${count} bytes, ${this.input.length - this.at} remain`); }
  u8() { this.need(1); return this.input[this.at++]; }
  u16() { this.need(2); const value = this.view.getUint16(this.at, true); this.at += 2; return value; }
  u32() { this.need(4); const value = this.view.getUint32(this.at, true); this.at += 4; return value; }
  u64() { this.need(8); const value = this.view.getBigUint64(this.at, true); this.at += 8; return value; }
  bool() { const value = this.u8(); if (value > 1) throw new GceError(`bool byte ${value}`); return value === 1; }
  fixed(size: number) { this.need(size); const out = this.input.slice(this.at, this.at + size); this.at += size; return out; }
  bytes(max: number) { const length = this.u32(); if (length > max) throw new GceError(`length ${length} exceeds the bound ${max}`); return this.fixed(length); }
  text(max: number) {
    let value: string;
    try { value = decoder.decode(this.bytes(max)); } catch (cause) { if (cause instanceof GceError) throw cause; throw new GceError('text is not UTF-8'); }
    if (FORBIDDEN_TEXT.test(value)) throw new GceError('text holds a control or invisible character');
    return value;
  }
  option<T>(read: (reader: Reader) => T): T | null { const tag = this.u8(); if (tag > 1) throw new GceError(`option tag ${tag}`); return tag ? read(this) : null; }
  vec<T>(max: number, read: (reader: Reader) => T): T[] {
    const count = this.u32();
    if (count > max) throw new GceError(`count ${count} exceeds the bound ${max}`);
    // Every item takes at least one byte: refuse a count the input cannot hold before allocating.
    if (count > this.input.length - this.at) throw new GceError(`count ${count} exceeds the remaining input`);
    const out: T[] = [];
    for (let index = 0; index < count; index++) out.push(read(this));
    return out;
  }
  end() { if (this.at !== this.input.length) throw new GceError(`${this.input.length - this.at} trailing bytes`); }
}

export const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
export function fromHex(text: string) {
  if (!/^(?:[0-9a-f]{2})*$/.test(text)) throw new GceError('not lowercase hex');
  const out = new Uint8Array(text.length / 2);
  for (let index = 0; index < out.length; index++) out[index] = parseInt(text.slice(index * 2, index * 2 + 2), 16);
  return out;
}
