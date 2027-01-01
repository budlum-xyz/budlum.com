/**
 * How many cubes a page has. As many as fit, all alike and none cut at an
 * edge: they are drawn out by less than a hundredth or so. A wide screen has
 * sixty-four of them beside each other and a phone eighteen, as in the design.
 * public/assets/look.js has the same numbers, for the first picture.
 */
export type Cells = { width: number; height: number; columns: number; rows: number; /** One of them: how wide and how high. */ cell: number; row: number; phone: boolean };
/** In which row the lowest of the buttons on the left stands on a wide page, the garden's book: it takes two. */
export const bookRow = (rows: number): number => Math.min(rows - 3, Math.max(12, rows - Math.round(rows * 0.39) - 8) + 6);
/** And the layers in the game stand there, with the book right under them: where the page is low both move up together. */
export const layersRow = (rows: number): number => Math.min(bookRow(rows), Math.max(0, rows - 5));
export function cells(width: number, height: number): Cells {
  // A page that was opened where nobody sees it has no size yet. It is laid out as if somebody did, and anew when it has one.
  if (!(width > 0 && height > 0)) return { ...cells(width > 0 ? width : 1440, height > 0 ? height : 900), width, height };
  const phone = width < 700; const columns = phone ? 18 : 2 * Math.max(16, Math.round(width / Math.min(34, Math.max(21.3, width / 64)) / 2)); const cell = width / columns; const rows = Math.max(12, Math.round(height / cell));
  return { width, height, columns, rows, cell, row: height / rows, phone };
}
