/**
 * The flowers, with a front, a back and sides. Seen from the front and open one
 * is the drawing: the same petals in the same hinges, the same heart, stem and
 * leaves. What the drawing does not say, how far a leaf reaches forwards and
 * how thick a heart is, lies along the line one looks, so it changes nothing.
 */
import { Rig, type Kind, type Pose } from './blossom.ts';
import { form, numbers, program, show, type GL, type M44Like, type Program } from './gl.ts';
import { LIGHT, MOVES, shine, type Light, type Stir } from './light.ts';
import { OWN, petals, type Ground, type RGBA, type Tint } from './look.ts';
import { flat, joined, RAD, seen, type V3 } from './math.ts';
import { CELL, PLACES, turned, type Place } from './plan.ts';
import { HEART, LEAF, LEAF_BOX, LEAF_SIZE, PETAL, trace, type P } from './shapes.ts';

/** The colours a flower can have: the four of the garden and those of the ring. */
export const TINTS: readonly Tint[] = ['white', 'green', 'purple', 'deep', 0, 36, 60, 132, 168, 192, 216, 240, 276, 312, 336, 24];

/** The colours of all of them on a floor, one after another: petal, foot and line. */
export const tintsOf = (floor: Ground, hue: number): number[] => TINTS.flatMap((tint) => { const one = petals(tint, floor, hue); return [...one.petal, ...one.foot, ...one.line]; });

const SHARED = `uniform mat4 view; uniform vec3 eye; layout(location=1) in vec4 aX; layout(location=2) in vec4 aY; layout(location=3) in vec4 aZ; layout(location=4) in vec4 aMore; out vec3 where; out float light;
vec3 put(vec3 p) { vec4 q = vec4(p, 1.); return vec3(dot(aX, q), dot(aY, q), dot(aZ, q)); } vec3 turn(vec3 n) { return normalize(vec3(dot(aX.xyz, n), dot(aY.xyz, n), dot(aZ.xyz, n))); }
void end(vec3 at, vec3 n) { vec3 l = normalize(vec3(.32, .84, .44)); vec3 to = normalize(eye - at); if (dot(n, to) < 0.) n = -n; light = .5 + .5 * dot(n, l); where = at; gl_Position = view * vec4(at, 1.); }`;
/** `self` is how much of its own light a flower has, wherever it stands: at night nearly all of it. */
const AIR = `in vec3 where; in float light; out vec4 colour; uniform vec3 eye; uniform float self;
${LIGHT}
vec4 lit(vec3 c, vec3 dark) { c = mix(dark, c, smoothstep(.0, .5, light)) * mix(seenAt(where.xz), 1., self); return vec4(aired(c, where - eye), 1.); }`;
const PETAL_V = `layout(location=0) in vec3 aPlace; ${SHARED} uniform vec4 tints[${TINTS.length * 3}]; out vec2 p; flat out vec3 petal, foot, line;
void main() {
  // A petal hangs in a hinge at the middle; its sides come forwards a little and its tip goes back.
  p = aPlace.xy; float a = aMore.x, b = aMore.y; float r = -p.y; vec2 beside = vec2(cos(a), -sin(a)), out_ = vec2(sin(a), cos(a)); vec3 n = vec3(-out_ * sin(b), cos(b)); float side = p.x / 26.26; float along = r / 130.; float shut = smoothstep(.87, 1.40, b); float off = mix(5.2 * side * side - 7. * along * along * along, 17. * side * side + 3.4 * side - 14.5 * sin(3.1416 * along) + 8. * along * along * along + aMore.z * .5, shut);
  vec3 at = vec3(beside * p.x + out_ * r * cos(b), r * sin(b) + aMore.z) + n * off; vec3 bent = normalize(n - vec3(beside, 0.) * side * mix(.36, 1.3, shut) + vec3(out_ * cos(b), sin(b)) * along * along * .16);
  int i = int(aMore.w); petal = tints[i * 3].rgb; foot = tints[i * 3 + 1].rgb; line = tints[i * 3 + 2].rgb; end(put(at), turn(bent)); }`;
