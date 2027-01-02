/**
 * The cubes as the graphics card paints them: on the ground, where nothing of
 * them is seen but their lines, and on their way, where each is a thing that
 * hides what is behind it. Both are the same drawing. His four petals are kept
 * as how far each point is from their edge, so their line is as fine far away
 * and turned as it is flat on the page.
 */
import { CUBE, PETALS } from '../own/ground.ts';
import { form, numbers, program, show, type GL, type Program } from '../soon/gl.ts';
import type { Shades } from './shades.ts';

/** How far a point may be from the edge of a petal and still know it, in parts of a cube. */
const KNOWS = 0.16;
/** The distance of every point to what is not 0 in `from`, along one line at a time. */
function away(f: Float32Array, n: number): void {
  const v = new Int32Array(n); const z = new Float32Array(n + 1); const g = new Float32Array(n);
  const line = (at: (i: number) => number) => {
    for (let i = 0; i < n; i++) g[i] = f[at(i)]; let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) { let s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); while (s <= z[k]) { k -= 1; s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); } k += 1; v[k] = q; z[k] = s; z[k + 1] = Infinity; }
    k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k += 1; f[at(q)] = (q - v[k]) ** 2 + g[v[k]]; }
  };
  for (let x = 0; x < n; x++) line((i) => i * n + x); for (let y = 0; y < n; y++) line((i) => y * n + i);
}
/** His petals: 128 in the middle of the scale is their edge, and more is inside. */
export function petals(gl: GL): WebGLTexture {
  const n = 384; const side = 128; const paper = document.createElement('canvas'); paper.width = paper.height = n; const pen = paper.getContext('2d', { willReadFrequently: true }); const out = new Uint8Array(side * side);
  if (pen) {
    pen.scale(n / CUBE, n / CUBE); pen.fill(new Path2D(PETALS)); const { data } = pen.getImageData(0, 0, n, n); const inside = new Float32Array(n * n); const outside = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) { const on = data[i * 4 + 3] / 255; inside[i] = on >= 1 ? 1e9 : Math.max(0, on - 0.5) ** 2; outside[i] = on <= 0 ? 1e9 : Math.max(0, 0.5 - on) ** 2; }
    away(inside, n); away(outside, n); const k = n / side;
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { let sum = 0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const i = (y * k + b) * n + x * k + a; sum += Math.sqrt(inside[i]) - Math.sqrt(outside[i]); } out[y * side + x] = Math.max(0, Math.min(255, Math.round(127.5 + (sum / (k * k) / n / KNOWS) * 127.5))); }
  }
  const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, side, side, 0, gl.RED, gl.UNSIGNED_BYTE, out); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value); return made;
}

