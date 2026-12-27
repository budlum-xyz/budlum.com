/**
 * Everything that is made of cubes: the floor, whose cubes are those of the
 * site laid down, and the beds, whose cubes are those of the heart in the
 * design file, with a flower on each. The pictures of the cube, its petals and
 * its flower come out of that file as they are drawn there.
 */
import { easel, form, numbers, program, sheet, show, WHOLE, type Easel, type GL, type M44Like, type Program } from './gl.ts';
import { LIGHT, MOVES, shine, type Light, type Stir } from './light.ts';
import type { Built, Floor as Colours, RGBA } from './look.ts';
import { clamp, noted, type V3 } from './math.ts';
import { BED, beside, CELL, cubesOf, OPEN, PERIOD, RAISED, TIP, turned, type Sign } from './plan.ts';
import { curve, type Curve } from './time.ts';

/** So many cubes each way are kept in mind; further away nobody sees them open. */
const KEPT = 128;
type Lit = { c: number; r: number; from: number; hold: number; to: number; part: number };
/** Which cubes of the floor are open, and how far. The timing is the one of the site. */
export class Cubes {
  private lit = new Map<string, Lit>(); readonly now = new Uint8Array(KEPT * KEPT * 4); fresh = true; private shown = new Set<number>();
  bloom(c: number, r: number, t: number, part = 1, hold = 0.3, over = false) { const key = `${c} ${r}`; const had = this.lit.get(key); if (had && !over && t < had.to) return; this.lit.set(key, { c, r, from: t, hold, to: t + 1.1 + hold, part }); }
  /** Somebody steps on a place. */
  step(x: number, z: number, t: number, part = 1) { this.bloom(Math.floor(x / CELL), Math.floor(z / CELL), t, part, 0.12, true); }
  /** Somebody comes down on it: like a drop into water. */
  wave(x: number, z: number, t: number, far = 7.3) { const c = Math.floor(x / CELL); const r = Math.floor(z / CELL); for (let j = Math.ceil(-far); j <= far; j++) for (let i = Math.ceil(-far); i <= far; i++) { const d = Math.hypot(i, j); if (d < far) this.bloom(c + i, r + j, t + d * 0.055, 1 - d / (far * 1.15), 0, true); } }
  private light({ from, hold, part }: Lit, t: number): [alpha: number, size: number] | null {
    if (t < from) return null; const u = t - from; const way = (at: number, long: number, a: number, b: number, e: Curve) => a + (b - a) * curve(e, clamp((u - at) / long));
    const alpha = u < 0.36 + hold ? way(0, 0.12, 0, part, 'o') : way(0.36 + hold, 0.7, part, 0, 's'); const size = u < 0.5 + hold ? way(0, 0.36, 0.2, 1, 'b') : way(0.5 + hold, 0.56, 1, 0.3, 'io'); return [alpha, size];
  }
  read(t: number) {
    const before = this.shown; this.shown = new Set(); for (const [key, one] of this.lit) { if (t > one.to) { this.lit.delete(key); continue; } const seen = this.light(one, t); if (!seen) continue; const i = ((((one.r % KEPT) + KEPT) % KEPT) * KEPT + (((one.c % KEPT) + KEPT) % KEPT)) * 4; this.now[i] = Math.round(clamp(seen[0]) * 255); this.now[i + 1] = Math.round(clamp(seen[1] / 1.275) * 255); this.shown.add(i); before.delete(i); }
    for (const i of before) { this.now[i] = 0; this.now[i + 1] = 0; } this.fresh = this.fresh || before.size > 0 || this.shown.size > 0;
  }
}

