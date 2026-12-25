/**
 * The pointer of the page: the design's own sign for a word, its point where
 * a pointer points. Over something that can be pressed the round in it is a
 * sparkle, over text it is a line that ends in the arcs of one.
 */
import { bubble } from './icons.ts';
import { circle, line, move, path, sparkle, type Curve, type P } from './shape.ts';
import type { Ground, Tone } from './tones.ts';

/** How large it is on the screen, and where its point is in that. */
const SIZE = 34; const K = SIZE / 48; const POINT = [5, 5] as const;
const wrap = (inner: string, w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
/** The body turned so that its tail goes up to the left. */
const arrow = bubble(90); const middle: P = [4, 4.6];
const beam = (): Curve[] => { const h = 15; const w = 1.35;
  const top = -h; const low = h; const e = 6.2; return [line([-w, low - e], [-w, top + e]), [[-w, top + e], [-w, top + 2.6], [-3, top + 0.4], [-e, top - 0.4]], [[-e, top - 0.4], [-e, top - 1.9], [-e, top - 1.9], [-e + 0.6, top - 2]], [[-e + 0.6, top - 2], [-2.4, top - 1.5], [-0.8, top - 0.4], [0, top + 0.8]], [[0, top + 0.8], [0.8, top - 0.4], [2.4, top - 1.5], [e - 0.6, top - 2]], [[e - 0.6, top - 2], [e, top - 1.9], [e, top - 1.9], [e, top - 0.4]], [[e, top - 0.4], [3, top + 0.4], [w, top + 2.6], [w, top + e]], line([w, top + e], [w, low - e]), [[w, low - e], [w, low - 2.6], [3, low - 0.4], [e, low + 0.4]], [[e, low + 0.4], [e, low + 1.9], [e, low + 1.9], [e - 0.6, low + 2]], [[e - 0.6, low + 2], [2.4, low + 1.5], [0.8, low + 0.4], [0, low - 0.8]], [[0, low - 0.8], [-0.8, low + 0.4], [-2.4, low + 1.5], [-e + 0.6, low + 2]], [[-e + 0.6, low + 2], [-e, low + 1.9], [-e, low + 1.9], [-e, low + 0.4]], [[-e, low + 0.4], [-3, low - 0.4], [-w, low - 2.6], [-w, low - e]]]; };

export type Pointer = 'point' | 'press' | 'text' | 'wait';
/** The drawing of a pointer in the colours of the page, and where its point is. */
export function pointer(kind: Pointer, t: Record<Tone, string>, ground: Ground): { svg: string; x: number; y: number } {
  const own = ground === 'colored' ? '#fbfcfa' : t.m6; const rim = ground === 'colored' ? t.m2 : ground === 'dark' ? '#060705' : '#fbfcfa'; const mark = ground === 'colored' ? t.m5 : ground === 'dark' ? '#060705' : '#fbfcfa'; const edge = ground === 'light' ? t.m4 : ground === 'dark' ? '#fbfcfa' : t.m2;
  if (kind === 'text') return { svg: wrap(`<g transform="translate(12 20)"><path d="${path(beam())}" fill="${ground === 'colored' ? '#fbfcfa' : ground === 'dark' ? t.m7 : t.m4}" stroke="${rim}" stroke-width="1.6" paint-order="stroke" stroke-linejoin="round"/></g>`, 24, 40), x: 12, y: 20 };
  if (kind === 'wait') return { svg: wrap(`<g transform="translate(16 16) scale(1.2)"><path d="${path(sparkle(12, 1.1))}" fill="${own}" stroke="${rim}" stroke-width="1.4" paint-order="stroke"/></g>`, 32, 32), x: 16, y: 16 };
  const inside = kind === 'press' ? path(move(sparkle(9, 1.5), ...middle)) : path(move(circle(5), ...middle));
  // The shape sits so that its point is on a whole pixel.
  return { svg: wrap(`<g transform="translate(${SIZE / 2 + 1} ${SIZE / 2 + 1}) scale(${K})"><path d="${arrow.body}" fill="${own}" stroke="${rim}" stroke-width="5.4" stroke-linejoin="round" paint-order="stroke"/><path d="${arrow.body}" fill="${own}" stroke="${edge}" stroke-width="1.7" stroke-linejoin="round"/><path d="${inside}" fill="${mark}"/></g>`, SIZE + 4, SIZE + 4), x: POINT[0], y: POINT[1] };
}
export const cursor = (kind: Pointer, t: Record<Tone, string>, ground: Ground, other: string) => { const { svg, x, y } = pointer(kind, t, ground); return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${Math.round(x)} ${Math.round(y)}, ${other}`; };

