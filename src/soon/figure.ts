/**
 * One of the four, as the drawings have them: a mesh with the picture of the
 * drawing on it and the drawn line round it. The book opens at its spine, one
 * page more than the one before; hair and face go with the cover they lie on.
 * What is in a face lies where it is drawn: an eye is a hollow with another one
 * in it, over which two lids go, and all of that is painted here.
 */
import { partOf, places, PARTS, type Drawn, type Face } from './face.ts';
import type { Build } from './gait.ts';
import { dress, form, numbers, picture, program, show, type GL, type M44Like, type Program } from './gl.ts';
import { BONES, soften, type Lines } from './limb.ts';
import type { M34 } from './math.ts';

type Head = Build & { v: number; i: number; mid: [number, number, number]; half: number };
/** What a file holds: how the figure is built, and lists of numbers, each written as the way from the one before. */
export type Shape = { head: Head; place: Int16Array; normal: Int8Array; on: Uint16Array; bone: Uint8Array; ink: Uint8Array; order: Uint16Array };
export function read(raw: ArrayBuffer): Shape {
  const size = new DataView(raw).getUint32(0, true); const filed = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Omit<Head, 'lines'>; const bytes = new Uint8Array(raw, 4 + size); let from = 0; const { v, i, half, mid } = filed;
  const small = (n: number) => { const out = new Uint8Array(v * n); for (let k = 0; k < n; k++) { let last = 0; for (let a = 0; a < v; a++) { last = (last + bytes[from + a]) & 255; out[a * n + k] = last; } from += v; } return out; };
  const large = (n: number) => { const out = new Int32Array(v * n); for (let k = 0; k < n; k++) { let last = 0; for (let a = 0; a < v; a++) { const z = bytes[from + a] | (bytes[from + v + a] << 8); last = (last + ((z >>> 1) ^ -(z & 1))) & 0xffff; out[a * n + k] = last; } from += v * 2; } return out; };
  const place = Int16Array.from(large(3)); const normal = new Int8Array(small(3).buffer); const on = Uint16Array.from(large(2)); const bone = small(4); const ink = small(4); const order = new Uint16Array(i); let newest = 0;
  for (let a = 0; a < i; a++) { const back = bytes[from + a] | (bytes[from + i + a] << 8); order[a] = newest - back; if (!back) newest += 1; }
  // A page is one sheet: both of its sides know how far it lies from the layer.
  { const { sil, inner } = filed.book; const lies = (a: number) => Math.abs((place[a * 3 + 2] / 32767) * half + mid[2]); const sheets = [...new Set(Array.from({ length: v }, (_, a) => a).filter((a) => bone[a * 4 + 3] === 4).map((a) => Math.round(lies(a) * 100)))].sort((a, b) => a - b); for (let a = 0; a < v; a++) { if (bone[a * 4 + 3] !== 4) continue; const k = sheets.indexOf(Math.round(lies(a) * 100)) >> 1; bone[a * 4 + 2] = Math.round(255 * Math.min(1, Math.max(0, ((sheets[k * 2] + sheets[k * 2 + 1]) / 200 - sil[1]) / (inner - sil[1])))); } }
  // What is soft gets a line through its middle, and bends along that.
  const lines: Lines = soften(v, filed.joints, (a) => [(place[a * 3] / 32767) * half + mid[0], (place[a * 3 + 1] / 32767) * half + mid[1], (place[a * 3 + 2] / 32767) * half + mid[2]], bone); return { head: { ...filed, lines }, place, normal, on, bone, ink, order };
}
async function open(url: string): Promise<Shape> {
  const answer = await fetch(url); if (!answer.ok || !answer.body) throw new Error(`${url}: ${answer.status}`); const packed = new Uint8Array(await answer.arrayBuffer());
  // A server may have unpacked it already.
  if (packed[0] !== 0x1f || packed[1] !== 0x8b) return read(packed.buffer); return read(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
async function image(url: string): Promise<HTMLImageElement> { const one = new Image(); one.decoding = 'async'; one.src = url; await one.decode(); return one; }

const VERTEX = `layout(location=0) in vec3 aPlace; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aOn; layout(location=3) in uvec4 aBone; layout(location=4) in vec4 aInk;
uniform vec4 bones[${BONES * 3}]; uniform mat4 view; uniform vec4 root[3]; uniform vec4 mid; uniform vec4 book; uniform vec4 open; uniform vec4 leaf[2]; uniform vec4 layer; uniform vec2 slip; uniform vec4 hair; uniform vec2 hairAt; uniform vec4 pen; uniform vec3 eye; uniform float sole, bare, front; uniform vec4 spot[7];
out vec2 on, lies; flat out vec3 ink; out float edge; out vec3 was; out vec3 turn; out float deep; flat out int kind, own; out float far; out vec3 world;
/** Where an eye or the mouth is the cover has a hole. It is closed, and what is in it is painted there. */
vec3 faced(vec3 p) { float best = 1.045; int r = -1; for (int i = 0; i < 3; i++) { vec2 d = abs(p.xy - spot[i].xy) / spot[i].zw; float m = max(d.x, d.y); if (m < best) { best = m; r = i; } } return r < 0 ? p : vec3(spot[r].xy, abs(p.z - front) < .012 ? p.z : book.w); }
vec3 move(int i, vec3 p) { vec4 q = vec4(p, 1.); return vec3(dot(bones[i * 3], q), dot(bones[i * 3 + 1], q), dot(bones[i * 3 + 2], q)); }
void main() {
  vec3 p = aPlace * mid.w + mid.xyz; was = p; kind = int(aBone.w) & 7; on = aOn; own = int(aBone.w) >> 3; if (kind == 1 && p.z > front - 1.5) { if (own > 0 && own < 4) { gl_Position = vec4(2., 2., 2., 1.); return; } if (own == 0) p = faced(p); } lies = p.xy; p.y -= sole; if (bare > .5 && kind > 0) { gl_Position = vec4(2., 2., 2., 1.); return; } ink = aInk.rgb; edge = aInk.a; deep = 9.;
  vec3 n0 = aNormal; if (kind == 2) { p.xy = layer.xy + (p.xy - layer.xy) * (1. + layer.z * vec2(1., .72)) + slip; p.z *= 1. + layer.w; }
  else if (kind == 4) {
    // What is drawn as one page is a few of them: as long as they are whatever they do, and lying a little apart at their free edge when there is room. They are turned as those beside them are, a little less than their cover, and bent evenly from the spine to that edge.
    deep = min(min(p.y - layer.y + hairAt.y, layer.y + hairAt.y - p.y), book.x + book.y - p.x); float side = sign(p.z); vec4 l = side > 0. ? leaf[0] : leaf[1]; float own_ = clamp((abs(p.z) - book.z) / (book.w - book.z), 0., 1.); float t = mix(float(aBone.z) / 255., own_, .72); float along = p.x - book.x;
    if (along > 0.) { float a = (t < .5 ? l.x * t * 2. : mix(l.x, l.y, t * 2. - 1.)) + l.w * t * sin(open.w - t * 5.); float c = l.z * t; float b = c * along / book.y; float mid_ = a + (b - c) * .5; float far_ = along * (1. - b * b / 24.); float lies_ = a + b - c * .5; p.x = book.x + far_ * cos(mid_); p.z += side * far_ * sin(mid_); n0 = vec3(n0.x * cos(lies_) - side * n0.z * sin(lies_), n0.y, n0.z * cos(lies_) + side * n0.x * sin(lies_)); }
  }
  else if (kind > 0) {
    // A cover is stiff: it turns in its hinge beside the spine, and nothing else happens to it. Whatever lies on it goes with it.
    float side = sign(p.z); float a = (side > 0. ? open.x : open.y) * clamp((abs(p.z) - book.z) / (book.w - book.z), 0., 1.) * smoothstep(-.35, .35, p.x - book.x); float ca = cos(a), sa = sin(a); vec2 r = vec2(p.x - book.x, side * p.z - book.w); p.x = book.x + r.x * ca - r.y * sa; p.z = side * (book.w + r.x * sa + r.y * ca); n0 = vec3(n0.x * ca - side * n0.z * sa, n0.y, n0.z * ca + side * n0.x * sa);
    if (kind == 3) { float low = 1. - smoothstep(hairAt.x - 22., hairAt.x, p.y); float out_ = smoothstep(book.w * .8, book.w + 2.2, abs(p.z)) * .5 + smoothstep(book.x + book.y - 1., book.x + book.y + 4., p.x) + 1. - smoothstep(book.x - 4., book.x + 1., p.x); float w = low * low * min(1.4, .35 + out_); p += vec3(hair.x, hair.y * .5, hair.z) * w; p.y += hair.y * .22; }
  }
  float w = kind == 0 ? float(aBone.z) / 255. : 0.; vec3 q = mix(move(int(aBone.x), p), move(int(aBone.y), p), w); vec4 r = vec4(q, 1.); vec3 at = vec3(dot(root[0], r), dot(root[1], r), dot(root[2], r));
  far = distance(at, eye);
  if (pen.x > 0.) { vec3 n = mix(move(int(aBone.x), n0) - move(int(aBone.x), vec3(0.)), move(int(aBone.y), n0) - move(int(aBone.y), vec3(0.)), w); vec4 m = vec4(n, 0.); n = normalize(vec3(dot(root[0], m), dot(root[1], m), dot(root[2], m))); float wide = aInk.a * .65 * pen.x; at += n * (wide > .002 ? max(wide, pen.y * far) : -.02) * pen.w; }
  { vec3 n = mix(move(int(aBone.x), n0) - move(int(aBone.x), vec3(0.)), move(int(aBone.y), n0) - move(int(aBone.y), vec3(0.)), w); vec4 m = vec4(n, 0.); turn = vec3(dot(root[0], m), dot(root[1], m), dot(root[2], m)); } world = at; gl_Position = view * vec4(pen.x > 0. ? at + normalize(at - eye) * aInk.a * .65 * pen.x * 1.9 : at, 1.);
}`;
const FRAGMENT = `in vec2 on, lies; flat in vec3 ink; in float edge; in vec3 was; in vec3 turn; in float deep; flat in int kind, own; in float far; in vec3 world; out vec4 colour;
uniform sampler2D art, kit; uniform vec4 pen, light, fog, rim, spot[7], under[7], plan; uniform vec2 fogAt, paper; uniform vec3 eye; uniform float there, front, shade;
uniform vec4 eyeBox[2], eyeIn[2], lids[2], pupil[2], lidOf, whites[4], mouth; uniform vec2 tiles;
/** How far inside of an eye a place is. The picture of it is cut out of the drawing. */
float within(vec2 q, int i) { vec2 u = clamp(vec2(q.x, -q.y) / eyeBox[i].zw * .5 + .5, .008, .992); return (texture(kit, vec2((tiles[i] + u.x) / 8., u.y * .5)).r * 255. - 128.) / 127. * .8; }
/** The pupil as it is drawn, wherever it has gone. */
vec4 hollow(vec2 p, int i) { vec2 u = (p - pupil[i].xy) / pupil[i].zw; if (max(abs(u.x), abs(u.y)) > .93) return vec4(0.); u = vec2(u.x, -u.y) * .5 + .5; vec2 at = vec2(lidOf.z * .25 + u.x * .125, .5 + u.y * .5); return vec4(texture(kit, at).rgb, texture(kit, at + vec2(.125, 0.)).r); }
/** An eye: the white, which lies a little deeper than the cover, the hollow in it, and the lids over both. Only the lids and the hollow ever move. */
vec3 eyed(vec3 c, vec2 p, int i, vec2 v, float w) {
  vec4 b = eyeBox[i]; vec2 q = p - b.xy; if (b.z < .02 || abs(q.x) > b.z || abs(q.y) > b.w) return c; float a = smoothstep(-w, w, within(q, i)); if (a < .004) return c;
  vec2 lower = v * .15; float wall = 1. - smoothstep(-w, w + .03, within(q - lower, i)); vec3 e = mix(whites[0].rgb, mix(whites[0].rgb, whites[2].rgb, .55) * .94, wall); vec4 k = hollow(p - lower, i); float floor_ = hollow(p - lower - v * .11, i).a; e = mix(e, k.rgb * mix(.76, 1., floor_), k.a * (1. - wall));
  // The edges of the lids. That of a roof falls away to both sides, and two of them leave the brand's sparkle between them.
  float hx = eyeIn[i].x, hy = eyeIn[i].y, X = clamp(q.x / hx, -1., 1.); float roof = lidOf.x * sqrt(max(0., 1. - pow(1. - abs(X), 2.))); float U = lids[i].x, L = lids[i].y; float bow = lidOf.x > 0. ? 0. : lids[i].z * .17 * hx * (1. - X * X); float up = mix(hy, 0., U) - roof + eyeIn[i].z * q.x * (1. - U) + bow * U; float low = mix(-hy, 0., L) + roof + eyeIn[i].w * q.x * (1. - L) + bow * L;
  float du = q.y - up, dl = low - q.y; float steepU = max(length(vec2(dFdx(du), dFdy(du))) / w, 1.), steepL = max(length(vec2(dFdx(dl), dFdy(dl))) / w, 1.); du /= steepU; dl /= steepL; e = mix(e, e * mix(vec3(1.), whites[1].rgb, .5), .26 * (1. - smoothstep(0., .42, -du)) * step(du, 0.) * smoothstep(0., .3, U + .1));
  vec4 lid[2]; for (int s = 0; s < 2; s++) { bool upper = s == 1; float d = upper ? du : dl; float to = clamp((upper ? q.y - up : low - q.y) / (hy * .9), 0., 1.); vec3 skin = mix(whites[1].rgb, whites[2].rgb, to * .8); lid[s] = vec4(mix(whites[3].rgb, skin, smoothstep(lidOf.y - w * .7, lidOf.y + w * .7, d)), smoothstep(-w * .7, w * .7, d)); }
  e = mix(mix(mix(e, lid[0].rgb, lid[0].a), lid[1].rgb, lid[1].a), mix(mix(e, lid[1].rgb, lid[1].a), lid[0].rgb, lid[0].a), lids[i].w);
  return mix(c, e, a); }
float about(int r, vec2 p, float more) { vec2 d = (p - under[r].xy) / (under[r].zw + more); d *= d; return 1. - smoothstep(.90, 1.06, dot(d, d)); }
void main() {
  if (pen.z > .5) { colour = vec4(1.); return; }
  // What has no line of its own has none where somebody can look through between two parts, either.
  if (pen.x > 0. && edge < .002) discard;
  vec3 c = pen.x > 0. ? ink : texture(art, on).rgb;
  // Between two pages it is darker the further in one looks.
  if (kind == 4 && pen.x == 0.) c *= mix(.66, 1., exp(-max(0., deep) * .34)) ;
  // The cover has the whole face painted on it.
  if (kind == 1 && own == 0 && pen.x == 0. && abs(was.z - front) < .06) {
    c = texture(art, lies * plan.xz + plan.yw).rgb;
    // The mouth is as it is drawn, or a little higher; only the paint goes with it, and not the paper round it.
    if (abs(mouth.x - 1.) + abs(mouth.y - 1.) > .012) { vec3 bare = texture(art, paper).rgb; vec3 was_ = c; c = mix(c, bare, about(2, lies, 0.)); c = mix(c, bare, about(2, lies, .24) * smoothstep(.45, .6, min(was_.r, min(was_.g, was_.b)))); vec2 p = spot[2].xy + (lies - spot[2].xy) / mouth.xy; vec3 drawn = texture(art, p * plan.xz + plan.yw).rgb; c = mix(c, drawn, about(2, p, 0.) * smoothstep(.015, .045, distance(drawn, bare))); }
    // From where one looks at it, in the cover's own directions.
    vec3 px = dFdx(world), py = dFdy(world); vec2 ux = dFdx(lies), uy = dFdy(lies); float det = ux.x * uy.y - ux.y * uy.x; float w = max(.5 * (length(ux) + length(uy)), .002); vec2 v = vec2(0.); if (abs(det) > 1e-9) { vec3 T = normalize((px * uy.y - py * ux.y) / det), B = normalize((py * ux.x - px * uy.x) / det), N = normalize(turn), V = normalize(eye - world); v = clamp(vec2(dot(V, T), dot(V, B)) / max(dot(V, N), .25), -1.6, 1.6); }
    c = eyed(c, lies, 0, v, w); c = eyed(c, lies, 1, v, w); }
  { vec3 n = normalize(turn + vec3(1e-5)); if (!gl_FrontFacing) n = -n; float l = .5 + .5 * dot(n, normalize(vec3(.12, .62, .77))); c *= mix(vec3(shade, shade * .992, shade * .985), vec3(1.), smoothstep(.05, .72, l)); }
  // The light comes from above, and a little of the floor's colour comes back from below.
  float up = clamp(world.y / 34., 0., 1.); c *= mix(light.a, 1., smoothstep(0., .55, up)); c = mix(c, c * light.rgb, (1. - up) * .3);
  float side = 1. - abs(dot(normalize(turn + vec3(1e-5)), normalize(eye - world))); c = mix(c, rim.rgb, rim.a * pow(side, 2.6) * clamp(.35 + turn.z * .5 + turn.y * .45, 0., 1.)); c = mix(c, fog.rgb, fog.a * (1. - exp(-pow(far / fogAt.x, 2.)))); colour = vec4(c, there);
}`;

/** How somebody is right now: their bones and where they stand, how far their covers are open and how the pages in between lie, how the layer is pressed and where it is, how their hair hangs, and their face. */
export type Moment = { bones: Float32Array; root: M34; opens: readonly [front: number, back: number]; pages: Float32Array; flutters: number; press: number; slips: readonly [number, number]; hair: readonly [number, number, number]; face: Pick<Face, 'lids' | 'pupils' | 'mouth'> };
/** `rim` is the light of the large sparkle on whoever stands before it: its colour and how strong it is. */
export type Air = { light: readonly number[]; fog: readonly number[]; far: number; rim?: readonly number[]; /** How light the side is that has its back to the large sparkle. */ shade?: number };
/** What the figures are painted with: one program for all of them. */
export class Easels { readonly body: Program; readonly gl: GL; /** What is cut out of the drawings of the eyes. */ readonly kit: WebGLTexture; constructor(gl: GL, kit: TexImageSource) { this.gl = gl; this.body = program(gl, VERTEX, FRAGMENT); this.kit = picture(gl, kit, { least: 2 }); } }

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
  readonly head: Head; private readonly mesh: WebGLVertexArrayObject; private art: WebGLTexture; private large = false; private readonly spots: Float32Array; /** What is painted under each part, and where the paper is plain. */ private readonly under: Float32Array; private readonly paper: [number, number]; private readonly plan: readonly number[]; private readonly gl: GL; private readonly easels: Easels; private readonly big: string; private readonly face: Drawn; private readonly eyes: { box: number[]; inner: number[]; whites: number[] };
  private constructor(easels: Easels, shape: Shape, small: TexImageSource, big: string, face: Drawn) {
    const { gl } = easels; this.gl = gl; this.easels = easels; this.big = big; this.face = face; this.eyes = { box: face.eyes.flatMap((one) => (one ? [...one.box] : [0, 900, 0.01, 0.01])), inner: face.eyes.flatMap((one) => (one ? [...one.inner, ...one.lean] : [1, 1, 0, 0])), whites: [face.white, face.skin, face.dark, face.ink].flatMap((c) => [c[0] / 255, c[1] / 255, c[2] / 255, 1]) }; this.head = shape.head; const { place, normal, on, bone, ink, order } = shape; const I = gl.UNSIGNED_BYTE; this.spots = places(face); this.under = marked(shape, face); this.plan = plan(shape); this.paper = [face.paper[0] * this.plan[0] + this.plan[1], face.paper[1] * this.plan[2] + this.plan[3]];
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
    gl.uniform4f(u('book'), book.silx[0] + 0.4, book.x[1] - book.silx[0] - 0.4, book.sil[1], book.inner); gl.uniform4f(u('open'), m.opens[0], m.opens[1], 0, m.flutters); gl.uniform4fv(u('leaf'), m.pages); gl.uniform2f(u('slip'), m.slips[0], m.slips[1]); gl.uniform4f(u('layer'), (book.silx[0] + book.silx[1]) / 2, (book.sily[0] + book.sily[1]) / 2 - head.sole, m.press * 0.17, m.press * 2.1); gl.uniform4f(u('hair'), m.hair[0], m.hair[1], m.hair[2], 0); gl.uniform2f(u('hairAt'), book.y[1] - head.sole, (book.y[1] - book.y[0]) / 2);
    gl.uniform4fv(u('spot'), this.spots); gl.uniform4fv(u('under'), this.under); gl.uniform2f(u('paper'), this.paper[0], this.paper[1]); gl.uniform4fv(u('plan'), this.plan); gl.uniform1f(u('front'), book.front); { const { face, eyes } = this; const [pw, ph] = face.pupil; show(gl, 1, this.easels.kit, u('kit')); gl.uniform4fv(u('eyeBox'), eyes.box); gl.uniform4fv(u('eyeIn'), eyes.inner); gl.uniform4fv(u('whites'), eyes.whites); gl.uniform2f(u('tiles'), face.tile * 2, face.eyes[0] ? face.tile * 2 + 1 : face.tile * 2); gl.uniform4f(u('lidOf'), face.lid.roof, face.lid.line, face.tile, 0); gl.uniform4fv(u('lids'), m.face.lids); gl.uniform4f(u('mouth'), m.face.mouth[0], m.face.mouth[1], m.face.mouth[2], m.face.mouth[3]); gl.uniform4fv(u('pupil'), [m.face.pupils[0], m.face.pupils[1], pw, ph, m.face.pupils[2], m.face.pupils[3], pw, ph]); } gl.uniform4fv(u('rim'), air.rim ?? NONE);
    gl.uniform4fv(u('light'), air.light); gl.uniform4fv(u('fog'), air.fog); gl.uniform2f(u('fogAt'), air.far, 0); gl.uniform1f(u('there'), there); gl.uniform1f(u('shade'), air.shade ?? 1); gl.uniform1f(u('bare'), bare ? 1 : 0);
    if (cast) { gl.uniform4f(u('pen'), 0, 0, 1, 0); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0); return; }
    gl.uniform4f(u('pen'), 0, 0, 0, 0); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0);
    // The line round it is the same shape once more, a little larger, of which only the far side is seen.
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform4f(u('pen'), line, pixel * 0.8, 0, 1); gl.drawElements(gl.TRIANGLES, head.i, gl.UNSIGNED_SHORT, 0); gl.disable(gl.CULL_FACE);
  }
}
