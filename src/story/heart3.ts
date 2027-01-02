/**
 * The last thing one sees: his heart, cube by cube as he laid it, with a white
 * flower on every cube but those at its edge. It is made of the ground itself.
 * The cubes that lie there step together, each by half of itself towards the
 * middle: so it stands exactly in the middle of the page, and has half a cube
 * of room all round. Then they fill, and the flowers open. It beats, and where
 * the mouse is they turn to it.
 */
import type { Cells } from '../own/cells.ts';
import type { Hole } from '../own/ground.ts';
import { curve } from '../own/time.ts';
import { clamp } from '../soon/math.ts';
import { form, numbers, program, show, type GL, type Program } from '../soon/gl.ts';
import { ART, LARGE, paperOf } from './art.ts';
import { DRAWN } from './sheet.ts';
import type { Shades } from './shades.ts';

/** From which column to which each row of it goes. A phone has room for a smaller one, and one that lies on its side for the smallest. */
type Plan = { wide: number; rows: readonly (readonly (readonly [number, number])[])[] };
const LARGE_ONE: Plan = { wide: 21, rows: [[[4, 7], [13, 16]], [[3, 8], [12, 17]], [[2, 9], [11, 18]], [[1, 19]], [[0, 20]], [[0, 20]], [[0, 20]], [[0, 20]], [[0, 20]], [[1, 19]], [[2, 18]], [[3, 17]], [[4, 16]], [[5, 15]], [[6, 14]], [[7, 13]], [[8, 12]], [[9, 11]], [[10, 10]]] };
const SMALL_ONE: Plan = { wide: 15, rows: [[[2, 5], [9, 12]], [[1, 6], [8, 13]], [[0, 14]], [[0, 14]], [[0, 14]], [[0, 14]], [[1, 13]], [[2, 12]], [[3, 11]], [[4, 10]], [[5, 9]], [[6, 8]], [[7, 7]]] };
const LEAST_ONE: Plan = { wide: 11, rows: [[[1, 3], [7, 9]], [[0, 4], [6, 10]], [[0, 10]], [[0, 10]], [[1, 9]], [[2, 8]], [[3, 7]], [[4, 6]], [[5, 5]]] };
/** One cube of the ground that becomes one of the heart. */
export type Part = { /** Where it lies in the ground. */ c: number; r: number; /** Which way it steps, by half of itself. */ dx: 1 | -1; dy: 1 | -1; /** A flower opens on it: not at the edge of the heart, and only once where two cubes have become one. */ flower: boolean; /** How far it is from the middle, from 0 to 1. */ far: number; /** When its turn is. */ order: number };
const SIZE = 9;

/** Which cubes of a screen become the heart, and how each of them goes. */
export function heartOf({ columns, rows, phone }: Cells): Part[] {
  const plan = rows < 22 ? LEAST_ONE : phone || columns < 30 || rows < 27 ? SMALL_ONE : LARGE_ONE; const high = plan.rows.length; const left = columns / 2 - plan.wide / 2; const top = Math.round((rows - (phone ? 6 : 3) - high) / 2) + 1.5; const key = (x: number, y: number) => Math.round(y * 2) * 1000 + Math.round(x * 2);
  const there = new Map<number, readonly [number, number]>(); plan.rows.forEach((parts, r) => parts.forEach(([a, b]) => { for (let c = a; c <= b; c += 1) there.set(key(left + c, top + r), [c, r]); })); const middle = [(plan.wide - 1) / 2, high * 0.42]; const most = plan.wide * 0.62; const used = new Set<number>(); const out: Part[] = [];
  for (let r = Math.floor(top) - 1; r <= top + high + 1; r += 1) for (let c = Math.floor(left) - 1; c <= left + plan.wide + 1; c += 1) {
    // To the middle where it can, and otherwise to whichever part of the heart lies over it.
    const sx = c + 0.5 < columns / 2 ? 1 : -1; const sy = r + 0.5 < top + high / 2 ? 1 : -1; const way = ([[sx, sy], [sx, -sy], [-sx, sy], [-sx, -sy]] as const).find(([x, y]) => there.has(key(c + x / 2, r + y / 2))); if (!way) continue; const to = key(c + way[0] / 2, r + way[1] / 2); const [x, y] = there.get(to) ?? [0, 0]; const inner = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => there.has(key(left + x + dx, top + y + dy)));
    const far = clamp(Math.hypot(x - middle[0], y - middle[1]) / most); out.push({ c, r, dx: way[0] as 1 | -1, dy: way[1] as 1 | -1, flower: inner && !used.has(to), far, order: clamp(far * 0.86 + (((x * 7 + y * 13) % 11) / 11) * 0.14) }); used.add(to);
  }
  return out;
}

