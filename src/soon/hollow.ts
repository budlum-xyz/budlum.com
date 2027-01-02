/**
 * An eye, as it is made. Half an oval of clear, soft silicone lies on the
 * cover, as round to the front as an eye is, and two lids of the same silicone
 * lie over it. In the middle of it nothing was left: the hollow goes all the
 * way through it and through the cover. Light falls in there, lands on the
 * page behind it and comes back: that is how a book sees, and that is why the
 * hollow is white. There is no hollow in it, and nothing is painted on it.
 *
 * What one looks at is a shape of its own, so it stands out of the cover from
 * every side. What is inside of it is followed from where one looks: through
 * the clear part, which has the colour of its lids and the less of it the more
 * it is drawn open, or down the hollow, to its wall or to the page. From the
 * front all of it is where the drawing has it, in the colours of the drawing.
 * When somebody looks elsewhere the hollow is drawn aside in the soft eye: a
 * little at the page, and more where it opens. The eye itself stays.
 */
import type { Drawn, Face } from './face.ts';
import { form, numbers, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { M34 } from './math.ts';

/** How far round an eye goes in every direction, in hundredths of the oval it would be: read out of the drawings, one for the eye at the right and one for the other, from the right on and up. */
const ROUND: readonly (readonly [right: readonly number[] | null, left: readonly number[]])[] = [
  [[95, 98, 101, 105, 112, 122, 118, 111, 106, 102, 100, 100, 100, 102, 105, 110, 117, 122, 118, 106, 99, 95, 94, 95, 98, 103, 112, 122, 118, 111, 105, 101, 99, 99, 101, 104, 110, 118, 130, 131, 115, 106, 100, 96], [97, 99, 102, 106, 114, 122, 118, 112, 106, 103, 101, 100, 100, 102, 105, 110, 116, 121, 117, 103, 98, 92, 93, 94, 97, 102, 110, 123, 128, 117, 109, 104, 101, 100, 100, 103, 107, 112, 118, 125, 117, 108, 101, 98]],
  [[99, 98, 99, 101, 105, 112, 119, 113, 108, 103, 101, 100, 100, 102, 104, 106, 105, 105, 104, 104, 102, 101, 100, 101, 100, 99, 99, 100, 100, 100, 100, 99, 99, 100, 101, 103, 106, 109, 106, 104, 103, 101, 100, 100], [99, 99, 99, 99, 100, 102, 102, 103, 103, 101, 100, 100, 101, 103, 108, 113, 116, 111, 104, 99, 97, 96, 97, 100, 102, 102, 103, 105, 110, 115, 109, 104, 101, 99, 99, 99, 100, 100, 100, 100, 100, 98, 97, 98]],
  [[99, 100, 100, 100, 100, 100, 100, 101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 100, 101, 100, 100, 100, 100, 100, 100, 100, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99], [99, 99, 99, 99, 100, 100, 100, 100, 100, 100, 101, 100, 101, 101, 101, 101, 101, 101, 101, 101, 101, 101, 100, 100, 100, 100, 100, 100, 99, 100, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99]],
  [null, [96, 98, 101, 108, 118, 124, 119, 113, 108, 103, 101, 99, 99, 102, 105, 109, 114, 117, 112, 105, 101, 98, 99, 100, 103, 107, 108, 106, 105, 103, 101, 99, 97, 98, 100, 104, 110, 118, 129, 122, 111, 104, 99, 97]],
];
const SIDES = 44; /** In how many steps it goes up from the cover to its middle. */ const STEPS = 9;
/** How far it stands out of the cover, in parts of how wide it is to one side, and at the most. */ const OUT = 0.98; const MOST = 1.16;
/** How far it reaches under the line that is drawn round it. */ const UNDER = 0.06;
/** How thick a lid is over its middle. At the cover it is nothing: there it grows out of it. */ export const LID = 0.13;
/** How far an eye stands out. */
export const bulges = (wide: number) => Math.min(MOST, wide * OUT);

/** The line round one of the eyes, from its middle, as it is drawn: the one at the right first. */
export function outlineOf(face: Drawn, k: number): (readonly [x: number, y: number])[] { const eye = face.eyes[k]; if (!eye) return []; /* Where somebody has only the other one it is that one in a mirror. */ const round = ROUND[face.tile][k] ?? ROUND[face.tile][1].map((_, i, all) => all[(SIDES * 1.5 - i) % SIDES]); const [wide, high] = eye.inner; return round.map((far, i) => { const a = (i / SIDES) * Math.PI * 2; return [Math.cos(a) * wide * far * 0.01, Math.sin(a) * high * far * 0.01] as const; }); }
/** Both eyes of a face, each with its lids over it: where every point is from the middle of its eye, which way it looks, and what it belongs to. Nothing for an eye that is not there. */
export function bodies(face: Drawn): { at: Float32Array; order: Uint16Array } {
  const at: number[] = []; const order: number[] = [];
  face.eyes.forEach((eye, k) => {
    if (!eye) return; const out = bulges(eye.inner[0]); const edge = outlineOf(face, k).map(([x, y]) => { const far = 1 + UNDER / Math.hypot(x, y); return [x * far, y * far] as const; });
    for (const lid of [0, 1]) {
      const first = at.length / 8; const tall = out + lid * LID; const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => { const l = Math.hypot(nx, ny, nz) || 1; at.push(x, y, z, nx / l, ny / l, nz / l, k, lid); };
      for (let s = 0; s < STEPS; s++) {
        // The steps lie closer together where it goes up steeply.
        const u = (s / STEPS) * (Math.PI / 2); const [t, z] = [Math.cos(u), Math.sin(u)];
        edge.forEach(([x, y], i) => { const [px, py] = edge[(i + SIDES - 1) % SIDES]; const [qx, qy] = edge[(i + 1) % SIDES]; /* Across the edge, as far out as it is round there. */ const [ex, ey] = [qy - py, px - qx]; const l = Math.hypot(ex, ey) || 1; const r = (x * ex + y * ey) / l; put(x * t, y * t, z * tall, (ex / l) * t * tall, (ey / l) * t * tall, z * r); });
      }
      put(0, 0, tall, 0, 0, 1); const top = first + STEPS * SIDES;
      for (let s = 0; s < STEPS; s++) for (let i = 0; i < SIDES; i++) { const [a, b] = [first + s * SIDES + i, first + s * SIDES + ((i + 1) % SIDES)]; if (s === STEPS - 1) order.push(a, b, top); else order.push(a, b, b + SIDES, a, b + SIDES, a + SIDES); }
    }
  }); return { at: new Float32Array(at), order: new Uint16Array(order) };
}

/** What everything of a figure goes through last: the light that comes from above, the floor's colour from below, the glow of the large sparkle round its edge, and the air before it. */
export const AIRED = `vec3 aired(vec3 c, vec3 n, vec3 at, vec3 from, float away) {
  float up = clamp(at.y / 34., 0., 1.); c *= mix(light.a, 1., smoothstep(0., .55, up)); c = mix(c, c * light.rgb, (1. - up) * .3);
  float side = 1. - abs(dot(n, normalize(from - at))); c = mix(c, rim.rgb, rim.a * pow(side, 2.6) * clamp(.35 + n.z * .5 + n.y * .45, 0., 1.)); return mix(c, fog.rgb, fog.a * (1. - exp(-pow(away / fogAt.x, 2.)))); }
/** The side that has its back to the large sparkle is a little darker. */
vec3 shaded(vec3 n) { float l = .5 + .5 * dot(n, normalize(vec3(.12, .62, .77))); return mix(vec3(shade, shade * .992, shade * .985), vec3(1.), smoothstep(.05, .72, l)); }`;

const VERTEX = `layout(location=0) in vec3 aAt; layout(location=1) in vec3 aWay; layout(location=2) in vec2 aOf;
uniform vec4 bones[3], root[3], book, mids[2]; uniform mat4 view; uniform vec3 eye; uniform float open, sole, front;
out vec3 at, way, world, turn; out float away; flat out vec3 from; flat out int of, lid;
vec3 by(vec4 m[3], vec4 p) { return vec3(dot(m[0], p), dot(m[1], p), dot(m[2], p)); }
/** The other way round, for something that is turned and carried, and as large in every direction. */
vec3 back(vec4 m[3], vec3 p) { vec3 d = p - vec3(m[0].w, m[1].w, m[2].w); return (m[0].xyz * d.x + m[1].xyz * d.y + m[2].xyz * d.z) / dot(m[0].xyz, m[0].xyz); }
void main() {
  of = int(aOf.x); lid = int(aOf.y); at = aAt; way = aWay; vec3 mid = vec3(mids[of].xy - vec2(0., sole), front); vec3 p = mid + aAt; float ca = cos(open), sa = sin(open);
  // It lies on the cover, and goes with it when that opens.
  vec2 r = vec2(p.x - book.x, p.z - book.w); p = vec3(book.x + r.x * ca - r.y * sa, p.y, book.w + r.x * sa + r.y * ca); vec3 n = vec3(aWay.x * ca - aWay.z * sa, aWay.y, aWay.x * sa + aWay.z * ca);
  world = by(root, vec4(by(bones, vec4(p, 1.)), 1.)); turn = by(root, vec4(by(bones, vec4(n, 0.)), 0.)); away = distance(world, eye); gl_Position = view * vec4(world, 1.);
  vec3 e = back(bones, back(root, eye)); vec2 h = vec2(e.x - book.x, e.z - book.w); from = vec3(book.x + h.x * ca + h.y * sa, e.y, book.w - h.x * sa + h.y * ca) - mid;
}`;
const FRAGMENT = `in vec3 at, way, world, turn; in float away; flat in vec3 from; flat in int of, lid; out vec4 colour;
uniform sampler2D kit; uniform vec4 light, fog, rim, inner[2], lids[2], hollows[2], lidOf, skins[4], made; uniform vec2 fogAt, large; uniform vec3 eye; uniform float there, shade, low;
${AIRED}
float tall;
/** Where the middle of the hollow is, so high over the page: it is held there, and drawn aside where it opens. */
vec2 middle(float z) { return mix(hollows[of].zw, hollows[of].xy, mix(.45, 1., clamp((z + low) / (tall + low), 0., 1.))); }
/** And how much of its width is left there: it becomes narrower towards the page. */
float wide(float z) { return mix(made.x, 1., smoothstep(0., 1., clamp((z + low) / (tall + low), 0., 1.))); }
/** How far inside of the hollow a place is. Less than nothing is in the silicone round it. */
float inside(vec3 p) { float k = wide(p.z); vec2 q = (p.xy - middle(p.z)) / k; vec2 u = q / large; vec2 c = clamp(u, -.96, .96); vec2 both = (texture(kit, vec2(lidOf.z * .25 + .125 + (c.x * .5 + .5) * .125, .5 + (.5 - c.y * .5) * .5)).rg * 255. - 128.) / 127. * .4; /* Its opening is as it is drawn, and behind that the hand no longer trembles. */ return (mix(both.y, both.x, smoothstep(tall - .22, tall - .06, p.z)) - length((u - c) * large)) * k; }
/** The hollow as it is drawn, at that place. */
vec3 drawn(vec3 p, float from) { /* What is behind it is a page. */ if (lidOf.w > .5) return vec3(1.); vec2 u = clamp((p.xy - middle(p.z)) / large * from, -.93, .93); return texture(kit, vec2(lidOf.z * .25 + (u.x * .5 + .5) * .125, .5 + (.5 - u.y * .5) * .5)).rgb; }
/** Which way its wall looks: into it. */
vec2 walls(vec3 p) { const float e = .03; vec2 g = vec2(inside(p + vec3(e, 0., 0.)) - inside(p - vec3(e, 0., 0.)), inside(p + vec3(0., e, 0.)) - inside(p - vec3(0., e, 0.))); return g / max(length(g), 1e-4); }
/** How far over the edges of the two lids a place is: the upper first. That of a roof falls away to both sides, and two of them leave the brand's sparkle between them. */
vec2 edges(vec2 q) {
  float hx = inner[of].x, hy = inner[of].y, X = clamp(q.x / hx, -1., 1.); float roof = lidOf.x * sqrt(max(0., 1. - pow(1. - abs(X), 2.))); float U = lids[of].x, L = lids[of].y; float bow = lidOf.x > 0. ? 0. : lids[of].z * .17 * hx * (1. - X * X);
  return vec2(q.y - (mix(hy, 0., U) - roof + inner[of].z * q.x * (1. - U) + bow * U), mix(-hy, 0., L) + roof + inner[of].w * q.x * (1. - L) + bow * L - q.y); }
/** The same as a measure: where an edge is steep it is nearer than it is high. */
vec2 nearer(vec2 d, float w) { return d / vec2(max(length(vec2(dFdx(d.x), dFdy(d.x))) / w, 1.), max(length(vec2(dFdx(d.y), dFdy(d.y))) / w, 1.)); }
/** What a place in the hollow shows that is seen from there on: the page, its wall, or nothing, where one looks out of it again. */
bool looked(vec3 p, vec3 d, out vec3 c) {
  for (int i = 0; i < 14; i++) {
    float r = inside(p); if (r < .006 && i > 0) break; float h = max(length(d.xy), 1e-3); float s = max(r * .94, .012) / h; float down = d.z < -1e-3 ? (p.z + low) / -d.z : 1e3;
    if (down < s) { p += d * down; float r = inside(p); c = drawn(p, 1. - .55 * made.y); /* The page is light where light comes to it, and that is from above, over the rim. */ float falls = smoothstep(-.3, .2, inside(vec3(p.xy + vec2(.06, .34), tall))); vec3 dim = mix(skins[0].rgb, skins[1].rgb, .3) * mix(vec3(1.), c, .6); c = mix(c, min(c, dim), .5 * (1. - smoothstep(0., .06, r)) + .10 * (1. - falls)); return true; }
    p += d * s; if (i > 0) { vec2 o = p.xy / inner[of].xy; float cap = tall * sqrt(max(0., 1. - dot(o, o))); if (p.z > cap + .03) return false; }
  }
  // Its wall is the eye itself, cut through: lighter at the page, and darker on the side that hangs over.
  vec2 n = walls(p); float up = clamp((p.z + low) / (tall + low), 0., 1.); float turned_ = smoothstep(-.9, .9, n.y * .85 + n.x * .2); vec3 own = drawn(p, 1.); /* Light comes back from the page: the deeper, the lighter it is. */ vec3 soft = mix(vec3(1.), mix(skins[0].rgb, skins[1].rgb, .45 + .5 * turned_), smoothstep(.12, 1., up) * mix(.72, 1., turned_)); c = mix(mix(own, mix(own, own * skins[1].rgb, .5), turned_), soft, made.y); return true;
}
void main() {
  tall = made.z * inner[of].x; tall = min(tall, made.w); vec3 N = normalize(way); vec3 V = normalize(from - at); float nv = dot(N, V); if (nv <= 0.) discard; vec2 q = at.xy; float w = clamp(.5 * (length(dFdx(at)) + length(dFdy(at))), .002, .2); float hy = inner[of].y;
  vec2 d = nearer(edges(q), w); vec3 n = normalize(turn); vec3 up_ = normalize(from * .5 + vec3(0., length(from) * .62, length(from) * .2)); float gloss = pow(max(dot(N, normalize(V + up_)), 0.), 120.); float ring = 1. - smoothstep(.20, .20 + clamp(fwidth(nv) * 1.5, .05, .5), nv); vec3 c;
  if (lid == 1) {
    // The lid that lies above is seen, and its edge is a soft one.
    float upper = lids[of].w > .5 && d.y > 0. ? 0. : step(0., d.x); float e = upper > .5 ? d.x : d.y; if (max(d.x, d.y) < 0.) discard;
    vec2 raw = edges(q); float to = clamp((upper > .5 ? raw.x : raw.y) / (hy * .9), 0., 1.); c = mix(skins[3].rgb, mix(skins[1].rgb, skins[2].rgb, to * .8), smoothstep(lidOf.y - w * .7, lidOf.y + w * .7, e));
    c *= shaded(n); c = mix(c, vec3(1.), .16 * pow(max(dot(N, normalize(V + up_)), 0.), 16.));
  } else {
    float in_ = inside(at); float a = smoothstep(-w, w, in_); vec3 hole = vec3(1.); bool sees = a > .003 ? looked(at + vec3(0., 0., -.002), -V, hole) : true; if (!sees) { if (a > .5) discard; a = 0.; }
    // Through the clear silicone one sees the page under it, and the hollow from outside.
    vec3 R = refract(-V, N, 1. / 1.22); R.z = min(R.z, -.12); R = normalize(R); vec3 p = at; float way_ = 0.; float met = 0.; vec2 wall = vec2(0.);
    for (int i = 0; i < 9; i++) { float r = -inside(p); if (r < .012 && i > 0) { met = 1.; wall = walls(p); break; } float s = max(r * .92, .02) / max(length(R.xy), 1e-3); float down = (p.z + low) / -R.z; if (down < s) { way_ += down; p += R * down; break; } p += R * s; way_ += s; }
    /* So much of its lids' colour is in it, as the drawing has it from the front, and more where one looks through more of it. */
    float deep = tall * sqrt(max(0., 1. - dot(q / inner[of].xy, q / inner[of].xy) * .8)) + low; float more = mix(1., clamp(way_ / max(deep, .2), .5, 2.2), .55) * mix(.9, 1.06, deep / (tall + low)); vec3 glass = skins[0].rgb; vec3 thick = mix(skins[0].rgb, skins[1].rgb, clamp((more - 1.) * .55, 0., .8)); glass = mix(mix(glass, vec3(1.), .10 * clamp(1. - more, 0., 1.) * 2.), thick, step(1., more));
    /* The hollow in it: its wall is lit from inside, and dark where one looks along it. */
    float along = abs(dot(wall, normalize(R.xy + 1e-4))); glass = mix(glass, mix(mix(skins[0].rgb, skins[1].rgb, .62), mix(skins[0].rgb, vec3(1.), .42), smoothstep(.15, .85, along)), met * .55);
    // It becomes its lids little by little, and a little of their shade lies on it.
    float lidded = 1. - smoothstep(0., .5, -max(d.x, d.y)); glass = mix(glass, mix(skins[0].rgb, skins[1].rgb, .62), .30 * lidded); glass *= mix(1., .965, 1. - smoothstep(0., .34, -d.x));
    glass *= mix(vec3(1.), shaded(n), .7); { /* The edge it was cut out at catches the light below, and lies in its own shade above. */ float cut = (1. - smoothstep(0., .085, -in_)) * (1. - a); if (cut > .01) { float lies = walls(at).y; glass = mix(glass, lies > 0. ? vec3(1.) : skins[1].rgb, cut * (lies > 0. ? .55 : .5) * abs(lies)); } } glass = mix(glass, vec3(1.), .30 * pow(1. - nv, 3.)); glass = mix(glass, vec3(1.), .7 * smoothstep(.2, .95, gloss));
    c = mix(glass, hole, a);
    // Where a lid begins one sees how thick it is.
    float under = smoothstep(-w * .7, w * .7, max(d.x, d.y)); c = mix(c, mix(skins[3].rgb, skins[2].rgb, .35), under); ring *= 1. - a;
  }
  c = mix(c, skins[3].rgb, ring * .85); colour = vec4(aired(c, n, world, eye, away), there);
}`;

/** How far it is from the front of the cover down to the page. */ const PAGE = 0.05;
/** What the hollow of each of the four is like: how much of its width is left at the page, and how much of its wall has the colour of the eye and not that of the drawing. */
const MADE = [[0.965, 0.95], [0.93, 0.8], [0.70, 0], [0.90, 0]] as const;
/** What the eyes are painted with: one program for all of them. */
export class Glass {
  readonly program: Program; private readonly gl: GL;
  constructor(gl: GL) { this.gl = gl; this.program = program(gl, VERTEX, FRAGMENT); }
  /** The eyes of one face, as the card has them. */
  make(face: Drawn): Eyeballs { return new Eyeballs(this.gl, this.program, face); }
}
export type Colours = readonly [glass: readonly number[], skin: readonly number[], dark: readonly number[], ink: readonly number[]];
type Held = { bones: Float32Array; root: M34; opens: readonly [number, number]; face: Pick<Face, 'lids' | 'hollows'> }; type Around = { light: readonly number[]; fog: readonly number[]; far: number; rim?: readonly number[]; shade?: number };
export class Eyeballs {
  private readonly gl: GL; private readonly p: Program; private readonly form: WebGLVertexArrayObject; private readonly list: WebGLBuffer; /** Whether they are those of somebody who was made: their hollow is white, whoever drew it. */ private own = false; /** Where the middle of each of them is. */ readonly at: readonly (readonly [number, number])[]; private readonly many: number; private readonly face: Drawn; private readonly mids: number[]; private readonly inner: number[]; /** What they are made of: the clear part, the lids, the lids where they are in the shade, and the line at their edge. */ skins: Float32Array;
  constructor(gl: GL, p: Program, face: Drawn) {
    this.gl = gl; this.p = p; this.face = face; const { at, order } = bodies(face); this.many = order.length; const F = { type: gl.FLOAT, step: 32 }; this.list = numbers(gl, at); this.at = face.eyes.map((one) => (one ? [one.box[0], one.box[1]] : [0, 900])); this.form = form(gl, [[this.list, [{ at: 0, size: 3, from: 0, ...F }, { at: 1, size: 3, from: 12, ...F }, { at: 2, size: 2, from: 24, ...F }]]], order);
    this.mids = face.eyes.flatMap((one) => (one ? [one.box[0], one.box[1], 0, 0] : [0, 0, 0, 0])); this.inner = face.eyes.flatMap((one) => (one ? [...one.inner, ...one.lean] : [1, 1, 0, 0])); this.skins = skinsOf([face.white, face.skin, face.dark, face.ink]);
  }
  /** Other colours for the same eyes. */
  dye([glass, skin, dark, ink]: readonly (readonly number[])[]) { this.own = true; this.skins = skinsOf([glass, skin, dark, ink]); }
  end() { this.gl.deleteBuffer(this.list); this.gl.deleteVertexArray(this.form); }
  paint(view: M44Like, eye: readonly number[], kit: WebGLTexture, { book, sole }: { sole: number; book: { silx: readonly [number, number]; x: readonly [number, number]; sil: readonly [number, number]; inner: number; front: number } }, m: Held, air: Around, there = 1) {
    const { gl, p, face } = this; const u = p.at; p.use(); gl.bindVertexArray(this.form); show(gl, 1, kit, u('kit')); const [from, wall] = this.own ? [MADE[face.tile][0], 0.95] : MADE[face.tile];
    gl.uniform4fv(u('bones'), m.bones.subarray(0, 12)); gl.uniform4fv(u('root'), m.root); gl.uniformMatrix4fv(u('view'), false, view); gl.uniform3f(u('eye'), eye[0], eye[1], eye[2]); gl.uniform4f(u('book'), book.silx[0] + 0.4, book.x[1] - book.silx[0] - 0.4, book.sil[1], book.inner); gl.uniform1f(u('open'), m.opens[0]); gl.uniform1f(u('sole'), sole); gl.uniform1f(u('front'), book.front); gl.uniform1f(u('low'), book.front - book.inner + PAGE);
    gl.uniform4fv(u('mids'), this.mids); gl.uniform4fv(u('inner'), this.inner); gl.uniform4fv(u('lids'), m.face.lids); gl.uniform4f(u('lidOf'), face.lid.roof, face.lid.line, face.tile, this.own ? 1 : 0); gl.uniform4fv(u('skins'), this.skins); gl.uniform4f(u('made'), from, wall, OUT, MOST); gl.uniform2f(u('large'), face.hollow[0], face.hollow[1]);
    gl.uniform4fv(u('hollows'), face.eyes.flatMap((one, i) => (one ? [m.face.hollows[i * 2] - one.box[0], m.face.hollows[i * 2 + 1] - one.box[1], one.hollow[0] - one.box[0], one.hollow[1] - one.box[1]] : [0, 0, 0, 0])));
    gl.uniform4fv(u('light'), air.light); gl.uniform4fv(u('fog'), air.fog); gl.uniform4fv(u('rim'), air.rim ?? NONE); gl.uniform2f(u('fogAt'), air.far, 0); gl.uniform1f(u('there'), there); gl.uniform1f(u('shade'), air.shade ?? 1); gl.drawElements(gl.TRIANGLES, this.many, gl.UNSIGNED_SHORT, 0);
  }
}
const NONE = [0, 0, 0, 0]; /** Four colours of a drawing, as the painter wants them. */ export const skinsOf = (all: Colours) => new Float32Array(all.flatMap((c) => [c[0] / 255, c[1] / 255, c[2] / 255, 1]));
