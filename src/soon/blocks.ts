/**
 * The blocks: each of them is whole, and each goes by itself. Those that
 * somebody builds with are cubes of the floor, with the four petals on all of
 * their sides: one is lifted out, turns in the air, and sits down on another
 * one. Those under the floor have nothing on them. And of some only the upper
 * side is there: a card.
 */
import { DRAWN, FELL, NOTED, PLAIN, TURNS, type Ground } from './cubes.ts';
import { form, numbers, program, show, type GL, type M44Like, type Program } from './gl.ts';
import { LIGHT, shine, type Light } from './light.ts';
import type { V3 } from './math.ts';
import { CELL } from './plan.ts';

/** How something is turned: round which axis, and how far. */
export type Turn = readonly [x: number, y: number, z: number, w: number];
export const EVEN: Turn = [0, 0, 0, 1];
/** Turned round an axis, by an angle. */
export const spun = (x: number, y: number, z: number, a: number): Turn => { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; };
/** First the second, and then the first. */
export const both = ([ax, ay, az, aw]: Turn, [bx, by, bz, bw]: Turn): Turn => [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
/** What a block shows: petals all round; or nothing at all; or it is only a side of one, thin as a card. */
export const MADE = { cube: 0, plain: 1, card: 2 } as const; export type Made = (typeof MADE)[keyof typeof MADE];

const V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aTurn; layout(location=2) in vec4 aLook; layout(location=3) in vec4 aSize; uniform mat4 view; uniform vec3 eye; out vec3 at; out vec2 f; flat out vec3 n; flat out vec4 look; flat out vec3 along, down; flat out vec2 lies_; flat out float which, dice;
vec3 turned(vec3 v) { return v + 2. * cross(aTurn.xyz, cross(aTurn.xyz, v) + aTurn.w * v); }
void main() {
  int side = gl_VertexID / 4; vec2 q = vec2(gl_VertexID % 2, (gl_VertexID / 2) % 2); vec2 p = q - .5; float d = side % 2 == 0 ? 1. : -1.; int axis = side / 2; vec3 m = axis == 0 ? vec3(p.x, .5 * d, p.y) : axis == 1 ? vec3(.5 * d, p.y, p.x) : vec3(p.x, p.y, .5 * d); vec3 s = aSize.xyz * aAt.w;
  n = turned(axis == 0 ? vec3(0., d, 0.) : axis == 1 ? vec3(d, 0., 0.) : vec3(0., 0., d)); at = aAt.xyz + turned(m * s); f = axis == 0 ? q : vec2(q.x, 1. - q.y); along = turned(axis == 1 ? vec3(0., 0., 1.) : vec3(1., 0., 0.)); down = turned(axis == 0 ? vec3(0., 0., 1.) : vec3(0., -1., 0.)); lies_ = aAt.xz; which = float(side); look = aLook; dice = aSize.w;
  if (dot(n, eye - at) <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; } gl_Position = view * vec4(at, 1.);
}`;
const F = `in vec3 at; in vec2 f; flat in vec3 n; flat in vec4 look; flat in vec3 along, down; flat in vec2 lies_; flat in float which, dice; out vec4 colour; uniform vec3 eye; uniform sampler2D petals, lines; uniform vec4 kinds[12]; uniform float dusk;
${NOTED}
${LIGHT}
${PLAIN}
${TURNS}
${DRAWN}
${FELL}
void main() {
  vec2 dx = dFdx(f), dy = dFdy(f); float px = max(length(dx), length(dy)); float fine = 1. - smoothstep(.16, .62, px); vec3 way = at - eye; float over = turned_(lies_); vec4 ground = mix(then_[0], now_[0], over), line = mix(then_[1], now_[1], over), opened = mix(then_[2], now_[2], over), shade = mix(then_[3], now_[3], over); vec3 to = normalize(vec3(moon.x, .9, moon.z));
  float lit = .5 + .5 * dot(n, to); float open = look.y; vec3 g; int j = int(look.z + .5) * 3; vec3 full = kinds[j].rgb, foot = kinds[j + 1].rgb, ink = kinds[j + 2].rgb; float ink_ = mix(.17, textureGrad(lines, f, dx, dy).r, fine), petal = mix(.46, textureGrad(petals, f, dx, dy).g, fine), edge = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y));
  if (look.x > 1.5) { /* As a card is: a fine line round what is on it, and light on its edge. */ g = drawn(f, dx, dy, lit, ground.rgb, line, opened.rgb); float w = max(fwidth(f.x), fwidth(f.y)); g = mix(g, mix(foot * .62, full * mix(.86, 1.04, lit), petal), open); g = mix(g, mix(opened.rgb, ink, open), .75 * (1. - smoothstep(.028, .028 + w * 1.5, edge)) * max(.35, fine)); if (which > 1.5) g = mix(mix(opened.rgb, vec3(1.), .25), full, open); }
  else if (look.x > .5) g = plain(f, n, along, down, px, dice, ground.rgb, opened.rgb);
  else {
    // As it lay in the floor, and as it is once somebody has taken it at its word.
    vec3 lies = mix(ground.rgb, opened.rgb, .16); lies = mix(lies, opened.rgb, .34 * petal); lies = mix(lies, line.rgb, min(1., line.a * 2.6) * ink_);
    vec3 paper = mix(foot * .74, full, .07 + .06 * dice); vec3 stands = mix(paper, full * mix(1., 1.1, 1. - dusk), petal * .94); stands = mix(stands, ink, .62 * ink_); g = mix(lies, stands, open); g *= mix(.76, 1.14, lit) * (.95 + .1 * dice);
  }
  // Its edges are rounded a little: what looks up has light on it, and between two of them it is dark.
  if (look.x < .5) { float seam = 1. - smoothstep(px * .4, px * 1.2 + .035, edge); float rim = smoothstep(.03, .05, edge) * (1. - smoothstep(.05, .085 + px, edge)) * fine; g *= 1. - .42 * seam * mix(.5, 1., fine); g = mix(g, mix(full, vec3(1.), .4), .20 * rim * lit * open); }
  if (look.x < 1.5) g *= 1. - .3 * smoothstep(.25, -1., n.y); g = mix(g, mix(full, vec3(1.), .5), clamp(look.w, 0., 1.) * .75); g = mix(g, shade.rgb, shade.a * .8 * fellOn(at)); g = mix(ground.rgb, g, mix(.6, 1., seenAt(at.xz))); colour = vec4(aired(lamped(g, at, n), way), 1.);
}`;
const FACES = new Uint16Array([0, 1, 2, 3, 4, 5].flatMap((k) => [0, 1, 2, 1, 3, 2].map((i) => k * 4 + i)));
/** So many numbers are said of each of them. */
const TOLD = 16;
export class Blocks {
  private readonly gl: GL; private readonly look: Program; private readonly mesh: WebGLVertexArrayObject; private readonly told: WebGLBuffer; private readonly ground: Ground; private room = 0; private data = new Float32Array(TOLD * 512); /** How many there are in this picture. */ many = 0;
  constructor(gl: GL, ground: Ground) { this.gl = gl; this.ground = ground; this.look = program(gl, V, F); this.told = numbers(gl, 64, true); this.mesh = form(gl, [[this.told, [0, 1, 2, 3].map((at) => ({ at, size: 4, step: TOLD * 4, from: at * 16, each: true }))]], FACES); }
  begin() { this.many = 0; }
  /** One of them: where its middle is and how it is turned, what it is made of, how far its petals are open, in which of the four colours, and how much light is in it; and how much wider, higher and longer than a cube it is. */
  put(x: number, y: number, z: number, turn: Turn, made: Made, open: number, kind: number, glow: number, dice: number, wide = 1, high = 1, long = 1) {
    const at = this.many * TOLD; if (at + TOLD > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; } const d = this.data;
    d[at] = x; d[at + 1] = y; d[at + 2] = z; d[at + 3] = CELL; d[at + 4] = turn[0]; d[at + 5] = turn[1]; d[at + 6] = turn[2]; d[at + 7] = turn[3]; d[at + 8] = made; d[at + 9] = open; d[at + 10] = kind; d[at + 11] = glow; d[at + 12] = wide; d[at + 13] = high; d[at + 14] = long; d[at + 15] = dice; this.many += 1;
  }
  paint(view: M44Like, eye: V3, light: Light, dusk: number) {
    if (!this.many) return; const { gl, look: p, ground } = this; gl.bindBuffer(gl.ARRAY_BUFFER, this.told); const long = this.many * TOLD * 4; if (long > this.room) { this.room = long * 2; gl.bufferData(gl.ARRAY_BUFFER, this.room, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.many * TOLD);
    p.use(); gl.bindVertexArray(this.mesh); show(gl, 0, ground.petals, p.at('petals')); show(gl, 1, ground.lines, p.at('lines')); ground.shaded(p, 2); ground.turned(p); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform4fv(p.at('kinds'), ground.kinds as number[]); gl.uniform1f(p.at('dusk'), dusk); shine(gl, p, light); gl.drawElementsInstanced(gl.TRIANGLES, FACES.length, gl.UNSIGNED_SHORT, 0, this.many);
  }
}
