/**
 * His stones as things. Every tone he gave a stone is a face of it: where two
 * tones meet there is an edge, and how steep a face is follows from how much
 * light he let fall on it. Seen from the front it is his drawing, point for
 * point, with the grain he laid over it.
 */
import { form, numbers, program, show, type GL, type Program } from '../soon/gl.ts';
import { LEAVES, VINES } from './vines.ts'; import shapeFile from './art/stones.gz?url'; import grainFile from './art/grain.webp?url';

export type Stone = readonly [name: string, x: number, y: number, wide: number, high: number, level: number, thick: number, back: number, points: number, faces: number, pointsLight: number, facesLight: number, rims: number];
type Head = { scale: number; light: readonly [number, number]; points: number; faces: number; sides: number; stones: readonly Stone[] };
export type Cut = { head: Head; points: Int16Array; kinds: Uint8Array; order: Uint32Array; grain: ImageBitmap };
const bytes = async (file: string) => { const packed = new Uint8Array(await (await fetch(file)).arrayBuffer()); return packed[0] === 0x1f && packed[1] === 0x8b ? new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : packed.buffer; };
/** The file has every point once. A face has one tone, so its points are its own here; and from one rim of a stone to the other goes its side, a face for every edge. */
export function cut(list: ArrayBuffer): Omit<Cut, 'grain'> {
  const long = new DataView(list).getUint32(0, true); const head = JSON.parse(new TextDecoder().decode(new Uint8Array(list, 4, long))) as Head; let at = 4 + long; const next = <T>(read: (from: number) => T, size: number) => { const made = read(at); at += (size + 3) & ~3; return made; };
  const { points: n, faces, sides } = head; const sum = (steps: Int16Array, from: number, to: number) => { const out = new Int32Array(to - from); let value = 0; for (let i = from; i < to; i += 1) { value += steps[i]; out[i - from] = value; } return out; }; const steps = next((from) => new Int16Array(list, from, n * 4), n * 8); const [X, Y, F, B] = [0, 1, 2, 3].map((i) => sum(steps, i * n, (i + 1) * n)); const corner = next((from) => sum(new Int16Array(list, from, faces * 3), 0, faces * 3), faces * 6); const edge = next((from) => new Uint16Array(list, from, sides), sides * 2); const tone = next((from) => new Uint8Array(list, from, faces), faces); const both = next((from) => new Uint8Array(list, from, sides), sides);
  const most = faces * 3 + sides * 6; const points = new Int16Array(most * 4); const kinds = new Uint8Array(most * 4); const order = new Uint32Array(faces * 3 + sides * 12); let made = 0; let drawn = 0; const put = (x: number, y: number, front: number, back: number, stone: number, dark: number, light: number, part: number) => { points.set([x, y, front, back], made * 4); kinds.set([stone, dark, light, part], made * 4); made += 1; return made - 1; };
  let point = 0; let face = 0; let side = 0;
  head.stones.forEach((stone, i) => {
    const first = point;
    for (const part of [0, 1] as const) {
      const [count, many] = [stone[8 + part * 2] as number, stone[9 + part * 2] as number]; const had = new Map<number, number>();
      for (let f = 0; f < many; f += 1, face += 1) for (let c = 0; c < 3; c += 1) { const v = corner[face * 3 + c]; const key = v * 8 + tone[face]; let mine = had.get(key); if (mine === undefined) { mine = put(X[point + v], Y[point + v], F[point + v], B[point + v], i, part ? 0 : tone[face], part ? tone[face] : 0, part); had.set(key, mine); } order[drawn] = mine; drawn += 1; }
      point += count;
    }
    const [thick, back] = [stone[6] * head.scale, stone[7]];
    for (let r = 0; r < stone[12]; r += 1) {
      const many = edge[side]; side += 1;
      for (let j = 0; j < many; j += 1) {
        const a = first + edge[side + j]; const b = first + edge[side + ((j + 1) % many)]; const dark = both[side + j] >> 3; const light = both[side + j] & 7; const ring = (share: number, deep: (v: number) => number) => [a, b].map((v) => put(X[v] * share, Y[v] * share, deep(v), deep(v), i, dark, light, 2));
        const rings = [ring(1, (v) => F[v]), ...(back === 1 ? [] : [ring(0.985, () => -thick / 2)]), ring(back, (v) => B[v])]; for (let k = 1; k < rings.length; k += 1) { const [[p, q], [s, t]] = [rings[k - 1], rings[k]]; order.set([p, s, q, q, s, t], drawn); drawn += 6; }
      }
      side += many;
    }
  });
  return { head, points: points.slice(0, made * 4), kinds: kinds.slice(0, made * 4), order: order.slice(0, drawn) };
}
export async function loadStones(): Promise<Cut> { const [list, grain] = await Promise.all([bytes(shapeFile), fetch(grainFile).then((file) => file.blob()).then((file) => createImageBitmap(file, { colorSpaceConversion: 'none' }))]); return { ...cut(list), grain }; }