/** The same as places in the ground, for a page that only has to leave them free. */
export function heartHoles(size: Cells): Hole[] { const rows = new Map<number, number[]>(); for (const { c, r } of heartOf(size)) rows.set(r, [...(rows.get(r) ?? []), c]); return [...rows].flatMap(([r, all]) => all.sort((a, b) => a - b).reduce<Hole[]>((out, c) => { const last = out.at(-1); if (last && last[0] + last[2] === c) out[out.length - 1] = [last[0], r, last[2] + 1, 1]; else out.push([c, r, 1, 1]); return out; }, [])); }

const IN = `layout(location = 0) in vec4 aPlace; layout(location = 1) in vec4 aLook; layout(location = 2) in float aMoved; uniform vec2 uWide; uniform float uOver; out vec2 at; flat out vec4 look; flat out vec2 wide; flat out float moved;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec2 one = aPlace.zw - aPlace.xy; vec2 p = mix(aPlace.xy, aPlace.zw, c); if (uOver > 0.) { vec2 d = (c - .5) * one.x * uOver * aLook.y; float a = aLook.z; p = (aPlace.xy + aPlace.zw) * .5 + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); } at = c; look = aLook; wide = one; moved = aMoved; gl_Position = vec4(p / uWide * 2. - 1., 0., 1.); gl_Position.y *= -1.; }`;
const OUT = `in vec2 at; flat in vec4 look; flat in vec2 wide; flat in float moved; out vec4 colour; uniform vec4 uFull; uniform vec4 uFullLine; uniform vec4 uOpen; uniform vec4 uLine; ${DRAWN}
void main() {
  float one = 1. / wide.x; float k = look.x; float thick = max(1., floor(uFine / 2. + .5)); vec2 p = at * wide; float own = float(p.x < thick || p.y < thick); float other = float(p.x >= wide.x - thick || p.y >= wide.y - thick); float petals = petalLine(at, one);
  float line = max(max(own, other * max(step(1.5, uFine), clamp(moved * 3., 0., 1.))), petals) * uLine.a; vec4 c = vec4(uLine.rgb * line, line);
  // First its petals, as any cube of the ground opens, and then all of it.
  float opens = petal(at, mix(.3, 1., clamp(k * 2.4, 0., 1.)), one) * clamp(k * 4., 0., 1.); float all = smoothstep(.4, 1., k); vec2 q = abs(at - .5); float square = clamp((mix(.3, .5, all) - max(q.x, q.y)) / one + .5, 0., 1.) * smoothstep(.4, .6, k); float there = max(opens * mix(uOpen.a, 1., smoothstep(.2, .6, k)), square);
  vec3 full = mix(uFull.rgb, uFullLine.rgb, max(max(own, other), petals * .8) * uFullLine.a * all); full *= 1. + .05 * (.5 - at.y) + look.w; colour = c * (1. - there) + vec4(full, 1.) * there;
}`;
const FLOWER = `in vec2 at; flat in vec4 look; flat in vec2 wide; flat in float moved; out vec4 colour; uniform sampler2D uPaper; uniform vec4 uWhich; uniform vec4 uBud; void main() { vec4 a = texture(uPaper, mix(uWhich.xy, uWhich.zw, at)); vec4 b = texture(uPaper, mix(uBud.xy, uBud.zw, at)); float open = smoothstep(.35, .8, look.y); colour = mix(b, a, open) * clamp(look.y * 5., 0., 1.); }`;

