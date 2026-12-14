/**
 * The Garden profile of B.U.D. (Broad Universal Database).
 *
 * Content becomes an object, an object becomes segments, a segment becomes
 * symbols, and the symbols are the shares the validators hold and the
 * frames of the QR video. A validator holds a share, not the object; the
 * chain holds only the content id, the digest of the object's recipe.
 */
export { CODEC_DEFLATE, CODEC_RAW, gardenContentKey, openObject, parseObject, PROFILE_G0, sealObject } from './object.ts';
export {
  decodeRecipe, encodeObject, encodeRecipe, K_MAX, leafOf, leavesMatch, rebuildSegment, recipeId, segmentShapes, shapesOf,
  sourcesFromBytes, spaceFor, spaceSymbols, symbolMatches, SYMBOL_SIZE, type Encoded, type Recipe, type SegmentShape,
} from './recipe.ts';
export { assigned, perHolder, rankHolders, tolerated } from './placement.ts';
export { encodeFrame, encodeLead, parseFrame } from './frame.ts';
export { qrMatrix, qrPixels, readQr, videoFrames, VideoReader } from './qr.ts';
export { objectText, readObjectText } from './text.ts';
export { Tiering, type Tier } from './tiering.ts';
export { partCounts, PARTS, type Part } from './parts.ts';

import { equal } from './bytes.ts';
import { gardenContentKey, openObject, sealObject } from './object.ts';
import { encodeObject, shapesOf } from './recipe.ts';
import { assigned, rankHolders, tolerated } from './placement.ts';
import { rebuildSegment } from './recipe.ts';
import { qrPixels, readQr, videoFrames, VideoReader } from './qr.ts';
import { objectText, readObjectText } from './text.ts';

/**
 * Put one small object down the whole B.U.D. path on this device and read it
 * back without any peer: seal, code, place over four holders, lose the
 * tolerated ones, rebuild from the survivors, open; then through one QR
 * frame drawn and read back, and through the text form.
 */
export async function selfTestRoundTrip() {
  const plain = Uint8Array.from({ length: 5000 }, (_, i) => (i * 31 + (i >> 7)) & 255);
  const key = await gardenContentKey(crypto.getRandomValues(new Uint8Array(32)), crypto.getRandomValues(new Uint8Array(32)));
  const object = await sealObject(plain, key);
  const encoded = await encodeObject(object, 8);
  const holders = await rankHolders(encoded.id, ['a', 'b', 'c', 'd']);
  const lost = new Set(holders.slice(0, tolerated(holders.length)));
  const parts: Uint8Array[] = [];
  for (const segment of encoded.segments) {
    const symbols = new Map<number, Uint8Array>();
    holders.forEach((holder, rank) => { if (!lost.has(holder)) for (const esi of assigned(segment.shape, rank, holders.length)) symbols.set(esi, segment.symbols[esi]); });
    parts.push(rebuildSegment(segment.shape, symbols));
  }
  const rebuilt = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { rebuilt.set(part, offset); offset += part.length; }
  if (!equal(rebuilt, object)) throw new Error('the object did not come back from its symbols');
  if (!equal(await openObject(rebuilt, key, 1 << 20), plain)) throw new Error('the sealed object did not open');
  const lead = { length: object.length, spaceExtra: 8, contentId: encoded.id };
  const reader = new VideoReader();
  for (const frame of videoFrames(object, lead)) {
    const image = qrPixels(frame, 2);
    const read = readQr(image.pixels, image.width, image.height);
    if (!read || !reader.add(read)) throw new Error('a QR frame did not read back');
    if (reader.complete()) break;
  }
  if (!equal(await reader.rebuild(encoded.recipe), object)) throw new Error('the QR video did not give the object back');
  const text = await readObjectText(objectText(object, encoded.recipe, encoded.id), 1 << 20);
  if (text.contentId !== encoded.id || !equal(text.object, object)) throw new Error('the text form did not give the object back');
  return { segments: shapesOf(encoded.recipe).length, bytes: object.length };
}
