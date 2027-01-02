/**
 * The line on which the two screens met. When the world has closed it goes out
 * from there to both sides, as the fold between what was above and what was
 * below, and on it stands the name. It is as fine as the lines of the cubes.
 */
import { program, type GL, type Program } from '../soon/gl.ts';

const IN = `uniform vec4 uBox; uniform vec2 uWide; out vec2 at; void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); at = c; gl_Position = vec4(mix(uBox.xy, uBox.zw, c) / uWide * 2. - 1., 0., 1.); gl_Position.y *= -1.; }`;
const OUT = `in vec2 at; out vec4 colour; uniform vec4 uLit; uniform vec4 uHow; void main() { float x = abs(at.x * 2. - 1.); float tip = smoothstep(uHow.x, max(0., uHow.x - .1), x); float glow = exp(-pow((x - uHow.x + .03) / .035, 2.)) * uHow.z; float a = uLit.a * tip * (1. - smoothstep(.25, 1., x) * .8) * uHow.y + glow * tip; colour = vec4(uLit.rgb * a, a); }`;
export class Seam {
  private readonly gl: GL; private readonly one: Program;
  constructor(gl: GL) { this.gl = gl; this.one = program(gl, IN, OUT); }
  /** `reach` is how far it has gone from the middle to the edges, `there` how much of it is seen and `glows` how bright its tips are. */
  paint(y: number, reach: number, there: number, glows: number, lit: Float32Array, [wide, high]: readonly [number, number], fine: number) {
    if (reach <= 0 || there <= 0) return; const { gl, one } = this; const thick = Math.max(1, Math.round(fine)); const top = Math.round(y - thick / 2); one.use(); gl.uniform4f(one.at('uBox'), 0, top, wide, top + thick); gl.uniform2f(one.at('uWide'), wide, high); gl.uniform4fv(one.at('uLit'), lit); gl.uniform4f(one.at('uHow'), reach, there, glows, 0); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
