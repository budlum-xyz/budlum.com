/** Shapes as the text of an SVG: for the design file, the app and the tests. */
import type { Paint, Shape } from './shapes.ts';

const f = (v: number) => String(Math.round(v * 100) / 100);
export function inner(shapes: readonly Shape[], colour: (paint: Paint) => string, id = 'w'): string {
  let defs = ''; let count = 0;
  const body = shapes.map((one) => {
    let fill = 'none';
    if (typeof one.fill === 'string') fill = colour(one.fill);
    else if (one.fill) { const { from, to, stops } = one.fill; const name = `${id}${count++}`; defs += `<linearGradient id="${name}" gradientUnits="userSpaceOnUse" x1="${f(from[0])}" y1="${f(from[1])}" x2="${f(to[0])}" y2="${f(to[1])}">${stops.map(([at, paint]) => `<stop offset="${at}" stop-color="${colour(paint)}"/>`).join('')}</linearGradient>`; fill = `url(#${name})`; }
    return `<path d="${one.d}" fill="${fill}"${one.holes ? ' fill-rule="evenodd"' : ''}${one.line ? ` stroke="${colour(one.line)}" stroke-width="${f(one.wide ?? 1)}" stroke-linecap="round" stroke-linejoin="round"` : ''}${one.alpha !== undefined && one.alpha < 1 ? ` opacity="${f(one.alpha)}"` : ''}/>`;
  }).join('');
  return (defs ? `<defs>${defs}</defs>` : '') + body;
}
export const svg = (shapes: readonly Shape[], [x, y, w, h]: readonly [number, number, number, number], colour: (paint: Paint) => string, size: readonly [number, number] = [w, h]) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}" viewBox="${x} ${y} ${w} ${h}" fill="none">${inner(shapes, colour)}</svg>`;
