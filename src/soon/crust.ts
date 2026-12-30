/**
 * What is seen of the ground from the side. Where a cube stands higher than the
 * one beside it there is a wall, and it is made of blocks, one under another. The
 * one that lies in the floor has its petals on all of its sides, as above; those
 * under it have nothing on them. All of them are of the colour of the floor.
 */
import { DRAWN, FELL, NOTED, PIECE_IN, piecesIn, PLAIN, TURNS, type Ground } from './cubes.ts';
import { form, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { Land } from './land.ts';
import { LIGHT, shine, type Light } from './light.ts';
import type { V3 } from './math.ts';
import { CELL } from './plan.ts';

const C = CELL.toFixed(2);
const V = `${PIECE_IN} uniform mat4 view; uniform vec3 eye, begun; out vec3 at; out vec2 f; flat out vec3 n; flat out ivec2 cell; flat out float low, whole;
void main() {
  int side = gl_VertexID / 4; vec2 q = vec2(gl_VertexID % 2, (gl_VertexID / 2) % 2); bool across = side < 2; float d = float(side % 2); low = across ? (side == 0 ? aBy.x : aBy.y) : (side == 2 ? aBy.z : aBy.w); vec2 from = aBox.xy * ${C}, size = aBox.zw * ${C}; float at_ = across ? from.x + d * size.x : from.y + d * size.y; float sees = ((across ? eye.x : eye.z) - at_) * (d * 2. - 1.);
  if (low > aHigh.x - .02 || sees <= 0. || distance((aBox.xy + .5) * ${C}, begun.xy) > begun.z) { gl_Position = vec4(2., 2., 2., 1.); return; }
  n = across ? vec3(d * 2. - 1., 0., 0.) : vec3(0., 0., d * 2. - 1.); float y = mix(low, aHigh.x, q.y); at = across ? vec3(at_, y, from.y + q.x * size.y) : vec3(from.x + q.x * size.x, y, at_); f = vec2(across ? at.z : at.x, aHigh.x - y) / ${C}; cell = ivec2(aBox.xy); whole = aHow.x < .5 ? 1. : 0.; gl_Position = view * vec4(at, 1.);
}`;
const F = `in vec3 at; in vec2 f; flat in vec3 n; flat in ivec2 cell; flat in float low, whole; out vec4 colour; uniform vec3 eye; uniform sampler2D petals, lines;
${NOTED}
${LIGHT}
${PLAIN}
${TURNS}
${DRAWN}
${FELL}
void main() {
  vec2 dx = dFdx(f), dy = dFdy(f); float px = max(length(dx), length(dy)); vec3 way = at - eye; float over = turned_((vec2(cell) + .5) * ${C}); vec4 ground = mix(then_[0], now_[0], over), line = mix(then_[1], now_[1], over), opened = mix(then_[2], now_[2], over), shade = mix(then_[3], now_[3], over); bool across = abs(n.x) > .5;
  vec3 g = plain(fract(f), n, across ? vec3(0., 0., 1.) : vec3(1., 0., 0.), vec3(0., -1., 0.), px, noted(cell + ivec2(int(floor(f.y)) * 57, across ? 3 : 0), 51), ground.rgb, opened.rgb);
  if (whole > .5 && f.y < 1.) g = drawn(fract(f), dx, dy, .5 + .5 * dot(n, normalize(vec3(moon.x, .9, moon.z))), ground.rgb, line, opened.rgb);
  // Where it meets what lies lower it has less light, and the deeper it is the less.
  g *= mix(.66, 1., smoothstep(0., 9., at.y - low)); g *= mix(.62, 1., smoothstep(-90., 0., at.y)); g = mix(g, shade.rgb, shade.a * .8 * fellOn(at)); g = mix(ground.rgb, g, mix(.6, 1., seenAt(at.xz))); colour = vec4(aired(lamped(g, at, n), way), 1.);
}`;
const SIDES = new Uint16Array([0, 1, 2, 3].flatMap((k) => [0, 1, 2, 1, 3, 2].map((i) => k * 4 + i)));
export class Crust {
  private readonly gl: GL; private readonly walls: Program; private readonly mesh: WebGLVertexArrayObject; private readonly ground: Ground;
  constructor(gl: GL, ground: Ground) { this.gl = gl; this.ground = ground; this.walls = program(gl, V, F); this.mesh = form(gl, [[ground.told, piecesIn]], SIDES); }
  /** `begun` says from where the ground has come, and how far. */
  paint(view: M44Like, eye: V3, light: Light, land: Land, begun: readonly [x: number, z: number, far: number]) {
    if (!land.cubes) return; const { gl, walls: p, ground } = this; p.use(); gl.bindVertexArray(this.mesh); show(gl, 0, ground.petals, p.at('petals')); show(gl, 1, ground.lines, p.at('lines')); ground.shaded(p, 2); ground.turned(p); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform3f(p.at('begun'), begun[0], begun[1], begun[2]); shine(gl, p, light); gl.drawElementsInstanced(gl.TRIANGLES, SIDES.length, gl.UNSIGNED_SHORT, 0, land.cubes);
  }
}
