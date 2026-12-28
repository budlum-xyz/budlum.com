/**
 * A coin: round, a little thick, with a rim, and the brand's sparkle raised on
 * both of its sides. It is a body like the four are, and has the same line
 * round it. Whoever gives somebody BUD throws them; they turn in the air, and
 * are gone where they are caught.
 */
import { form, numbers, program, type GL, type M44Like, type Program } from './gl.ts';
import { main, type RGBA } from './look.ts';
import { clamp, mix, type V3 } from './math.ts';

/** How large it is, how thick, and how wide the sparkle on it: somebody is 52 high. */
export const WIDE = 6.4; const THICK = 1.15; const STAR = 0.66; const ROUND = 64;
/** How long one is in the air, and how high it goes over the two hands. */
export const FLIES = 0.62; const ARC = 26;

/** How far the sparkle reaches in a direction, as the brand draws it: its four tips are round, and between them it is hollow. */
export function reach(a: number): number {
  const [x, y] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))]; const inside = (r: number) => { let [px, py] = [x * r, y * r]; if (px < py) [px, py] = [py, px]; return px > 0.9163 ? Math.hypot(px - 0.9163, py) < 0.0837 : Math.hypot(px - 0.9163, py - 0.9163) > 0.8326; };
  let [low, high] = [0, 1]; for (let i = 0; i < 24; i++) { const mid = (low + high) / 2; if (inside(mid)) low = mid; else high = mid; } return low;
}
/** Its triangles: a place, the way it looks, and whether it is of the sparkle. */
export function body(): Float32Array {
  const out: number[] = []; const tri = (points: readonly V3[], normals: readonly V3[], star: number) => points.forEach((p, i) => out.push(...p, ...normals[i], star));
  // The disc, turned out of one line: the field, the step up to the rim, the rim, and round its edge.
  const H = THICK; const line: readonly [r: number, h: number][] = [[0, H - 0.34], [WIDE * 0.84, H - 0.34], [WIDE * 0.88, H], [WIDE * 0.955, H], [WIDE, H - 0.3], [WIDE, -H + 0.3], [WIDE * 0.955, -H], [WIDE * 0.88, -H], [WIDE * 0.84, -H + 0.34], [0, -H + 0.34]];
  const at = (r: number, h: number, a: number): V3 => [Math.cos(a) * r, Math.sin(a) * r, h];
  for (let i = 0; i + 1 < line.length; i++) {
    const [[r0, h0], [r1, h1]] = [line[i], line[i + 1]]; const l = Math.hypot(r1 - r0, h1 - h0); const [nr, nh] = [-(h1 - h0) / l, (r1 - r0) / l]; const n = (a: number): V3 => at(nr, nh, a);
    for (let k = 0; k < ROUND; k++) { const [a, b] = [(k / ROUND) * Math.PI * 2, ((k + 1) / ROUND) * Math.PI * 2]; if (r0 > 0) tri([at(r0, h0, a), at(r1, h1, a), at(r0, h0, b)], [n(a), n(a), n(b)], 0); if (r1 > 0) tri([at(r0, h0, b), at(r1, h1, a), at(r1, h1, b)], [n(b), n(a), n(b)], 0); }
  }
  // The sparkle on both sides: its top, and what leads up to it.
  for (const side of [1, -1]) for (let k = 0; k < ROUND * 2; k++) {
    const [a, b] = [(k / ROUND) * Math.PI, ((k + 1) / ROUND) * Math.PI]; const [ra, rb] = [reach(a) * WIDE * STAR, reach(b) * WIDE * STAR]; const [low, high] = [(H - 0.36) * side, (H + 0.18) * side]; const up: V3 = [0, 0, side]; const [ta, tb] = [at(ra * 0.94, high, a), at(rb * 0.94, high, b)]; const [fa, fb] = [at(ra, low, a), at(rb, low, b)];
    /* Seen from the other side, what goes round one way goes round the other. */ const face = (p: V3, q: V3, r: V3, n: V3) => tri(side > 0 ? [p, q, r] : [p, r, q], [n, n, n], 1); face([0, 0, high], ta, tb, up); const [dx, dy] = [fb[0] - fa[0], fb[1] - fa[1]]; const l = Math.hypot(dx, dy) || 1; const out_: V3 = [dy / l, -dx / l, 0.45 * side]; face(ta, fa, fb, out_); face(ta, fb, tb, out_);
  }
  return new Float32Array(out);
}

