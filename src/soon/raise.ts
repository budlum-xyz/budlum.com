/**
 * What Lubo draws out of the floor. He takes hold of a cube and pulls, and it
 * comes up with whatever is under it: its upper side is the cube it was, and
 * the rest is of the same stuff as the ground. It is as wide as one cube of the
 * floor and as high as he held it, never higher than two leaps lead. One can
 * stand on it, hide behind it, and nothing flies through it. After a minute it
 * goes back to where it came from.
 */
import { NOTED } from './cubes.ts';
import { form, numbers, program, show, type GL, type M44Like, type Program } from './gl.ts';
import { REACHES } from './gait.ts';
import { LIGHT, shine, type Light } from './light.ts';
import type { Floor } from './look.ts';
import { clamp, mix, smooth, type V3 } from './math.ts';
import { CELL, PERIOD, REST } from './plan.ts';
import { MOST_RAISED, type Raised } from './state.ts';
import { curve } from './time.ts';

/** How long one stands, how long it takes to go back, how high it is at the least, and how fast it comes up while it is held. */
export const STANDS = 60; const SINKS = 1.4; export const LEAST = 14; export const PULLS = 46; const COMES = 0.34;
/** So far over their feet somebody gets onto something without a leap. */
export const STEP = 5;
type Post = { c: number; r: number; whose: string; /** When it was drawn out, and how high it is to be. */ at: number; high: number; /** How high it is now. */ now: number; v: number };
const key = (c: number, r: number) => `${c} ${r}`; const mod = (a: number) => ((a % PERIOD) + PERIOD) % PERIOD;
export class Raisings {
  private readonly posts = new Map<string, Post>(); /** Whether one came up just now, and where: for what goes with it. */ fresh: Post[] = [];
  get size() { return this.posts.size; }
  get list(): readonly Post[] { return [...this.posts.values()]; }
  /** Draw one out, or further out. */
  draw(t: number, c: number, r: number, high: number, whose = '', ago = 0) {
    const goal = clamp(high, 0, REACHES); const had = this.posts.get(key(c, r)); if (had && t - had.at < STANDS) { if (had.whose !== whose && goal <= had.high) return; /* Whoever draws it further out says so from then on. */ if (goal > had.high + 0.1) { had.high = goal; had.whose = whose; } if (had.whose === whose && Math.abs(t - ago - had.at) > 0.6 && ago) had.at = t - ago; return; }
    const own = this.list.filter((one) => one.whose === whose && t - one.at < STANDS).sort((a, b) => a.at - b.at); if (own.length >= MOST_RAISED) own[0].at = Math.min(own[0].at, t - STANDS); const post: Post = { c, r, whose, at: t - ago, high: goal, now: had?.now ?? 0, v: 0 }; this.posts.set(key(c, r), post); this.fresh.push(post);
  }
  /** How far out one is now, or nothing. */
  top(c: number, r: number): number { return this.posts.get(key(c, r))?.now ?? 0; }
  /** What is to be said of this user's own. */
  told(t: number, whose = ''): Raised[] { return this.list.filter((one) => one.whose === whose && t - one.at < STANDS).map(({ c, r, high, at }) => ({ c, r, high, ago: t - at })); }
  /** Whoever drew them is gone, and they go as well. */
  left(t: number, whose: string) { for (const one of this.posts.values()) if (one.whose === whose) one.at = Math.min(one.at, t - STANDS); }
  step(t: number, dt: number) {
    for (const [name, one] of this.posts) { const late = t - one.at - STANDS; if (late >= SINKS) { this.posts.delete(name); continue; } if (late > 0) { one.now = Math.min(one.now, one.high * (1 - curve('i', late / SINKS))); continue; } /* It comes with a jerk, and rests a little too high for a moment. */ let left = dt; while (left > 1e-5) { const h = Math.min(left, 0.008); one.v += ((one.high - one.now) * 210 - one.v * 21) * h; one.now = Math.max(0, one.now + one.v * h); left -= h; } if (t - one.at > COMES * 3 && Math.abs(one.high - one.now) < 0.02) { one.now = one.high; one.v = 0; } }
  }
  private near(x: number, z: number, room: number, see: (one: Post, dx: number, dz: number) => void) {
    if (!this.posts.size) return; const [c0, c1, r0, r1] = [Math.floor((x - room) / CELL), Math.floor((x + room) / CELL), Math.floor((z - room) / CELL), Math.floor((z + room) / CELL)];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const one = this.posts.get(key(c, r)); if (!one || one.now < 0.05) continue; see(one, x - clamp(x, c * CELL, (c + 1) * CELL), z - clamp(z, r * CELL, (r + 1) * CELL)); }
  }
  /** How high the floor is for somebody there whose feet are at `y`: the highest of those they can stand on. */
  floor(x: number, z: number, y: number, room = 3.4): number { let high = 0; this.near(x, z, room, (one, dx, dz) => { if (one.now > high && one.now <= y + STEP && Math.hypot(dx, dz) < room) high = one.now; }); return high; }
  /** Somebody as wide as `room` whose feet are at `y`: how far they are pushed out, and from where. */
  hit(x: number, z: number, y: number, room: number): { x: number; z: number; from: readonly [number, number] } | null {
    let best: [number, number, number] | null = null; this.near(x, z, room, (one, dx, dz) => { if (one.now <= y + STEP) return; const far = Math.hypot(dx, dz); if (far >= room) return; let [nx, nz, push] = [dx / (far || 1), dz / (far || 1), room - far]; if (far < 1e-4) { const [ox, oz] = [x - (one.c + 0.5) * CELL, z - (one.r + 0.5) * CELL]; /* From inside to whichever side is the nearest. */ [nx, nz, push] = Math.abs(ox) > Math.abs(oz) ? [Math.sign(ox), 0, room + CELL / 2 - Math.abs(ox)] : [0, oz < 0 ? -1 : 1, room + CELL / 2 - Math.abs(oz)]; } if (!best || push > best[2]) best = [nx, nz, push]; });
    if (!best) return null; const [nx, nz, push] = best as [number, number, number]; return { x: x + nx * push, z: z + nz * push, from: [nx, nz] };
  }
  /** Whether something small is in one of them there. */
  inside(x: number, y: number, z: number): boolean { return y < this.top(Math.floor(x / CELL), Math.floor(z / CELL)); }
  /** Which of them somebody looks at, along a way from an eye; and how far that is. */
  seen(eye: V3, way: V3, most: number): { c: number; r: number; far: number } | null { if (!this.posts.size) return null; let best: { c: number; r: number; far: number } | null = null; for (const one of this.posts.values()) { if (one.now < 1) continue; const low = [one.c * CELL, 0, one.r * CELL]; const high = [low[0] + CELL, one.now, low[2] + CELL]; let [a, b] = [0, most]; for (let k = 0; k < 3; k++) { const d = Math.abs(way[k]) < 1e-9 ? 1e-9 : way[k]; const [p, q] = [(low[k] - eye[k]) / d, (high[k] - eye[k]) / d]; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } if (a < b && a < (best?.far ?? most)) best = { c: one.c, r: one.r, far: a }; } return best; }
}

