/**
 * The QR video: an object shown as a sequence of QR symbols, one B.U.D.
 * frame each, and read back from a camera, a screen or a recording.
 *
 * Content turns into the video and the video back into the content:
 * `videoFrames` lists the frames of an object, `qrMatrix` draws one,
 * `readQr` reads one back from pixels, and `VideoReader` collects frames
 * until every segment can be rebuilt and checked against its commitment.
 */
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { encodeFrame, encodeLead, parseFrame, type LeadFrame } from './frame.ts';
import { count } from './parts.ts';
import { rebuildChecked, segmentShapes, sourcesFromBytes, spaceSymbols, type Recipe } from './recipe.ts';

/** Every frame of a video: the lead, the source symbols, and a quarter more repair symbols to cover missed frames. */
export function videoFrames(object: Uint8Array, lead: LeadFrame) {
  count('qrVideo');
  const frames: Uint8Array[] = [];
  const leadFrame = encodeLead(lead);
  for (const shape of segmentShapes(object.length, lead.spaceExtra)) {
    frames.push(leadFrame);
    const symbols = spaceSymbols(sourcesFromBytes(object.subarray(shape.offset, shape.offset + shape.length), shape), Math.min(shape.space, shape.k + Math.ceil(shape.k / 4) + 1));
    symbols.forEach((data, esi) => frames.push(encodeFrame(shape, esi, data)));
  }
  return frames;
}

/** The module matrix of one frame as a QR symbol, byte mode, level L. */
export function qrMatrix(bytes: Uint8Array) {
  let code = QRCode.create([{ data: bytes, mode: 'byte' }], { errorCorrectionLevel: 'L' });
  // Version 23 symbols from this encoder do not read back with the decoder
  // (a table disagreement between the two libraries); version 24 has room
  // for everything 23 holds, so such a frame is drawn one size up.
  if (code.version === 23) code = QRCode.create([{ data: bytes, mode: 'byte' }], { errorCorrectionLevel: 'L', version: 24 });
  return { size: code.modules.size, modules: Uint8Array.from(code.modules.data as ArrayLike<number>) };
}
/** RGBA pixels of a frame: `scale` pixels per module and a four-module quiet zone. */
export function qrPixels(bytes: Uint8Array, scale = 4) {
  const { size, modules } = qrMatrix(bytes);
  const margin = 4;
  const width = (size + margin * 2) * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    if (!modules[row * size + column]) continue;
    for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
      const offset = (((row + margin) * scale + y) * width + (column + margin) * scale + x) * 4;
      pixels[offset] = 16; pixels[offset + 1] = 23; pixels[offset + 2] = 13;
    }
  }
  return { width, height: width, pixels };
}
/** Read the bytes of one QR symbol from RGBA pixels, or null. */
export function readQr(pixels: Uint8ClampedArray, width: number, height: number) {
  const code = jsQR(pixels, width, height, { inversionAttempts: 'attemptBoth' });
  return code && code.binaryData.length ? Uint8Array.from(code.binaryData) : null;
}

/** Collects frames in any order, ignores repeats and stray codes, and rebuilds the object. */
export class VideoReader {
  lead: LeadFrame | null = null;
  readonly segments = new Map<number, Map<number, Uint8Array>>();
  private needs = new Map<number, number>();
  frames = 0;
  /** Take one scanned payload. Returns false for anything that is not a frame of this video. */
  add(bytes: Uint8Array) {
    let parsed;
    try { parsed = parseFrame(bytes); } catch { return false; }
    if ('lead' in parsed) {
      if (this.lead && this.lead.contentId !== parsed.lead.contentId) return false;
      this.lead = parsed.lead;
      return true;
    }
    const symbol = parsed.symbol;
    // A stray or hostile code cannot grow the reader without bound: 16 MiB of symbols at most.
    if (symbol.segment > 1 << 20 || this.frames >= 16 * 1024) return false;
    if (this.lead && symbol.segment >= segmentShapes(this.lead.length, this.lead.spaceExtra).length) return false;
    const held = this.segments.get(symbol.segment) ?? new Map<number, Uint8Array>();
    if (held.has(symbol.esi)) return true;
    held.set(symbol.esi, symbol.data);
    this.segments.set(symbol.segment, held);
    this.needs.set(symbol.segment, symbol.k);
    this.frames++;
    return true;
  }
  /** How far the reader is, from 0 to 1. */
  progress() {
    if (!this.lead) return 0;
    const shapes = segmentShapes(this.lead.length, this.lead.spaceExtra);
    const have = shapes.reduce((sum, shape) => sum + Math.min(shape.k, this.segments.get(shape.index)?.size ?? 0), 0);
    return have / shapes.reduce((sum, shape) => sum + shape.k, 0);
  }
  complete() { return this.progress() >= 1; }
  /** The object, once its recipe confirms every segment. */
  async rebuild(recipe: Recipe) {
    count('qrVideo');
    if (!this.lead || recipe.length !== this.lead.length || recipe.spaceExtra !== this.lead.spaceExtra) throw new Error('these frames are not of this object');
    return rebuildChecked(recipe, this.segments);
  }
}
