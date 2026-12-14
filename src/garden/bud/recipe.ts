/**
 * Segmentation, symbols, content addressing and the recipe of an object.
 *
 * An object is cut into segments of at most `K_MAX` source symbols of
 * `SYMBOL_SIZE` bytes; the last symbol of a segment is zero padded. Each
 * segment has a committed symbol space of `space(k)` symbols: the `k`
 * sources and the repair symbols the erasure code derives from them.
 *
 * Every symbol of the space is a Merkle leaf. The segment root binds the
 * leaves with the segment's geometry, and the recipe lists the segment
 * roots with the object length and profile. The recipe's digest is the
 * object's content id: the one value the chain carries. A holder can
 * therefore never hand out a symbol, a leaf list or a recipe that is not
 * the one the chain names, and a reader checks every symbol before it uses it.
 */
import { b64, concat, equal, hex, Reader, tagged, u16, u32, u64, unb64 } from './bytes.ts';
import { decodeSegment, encodeSymbol, MAX_SYMBOLS } from './erasure.ts';
import { count } from './parts.ts';

export const SYMBOL_SIZE = 1024;
export const K_MAX = 32;
export const SEGMENT_BYTES = SYMBOL_SIZE * K_MAX;
const RECIPE_VERSION = 1;

/** The committed symbol space of a segment with `k` sources. */
export function spaceFor(k: number, spaceExtra: number) {
  return Math.min(MAX_SYMBOLS, 2 * (k + 2) + spaceExtra);
}

export type Recipe = {
  length: number; symbolSize: number; kMax: number; spaceExtra: number;
  /** One root per segment, as lowercase hex. */
  roots: string[];
};
export type SegmentShape = { index: number; offset: number; length: number; k: number; space: number };

export function segmentShapes(length: number, spaceExtra: number): SegmentShape[] {
  if (!Number.isSafeInteger(length) || length < 1) throw new Error('an object has at least one byte');
  const shapes: SegmentShape[] = [];
  for (let offset = 0, index = 0; offset < length; offset += SEGMENT_BYTES, index++) {
    const segment = Math.min(SEGMENT_BYTES, length - offset);
    const k = Math.ceil(segment / SYMBOL_SIZE);
    shapes.push({ index, offset, length: segment, k, space: spaceFor(k, spaceExtra) });
  }
  return shapes;
}
export const shapesOf = (recipe: Recipe) => segmentShapes(recipe.length, recipe.spaceExtra);

export function encodeRecipe(recipe: Recipe) {
  return concat(Uint8Array.of(RECIPE_VERSION), u64(recipe.length), u16(recipe.symbolSize), Uint8Array.of(recipe.kMax, recipe.spaceExtra), u32(recipe.roots.length), ...recipe.roots.map((root) => Uint8Array.from(root.match(/../g)!, (pair) => parseInt(pair, 16))));
}
export function decodeRecipe(bytes: Uint8Array): Recipe {
  const reader = new Reader(bytes);
  if (reader.u8() !== RECIPE_VERSION) throw new Error('unknown recipe version');
  const length = reader.u64();
  const symbolSize = reader.u16(), kMax = reader.u8(), spaceExtra = reader.u8();
  if (symbolSize !== SYMBOL_SIZE || kMax !== K_MAX || spaceExtra < 1 || spaceExtra > 64) throw new Error('the recipe is not the Garden profile');
  const total = reader.u32();
  if (total !== segmentShapes(length, spaceExtra).length) throw new Error('the recipe does not list one root per segment');
  const roots = Array.from({ length: total }, () => hex(reader.take(32)));
  reader.end();
  return { length, symbolSize, kMax, spaceExtra, roots };
}
/** The content id: the digest of the recipe. */
export async function recipeId(recipe: Recipe) {
  count('contentAddressing');
  return hex(await tagged('BDLM_BUD_RECIPE_V1', encodeRecipe(recipe)));
}

export function leafOf(segment: number, esi: number, data: Uint8Array) {
  return tagged('BDLM_BUD_SYMBOL_V1', u64(segment), u32(esi), data);
}
async function merkle(leaves: Uint8Array[]): Promise<Uint8Array> {
  let level = leaves;
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? await tagged('BDLM_BUD_NODE_V1', level[i], level[i + 1]) : level[i]);
    level = next;
  }
  return level[0];
}
export async function segmentRoot(shape: SegmentShape, leaves: Uint8Array[]) {
  if (leaves.length !== shape.space) throw new Error('a segment root covers its whole symbol space');
  return hex(await tagged('BDLM_BUD_SEGMENT_V1', u64(shape.index), u32(shape.length), u32(shape.k), u32(shape.space), await merkle(leaves)));
}

