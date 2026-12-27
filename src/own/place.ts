/** Things that lie on the ground in whole cubes: where, for the page, and which cubes that takes. */
import type { CSSProperties } from 'react';
import type { Cells } from './cells.ts';
import type { Hole } from './ground.ts';

export const placed = ([c, r, w, h]: Hole): CSSProperties => ({ left: `calc(var(--c) * ${c})`, top: `calc(var(--r) * ${r})`, width: `calc(var(--c) * ${w})`, height: `calc(var(--r) * ${h})` });
/**
 * A pattern drawn for a page of 64 by 36 on one of another size. What belongs
 * to the middle, or to the right, stays there; what is made for a phone is
 * taken as it is and goes down with the middle of the page.
 */
export function laid(pattern: readonly Hole[], { columns, rows, phone }: Cells, high = 36): Hole[] {
  if (phone) { const down = Math.max(0, Math.floor((rows - 39) / 2)); return pattern.map(([c, r, w, h]) => [c, r < 5 ? r : r + down, w, h]); }
  const down = Math.max(0, Math.floor((rows - high) / 2)); const over = columns - 64;
  return pattern.flatMap(([c, r, w, h]) => { const x = c + w <= 14 ? c + Math.min(0, Math.round(over / 12)) : c >= 50 ? c + over - Math.min(0, Math.round(over / 12)) : c + Math.round(over / 2); return x + w > 0 && x < columns ? [[x, r + down, w, h] as const] : []; });
}
/** The same for a picture that grows with the page: its pattern does so as well. */
export function grown(pattern: readonly Hole[], { columns }: Cells): Hole[] { const k = columns / 64; return pattern.map(([c, r, w, h]) => { const [x, y] = [Math.round(c * k), Math.round(r * k)]; return [x, y, Math.max(1, Math.round((c + w) * k) - x), Math.max(1, Math.round((r + h) * k) - y)] as const; }); }