/** The petal of the design file itself: how light it is from its foot to its tip, its line, and its grain. */
const PETAL_F = `in vec2 p; flat in vec3 petal, foot, line; ${AIR} uniform sampler2D drawn; void main() {
  vec3 s = texture(drawn, vec2((128. + p.x * 4.2) / 256., (561.2 + p.y * 4.2) / 576.)).rgb; vec3 c = mix(foot, petal, s.r); c = mix(c, foot * .93, (1. - s.b) * .30); vec4 body = lit(c, mix(c, foot, .62)), edge = lit(line, line); colour = mix(body, edge, s.g); }`;
const CORE_V = `layout(location=0) in vec4 aPlace; ${SHARED} out float part; void main() { vec3 p = aPlace.xyz; part = aPlace.w; if (part < 1.5) p = vec3(p.xy * aMore.x, 27. + p.z * aMore.x * 2.2); else p = vec3(p.xy * aMore.y, p.z + aMore.z + length(p.xy) * aMore.y * aMore.w); end(put(p), turn(part < .5 ? vec3(aPlace.xy * .0035, 1.) : part < 1.5 ? vec3(aPlace.xy * .02, -.2) : vec3(aPlace.xy * .012, -1.))); }`;
const CORE_F = `in float part; ${AIR} uniform vec4 own[5]; void main() { vec3 c = part < .5 ? own[4].rgb : part < 1.5 ? own[4].rgb * .80 : part < 2.5 ? own[0].rgb : own[1].rgb; colour = lit(c, c * .86); }`;
/** A stem is a round of points on a line that bends; the line round it is the same again, a little wider and turned inside out. */
const STEM_V = `layout(location=0) in vec3 aPlace; ${SHARED} uniform float wide; void main() {
  vec3 a = aX.xyz, b = vec3(aX.w, aY.xy), c = vec3(aY.zw, aZ.x), d = aZ.yzw; float t = aPlace.z, u = 1. - t; vec3 at = u * u * u * a + 3. * u * u * t * b + 3. * u * t * t * c + t * t * t * d; vec3 way = normalize(3. * u * u * (b - a) + 6. * u * t * (c - b) + 3. * t * t * (d - c) + vec3(0., 1e-4, 0.));
  vec3 side = vec3(cos(aMore.y), 0., -sin(aMore.y)); vec3 ahead = normalize(cross(side, way)); side = normalize(cross(way, ahead)); vec3 n = side * aPlace.x + ahead * aPlace.y; float r = aMore.x * mix(1., .82, t); end(at + n * (r + wide * aMore.z), n); }`;
const STEM_F = `${AIR} uniform vec4 own[5]; uniform float wide; void main() { vec3 c = wide > 0. ? own[1].rgb : own[0].rgb; colour = lit(c, wide > 0. ? c : c * .84); }`;
const LEAF_V = `layout(location=0) in vec4 aPlace; ${SHARED} out float edge; out float down; void main() { edge = aPlace.z; down = aPlace.w; float l = -aPlace.x / 719.; float z = 719. * (l * .56 - l * l * .16) - (aPlace.y - ${(LEAF_BOX.top - LEAF_BOX.high * 0.24).toFixed(2)}) * .66; end(put(vec3(aPlace.xy, z)), turn(normalize(vec3(aMore.x * .5, .62, 1.)))); }`;
const LEAF_F = `in float edge, down; ${AIR} uniform vec4 own[5]; void main() { float w = fwidth(edge); vec3 c = mix(own[2].rgb, own[0].rgb, down); c = mix(own[3].rgb, c, smoothstep(20. - w * .5, 20. + w * .5, edge)); colour = lit(c, c * .84); }`;
/**
 * Whoever stands far away is a picture of itself: taken here of the same
 * flower, once for every kind and colour, and again when the colours change.
 */
