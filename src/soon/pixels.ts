/**
 * What Stella sees. Whatever is near her is as it is; whatever is far is nothing
 * but large points, and the further it is the larger they are. The world is
 * painted aside first, with how deep it is. Every point then takes the colour in
 * its own middle, or beside it where something near stands before that: so
 * nothing near runs out into it, and no colour is there that was not there
 * before. Where the small points begin and where they become larger is up to the
 * cubes of the floor, one by one: nobody sees a line.
 */
import { NOTED } from './cubes.ts';
import { FAR_SIGHT, pointOf } from './duel.ts';
import { form, program, show, WHOLE, whole, type GL, type M44Like, type Program } from './gl.ts';
import type { V3 } from './math.ts';
import { CELL } from './plan.ts';

/** From where each of the three sizes is there, how much later it may begin on some cubes, and how far away something has to be to lie under it. */
const SMALL = pointOf('green', FAR_SIGHT[0]); const SIZES = FAR_SIGHT.map((far) => pointOf('green', far) / SMALL); const [NEAR, MID, LARGE] = FAR_SIGHT; const FROM = [[NEAR, MID - NEAR, NEAR], [MID, 24, (NEAR + MID) / 2], [LARGE, 40, MID]] as const satisfies readonly V3[];
/** How far a place of the picture is from her. The sky is as far as anything can be. */
const FARS = `uniform sampler2D deep; uniform vec3 eye, ahead, across, upward, her; uniform vec2 lens, wide;
vec3 placeOf(ivec2 p, float d) { vec2 q = (vec2(p) + .5) / wide * 2. - 1.; return eye + (ahead + across * q.x + upward * q.y) * (lens.y / (d * 2. - 1. - lens.x)); }
float farOf(ivec2 p) { float d = texelFetch(deep, clamp(p, ivec2(0), ivec2(wide) - 1), 0).r; return d > .99999 ? 1e5 : distance(placeOf(p, d), her); }`;
const POINTS_F = `out vec4 colour; uniform sampler2D seen; uniform float size; uniform vec3 from;
${FARS}
${NOTED}
void main() {
  vec2 mid = (floor(gl_FragCoord.xy) + .5) * size; colour = vec4(0.);
  for (int i = 0; i < 9; i++) {
    vec2 aside = i == 0 ? vec2(0.) : i < 5 ? vec2(i % 2 == 1 ? -.24 : .24, i < 3 ? -.24 : .24) : vec2(i == 5 ? -.4 : i == 6 ? .4 : 0., i == 7 ? -.4 : i == 8 ? .4 : 0.); ivec2 p = clamp(ivec2(mid + aside * size), ivec2(0), ivec2(wide) - 1); float far = farOf(p); if (far < from.z) continue;
    // Beside something near its colour is in this one as well.
    if (min(min(farOf(p + ivec2(1, 0)), farOf(p - ivec2(1, 0))), min(farOf(p + ivec2(0, 1)), farOf(p - ivec2(0, 1)))) < from.z) continue;
    float late = far > 9e4 ? 0. : noted(ivec2(floor(placeOf(p, texelFetch(deep, p, 0).r).xz / ${CELL.toFixed(2)})), 91); colour = vec4(texelFetch(seen, p, 0).rgb, step(from.x + from.y * late, far)); return;
  }
}`;
const ALL_F = `out vec4 colour; uniform sampler2D seen, small, middle, large; uniform float size;
${FARS}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); float d = texelFetch(deep, p, 0).r; gl_FragDepth = d; colour = vec4(texelFetch(seen, p, 0).rgb, 1.); float far = farOf(p); if (far < ${NEAR.toFixed(1)}) return;
  // The edge of what is near stays as fine as it was painted.
  if (min(min(farOf(p + ivec2(1, 0)), farOf(p - ivec2(1, 0))), min(farOf(p + ivec2(0, 1)), farOf(p - ivec2(0, 1)))) < ${(NEAR - 4).toFixed(1)}) return;
  vec4 one = far < ${FROM[2][2].toFixed(1)} ? vec4(0.) : texelFetch(large, p / int(size * 4.), 0); if (one.a < .5 && far >= ${FROM[1][2].toFixed(1)}) one = texelFetch(middle, p / int(size * 2.), 0); if (one.a < .5) one = texelFetch(small, p / int(size), 0); if (one.a > .5) colour.rgb = one.rgb;
}`;

