/**
 * The cards they hold, throw, and play tricks with. Each is one of the brand's
 * own cubes, cut out: its four petals, open or shut, or the cube in flower with
 * eight petals or sixteen. A card has a thickness and an edge, and it is sharp:
 * thrown, it turns round itself like a star that is thrown, flies in a bow, and
 * stays where it hits, in the floor, in a wall, or in the cover of a book.
 */
import { FLOWER } from './cubes.ts';
import { form, numbers, program, show, type GL, type M44Like, type Program } from './gl.ts';
import { add, clamp, cross, mix, smooth, sub, times, unit, type M34, type V3 } from './math.ts';

/** How wide one is, in the measure of the figures, and how thick. */
export const WIDE = 5; const THICK = 0.17;
/** How long one stays where it is stuck. */
export const STAYS = 30;
/** What is on the how manieth card: which of the four colours of the brand, and how it is drawn there. */
export const faceOf = (n: number): readonly [kind: number, drawn: number] => { const i = ((n % 12) + 12) % 12; return [[0, 1, 3, 0, 2, 1, 3, 0, 1, 2, 3, 0][i], [0, 2, 1, 3, 0, 1, 2, 1, 3, 2, 3, 0][i]]; };

const V = `layout(location=0) in vec3 aAt; layout(location=1) in vec3 aWay; layout(location=2) in vec4 aX; layout(location=3) in vec4 aY; layout(location=4) in vec4 aZ; layout(location=5) in vec4 aHow; uniform mat4 view; out vec3 at, way; out vec2 on; flat out vec4 how; out float side;
void main() { vec3 p = aAt * vec3(aHow.zz, 1.); vec4 q = vec4(p, 1.); at = vec3(dot(aX, q), dot(aY, q), dot(aZ, q)); way = vec3(dot(aX.xyz, aWay), dot(aY.xyz, aWay), dot(aZ.xyz, aWay)); on = aAt.xy / ${WIDE.toFixed(2)} + .5; side = abs(aWay.z); how = aHow; gl_Position = view * vec4(at, 1.); }`;
const F = `in vec3 at, way; in vec2 on; in float side; flat in vec4 how; out vec4 colour; uniform vec3 eye, sun; uniform vec4 fog, rim; uniform float far; uniform sampler2D lines;
${FLOWER}
void main() {
  vec3 n = normalize(way), v = normalize(eye - at); if (dot(n, v) < 0.) n = -n; int k = int(how.x) * 3; vec3 full = kinds[k].rgb, foot = kinds[k + 1].rgb, ink = kinds[k + 2].rgb; vec2 u = clamp(on, .001, .999), dx = dFdx(on), dy = dFdy(on); vec3 c = foot;
  if (side > .5) { vec3 s = textureGrad(petals, u, dx, dy).rgb; if (how.y < .5) { c = mix(foot * .62, full * mix(.86, 1.04, s.r), s.g); c = mix(c, ink, s.b); } else if (how.y < 1.5) { c = mix(full, ink, max(s.b, 0.) * .9); } else { c = foot * .82; flower(c, (u - .5) * mix(1.04, 1.2, step(2.5, how.y)), 1., step(2.5, how.y), full, foot, ink, 1., dx, dy); } vec2 e = min(u, 1. - u); float w = max(fwidth(on.x), fwidth(on.y)); c = mix(c, ink, 1. - smoothstep(.022, .022 + w * 1.5, min(e.x, e.y))); }
  else c = mix(full, vec3(1.), .25);
  float lit = .5 + .5 * dot(n, sun); vec3 h = normalize(sun + v); c *= mix(.66, 1.08, lit); c += vec3(.95, 1., .92) * pow(max(dot(n, h), 0.), 40.) * .5; c = mix(c, rim.rgb, rim.a * .5 * pow(1. - abs(dot(n, v)), 3.)); c = mix(c, fog.rgb, fog.a * (1. - exp(-pow(distance(at, eye) / far, 2.)))); colour = vec4(c * how.w, how.w); }`;
/** Its two faces and what is between them. */
function body(): Float32Array { const [w, h] = [WIDE / 2, THICK / 2]; const out: number[] = []; const quad = (a: V3, b: V3, c: V3, d: V3, n: V3) => { for (const p of [a, b, c, b, d, c]) out.push(...p, ...n); }; for (const s of [1, -1]) quad([-w, -w, h * s], [w, -w, h * s], [-w, w, h * s], [w, w, h * s], [0, 0, s]); for (const s of [1, -1]) { quad([w * s, -w, -h], [w * s, w, -h], [w * s, -w, h], [w * s, w, h], [s, 0, 0]); quad([-w, w * s, -h], [w, w * s, -h], [-w, w * s, h], [w, w * s, h], [0, s, 0]); } return new Float32Array(out); }