const CARD = { wide: 160, high: 320, /** What one picture shows, in the drawing's units: to each side, and from below the foot to over the head. */ side: 150, low: -24, top: 576 - 24 } as const;
const CARD_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aHow; uniform mat4 view; uniform vec3 eye; uniform vec4 turned; uniform vec2 origin; uniform vec3 grow; uniform vec4 lane; uniform uvec3 gone; uniform vec3 which; uniform float t, still, big;
${MOVES}
out vec2 on; out vec3 where; out float down;
void main() {
  int n = gl_InstanceID; if (((gone[n / 32] >> uint(n % 32)) & 1u) == 1u) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); vec2 p = (aAt.xy + .5) * ${CELL.toFixed(2)}; vec2 mid = origin + vec2(turned.x * p.x + turned.y * p.y, turned.z * p.x + turned.w * p.y); float there = clamp((grow.z - 30. - distance(mid, grow.xy)) / 46., 0., 1.); if (there <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float up = there < 1. ? 1. - pow(1. - there, 3.) * cos(there * 8.) : 1.; float s = aHow.x * big * up; int row = int(aAt.w); float y = heave(mid);
  // It breathes, leans with the others in the air that goes over the bed, and hops now and then as it does in the garden.
  float beat = mod(t * still + aHow.y * 97., 6. + aHow.y * 9.); float fly = clamp((beat - .13) / .36, 0., 1.); float hop = 4. * fly * (1. - fly); float duck = smoothstep(0., .10, beat) * (1. - smoothstep(.13, .2, beat)) + smoothstep(.49, .55, beat) * (1. - smoothstep(.57, .72, beat)); y += hop * 74. * s; float tall = 1. - .13 * duck + .05 * hop;
  float lean = still * (.024 * sin(t * 1.85 + aHow.y * 40.) + .034 * sin(dot(mid, vec2(.021, .013)) - t * .9)); vec2 to = normalize(eye.xz - mid); vec3 side = vec3(to.y, 0., -to.x);
  // Whoever stands between somebody and the eye bows aside.
  vec2 l = lane.zw - lane.xy; float k = dot(mid - lane.xy, l) / max(dot(l, l), 1.); float beside = dot(mid - lane.xy, normalize(vec2(l.y, -l.x) + 1e-5)); float bow = (1. - smoothstep(9., 26., abs(beside))) * smoothstep(-.02, .12, k) * (1. - smoothstep(1., 1.12, k)) * 1.05 * (beside * dot(side.xz, vec2(l.y, -l.x)) < 0. ? -1. : 1.); float high = mix(${CARD.low.toFixed(1)}, ${CARD.top.toFixed(1)}, q.y) * s * tall; float wide = (q.x * 2. - 1.) * ${CARD.side.toFixed(1)} * s * (1. + .06 * duck); float cb = cos(bow), sb = sin(bow); vec2 e = vec2(wide + lean * high, high - lean * wide); e = vec2(e.x * cb + e.y * sb, e.y * cb - e.x * sb); vec3 at = vec3(mid.x, y, mid.y) + side * e.x + vec3(0., max(e.y, .2), 0.);
  // Seen from above it leans back a little, so that its face stays its face.
  at.xz += -to * high * .16 * clamp((eye.y - y) / 90., 0., 1.); where = at; down = q.y; float c = which[row]; float x = aHow.z > 0. ? q.x : 1. - q.x; on = vec2((c + x) / ${TINTS.length.toFixed(1)}, (float(row) + q.y) / 3.); gl_Position = view * vec4(at, 1.); }`;
const CARD_F = `in vec2 on; in vec3 where; in float down; out vec4 colour; uniform vec3 eye; uniform float self; uniform sampler2D art;
${LIGHT}
void main() { vec4 s = texture(art, on); float a = clamp((s.a - .45) / max(fwidth(s.a), .0001) + .5, 0., 1.); if (a < .02) discard; vec3 c = s.rgb / max(s.a, .001) * mix(seenAt(where.xz), 1., self) * mix(.62, 1., smoothstep(.0, .42, down)); colour = vec4(aired(c, where - eye), a); }`;
const HALO_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aColour; uniform mat4 view; uniform vec3 right, up, eye; out vec2 p; out vec4 c; void main() { p = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; c = aColour; c.a *= .22 + .40 * exp(-distance(eye, aAt.xyz) / 210.); gl_Position = view * vec4(aAt.xyz + (right * p.x + up * p.y) * aAt.w, 1.); }`;
/** The light behind a head, in the four steps the garden has it. */
const HALO_F = `in vec2 p; in vec4 c; out vec4 colour; void main() { float r = (length(p) - .3) / .7; if (r > 1.) discard; float a = r < 0. ? .8 : r < .4 ? mix(.8, .44, r / .4) : r < .72 ? mix(.44, .13, (r - .4) / .32) : mix(.13, 0., (r - .72) / .28); colour = vec4(c.rgb, c.a * a); }`;

