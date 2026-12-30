/**
 * What hangs over the ground and sees it: stones of the ring that have come
 * near, pieces of the star, and the threads of light between whoever sees and
 * what is seen. They are cut out of the same drawings as those in the sky, and
 * a thread is one of the lines that join the stones up there to the star.
 */
import type { Blocks, Made } from './blocks.ts';
import { form, numbers, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { Lamp, Shown, Slab } from './land.ts';
import { LAMPS, LIGHT, shine, type Light } from './light.ts';
import type { Sky as Colours } from './look.ts';
import { clamp, dot, noted, smooth, sub, type V3 } from './math.ts';
import { CELL } from './plan.ts';
import { CUTS, type Sky } from './sky.ts';
import { coverOf, LONG, rock, slab } from './stones.ts';

const V = `layout(location=0) in vec3 aPlace; layout(location=1) in vec2 aOn; uniform mat4 view; uniform vec3 at_, side, high, deep; out vec2 on; out vec3 place, at; void main() { on = aOn; place = aPlace; at = at_ + side * aPlace.x + high * aPlace.y + deep * aPlace.z; gl_Position = view * vec4(at, 1.); }`;
const F = `in vec2 on; in vec3 place, at; out vec4 colour; uniform vec3 eye; uniform sampler2D art; uniform vec4 cut, stone[2], grade[3], glow; uniform float star;
${LIGHT}
void main() {
  // Its sides are flat. The drawing lies on whichever looks to the front or to the back, and goes round on the others.
  vec3 own = normalize(cross(dFdx(place), dFdy(place))), n = normalize(cross(dFdx(at), dFdy(at))), way = at - eye, v = -normalize(way); if (dot(n, v) < 0.) n = -n; float lit = dot(n, normalize(vec3(moon.x, .9, moon.z))); vec3 c;
  if (star > .5) { vec4 s = texture(art, on); float l = s.r / max(s.a, .4), k = clamp(.5 + .42 * (place.x * .8 - place.y * .45), 0., 1.); vec3 mid = mix(grade[0].rgb, grade[1].rgb, .5), paper = k < .5 ? mix(grade[0].rgb, mid, k * 2.) : mix(mid, grade[1].rgb, k * 2. - 1.); c = mix(mix(stone[0].rgb, grade[2].rgb, .3), paper, smoothstep(.04, .92, l)) * mix(.8, 1.12, .5 + .5 * lit); }
  else { float flat_ = smoothstep(.30, .62, abs(own.z)); vec2 g = vec2(place.z + .35 * place.x, place.y + .2 * place.z) * .27 + .5; vec4 a = texture(art, on), b = texture(art, mix(cut.xy, cut.zw, clamp(g, .18, .82))); float drawn = mix(b.r / max(b.a, .5), a.r / max(a.a, .5), flat_);
    // What hangs near is of the large slab he drew, with its cracks.
    vec2 f = (abs(own.z) > .55 ? place.xy : abs(own.x) > abs(own.y) ? place.zy : place.xz) * .62 + vec2(.31, .17); f = abs(fract(f) * 2. - 1.); vec4 slab = texture(art, vec2(.128, .140) + f * vec2(.345, .150)); drawn = drawn * .34 + slab.r / max(slab.a, .5) * .62; float k = mix(.22, 1.32, clamp(.34 + .20 * n.y + .42 * lit, 0., 1.)); c = mix(stone[0].rgb, stone[1].rgb, clamp(drawn * k, 0., 1.)); c += glow.rgb * glow.a * .30 * pow(1. - max(dot(n, v), 0.), 3.); }
  colour = vec4(aired(lamped(c, at, n), way), 1.);
}`;
const LINE_V = `layout(location=0) in vec4 aFrom; layout(location=1) in vec4 aTo; uniform mat4 view; uniform vec2 screen; out float along, side_, far_; flat out vec2 how;
void main() { vec4 p = view * vec4(aFrom.xyz, 1.), q = view * vec4(aTo.xyz, 1.); along = float(gl_VertexID / 2); side_ = float(gl_VertexID % 2) * 2. - 1.; how = vec2(aFrom.w, distance(aFrom.xyz, aTo.xyz)); /* What is behind the eye begins where one sees it. */ float near = 2.; if (p.w < near && q.w < near) { gl_Position = vec4(2., 2., 2., 1.); return; } float a = 0., b = 1.; if (p.w < near) { a = (near - p.w) / (q.w - p.w); p = mix(p, q, a); } else if (q.w < near) { b = (near - p.w) / (q.w - p.w); q = mix(p, q, b); } along = mix(a, b, along);
  vec4 o = gl_VertexID / 2 > 0 ? q : p; vec2 way = normalize((q.xy / q.w - p.xy / p.w) * screen + vec2(1e-5, 0.)); vec2 out_ = vec2(-way.y, way.x) / screen * max(2.2, 1.1 * screen.y / o.w); far_ = o.w; gl_Position = vec4(o.xy + out_ * side_ * o.w, o.zw); }`;
const LINE_F = `in float along, side_, far_; flat in vec2 how; out vec4 colour; uniform vec4 tint; uniform float t; void main() { float goes = along * how.y; float beat = pow(.5 + .5 * sin(goes * .09 - t * 3.1), 10.); float a = tint.a * how.x * (.34 + .66 * beat) * (1. - side_ * side_) * smoothstep(0., 7., goes) * mix(1., .35, smoothstep(700., 2400., far_)); if (a < .004) discard; colour = vec4(tint.rgb * a, a); }`;
/** Which of the drawings each of them is, so that no two that stand together are the same. */
const OF = [0, 1, 5, 6]; type Body = { form: WebGLVertexArrayObject; corners: number };
/** The lights that count for a picture: the nearest of them, in the brand's four colours. */
export function lampsOf(all: readonly Lamp[], [x, , z]: V3, kinds: readonly number[]): [Float32Array, Float32Array] { const out: [Float32Array, Float32Array] = [new Float32Array(LAMPS * 4), new Float32Array(LAMPS * 4)]; const far = ({ at, round, there }: Lamp) => Math.hypot(at[0] - x, at[2] - z) - round * (1 + there); [...all].filter((one) => one.there > 0.01).sort((a, b) => far(a) - far(b)).slice(0, LAMPS).forEach((one, i) => { out[0].set([...one.at, one.round], i * 4); const k = one.kind * 12; out[1].set([kinds[k], kinds[k + 1], kinds[k + 2], one.there], i * 4); }); return out; }
/** How large something is that hangs in the air, while somebody is watched from `eye`: it draws itself in before it comes between, and nobody ever looks at the inside of it. */
function lets(at: V3, size: number, eye: V3, who: V3): number { const way = sub(who, eye); const off = sub(at, eye); const u = dot(off, way) / (dot(way, way) || 1); if (u > 1) return size; const k = clamp(u); return size * smooth(size * 1.15, size * 1.6 + 8, Math.hypot(off[0] - way[0] * k, off[1] - way[1] * k, off[2] - way[2] * k)); }

/** How thick a card is, of a cube. */ const THIN = 0.07;
export class Witness {
  private readonly gl: GL; private readonly art: Sky['art']; private readonly stone: Program; private readonly line: Program; private readonly bodies: Body[]; private readonly star: Body; private readonly lines: WebGLVertexArrayObject; private readonly told: WebGLBuffer; private room = 0;
  constructor(gl: GL, art: Sky['art'], star: TexImageSource, stones: TexImageSource) {
    this.gl = gl; this.art = art; this.stone = program(gl, V, F); this.line = program(gl, LINE_V, LINE_F); const body = ({ data, order }: ReturnType<typeof slab>): Body => ({ corners: order.length, form: form(gl, [[numbers(gl, data), [{ at: 0, size: 3, step: LONG * 4 }, { at: 1, size: 2, step: LONG * 4, from: 12 }]]], order) }); const cover = coverOf(stones as ImageBitmap, 2); this.bodies = OF.map((cut) => body(rock(cover, CUTS[cut], cut + 60, true))); this.star = body(slab(coverOf(star as ImageBitmap, 2)));
    this.told = numbers(gl, 64, true); this.lines = form(gl, [[this.told, [0, 1].map((at) => ({ at, size: 4, step: 32, from: at * 16, each: true }))]]);
  }
  /** Cubes that have left the ground go to where all of them are painted. Those that would come between somebody and whoever watches them draw themselves in, and let them be seen. */
  static give(blocks: Blocks, { loose }: Shown, hanging: readonly Slab[], sees: (x: number, y: number, z: number, r: number) => boolean, eye: V3, who: V3, /** How far what hangs over a cube is open, because somebody came down on it. */ above: (c: number, r: number) => number = () => 0) {
    for (const { at: [x, y, z], size: whole, axis, turn, kind, open: opens, glow, made } of loose) { const open = made === 2 && opens < 0.1 ? Math.max(opens, above(Math.floor(x / CELL), Math.floor(z / CELL))) : opens; if (whole < 0.1 || !sees(x, y, z, whole)) continue; const size = lets([x, y, z], whole, eye, who); if (size < 0.1) continue; const s = Math.sin(turn / 2); const k = size / CELL; blocks.put(x, y, z, [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(turn / 2)], made ?? 0, open, kind, glow, noted(Math.round(axis[0] * 1e3), Math.round(axis[2] * 1e3), 7), k, made === 2 ? THIN : k, k); }
    for (const one of hanging) { if (one.own) continue; const { c, r, low, high } = one; const [x, z] = [(c + 0.5) * CELL, (r + 0.5) * CELL]; if (!sees(x, low, z, CELL)) continue; const thick = Math.round((high - low) / CELL); const made: Made = thick < 2 ? 0 : 1; const dice = noted(c, r, 71); blocks.put(x, low + CELL / 2, z, [0, 0, 0, 1], made, made ? 0 : above(c, r), Math.floor(dice * 4), 0, dice); }
  }
  /** The stones, as whole as any ground. */
  paint(view: M44Like, eye: V3, light: Light, sky: Colours, { stones }: Shown, sees: (x: number, y: number, z: number, r: number) => boolean, who: V3) {
    if (!stones.length) return; const { gl, stone: p, art } = this; p.use(); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform4fv(p.at('stone'), sky.stone.flat()); gl.uniform4fv(p.at('grade'), sky.moon.flat()); gl.uniform4fv(p.at('glow'), sky.glow); shine(gl, p, light);
    for (const { at, size: whole, yaw, tip, cut } of stones) { if (whole < 0.3 || !sees(...at, whole)) continue; const size = lets(at, whole, eye, who); if (size < 0.3) continue; const body = cut < 0 ? this.star : this.bodies[cut % OF.length]; const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(tip), Math.cos(tip)]; gl.bindVertexArray(body.form); show(gl, 0, cut < 0 ? art.star : art.stones, p.at('art')); const [x, y, w, h] = CUTS[OF[Math.max(0, cut) % OF.length]]; gl.uniform4f(p.at('cut'), x / 1024, y / 1024, (x + w) / 1024, (y + h) / 1024); gl.uniform1f(p.at('star'), cut < 0 ? 1 : 0); gl.uniform3f(p.at('at_'), ...at); gl.uniform3f(p.at('side'), cy * size, 0, -sy * size); gl.uniform3f(p.at('high'), -sy * sp * size, cp * size, -cy * sp * size); gl.uniform3f(p.at('deep'), sy * cp * size, sp * size, cy * cp * size); gl.drawElements(gl.TRIANGLES, body.corners, gl.UNSIGNED_SHORT, 0); }
  }
  /** And the threads, over everything that is there. */
  join(view: M44Like, sky: Colours, { threads }: Shown, screen: readonly [number, number], t: number) {
    const list = threads.filter((one) => one.there > 0.01); if (!list.length) return; const { gl, line: p } = this; const data = new Float32Array(list.flatMap(({ from, to, there }) => [...from, there, ...to, 0])); gl.bindBuffer(gl.ARRAY_BUFFER, this.told); if (data.byteLength > this.room) { this.room = data.byteLength * 2; gl.bufferData(gl.ARRAY_BUFFER, this.room, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    p.use(); gl.bindVertexArray(this.lines); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform2f(p.at('screen'), screen[0], screen[1]); const [r, g, b] = sky.small[0]; gl.uniform4f(p.at('tint'), r, g, b, 0.95); gl.uniform1f(p.at('t'), t); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length); gl.depthMask(true); gl.disable(gl.BLEND);
  }
}