const V = `layout(location=0) in vec4 aAt; uniform mat4 view; out vec3 at; out vec2 f; flat out vec3 n; flat out ivec2 cell; flat out vec3 is; flat out float top;
void main() {
  int side = gl_VertexID / 4; vec2 q = vec2(gl_VertexID % 2, (gl_VertexID / 2) % 2); cell = ivec2(aAt.xy); float k = floor(aAt.w); is = vec3(k, fract(aAt.w), 0.); top = aAt.z; vec3 low = vec3(aAt.x, 0., aAt.y) * ${CELL.toFixed(2)}; low.y = 0.; float s = ${CELL.toFixed(2)}; vec3 p;
  if (side == 0) { n = vec3(0., 1., 0.); p = low + vec3(q.x * s, top, q.y * s); f = q; } else { float a = side < 3 ? 1. : 0.; float d = side == 1 || side == 3 ? 0. : 1.; n = a > .5 ? vec3(d * 2. - 1., 0., 0.) : vec3(0., 0., d * 2. - 1.); p = low + (a > .5 ? vec3(d * s, q.y * top, q.x * s) : vec3(q.x * s, q.y * top, d * s)); f = vec2(q.x, (q.y - 1.) * top / s); }
  at = p; gl_Position = view * vec4(p, 1.); }`;
