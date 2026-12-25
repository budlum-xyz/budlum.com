/**
 * What the pages tell with the grid itself: some of its cells are taken away
 * and others stand in their place, on the same lines. A pattern is a list of
 * cells; `turn` is when a cell lights up, from the first (0) to the last (1).
 */
export type Cell = { x: number; y: number; kind: 'net' | 'way' | 'heart' | 'phone' | 'data'; turn: number; colour?: number };
export type Pattern = { columns: number; rows: number; cells: Cell[] };

/** Eight networks, each with a figure of its own: none is anybody's sign. */
const FIGURES = ['###,#.#,###', '.#.,###,.#.', '#.#,.#.,#.#', '#..,##.,###', '###,...,###', '.#.,#.#,.#.', '#.#,...,#.#', '..#,.##,###'];
const HEART = ['.....##.....', '.....##.....', '.....##.....', '....####....', '...######...', '############', '############', '...######...', '....####....', '.....##.....', '.....##.....', '.....##.....'];
/** Where the networks of the left half stand; the right half mirrors it. */
const PLACES: [x: number, y: number][] = [[1, 0], [5, 2], [1, 5], [5, 9], [1, 11]];

/** Every network keeps its own figure, and what each has proved meets in the one sparkle. */
export function meeting(): Pattern {
  const columns = 32; const rows = 14; const cells: Cell[] = [];
  PLACES.forEach(([px, py], i) => {
    for (const side of [0, 1]) {
      const figure = FIGURES[(i * 2 + side * 3) % FIGURES.length].split(','); const begin = 0.04 * i + 0.02 * side;
      figure.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') cells.push({ x: side ? columns - 1 - (px + x) : px + x, y: py + y, kind: 'net', turn: begin }); }));
      // Its proof goes to the edge of the clearing, along it, and in at the tip.
      const at: [number, number][] = []; const own = py + 1; const goal = own <= 6 ? 6 : 7;
      for (let x = px + 3; x <= 8; x++) at.push([x, own]);
      for (let y = own; y !== goal; y += Math.sign(goal - own)) at.push([9, y]);
      at.push([9, goal]);
      at.forEach(([x, y], k) => { const seat = side ? columns - 1 - x : x; if (!cells.some((one) => one.x === seat && one.y === y)) cells.push({ x: seat, y, kind: 'way', turn: 0.22 + begin + 0.4 * (k / Math.max(1, at.length - 1)) }); });
    }
  });
  HEART.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') { const far = Math.max(Math.abs(x - 5.5), Math.abs(y - 5.5)) / 5.5; cells.push({ x: x + 10, y: y + 1, kind: 'heart', turn: 0.72 + 0.28 * (1 - far) }); } }));
  return { columns, rows, cells };
}

/** Two phones and what goes from one to the other: coloured symbols, and nobody between. */
export function sending(): Pattern {
  const columns = 24; const rows = 11; const cells: Cell[] = [];
  for (const left of [1, 18]) for (let x = 0; x < 5; x++) for (let y = 0; y < 9; y++) if ((x === 0 || x === 4 || y === 0 || y === 8) && !((x === 0 || x === 4) && (y === 0 || y === 8))) cells.push({ x: left + x, y: y + 1, kind: 'phone', turn: 0 });
  let state = 11; const next = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };
  for (let x = 7; x <= 16; x++) for (let y = 2; y <= 8; y++) if (next() < 0.42 - Math.abs(y - 5) * 0.05) cells.push({ x, y, kind: 'data', turn: (x - 7) / 9 * 0.8 + next() * 0.15, colour: 1 + Math.floor(next() * 510) });
  return { columns, rows, cells };
}

/** The same pattern standing up, for a page that is higher than it is wide. */
export const upright = ({ columns, rows, cells }: Pattern): Pattern => ({ columns: rows, rows: columns, cells: cells.map((cell) => ({ ...cell, x: cell.y, y: cell.x })) });

/** A colour of the nine-colour machine: three shades each of cyan, magenta and yellow, one for every symbol. */
export const ink = (number: number) => [number & 7, (number >> 3) & 7, (number >> 6) & 7].map((part) => 255 - Math.round((part * 255) / 7)) as [number, number, number];