/** What is kept of a stone, in rows of four numbers: how it is turned (a quaternion); where it has gone, in the drawing's points, and how far its new colour has come; and how much light goes by on it, and how far it may be from the others on the ring. */
const ROWS = 3; const MOST = 160;
const IN = `layout(location = 0) in vec4 aAt; layout(location = 1) in vec4 aKind; uniform sampler2D uStones; uniform sampler2D uBody; uniform vec4 uPlace; uniform vec2 uWide; uniform float uScale; uniform float uPlan; uniform float uWasPlan; uniform float uLevels;
flat out float worn; flat out vec2 tones; out vec2 grainAt; flat out float side; flat out vec4 more;
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  int i = int(aKind.x + .5); vec4 q = texelFetch(uStones, ivec2(i, 0), 0); vec4 go = texelFetch(uStones, ivec2(i, 1), 0); more = texelFetch(uStones, ivec2(i, 2), 0); vec4 body = texelFetch(uBody, ivec2(i, 0), 0); vec4 form = texelFetch(uBody, ivec2(i, 1), 0);
  vec4 a = aAt * uScale; vec3 p = a.xyz; float part = aKind.w; side = 0.; worn = go.z; if (part < 1.5 && part != (worn < .5 ? uWasPlan : uPlan)) { p = vec3(a.xy * form.y, a.w); side = 1.; } else if (part > 1.5) side = 2.;
  tones = vec2(aKind.y, aKind.z); grainAt = body.xy + p.xy + (side > .5 ? vec2(p.z * .83, p.z * .41) : vec2(0.)); vec3 c = vec3(0., 0., form.z); p = turn(q, vec3(p.x, -p.y, p.z) - c) + c; vec2 at = (body.xy + vec2(p.x, -p.y) + go.xy) * uPlace.z + uPlace.xy;
  gl_Position = vec4(at / uWide * 2. - 1., 1. - 2. * (body.z + .5 + clamp(p.z / 620., -.48, .48)) / uLevels, 1.); gl_Position.y *= -1.; gl_Position.z *= .98;
}`;
const OUT = `flat in float worn; flat in vec2 tones; in vec2 grainAt; flat in float side; flat in vec4 more; out vec4 colour; uniform sampler2D uGrain; uniform vec3 uTones[7]; uniform float uPlan; uniform float uNear; uniform vec3 uWas[7]; uniform float uWasPlan; uniform float uWasNear;
/** Turns a colour round the ring by so little. */
vec3 beside(vec3 c, float a) { vec3 k = vec3(.57735); return c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1. - cos(a)); }
/** What a tone of one of his two drawings is in the colours of a ground. */
vec3 wears(vec3 all[7], float plan, float near, float g) { float t = plan > .5 ? tones.y : tones.x; if (t < .5) t = plan > .5 ? max(1., tones.x - 1.) : min(6., tones.y + 1.); int i = int(t + .5); vec3 c = mix(all[0], mix(all[i], all[min(6, i + 1)], more.y), g); return near > 0. ? beside(c, more.w * near) : c; }
void main() {
  // While it takes another colour that comes through its grain.
  float g = texture(uGrain, grainAt / 466.).r; vec3 c = worn > 0. ? wears(uTones, uPlan, uNear, g) : vec3(0.); if (worn < 1.) c = mix(wears(uWas, uWasPlan, uWasNear, g), c, smoothstep(0., 1., clamp(worn * 1.4 - (1. - g) * .4, 0., 1.))); colour = vec4(c, 1.);
}`;
/** A vine goes where its stone goes: all of it where it lies around the stone, and the more the nearer it comes to it where it hangs between the stone and the land. Its other end goes where the land goes. */
/** The first of the six stones that the land holds: they lie one after the other. */ const FIRST = 89;
const VINE_IN = `layout(location = 0) in vec4 aAt; layout(location = 1) in vec4 aOut; layout(location = 2) in vec3 aKind; uniform sampler2D uStones; uniform sampler2D uBody; uniform vec4 uPlace; uniform vec2 uWide; uniform float uLevels; uniform vec2 uEnds[6]; uniform float uTime; flat out float leaf; out float lit;
vec3 turn(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  int i = int(aKind.x + .5); vec4 q = texelFetch(uStones, ivec2(i, 0), 0); vec4 go = texelFetch(uStones, ivec2(i, 1), 0); vec4 body = texelFetch(uBody, ivec2(i, 0), 0); vec4 form = texelFetch(uBody, ivec2(i, 1), 0); leaf = aKind.z; float t = aAt.w; bool around = aKind.y > .5; lit = aOut.w;
  vec3 c = vec3(body.xy, form.z); vec3 p = aAt.xyz + aOut.xyz; vec3 v = vec3(p.x - c.x, c.y - p.y, p.z - c.z); vec3 r = turn(q, v); vec3 with = vec3(body.x + r.x + go.x, body.y - r.y + go.y, r.z + form.z);
  if (!around) { vec3 far = with - p; vec2 near = uEnds[i - ${FIRST}]; float w = t * t * (3. - 2. * t); p.xy += near * (1. - w) + far.xy * w; p.y += sin(3.14159 * t) * (sin(uTime * 1.1 + aKind.x) * .55 + (abs(far.x) + abs(far.y)) * .12); with = p; }
  vec2 at = with.xy * uPlace.z + uPlace.xy; float level = around ? body.z : uLevels - 1.; gl_Position = vec4(at / uWide * 2. - 1., 1. - 2. * (level + .5 + clamp((with.z + 2.) / 620., -.48, .48)) / uLevels, 1.); gl_Position.y *= -1.; gl_Position.z *= .98;
}`;
const VINE_OUT = `flat in float leaf; in float lit; out vec4 colour; uniform vec3 uVine; uniform vec3 uLeaf; void main() { vec3 c = leaf > .5 ? uLeaf : uVine; colour = vec4(c * (1. - .16 * smoothstep(.1, .9, lit)), 1.); }`;
/** The tones of his two drawings, from the deepest to the one the light falls on, after the one the grain is made of. */
export type Three = readonly [number, number, number];
const grey = (all: readonly number[]): Three[] => all.map((v) => [v / 255, v / 255, v / 255]);
export const BLACK = grey([38, 38, 64, 102, 152, 177, 255]); export const WHITE = grey([120, 163, 204, 224, 246, 253, 253]);