const ROOM = 256;
/** One kind of part, as often as there are flowers. */
class Many {
  readonly data: Float32Array; private readonly list: WebGLBuffer; readonly form: WebGLVertexArrayObject; count = 0; private readonly gl: GL; private readonly size: number;
  constructor(gl: GL, room: number, mesh: Float32Array, wide: number, order: Uint16Array) { this.gl = gl; this.size = order.length; this.data = new Float32Array(room * 16); this.list = numbers(gl, room * 64, true); this.form = form(gl, [[numbers(gl, mesh), [{ at: 0, size: wide }]], [this.list, [1, 2, 3, 4].map((at, i) => ({ at, size: 4, step: 64, from: i * 16, each: true }))]], order); }
  send() { const { gl } = this; if (!this.count) return; gl.bindBuffer(gl.ARRAY_BUFFER, this.list); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * 16); }
  draw() { const { gl } = this; if (!this.count) return; gl.bindVertexArray(this.form); gl.drawElementsInstanced(gl.TRIANGLES, this.size, gl.UNSIGNED_SHORT, 0, this.count); }
  get full() { return (this.count + 16) * 16 > this.data.length; }
}
/** A net of `rows` by `columns`. */
const net = (rows: number, columns: number, round = false) => { const out: number[] = []; const wide = round ? columns : columns + 1; for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) { const a = r * wide + c; const b = r * wide + ((c + 1) % wide); out.push(a, b, a + wide, b, b + wide, a + wide); } return out; };

function petalMesh(): [Float32Array, Uint16Array] { const [rows, columns] = [8, 4]; const half = Math.sqrt(PETAL.round ** 2 - PETAL.beside ** 2); const out: number[] = []; for (let r = 0; r <= rows; r++) { const y = -PETAL.widest + half * Math.cos((Math.PI * r) / rows); const w = Math.max(r === 0 ? 2.4 : 0, Math.sqrt(PETAL.round ** 2 - (y + PETAL.widest) ** 2) - PETAL.beside); for (let c = 0; c <= columns; c++) out.push(w * (c / columns * 2 - 1), y, 0); } return [new Float32Array(out), new Uint16Array(net(rows, columns))]; }
/** The heart and, behind the petals, the same shape in green that holds them. Each ring is the outline once more: how large, how far forwards and which part of it. */
function coreMesh(): [Float32Array, Uint16Array] {
  const edge = trace(HEART, 2); const n = edge.length; const rings: readonly (readonly [number, number, number])[] = [[0, 5, 0], [0.7, 3.8, 0], [1, 0, 0], [1, 0, 1], [0.92, -7, 1], [0.4, -29, 1], [0.1, 1, 3], [1, 0, 3], [0.9, -3.4, 3], [0.9, -3.4, 2], [0.45, -8, 2], [0.14, -19, 2]];
  const out: number[] = []; const order: number[] = []; rings.forEach(([k, z, part]) => edge.forEach(([x, y]) => out.push(x * k, y * k, z, part))); const quads = net(1, n, true); for (const r of [0, 1, 3, 4, 6, 7, 9, 10]) order.push(...quads.map((i) => i + r * n)); return [new Float32Array(out), new Uint16Array(order)];
}
function stemMesh(): [Float32Array, Uint16Array] { const [rows, sides] = [9, 6]; const out: number[] = []; for (let r = 0; r <= rows; r++) for (let c = 0; c < sides; c++) { const a = (c / sides) * Math.PI * 2; out.push(Math.sin(a), Math.cos(a), r / rows); } return [new Float32Array(out), new Uint16Array(net(rows, sides, true))]; }
/** A leaf from the stem to its tip, in strips across. Every point knows how far it is from the edge, for the line inside it. */
function leafMesh(): [Float32Array, Uint16Array] {
  const edge = trace(LEAF, 10); const tip = edge.reduce((best, p, i) => (p[0] < edge[best][0] ? i : best), 0); const first = edge.slice(0, tip + 1); const second = [...edge.slice(tip), LEAF[LEAF.length - 1]];
  const at = (side: readonly P[], x: number) => { for (let i = 0; i + 1 < side.length; i++) { const [a, b] = [side[i], side[i + 1]]; if ((a[0] >= x && b[0] <= x) || (a[0] <= x && b[0] >= x)) { const t = Math.abs(b[0] - a[0]) < 1e-6 ? 0 : (x - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * t; } } return side[0][0] > x ? side[side.length - 1][1] : side[0][1]; };
  const away = (x: number, y: number) => { let best = 1e9; const all = [...first, ...second.slice(1)]; for (let i = 0; i + 1 < all.length; i++) { const [a, b] = [all[i], all[i + 1]]; const [dx, dy] = [b[0] - a[0], b[1] - a[1]]; const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)); } return best; };
  const columns = 14; const across = [0, 0.06, 0.34, 0.66, 0.94, 1]; const out: number[] = []; const far = -edge[tip][0]; for (let c = 0; c <= columns; c++) { const u = c / columns; const x = -far * (1 - (1 - u) ** 1.6 * (1 - 0) ) * 0.9995; const [top, low] = [at(first, x), at(second, x)]; for (const v of across) { const y = top + (low - top) * v; out.push(x, y, v === 0 || v === 1 ? 0 : away(x, y), Math.min(1, Math.max(0, (LEAF_BOX.top - y) / LEAF_BOX.high))); } }
  return [new Float32Array(out), new Uint16Array(net(columns, across.length - 1))];
}