/** Above it is the cube of the floor. Its sides are the ground itself, with the lines of the cubes that lie under each other there. */
const F = `in vec3 at; in vec2 f; flat in vec3 n; flat in ivec2 cell; flat in vec3 is; flat in float top; out vec4 colour; uniform vec3 eye; uniform sampler2D petals, lines; uniform vec4 now_[4], kinds[12], rim;
${NOTED}
${LIGHT}
void main() {
  vec2 dx = dFdx(f), dy = dFdy(f); vec2 u = fract(f); vec3 way = at - eye; bool upper = n.y > .5; int k = int(is.x) * 3; float ink = textureGrad(lines, u, dx, dy).r; float full = textureGrad(petals, u, dx, dy).g; float deep = floor(f.y); vec3 g = now_[0].rgb;
  float lit = .5 + .5 * dot(n, normalize(vec3(moon.x * .8 + .25, .75, moon.z * .8))); 
  if (upper) { g = mix(g, kinds[k + 1].rgb, .16 + .5 * is.y); g = mix(g, now_[1].rgb, min(1., now_[1].a * 2.2) * ink); g = mix(g, mix(now_[2].rgb, kinds[k].rgb, .5), min(1., now_[2].a * 1.7 + .25) * full * (.55 + .45 * is.y)); g = mix(g, rim.rgb, rim.a * .22); }
  else { g *= mix(.80, 1.10, lit); g = mix(g, kinds[k + 1].rgb, .05 + .11 * lit); g = mix(g, now_[1].rgb, min(1., now_[1].a * 1.8) * ink * .95); g = mix(g, now_[2].rgb, now_[2].a * .36 * full * (deep > -1.5 ? 1. : .55 * step(noted(cell + ivec2(int(deep) * 7, 3), 91), .42))); float edge = min(min(u.x, 1. - u.x), 1.) ; float w = fwidth(f.x); g = mix(g, mix(now_[1].rgb, rim.rgb, .45 * lit), .55 * (1. - smoothstep(w * .6, w * 1.8 + .02, edge))); g = mix(g, rim.rgb, rim.a * .20 * lit * smoothstep(-1.4, 0., f.y)); g *= mix(.55, 1., smoothstep(0., 9., at.y)); }
  g = mix(now_[0].rgb, g, mix(.6, 1., seenAt(at.xz))); colour = vec4(aired(g, way), 1.); }`;
const SIDES = new Uint16Array([0, 1, 2, 3, 4].flatMap((k) => [0, 1, 2, 1, 3, 2].map((i) => k * 4 + i))); 
export class Posts {
  private readonly gl: GL; private readonly paints: Program; private readonly list: WebGLBuffer; private readonly mesh: WebGLVertexArrayObject; private data = new Float32Array(256 * 4); private readonly petals: WebGLTexture; private readonly lines: WebGLTexture;
  constructor(gl: GL, petals: WebGLTexture, lines: WebGLTexture) { this.gl = gl; this.petals = petals; this.lines = lines; this.paints = program(gl, V, F); this.list = numbers(gl, this.data.length * 4, true); this.mesh = form(gl, [[this.list, [{ at: 0, size: 4, each: true }]]], SIDES); }
  paint(view: M44Like, eye: V3, light: Light, floor: Floor, kinds: readonly number[], rim: readonly number[], raised: Raisings) {
    const all = raised.list; const grows = all.length * 4 > this.data.length; if (grows) this.data = new Float32Array(all.length * 8); let n = 0; for (const { c, r, now } of all) { if (now < 0.05) continue; const at = (mod(r + PERIOD / 2) * PERIOD + mod(c + PERIOD / 2)) * 3; this.data.set([c, r, now, REST[at + 2] + clamp(mix(0.12, 0.9, REST[at]) * smooth(0, 6, now), 0, 0.95)], n * 4); n += 1; } if (!n) return;
    const { gl, paints: p } = this; p.use(); gl.bindVertexArray(this.mesh); gl.bindBuffer(gl.ARRAY_BUFFER, this.list); if (grows) gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW); else gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, n * 4); show(gl, 0, this.petals, p.at('petals')); show(gl, 1, this.lines, p.at('lines')); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform4fv(p.at('now_'), [floor.ground, floor.line, floor.open, floor.shade].flat()); gl.uniform4fv(p.at('kinds'), kinds as number[]); gl.uniform4fv(p.at('rim'), rim as number[]); shine(gl, p, light); gl.drawElementsInstanced(gl.TRIANGLES, SIDES.length, gl.UNSIGNED_SHORT, 0, n);
  }
}