/** The page's own ground, with the lights that come from its corners and the one behind the land. Everything that hides something is painted on it again. Two specks of chance on every point keep so dark and so slow a change from showing its steps. */
export const GROUND = `uniform vec2 uWide; uniform vec3 uGround; uniform vec4 uGlow[4]; uniform vec4 uSun; uniform vec4 uSunShape; uniform float uSunTall; uniform float uSunWay[14]; uniform vec4 uHeart; uniform vec4 uHeartShape; uniform float uHeartFoot;
float speck(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fades(vec2 p, vec2 at, vec2 r) { float d = clamp(length((p - at) / r), 0., 1.); float f = d * 5.; float i = floor(f); float a = (1. - i / 5.); float b = (1. - min(i + 1., 5.) / 5.); return mix(a * a, b * b, f - i); }
vec3 ground(vec2 p) {
  vec2 q = p / uWide; vec3 c = uGround;
  c = mix(c, uGlow[3].rgb, uGlow[3].a * fades(q, vec2(0., 1.), vec2(.55, .65))); c = mix(c, uGlow[2].rgb, uGlow[2].a * fades(q, vec2(.98, 1.), vec2(.45, .525)));
  c = mix(c, uGlow[1].rgb, uGlow[1].a * fades(q, vec2(1., 0.), vec2(.525, .675))); c = mix(c, uGlow[0].rgb, uGlow[0].a * fades(q, vec2(.02, 0.), vec2(.475, .575)));
  if (uSun.a > 0.) { vec2 d = p - uSunShape.xy; d.y /= d.y < 0. ? 1. - uSunTall : 1. + uSunTall; float f = clamp(length(d / uSunShape.zw), 0., 1.) * 12.999; int i = int(f); c = mix(c, uSun.rgb, min(1., uSun.a * mix(uSunWay[i], uSunWay[i + 1], f - float(i)))); }
  if (uHeart.a > 0. && p.y < uHeartFoot) { vec2 d = (p - uHeartShape.xy) / uHeartShape.zw; c = mix(c, uHeart.rgb, uHeart.a * exp(-dot(d, d))); }
  vec2 at = floor(p * 4. + .25); return c + (speck(at) + speck(at + 57.) - 1.) / 255.;
}`;
/** How a cube is drawn, `at` in it from 0 to 1 and the right way up: its four lines, the line of his petals, and how much of a petal there is. \`fine\` is how many points of the screen one point of the page has. */
export const DRAWN = `uniform sampler2D uPetals; uniform float uFine;
float inside(vec2 at) { return (texture(uPetals, at).r - .5) * ${(2 * KNOWS).toFixed(3)}; }
float petalLine(vec2 at, float one) { float d = inside(at) / one; return clamp(d + .5, 0., 1.) - clamp(d - .75 * uFine + .5, 0., 1.); }
float petal(vec2 at, float size, float one) { vec2 p = (at - .5) / size + .5; if (min(p.x, p.y) < 0. || max(p.x, p.y) > 1.) return 0.; return clamp(inside(p) * size / one + .5, 0., 1.); }`;

const FLAT_IN = `layout(location = 0) in vec4 aPlace; layout(location = 1) in vec4 aLook; uniform vec2 uWide; uniform vec2 uMove; out vec2 at; flat out vec2 wide; flat out vec4 look; out vec2 page;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec2 p = mix(aPlace.xy, aPlace.zw, c) + uMove; at = c; wide = aPlace.zw - aPlace.xy; look = aLook; page = p; gl_Position = vec4(p / uWide * 2. - 1., 0., 1.); gl_Position.y *= -1.; }`;
const FLAT_OUT = `in vec2 at; flat in vec2 wide; flat in vec4 look; in vec2 page; out vec4 colour; uniform vec4 uLine; uniform vec4 uOpen; uniform vec4 uLit; uniform vec4 uLamp; ${DRAWN}
void main() {
  vec2 p = at * wide; float thick = max(1., floor(uFine / 2. + .5)); float one = 1. / wide.x; float flags = look.w;
  float line = float(p.x < thick || p.y < thick || ((uFine >= 1.5 || mod(flags, 2.) >= 1.) && p.x >= wide.x - thick) || ((uFine >= 1.5 || flags >= 2.) && p.y >= wide.y - thick)); line = max(line, petalLine(at, one));
  float near = uLamp.w > 0. ? uLamp.w * (1. - smoothstep(0., 1., length((page - uLamp.xy) / vec2(uLamp.z, uLamp.z * .78)))) : 0.; vec4 l = mix(uLine, uLit, near); float a = line * l.a; vec3 c = l.rgb * a;
  float rest = look.x * petal(at, 1., one) * uOpen.a; float lit = look.y > look.x ? (look.y - look.x * look.y) * petal(at, max(look.z, .01), one) * uOpen.a : 0.;
  for (int i = 0; i < 2; i++) { float s = i == 0 ? rest : lit; c = c * (1. - s) + uOpen.rgb * s; a = a * (1. - s) + s; } colour = vec4(c, a);
}`;

