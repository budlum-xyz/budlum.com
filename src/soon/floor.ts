/**
 * The floor of the world is the ground of the site, laid down: his cube, as
 * often as one can see, and in each the four petals he draws in it. Where
 * somebody steps a cube opens, and where somebody lands a wave goes through
 * them, as it does under the pointer on the site. The timing is the same.
 */
import { easel, form, numbers, program, sheet, show, WHOLE, type Easel, type GL, type M44Like, type Program } from './gl.ts';
import type { Floor as Colours, RGBA } from './look.ts';
import { clamp, noted, smooth } from './math.ts';
import { CUBE, PETALS } from './shapes.ts';
import { curve, type Curve } from './time.ts';

/** How wide a cube is, in the measure of the figures. */
export const CELL = 6.4;
/** So many cubes each way are kept in mind; further away nobody sees them open. */
const KEPT = 128;
type Lit = { c: number; r: number; from: number; hold: number; to: number; part: number };

/** Which cubes are open, and how far. */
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
/** A field that changes slowly over the floor. */
export function broad(x: number, y: number): number { const [i, j] = [Math.floor(x), Math.floor(y)]; const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)]; const at = (a: number, b: number) => noted(a, b, 9); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; }

/** The petals of a cube as a distance: between two circles, from the middle to a corner, in the measure of his paper of 192. More than nothing is inside. */
export const PETAL_AT = `float petalAt(vec2 g) { g = abs(g) * 192.; return 80. - length(vec2(abs(g.x - g.y) * .70711 + 53.74, (g.x + g.y) * .70711 - 70.71)); }`;
export const NOTED = `float noted(ivec2 p, int salt) { uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + uint(salt) * 1274126177u; h = (h ^ (h >> 13)) * 1103515245u; h = h ^ (h >> 16); return float(h) / 4294967296.; }
float broad(vec2 x) { ivec2 i = ivec2(floor(x)); vec2 f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(noted(i, 9), noted(i + ivec2(1, 0), 9), f.x), mix(noted(i + ivec2(0, 1), 9), noted(i + ivec2(1, 1), 9), f.x), f.y); }`;
const VERTEX = `uniform mat4 view; uniform vec3 eye; uniform float reach; out vec3 at; void main() { vec2 p = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; at = vec3(eye.x + p.x * reach, 0., eye.z + p.y * reach); gl_Position = view * vec4(at, 1.); }`;
const FRAGMENT = `in vec3 at; out vec4 colour; uniform vec3 eye; uniform sampler2D cube, lit, dust, fell; uniform vec4 fellAt; uniform vec4 now[8], then_[8]; uniform vec3 turn; uniform vec3 horizon; uniform float air; uniform float still;
${NOTED}
void main() {
  vec2 c = at.xz / ${CELL.toFixed(2)}; vec2 cell = floor(c); vec2 f = c - cell; vec2 dx = dFdx(c), dy = dFdy(c); float d = distance(at, eye); float close = exp(-d / 260.);
  vec4 t = textureGrad(cube, c, dx, dy); float seen = exp(-d / 430.);
  // When the floor gets another colour, one cube after another turns over, from where somebody stands to the horizon.
  float over = step(distance((cell + .5) * ${CELL.toFixed(2)}, turn.xy) + noted(ivec2(cell), 5) * 14., turn.z); vec4 ground = mix(then_[0], now[0], over), line = mix(then_[1], now[1], over), opened = mix(then_[2], now[2], over), shade = mix(then_[3], now[3], over), near_ = mix(then_[5], now[5], over);
  // The ground is even, as on a page; where cubes are open it is a little lighter, as in the corners of one.
  float b = broad(c / 26.); float q = smoothstep(.52, .9, b); vec3 g = mix(ground.rgb, near_.rgb, near_.a * .42 * smoothstep(.4, .95, b));
  // Three strengths, thinning out towards the edge, and in between places where cubes are missing.
  float rest = 0.; { ivec2 i = ivec2(cell); float near = (noted(i + ivec2(1, 0), 0) + noted(i + ivec2(0, 1), 0) + noted(i, 0)) / 3.; if (near < q * .54) rest = q > .72 ? 1. : q > .42 ? .62 : .32; }
  float bare = step(.70, broad(floor(c / 3.) * .23 + 40.)) * step(q, .01) * step(16., length(cell));
  g = mix(g, opened.rgb, min(1., opened.a * mix(2.5, 1.35, close)) * rest * t.b * seen);
  vec4 l = texelFetch(lit, ivec2(mod(cell, ${KEPT}.)), 0); if (l.r > .004) { float s = max(.05, l.g * 1.275); vec2 u = (f - .5) / s + .5; float in_ = step(0., u.x) * step(0., u.y) * step(u.x, 1.) * step(u.y, 1.); float p = textureGrad(cube, u, dx / s, dy / s).b * in_; g = mix(g, opened.rgb, min(1., opened.a * 1.7) * (l.r - rest * l.r * .5) * p); }
  // The lines, as fine and as faint as on the site.
  g = mix(g, line.rgb, min(1., line.a * mix(1.2, 3.4, close)) * max(t.r, t.g) * seen * (1. - bare));
  vec2 s = (at.xz - fellAt.xy) / fellAt.z + .5; if (s.x > 0. && s.y > 0. && s.x < 1. && s.y < 1.) { float k = texture(fell, s).r; g = mix(g, shade.rgb, shade.a * fellAt.w * k); }
  // Far away it goes over into the light at the horizon, where the cubes of the sky begin.
  g = mix(g, horizon, 1. - exp(-pow(d / air, 1.7))); g += (texture(dust, gl_FragCoord.xy / 128.).r - .5) / 255. * 1.6; colour = vec4(g, 1.);
}`;
/** Shadows and pools of light that lie on the floor: one soft round each. */
const SPOT_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aColour; uniform mat4 view; out vec2 p; out vec4 c; void main() { p = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; c = aColour; gl_Position = view * vec4(aAt.x + p.x * aAt.z, .03, aAt.y + p.y * aAt.w, 1.); gl_Position.z -= .0002 * gl_Position.w; }`;
const SPOT_F = `in vec2 p; in vec4 c; out vec4 colour; void main() { float r = length(p); if (r > 1.) discard; float a = (1. - r); colour = vec4(c.rgb, c.a * a * a * (3. - 2. * a)); }`;
const BLUR = `in vec2 at; out vec4 colour; uniform sampler2D from; uniform vec2 way; void main() { vec2 u = at * .5 + .5; float s = texture(from, u).r * .204; s += (texture(from, u + way * 1.41).r + texture(from, u - way * 1.41).r) * .304 * .82; s += (texture(from, u + way * 3.29).r + texture(from, u - way * 3.29).r) * .15; colour = vec4(s, s, s, 1.); }`;

/** The cube as a picture: its edge, the lines of its petals, the petals, and how the light falls on what is cut into it. */
function drawCube(side: number): Uint8Array {
  const paint = (draw: (pen: CanvasRenderingContext2D) => void) => { const one = document.createElement('canvas'); one.width = side; one.height = side; const pen = one.getContext('2d', { willReadFrequently: true }); if (!pen) throw new Error('No canvas.'); pen.fillStyle = '#000'; pen.fillRect(0, 0, side, side); pen.scale(side / CUBE, side / CUBE); pen.fillStyle = '#fff'; pen.strokeStyle = '#fff'; draw(pen); return pen.getImageData(0, 0, side, side).data; };
  const petals = new Path2D(PETALS); const thin = (1.25 / 60) * CUBE; const edge = paint((pen) => { pen.lineWidth = 2 * thin; pen.strokeRect(0, 0, CUBE, CUBE); }); const lines = paint((pen) => { pen.clip(petals); pen.lineWidth = 2 * thin; pen.stroke(petals); }); const full = paint((pen) => pen.fill(petals));
  const out = new Uint8Array(side * side * 4); const at = (x: number, y: number) => { const i = (((y + side) % side) * side + ((x + side) % side)) * 4; return Math.max(edge[i], lines[i]); }; const o = Math.max(1, Math.round(side / 170));
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const i = (y * side + x) * 4; out[i] = edge[i]; out[i + 1] = lines[i]; out[i + 2] = full[i]; out[i + 3] = 128 + (at(x - o, y - o) - at(x + o, y + o)) * 0.5; } return out;
}
/** A fine, even noise: the grain of everything he painted. */
export function dust(gl: GL): WebGLTexture { const side = 128; const out = new Uint8Array(side * side * 4); for (let i = 0; i < side * side; i++) { const v = Math.round(noted(i % side, Math.floor(i / side), 77) * 255); out.set([v, v, v, 255], i * 4); } return sheet(gl, side, side, out, { repeat: true }); }

export class Ground {
  readonly cubes = new Cubes(); private readonly paintIt: Program; private readonly spots: Program; private readonly blur: Program; private readonly cube: WebGLTexture; private readonly lit: WebGLTexture; private readonly none: WebGLVertexArrayObject; private readonly round: WebGLVertexArrayObject; private readonly roundOf: WebGLBuffer; private readonly gl: GL;
  /** The shadow of the one who goes about: painted from where the light is, and then made soft. */ readonly cast: Easel; private readonly soft: Easel; castAt: [x: number, z: number, size: number, strength: number] = [0, 0, 1, 0]; readonly dust: WebGLTexture;
  constructor(gl: GL, noise: WebGLTexture) {
    this.gl = gl; this.dust = noise; this.paintIt = program(gl, VERTEX, FRAGMENT); this.spots = program(gl, SPOT_V, SPOT_F); this.blur = program(gl, WHOLE, BLUR); this.cube = sheet(gl, 512, 512, drawCube(512), { repeat: true, fine: true }); this.lit = sheet(gl, KEPT, KEPT, this.cubes.now, { small: false, sharp: true, repeat: true }); this.none = form(gl, []);
    this.roundOf = numbers(gl, 64, true); this.round = form(gl, [[this.roundOf, [{ at: 0, size: 4, step: 32, each: true }, { at: 1, size: 4, step: 32, from: 16, each: true }]]]); this.cast = easel(gl, 256, 256, { depth: true }); this.soft = easel(gl, 256, 256);
  }
  /** Makes the shadow soft: twice along and twice across. */
  soften() { const { gl, blur } = this; blur.use(); gl.bindVertexArray(this.none); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, 256, 256); for (const wide of [1.1, 2.1]) for (const [from, to, way] of [[this.cast, this.soft, [wide / 256, 0]], [this.soft, this.cast, [0, wide / 256]]] as const) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame); show(gl, 0, from.sheet, blur.at('from')); gl.uniform2f(blur.at('way'), way[0], way[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST); }
  paint(view: M44Like, eye: readonly number[], t: number, colours: Colours, before: Colours, turn: readonly [number, number, number], horizon: RGBA, air: number) {
    const { gl, cubes, paintIt: p } = this; cubes.read(t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.lit); if (cubes.fresh) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KEPT, KEPT, gl.RGBA, gl.UNSIGNED_BYTE, cubes.now); cubes.fresh = false; }
    p.use(); gl.bindVertexArray(this.none); show(gl, 0, this.cube, p.at('cube')); show(gl, 1, this.lit, p.at('lit')); show(gl, 2, this.dust, p.at('dust')); show(gl, 3, this.cast.sheet, p.at('fell')); gl.uniform4f(p.at('fellAt'), ...this.castAt); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform1f(p.at('reach'), 3400); gl.uniform1f(p.at('air'), air);
    const list = (c: Colours) => [c.ground, c.line, c.open, c.shade, ...c.glows].flat(); gl.uniform4fv(p.at('now'), list(colours)); gl.uniform4fv(p.at('then_'), list(before)); gl.uniform3f(p.at('turn'), ...turn); gl.uniform3f(p.at('horizon'), horizon[0], horizon[1], horizon[2]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** `list` has eight numbers for each: its place and size, and its colour. */
  spot(view: M44Like, list: Float32Array, count: number, light = false) { if (!count) return; const { gl, spots: p } = this; p.use(); gl.bindVertexArray(this.round); gl.bindBuffer(gl.ARRAY_BUFFER, this.roundOf); gl.bufferData(gl.ARRAY_BUFFER, list.subarray(0, count * 8), gl.DYNAMIC_DRAW); gl.uniformMatrix4fv(p.at('view'), false, view); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, light ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); gl.depthMask(true); gl.disable(gl.BLEND); }
}
