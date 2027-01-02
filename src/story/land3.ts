/**
 * His flowered land as a thing. It was made from his drawing: every flower,
 * leaf and blade of grass lies where he drew it, with what he painted there on
 * it, and has its place over the ground. Seen as he drew it, it is the
 * drawing; turned, what was behind the one comes out from under the other.
 */
import { clamp } from '../soon/math.ts';
import { form, numbers, program, show, type GL, type Program } from '../soon/gl.ts';
import landShape from './art/land.gz?url'; import landPlants from './art/land-plants.webp?url'; import landGround from './art/land-ground.webp?url'; import landEdges from './art/land-edges.webp?url';
import plotShape from './art/plot.gz?url'; import plotPlants from './art/plot-plants.webp?url'; import plotGround from './art/plot-ground.webp?url'; import plotEdges from './art/plot-edges.webp?url';

type Head = { n: number; f: number; blades: number; scale: number; size: number; tall: number; /** How it is turned in his drawing, in degrees, and where its own across, up and out of the ground go on the paper then. */ yaw: number; pitch: number; way: readonly number[]; /** Where the middle of it lies on the paper, and how long it is there from the middle to a tip. */ paper: readonly [number, number, number, number] };
export type Made = { head: Head; list: ArrayBuffer; at: readonly [pos: number, own: number, root: number, kind: number, blades: number, order: number]; plants: ImageBitmap; ground: ImageBitmap; edges: ImageBitmap };
const bytes = async (file: string) => { const packed = new Uint8Array(await (await fetch(file)).arrayBuffer()); return packed[0] === 0x1f && packed[1] === 0x8b ? new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : packed.buffer; };
const image = async (file: string) => createImageBitmap(await (await fetch(file)).blob(), { colorSpaceConversion: 'none' });
const FILES = { land: [landShape, landPlants, landGround, landEdges], plot: [plotShape, plotPlants, plotGround, plotEdges] } as const;
/** The large land with its flowers, or the small one that stands between the stones of the first page. */
export async function loadLand(which: keyof typeof FILES): Promise<Made> {
  const [shape, ...pictures] = FILES[which]; const [list, plants, ground, edges] = await Promise.all([bytes(shape), ...pictures.map(image)]) as [ArrayBuffer, ImageBitmap, ImageBitmap, ImageBitmap]; const long = new DataView(list).getUint32(0, true); const head = JSON.parse(new TextDecoder().decode(new Uint8Array(list, 4, long))) as Head; const four = (v: number) => (v + 3) & ~3; let at = 4 + long; const next = (size: number) => { const here = at; at += four(size); return here; };
  return { head, list, at: [next(head.n * 6), next(head.n * 4), next(head.n * 6), next(head.n * 4), next(head.blades * 8), next(head.f * 6)], plants, ground, edges };
}

