/** Faces as the text of an SVG, for the files that carry a drawing out of the page: the design file and the pictures of the tests. */
import type { Face } from './solid.ts';
import type { Tone } from './tones.ts';

const f = (v: number) => String(Math.round(v * 100) / 100);
/** `colour` says what a step is: a colour, or the name of a variable. */
export function svg(faces: readonly Face[], [x, y, w, h]: readonly [number, number, number, number], colour: (tone: Tone) => string, size?: [number, number], id = 'g'): string {
  let defs = ''; let count = 0;
  const shapes = faces.map((face) => {
    let fill = 'none';
    if (face.fill && 'tone' in face.fill) fill = colour(face.fill.tone);
    else if (face.fill) { const { from, to, stops } = face.fill; const name = `${id}${count++}`; defs += `<linearGradient id="${name}" gradientUnits="userSpaceOnUse" x1="${f(from[0])}" y1="${f(from[1])}" x2="${f(to[0])}" y2="${f(to[1])}">${stops.map((s) => `<stop offset="${Math.round(s.at * 1000) / 1000}" stop-color="${colour(s.tone)}"/>`).join('')}</linearGradient>`; fill = `url(#${name})`; }
    const stroke = face.line ? ` stroke="${colour(face.line.tone)}" stroke-width="${f(face.line.width)}" stroke-linecap="round" stroke-linejoin="round"` : '';
    return `<path id="${face.name}" d="${face.d}" fill="${fill}"${stroke}${face.glow !== undefined && face.glow < 1 ? ` opacity="${f(face.glow)}"` : ''}/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size?.[0] ?? w}" height="${size?.[1] ?? h}" viewBox="${x} ${y} ${w} ${h}" fill="none">${defs ? `<defs>${defs}</defs>` : ''}${shapes}</svg>`;
}