const ROOM = 360; const SIZE = 16;
export type Lit = { sun: V3; fog: readonly number[]; far: number; rim: readonly number[] };
export class Cards {
  private readonly gl: GL; private readonly paints: Program; private readonly mesh: WebGLVertexArrayObject; private readonly count: number; private readonly list: WebGLBuffer; private readonly petals: WebGLTexture; private readonly lines: WebGLTexture; private readonly data = new Float32Array(ROOM * SIZE); private readonly thin = new Float32Array(ROOM * SIZE); private n = 0; private m = 0;
  constructor(gl: GL, petals: WebGLTexture, lines: WebGLTexture) { this.gl = gl; this.petals = petals; this.lines = lines; const data = body(); this.count = data.length / 6; this.paints = program(gl, V, F); this.list = numbers(gl, ROOM * SIZE * 4, true); this.mesh = form(gl, [[numbers(gl, data), [{ at: 0, size: 3, step: 24 }, { at: 1, size: 3, step: 24, from: 12 }]], [this.list, [2, 3, 4, 5].map((at, i) => ({ at, size: 4, step: SIZE * 4, from: i * 16, each: true }))]]); }
  begin() { this.n = 0; this.m = 0; }
  /** One lies there as `m` says. `there` is how much of it is seen: what is left behind in the air is thin. */
  add(m: M34, n: number, size = 1, there = 1) { const thin = there < 0.99; const [to, at] = thin ? [this.thin, this.m] : [this.data, this.n]; if (at >= ROOM || size < 0.02) return; const [kind, drawn] = faceOf(n); to.set(m, at * SIZE); to.set([kind, drawn, size, there], at * SIZE + 12); if (thin) this.m += 1; else this.n += 1; }
  get many() { return this.n + this.m; }
  paint(view: M44Like, eye: V3, kinds: readonly number[], { sun, fog, far, rim }: Lit) {
    if (!this.many) return; const { gl, paints: p } = this; p.use(); gl.bindVertexArray(this.mesh); gl.bindBuffer(gl.ARRAY_BUFFER, this.list); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform3f(p.at('sun'), ...sun); gl.uniform4fv(p.at('kinds'), kinds as number[]); gl.uniform4fv(p.at('fog'), fog as number[]); gl.uniform1f(p.at('far'), far); gl.uniform4fv(p.at('rim'), rim as number[]); show(gl, 0, this.petals, p.at('petals')); show(gl, 1, this.lines, p.at('lines'));
    if (this.n) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * SIZE); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.count, this.n); }
    if (this.m) { gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.thin, 0, this.m * SIZE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.count, this.m); gl.depthMask(true); gl.disable(gl.BLEND); }
  }
}

/** A card whose middle is there, with its own directions to the side and up. */
export function laid(at: V3, side: V3, up: V3): M34 { const n = cross(side, up); return new Float32Array([side[0], up[0], n[0], at[0], side[1], up[1], n[1], at[1], side[2], up[2], n[2], at[2]]); }
/** The same, turned in its own plane. */
export function turned(at: V3, side: V3, up: V3, a: number): M34 { const [c, s] = [Math.cos(a), Math.sin(a)]; return laid(at, add(times(side, c), times(up, s)), add(times(up, c), times(side, -s))); }