/** Where a point of it lies on his drawing: that is what it shows when it is seen as he drew it. */
const DRAWN_AT = `uniform vec4 uPaper; uniform vec3 uAcross; uniform vec3 uUp; vec2 drawn(vec3 p) { return vec2(uPaper.x + uPaper.z * dot(uAcross, p), uPaper.y - uPaper.w * dot(uUp, p)); }`;
const SEEN = `uniform mat3 uPose; uniform vec4 uPlace; uniform vec2 uWide; uniform float uEye; uniform vec3 uWind; uniform vec4 uTouch; uniform float uTime; uniform float uScale; uniform vec2 uLeans[8]; ${DRAWN_AT}
/** What is far from the middle of the land hears later that it has moved, and the vines hear it last. */
vec2 blown(vec2 r, float phase, float soft, float breath, float late) { float d = clamp(length(r) * .92 + late, 0., 1.) * 6.99; int i = int(d); vec2 w = (uWind.xy + mix(uLeans[i], uLeans[i + 1], fract(d))) * soft + vec2(sin(uTime * 1.25 + phase * 6.3 + r.x * 3.), cos(uTime * 1.07 + phase * 5. + r.y * 3.)) * uWind.z * breath; vec2 from = r - uTouch.xy; return w + normalize(from + 1e-4) * uTouch.w * exp(-dot(from, from) / (uTouch.z * uTouch.z)) * soft; }
vec4 placed(vec3 p) { vec3 q = uPose * p; float w = 1. - q.z * uPlace.z / uEye; vec2 at = uPlace.xy + vec2(q.x, -q.y) * uPlace.z / w; vec4 o = vec4(at / uWide * 2. - 1., clamp(-q.z * .25, -1., 1.) * .5, 1.); o.y *= -1.; return o * w; }`;
/** The light he once let leak over it: warm spots in a streak from one tip down to the other, and two small ones that are almost red. \`uLeak\` is how strong it is and how far along it has gone. */
const LEAK = `uniform vec2 uLeak; float spot(vec2 p, vec2 at, vec2 r) { vec2 d = (p - at) / r; d = vec2(d.x * .8 - d.y * .6, d.x * .6 + d.y * .8); return exp(-dot(d, d)); }
vec3 leaks(vec3 c, vec2 p) { if (uLeak.x <= 0.) return c; vec2 q = p - vec2(.78, -.42) * uLeak.y; vec3 l = vec3(1., .9, .56) * spot(q, vec2(-.5, .25), vec2(.34, .15)) + vec3(1., .66, .24) * spot(q, vec2(-.14, .07), vec2(.2, .13)) * .62 + vec3(1., .82, .36) * spot(q, vec2(.15, -.12), vec2(.13, .1)) * .6 + vec3(1., .74, .3) * spot(q, vec2(.44, -.2), vec2(.09, .17)) * .4 + vec3(1., .46, .42) * (spot(q, vec2(.07, .6), vec2(.09, .07)) + spot(q, vec2(-.02, -.58), vec2(.12, .07))) * .42; return 1. - (1. - c) * (1. - clamp(l * uLeak.x, 0., 1.)); }`;
const IN = `layout(location = 0) in vec3 aAt; layout(location = 1) in vec2 aOwn; layout(location = 2) in vec3 aRoot; layout(location = 3) in vec4 aKind; uniform float uOpens; ${SEEN}
out vec2 seen; out vec2 own; flat out float kind; out float other; out float tone; out vec2 on;
void main() {
  vec3 p = aAt * uScale; kind = aKind.y; float flex = aKind.x / 255.; float phase = aKind.z / 255.; own = aOwn; seen = drawn(p); tone = 1.; other = 0.;
  if (kind < .5) { tone = aRoot.x * .001; seen = (aRoot.yz + 32768.) / 65535.; other = phase; } else {
    vec3 r = aRoot * uScale; vec3 up = p - r; float soft = kind == 2. ? .12 : kind == 5. ? .5 : 1.; vec2 wind = blown(r.xy, phase, soft, kind == 5. ? .35 : kind == 2. ? .2 : 1., kind == 5. ? .45 : 0.);
    if (kind == 4. || kind == 3.) { float o = clamp(uOpens * 1.6 - phase * .6, 0., 1.); p = mix(vec3(r.xy + up.xy * .22, r.z + up.z * .6), p, o); up = p - r; }
    float reach = kind == 5. ? flex * .5 : max(up.z, 0.) + .012; vec2 off = wind * reach * flex; p.xy += off; p.z -= dot(off, off) * 2.2 * step(.001, flex);
  }
  on = p.xy; gl_Position = placed(p);
}`;
/** What does not belong to a leaf is cut away by the edge his pencil gave it, so the outline is his to the last point. */
const OUT = `in vec2 seen; in vec2 own; flat in float kind; in float other; in float tone; out vec4 colour; uniform sampler2D uPlants; uniform sampler2D uGround; uniform sampler2D uEdges; uniform float uTurned; uniform vec4 uLight; uniform float uGlow; in vec2 on; ${LEAK}
void main() {
  vec3 c; float a = 1.; if (kind > 5.5) c = mix(texture(uPlants, seen).rgb, texture(uPlants, own).rgb, uTurned);
  else if (kind > 2.5) { a = texture(uEdges, seen).r; c = texture(uPlants, seen).rgb; if (!gl_FrontFacing && kind < 4.5) c *= mix(1., .9, uTurned); }
  else if (kind > 1.5) { float turn = clamp(uTurned * 4., 0., 1.); a = mix(texture(uEdges, seen).g, texture(uEdges, own).g, step(.5, turn)); c = mix(texture(uGround, seen).rgb, texture(uGround, own).rgb, turn); }
  else c = mix(texture(uGround, seen).rgb, texture(uGround, own).rgb * tone, other > .99 ? 1. : other * clamp(uTurned * 4., 0., 1.));
  a = kind > 1.5 && kind < 5.5 ? clamp((a - .5) / max(fwidth(a), .02) + .5, 0., 1.) : 1.; if (a < .02) discard; if (uGlow > 0.) c = mix(c, vec3(.985, .992, .98), min(1., texture(uEdges, seen).b * uGlow)); colour = vec4(leaks(mix(c, uLight.rgb, uLight.a), on), a);
}`;
/** A blade of grass: five points, the last one its tip. It leans the way the strokes of his brush go. */
const BLADE_IN = `layout(location = 0) in vec2 aAt; layout(location = 1) in vec4 aHow; ${SEEN} uniform float uSize; out vec2 seen; out vec2 own; out float high; out vec2 on;
void main() {
  float a = aHow.x * 6.2831853; vec2 way = vec2(cos(a), sin(a)); vec2 side = vec2(-way.y, way.x); float k = aHow.y * 48. / uSize; float h = aHow.z * 48. / uSize; float row = float(gl_VertexID >> 1); float s = gl_VertexID == 4 ? 0. : float(gl_VertexID & 1) * 2. - 1.; high = row * .5; vec2 r = aAt * uScale;
  vec3 p = vec3(r + side * s * (6.2 / uSize) * (row < .5 ? 1. : .82) + way * k * (row < .5 ? 0. : row < 1.5 ? .38 : 1.), h * (row < .5 ? 0. : row < 1.5 ? .58 : 1.)); seen = drawn(p); own = drawn(vec3(r, 15. / uSize)); vec2 off = blown(r, aHow.w, .55, .7, 0.) * (p.z + .004) * high; p.xy += off; p.z -= dot(off, off) * 3.; on = p.xy; gl_Position = placed(p);
}`;
const BLADE_OUT = `in vec2 seen; in vec2 own; in float high; in vec2 on; out vec4 colour; uniform sampler2D uGround; uniform sampler2D uEdges; uniform float uTurned; uniform vec4 uLight; uniform float uGlow; ${LEAK} void main() { vec3 e = texture(uEdges, seen).rgb; if (e.g < .5) discard; vec3 c = mix(texture(uGround, seen).rgb, texture(uGround, own).rgb * mix(.8, 1.07, high), uTurned); c = mix(c, vec3(.985, .992, .98), min(1., e.b * uGlow)); colour = vec4(leaks(mix(c, uLight.rgb, uLight.a), on), 1.); }`;