function sourcesOf(object: Uint8Array, shape: SegmentShape) {
  return Array.from({ length: shape.k }, (_, i) => {
    const symbol = new Uint8Array(SYMBOL_SIZE);
    symbol.set(object.subarray(shape.offset + i * SYMBOL_SIZE, Math.min(shape.offset + shape.length, shape.offset + (i + 1) * SYMBOL_SIZE)));
    return symbol;
  });
}
/** Every symbol of a segment's space, from its source symbols. */
export function spaceSymbols(sources: Uint8Array[], space: number) {
  count('erasureCoding');
  return Array.from({ length: space }, (_, esi) => encodeSymbol(sources, esi));
}
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export type EncodedSegment = { shape: SegmentShape; symbols: Uint8Array[]; leaves: Uint8Array[] };
export type Encoded = { recipe: Recipe; id: string; segments: EncodedSegment[] };

/** Cut, code and commit an object. */
export async function encodeObject(object: Uint8Array, spaceExtra: number): Promise<Encoded> {
  count('recipe');
  const segments: EncodedSegment[] = [];
  for (const shape of segmentShapes(object.length, spaceExtra)) {
    const symbols = spaceSymbols(sourcesOf(object, shape), shape.space);
    const leaves = await Promise.all(symbols.map((data, esi) => leafOf(shape.index, esi, data)));
    segments.push({ shape, symbols, leaves });
    // Coding a large photo takes a while; let the page breathe between segments.
    if (shape.index % 8 === 7) await pause();
  }
  const recipe: Recipe = { length: object.length, symbolSize: SYMBOL_SIZE, kMax: K_MAX, spaceExtra, roots: await Promise.all(segments.map((segment) => segmentRoot(segment.shape, segment.leaves))) };
  return { recipe, id: await recipeId(recipe), segments };
}

/** Check a leaf list against the root the recipe holds for its segment. */
export async function leavesMatch(recipe: Recipe, shape: SegmentShape, leaves: Uint8Array[]) {
  return leaves.length === shape.space && await segmentRoot(shape, leaves) === recipe.roots[shape.index];
}
/** A symbol is used only when it hashes to its committed leaf. */
export async function symbolMatches(shape: SegmentShape, leaves: Uint8Array[], esi: number, data: Uint8Array) {
  count('codingAudit');
  return esi >= 0 && esi < shape.space && data.length === SYMBOL_SIZE && equal(await leafOf(shape.index, esi, data), leaves[esi]);
}

/** Rebuild the bytes of one segment from `k` verified symbols. */
export function rebuildSegment(shape: SegmentShape, symbols: Map<number, Uint8Array>) {
  count('erasureCoding');
  const sources = decodeSegment(shape.k, symbols, SYMBOL_SIZE);
  return concat(...sources).subarray(0, shape.length);
}
/** The source symbols of a rebuilt segment, so repair can derive any symbol of its space. */
export function sourcesFromBytes(bytes: Uint8Array, shape: SegmentShape) {
  return sourcesOf(bytes, { ...shape, offset: 0 });
}

/**
 * Rebuild an object from candidate symbols that were not checked one by
 * one (the optical path: QR video frames, the text form). The object is
 * kept only when every segment, coded again, gives the root the recipe
 * names, so a wrong frame can never pass.
 */
export async function rebuildChecked(recipe: Recipe, segments: Map<number, Map<number, Uint8Array>>) {
  const shapes = shapesOf(recipe);
  const parts: Uint8Array[] = [];
  for (const shape of shapes) {
    const symbols = segments.get(shape.index);
    if (!symbols || symbols.size < shape.k) throw new Error(`segment ${shape.index} has ${symbols?.size ?? 0} of the ${shape.k} symbols it needs`);
    const bytes = rebuildSegment(shape, symbols);
    const all = spaceSymbols(sourcesFromBytes(bytes, shape), shape.space);
    const leaves = await Promise.all(all.map((data, esi) => leafOf(shape.index, esi, data)));
    if (await segmentRoot(shape, leaves) !== recipe.roots[shape.index]) throw new Error(`segment ${shape.index} does not match its commitment`);
    parts.push(bytes);
  }
  return concat(...parts);
}

export const recipeText = (recipe: Recipe) => b64(encodeRecipe(recipe));
export const recipeFromText = (value: string) => decodeRecipe(unb64(value, 1024 * 1024));