export class Heart {
  private readonly gl: GL; private readonly one: Program; private readonly flower: Program; private readonly list: WebGLBuffer; private readonly form_: WebGLVertexArrayObject; parts: Part[] = []; private data = new Float32Array(0); private feels: Float32Array = new Float32Array(0); private key = '';
  constructor(gl: GL) { this.gl = gl; this.one = program(gl, IN, OUT); this.flower = program(gl, IN, FLOWER); this.list = numbers(gl, 4, true); this.form_ = form(gl, [[this.list, [{ at: 0, size: 4, step: SIZE * 4, each: true }, { at: 1, size: 4, step: SIZE * 4, from: 16, each: true }, { at: 2, size: 1, step: SIZE * 4, from: 32, each: true }]]]); }
  lies(size: Cells) { const key = `${size.columns} ${size.rows}`; if (key === this.key) return; this.key = key; this.parts = heartOf(size); this.data = new Float32Array(this.parts.length * SIZE); this.feels = new Float32Array(this.parts.length); }
  /** `comes` is how much of it is there, and `low` how far down the ground still is that it lies in. */
  paint(size: Cells, comes: number, low: number, t: number, o: { columns: number; /** Takes down which cubes have left their place in the ground. */ left: Set<number>; fine: number; shades: Shades; petals: WebGLTexture; paper: WebGLTexture; pointer: { x: number; y: number } | null; still: boolean; dt: number }) {
    this.lies(size); if (comes <= 0 || low >= size.height) return; const { gl, parts, data } = this; const { cell, row } = size; const { fine, shades, pointer, still, dt } = o; const beat = still ? 0 : (t % 2.8) / 2.8; const down = Math.round(low * fine); const X = (c: number) => Math.round(c * cell * fine); const Y = (r: number) => Math.round(r * row * fine) + down;
    parts.forEach((one, i) => {
      const v = clamp((comes * 1.5 - one.order * 0.7) / 0.36); const steps = curve('io', clamp(v / 0.82)); const fill = curve('s', clamp((v - 0.16) / 0.84)); const opens = one.flower ? clamp((comes * 1.5 - 0.3 - one.order * 0.76) / 0.42) : 0; const a = one.dx / 2; const b = one.dy / 2; const go = (from: number, to: number) => (steps >= 1 ? to : from + (to - from) * steps);
      const left = go(X(one.c), X(one.c + a)); const top = go(Y(one.r), Y(one.r + b)); const right = go(X(one.c + 1), X(one.c + 1 + a)); const bottom = go(Y(one.r + 1), Y(one.r + 1 + b)); const x = (left + right) / 2 / fine; const y = (top + bottom) / 2 / fine;
      const d = pointer && !still ? Math.hypot(pointer.x - x, pointer.y - y) / cell : 99; const near = clamp(1 - d / 2.6); if (steps > 0) o.left.add(one.r * o.columns + one.c); else o.left.delete(one.r * o.columns + one.c); this.feels[i] += (near - this.feels[i]) * (1 - Math.exp(-dt * (near > this.feels[i] ? 16 : 3.4))); const felt = this.feels[i];
      // It beats twice and rests: each beat goes from the middle to the edge.
      const pulse = comes < 1 ? 0 : [0.02, 0.15].reduce((sum, when, k) => { const u = (beat - when - one.far * 0.1) / 0.12; return sum + (u > 0 && u < 1 ? Math.sin(u * Math.PI) * (k ? 0.6 : 1) : 0); }, 0); const large = opens <= 0 ? 0 : curve('b', opens) * (1 + 0.1 * pulse + 0.26 * felt);
      data.set([left, top, right, bottom, fill, large, -(1 - curve('o', opens)) * 0.9 + felt * 0.55 + Math.sin(t * 0.7 + i * 1.7) * (still ? 0 : 0.035), pulse * 0.045 + felt * 0.05, steps], i * SIZE);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.list); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.form_);
    const wide = [Math.round(size.width * fine), Math.round(size.height * fine)] as const; const { one, flower } = this; one.use(); gl.uniform2f(one.at('uWide'), ...wide); gl.uniform1f(one.at('uOver'), 0); gl.uniform1f(one.at('uFine'), fine); for (const [name, colour] of [['uFull', shades.full], ['uFullLine', shades.fullLine], ['uOpen', shades.open], ['uLine', shades.line]] as const) gl.uniform4fv(one.at(name), colour); show(gl, 0, o.petals, one.at('uPetals')); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, parts.length);
    flower.use(); gl.uniform2f(flower.at('uWide'), ...wide); gl.uniform1f(flower.at('uOver'), LARGE.white * 0.94); gl.uniform4f(flower.at('uWhich'), ...paperOf(ART.white)); gl.uniform4f(flower.at('uBud'), ...paperOf(ART.bud)); show(gl, 0, o.paper, flower.at('uPaper')); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, parts.length); gl.bindVertexArray(null);
  }
}