const SOLID_IN = `layout(location = 0) in vec3 aAt; layout(location = 1) in vec3 aRight; layout(location = 2) in vec3 aUp; layout(location = 3) in vec4 aLook; layout(location = 4) in vec4 aMore;
uniform mat3 uTurn; uniform vec3 uMiddle; uniform vec4 uEye; uniform vec2 uWide; out vec2 at; flat out vec4 look; flat out vec4 more; out float front; flat out vec3 from; out vec2 on;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); at = c; look = aLook; more = aMore; on = vec2(aMore.y + aMore.z * c.x, aMore.w + (1. - c.y) * uEye.y); vec3 p = aAt + aRight * (c.x - .5) * uEye.z + aUp * (.5 - c.y) * uEye.z; from = aAt - uMiddle;
  p = uTurn * (p - uMiddle) + uMiddle; vec3 n = uTurn * cross(aRight, aUp); front = dot(n, normalize(vec3(0., 0., uEye.w) - p)); float w = (uEye.w - p.z) / uEye.w; gl_Position = vec4(p.xy / uWide * 2., (-p.z / uEye.w - .2) * w, w);
}`;
const SOLID_OUT = `in vec2 at; flat in vec4 look; flat in vec4 more; in float front; flat in vec3 from; in vec2 on; out vec4 colour; uniform vec4 uLine; uniform vec4 uOpen; uniform vec4 uLit; uniform vec4 uFull; uniform vec4 uFullLine; uniform vec4 uFullShade; uniform vec4 uShine; uniform vec4 uLamp; uniform float uFar; uniform sampler2D uGlows; ${DRAWN}
${GROUND.replace('uniform vec2 uWide; ', 'uniform vec2 uPage; ').replaceAll('uWide', 'uPage')}
void main() {
  vec2 a = vec2(front < 0. ? 1. - at.x : at.x, at.y); vec2 each = vec2(length(vec2(dFdx(at.x), dFdy(at.x))), length(vec2(dFdx(at.y), dFdy(at.y)))); float one = max(each.x, each.y) * .7 + min(each.x, each.y) * .3; vec2 page = vec2(gl_FragCoord.x, uPage.y * uFine - gl_FragCoord.y) / uFine; float facing = step(0., front);
  vec3 c = ground(page); vec2 side = min(a, 1. - a) / max(each, 1e-5); float line = clamp(.5 * uFine - min(side.x, side.y) + .5, 0., 1.); line = max(line, petalLine(a, one)); float thin = clamp(1.2 - max(each.x, each.y) * 4.6, .1, 1.);
  float near = uLamp.w * (1. - smoothstep(0., 1., length(from.xy / uLamp.xy))) * step(0., from.z); near = clamp(near + look.w, 0., 1.5) * facing; vec4 l = mix(uLine, uLit, min(near, 1.)); l.a *= max(1., near); float back = mix(.5, 1., facing);
  c = mix(c, uShine.rgb, uShine.a * min(near, 1.) * .6); c = mix(c, l.rgb, line * min(l.a * mix(1., mix(.8, 1.7, clamp(front, 0., 1.)), uFar), 1.) * thin * back);
  float open = look.x * petal(a, max(look.y, .01), one); c = mix(c, uOpen.rgb, open * uOpen.a * back);
  float glow = texture(uGlows, on).r * uFar * facing; c = mix(c, uFullShade.rgb, glow * uFullShade.a * 1.25);
  if (look.z > 0.) { float k = look.z; vec2 q = abs(a - .5) / max(mix(.35, 1., k), .01); float there = clamp((.5 - max(q.x, q.y)) / one + .5, 0., 1.) * min(1., k * 2.5); float rim = .5 - max(q.x, q.y); float edge = clamp((.0208 - rim) / one + .5, 0., 1.); edge = max(edge, clamp(inside(a) / one + .5, 0., 1.) - clamp((inside(a) - .0208) / one + .5, 0., 1.)); vec3 f = mix(uFull.rgb, uFullLine.rgb, edge * uFullLine.a); c = mix(c, mix(f, vec3(1.), more.x * .0) * mix(.82, 1., clamp(front * 1.5, 0., 1.)), there); }
  colour = vec4(c, 1.);
}`;

