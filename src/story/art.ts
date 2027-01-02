/** The small pictures that lie on cubes: his flowers, painted once with the page's colours, each on its own square of one paper. */
import { bent, head, petalsOf } from '../own/flower.ts';
import { flowerColours } from '../own/colour.ts';
import { BLOOM } from '../own/signs.ts';
import type { GL } from '../soon/gl.ts';

const SIDE = 128; const ROOM = 3;
/** The flower of a validator lies over its cube and a little over its neighbours; the white one fills its cube; the third is that one while it is still closed. */
export const ART = { validator: 0, white: 1, bud: 2 } as const;
/** How large a picture is on its cube. */
export const LARGE = { validator: (1.35 * SIDE) / (SIDE - 2 * ROOM), white: (1.42 * SIDE) / (SIDE - 2 * ROOM), bud: (1.42 * SIDE) / (SIDE - 2 * ROOM) } as const;
export const paperOf = (which: number): readonly [number, number, number, number] => [which / 4, 0, (which + 1) / 4, 1];

export function art(gl: GL, had: WebGLTexture | null, place: Element): WebGLTexture {
  const paper = document.createElement('canvas'); paper.width = SIDE * 4; paper.height = SIDE; const pen = paper.getContext('2d'); const made = had ?? gl.createTexture();
  if (pen) {
    const style = getComputedStyle(place); const colour = (name: string) => style.getPropertyValue(name).trim(); const inner = SIDE - 2 * ROOM;
    pen.save(); pen.translate(ROOM, ROOM); pen.scale(inner / 102.08, inner / 102.08); pen.translate(1.04, 1.04); pen.lineWidth = 2.7; pen.lineJoin = 'round'; pen.strokeStyle = colour('--bloom-line'); pen.fillStyle = colour('--full'); for (const d of BLOOM.petals) { const path = new Path2D(d); pen.fill(path); pen.save(); pen.clip(path); pen.stroke(path); pen.restore(); } pen.restore();
    const colours = flowerColours(place); const petals = petalsOf(8); for (const [which, open] of [[ART.white, 1.1], [ART.bud, 0.42]] as const) { pen.save(); pen.translate(SIDE * which + SIDE / 2, SIDE / 2); head(pen, { kind: { n: 8, tint: 'white' }, petals, bends: petals.map(({ lift }) => bent(lift, open)), rx: 0, ry: 0, heart: 1 }, inner / 2 / 134, colours, null, true); pen.restore(); }
  }
  gl.bindTexture(gl.TEXTURE_2D, made); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value); return made;
}