/** How it is seen: turned to the side and up, in radians; where its middle is and how far its tips go, in points of the screen; and what moves on it. */
export type Pose = { yaw: number; pitch: number; x: number; y: number; large: number; wide: readonly [number, number]; /** How far the eye is, in points of the screen. */ eye: number; time: number; /** What it does not follow at once: how far everything on it leans, along it and up. */ lean: readonly [number, number]; /** The same as it was in the last moments, two numbers each, the newest first: eight of them. */ leans?: Float32Array | null; breath: number; touch?: readonly [x: number, y: number, far: number, strong: number]; opens?: number; light?: readonly [number, number, number, number]; /** How strong the light is that leaks over it, and how far it has gone. */ leak?: readonly [strong: number, along: number]; /** How much light the small flowers give to the grass round them, as they do in his picture on black. */ glow?: number };
/** From the land to who looks at it: three columns. */
export function turned(yaw: number, pitch: number): Float32Array { const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]; return new Float32Array([cy, 0, -sy, -sp * sy, cp, -sp * cy, cp * sy, sp, cp * cy]); }

const STILL = new Float32Array(16);

export class Land {
  private readonly gl: GL; private readonly one: Program; private readonly blade: Program; private readonly form_: WebGLVertexArrayObject; private readonly grass: WebGLVertexArrayObject; private readonly plants: WebGLTexture; private readonly ground: WebGLTexture; private readonly edges: WebGLTexture; private readonly head: Head; /** How it is turned in his drawing. */ readonly drawn: { readonly yaw: number; readonly pitch: number };
  constructor(gl: GL, { head, list, at, plants, ground, edges }: Made) {
    this.gl = gl; this.head = head; this.drawn = { yaw: (head.yaw * Math.PI) / 180, pitch: (head.pitch * Math.PI) / 180 }; this.one = program(gl, IN, OUT); this.blade = program(gl, BLADE_IN, BLADE_OUT); const all = numbers(gl, new Uint8Array(list, 0, at[5]));
    this.form_ = form(gl, [[all, [{ at: 0, size: 3, type: gl.SHORT, from: at[0], step: 6 }, { at: 1, size: 2, type: gl.UNSIGNED_SHORT, part: true, from: at[1], step: 4 }, { at: 2, size: 3, type: gl.SHORT, from: at[2], step: 6 }, { at: 3, size: 4, type: gl.UNSIGNED_BYTE, from: at[3], step: 4 }]]], new Uint16Array(list, at[5], head.f * 3));
    this.grass = form(gl, [[all, [{ at: 0, size: 2, type: gl.SHORT, from: at[4], step: 8, each: true }, { at: 1, size: 4, type: gl.UNSIGNED_BYTE, part: true, from: at[4] + 4, step: 8, each: true }]]]);
    const paper = (bitmap: ImageBitmap) => { const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap); gl.generateMipmap(gl.TEXTURE_2D); for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value); return made; }; this.plants = paper(plants); this.ground = paper(ground); this.edges = paper(edges);
  }
  /** Where its own across, up and out of the ground go on the paper of his drawing. */
  get way() { return this.head.way; }
  paint(pose: Pose) {
    const { gl, head } = this; const far = Math.hypot(pose.yaw - this.drawn.yaw, pose.pitch - this.drawn.pitch); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, false); show(gl, 0, this.plants, null); show(gl, 1, this.ground, null); show(gl, 2, this.edges, null); gl.activeTexture(gl.TEXTURE0);
    for (const one of [this.one, this.blade]) {
      one.use(); gl.uniformMatrix3fv(one.at('uPose'), false, turned(pose.yaw, pose.pitch)); gl.uniform4f(one.at('uPlace'), pose.x, pose.y, pose.large, 0); gl.uniform2f(one.at('uWide'), ...pose.wide); gl.uniform1f(one.at('uEye'), pose.eye); gl.uniform3f(one.at('uWind'), pose.lean[0], pose.lean[1], pose.breath); gl.uniform2fv(one.at('uLeans[0]'), pose.leans ?? STILL); gl.uniform4f(one.at('uTouch'), ...(pose.touch ?? [0, 0, 1, 0])); gl.uniform1f(one.at('uTime'), pose.time); gl.uniform1f(one.at('uOpens'), pose.opens ?? 1); gl.uniform1f(one.at('uScale'), 1 / head.scale); gl.uniform1f(one.at('uSize'), head.size); gl.uniform4f(one.at('uPaper'), ...head.paper); gl.uniform3f(one.at('uAcross'), head.way[0], head.way[1], head.way[2]); gl.uniform3f(one.at('uUp'), head.way[3], head.way[4], head.way[5]);
      gl.uniform1f(one.at('uTurned'), clamp((far - 0.05) / 0.3)); gl.uniform4f(one.at('uLight'), ...(pose.light ?? [1, 1, 1, 0])); gl.uniform2f(one.at('uLeak'), ...(pose.leak ?? [0, 0])); gl.uniform1f(one.at('uGlow'), pose.glow ?? 0); gl.uniform1i(one.at('uPlants'), 0); gl.uniform1i(one.at('uGround'), 1); gl.uniform1i(one.at('uEdges'), 2);
      if (one === this.one) { gl.bindVertexArray(this.form_); gl.drawElements(gl.TRIANGLES, head.f * 3, gl.UNSIGNED_SHORT, 0); } else { gl.bindVertexArray(this.grass); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 5, head.blades); }
    }
    gl.bindVertexArray(null); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.colorMask(true, true, true, true);
  }
}
