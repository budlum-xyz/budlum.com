/**
 * The pointer of the page is his sign for a word, turned over: its tail ends
 * above on the left in the point that touches, and the round part hangs under
 * it. Over something that can be pressed the round is filled. Where one
 * writes it is a line whose ends open in the arcs of the sparkle. Each has a
 * line round it, outside its own edge, so it is seen on everything.
 */
export type Kind = 'point' | 'press' | 'text';
export const WORD = 'M26 61.7C43.3 65.4 60.4 54.3 64 37C67.7 19.6 56.7 2.6 39.3-1.1C35.5-1.9 32.7-2.1 28.8-1.7C17.4-.6 5.1-3.6-4.1-9.2C-6.9-10.8-9.9-10.1-11.4-7.8C-12.8-5.7-12.4-3.4-10.4-1.2C-2.4 8.5 1.1 20.4 1.2 32C1.5 46.4 11.7 58.6 26 61.7Z';
export const ROUND = 'M27.4 49.6C38.2 51.9 48.8 45 51.1 34.2C53.4 23.5 46.5 12.8 35.7 10.5C25 8.3 14.3 15.2 12 25.9C9.8 36.7 16.7 47.3 27.4 49.6Z';
/** Where one writes: two arcs above, two below, and the line between them. */
export const LINE = 'M9 5C13.4 5 15 7 15 11V21C15 25 13.4 27 9 27M21 5C16.6 5 15 7 15 11M21 27C16.6 27 15 25 15 21';
const SIDE = 32;
export function pointer(kind: Kind, ink: string, rim: string, main: string): { svg: string; x: number; y: number } {
  if (kind === 'text') { return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="32" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${LINE}" stroke="${rim}" stroke-width="4.2"/><path d="${LINE}" stroke="${ink}" stroke-width="1.7"/></svg>`, x: 15, y: 16 }; }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}" viewBox="-16 -14 100 100"><g stroke="${rim}" stroke-width="7.4" stroke-linejoin="round"><path d="${WORD}${ROUND}" fill="none"/></g><path d="${WORD}${ROUND}" fill="${ink}" fill-rule="evenodd"/>${kind === 'press' ? `<path d="${ROUND}" fill="${main}"/>` : ''}</svg>`, x: 2, y: 2 };
}
export function cursor(kind: Kind, ink: string, rim: string, main: string, other: string): string { const { svg, x, y } = pointer(kind, ink, rim, main); return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${other}`; }
