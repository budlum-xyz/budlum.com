/**
 * One of the four, as the drawings have them: a mesh with the picture of the
 * drawing on it and the drawn line round it. The book opens at its spine, one
 * page more than the one before; hair and face go with the cover they lie on.
 * The parts of a face are soft: they are pulled and bent, and the paper round
 * them gives way as far as it has to.
 */
import { partOf, places, PARTS, type Drawn, type Face } from './face.ts';
import { BONES, type Build } from './gait.ts';
import { dress, form, numbers, picture, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { M34 } from './math.ts';

type Head = Build & { v: number; i: number; mid: [number, number, number]; half: number };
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
uniform vec4 bones[${BONES * 3}]; uniform mat4 view; uniform vec4 root[3]; uniform vec4 mid; uniform vec4 book; uniform vec4 open; uniform vec4 layer; uniform vec4 hair; uniform vec2 hairAt; uniform vec4 pen; uniform vec3 eye; uniform float sole, bare, front; uniform vec4 spot[7], pull[7], bend[7];
out vec2 on, lies; flat out vec3 ink; out float edge; out vec3 was; out vec3 turn; out float deep; flat out int kind, own; out float far; out vec3 world;
vec2 shaped(int r, vec2 p) { vec4 s = spot[r], k = pull[r], b = bend[r]; vec2 q = (p - s.xy) * k.xy; float u = clamp(q.x / s.z, -1.3, 1.3); q.y += b.y * s.w * (u * u - .35); return s.xy + k.zw * s.zw + vec2(q.x * cos(b.x) - q.y * sin(b.x), q.x * sin(b.x) + q.y * cos(b.x)); }
/** Where a point of the face goes. Brows and cheeks lie on the cover, and go as they are. An eye or a mouth is a hole with something in it: while it is pulled the hole closes, and the cover, which has all of it painted on, shows it instead. */
vec3 faced(int part, vec3 p) {
  if (part > 3) return vec3(shaped(part - 1, p.xy), p.z); int r = part - 1; if (part == 0) { float best = 1.045; for (int i = 0; i < 3; i++) { vec2 d = abs(p.xy - spot[i].xy) / spot[i].zw; float m = max(d.x, d.y); if (m < best) { best = m; r = i; } } }
  if (r < 0 || bend[r].w < .5) return p; return vec3(spot[r].xy + pull[r].zw * spot[r].zw, abs(p.z - front) < .012 && part == 0 ? p.z : book.w); }
vec3 move(int i, vec3 p) { vec4 q = vec4(p, 1.); return vec3(dot(bones[i * 3], q), dot(bones[i * 3 + 1], q), dot(bones[i * 3 + 2], q)); }
void main() {
  vec3 p = aPlace * mid.w + mid.xyz; was = p; kind = int(aBone.w) & 7; on = aOn; own = int(aBone.w) >> 3; if (kind == 1 && p.z > front - 1.5) p = faced(own, p); lies = p.xy; p.y -= sole; if (bare > .5 && kind > 0) { gl_Position = vec4(2., 2., 2., 1.); return; } ink = aInk.rgb; edge = aInk.a; deep = 9.;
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
  { vec3 n = mix(move(int(aBone.x), aNormal) - move(int(aBone.x), vec3(0.)), move(int(aBone.y), aNormal) - move(int(aBone.y), vec3(0.)), w); vec4 m = vec4(n, 0.); turn = vec3(dot(root[0], m), dot(root[1], m), dot(root[2], m)); } world = at; gl_Position = view * vec4(pen.x > 0. ? at + normalize(at - eye) * aInk.a * .65 * pen.x * 1.9 : at, 1.);
}`;
const FRAGMENT = `in vec2 on, lies; flat in vec3 ink; in float edge; in vec3 was; in vec3 turn; in float deep; flat in int kind, own; in float far; in vec3 world; out vec4 colour;
uniform sampler2D art; uniform vec4 pen, light, fog, rim, spot[7], under[7], pull[7], bend[7], plan; uniform vec2 fogAt, paper; uniform vec3 eye; uniform float there, front, shade;
/** Which place of the drawing is seen where a part has been pulled to. */
vec2 was_(int r, vec2 p) { vec4 s = spot[r], k = pull[r], b = bend[r]; vec2 w = p - s.xy - k.zw * s.zw; vec2 q = vec2(w.x * cos(b.x) + w.y * sin(b.x), w.y * cos(b.x) - w.x * sin(b.x)); float u = clamp(q.x / s.z, -1.3, 1.3); q.y -= b.y * s.w * (u * u - .35); return s.xy + q / k.xy; }
float about(int r, vec2 p, float more) { vec2 d = (p - under[r].xy) / (under[r].zw + more); d *= d; return 1. - smoothstep(.90, 1.06, dot(d, d)); }
float within(int r, vec2 p) { return about(r, p, 0.); }
void main() {
  if (pen.z > .5) { colour = vec4(1.); return; }
  // What has no line of its own has none where somebody can look through between two parts, either.
  if (pen.x > 0. && edge < .002) discard;
  vec3 c = pen.x > 0. ? ink : texture(art, on).rgb;
  // Between two pages it is darker the further in one looks.
  if (kind == 4 && pen.x == 0.) c *= mix(.66, 1., exp(-max(0., deep) * .34)) ;
  // The cover has the whole face painted on it. Where a part goes its paint goes with it, only the paint and not the paper round it, and leaves plain paper; a part that stays keeps what is painted there, whatever goes away beside it. An eye that is nearly shut is as dark as its lid.
  if (kind == 1 && own == 0 && pen.x == 0. && abs(was.z - front) < .06) {
    vec3 all_ = texture(art, lies * plan.xz + plan.yw).rgb, bare = texture(art, paper).rgb; c = all_; for (int r = 0; r < 7; r++) if (bend[r].w > .5) c = mix(c, bare, within(r, lies));
    // The faint edge of a mouth reaches a little further than the mouth; what is dark there is something else.
    if (bend[2].w > .5) c = mix(c, bare, about(2, lies, .24) * smoothstep(.45, .6, min(c.r, min(c.g, c.b))));
    for (int r = 0; r < 7; r++) { if (r == 3 || r == 4) continue; if (bend[r].w < .5) { if (r < 2 && bend[r + 3].w > .5) { vec2 d = (lies - spot[r].xy) / spot[r].zw; d *= d; c = mix(c, all_, within(r, lies) * (1. - within(r + 3, lies) * step(1., max(d.x, d.y)))); } else if (r > 4 && bend[r - 5].w > .5) c = mix(c, all_, within(r, lies)); continue; }
      vec2 p = was_(r, lies); vec3 drawn = texture(art, p * plan.xz + plan.yw).rgb; float in_ = within(r, p); if (r < 3) in_ *= (1. - within(5, p)) * (1. - within(6, p));
      if (r < 2) { vec2 d = (p - spot[r].xy) / spot[r].zw; d *= d; in_ *= 1. - within(r + 3, p) * step(1., max(d.x, d.y)); float shut = 1. - smoothstep(.10, .30, pull[r].y); drawn = mix(drawn, texture(art, (spot[r].xy + vec2(0., spot[r].w * .94)) * plan.xz + plan.yw).rgb, shut * (1. - smoothstep(.8, 1.1, d.x * d.x))); in_ *= mix(1., 1. - smoothstep(.95, 1.25, d.y * d.y), shut); }
      c = mix(c, drawn, in_ * smoothstep(.015, .045, distance(drawn, bare))); } }
  { vec3 n = normalize(turn + vec3(1e-5)); if (!gl_FrontFacing) n = -n; float l = .5 + .5 * dot(n, normalize(vec3(.12, .62, .77))); c *= mix(vec3(shade, shade * .992, shade * .985), vec3(1.), smoothstep(.05, .72, l)); }
  // The light comes from above, and a little of the floor's colour comes back from below.
  float up = clamp(world.y / 34., 0., 1.); c *= mix(light.a, 1., smoothstep(0., .55, up)); c = mix(c, c * light.rgb, (1. - up) * .3);
  float side = 1. - abs(dot(normalize(turn + vec3(1e-5)), normalize(eye - world))); c = mix(c, rim.rgb, rim.a * pow(side, 2.6) * clamp(.35 + turn.z * .5 + turn.y * .45, 0., 1.)); c = mix(c, fog.rgb, fog.a * (1. - exp(-pow(far / fogAt.x, 2.)))); colour = vec4(c, there);
}`;

export type Moment = { bones: Float32Array; root: M34; front: number; back: number; bow: number; press: number; hair: readonly [number, number, number]; face: Pick<Face, 'pull' | 'bend'> };
/** `rim` is the light of the large sparkle on whoever stands before it: its colour and how strong it is. */
export type Air = { light: readonly number[]; fog: readonly number[]; far: number; rim?: readonly number[]; /** How light the side is that has its back to the large sparkle. */ shade?: number };
/** What the figures are painted with: one program for all of them. */
export class Easels { readonly body: Program; readonly gl: GL; constructor(gl: GL) { this.gl = gl; this.body = program(gl, VERTEX, FRAGMENT); } }

const NONE = [0, 0, 0, 0];
/** Which loose piece of the face each point belongs to is written beside its kind. Pieces that touch in a point are one. */
export function marked({ head, place, bone, order }: Pick<Shape, 'head' | 'place' | 'bone' | 'order'>, face: Drawn): Float32Array {
  const { v, half, mid, book } = head; const at = (i: number, k: number) => (place[i * 3 + k] / 32767) * half + mid[k]; const of = new Int32Array(v).fill(-1); const known = new Map<string, number>();
  for (let i = 0; i < v; i++) { if (bone[i * 4 + 3] !== 1 || at(i, 2) < book.front - 1.5) continue; const key = `${place[i * 3]} ${place[i * 3 + 1]} ${place[i * 3 + 2]}`; const had = known.get(key); if (had === undefined) { known.set(key, i); of[i] = i; } else of[i] = had; }
  const root = (i: number) => { let a = i; while (of[a] !== a) { of[a] = of[of[a]]; a = of[a]; } return a; };
  for (let t = 0; t + 2 < order.length; t += 3) { const [a, b, c] = [order[t], order[t + 1], order[t + 2]]; if (of[a] < 0 || of[b] < 0 || of[c] < 0) continue; const [p, q, r] = [root(a), root(b), root(c)]; const low = Math.min(p, q, r); of[p] = low; of[q] = low; of[r] = low; }
  const boxes = new Map<number, [number, number, number, number]>(); for (let i = 0; i < v; i++) { if (of[i] < 0) continue; const r = root(i); const [x, y] = [at(i, 0), at(i, 1)]; const box = boxes.get(r); if (!box) boxes.set(r, [x, y, x, y]); else { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); } }
  // The cover itself is no piece of the face: it is as wide as the book.
  const parts = new Map([...boxes].map(([r, box]) => [r, box[2] - box[0] > 6 ? 0 : partOf(face, box)] as const)); for (let i = 0; i < v; i++) if (of[i] >= 0) bone[i * 4 + 3] = 1 | ((parts.get(root(i)) ?? 0) << 3);
  // What is painted under a part is as large as all its pieces together.
  return new Float32Array(PARTS.flatMap((name, i) => { const own = [...(face[name] ? [face[name]] : []), ...[...boxes].filter(([r]) => parts.get(r) === i + 1).map(([, box]) => box)]; if (!own.length) return [0, 900, 0.01, 0.01]; const [x0, y0, x1, y1] = [Math.min(...own.map((b) => b[0])), Math.min(...own.map((b) => b[1])), Math.max(...own.map((b) => b[2])), Math.max(...own.map((b) => b[3]))]; const more = face.more ?? 0.3; return [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2 + more, (y1 - y0) / 2 + more]; }));
}
/** Where on the picture a place of the cover is painted. The cover is flat, and stands on the picture as it stands in the world: two numbers say it for each direction. */
export function plan({ head, place, normal, on, bone }: Pick<Shape, 'head' | 'place' | 'normal' | 'on' | 'bone'>): readonly [number, number, number, number] {
  const { v, half, mid, book } = head; const sums = [0, 1].map(() => ({ n: 0, p: 0, u: 0, pp: 0, pu: 0 })); for (let i = 0; i < v; i++) { if (bone[i * 4 + 3] !== 1 || normal[i * 3 + 2] < 118) continue; if (Math.abs((place[i * 3 + 2] / 32767) * half + mid[2] - book.front) > 0.01) continue; for (const k of [0, 1]) { const one = sums[k]; const p = (place[i * 3 + k] / 32767) * half + mid[k]; const u = on[i * 2 + k] / 65535; one.n += 1; one.p += p; one.u += u; one.pp += p * p; one.pu += p * u; } }
  const [a, b] = sums.map(({ n, p, u, pp, pu }) => { const k = (n * pu - p * u) / (n * pp - p * p); return [k, (u - k * p) / n] as const; }); return [a[0], a[1], b[0], b[1]];
}

export class Figure {
  readonly head: Head; private readonly mesh: WebGLVertexArrayObject; private art: WebGLTexture; private large = false; private readonly spots: Float32Array; /** What is painted under each part, and where the paper is plain. */ private readonly under: Float32Array; private readonly paper: [number, number]; private readonly plan: readonly number[]; private readonly gl: GL; private readonly easels: Easels; private readonly big: string;
  private constructor(easels: Easels, shape: Shape, small: TexImageSource, big: string, face: Drawn) {
    const { gl } = easels; this.gl = gl; this.easels = easels; this.big = big; this.head = shape.head; const { place, normal, on, bone, ink, order } = shape; const I = gl.UNSIGNED_BYTE; this.spots = places(face); this.under = marked(shape, face); this.plan = plan(shape); this.paper = [face.paper[0] * this.plan[0] + this.plan[1], face.paper[1] * this.plan[2] + this.plan[3]];
    this.mesh = form(gl, [[numbers(gl, place), [{ at: 0, size: 3, type: gl.SHORT, part: true }]], [numbers(gl, normal), [{ at: 1, size: 3, type: gl.BYTE, part: true }]], [numbers(gl, on), [{ at: 2, size: 2, type: gl.UNSIGNED_SHORT, part: true }]], [numbers(gl, bone), [{ at: 3, size: 4, type: I, whole: true }]], [numbers(gl, ink), [{ at: 4, size: 4, type: I, part: true }]]], order);
    this.art = picture(gl, small, { least: 2 });
  }
  static async load(easels: Easels, url: { shape: string; small: string; big: string }, face: Drawn): Promise<Figure> { const [shape, small] = await Promise.all([open(url.shape), image(url.small)]); return new Figure(easels, shape, small, url.big, face); }
  /** The large picture, for the one who goes about. */
  async sharpen() { if (this.large) return; this.large = true; try { const one = await image(this.big); const { gl } = this; if (gl.isContextLost()) return; const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, one); dress(gl, { least: 3, fine: true }); gl.deleteTexture(this.art); this.art = made; } catch { this.large = false; } }

  /** `bare` paints the limbs without the book: what one sees of oneself. `cast` is the plain shape, for a shadow. */
  paint(view: M44Like, eye: readonly number[], m: Moment, air: Air, pixel: number, { cast = false, bare = false, there = 1, line = 1 }: { cast?: boolean; bare?: boolean; there?: number; line?: number } = {}) {
    const { gl, head } = this; const p = this.easels.body; const { book } = head; const u = p.at; p.use(); gl.bindVertexArray(this.mesh); show(gl, 0, this.art, u('art'));
    gl.uniform4fv(u('bones'), m.bones); gl.uniformMatrix4fv(u('view'), false, view); gl.uniform4fv(u('root'), m.root); gl.uniform4f(u('mid'), head.mid[0], head.mid[1], head.mid[2], head.half); gl.uniform1f(u('sole'), head.sole); gl.uniform3f(u('eye'), eye[0], eye[1], eye[2]);
    gl.uniform4f(u('book'), book.silx[0] + 0.4, book.x[1] - book.silx[0] - 0.4, book.sil[1], book.inner); gl.uniform4f(u('open'), m.front, m.back, m.bow, 0); gl.uniform4f(u('layer'), (book.silx[0] + book.silx[1]) / 2, (book.sily[0] + book.sily[1]) / 2 - head.sole, m.press * 0.17, m.press * 2.1); gl.uniform4f(u('hair'), m.hair[0], m.hair[1], m.hair[2], 0); gl.uniform2f(u('hairAt'), book.y[1] - head.sole, (book.y[1] - book.y[0]) / 2);
    gl.uniform4fv(u('spot'), this.spots); gl.uniform4fv(u('under'), this.under); gl.uniform2f(u('paper'), this.paper[0], this.paper[1]); gl.uniform4fv(u('plan'), this.plan); gl.uniform4fv(u('pull'), m.face.pull); gl.uniform4fv(u('bend'), m.face.bend); gl.uniform1f(u('front'), book.front); gl.uniform4fv(u('rim'), air.rim ?? NONE);
    gl.uniform4fv(u('light'), air.light); gl.uniform4fv(u('fog'), air.fog); gl.uniform2f(u('fogAt'), air.far, 0); gl.uniform1f(u('there'), there); gl.uniform1f(u('shade'), air.shade ?? 1); gl.uniform1f(u('bare'), bare ? 1 : 0);
    if (cast) { gl.uniform4f(u('pen'), 0, 0, 1, 0); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0); return; }
    gl.uniform4f(u('pen'), 0, 0, 0, 0); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0);
    // The line round it is the same shape once more, a little larger, of which only the far side is seen.
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform4f(u('pen'), line, pixel * 0.8, 0, 1); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0); gl.disable(gl.CULL_FACE);
  }
}
