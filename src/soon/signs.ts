/**
 * The small things in the air: the signs that come up beside a head, no larger
 * than an eye, the sparkles that fly from under somebody's feet, and those that
 * rise from the gardens as sparks do. All of them are the brand's own drawings:
 * its signs as they are pressed, its heart of cubes, and its sparkle in the ten
 * colours of the ring.
 */
import type { SignKind } from './acts.ts';
import { form, numbers, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { RGBA } from './look.ts';
import { chance, clamp, noted, smooth, type V3 } from './math.ts';
import { away } from './plan.ts';
import { curve } from './time.ts';

/** Where the pictures lie: the signs in columns, the grounds in rows; and on the sheet of the sky the sparkle, and the same as a light. */
const COLUMNS = 11; const COLUMN: Record<Exclude<SignKind, 'sparkle' | 'stars'>, number> = { flower: 0, shut: 1, more: 2, key: 3, book: 4, clock: 5, bell: 6, eye: 7, word: 8, pencil: 9, heart: 10 };
const SPARK = [0, 0, 0.25, 1]; const STAR = [0.25, 0, 0.5, 1];
const V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aCut; layout(location=2) in vec4 aTint; layout(location=3) in vec4 aHow; uniform mat4 view; uniform vec3 right, up; out vec2 on; out vec4 tint; flat out vec2 how;
void main() { vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); on = mix(aCut.xy, aCut.zw, vec2(q.x, 1. - q.y)); q = (q * 2. - 1.) * aAt.w; float c = cos(aHow.x), s = sin(aHow.x); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c); tint = aTint; how = aHow.yz; gl_Position = view * vec4(aAt.xyz + right * q.x + up * q.y, 1.); }`;
/** `how`: which sheet it is on, and whether it only shines. */
const F = `in vec2 on; in vec4 tint; flat in vec2 how; out vec4 colour; uniform sampler2D signs, sky; uniform float shines; void main() { if (how.x < .5) { colour = texture(signs, on) * tint.a; return; } vec2 s = texture(sky, on).rg; float a = s.g * tint.a; colour = how.y > .5 ? vec4(tint.rgb * a, a * (1. - shines)) : vec4(tint.rgb * mix(.42, 1.1, s.r / max(s.g, .01)) * a, a); }`;

type Pop = { /** Beside whose head: this user's own is nothing. */ of: string; kind: SignKind; from: number; long: number; side: number; seed: number };
type Spark = { x: number; y: number; z: number; vx: number; vy: number; vz: number; from: number; long: number; size: number; which: number; /** It comes down on the ground there is. */ low: number };
const ROOM = 220; const SIZE = 16;
export class Signs {
  private readonly gl: GL; private readonly paintIt: Program; private readonly mesh: WebGLVertexArrayObject; private readonly list: WebGLBuffer; private readonly data = new Float32Array(ROOM * SIZE); private count = 0; private readonly signs: WebGLTexture; private readonly sky: WebGLTexture; private pops: Pop[] = []; private sparks: Spark[] = []; private readonly next = chance(909); private turn = 1; private small: readonly RGBA[] = []; /** How high the ground is at a place. */ over: (x: number, z: number) => number = () => 0;
  constructor(gl: GL, signs: WebGLTexture, sky: WebGLTexture) { this.gl = gl; this.signs = signs; this.sky = sky; this.paintIt = program(gl, V, F); this.list = numbers(gl, ROOM * SIZE * 4, true); this.mesh = form(gl, [[this.list, [0, 1, 2, 3].map((at) => ({ at, size: 4, step: SIZE * 4, from: at * 16, each: true }))]]); }
  get size() { return this.pops.length; }
  /** One comes up now. */
  pop(kind: SignKind, t: number, of = '') { this.turn = -this.turn; this.pops.push({ of, kind, from: t, long: kind === 'stars' ? 2.2 : kind === 'sparkle' ? 1.05 : kind === 'shut' ? 2.3 : 1.7, side: kind === 'sparkle' ? -1 : kind === 'heart' ? this.turn : 1, seed: this.next() * 100 }); if (this.pops.length > 14) this.pops.shift(); }
  /** Whoever they belonged to does something else. */
  hush(t: number, of = '') { for (const one of this.pops) if (one.of === of) one.long = Math.min(one.long, t - one.from + 0.18); }
  /** Sparkles fly from a place: how many, how fast, and in which of the colours. */
  burst(t: number, x: number, y: number, z: number, many: number, fast: number, up = 0.6, size = 1) { const low = Math.min(y, this.over(x, z) + 1); for (let i = 0; i < many; i++) { const a = (i / many) * Math.PI * 2 + this.next() * 0.9; const v = fast * (0.55 + this.next() * 0.6); this.sparks.push({ x, y, z, vx: Math.sin(a) * v, vy: fast * up * (0.5 + this.next()), vz: Math.cos(a) * v, from: t, long: 0.55 + this.next() * 0.5, size: size * (0.7 + this.next() * 0.9), which: Math.floor(this.next() * 10), low }); } while (this.sparks.length > 90) this.sparks.shift(); }
  private add(x: number, y: number, z: number, size: number, box: readonly number[], tint: readonly number[], turn: number, sheet: 0 | 1, light: 0 | 1) { if (this.count >= ROOM || size < 0.02) return; this.data.set([x, y, z, size, box[0], box[1], box[2], box[3], tint[0], tint[1], tint[2], tint[3], turn, sheet, light, 0], this.count * SIZE); this.count += 1; }
  private flush(view: M44Like, right: V3, up: V3, shines: number, deep: boolean) {
    if (!this.count) return; const { gl, paintIt: p } = this; p.use(); gl.bindVertexArray(this.mesh); gl.bindBuffer(gl.ARRAY_BUFFER, this.list); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * SIZE); show(gl, 0, this.signs, p.at('signs')); show(gl, 1, this.sky, p.at('sky')); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('right'), ...right); gl.uniform3f(p.at('up'), ...up); gl.uniform1f(p.at('shines'), shines); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); if (!deep) gl.disable(gl.DEPTH_TEST); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); this.count = 0;
  }
  /** What flies about in the world: the sparks of the beds, and those from under their feet. */
  drift(view: M44Like, right: V3, up: V3, t: number, dt: number, x: number, z: number, small: readonly RGBA[], shines: number, still: boolean, there: number, /** Further than this from there nothing small is seen. */ sees = 1e6) {
    this.small = small; const cell = 34; const [ci, cj] = [Math.floor(x / cell), Math.floor(z / cell)]; if (there > 0.01) for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const [a, b] = [ci + i, cj + j]; if (noted(a, b, 81) > 0.62) continue; const px = (a + noted(a, b, 82)) * cell; const pz = (b + noted(a, b, 83)) * cell; if (away(px, pz) > 8) continue; const long = 5 + noted(a, b, 84) * 6; const u = still ? 0.4 : (t / long + noted(a, b, 85)) % 1; const d = Math.hypot(px - x, pz - z); const w = noted(a, b, 86) * 40; const light = Math.sin(Math.PI * u) ** 0.8 * smooth(6.4 * cell, 4 * cell, d) * smooth(sees, sees * 0.65, d) * there; this.add(px + 5 * Math.sin(t * 0.7 + w), this.over(px, pz) + 12 + u * 40, pz + 5 * Math.cos(t * 0.6 + w), 1.5 + 1.3 * noted(a, b, 87), STAR, [...small[Math.floor(noted(a, b, 88) * 10)].slice(0, 3), light * 0.95], 0, 1, 1); }
    this.sparks = this.sparks.filter((one) => t - one.from < one.long); for (const one of this.sparks) { const u = clamp((t - one.from) / one.long); one.vy -= 46 * dt; const drag = Math.exp(-2.6 * dt); one.vx *= drag; one.vz *= drag; one.x += one.vx * dt; one.y = Math.max(one.low, one.y + one.vy * dt); one.z += one.vz * dt; if (Math.hypot(one.x - x, one.z - z) > sees) continue; const size = one.size * 1.9 * curve('b', clamp(u / 0.2)) * (1 - smooth(0.55, 1, u)); this.add(one.x, one.y, one.z, size, SPARK, small[one.which % small.length], (one.which - 5) * 0.1 + u * 1.2, 1, 0); }
    this.flush(view, right, up, shines, true);
  }
  /** The signs beside a head. `head` is the middle over it, `wide` how far beside it there is room, and `row` which of the grounds they are seen on. */
  paint(view: M44Like, right: V3, up: V3, t: number, head: V3, wide: number, row: 0 | 1 | 2, big: number, of = '') {
    this.pops = this.pops.filter((one) => t - one.from < one.long); const own = this.pops.filter((one) => one.of === of); if (!own.length) return; const at = (r: number, u: number): V3 => [head[0] + right[0] * r + up[0] * u, head[1] + right[1] * r + up[1] * u, head[2] + right[2] * r + up[2] * u];
    for (const { kind, from, long, side, seed } of own) {
      const u = t - from; const size = curve('bb', clamp(u / 0.34)) * (1 - curve('i', clamp((u - long + 0.2) / 0.2)));
      if (kind === 'stars') { for (let i = 0; i < 6; i++) { const a = t * 4.4 + (i / 6) * Math.PI * 2; const near = Math.cos(a); const p = at(Math.sin(a) * (wide + 1), 2.4 + near * -2.2 + Math.sin(t * 7 + i) * 0.4); this.add(...p, (1.35 + 0.45 * near) * size * big, SPARK, this.small[(i * 3) % 10] ?? [1, 1, 1, 1], Math.sin(t * 3 + i) * 0.3, 1, 0); } continue; }
      if (kind === 'sparkle') { [[0, 0, 2.1], [3.5, 2.3, 1.4], [1.1, 4.6, 1.0]].forEach(([r, h, s], i) => { const late = curve('bb', clamp((u - i * 0.07) / 0.3)) * (1 - curve('i', clamp((u - long + 0.24 - i * 0.03) / 0.2))); const p = at(side * (wide * 0.92 + r * big) , -2 + h * big + u * 1.6); this.add(...p, s * late * big, SPARK, this.small[[8, 0, 5][i]] ?? [1, 1, 1, 1], Math.sin(t * 5 + i + seed) * 0.16, 1, 0); }); continue; }
      const p = at(side * (wide + 2.6 * big) + Math.sin(t * 1.9 + seed) * 0.35, 0.8 + 2.1 * curve('o', clamp(u / long)) + Math.sin(t * 2.6 + seed) * 0.3); const ring = kind === 'bell' ? Math.sin(u * 34) * 0.34 * Math.exp(-u * 2.6) : kind === 'word' ? Math.sin(u * 17) * 0.09 : Math.sin(t * 2.2 + seed) * 0.09; const column = COLUMN[kind]; const beat = kind === 'heart' ? 1 + 0.09 * Math.abs(Math.sin(u * 7)) : 1; const box = [column / COLUMNS, row / 3, (column + 1) / COLUMNS, (row + 1) / 3]; this.add(...p, 3.5 * size * beat * big, box, [1, 1, 1, 1], ring, 0, 0);
    }
    this.flush(view, right, up, 0, false);
  }
}
