/**
 * The canonical text form of an object: a view that carries it through any
 * text channel and back.
 *
 *   BUD-OBJECT 1
 *   profile G0
 *   length <object bytes>
 *   space-extra <n>
 *   segment <i> k=<k> root=<hex>
 *   <one base64url line per source symbol; the segment's last line is
 *    only as long as the bytes it carries>
 *   ...
 *   end commitment=<content id>
 *
 * Nothing a reader can derive is written: no repair symbols, no indices.
 * Reading it back rebuilds every segment, codes it again and checks the
 * roots and the commitment, so one changed character never parses.
 */
import { b64, concat, unb64 } from './bytes.ts';
import { count } from './parts.ts';
import { recipeId, rebuildChecked, segmentShapes, SYMBOL_SIZE, type Recipe } from './recipe.ts';

const HEAD = 'BUD-OBJECT 1';

export function objectText(object: Uint8Array, recipe: Recipe, contentId: string) {
  count('textForm');
  const lines = [HEAD, 'profile G0', `length ${object.length}`, `space-extra ${recipe.spaceExtra}`];
  for (const shape of segmentShapes(object.length, recipe.spaceExtra)) {
    lines.push(`segment ${shape.index} k=${shape.k} root=${recipe.roots[shape.index]}`);
    for (let i = 0; i < shape.k; i++) {
      const start = shape.offset + i * SYMBOL_SIZE;
      lines.push(b64(object.subarray(start, Math.min(shape.offset + shape.length, start + SYMBOL_SIZE))));
    }
  }
  lines.push(`end commitment=${contentId}`);
  return lines.join('\n') + '\n';
}

/** Read an object's text back. Returns the object, its recipe and content id, all checked. */
export async function readObjectText(text: string, maxLength: number) {
  count('textForm');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  let at = 0;
  const next = () => { if (at >= lines.length) throw new Error('the object text ends early'); return lines[at++]; };
  if (next() !== HEAD || next() !== 'profile G0') throw new Error('this is not a Garden object text');
  const length = Number(/^length (\d{1,16})$/.exec(next())?.[1] ?? NaN);
  const spaceExtra = Number(/^space-extra (\d{1,2})$/.exec(next())?.[1] ?? NaN);
  if (!Number.isSafeInteger(length) || length < 1 || length > maxLength || !Number.isInteger(spaceExtra) || spaceExtra < 1 || spaceExtra > 64) throw new Error('the object text has an invalid header');
  const shapes = segmentShapes(length, spaceExtra);
  const roots: string[] = [];
  const segments = new Map<number, Map<number, Uint8Array>>();
  const parts: Uint8Array[] = [];
  for (const shape of shapes) {
    const match = /^segment (\d+) k=(\d+) root=([a-f0-9]{64})$/.exec(next());
    if (!match || Number(match[1]) !== shape.index || Number(match[2]) !== shape.k) throw new Error(`segment ${shape.index} header is invalid`);
    roots.push(match[3]);
    const symbols = new Map<number, Uint8Array>();
    for (let i = 0; i < shape.k; i++) {
      const expected = Math.min(SYMBOL_SIZE, shape.length - i * SYMBOL_SIZE);
      const bytes = unb64(next(), SYMBOL_SIZE);
      if (bytes.length !== expected) throw new Error(`segment ${shape.index} line ${i} has the wrong length`);
      const symbol = new Uint8Array(SYMBOL_SIZE); symbol.set(bytes);
      symbols.set(i, symbol);
      parts.push(bytes);
    }
    segments.set(shape.index, symbols);
  }
  const end = /^end commitment=([a-f0-9]{64})$/.exec(next());
  if (!end || at !== lines.length) throw new Error('the object text does not end with its commitment');
  const recipe: Recipe = { length, symbolSize: SYMBOL_SIZE, kMax: 32, spaceExtra, roots };
  const contentId = await recipeId(recipe);
  if (contentId !== end[1]) throw new Error('the object text does not match its commitment');
  const object = await rebuildChecked(recipe, segments);
  if (object.length !== concat(...parts).length) throw new Error('the object text length does not match');
  return { object, recipe, contentId };
}