/** The colours of the stones on a ground: which of his two drawings they are, the grain and after it their six tones, and how far one stone may be from the next on the ring. */
export type Tones = { plan: 0 | 1; list: readonly Three[]; near: number };
const NONE = new Float32Array(12); const VINE: Three = [174 / 255, 137 / 255, 168 / 255]; const LEAF: Three = [158 / 255, 172 / 255, 138 / 255];

export class Stones {
  private readonly gl: GL; private readonly one: Program; private readonly form_: WebGLVertexArrayObject; private readonly rows: WebGLTexture; private readonly body: WebGLTexture; private readonly grain: WebGLTexture; private readonly vine: Program; private readonly vines: WebGLVertexArrayObject; private long: readonly [number, number] = [0, 0]; readonly head: Head; /** Four numbers a stone and row. */ readonly now = new Float32Array(MOST * ROWS * 4); private readonly levels: number;
  private readonly count: number;
  constructor(gl: GL, { head, points, kinds, order, grain }: Cut) {
    this.gl = gl; this.head = head; this.one = program(gl, IN, OUT); this.levels = 1 + Math.max(...head.stones.map((stone) => stone[5])); this.count = order.length;
    this.form_ = form(gl, [[numbers(gl, points), [{ at: 0, size: 4, type: gl.SHORT }]], [numbers(gl, kinds), [{ at: 1, size: 4, type: gl.UNSIGNED_BYTE }]]], order);
    const sheet = (data: Float32Array, rows: number) => { const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MOST, rows, 0, gl.RGBA, gl.FLOAT, data); for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST); for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE); return made; };
    const body = new Float32Array(MOST * 2 * 4); head.stones.forEach(([, x, y, , , level, thick, back], i) => { body.set([x, y, level, 0], i * 4); body.set([thick, back, back === 1 ? 0 : -thick / 2, 0], (MOST + i) * 4); this.now[i * 4 + 3] = 1; this.now[(MOST + i) * 4 + 2] = 1; this.now[(MOST * 2 + i) * 4 + 3] = (((i * 37) % 17) / 8 - 1); }); this.rows = sheet(this.now, ROWS); this.body = sheet(body, 2);
    this.vine = program(gl, VINE_IN, VINE_OUT); this.vines = this.grow();
    this.grain = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.grain); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, grain); gl.generateMipmap(gl.TEXTURE_2D); for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  /** The vines as things: round stems, and leaves that bend. */
  private grow(): WebGLVertexArrayObject {
    const at: number[] = []; const out: number[] = []; const kind: number[] = []; /** First what lies around the stones, and then what hangs between them and the land. */ const orders: readonly [number[], number[]] = [[], []]; const way = (vine: readonly number[], t: number) => { const f = Math.min(t * 12, 11.999); const i = Math.floor(f); const u = f - i; const point = (k: number) => { const j = 3 + Math.max(0, Math.min(12, k)) * 3; return [vine[j], vine[j + 1], vine[j + 2]] as const; }; const [a, b, c, d] = [point(i - 1), point(i), point(i + 1), point(i + 2)]; return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u)); };
    const put = (p: readonly number[], t: number, off: readonly number[], dark: number, vine: readonly number[], leaf: number) => { at.push(p[0], p[1], p[2], t); out.push(off[0], off[1], off[2], dark); kind.push(vine[0], vine[1], leaf); return at.length / 4 - 1; }; const net = (order: number[], first: number, rows: number, columns: number, round: boolean) => { for (let i = 0; i + 1 < rows; i += 1) for (let j = 0; j < (round ? columns : columns - 1); j += 1) { const a = first + i * columns + j; const b = first + i * columns + ((j + 1) % columns); order.push(a, a + columns, b, b, a + columns, b + columns); } };
    /** Both ends of a stem are round. */ const caps = [88, 62, 34].map((a) => (a * Math.PI) / 180);
    for (const vine of VINES) {
      const first = at.length / 4; const n = 26; const rings = [...caps.map((a) => [0, -a] as const), ...Array.from({ length: n }, (_, i) => [i / (n - 1), 0] as const), ...[...caps].reverse().map((a) => [1, a] as const)];
      for (const [t, a] of rings) { const p = way(vine, t); const q = way(vine, Math.min(1, t + 0.02)); const o = way(vine, Math.max(0, t - 0.02)); const [dx, dy] = [q[0] - o[0], q[1] - o[1]]; const d = Math.hypot(dx, dy) || 1; const r = vine[2] * Math.cos(a); const out = vine[2] * Math.sin(a); for (let j = 0; j < 8; j += 1) { const b = (j / 8) * Math.PI * 2; put(p, t, [(-dy / d) * Math.cos(b) * r + (dx / d) * out, (dx / d) * Math.cos(b) * r + (dy / d) * out, Math.sin(b) * r], Math.max(0, -Math.sin(b)) * Math.cos(a), vine, 0); } }
      net(orders[vine[1] ? 0 : 1], first, rings.length, 8, true);
    }
    for (const [which, t, bx, by, tx, ty, size] of LEAVES) { const wide = Math.abs(size); const vine = VINES[which]; const p = way(vine, t); const first = at.length / 4; const [dx, dy] = [tx - bx, ty - by]; const long = Math.hypot(dx, dy) || 1; for (let i = 0; i < 6; i += 1) { const u = i / 5; const half = (wide / 2) * 1.06 * Math.sin(Math.PI * Math.min(1, u * 0.96 + 0.03)) ** 0.62; for (let j = -1; j < 2; j += 1) put(p, t, [bx + dx * u - p[0] - (dy / long) * half * j, by + dy * u - p[1] + (dx / long) * half * j, (vine[2] * 0.9 + long * 0.34 * Math.sin(Math.PI * u * 0.7) - Math.abs(j) * wide * 0.16) * (size < 0 ? -0.5 : 1)], 0, vine, 1); } net(orders[vine[1] ? 0 : 1], first, 6, 3, false); }
    this.long = [orders[0].length, orders[1].length]; const { gl } = this; return form(gl, [[numbers(gl, new Float32Array(at)), [{ at: 0, size: 4 }]], [numbers(gl, new Float32Array(out)), [{ at: 1, size: 4 }]], [numbers(gl, new Float32Array(kind)), [{ at: 2, size: 3 }]]], new Uint16Array(orders.flat()));
  }
  /** `x`, `y` is where the drawing's own corner lies and `k` how large one of its points is, in points of the page; `was` is what those wear that have not taken their new colour yet. */
  paint(x: number, y: number, k: number, wide: readonly [number, number], tones: Tones, time: number, was = tones) {
    const { gl, one, head, count } = this; one.use(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.rows); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MOST, ROWS, gl.RGBA, gl.FLOAT, this.now); show(gl, 0, this.rows, one.at('uStones')); show(gl, 1, this.body, one.at('uBody')); show(gl, 2, this.grain, one.at('uGrain')); gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(one.at('uPlace'), x, y, k, 0); gl.uniform2f(one.at('uWide'), ...wide); gl.uniform1f(one.at('uScale'), 1 / head.scale); gl.uniform1f(one.at('uPlan'), tones.plan); gl.uniform1f(one.at('uLevels'), this.levels); gl.uniform3fv(one.at('uTones[0]'), new Float32Array(tones.list.slice(0, 7).flat())); gl.uniform1f(one.at('uNear'), tones.near); gl.uniform1f(one.at('uWasPlan'), was.plan); gl.uniform3fv(one.at('uWas[0]'), new Float32Array(was.list.slice(0, 7).flat())); gl.uniform1f(one.at('uWasNear'), was.near);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.form_); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0); this.winds(0, x, y, k, wide, time, null);
  }
  /** What hangs between the stones and the land lies over the edge of the land, as he drew it: so it comes after that. `ends` is how far the land has taken the end of each of them with it, in points of the drawing. */
  hangs(x: number, y: number, k: number, wide: readonly [number, number], time: number, ends: Float32Array) { const { gl } = this; gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); this.winds(1, x, y, k, wide, time, ends); }
  /** Where each of those begins on the land. */
  readonly ends = Array.from({ length: 6 }, (_, i) => { const vine = VINES.find(([stone, around]) => stone === FIRST + i && !around); return [vine?.[3] ?? 0, vine?.[4] ?? 0] as const; });
  private winds(which: 0 | 1, x: number, y: number, k: number, wide: readonly [number, number], time: number, ends: Float32Array | null) {
    const { gl, vine: one, long } = this; one.use(); show(gl, 0, this.rows, one.at('uStones')); show(gl, 1, this.body, one.at('uBody')); gl.activeTexture(gl.TEXTURE0); gl.uniform4f(one.at('uPlace'), x, y, k, 0); gl.uniform2f(one.at('uWide'), ...wide); gl.uniform1f(one.at('uLevels'), this.levels); gl.uniform2fv(one.at('uEnds[0]'), ends ?? NONE); gl.uniform1f(one.at('uTime'), time); gl.uniform3f(one.at('uVine'), ...VINE); gl.uniform3f(one.at('uLeaf'), ...LEAF); gl.bindVertexArray(this.vines); gl.drawElements(gl.TRIANGLES, long[which], gl.UNSIGNED_SHORT, which ? long[0] * 2 : 0); gl.bindVertexArray(null);
  }
}
