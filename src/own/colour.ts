/**
 * The colours of the drawings. Every one of the brand page stands on one ring
 * (18.6% strong, 61% light): the green at 96, the purple at 272, the soil at
 * 50. Turning the ring turns them all, and they keep their distance.
 */
import { BLACK, hsl, WHITE, type Ground } from './tones.ts';
import type { Paint } from './shapes.ts';

export function paints(hue: number, ground: Ground): Record<Paint, string> {
  const main = hsl(hue, 18.6, 61); const soil = hsl(hue - 46, 18.6, 61);
  const land = ground === 'colored'
    // On the coloured ground what is green elsewhere is white, and stands out from it.
    ? { grass: WHITE, 'grass-lit': '#ffffff', 'grass-low': hsl(hue, 16, 90), tick: hsl(hue, 16, 72), leaf: hsl(hue, 18, 84), 'leaf-back': hsl(hue, 16, 74) }
    : { grass: main, 'grass-lit': hsl(hue + 2, 23, 69), 'grass-low': hsl(hue - 2, 16, 56), tick: hsl(hue - 1, 11.4, 50), leaf: main, 'leaf-back': hsl(hue - 4, 15, 52) } as const;
  return {
    petal: WHITE, 'petal-back': hsl(hue + 2, 22, 88), 'petal-foot': hsl(hue + 176, 20, 90), heart: hsl(hue - 36, 18.2, 61.2), line: BLACK, ...land,
    soil, 'soil-lit': hsl(hue - 46, 21, 67), 'soil-low': hsl(hue - 47, 15, 55), furrow: hsl(hue - 48, 12.7, 52),
    stone: ground === 'light' ? hsl(hue + 4, 12, 97) : WHITE, 'stone-low': hsl(hue + 2, 9, ground === 'light' ? 86 : 89), 'stone-edge': ground === 'light' ? hsl(hue, 10, 76) : WHITE, seam: ground === 'colored' ? hsl(hue, 16, 72) : main, shade: hsl(hue - 11, 14, ground === 'dark' ? 6 : 30),
  };
}
