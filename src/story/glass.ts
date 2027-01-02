/**
 * The edge of a lens. Where something goes by quickly its tips break the light,
 * as he once had it on his land: what is painted there is drawn out from the
 * middle, and its colours come apart. Nothing is painted twice for it: it takes
 * what is on the screen already, and leaves what is written beside it alone.
 */
import { program, show, WHOLE, type GL, type Program } from '../soon/gl.ts';

const OUT = `in vec2 at; out vec4 colour; uniform sampler2D uSeen; uniform vec4 uBox; uniform float uStrong;
void main() {
  vec2 uv = at * .5 + .5; float far = length(at) * uBox.x; vec2 q = abs(at) * uBox.x * vec2(uBox.z, 1.); float star = pow(q.x, .62) + pow(q.y, .62); float k = uStrong * smoothstep(.5, .95, far) * (1. - smoothstep(1., 1.07, far)) * (1. - smoothstep(1.06, 1.26, star)); if (k < .002) discard; vec3 sum = vec3(0.); vec3 all = vec3(0.);
  for (int i = 0; i < 9; i++) { float v = float(i) / 8.; vec3 w = vec3(smoothstep(.62, 0., v), 1. - abs(v - .5) * 1.6, smoothstep(.38, 1., v)) + .1; if (uBox.y > .5) w = w.bgr; sum += texture(uSeen, uv - at * .5 * k * (v - .42)).rgb * w; all += w; } colour = vec4(sum / all, 1.);
}`;
export class Glass {
  private readonly gl: GL; private readonly one: Program; private seen: WebGLTexture | null = null; private size = '';
  constructor(gl: GL) { this.gl = gl; this.one = program(gl, WHOLE, OUT); }
  /** On a dark ground what is warm goes outside, and on a light one what is cold: so the edge is warm on both. `x`, `y` is its middle and `far` how far its tips reach, in points of the screen from above, and `turned` how far it has turned; `high` is how many of them there are. */
  paint(x: number, y: number, far: number, strong: number, turned: number, dark: boolean, [wide, high]: readonly [number, number]) {
    const { gl, one } = this; if (strong < 0.01) return; if (x + far < 8 || x - far > wide - 8 || y + far < 8 || y - far > high - 8) return;
    // The paper grows in steps: what goes by changes its size all the time.
    const side = Math.ceil((far * 2) / 256) * 256; this.seen ??= gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.seen); const size = `${side}`; if (size !== this.size) { this.size = size; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, side, side, 0, gl.RGB, gl.UNSIGNED_BYTE, null); for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value); }
    const left = Math.round(x - side / 2); const low = Math.round(high - y - side / 2); const [sx, sy] = [Math.max(0, left), Math.max(0, low)]; gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, sx - left, sy - low, sx, sy, Math.min(wide, left + side) - sx, Math.min(high, low + side) - sy);
    one.use(); show(gl, 0, this.seen, one.at('uSeen')); gl.uniform1f(one.at('uStrong'), strong); gl.uniform4f(one.at('uBox'), side / 2 / far, Number(dark), 1 / Math.max(0.2, Math.cos(turned)), 0); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(left, low, side, side); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.viewport(0, 0, wide, high);
  }
}
