/** The colours of look.css as the graphics card reads them: four numbers each, and read again whenever the page wears others. */
import { coloursOf } from '../own/colour.ts';

const NAMES = { ground: 'ground', line: 'grid', lit: 'grid-lit', open: 'opened', full: 'full', fullLine: 'full-line', fullShade: 'full-shade', shine: 'face-shine', ink: 'ink', word: 'word', glow1: 'glow-1', glow2: 'glow-2', glow3: 'glow-3', glow4: 'glow-4', sun: 'sun', heart: 'heart-sun', grain: 'stone-grain', stone1: 'stone-1', stone2: 'stone-2', stone3: 'stone-3', stone4: 'stone-4', stone5: 'stone-5', stone6: 'stone-6' } as const;
export type Shades = Record<keyof typeof NAMES, Float32Array>;
/** `rgb(1 2 3 / .4)` and `color(srgb .1 .2 .3 / .4)` as four parts of one. */
export function parts(said: string): Float32Array {
  const n = (said.match(/-?\d*\.?\d+(?:e-?\d+)?%?/g) ?? []).map((one) => (one.endsWith('%') ? Number(one.slice(0, -1)) / 100 : Number(one))); const k = said.startsWith('color(') ? 1 : 255; return new Float32Array([(n[0] ?? 0) / k, (n[1] ?? 0) / k, (n[2] ?? 0) / k, n[3] ?? 1]);
}
export function shadesOf(place: Element): Shades { const keys = Object.keys(NAMES) as (keyof Shades)[]; const all = coloursOf(keys.map((key) => NAMES[key]), place); return Object.fromEntries(keys.map((key, i) => [key, parts(all[i])])) as Shades; }