const FLOOR_V = `uniform mat4 view; uniform vec3 eye; uniform float reach; out vec3 at; void main() { vec2 p = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; at = vec3(eye.x + p.x * reach, 0., eye.z + p.y * reach); gl_Position = view * vec4(at, 1.); }`;
const NOTED = `float noted(ivec2 p, int salt) { uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + uint(salt) * 1274126177u; h = (h ^ (h >> 13)) * 1103515245u; h = h ^ (h >> 16); return float(h) / 4294967296.; }`;
const SPARKLE = `float sparkle(vec2 p) { p = abs(p); if (p.x < p.y) p = p.yx; return p.x > .9163 ? length(p - vec2(.9163, 0.)) - .0837 : .8326 - length(p - .9163); }`;
const FLOOR_F = `in vec3 at; out vec4 colour; uniform vec3 eye; uniform sampler2D cube, lit, open, fell; uniform vec4 fellAt; uniform vec4 now_[5], then_[5]; uniform vec3 turn; uniform float t, grown; uniform vec2 from;
${NOTED}
${SPARKLE}
${LIGHT}
void main() {
  vec2 c = at.xz / ${CELL.toFixed(2)}; vec2 cell = floor(c); vec2 f = c - cell; vec2 dx = dFdx(c), dy = dFdy(c); vec3 way = at - eye; float d = length(way); vec2 mid = (cell + .5) * ${CELL.toFixed(2)};
  // When the floor gets another colour, one cube after another turns over, from where somebody stands to the horizon.
  float over = step(distance(mid, turn.xy) + noted(ivec2(cell), 5) * 14., turn.z); vec4 ground = mix(then_[0], now_[0], over), line = mix(then_[1], now_[1], over), opened = mix(then_[2], now_[2], over), shade = mix(then_[3], now_[3], over), glow = mix(then_[4], now_[4], over);
  vec4 s = textureGrad(cube, f, dx, dy); float fine = 1. - smoothstep(.16, .62, max(length(dx), length(dy))); vec3 g = ground.rgb;
  // Close to a bed the ground is a little lighter, as in the corners of a page, and dark right under its cubes.
  vec2 b = (fract(at.xz / ${(PERIOD * CELL).toFixed(2)}) - .5) * ${(PERIOD / TIP).toFixed(5)}; float edge = sparkle(b) * ${(TIP * CELL).toFixed(2)}; float there = smoothstep(0., 26., grown - distance(mid, from)); g = mix(g, glow.rgb, glow.a * .8 * exp(-max(edge, 0.) / 34.) * there);
  // The cubes that are open, in the three strengths of the site.
  float rest = texelFetch(open, ivec2(mod(cell, ${PERIOD}.)), 0).r * there; vec4 l = texelFetch(lit, ivec2(mod(cell, ${KEPT}.)), 0); if (distance(mid, eye.xz) > 390.) l = vec4(0.);
  float petals = mix(.46, s.g, fine); g = mix(g, opened.rgb, min(1., opened.a * 1.18) * rest * petals);
  // The large sparkle lies on the floor as the moon does on water: here and there a cube has it.
  vec3 tilt = normalize(vec3((noted(ivec2(cell), 11) - .5) * .30, 1., (noted(ivec2(cell), 12) - .5) * .42)); vec3 back = reflect(normalize(mid.xyy * vec3(1., 0., 0.) + vec3(0., 0., mid.y) - eye), tilt); float hits = 1.5 * pow(max(dot(back, normalize(moon)), 0.), 34.) * (.72 + .28 * sin(t * (.7 + noted(ivec2(cell), 13) * 1.3) + noted(ivec2(cell), 14) * 6.28)); g = mix(g, mix(opened.rgb, airUnder.rgb, .35), clamp(hits * airUnder.a, 0., .85) * petals);
  if (l.r > .004) { float k = max(.05, l.g * 1.275); vec2 u = (f - .5) / k + .5; float in_ = step(0., u.x) * step(0., u.y) * step(u.x, 1.) * step(u.y, 1.); g = mix(g, opened.rgb, min(1., opened.a * 2.1) * l.r * textureGrad(cube, u, dx / k, dy / k).g * in_); }
  // The lines, as fine and as faint as on the site. Round whoever stands in the middle of a place the ground is clear.
  float seen = exp(-d / 520.); g = mix(g, line.rgb, min(1., line.a * mix(1.1, 1.9, fine)) * mix(.17, s.r, fine) * seen);
  g *= 1. - .62 * (1. - smoothstep(-2., 7., edge)) * there;
  vec2 q = (at.xz - fellAt.xy) / fellAt.z + .5; if (q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1.) { float k = texture(fell, q).r; g = mix(g, shade.rgb, shade.a * fellAt.w * k); }
  float n = seenAt(at.xz); g = mix(ground.rgb, g, mix(.55, 1., n)); g = aired(g, way); g += (noted(ivec2(gl_FragCoord.xy), 77) - .5) / 255. * 1.6; colour = vec4(g, 1.);
}`;

