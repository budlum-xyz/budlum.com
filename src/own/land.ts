/**
 * His own painting of the land, cut apart along its layers: the stone under
 * it, the soil and the grass, and the small white flowers one by one. Nothing
 * is drawn anew. The green of the grass is his and stays what it is, whatever
 * colour the page has.
 */
import { asset } from '../metadata.ts';
import { clamp, mix } from './shapes.ts';
import { curve, type Curve } from './time.ts';

/** The paper his layers lie on. */
export const PAPER = { width: 1080, height: 860 } as const;
/** Where each of the small flowers is on it. */
const SMALL: readonly (readonly [x: number, y: number, wide: number, high: number])[] = [[532, 70, 43, 30], [496, 134, 56, 48], [590, 149, 45, 32], [417, 157, 52, 40], [321, 167, 72, 60], [473, 203, 112, 74], [615, 209, 66, 47], [385, 214, 50, 40], [811, 229, 52, 40], [699, 233, 82, 61], [219, 238, 53, 40], [130, 243, 45, 36], [909, 243, 52, 44], [280, 249, 89, 62], [418, 262, 61, 52], [537, 282, 70, 54], [629, 286, 80, 62], [358, 322, 76, 51], [469, 352, 95, 76], [549, 432, 59, 54], [452, 445, 59, 48], [503, 514, 53, 45]];
export const MOST = SMALL.length;
/** The order they come in: all over the grass and not from one side to the other. */
const ORDER = [5, 13, 9, 18, 3, 6, 17, 1, 16, 10, 8, 19, 4, 15, 0, 12, 7, 20, 2, 11, 14, 21];

type Layer = 'whole' | 'stone' | 'soil' | 'grass' | 'small';
const pictures = new Map<Layer, Promise<HTMLImageElement>>();
export function picture(name: Layer) { let had = pictures.get(name); if (!had) { had = (async () => { const image = new Image(); image.src = asset(`land-${name}.webp`); await image.decode(); return image; })(); pictures.set(name, had); had.catch(() => pictures.delete(name)); } return had; }
export type Land = Partial<Record<Layer, HTMLImageElement>>;
export async function layers(grows: boolean): Promise<Land> { const names: Layer[] = grows ? ['whole', 'small', 'stone', 'soil', 'grass'] : ['whole', 'small']; const all = await Promise.all(names.map(picture)); return Object.fromEntries(names.map((name, i) => [name, all[i]])); }

const go = (t: number, from: number, long: number, a: number, b: number, e: Curve) => mix(a, b, curve(e, clamp((t - from) / long)));
/** How long it takes until the ground is there, and until the last small flower has opened. */
export const LAID = 1.62; const NEXT = 0.05;

/** The land `t` seconds after it began to come, `wide` on the page, with `count` of the small flowers. It is one picture once it lies. */
export function paintLand(brush: CanvasRenderingContext2D, land: Land, x: number, y: number, wide: number, t: number, count: number, opened: readonly number[]) {
  const k = wide / PAPER.width; const { whole, stone, soil, grass, small } = land; brush.save(); brush.translate(x, y); brush.scale(k, k); const put = (image: HTMLImageElement, dy: number, alpha: number) => { if (alpha <= 0.01) return; brush.globalAlpha = alpha; brush.drawImage(image, 0, dy, PAPER.width, PAPER.height); };
  let rise = 0;
  if (t < LAID && stone && soil && grass) {
    // The stone comes up, the soil falls on it and the grass on both; each gives a little under the next.
    const give = [0.96, 1.36].reduce((sum, at) => sum + (t < at + 0.07 ? go(t, at, 0.07, 0, 9, 'o') : go(t, at + 0.07, 0.22, 9, 0, 'io')), 0); const drop = (at: number) => (t < at + 0.36 ? go(t, at, 0.36, -210, 0, 'dn') : t < at + 0.46 ? go(t, at + 0.36, 0.1, 0, -9, 'o') : go(t, at + 0.46, 0.12, -9, 0, 'io'));
    put(stone, go(t, 0.15, 0.7, 150, 0, 'o') + give, go(t, 0.15, 0.3, 0, 1, 'l')); put(soil, drop(0.6) + give, go(t, 0.6, 0.16, 0, 1, 'l')); rise = drop(1) + give; put(grass, rise, go(t, 1, 0.16, 0, 1, 'l'));
  } else if (whole) put(whole, 0, 1);
  brush.globalAlpha = 1; if (small) ORDER.slice(0, MOST).forEach((which, i) => {
    if (i >= count) return; const [a, b, w, h] = SMALL[which]; const size = Math.min(go(t, LAID - 0.07 + i * NEXT, 0.34, 0, 1, 'b'), go(opened[i] ?? 9, 0, 0.4, 0, 1, 'b')); if (size <= 0.01) return;
    const mx = a + w / 2; const my = b + h / 2; brush.drawImage(small, a, b, w, h, mx - (w * size) / 2, my - (h * size) / 2 + rise, w * size, h * size);
  }); brush.restore();
}
/** The grass alone with its small flowers, each since when it opens, where his first page has the same land in another picture. */
export function paintSmall(brush: CanvasRenderingContext2D, grass: HTMLImageElement, small: HTMLImageElement, wide: number, since: readonly number[], long: number) {
  const k = wide / PAPER.width; brush.save(); brush.scale(k, k); brush.drawImage(grass, 0, 0, PAPER.width, PAPER.height);
  ORDER.forEach((which, i) => { const [a, b, w, h] = SMALL[which]; const size = go(since[i] ?? 9, 0, long, 0, 1, 'b'); if (size > 0.01) brush.drawImage(small, a, b, w, h, a + (w * (1 - size)) / 2, b + (h * (1 - size)) / 2, w * size, h * size); }); brush.restore();
}
