/**
 * Which validator holds which symbols of an object.
 *
 * Every active validator of a Garden is a holder: there are no storage
 * classes and nobody watches. Of `n` holders a segment tolerates `f` sudden
 * losses, and each holder takes `s` consecutive symbols of the space, so any
 * `n - f` holders still keep `k + 2` symbols and the segment decodes:
 *
 *   f = 0 for one holder, else max(1, floor((n - 1) / 3))
 *   s = ceil((k + 2) / (n - f))
 *
 * B.U.D. uses `floor((n - 1) / 3)` for its large Full sets. A Garden is a
 * handful of phones and browsers, and losing any single one of them must
 * never make an object unreadable, so a Garden of two or three still
 * tolerates one loss. The order of holders is a rendezvous ranking of the
 * object and the key, which every validator computes the same way from the
 * finalized validator set.
 */
import { hex, tagged, utf8 } from './bytes.ts';
import { count } from './parts.ts';
import type { SegmentShape } from './recipe.ts';

export function tolerated(n: number) { return n <= 1 ? 0 : Math.max(1, Math.floor((n - 1) / 3)); }
export function perHolder(k: number, n: number) { return Math.ceil((k + 2) / (n - tolerated(n))); }

/** The holders of an object, best rank first. */
export async function rankHolders(contentId: string, active: string[]) {
  count('placement');
  const scored = await Promise.all(active.map(async (key) => [hex(await tagged('BDLM_GARDEN_PLACEMENT_V1', utf8(contentId), utf8(key))), key] as const));
  scored.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1);
  return scored.map(([, key]) => key);
}
/** The symbol ids the holder at `rank` keeps of one segment. */
export function assigned(shape: SegmentShape, rank: number, n: number): number[] {
  if (rank < 0 || rank >= n) return [];
  const s = perHolder(shape.k, n);
  const start = rank * s;
  const end = Math.min(shape.space, start + s);
  if (end - start < s) throw new Error('the symbol space is too small for this many holders');
  return Array.from({ length: end - start }, (_, i) => start + i);
}
