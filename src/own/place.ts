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
/** A page that is held upright without being a phone. The stylesheet asks the same. */
export const upright = ({ width, height, phone }: Pick<Cells, 'width' | 'height' | 'phone'>): boolean => !phone && width * 9 <= height * 10;
/** How large one of the 3840 parts of the first picture is, how far down its corner lies, and by how many rows that is lower than on a wide page: as wide as the page, as long as the land and the hands have room on one screen; where the page is held upright, as large as there is room for and in its middle. The stylesheet has the same numbers. */
export function pictured(size: Cells): { unit: number; top: number; drop: number } {
  const { width, cell, row, rows, phone } = size; if (phone) { const down = Math.max(0, Math.floor((rows - 39) / 2)); return { unit: cell * 0.0166667 * 0.57, top: (cell / 60) * 766 + down * row, drop: down }; }
  if (!upright(size)) { const unit = Math.min(width / 3840, ((rows - 1.6) * row) / 1770); return { unit, top: unit * 238, drop: 0 }; } const unit = Math.max(width / 3840, Math.min(((rows - 6) * row) / 2500, width / 3072)); const drop = Math.max(0, Math.floor((rows + 3) / 2 - (unit * 1620) / row)); return { unit, top: unit * 238 + drop * row, drop };
}
/** The pattern of a picture that grows with the page: it does so as well. */
export function grown(pattern: readonly Hole[], size: Cells): Hole[] {
  const { columns, cell, row } = size; const { unit, drop } = pictured(size); const [k, j] = [(unit * 60) / cell, (unit * 60) / row]; /** What lies at an edge of the page lies there on every page. */ const X = (c: number) => (c === 0 ? Math.min(0, Math.round(columns / 2 - 32 * k)) : c === 64 ? Math.max(columns, Math.round(columns / 2 + 32 * k)) : Math.round(columns / 2 + (c - 32) * k)); const Y = (r: number) => Math.round(r * j) + drop;
  return pattern.flatMap(([c, r, w, h]) => { const [x, y] = [X(c), Y(r)]; const wide = Math.max(1, X(c + w) - x); return x + wide > 0 && x < columns ? [[x, y, wide, Math.max(1, Y(r + h) - y)] as const] : []; });
}
