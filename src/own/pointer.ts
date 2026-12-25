/**
 * The pointer of the page is his sign for a comment: its tail ends in the
 * point that touches. Where one writes it is a line whose ends open in the
 * arcs of the sparkle. Both carry a rim in the colour of the ground, outside
 * their own edge, so they are seen on everything.
 */
import { SIGNS } from './signs.ts';

export type Kind = 'point' | 'press' | 'text';
const SIDE = 34;
/** Where the point of the tail lies, of a hundred. */
const TIP = [15.6, 66.4] as const;
export function pointer(kind: Kind, ink: string, rim: string, main: string): { svg: string; x: number; y: number } {
  if (kind === 'text') {
    const line = 'M9 5C13.4 5 15 7 15 11V21C15 25 13.4 27 9 27M21 5C16.6 5 15 7 15 11M21 27C16.6 27 15 25 15 21';
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="32" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${line}" stroke="${rim}" stroke-width="4.4"/><path d="${line}" stroke="${ink}" stroke-width="1.7"/></svg>`, x: 15, y: 16 };
  }
  const d = SIGNS.word.full ?? '';
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}" viewBox="0 0 100 100"><path d="${d}" fill="none" stroke="${rim}" stroke-width="13" stroke-linejoin="round"/><path d="${d}" fill="${ink}" fill-rule="evenodd"/>${kind === 'press' ? `<circle cx="50.2" cy="45.4" r="14.4" fill="${main}"/>` : ''}</svg>`, x: Math.round((TIP[0] / 100) * SIDE), y: Math.round((TIP[1] / 100) * SIDE) };
}
export function cursor(kind: Kind, ink: string, rim: string, main: string, other: string): string { const { svg, x, y } = pointer(kind, ink, rim, main); return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${other}`; }
