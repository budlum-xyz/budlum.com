/**
 * The grid every page stands on, and the flower of its cells: the four petals
 * of his cube, one figure with its own middle. They stand close together at
 * the edges of a page, and fewer inside.
 */
export type Box = readonly [left: number, top: number, right: number, bottom: number];
export type Spot = { column: number; row: number; /** How near the edge it is: from there it fades. */ near: number };

/** The figure on a cell of 184: four petals and the middle they meet in. */
export const CELL = 184;
export const FLOWER = 'M0 0H4A80 80 0 0 1 84 80A8 8 0 0 0 100 80A80 80 0 0 1 180 0H184V4A80 80 0 0 1 104 84A8 8 0 0 0 104 100A80 80 0 0 1 184 180V184H180A80 80 0 0 1 100 104A8 8 0 0 0 84 104A80 80 0 0 1 4 184H0V180A80 80 0 0 1 80 100A8 8 0 0 0 80 84A80 80 0 0 1 0 4Z';

/** The same ground for the same size: no two visits differ, and none is kept. */
function chance(seed: number) { let state = seed; return () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; }; }

/** Where flowers stand along each edge: below, on the right, above, on the left. None stands in a box that is taken; boxes are in cells. */
export function spots(columns: number, rows: number, taken: readonly Box[] = []): Spot[][] {
  const deep = Math.max(3, Math.min(9, Math.round(Math.min(columns, rows) / 4.2))); const known = new Set<number>(); const next = chance(columns * 97 + rows);
  const place = (column: number, row: number, depth: number, some: Spot[]) => {
    const name = row * 4096 + column; if (column < 0 || row < 0 || column >= columns || row >= rows || known.has(name)) return;
    if (next() > 0.52 * (1 - depth / deep) ** 1.9) return; if (taken.some((box) => column + 1 > box[0] && column < box[2] && row + 1 > box[1] && row < box[3])) return;
    known.add(name); some.push({ column, row, near: 1 - depth / deep });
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

type Colours = { petal: string; heart: string };
/** One flower on a canvas, `open` of it: it grows out of its middle, so the middle is there first and then the petals open. */
export function bloom(brush: CanvasRenderingContext2D, figure: Path2D, x: number, y: number, w: number, h: number, open: number, colours: Colours, strong: number) {
  const part = 1 - (1 - Math.min(1, Math.max(0, open))) ** 3; if (part <= 0) return; const mid = CELL / 2; const size = 0.1 + 0.9 * part;
  brush.save(); brush.translate(x + w / 2, y + h / 2); brush.scale(w / CELL, h / CELL); brush.globalAlpha = strong * Math.min(1, open * 5);
  const wash = brush.createRadialGradient(0, 0, 0, 0, 0, mid); wash.addColorStop(0, colours.heart); wash.addColorStop(0.09, colours.heart); wash.addColorStop(0.24, colours.petal); wash.addColorStop(1, colours.petal);
  // The colour of the middle stays where it is; the figure grows over it.
  brush.fillStyle = wash; const grown = new Path2D(); grown.addPath(figure, new DOMMatrix().rotate((1 - part) * -40).scale(size, size).translate(-mid, -mid)); brush.fill(grown); brush.restore();
}
