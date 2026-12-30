/**
 * What is seen of the ground from the side. Where a cube stands higher than the
 * one beside it there is a wall: above it is the cube itself, with its lines
 * and its petals, and under that the soil and the stone of the brand's piece of
 * land, in layers that lie from cube to cube as they did before any of them
 * moved. Where one has risen the layers have risen with it.
 */
import { EARTH, FELL, NOTED, PIECE_IN, piecesIn, type Ground } from './cubes.ts';
import { form, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { Land } from './land.ts';
import { LIGHT, shine, type Light } from './light.ts';
import type { Floor } from './look.ts';
import type { V3 } from './math.ts';
import { CELL } from './plan.ts';

const C = CELL.toFixed(2);
const V = `${PIECE_IN} uniform mat4 view; uniform vec3 eye, begun; out vec3 at; out vec2 f; flat out vec3 n; flat out ivec2 cell; flat out vec4 how; flat out float low;
void main() {
  int side = gl_VertexID / 4; vec2 q = vec2(gl_VertexID % 2, (gl_VertexID / 2) % 2); bool across = side < 2; float d = float(side % 2); low = across ? (side == 0 ? aBy.x : aBy.y) : (side == 2 ? aBy.z : aBy.w); vec2 from = aBox.xy * ${C}, size = aBox.zw * ${C}; float at_ = across ? from.x + d * size.x : from.y + d * size.y; float sees = ((across ? eye.x : eye.z) - at_) * (d * 2. - 1.);
  if (low > aHigh.x - .02 || sees <= 0. || distance((aBox.xy + .5) * ${C}, begun.xy) > begun.z) { gl_Position = vec4(2., 2., 2., 1.); return; }
  n = across ? vec3(d * 2. - 1., 0., 0.) : vec3(0., 0., d * 2. - 1.); float y = mix(low, aHigh.x, q.y); at = across ? vec3(at_, y, from.y + q.x * size.y) : vec3(from.x + q.x * size.x, y, at_); f = vec2(across ? at.z : at.x, aHigh.x - y) / ${C}; cell = ivec2(aBox.xy); how = aHow; gl_Position = view * vec4(at, 1.);
}`;
const F = `in vec3 at; in vec2 f; flat in vec3 n; flat in ivec2 cell; flat in vec4 how; flat in float low; out vec4 colour; uniform vec3 eye; uniform sampler2D petals, lines; uniform vec4 now_[5];
${NOTED}
${LIGHT}
${EARTH}
${FELL}
void main() {
  vec2 dx = dFdx(f), dy = dFdy(f); float px = max(length(dx), length(dy)); float fine = 1. - smoothstep(.16, .62, px); vec3 way = at - eye; vec2 u = fract(f); vec4 ground = now_[0], line = now_[1], opened = now_[2], shade = now_[3];
  // The light comes from the star, from above and from behind it; and a little of it from wherever there is sky.
  float lit = .5 + .5 * dot(n, normalize(vec3(moon.x, .9, moon.z))); float stone = 3.1 + 1.3 * noted(cell, 51); vec3 g;
  if ((f.y < 1. && how.x < .5) || how.x > 4.5) { float ink = mix(.17, textureGrad(lines, u, dx, dy).r, fine), full = mix(.46, textureGrad(petals, u, dx, dy).g, fine); g = mix(ground.rgb, opened.rgb, .10 + .16 * lit); g = mix(g, opened.rgb, min(1., opened.a * 1.1) * full); g = mix(g, mix(line.rgb, opened.rgb, .4), min(1., line.a * 2.6) * ink); }
  else { bool deep = how.x > 1.5 || f.y > stone; g = earthen(f, dx, dy, deep ? 1. : 0.); g *= mix(.80, 1.10, lit); /* Under a cube it is a little darker, and where the soil ends as well. */ float under = deep ? f.y - stone : f.y - 1.; g *= mix(.62, 1., smoothstep(0., .55, how.x > .5 ? 1. : under)); }
  // Where it meets what lies lower it has less light, and the deeper it is the less.
  g *= mix(.58, 1., smoothstep(0., 9., at.y - low)); g *= mix(.55, 1., smoothstep(-70., 0., at.y)); float edge = min(u.x, 1. - u.x); float w = fwidth(f.x); g *= 1. - .22 * (1. - smoothstep(w * .6, w * 1.6 + .03, edge)) * fine; g = mix(g, mix(line.rgb, opened.rgb, .5), .5 * lit * (1. - smoothstep(px * .5, px * 1.4 + .05, f.y)) * fine); g = mix(g, opened.rgb, clamp(how.w, 0., 1.) * exp(-f.y * 1.3) * .7);
  g = mix(g, shade.rgb, shade.a * .8 * fellOn(at)); g = mix(ground.rgb, g, mix(.6, 1., seenAt(at.xz))); colour = vec4(aired(lamped(g, at, n), way), 1.);
}`;
const SIDES = new Uint16Array([0, 1, 2, 3].flatMap((k) => [0, 1, 2, 1, 3, 2].map((i) => k * 4 + i)));
export class Crust {
  private readonly gl: GL; private readonly walls: Program; private readonly mesh: WebGLVertexArrayObject; private readonly ground: Ground;
  constructor(gl: GL, ground: Ground) { this.gl = gl; this.ground = ground; this.walls = program(gl, V, F); this.mesh = form(gl, [[ground.told, piecesIn]], SIDES); }
  /** `begun` says from where the ground has come, and how far. */
  paint(view: M44Like, eye: V3, light: Light, floor: Floor, land: Land, begun: readonly [x: number, z: number, far: number]) {
    if (!land.cubes) return; const { gl, walls: p, ground } = this; p.use(); gl.bindVertexArray(this.mesh); show(gl, 0, ground.petals, p.at('petals')); show(gl, 1, ground.lines, p.at('lines')); ground.lights(p, floor, 2); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform3f(p.at('begun'), begun[0], begun[1], begun[2]); gl.uniform4fv(p.at('now_'), [floor.ground, floor.line, floor.open, floor.shade, floor.glows[1]].flat()); shine(gl, p, light); gl.drawElementsInstanced(gl.TRIANGLES, SIDES.length, gl.UNSIGNED_SHORT, 0, land.cubes);
  }
}