export class Flowerbed {
  private readonly gl: GL; private readonly petal: Program; private readonly core: Program; private readonly stem: Program; private readonly leaf: Program; private readonly halo: Program; private readonly petals: Many; private readonly cores: Many; private readonly stems: Many; private readonly leaves: Many; private readonly drawn: WebGLTexture; private readonly card: Program; private readonly cards: WebGLVertexArrayObject; private readonly album: Album;
  private readonly tints = new Float32Array(TINTS.length * 12); private readonly own = new Float32Array([...OWN.stem, ...OWN.stemLine, ...OWN.leaf, ...OWN.leafLine, ...OWN.heart]);
  /** How much light of their own they have now. */ self = 0.62;
  /** Soft rounds: the shadows under them, eight numbers each, and the lights behind their heads. */ readonly spots = new Float32Array(ROOM * 8); spotCount = 0; private readonly halos = new Float32Array(ROOM * 8); private haloCount = 0; private readonly haloForm: WebGLVertexArrayObject; private readonly haloList: WebGLBuffer;
  constructor(gl: GL, drawn: WebGLTexture) {
    this.gl = gl; this.drawn = drawn; this.card = program(gl, CARD_V, CARD_F); this.album = album(gl); this.cards = form(gl, [[numbers(gl, new Float32Array(PLACES.flatMap((one) => [one.x, one.z, 0, one.row, sizeOf(one), one.dice, one.dice * 977 % 1 < 0.5 ? 1 : -1, 0]))), [{ at: 0, size: 4, step: 32, each: true }, { at: 1, size: 4, step: 32, from: 16, each: true }]]]); this.petal = program(gl, PETAL_V, PETAL_F); this.core = program(gl, CORE_V, CORE_F); this.stem = program(gl, STEM_V, STEM_F); this.leaf = program(gl, LEAF_V, LEAF_F); this.halo = program(gl, HALO_V, HALO_F);
    const [p, po] = petalMesh(); const [c, co] = coreMesh(); const [s, so] = stemMesh(); const [l, lo] = leafMesh(); this.petals = new Many(gl, ROOM * 10, p, 3, po); this.cores = new Many(gl, ROOM, c, 4, co); this.stems = new Many(gl, ROOM, s, 3, so); this.leaves = new Many(gl, ROOM * 2, l, 4, lo);
    this.haloList = numbers(gl, ROOM * 32, true); this.haloForm = form(gl, [[this.haloList, [{ at: 0, size: 4, step: 32, each: true }, { at: 1, size: 4, step: 32, from: 16, each: true }]]]);
  }
  tint(list: readonly number[]) { this.tints.set(list); }
  begin() { this.petals.count = 0; this.cores.count = 0; this.stems.count = 0; this.leaves.count = 0; this.spotCount = 0; this.haloCount = 0; }
  /** One flower as it is now. `shade` and `shine` are what the floor says about shadow and light. */
  add(o: Pose, tint: number, shade: RGBA, shine: RGBA) {
    if ((o.up <= 0.002 && o.there <= 0.01) || this.petals.full || this.cores.full || this.spotCount >= ROOM - 1) return; const { s } = o;
    // The flower's own three directions in the world: to its side, up and ahead, leaning as it leans.
    const [cp, sp, ct, st, cy, sy] = [Math.cos(o.side * RAD), Math.sin(o.side * RAD), Math.cos(o.fore * RAD), Math.sin(o.fore * RAD), Math.cos(o.yaw), Math.sin(o.yaw)]; const W = o.wide; const H = o.high;
    const ax = [cp, -sp * ct, -sp * st]; const ay = [sp, cp * ct, cp * st]; const az = [0, -st, ct]; const X = [(ax[0] * cy + ax[2] * sy) * W, ax[1] * W, (-ax[0] * sy + ax[2] * cy) * W]; const Y = [(ay[0] * cy + ay[2] * sy) * H, ay[1] * H, (-ay[0] * sy + ay[2] * cy) * H]; const Z = [(az[0] * cy + az[2] * sy) * W, az[1] * W, (-az[0] * sy + az[2] * cy) * W];
    const at = (x: number, y: number, z: number): V3 => [o.x + X[0] * x + Y[0] * y + Z[0] * z, o.base + o.lift + X[1] * x + Y[1] * y + Z[1] * z, o.z + X[2] * x + Y[2] * y + Z[2] * z];
    // The head: turned to its side and up, on the end of the stem.
    const [cu, su, cr, sr] = [Math.cos(o.rx * RAD), Math.sin(o.rx * RAD), Math.cos(o.ry * RAD), Math.sin(o.ry * RAD)]; const hx = [cr, -sr * su, -sr * cu]; const hy = [0, cu, -su]; const hz = [sr, cr * su, cr * cu]; const tall = o.stem * s * o.up; const k = s * o.head; const rings = o.petals.length / 4;
    const mx = (o.bend * o.up + 30 * sr) * s; const my = tall + (6 + 16 * Math.sin((o.rx - 12) * RAD)) * s * o.head; const mz = 13 * cu * cr * s; const m = at(mx, my, mz); const turned = (h: number[], i: number) => (X[i] * h[0] + Y[i] * h[1] + Z[i] * h[2]) * k;
    const rows = [0, 1, 2].map((i) => [turned(hx, i), turned(hy, i), turned(hz, i), m[i]]);
    if (o.there > 0.01 && o.head > 0.01) {
      let wide = 0; const { data } = this.petals; o.petals.forEach((petal, i) => { const q = this.petals.count * 16; for (let r = 0; r < 3; r++) data.set(rows[r], q + r * 4); data[q + 12] = petal.angle * RAD; data[q + 13] = o.bends[i] * RAD; data[q + 14] = -petal.ring * 3; data[q + 15] = tint; this.petals.count += 1; wide = Math.max(wide, Math.cos(o.bends[i] * RAD)); });
      const c = this.cores; const q = c.count * 16; for (let r = 0; r < 3; r++) c.data.set(rows[r], q + r * 4); c.data[q + 12] = (o.n === 4 ? 0.46 : 0.42) * o.heart * (wide > 0.55 ? 1 : 0.62 + wide * 0.69); c.data[q + 13] = 0.4; c.data[q + 14] = -rings * 3 - 1; c.data[q + 15] = Math.tan((o.bends[o.petals.length - 1] < 50 ? o.petals[o.petals.length - 1].lift * 0.85 : 34) * RAD); c.count += 1;
      if (shine[3] > 0.01) { const h = this.haloCount * 8; const r = (130 * Math.max(0.42, wide) + 40) * k; const out = (1 - wide) * 62 * k; const [ox, oy, oz] = [0, 1, 2].map((i) => (X[i] * hz[0] + Y[i] * hz[1] + Z[i] * hz[2]) * out); const own = tint * 12; const c_ = [0, 1, 2].map((i) => shine[i] * 0.6 + this.tints[own + i] * 0.4); this.halos.set([m[0] + ox, m[1] + oy, m[2] + oz, r, c_[0], c_[1], c_[2], shine[3] * o.there * Math.min(1, o.head)], h); this.haloCount += 1; }
    }
    if (o.up > 0.01) {
      const back = (rings * 3 + 16) * k; const e: V3 = [mx - hz[0] * back, my - hz[1] * back, mz - hz[2] * back]; const d: V3 = [e[0] - hz[0] * 30 * k, Math.max(tall * 0.2, e[1] - hz[1] * 30 * k - tall * 0.2), e[2] - hz[2] * 30 * k]; const b: V3 = [o.bend * 0.1 * s, tall * 0.42, 0];
      const curve = [at(0, -0.4, 0), at(...b), at(...d), at(...e)]; const q = this.stems.count * 16; curve.forEach((p, i) => this.stems.data.set(p, q + i * 3)); this.stems.data[q + 12] = 5.5 * s; this.stems.data[q + 13] = o.yaw; this.stems.data[q + 14] = s; this.stems.data[q + 15] = 0; this.stems.count += 1;
      const t = o.leafAt * 0.8; const u = 1 - t; const [f1, f2, f3] = [3 * u * u * t, 3 * u * t * t, t * t * t]; const jx = b[0] * f1 + d[0] * f2 + e[0] * f3; const jy = b[1] * f1 + d[1] * f2 + e[1] * f3; const jz = b[2] * f1 + d[2] * f2 + e[2] * f3; const pivot = LEAF_BOX.top - LEAF_BOX.high * 0.24;
      for (let i = 0; i < 2; i++) {
        const grown = i ? o.leafB : o.leafA; if (grown <= 0.01) continue; const side = i ? -1 : 1; const l = LEAF_SIZE * s; const a = -(i ? o.turnB : o.turnA) * RAD; const [ca, sa] = [Math.cos(a), Math.sin(a)]; const g = l * grown;
        // Round the place where it hangs: first as large as it is, then turned, then onto the stem.
        const lx = [side * g * ca, side * g * sa, 0]; const ly = [-g * sa, g * ca, 0]; const lz = [0, 0, g]; const p = at(jx - side * 3.3 * s + g * sa * pivot, jy + pivot * l - g * ca * pivot, jz); const r = this.leaves.count * 16; const { data } = this.leaves; for (let j = 0; j < 3; j++) { data[r + j * 4] = X[j] * lx[0] + Y[j] * lx[1]; data[r + j * 4 + 1] = X[j] * ly[0] + Y[j] * ly[1]; data[r + j * 4 + 2] = Z[j] * lz[2]; data[r + j * 4 + 3] = p[j]; } data[r + 12] = side; this.leaves.count += 1;
      }
    }
    if (o.shade > 0.01) { const r = 62 * s * (1 - Math.min(0.45, o.lift / (260 * s))); this.spots.set([o.x, o.base + 0.05, o.z, r, shade[0], shade[1], shade[2], shade[3] * 1.15 * o.shade], this.spotCount * 8); this.spotCount += 1; }
  }
  /** The lights lie behind everybody, so they are painted before them. */
  shine(view: M44Like, eye: V3, right: V3, up: V3) { if (!this.haloCount) return; const { gl, halo } = this; halo.use(); gl.bindVertexArray(this.haloForm); gl.bindBuffer(gl.ARRAY_BUFFER, this.haloList); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.halos, 0, this.haloCount * 8); gl.uniformMatrix4fv(halo.at('view'), false, view); gl.uniform3f(halo.at('right'), ...right); gl.uniform3f(halo.at('up'), ...up); gl.uniform3f(halo.at('eye'), ...eye); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.haloCount); gl.depthMask(true); gl.disable(gl.BLEND); }
  paint(view: M44Like, eye: V3, light: Light) {
    const { gl } = this; const ready = (p: Program) => { p.use(); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), ...eye); shine(gl, p, light); gl.uniform4fv(p.at('own'), this.own); gl.uniform1f(p.at('self'), this.self); };
    for (const one of [this.petals, this.cores, this.stems, this.leaves]) one.send(); if (!this.cores.count && !this.stems.count) return;
    ready(this.petal); gl.uniform4fv(this.petal.at('tints'), this.tints); show(gl, 0, this.drawn, this.petal.at('drawn')); this.petals.draw(); ready(this.core); this.cores.draw(); ready(this.leaf); this.leaves.draw();
    ready(this.stem); gl.uniform1f(this.stem.at('wide'), 0); this.stems.draw(); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform1f(this.stem.at('wide'), 4.5 / 2); this.stems.draw(); gl.disable(gl.CULL_FACE);
  }
  /** Takes the pictures of all of them, each from before it. */
  picture() {
    const { gl, album } = this; const spots = this.spotCount; const halos = this.haloCount; gl.bindFramebuffer(gl.FRAMEBUFFER, album.many); gl.viewport(0, 0, album.width, album.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); this.begin(); const none: RGBA = [0, 0, 0, 0];
    const apart = CARD.side * 2; const high = CARD.top - CARD.low; album.rigs.forEach((row, r) => row.forEach((rig, i) => { const pose = rig.pose(0); pose.x = (i + 0.5) * apart; pose.base = r * high - CARD.low; this.add(pose, i, none, none); }));
    const [w, h] = [apart * TINTS.length, high * 3]; const view = joined(flat(h / 2, w / h, 1, 2600), seen([w / 2, h / 2, 1300], [1, 0, 0], [0, 1, 0], [0, 0, 1])); this.paint(view, [w / 2, h / 2, 90000], PLAIN);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, album.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, album.frame); gl.blitFramebuffer(0, 0, album.width, album.height, 0, 0, album.width, album.height, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, album.sheet); gl.generateMipmap(gl.TEXTURE_2D); this.begin(); this.spotCount = spots; this.haloCount = halos;
  }
  /** Everybody who stands in these beds, but for those who are there themselves. */
  stand(view: M44Like, eye: V3, light: Light, stir: Stir, from: readonly [number, number], grown: number, t: number, still: boolean, beds: readonly Planted[], guest: readonly [number, number]) {
    const { gl, card: p } = this; p.use(); gl.bindVertexArray(this.cards); show(gl, 0, this.album.sheet, p.at('art')); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), ...eye); gl.uniform3f(p.at('grow'), from[0], from[1], grown); gl.uniform4f(p.at('lane'), guest[0], guest[1], eye[0], eye[2]); gl.uniform1f(p.at('t'), t); gl.uniform1f(p.at('still'), still ? 0 : 1); gl.uniform1f(p.at('big'), 1); gl.uniform1f(p.at('self'), this.self); shine(gl, p, light); stir.tell(gl, p); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    for (const { i, j, x, z, gone, tints } of beds) { const m = turned(i, j); gl.uniform2f(p.at('origin'), x, z); gl.uniform4f(p.at('turned'), m[0], m[1], m[2], m[3]); gl.uniform3ui(p.at('gone'), gone[0], gone[1], gone[2]); gl.uniform3f(p.at('which'), tints[0], tints[1], tints[2]); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PLACES.length); } gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
}
/** A bed as it is planted: where it is, whose places are empty because they are there themselves, and the colour of each row. */
export type Planted = { i: number; j: number; x: number; z: number; gone: Uint32Array; tints: readonly [number, number, number] };
/** How large they are: the drawing's units in the measure of the figures. They reach to a hip; those at the edge of a garden are a little smaller than those in its middle. */
export const SIZE = 0.066; const ROW = [0.80, 0.92, 1.04] as const;
export const sizeOf = ({ row, dice }: Place) => SIZE * ROW[row] * (0.92 + 0.18 * dice);
/** Which flowers stand in the three rows of a bed: small ones at the edge, the fullest in the middle. */
export const ROWS: readonly Kind['n'][] = [4, 8, 16];
/** How somebody stands who does nothing. */
export const STAND = { stem: 196, bend: 10, rx: 13, ry: 0, leafAt: 0.4 } as const;
const PLAIN: Light = { at: [0, 0], round: 1, far: 1, moon: [0, 0.3, 1], air: [0, 0, 0, 1], under: [0, 0, 0, 1], away: [0, 0, 0, 1], reach: 1e9, glitter: 0 };
type Album = { sheet: WebGLTexture; frame: WebGLFramebuffer; many: WebGLFramebuffer; width: number; height: number; rigs: Rig[][] };
function album(gl: GL): Album {
  const [width, height] = [CARD.wide * TINTS.length, CARD.high * 3]; const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
  const frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0); const many = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, many); const parts = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
  for (const [as, kind] of [[gl.COLOR_ATTACHMENT0, gl.RGBA8], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT16]] as const) { const one = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, one); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, parts, kind, width, height); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, as, gl.RENDERBUFFER, one); } gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const rigs = ROWS.map((n) => TINTS.map((tint) => new Rig({ n, tint }, { x: 0, z: 0, yaw: 0, s: 1, ...STAND }))); return { sheet: made, frame, many, width, height, rigs };
}