const PIECE_IN = `layout(location = 0) in vec3 aAt; layout(location = 1) in vec3 aRight; layout(location = 2) in vec3 aUp; layout(location = 3) in vec4 aPaper; layout(location = 4) in float aPart; uniform mat3 uTurn; uniform vec3 uMiddle; uniform vec4 uEye; uniform vec2 uWide; out vec2 at; flat out float there; out float front;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); at = mix(aPaper.xy, aPaper.zw, c); there = aPart; vec3 n = normalize(cross(aRight, aUp)); vec3 p = uTurn * (aAt + aRight * (c.x - .5) + aUp * (.5 - c.y) + n * uEye.z - uMiddle) + uMiddle; front = dot(uTurn * n, normalize(vec3(0., 0., uEye.w) - p)); float w = (uEye.w - p.z) / uEye.w; gl_Position = vec4(p.xy / uWide * 2., (-p.z / uEye.w - .2) * w, w); }`;
const PIECE_OUT = `in vec2 at; flat in float there; in float front; out vec4 colour; uniform sampler2D uPaper; void main() { if (front < 0.) discard; colour = texture(uPaper, at) * there; }`;
/** One small picture that lies on a cube: where, how it is turned and how large, which part of the paper, and how much of it is there. */
export const PIECE = 14;

/** So many numbers say how a cube on the ground looks: its sides in points of the screen, how open it is, how lit, how large its petals are then, and which of its lines nobody else draws. */
export const FLAT = 8;
/** And one that is on its way: where it is and how it is turned; how open and how large its petals are, whether it is somebody, and how much light is on it; what they are, and where on the world it lies. */
export const SOLID = 17;