/** How fast one flies, and how far its way bends for each step of it. */
const FAST = 235; const BENDS = 0.34; const SPINS = 25; const MOST = 500;
export type Flight = { /** Whose it is, and the how manieth thing that somebody did. */ of: string; n: number; face: number; from: V3; at: V3; bend: number; t: number; long: number; /** Where it was a moment ago. */ was: V3; /** Where it is stuck, and since when; how it lies there; and in the ground how high that was: it goes up and down with its cube. */ stuck: { t: number; m: M34; on: number | null } | null; /** It is over: somebody has it. */ gone: boolean };
/** Where one is after a part of its way. Beyond the place it was meant for it flies on, and falls. */
export function along({ from, at, bend }: Pick<Flight, 'from' | 'at' | 'bend'>, u: number): V3 {
  const way = sub(at, from); const far = Math.hypot(way[0], way[2]) || 1; const side: V3 = [-way[2] / far, 0, way[0] / far]; const mid = add(add(from, times(way, 0.5)), [side[0] * bend * far * BENDS * 2, 5 + far * 0.07, side[2] * bend * far * BENDS * 2]);
  if (u <= 1) { const v = 1 - u; return [0, 1, 2].map((k) => v * v * from[k] + 2 * u * v * mid[k] + u * u * at[k]) as unknown as V3; }
  const over = u - 1; const goes = times(sub(at, mid), 2 * over); const fall = 95 * over * over * (far / FAST) ** 0.5; return [at[0] + goes[0], at[1] + goes[1] - fall, at[2] + goes[2]];
}
export const flight = (of: string, n: number, from: V3, at: V3, bend: number, t: number): Flight => ({ of, n, face: n + of.length * 5, from, at, bend, t, long: clamp(Math.hypot(at[0] - from[0], at[1] - from[1], at[2] - from[2]) / FAST, 0.2, 1.5), was: from, stuck: null, gone: false });
/** How one lies in the air: flat, leaning into its bow, and turning. */
function flying(one: Flight, t: number, u: number, p: V3): M34 { const ahead = unit(sub(along(one, u + 0.02), p)); const lean = 0.5 * one.bend; const side = unit(cross([0, 1, 0], ahead)); const tilted = unit(add(times(side, Math.cos(lean)), [0, Math.sin(lean), 0])); return turned(p, tilted, unit(cross(unit(cross(tilted, ahead)), tilted)), (t - one.t) * SPINS); }

/** What is in the air, and what is stuck somewhere. */
export class Throws {
  readonly list: Flight[] = []; /** How high the ground is at a place. */ ground: (x: number, z: number) => number = () => 0;
  get many() { return this.list.length; }
  clear() { this.list.length = 0; }
  add(one: Flight) { if (this.list.some((had) => had.of === one.of && had.n === one.n && Math.abs(had.t - one.t) < 6)) return; this.list.push(one); if (this.list.length > 90) this.list.shift(); }
  /** Everything goes on. `stops` says whether there is something at a place, and `meets` whether somebody is in the way from one place to another: then the card is theirs. */
  step(t: number, stops: (p: V3) => boolean, meets: (one: Flight, a: V3, b: V3) => boolean, lands: (p: V3) => void) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const one = this.list[i]; if (one.gone || (one.stuck && t - one.stuck.t > STAYS) || t - one.t > STAYS + 8) { this.list.splice(i, 1); continue; } if (one.stuck || t < one.t) continue; const u = (t - one.t) / one.long; const p = along(one, u); const far = Math.hypot(p[0] - one.was[0], p[1] - one.was[1], p[2] - one.was[2]); /* However late a picture comes, a card is looked at so often and not more: one that is further than that by then is nobody's. */ const steps = Math.max(1, Math.ceil(far / 3)); if (steps > MOST) { one.gone = true; continue; } let a = one.was;
      for (let k = 1; k <= steps; k++) { const b: V3 = [mix(one.was[0], p[0], k / steps), mix(one.was[1], p[1], k / steps), mix(one.was[2], p[2], k / steps)]; if (meets(one, a, b)) { one.gone = true; break; } const floor = this.ground(b[0], b[2]); if (b[1] <= floor + 0.4 || stops(b)) { /* From above it is stuck in the cube, and from the side in the wall that is there. */ const over = a[1] > floor - 0.6 && b[1] <= floor + 0.4; /* Its edge is in it, and the rest looks out. */ const ahead = unit(sub(b, a)); const side = unit(cross(ahead, Math.abs(ahead[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])); const at: V3 = over ? [b[0], floor + 1.3, b[2]] : add(b, times(ahead, 0.2)); const down = over ? unit([ahead[0] * 0.8, -1, ahead[2] * 0.8]) : ahead; one.stuck = { t, m: turned(at, unit(cross(side, down)), times(down, -1), 0.6 + one.n), on: over ? floor : null }; lands(b); break; } a = b; } one.was = p;
    }
  }
  give(cards: Cards, t: number) {
    for (const one of this.list) { if (one.gone || t < one.t) continue; if (one.stuck) { const { m, on } = one.stuck; if (on !== null) { const now = this.ground(m[3], m[11]); m[7] += now - on; one.stuck.on = now; } const left = one.stuck.t + STAYS - t; cards.add(m, one.face, smooth(0, 0.5, left)); continue; } const u = (t - one.t) / one.long; cards.add(flying(one, t, u, along(one, u)), one.face, smooth(0, 0.06, u + 0.03)); for (let k = 1; k <= 6; k++) { const back = u - k * 0.018 / one.long; if (back < 0) break; cards.add(flying(one, t - k * 0.018, back, along(one, back)), one.face, 1 - k * 0.07, 0.34 * (1 - k / 7)); } }
  }
}
