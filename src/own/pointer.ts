/**
 * The pointer of the page is his sign for a word, turned over: its tail ends
 * above on the left in the point that touches, and the round part hangs under
 * it. Over something that can be pressed the round is filled. Where one
 * writes it is a line whose ends open in the arcs of the sparkle; and where an
 * edge can be drawn the same arcs are turned the other way round, so that they
 * close to a tip at both ends. Each has a line round it, outside its own edge,
 * so it is seen on everything.
 */
export type Kind = 'point' | 'press' | 'text' | 'tall' | 'wide';
export const WORD = 'M26 61.7C43.3 65.4 60.4 54.3 64 37C67.7 19.6 56.7 2.6 39.3-1.1C35.5-1.9 32.7-2.1 28.8-1.7C17.4-.6 5.1-3.6-4.1-9.2C-6.9-10.8-9.9-10.1-11.4-7.8C-12.8-5.7-12.4-3.4-10.4-1.2C-2.4 8.5 1.1 20.4 1.2 32C1.5 46.4 11.7 58.6 26 61.7Z';
export const ROUND = 'M27.4 49.6C38.2 51.9 48.8 45 51.1 34.2C53.4 23.5 46.5 12.8 35.7 10.5C25 8.3 14.3 15.2 12 25.9C9.8 36.7 16.7 47.3 27.4 49.6Z';
/** Where one writes: two arcs above, two below, and the line between them. */
export const LINE = 'M9 5C13.4 5 15 7 15 11V21C15 25 13.4 27 9 27M21 5C16.6 5 15 7 15 11M21 27C16.6 27 15 25 15 21';
/** What can be drawn up and down, and the same laid down for what goes to both sides. */
export const TALL = 'M8 11C12.4 11 15 8.4 15 4V28C15 23.6 12.4 21 8 21M22 11C17.6 11 15 8.4 15 4M22 21C17.6 21 15 23.6 15 28'; export const WIDE = 'M10 9C10 13.4 7.4 16 3 16H27C22.6 16 20 13.4 20 9M10 23C10 18.6 7.4 16 3 16M20 23C20 18.6 22.6 16 27 16';
const LINES: Partial<Record<Kind, string>> = { text: LINE, tall: TALL, wide: WIDE };
const SIDE = 32;
/** How a pointer is right now: how large, from its tip on, and how large its round and how much of it is there. */
export type Gives = { size: number; round: number; there: number };
export const restOf = (kind: Kind): Gives => ({ size: 1, round: 1, there: kind === 'press' ? 1 : 0 });
const about = (x: number, y: number, k: number) => (k === 1 ? '' : ` transform="translate(${x} ${y}) scale(${k}) translate(${-x} ${-y})"`);
export function pointer(kind: Kind, ink: string, rim: string, main: string, gives: Gives = restOf(kind)): { svg: string; x: number; y: number } {
  const line = LINES[kind]; if (line) return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="32" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${line}" stroke="${rim}" stroke-width="4.2"/><path d="${line}" stroke="${ink}" stroke-width="1.7"/></svg>`, x: 15, y: 16 };
  const { size, round, there } = gives; return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}" viewBox="-16 -14 100 100"><g${about(-9.75, -7.75, size)}><g stroke="${rim}" stroke-width="7.4" stroke-linejoin="round"><path d="${WORD}${ROUND}" fill="none"/></g><path d="${WORD}${ROUND}" fill="${ink}" fill-rule="evenodd"/>${there > 0 ? `<path d="${ROUND}" fill="${main}"${there < 1 ? ` opacity="${there}"` : ''}${about(31.5, 30, round)}/>` : ''}</g></svg>`, x: 2, y: 2 };
}
/** The same as an address, and where in it the point is that touches. */
export function drawn(kind: Kind, ink: string, rim: string, main: string, gives?: Gives): string { const { svg, x, y } = pointer(kind, ink, rim, main, gives); return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}`; }
