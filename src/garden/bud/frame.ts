/**
 * Self-describing B.U.D. frames: one symbol per frame, as an optical
 * transfer (the QR video) carries them.
 *
 * A symbol frame is the 26-byte `BUDF` header of the protocol followed by
 * the symbol: magic, kind (0 source, 1 repair), a reserved zero byte, the
 * segment index (u64), the segment's unpadded length (u32), the symbol id
 * (u32) and the segment's source count `k` (u32). Any single frame read off
 * a screen names where its symbol belongs.
 *
 * A video starts with, and repeats, one lead frame `BUDH`: the object
 * length, the space parameter and the content id. A reader checks what it
 * rebuilt against the recipe of that content id, which the chain commits to.
 */
import { concat, equal, hex, Reader, u32, u64, unhex, utf8 } from './bytes.ts';
import { SYMBOL_SIZE, type SegmentShape } from './recipe.ts';

export const FRAME_MAGIC = utf8('BUDF');
export const LEAD_MAGIC = utf8('BUDH');
export const FRAME_HEADER_BYTES = 26;
const LEAD_VERSION = 1;

export type SymbolFrame = { segment: number; segmentLength: number; esi: number; k: number; data: Uint8Array };
export type LeadFrame = { length: number; spaceExtra: number; contentId: string };

export function encodeFrame(shape: SegmentShape, esi: number, data: Uint8Array) {
  if (data.length !== SYMBOL_SIZE) throw new Error('a frame carries one whole symbol');
  return concat(FRAME_MAGIC, Uint8Array.of(esi < shape.k ? 0 : 1, 0), u64(shape.index), u32(shape.length), u32(esi), u32(shape.k), data);
}
export function encodeLead(lead: LeadFrame) {
  return concat(LEAD_MAGIC, Uint8Array.of(LEAD_VERSION), u64(lead.length), Uint8Array.of(lead.spaceExtra), unhex(lead.contentId));
}
export function parseFrame(bytes: Uint8Array): { lead: LeadFrame } | { symbol: SymbolFrame } {
  const reader = new Reader(bytes);
  const magic = reader.take(4);
  if (equal(magic, LEAD_MAGIC)) {
    if (reader.u8() !== LEAD_VERSION) throw new Error('unknown lead frame version');
    const length = reader.u64(), spaceExtra = reader.u8();
    const contentId = hex(reader.take(32));
    reader.end();
    if (length < 1 || spaceExtra < 1 || spaceExtra > 64) throw new Error('lead frame is out of range');
    return { lead: { length, spaceExtra, contentId } };
  }
  if (!equal(magic, FRAME_MAGIC)) throw new Error('not a B.U.D. frame');
  const kind = reader.u8();
  if (reader.u8() !== 0) throw new Error('reserved frame byte is not zero');
  const segment = reader.u64(), segmentLength = reader.u32(), esi = reader.u32(), k = reader.u32();
  const data = reader.take(SYMBOL_SIZE).slice();
  reader.end();
  if (!segmentLength || !k || k !== Math.ceil(segmentLength / SYMBOL_SIZE) || esi > 254) throw new Error('frame geometry is inconsistent');
  if (kind !== (esi < k ? 0 : 1)) throw new Error('frame kind disagrees with its symbol id');
  return { symbol: { segment, segmentLength, esi, k, data } };
}