/** One cube, or a block of them: where it is, how large, how high it is built, how light it is by itself, and how high those beside it stand. */
const BLOCK_V = `layout(location=0) in vec4 aCell; layout(location=1) in vec4 aHow; layout(location=2) in vec4 aBeside; uniform mat4 view; uniform vec3 eye; uniform vec4 turned; uniform vec2 origin; uniform vec3 grow; uniform float kind;
${MOVES}
out vec2 f; out vec3 at; out float down; flat out vec3 n; flat out vec4 near; flat out float light; flat out vec2 size; flat out vec4 cut; flat out float high; flat out float up;
void main() {
  int side = gl_VertexID / 4; vec2 q = vec2(gl_VertexID % 2, (gl_VertexID / 2) % 2); size = aCell.zw; vec2 middle = (aCell.xy + size * .5) * ${CELL.toFixed(2)}; vec2 mid = origin + vec2(turned.x * middle.x + turned.y * middle.y, turned.z * middle.x + turned.w * middle.y);
  float there = kind > .5 && kind < 1.5 ? 1. : smoothstep(0., 1., (grow.z - distance(mid, grow.xy)) / 30.); float rise = there < 1. ? 1. - pow(1. - there, 3.) * cos(there * 7.) : 1.; float press = kind > 2.5 ? aHow.z : sunk(mid); float h = aHow.x * rise * (1. - press) + heave(mid) * (kind > .5 && kind < 1.5 ? 1. : min(1., there)); up = there; high = h; light = aHow.y;
  if (h < .03) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float w = ${CELL.toFixed(2)} * (kind > .5 && kind < 1.5 ? .49 : .5); vec2 half_ = size * w; vec3 p; if (side == 0) { p = vec3(mix(-half_.x, half_.x, q.x), h, mix(-half_.y, half_.y, q.y)); n = vec3(0., 1., 0.); f = q; down = 0.; }
  else { float a = float(side - 1) * 1.5707963; vec2 out_ = vec2(round(sin(a)), round(cos(a))); vec2 along = vec2(out_.y, -out_.x); vec2 e = out_ * half_ + along * half_ * (q.x * 2. - 1.); p = vec3(e.x, mix(0., h, q.y), e.y); n = vec3(out_.x, 0., out_.y); f = q; down = h * (1. - q.y); }
  // What is beside it, seen in its own directions once the bed is turned: right, left, ahead, behind.
  vec4 b = aBeside * rise * (1. - press); near = side == 0 ? max(vec4(0.), b - h) : vec4(0.); if (side == 0) { mat2 m = mat2(turned.x, turned.z, turned.y, turned.w); vec2 r = m * vec2(1., 0.); vec4 o = near; near.x = r.x > .5 ? o.x : r.x < -.5 ? o.y : r.y > .5 ? (turned.y < -.5 || turned.y > .5 ? (m * vec2(0., 1.)).x > .5 ? o.z : o.w : 0.) : (m * vec2(0., 1.)).x > .5 ? o.z : o.w; near.y = r.x > .5 ? o.y : r.x < -.5 ? o.x : (m * vec2(0., 1.)).x > .5 ? o.w : o.z; near.z = (m * vec2(0., 1.)).y > .5 ? o.z : (m * vec2(0., 1.)).y < -.5 ? o.w : r.y > .5 ? o.x : o.y; near.w = (m * vec2(0., 1.)).y > .5 ? o.w : (m * vec2(0., 1.)).y < -.5 ? o.z : r.y > .5 ? o.y : o.x; }
  cut = vec4(aHow.w); at = vec3(mid.x + p.x, p.y, mid.y + p.z); gl_Position = view * vec4(at, 1.);
}`;
/** The soft dark at the edges of a cube whose neighbour stands higher, as the heart has it. */
const DEEP = `float deep(vec2 f, vec4 near) { vec4 e = vec4(1. - f.x, f.x, 1. - f.y, f.y); vec4 k = clamp(near / 2.2, 0., 1.) * pow(max(vec4(0.), 1. - max(e, 0.) * 1.25), vec4(2.4)); return 1. - .56 * (1. - (1. - k.x) * (1. - k.y) * (1. - k.z) * (1. - k.w)); }`;
const BLOCK_F = `in vec2 f; in vec3 at; in float down; flat in vec3 n; flat in vec4 near; flat in float light; flat in vec2 size; flat in vec4 cut; flat in float high; flat in float up; out vec4 colour; uniform vec3 eye; uniform sampler2D cube, letters; uniform vec4 built[4], ink; uniform float kind;
${LIGHT}
${DEEP}
void main() {
  vec3 full = built[0].rgb; vec3 c; if (n.y > .5) { vec2 u = f * size; vec4 s = texture(cube, u); float w = fwidth(u.x) + fwidth(u.y); float fine = 1. - smoothstep(.25, 1.1, w); vec2 e = min(u, size - u); float rim = 1. - smoothstep(.02, .02 + max(w, .012), min(e.x, e.y)); float line = size.x > 1.5 ? rim : s.r; c = mix(full, built[1].rgb, built[1].a * mix(.18, line, fine)); if (kind > .5 && kind < 1.5) c = mix(c, built[3].rgb, s.g * clamp(high * .34, 0., .9)); c *= deep(f, near);
    if (size.x > 1.5) { vec2 g = vec2((cut.x + 1. - f.x) / 6., 1. - f.y); float a = texture(letters, g).r; c = mix(c, ink.rgb, a); } }
  else { float to = dot(n.xz, normalize(moon.xz)); float k = to > .3 ? 1.04 : to < -.3 ? .70 : .86; c = mix(built[2].rgb, built[3].rgb * (kind > .5 && kind < 1.5 ? .5 : 1.), clamp(down / 5.2, 0., 1.)) * k; float w = fwidth(f.y); c = mix(c, full, .5 * smoothstep(1. - .10 / max(high, .4) - w, 1., f.y)); }
  float seen = seenAt(at.xz); c *= mix(seen, 1., light); c = aired(c, at - eye); colour = vec4(c, 1.);
}`;
/** The flower that lies on a cube. Its petals reach a little over the edge, as in the heart, and those beside it that stand higher hide them. */
const BLOOM_V = `layout(location=0) in vec4 aCell; layout(location=1) in vec4 aHow; layout(location=2) in vec4 aBeside; uniform mat4 view; uniform vec3 eye; uniform vec4 turned; uniform vec2 origin; uniform vec3 grow;
${MOVES}
out vec2 f; out vec3 at; flat out vec4 near;
void main() {
  vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); vec2 middle = (aCell.xy + .5) * ${CELL.toFixed(2)}; vec2 mid = origin + vec2(turned.x * middle.x + turned.y * middle.y, turned.z * middle.x + turned.w * middle.y); float there = smoothstep(0., 1., (grow.z - 26. - distance(mid, grow.xy)) / 30.); float press = sunk(mid); float h = aHow.x * (1. - press) + heave(mid);
  if (there < .02 || h < .12) { gl_Position = vec4(2., 2., 2., 1.); return; } float big = ${(CELL * 0.625).toFixed(3)} * (there < 1. ? 1. - pow(1. - there, 3.) * cos(there * 6.) : 1.); vec2 e = (q * 2. - 1.); vec4 b = max(vec4(0.), aBeside * (1. - press) - h); mat2 m = mat2(turned.x, turned.z, turned.y, turned.w); vec2 r = m * vec2(1., 0.), s = m * vec2(0., 1.);
  near.x = r.x > .5 ? b.x : r.x < -.5 ? b.y : s.x > .5 ? b.z : b.w; near.y = r.x > .5 ? b.y : r.x < -.5 ? b.x : s.x > .5 ? b.w : b.z; near.z = s.y > .5 ? b.z : s.y < -.5 ? b.w : r.y > .5 ? b.x : b.y; near.w = s.y > .5 ? b.w : s.y < -.5 ? b.z : r.y > .5 ? b.y : b.x;
  f = q; at = vec3(mid.x + e.x * big, h + .07 + .0012 * distance(eye, vec3(mid.x, h, mid.y)), mid.y + e.y * big); gl_Position = view * vec4(at, 1.);
}`;
const BLOOM_F = `in vec2 f; in vec3 at; flat in vec4 near; out vec4 colour; uniform vec3 eye; uniform sampler2D bloom; uniform vec4 white;
${LIGHT}
${DEEP}
void main() { vec4 s = texture(bloom, f); float a = clamp((s.a - .5) / max(fwidth(s.a), .0001) + .5, 0., 1.); if (a < .02) discard; vec2 g = clamp((f - .5) * 1.25 + .5, 0., 1.); vec3 c = s.rgb / max(s.a, .001) * white.rgb * deep(g, near) * mix(seenAt(at.xz), 1., white.a); colour = vec4(aired(c, at - eye), a); }`;
/** Shadows and pools of light that lie on the floor: one soft round each. */
const SPOT_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aColour; uniform mat4 view; out vec2 p; out vec4 c; void main() { p = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; c = aColour; gl_Position = view * vec4(aAt.x + p.x * aAt.w, aAt.y, aAt.z + p.y * aAt.w, 1.); gl_Position.z -= .0002 * gl_Position.w; }`;
const SPOT_F = `in vec2 p; in vec4 c; out vec4 colour; void main() { float r = length(p); if (r > 1.) discard; float a = (1. - r); colour = vec4(c.rgb, c.a * a * a * (3. - 2. * a)); }`;
const BLUR = `in vec2 at; out vec4 colour; uniform sampler2D from; uniform vec2 way; void main() { vec2 u = at * .5 + .5; float s = texture(from, u).r * .204; s += (texture(from, u + way * 1.41).r + texture(from, u - way * 1.41).r) * .304 * .82; s += (texture(from, u + way * 3.29).r + texture(from, u - way * 3.29).r) * .15; colour = vec4(s, s, s, 1.); }`;

const FACES = new Uint16Array([0, 1, 2, 3, 4].flatMap((k) => [0, 1, 2, 1, 3, 2].map((i) => k * 4 + i)));
/** A list of blocks, twelve numbers each. */
class Blocks { readonly form: WebGLVertexArrayObject; readonly list: WebGLBuffer; count = 0; readonly room: number; constructor(gl: GL, data: Float32Array | number) { this.room = typeof data === 'number' ? data : data.length / 12; this.list = numbers(gl, typeof data === 'number' ? data * 48 : data, typeof data === 'number'); this.form = form(gl, [[this.list, [0, 1, 2].map((at) => ({ at, size: 4, step: 48, from: at * 16, each: true }))]], FACES); this.count = typeof data === 'number' ? 0 : this.room; } }

/** A key that is pressed to walk: it lies there as a block of cubes. */
export type Key = { x: number; z: number; wide: number; deep: number; pressed: number; letter: number };
export class Ground {
  readonly cubes = new Cubes(); private readonly gl: GL; private readonly floor: Program; private readonly block: Program; private readonly bloom: Program; private readonly spots: Program; private readonly blur: Program; private readonly cube: WebGLTexture; private readonly flower: WebGLTexture; private readonly lit: WebGLTexture; private readonly open: WebGLTexture; private readonly none: WebGLVertexArrayObject; private readonly round: WebGLVertexArrayObject; private readonly roundOf: WebGLBuffer;
  private readonly bed: Blocks; private readonly blooms: Blocks; private readonly loose: Blocks; private readonly signs = new Map<Sign, Blocks>(); private readonly keys: Blocks; private readonly letters: WebGLTexture;
  /** The shadow of whoever walks: painted from where the light is, and then made soft. */ readonly cast: Easel; private readonly soft: Easel; castAt: [x: number, z: number, size: number, strength: number] = [0, 0, 1, 0];
  constructor(gl: GL, cube: WebGLTexture, flower: WebGLTexture, letters: WebGLTexture) {
    this.gl = gl; this.cube = cube; this.flower = flower; this.letters = letters; this.floor = program(gl, FLOOR_V, FLOOR_F); this.block = program(gl, BLOCK_V, BLOCK_F); this.bloom = program(gl, BLOOM_V, BLOOM_F); this.spots = program(gl, SPOT_V, SPOT_F); this.blur = program(gl, WHOLE, BLUR);
    this.lit = sheet(gl, KEPT, KEPT, this.cubes.now, { small: false, sharp: true, repeat: true }); const o = new Uint8Array(PERIOD * PERIOD * 4); OPEN.forEach((v, i) => o.set([Math.round(v * 255), 0, 0, 255], i * 4)); this.open = sheet(gl, PERIOD, PERIOD, o, { small: false, sharp: true, repeat: true }); this.none = form(gl, []);
    const list = (all: typeof BED) => new Float32Array(all.flatMap((one) => [one.x, one.z, 1, 1, one.high, 0, 0, 0, ...beside(one)])); this.bed = new Blocks(gl, list(BED)); this.blooms = new Blocks(gl, list(BED.filter((one) => one.flower)));
    const n = 12; this.loose = new Blocks(gl, new Float32Array(Array.from({ length: (2 * n + 1) ** 2 }, (_, i) => [(i % (2 * n + 1)) - n, Math.floor(i / (2 * n + 1)) - n, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0]).filter(([x, z]) => Math.hypot(x, z) < n + 0.5).flat())); this.keys = new Blocks(gl, 8);
    this.roundOf = numbers(gl, 64, true); this.round = form(gl, [[this.roundOf, [{ at: 0, size: 4, step: 32, each: true }, { at: 1, size: 4, step: 32, from: 16, each: true }]]]); this.cast = easel(gl, 384, 384, { depth: true }); this.soft = easel(gl, 384, 384);
  }
  /** Makes the shadow soft: twice along and twice across. */
  soften() { const { gl, blur } = this; blur.use(); gl.bindVertexArray(this.none); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, 384, 384); for (const wide of [1.0, 1.9]) for (const [from, to, way] of [[this.cast, this.soft, [wide / 384, 0]], [this.soft, this.cast, [0, wide / 384]]] as const) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame); show(gl, 0, from.sheet, blur.at('from')); gl.uniform2f(blur.at('way'), way[0], way[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST); }
  /** The floor from here to the horizon. `grown` is how far the world has come up round `from`. */
  paint(view: M44Like, eye: V3, t: number, light: Light, colours: Colours, before: Colours, turn: readonly [number, number, number], from: readonly [number, number], grown: number) {
    const { gl, cubes, floor: p } = this; cubes.read(t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.lit); if (cubes.fresh) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KEPT, KEPT, gl.RGBA, gl.UNSIGNED_BYTE, cubes.now); cubes.fresh = false; }
    p.use(); gl.bindVertexArray(this.none); show(gl, 0, this.cube, p.at('cube')); show(gl, 1, this.lit, p.at('lit')); show(gl, 2, this.open, p.at('open')); show(gl, 3, this.cast.sheet, p.at('fell')); gl.uniform4f(p.at('fellAt'), ...this.castAt); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform1f(p.at('reach'), 3400); gl.uniform1f(p.at('t'), t); gl.uniform2f(p.at('from'), from[0], from[1]); gl.uniform1f(p.at('grown'), grown); shine(gl, p, light);
    const list = (c: Colours) => [c.ground, c.line, c.open, c.shade, c.glows[1]].flat(); gl.uniform4fv(p.at('now_'), list(colours)); gl.uniform4fv(p.at('then_'), list(before)); gl.uniform3f(p.at('turn'), ...turn); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** Everything a bed or a sign needs to be painted is said once. */
  begin(view: M44Like, eye: V3, light: Light, stir: Stir, from: readonly [number, number], grown: number) {
    const { gl } = this; for (const p of [this.bloom, this.block]) { p.use(); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform3f(p.at('grow'), from[0], from[1], grown); shine(gl, p, light); stir.tell(gl, p); }
  }
  private some(list: Blocks, kind: number, x: number, z: number, turn: readonly number[], colours: Built, ink?: RGBA) { const { gl, block: p } = this; if (!list.count) return; p.use(); gl.bindVertexArray(list.form); show(gl, 0, this.cube, p.at('cube')); show(gl, 1, this.letters, p.at('letters')); gl.uniform1f(p.at('kind'), kind); gl.uniform2f(p.at('origin'), x, z); gl.uniform4f(p.at('turned'), turn[0], turn[1], turn[2], turn[3]); gl.uniform4fv(p.at('built'), [colours.full, colours.line, colours.side, colours.foot].flat()); if (ink) gl.uniform4fv(p.at('ink'), ink); gl.drawElementsInstanced(gl.TRIANGLES, FACES.length, gl.UNSIGNED_SHORT, 0, list.count); }
  beds(list: readonly (readonly [i: number, j: number, x: number, z: number, colours: Built])[], white: RGBA) {
    const { gl } = this; gl.enable(gl.DEPTH_TEST); for (const [i, j, x, z, colours] of list) this.some(this.bed, 0, x, z, turned(i, j), colours); const p = this.bloom; p.use(); gl.bindVertexArray(this.blooms.form); show(gl, 0, this.flower, p.at('bloom')); gl.uniform4fv(p.at('white'), white); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    for (const [i, j, x, z] of list) { const m = turned(i, j); gl.uniform2f(p.at('origin'), x, z); gl.uniform4f(p.at('turned'), m[0], m[1], m[2], m[3]); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.blooms.count); } gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  /** What lies in the middle of a place. */
  sign(sign: Sign, x: number, z: number, colours: Built, light: number) { let list = this.signs.get(sign); if (!list) { const all = cubesOf(sign); const on = new Set(all.map(([a, b]) => `${a} ${b}`)); const high = (a: number, b: number) => (on.has(`${a} ${b}`) ? RAISED : 0); list = new Blocks(this.gl, new Float32Array(all.flatMap(([a, b]) => [a - 0.5, b - 0.5, 1, 1, RAISED, light, 0, 0, high(a + 1, b), high(a - 1, b), high(a, b + 1), high(a, b - 1)]))); this.signs.set(sign, list); } this.some(list, 2, x, z, [1, 0, 0, 1], colours); }
  /** The cubes of the floor that rise when somebody has landed. */
  rising(x: number, z: number, colours: Built) { this.some(this.loose, 1, (Math.floor(x / CELL) + 0) * CELL, (Math.floor(z / CELL) + 0) * CELL, [1, 0, 0, 1], colours); }
  pressed(keys: readonly Key[], there: number, colours: Built, ink: RGBA) { const { gl } = this; const data = new Float32Array(keys.flatMap((k) => [k.x, k.z, k.wide, k.deep, 2.1 * there, 0.85, k.pressed * 0.72, k.letter, 0, 0, 0, 0])); this.keys.count = there > 0.02 ? keys.length : 0; gl.bindBuffer(gl.ARRAY_BUFFER, this.keys.list); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); this.some(this.keys, 3, 0, 0, [1, 0, 0, 1], colours, ink); }
  /** `list` has eight numbers for each: its place and size, and its colour. */
  spot(view: M44Like, list: Float32Array, count: number, light = false) { if (!count) return; const { gl, spots: p } = this; p.use(); gl.bindVertexArray(this.round); gl.bindBuffer(gl.ARRAY_BUFFER, this.roundOf); gl.bufferData(gl.ARRAY_BUFFER, list.subarray(0, count * 8), gl.DYNAMIC_DRAW); gl.uniformMatrix4fv(p.at('view'), false, view); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, light ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); gl.depthMask(true); gl.disable(gl.BLEND); }
}
/** A dice for a cube, for whoever needs one. */
export const dice = (c: number, r: number) => noted(c, r, 5);