export class Sheet {
  private readonly gl: GL; private readonly flat: Program; private readonly solid: Program; readonly petals: WebGLTexture; private readonly flats: WebGLBuffer; private readonly solids: WebGLBuffer; private readonly flatForm: WebGLVertexArrayObject; private readonly solidForm: WebGLVertexArrayObject; private room = { flat: 0, solid: 0 }; private readonly piece: Program; private readonly pieces: WebGLBuffer; private readonly pieceForm: WebGLVertexArrayObject;
  constructor(gl: GL) {
    this.gl = gl; this.flat = program(gl, FLAT_IN, FLAT_OUT); this.solid = program(gl, SOLID_IN, SOLID_OUT); this.piece = program(gl, PIECE_IN, PIECE_OUT); this.petals = petals(gl); const f = Float32Array.BYTES_PER_ELEMENT; this.flats = numbers(gl, 4 * f, true); this.solids = numbers(gl, 4 * f, true);
    this.flatForm = form(gl, [[this.flats, [{ at: 0, size: 4, step: FLAT * f, each: true }, { at: 1, size: 4, step: FLAT * f, from: 4 * f, each: true }]]]);
    this.solidForm = form(gl, [[this.solids, [0, 1, 2].map((at) => ({ at, size: 3, step: SOLID * f, from: at * 3 * f, each: true })).concat([{ at: 3, size: 4, step: SOLID * f, from: 9 * f, each: true }, { at: 4, size: 4, step: SOLID * f, from: 13 * f, each: true }])]]);
    this.pieces = numbers(gl, 4 * f, true); this.pieceForm = form(gl, [[this.pieces, [0, 1, 2].map((at) => ({ at, size: 3, step: PIECE * f, from: at * 3 * f, each: true })).concat([{ at: 3, size: 4, step: PIECE * f, from: 9 * f, each: true }, { at: 4, size: 1, step: PIECE * f, from: 13 * f, each: true }])]]);
  }
  /** Small pictures on cubes, each where it lies. */
  lay(data: Float32Array, many: number, paper: WebGLTexture, o: { wide: readonly [number, number]; turn: Float32Array; middle: readonly [number, number, number]; eye: number; over: number; deep?: boolean }) {
    if (!many) return; const { gl, piece } = this; gl.bindBuffer(gl.ARRAY_BUFFER, this.pieces); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, many * PIECE), gl.DYNAMIC_DRAW); piece.use(); gl.uniform2f(piece.at('uWide'), ...o.wide); gl.uniformMatrix3fv(piece.at('uTurn'), false, o.turn); gl.uniform3f(piece.at('uMiddle'), ...o.middle); gl.uniform4f(piece.at('uEye'), 0, 0, o.over, o.eye); show(gl, 0, paper, piece.at('uPaper'));
    if (o.deep ?? true) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.pieceForm); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many); gl.bindVertexArray(null); gl.depthMask(true);
  }
  private fill(which: 'flat' | 'solid', data: Float32Array, many: number, each: number) { const { gl } = this; gl.bindBuffer(gl.ARRAY_BUFFER, which === 'flat' ? this.flats : this.solids); const need = many * each; if (this.room[which] < need) { this.room[which] = need; gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, need), gl.DYNAMIC_DRAW); } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, need); }
  /** The cubes of the ground: nothing of them hides anything. `wide` and `high` are in points of the screen, and `moved` is how far down all of them lie. */
  ground(shades: Shades, data: Float32Array, many: number, [wide, high]: readonly [number, number], moved: number, fine: number, lamp: readonly [x: number, y: number, far: number, strong: number] = [0, 0, 1, 0]) {
    if (!many) return; const { gl, flat } = this; this.fill('flat', data, many, FLAT); flat.use(); gl.uniform2f(flat.at('uWide'), wide, high); gl.uniform2f(flat.at('uMove'), 0, moved); gl.uniform1f(flat.at('uFine'), fine); gl.uniform4f(flat.at('uLamp'), ...lamp); for (const [name, colour] of [['uLine', shades.line], ['uOpen', shades.open], ['uLit', shades.lit]] as const) gl.uniform4fv(flat.at(name), colour); show(gl, 0, this.petals, flat.at('uPetals'));
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.flatForm); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many); gl.bindVertexArray(null);
  }
  /** The cubes that are on their way, or are the world. `wide` and `high` are in cubes. */
  way(shades: Shades, data: Float32Array, many: number, o: { wide: readonly [number, number]; page: readonly [number, number]; fine: number; turn: Float32Array; middle: readonly [number, number, number]; eye: number; large: number; /** How far they are on their way: then the light falls on them as on a thing. */ far: number; glows: WebGLTexture; /** How high one ring is among those of the glows. */ ring: number; lamp: readonly [number, number, number, number]; back: (program: Program) => void }) {
    if (!many) return; const { gl, solid } = this; this.fill('solid', data, many, SOLID); solid.use(); gl.uniform2f(solid.at('uWide'), ...o.wide); gl.uniform2f(solid.at('uPage'), ...o.page); gl.uniform1f(solid.at('uFine'), o.fine); gl.uniformMatrix3fv(solid.at('uTurn'), false, o.turn); gl.uniform3f(solid.at('uMiddle'), ...o.middle); gl.uniform4f(solid.at('uEye'), 0, o.ring, o.large, o.eye); gl.uniform1f(solid.at('uFar'), o.far); gl.uniform4f(solid.at('uLamp'), ...o.lamp);
    for (const [name, colour] of [['uLine', shades.line], ['uOpen', shades.open], ['uLit', shades.lit], ['uFull', shades.full], ['uFullLine', shades.fullLine], ['uFullShade', shades.fullShade], ['uShine', shades.shine]] as const) gl.uniform4fv(solid.at(name), colour); o.back(solid); show(gl, 0, this.petals, solid.at('uPetals')); show(gl, 1, o.glows, solid.at('uGlows')); gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(this.solidForm); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many); gl.bindVertexArray(null);
  }
}