const V = `layout(location=0) in vec3 aAt; layout(location=1) in vec3 aWay; layout(location=2) in float aStar; uniform mat4 view; uniform vec4 where; uniform vec2 turn; uniform float line; out vec3 way, at; out float star;
void main() { vec3 p = aAt + aWay * line; float a = cos(turn.x), b = sin(turn.x), c = cos(turn.y), d = sin(turn.y); mat3 tip = mat3(1., 0., 0., 0., a, b, 0., -b, a); mat3 yaw = mat3(c, 0., -d, 0., 1., 0., d, 0., c); mat3 m = yaw * tip; way = m * aWay; at = m * p * where.w + where.xyz; star = aStar; gl_Position = view * vec4(at, 1.); }`;
/** The light comes from above and before, and slides over it as it turns. */
const F = `in vec3 way, at; in float star; out vec4 colour; uniform vec3 eye, body, bright, deep, sun; uniform vec4 pen; void main() { if (pen.a > .5) { colour = vec4(pen.rgb, 1.); return; } vec3 n = normalize(way), v = normalize(eye - at), h = normalize(sun + v); float lit = .5 + .5 * dot(n, sun); float shines = pow(max(dot(n, h), 0.), 26.); vec3 c = mix(deep, body, smoothstep(.12, .82, lit)); c = mix(c, mix(body, bright, .55 + .45 * lit), star); c = mix(c, bright, clamp(shines * .9 + .16 * pow(1. - max(dot(n, v), 0.), 3.), 0., 1.)); colour = vec4(c, 1.); }`;

type Flight = { from: () => V3; to: () => V3; at: number; caught: () => void; last: V3; yaw: number; turns: number };
export class Coins {
  private readonly gl: GL; private readonly paints: Program; private readonly mesh: WebGLVertexArrayObject; private readonly count: number; private flights: Flight[] = [];
  constructor(gl: GL) { const data = body(); this.gl = gl; this.count = data.length / 7; this.paints = program(gl, V, F); this.mesh = form(gl, [[numbers(gl, data), [{ at: 0, size: 3, step: 28 }, { at: 1, size: 3, step: 28, from: 12 }, { at: 2, size: 1, step: 28, from: 24 }]]]); }
  /** How long one is in the air. */ readonly flies = FLIES;
  get many() { return this.flights.length; }
  /** One flies at `at` from one hand to another, wherever they are by then. */
  fly(at: number, from: () => V3, to: () => V3, caught: () => void) { this.flights.push({ at, from, to, caught, last: from(), yaw: 0, turns: 2 + (this.flights.length % 2) }); if (this.flights.length > 24) this.flights.shift(); }
  paint(view: M44Like, eye: readonly number[], t: number, hue: number, ink: RGBA, pixel: number) {
    if (!this.flights.length) return; const { gl, paints: p } = this; p.use(); gl.bindVertexArray(this.mesh); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform3f(p.at('sun'), 0.28, 0.82, 0.5); const c = main(hue); gl.uniform3f(p.at('body'), c[0], c[1], c[2]); gl.uniform3f(p.at('bright'), mix(c[0], 0.99, 0.82), mix(c[1], 0.99, 0.82), mix(c[2], 0.97, 0.82)); gl.uniform3f(p.at('deep'), c[0] * 0.42, c[1] * 0.42, c[2] * 0.42);
    for (const one of [...this.flights]) {
      const u = (t - one.at) / FLIES; if (u < 0) continue; if (u >= 1) { this.flights.splice(this.flights.indexOf(one), 1); one.caught(); continue; }
      // It is in the hand first, and small; it lands large, and the hand closes over it.
      const [a, b] = [one.from(), one.to()]; const far = Math.hypot(b[0] - a[0], b[2] - a[2]); const high = ARC + far * 0.12; const at: V3 = [mix(a[0], b[0], u), mix(a[1], b[1], u) + 4 * high * u * (1 - u), mix(a[2], b[2], u)]; one.last = at; const size = clamp(u / 0.12) ** 0.6 * (u > 0.94 ? 1 - (u - 0.94) / 0.075 : 1); const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
      gl.uniform4f(p.at('where'), at[0], at[1], at[2], Math.max(0.05, size)); gl.uniform2f(p.at('turn'), 0.5 - u * Math.PI * 2 * one.turns, yaw + 0.55); const line = pixel * 0.9 * Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]);
      gl.uniform1f(p.at('line'), 0); gl.uniform4f(p.at('pen'), 0, 0, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, this.count);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform1f(p.at('line'), Math.min(0.9, Math.max(0.16, line))); gl.uniform4f(p.at('pen'), ink[0], ink[1], ink[2], 1); gl.drawArrays(gl.TRIANGLES, 0, this.count); gl.disable(gl.CULL_FACE);
    }
  }
}