/** Where one looks from, and where to. */
type Seen = { view: M44Like; eye: V3; across: V3; upward: V3; ahead: V3 };
export class Pixels {
  private readonly gl: GL; private readonly points: Program; private readonly all: Program; private readonly none: WebGLVertexArrayObject; private ready = false; private width = 0; private height = 0; private size = 1; private made: (() => void)[] = [];
  private aside: WebGLFramebuffer | null = null; private plain: WebGLFramebuffer | null = null; private seen: WebGLTexture | null = null; private deep: WebGLTexture | null = null; private levels: { sheet: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number }[] = [];
  constructor(gl: GL) { this.gl = gl; this.points = program(gl, WHOLE, POINTS_F); this.all = program(gl, WHOLE, ALL_F); this.none = form(gl, []); void whole(gl).then(() => { this.ready = true; }); }
  /** A picture that is as it is, or how deep it is. */
  private sheet(width: number, height: number, deep = false): WebGLTexture { const { gl } = this; const T = gl.TEXTURE_2D; const one = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T, one); gl.texStorage2D(T, 1, deep ? gl.DEPTH_COMPONENT24 : gl.RGBA8, width, height); for (const [what, how] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(T, what, how); this.made.push(() => gl.deleteTexture(one)); return one; }
  private frame(): WebGLFramebuffer { const { gl } = this; const one = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, one); this.made.push(() => gl.deleteFramebuffer(one)); return one; }
  /** Paper of the right size: one with smooth edges to paint on, and one to look at afterwards. */
  private lay(width: number, height: number) {
    const { gl } = this; this.free(); this.width = width; this.height = height; this.size = Math.max(2, Math.round(height * SMALL)); const F = gl.FRAMEBUFFER; const R = gl.RENDERBUFFER; const many = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
    this.aside = this.frame(); for (const [kind, at] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const one = gl.createRenderbuffer(); gl.bindRenderbuffer(R, one); gl.renderbufferStorageMultisample(R, many, kind, width, height); gl.framebufferRenderbuffer(F, at, R, one); this.made.push(() => gl.deleteRenderbuffer(one)); }
    this.seen = this.sheet(width, height); this.deep = this.sheet(width, height, true); this.plain = this.frame(); gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.seen, 0); gl.framebufferTexture2D(F, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.deep, 0);
    this.levels = SIZES.map((k) => { const [w, h] = [Math.ceil(width / (this.size * k)), Math.ceil(height / (this.size * k))]; const sheet = this.sheet(w, h); const frame = this.frame(); gl.framebufferTexture2D(F, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sheet, 0); return { sheet, frame, width: w, height: h }; });
  }
  /** Nobody looks with her eyes any more: what was needed for it is given back. */
  free() { this.made.forEach((one) => one()); this.made = []; this.width = 0; this.height = 0; }
  /** From now on everything is painted aside. False as long as that cannot be. */
  begins(width: number, height: number): boolean { if (!this.ready) return false; if (width !== this.width || height !== this.height) this.lay(width, height); this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.aside); return true; }
  /** What was painted comes onto the page, as she sees it; and how deep it is, for whatever is painted after that. */
  ends({ view, eye, across, upward, ahead }: Seen, her: V3) {
    const { gl, width, height } = this; const { seen, deep } = this; if (!seen || !deep) return; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.aside); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.plain); gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    /* How deep something is as the card says it, for a place so far ahead. */ const at = (far: number) => { const [x, y, z] = [eye[0] + ahead[0] * far, eye[1] + ahead[1] * far, eye[2] + ahead[2] * far]; return view[2] * x + view[6] * y + view[10] * z + view[14]; }; const lens = (at(600) - at(100)) / 500;
    const tell = (p: Program) => { p.use(); show(gl, 0, seen, p.at('seen')); show(gl, 1, deep, p.at('deep')); gl.uniform3f(p.at('eye'), ...eye); gl.uniform3f(p.at('ahead'), ...ahead); gl.uniform3f(p.at('across'), ...across); gl.uniform3f(p.at('upward'), ...upward); gl.uniform3f(p.at('her'), ...her); gl.uniform2f(p.at('lens'), lens, at(100) - lens * 100); gl.uniform2f(p.at('wide'), width, height); };
    gl.bindVertexArray(this.none); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); tell(this.points); this.levels.forEach((one, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame); gl.viewport(0, 0, one.width, one.height); gl.uniform1f(this.points.at('size'), this.size * SIZES[i]); gl.uniform3fv(this.points.at('from'), FROM[i]); gl.drawArrays(gl.TRIANGLES, 0, 3); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); tell(this.all); this.levels.forEach((one, i) => show(gl, 2 + i, one.sheet, this.all.at(['small', 'middle', 'large'][i]))); gl.uniform1f(this.all.at('size'), this.size); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.depthMask(true); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS); gl.activeTexture(gl.TEXTURE0);
  }
}
