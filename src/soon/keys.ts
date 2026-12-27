/** The keys that are pressed to walk lie on the floor as cubes, until somebody has found out how it goes. The letters are the capitals of the brand's own font: its small h, i, f and p are not known at a glance. */
import { CELL } from './floor.ts';
import { form, numbers, picture, program, show, type GL, type M44Like, type Program } from './gl.ts';
import type { Floor, RGBA } from './look.ts';
import { ease } from './math.ts';

/** Where each lies, in cubes from the middle: to the left as one looks at it, ahead, and how wide and deep. */
const LIE: readonly (readonly [code: string, text: string, left: number, ahead: number, wide: number, deep: number])[] = [['up', 'W', 8, 5, 2, 2], ['left', 'A', 10, 3, 2, 2], ['down', 'S', 8, 3, 2, 2], ['right', 'D', 6, 3, 2, 2], ['run', 'SHIFT', -6, 5, 5, 2], ['leap', 'SPACE', -6, 3, 5, 2]];
/** How far behind the middle the eye stands that reads them, and how high. */
const EYE = 145; const HIGH = 62;
/** Letters that lie on the ground are written long, as they are on a road: seen from where one stands they then look as they should. */
const LONG = 1.75;
const V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aCut; layout(location=2) in vec2 aHow; uniform mat4 view; out vec2 on; out vec2 p; out vec2 size; out vec2 how; void main() { vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); p = q; size = aAt.zw; how = aHow; on = mix(aCut.xy, aCut.zw, vec2(q.x, 1. - q.y)); gl_Position = view * vec4(aAt.x - q.x * aAt.z, .02, aAt.y + q.y * aAt.w, 1.); gl_Position.z -= .0003 * gl_Position.w; }`;
const F = `in vec2 on; in vec2 p; in vec2 size; in vec2 how; out vec4 colour; uniform sampler2D art; uniform vec4 fill, ink; void main() {
  vec2 d = min(p, 1. - p) * size; float edge = min(d.x, d.y); float w = fwidth(edge); float in_ = smoothstep(.34 - w, .34 + w, edge); float a = texture(art, on).a; vec4 c = vec4(fill.rgb, in_ * mix(.16, .9, how.y)); c = mix(c, vec4(mix(ink.rgb, fill.rgb * .25, how.y), 1.), a * in_); colour = vec4(c.rgb, c.a * how.x); }`;
export class Keys {
  private readonly gl: GL; private readonly paintIt: Program; private readonly mesh: WebGLVertexArrayObject; private readonly list: WebGLBuffer; private readonly art: WebGLTexture; private readonly data = new Float32Array(LIE.length * 10); private there = 0; /** Whether they should lie there. */ shown = false; private readonly pressed = new Float32Array(LIE.length); readonly at: readonly [number, number];
  constructor(gl: GL, x: number, z: number) {
    this.gl = gl; this.at = [x, z]; this.paintIt = program(gl, V, F); const paper = document.createElement('canvas'); paper.width = 1024; paper.height = 512; const pen = paper.getContext('2d'); if (!pen) throw new Error('No canvas.'); pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'alphabetic';
    LIE.forEach(([, text, left, ahead, wide, deep], i) => { const [u, v] = [(i % 3) * 341 + 170, Math.floor(i / 3) * 256 + 128]; const one = 48; const room = [wide * one, deep * one]; pen.font = `${text.length > 1 ? 46 : 56}px Budlum`; pen.setTransform(1, 0, 0, LONG, u, v); pen.fillText(text, 0, text.length > 1 ? 16 : 20); this.data.set([x + left * CELL, z + ahead * CELL, wide * CELL, deep * CELL, (u - room[0] / 2) / 1024, (v - room[1] / 2) / 512, (u + room[0] / 2) / 1024, (v + room[1] / 2) / 512, 0, 0], i * 10); });
    this.art = picture(gl, paper, { fine: true }); this.list = numbers(gl, this.data, true); this.mesh = form(gl, [[this.list, [{ at: 0, size: 4, step: 40, each: true }, { at: 1, size: 4, step: 40, from: 16, each: true }, { at: 2, size: 2, step: 40, from: 32, each: true }]]]);
  }
  /** Whether somebody who stands there would hide a key from whoever looks over the shoulder of the one in the middle: seen from there a place lies before all that is behind it. */
  readonly covers = (x: number, z: number, s = 0.08): boolean => {
    const [dx, dz] = [x - this.at[0], z - this.at[1]]; if (dz < 12 - EYE || dz > 50) return false; const k = (dz + EYE) / (32 + EYE);
    // The taller somebody is, the more of the floor behind them is hidden. Who stands before the one in the middle bows aside, and hides a key then.
    const top = 420 * s; if (top < HIGH - 1 && ((dz + EYE) * HIGH) / (HIGH - top) - EYE < 3 * CELL) return false; if (dz < -8 && dx > -11 * CELL * k && dx < 10 * CELL * k) return true;
    return LIE.some(([, , left, ahead, wide]) => { const to = left * CELL + 4; const from = (left - wide) * CELL - 4; return dz < (ahead + 2) * CELL + 5 && dx > from * k - 6 && dx < to * k + 6; });
  };
  step(dt: number, held: ReadonlySet<string>) { this.there += ((this.shown ? 1 : 0) - this.there) * ease(this.shown ? 5 : 3.2, dt); LIE.forEach(([code], i) => { this.pressed[i] += ((held.has(code) ? 1 : 0) - this.pressed[i]) * ease(18, dt); this.data[i * 10 + 8] = this.there; this.data[i * 10 + 9] = this.pressed[i]; }); }
  paint(view: M44Like, colours: Floor, ink: RGBA) { if (this.there < 0.01) return; const { gl, paintIt: p } = this; p.use(); gl.bindVertexArray(this.mesh); gl.bindBuffer(gl.ARRAY_BUFFER, this.list); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data); show(gl, 0, this.art, p.at('art')); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform4fv(p.at('fill'), colours.open); gl.uniform4fv(p.at('ink'), ink); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, LIE.length); gl.depthMask(true); gl.disable(gl.BLEND); }
}
