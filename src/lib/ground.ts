/**
 * The grid every page stands on, and the flowers of its cells: four petals,
 * each where two circles of the radius ten meet in a cell of twenty-four. They
 * grow along the edges of a page, close together at the edge and fewer inside.
 */
import { arc, path, type Curve, type P } from '../drawing/shape.ts';

export type Box = readonly [left: number, top: number, right: number, bottom: number];
export type Spot = { x: number; y: number; /** How near the edge it is: from there it fades. */ near: number };

/** One petal of a cell, the first of the four: it goes from the middle to the corner above on the left. */
function petal(cell: number, quarter: number): string {
  const s = cell / 24; const [a, b] = [0.524 * s, 11 * s]; const r = 10 * s; const m = (a + b) / 2; const h = cell / 2;
  const turn = ([[1, 0, 0, 1], [0, 1, -1, 0], [-1, 0, 0, -1], [0, -1, 1, 0]] as const)[quarter];
  const put = ([px, py]: P): P => { const x = px - h; const y = py - h; return [h + turn[0] * x + turn[2] * y, h + turn[1] * x + turn[3] * y]; };
  const round = (o: P, p: P, q: P): Curve[] => { const from = Math.atan2(p[1] - o[1], p[0] - o[0]); let to = Math.atan2(q[1] - o[1], q[0] - o[0]); while (to - from > Math.PI) to -= 2 * Math.PI; while (to - from < -Math.PI) to += 2 * Math.PI; return arc(o, r, from, to); };
  const out = [...round([m + 4.75 * s, m - 4.75 * s], [a, a], [b, b]), ...round([m - 4.75 * s, m + 4.75 * s], [b, b], [a, a])];
  return path(out.map((curve) => curve.map(put) as unknown as Curve));
}
/** The four petals of a cell of `cell`, from above on the left round to below on the left. */
export const petalsOf = (cell: number) => [0, 1, 2, 3].map((quarter) => petal(cell, quarter));

/** The same ground for the same size: no two visits differ, and none is kept. */
function chance(seed: number) { let state = seed; return () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; }; }

/** Where flowers stand along each edge: below, on the right, above, on the left. None stands in a box that is taken. */
export function spots(width: number, height: number, cell: number, taken: readonly Box[] = []): Spot[][] {
  const columns = Math.ceil(width / cell - 1e-6); const rows = Math.ceil(height / cell - 1e-6); const deep = Math.max(2, Math.min(5, Math.round(Math.min(columns, rows) / 5)));
  const known = new Set<number>(); const next = chance(columns * 97 + rows);
  const place = (column: number, row: number, depth: number, some: Spot[]) => {
    const name = row * 4096 + column; if (column < 0 || row < 0 || column >= columns || row >= rows || known.has(name)) return;
    if (next() > 0.62 * (1 - depth / deep) ** 1.6) return;
    const x = column * cell; const y = row * cell; if (taken.some((box) => x < box[2] && x + cell > box[0] && y < box[3] && y + cell > box[1])) return;
    known.add(name); some.push({ x, y, near: 1 - depth / deep });
  };
  return (['below', 'right', 'above', 'left'] as const).map((edge) => {
    const some: Spot[] = [];
    for (let depth = 0; depth < deep; depth++) {
      if (edge === 'below' || edge === 'above') for (let column = 0; column < columns; column++) place(column, edge === 'below' ? rows - 1 - depth : depth, depth, some);
      else for (let row = 0; row < rows; row++) place(edge === 'right' ? columns - 1 - depth : depth, row, depth, some);
    }
    for (let i = some.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [some[i], some[j]] = [some[j], some[i]]; }
    return some;
  });
}
