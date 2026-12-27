/**
 * One of the four, as the drawings have them: a mesh with the picture of the
 * drawing on it and the drawn line round it. The book opens at its spine, one
 * page more than the one before; hair and face go with the cover they lie on.
 */
import { BONES, type Build } from './gait.ts';
import { dress, form, numbers, picture, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { M34 } from './math.ts';

type Head = Build & { v: number; i: number; mid: [number, number, number]; half: number; eye: Partial<Record<'sag' | 'sol', number[]>> };
/** What a file holds: how the figure is built, and lists of numbers, each written as the way from the one before. */
export type Shape = { head: Head; place: Int16Array; normal: Int8Array; on: Uint16Array; bone: Uint8Array; ink: Uint8Array; order: Uint16Array };
export function read(raw: ArrayBuffer): Shape {
  const size = new DataView(raw).getUint32(0, true); const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Head; const bytes = new Uint8Array(raw, 4 + size); let from = 0; const { v, i } = head;
  const small = (n: number) => { const out = new Uint8Array(v * n); for (let k = 0; k < n; k++) { let last = 0; for (let a = 0; a < v; a++) { last = (last + bytes[from + a]) & 255; out[a * n + k] = last; } from += v; } return out; };
  const large = (n: number) => { const out = new Int32Array(v * n); for (let k = 0; k < n; k++) { let last = 0; for (let a = 0; a < v; a++) { const z = bytes[from + a] | (bytes[from + v + a] << 8); last = (last + ((z >>> 1) ^ -(z & 1))) & 0xffff; out[a * n + k] = last; } from += v * 2; } return out; };
  const place = Int16Array.from(large(3)); const normal = new Int8Array(small(3).buffer); const on = Uint16Array.from(large(2)); const bone = small(4); const ink = small(4); const order = new Uint16Array(i); let newest = 0;
  for (let a = 0; a < i; a++) { const back = bytes[from + a] | (bytes[from + i + a] << 8); order[a] = newest - back; if (!back) newest += 1; }
  return { head, place, normal, on, bone, ink, order };
}
async function open(url: string): Promise<Shape> {
  const answer = await fetch(url); if (!answer.ok || !answer.body) throw new Error(`${url}: ${answer.status}`); const packed = new Uint8Array(await answer.arrayBuffer());
  // A server may have unpacked it already.
  if (packed[0] !== 0x1f || packed[1] !== 0x8b) return read(packed.buffer); return read(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
async function image(url: string): Promise<HTMLImageElement> { const one = new Image(); one.decoding = 'async'; one.src = url; await one.decode(); return one; }

const VERTEX = `layout(location=0) in vec3 aPlace; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aOn; layout(location=3) in uvec4 aBone; layout(location=4) in vec4 aInk;
uniform vec4 bones[${BONES * 3}]; uniform mat4 view; uniform vec4 root[3]; uniform vec4 mid; uniform vec4 book; uniform vec4 open; uniform vec4 layer; uniform vec4 hair; uniform vec2 hairAt; uniform vec4 pen; uniform vec3 eye; uniform float sole; uniform float bare;
out vec2 on; flat out vec3 ink; out vec3 was; out float deep; flat out int kind; out float far; out vec3 world;
vec3 move(int i, vec3 p) { vec4 q = vec4(p, 1.); return vec3(dot(bones[i * 3], q), dot(bones[i * 3 + 1], q), dot(bones[i * 3 + 2], q)); }
void main() {
  vec3 p = aPlace * mid.w + mid.xyz; was = p; p.y -= sole; kind = int(aBone.w); on = aOn; if (bare > .5 && kind > 0) { gl_Position = vec4(2., 2., 2., 1.); return; } ink = aInk.rgb; deep = 9.;
  if (kind == 2) { p.xy = layer.xy + (p.xy - layer.xy) * (1. + layer.z * vec2(1., .72)); p.z *= 1. + layer.w; }
  else if (kind > 0) {
    // How far this lies from the layer, and with it how far it opens. A cover is stiff; a page hangs behind a little.
    float side = sign(p.z); float t = clamp((abs(p.z) - book.z) / (book.w - book.z), 0., 1.); float a = side > 0. ? open.x : open.y; float along = max(0., p.x - book.x); float u = along / book.y; float bow = kind == 4 ? open.z * sin(3.1416 * u) * t : 0.;
    if (kind == 4) { a *= t * .94 + .06 * t * t; deep = min(min(p.y - layer.y + hairAt.y, layer.y + hairAt.y - p.y), book.x + book.y - p.x); } else a *= t;
    p.z += side * (along * sin(a) + bow); p.x -= along * (1. - cos(a));
    if (kind == 3) { float low = 1. - smoothstep(hairAt.x - 22., hairAt.x, p.y); float out_ = smoothstep(book.w * .8, book.w + 2.2, abs(p.z)) * .5 + smoothstep(book.x + book.y - 1., book.x + book.y + 4., p.x) + 1. - smoothstep(book.x - 4., book.x + 1., p.x); float w = low * low * min(1.4, .35 + out_); p += vec3(hair.x, hair.y * .5, hair.z) * w; p.y += hair.y * .22; }
  }
  float w = float(aBone.z) / 255.; vec3 q = mix(move(int(aBone.x), p), move(int(aBone.y), p), w); vec4 r = vec4(q, 1.); vec3 at = vec3(dot(root[0], r), dot(root[1], r), dot(root[2], r));
  far = distance(at, eye);
  if (pen.x > 0.) { vec3 n = mix(move(int(aBone.x), aNormal) - move(int(aBone.x), vec3(0.)), move(int(aBone.y), aNormal) - move(int(aBone.y), vec3(0.)), w); vec4 m = vec4(n, 0.); n = normalize(vec3(dot(root[0], m), dot(root[1], m), dot(root[2], m))); float wide = aInk.a * .65 * pen.x; at += n * (wide > .002 ? max(wide, pen.y * far) : -.02) * pen.w; }
  world = at; gl_Position = view * vec4(pen.x > 0. ? at + normalize(at - eye) * aInk.a * .65 * pen.x * 1.9 : at, 1.);
}`;
const FRAGMENT = `in vec2 on; flat in vec3 ink; in vec3 was; in float deep; flat in int kind; in float far; in vec3 world; out vec4 colour;
uniform sampler2D art; uniform vec4 pen; uniform vec4 lid[2]; uniform vec3 lidOf[2]; uniform vec4 lidIn; uniform vec3 lidInk; uniform vec4 light; uniform vec4 fog; uniform vec2 fogAt; uniform float front; uniform float there;
void main() {
  if (pen.z > .5) { colour = vec4(1.); return; }
  vec3 c = pen.x > 0. ? ink : texture(art, on).rgb;
  // Between two pages it is darker the further in one looks.
  if (kind == 4 && pen.x == 0.) c *= mix(.66, 1., exp(-max(0., deep) * .34)) ;
  if (kind == 1 && was.z > front && pen.x == 0. && lidIn.x > .001) for (int i = 0; i < 2; i++) { vec4 b = lid[i]; if (b.z <= b.x) continue; vec2 m = .5 * (b.xy + b.zw), h = .5 * (b.zw - b.xy); vec2 q = (was.xy - m) / h; if (abs(q.x) > 1.06 || abs(q.y) > 1.04) continue; float edge = mix(1.05, -.62, lidIn.x) - .2 * (1. - q.x * q.x) * lidIn.x; float d = (q.y - edge) * h.y; if (d > 0.) c = texture(art, lidIn.yz).rgb; c = mix(c, lidInk, (1. - smoothstep(.16, .3, abs(d))) * step(abs(q.x), 1.)); }
  // The light comes from above, and a little of the floor's colour comes back from below.
  float up = clamp(world.y / 34., 0., 1.); c *= mix(light.a, 1., smoothstep(0., .55, up)); c = mix(c, c * light.rgb, (1. - up) * .3);
  c = mix(c, fog.rgb, fog.a * (1. - exp(-pow(far / fogAt.x, 2.)))); colour = vec4(c, there);
}`;

export type Moment = { bones: Float32Array; root: M34; front: number; back: number; bow: number; press: number; hair: readonly [number, number, number]; blink: number };
export type Air = { light: readonly number[]; fog: readonly number[]; far: number };
/** What the figures are painted with: one program for all of them. */
export class Easels { readonly body: Program; readonly gl: GL; constructor(gl: GL) { this.gl = gl; this.body = program(gl, VERTEX, FRAGMENT); } }

export class Figure {
  readonly head: Head; private readonly mesh: WebGLVertexArrayObject; private art: WebGLTexture; private large = false; private readonly lidIn: [number, number]; private readonly lidInk: [number, number, number]; private readonly gl: GL; private readonly easels: Easels; private readonly big: string;
  private constructor(easels: Easels, shape: Shape, small: TexImageSource, big: string) {
    const { gl } = easels; this.gl = gl; this.easels = easels; this.big = big; this.head = shape.head; const { place, normal, on, bone, ink, order } = shape; const I = gl.UNSIGNED_BYTE;
    this.mesh = form(gl, [[numbers(gl, place), [{ at: 0, size: 3, type: gl.SHORT, part: true }]], [numbers(gl, normal), [{ at: 1, size: 3, type: gl.BYTE, part: true }]], [numbers(gl, on), [{ at: 2, size: 2, type: gl.UNSIGNED_SHORT, part: true }]], [numbers(gl, bone), [{ at: 3, size: 4, type: I, whole: true }]], [numbers(gl, ink), [{ at: 4, size: 4, type: I, part: true }]]], order);
    this.art = picture(gl, small, { least: 2 });
    // The colour of the cover beside the face, for a lid, and the ink of the face's own lines.
    let best = -1e9; let at = 0; const { book, half, mid } = shape.head; for (let i = 0; i < shape.head.v; i++) { if (bone[i * 4 + 3] !== 1) continue; const [x, y, z] = [0, 1, 2].map((k) => (place[i * 3 + k] / 32767) * half + mid[k]); if (z < book.front - 0.06) continue; const score = -Math.abs(y - (book.y[0] + (book.y[1] - book.y[0]) * 0.12)) - Math.abs(x - (book.x[0] + book.x[1]) / 2) * 0.2; if (score > best) { best = score; at = i; } }
    this.lidIn = [on[at * 2] / 65535, on[at * 2 + 1] / 65535]; const own = [...Array(shape.head.v).keys()].find((i) => bone[i * 4 + 3] === 0 && ink[i * 4 + 3] > 0) ?? 0; this.lidInk = [ink[own * 4] / 255, ink[own * 4 + 1] / 255, ink[own * 4 + 2] / 255];
  }
  static async load(easels: Easels, url: { shape: string; small: string; big: string }): Promise<Figure> { const [shape, small] = await Promise.all([open(url.shape), image(url.small)]); return new Figure(easels, shape, small, url.big); }
  /** The large picture, for the one who goes about. */
  async sharpen() { if (this.large) return; this.large = true; try { const one = await image(this.big); const { gl } = this; if (gl.isContextLost()) return; const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, one); dress(gl, { least: 3, fine: true }); gl.deleteTexture(this.art); this.art = made; } catch { this.large = false; } }

  /** `bare` paints the limbs without the book: what one sees of oneself. `cast` is the plain shape, for a shadow. */
  paint(view: M44Like, eye: readonly number[], m: Moment, air: Air, pixel: number, { cast = false, bare = false, there = 1, line = 1 }: { cast?: boolean; bare?: boolean; there?: number; line?: number } = {}) {
    const { gl, head } = this; const p = this.easels.body; const { book } = head; const u = p.at; p.use(); gl.bindVertexArray(this.mesh); show(gl, 0, this.art, u('art'));
    gl.uniform4fv(u('bones'), m.bones); gl.uniformMatrix4fv(u('view'), false, view); gl.uniform4fv(u('root'), m.root); gl.uniform4f(u('mid'), head.mid[0], head.mid[1], head.mid[2], head.half); gl.uniform1f(u('sole'), head.sole); gl.uniform3f(u('eye'), eye[0], eye[1], eye[2]);
    gl.uniform4f(u('book'), book.silx[0] + 0.4, book.x[1] - book.silx[0] - 0.4, book.sil[1], book.inner); gl.uniform4f(u('open'), m.front, m.back, m.bow, 0); gl.uniform4f(u('layer'), (book.silx[0] + book.silx[1]) / 2, (book.sily[0] + book.sily[1]) / 2 - head.sole, m.press * 0.17, m.press * 2.1); gl.uniform4f(u('hair'), m.hair[0], m.hair[1], m.hair[2], 0); gl.uniform2f(u('hairAt'), book.y[1] - head.sole, (book.y[1] - book.y[0]) / 2);
    const eyes = [head.eye.sag, head.eye.sol].map((b) => (b ? [b[0], b[1], b[3], b[4]] : [0, 0, -1, -1])).flat(); gl.uniform4fv(u('lid'), eyes); gl.uniform4f(u('lidIn'), m.blink, this.lidIn[0], this.lidIn[1], 0); gl.uniform3f(u('lidInk'), ...this.lidInk); gl.uniform1f(u('front'), book.front - 0.2);
    gl.uniform4fv(u('light'), air.light); gl.uniform4fv(u('fog'), air.fog); gl.uniform2f(u('fogAt'), air.far, 0); gl.uniform1f(u('there'), there); gl.uniform1f(u('bare'), bare ? 1 : 0);
    if (cast) { gl.uniform4f(u('pen'), 0, 0, 1, 0); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0); return; }
    gl.uniform4f(u('pen'), 0, 0, 0, 0); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0);
    // The line round it is the same shape once more, a little larger, of which only the far side is seen.
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform4f(u('pen'), line, pixel * 0.8, 0, 1); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0); gl.disable(gl.CULL_FACE);
  }
}
