/**
 * The sky: at the horizon the colour of the ground's light, above it space.
 * Its stars are the sparkles of the brand, in the colours of its ring, and
 * most of them lie in one band, as they do when one looks up on a clear night.
 * The brand's stones drift through it, and now and then its key falls.
 */
import { easel, form, numbers, picture, program, show, WHOLE, type Easel, type GL, type M44Like, type Program } from './gl.ts';
import { hex, hsl, main, over, type RGBA, type Sky as Colours } from './look.ts';
import { chance, clamp, cross, dot, TAU, unit, type V3 } from './math.ts';
import { KEY } from './shapes.ts';

/** Across the band of light. */
const POLE = unit([0.62, 0.36, -0.7]);
/** The middle of the band, where it is the widest: it stands high over the place one starts at. */
const HEART = unit(cross(POLE, unit(cross([0.18, 0.9, 0.42], POLE))));

/** Soft clouds, the same from every side, so that there is no seam. */
const CLOUDS = `float one(vec3 i) { uvec3 u = uvec3(ivec3(i) + 4096); uint h = u.x * 374761393u + u.y * 668265263u + u.z * 2147483647u; h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; return float(h) / 4294967296.; }
float soft(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6. - 15.) + 10.); vec2 o = vec2(0., 1.); return mix(mix(mix(one(i), one(i + o.yxx), f.x), mix(one(i + o.xyx), one(i + o.yyx), f.x), f.y), mix(mix(one(i + o.xxy), one(i + o.yxy), f.x), mix(one(i + o.xyy), one(i + o.yyy), f.x), f.y), f.z); }
float cloud(vec3 p, int parts) { float s = 0., a = .5, whole = 0.; for (int i = 0; i < parts; i++) { s += a * soft(p); whole += a; a *= .52; p = p * 2.03 + vec3(17.3, 9.1, 4.7); } return s / whole; }
float ridge(vec3 p, int parts) { float s = 0., a = .5, whole = 0.; for (int i = 0; i < parts; i++) { float v = 1. - abs(2. * soft(p) - 1.); s += a * v * v; whole += a; a *= .5; p = p * 2.11 + vec3(3.1, 11.7, 8.3); } return s / whole; }`;
/** Painted once: how bright the band is, what lies dark in front of it, where its colour goes over into the other, and far thin clouds. */
const BAND = `in vec2 at; out vec4 colour; uniform vec3 pole, heart; ${CLOUDS}
void main() {
  vec2 p = vec2(at.x * 2. + (at.x < 0. ? 1. : -1.), at.y) / .98; float r = dot(p, p); vec3 d = vec3(2. * p.x, (1. - r) * (at.x < 0. ? 1. : -1.), 2. * p.y) / (1. + r);
  vec3 bend = vec3(cloud(d * 2.3 + 5., 4), cloud(d * 2.3 + 11., 4), cloud(d * 2.3 + 23., 4)) - .5; vec3 q = d + bend * .34;
  float lat = dot(q, pole); float middle = dot(d, heart); float bulge = smoothstep(.2, 1., middle);
  float wide = mix(.15, .30, bulge); float body = exp(-pow(abs(lat) / wide, 1.7)); float core = exp(-pow(abs(lat) / (wide * .46), 2.)) * (.45 + .75 * bulge);
  float c = cloud(q * 5.2, 6); float knots = pow(cloud(q * 11. + 3., 5), 2.2) * 2.4; float light = body * (.30 + .9 * smoothstep(.30, .78, c)) + core * (.35 + .5 * knots);
  // The dust: long torn strips that split the band along its middle.
  vec3 s = q * vec3(4.2) + bend * 2.6; float strips = ridge(s, 6); float lane = exp(-pow((lat + .045 * sin(middle * 7. + bend.x * 9.)) / (wide * .40), 2.)); float dark = smoothstep(.46, .80, strips * .78 + lane * .36) * smoothstep(.02, .3, body) * (.40 + .60 * lane);
  dark = max(dark, smoothstep(.62, .92, ridge(q * 7.3 + 31., 5)) * body * .55);
  float other = smoothstep(.40, .66, cloud(q * 3.1 + 41., 4)); float thin = smoothstep(.42, .9, cloud(d * 1.7 + bend * 1.2 + 71., 6));
  colour = vec4(light * .62, dark, other, thin);
}`;
const DOME = `in vec2 at; out vec4 colour; uniform vec3 across, upward, ahead; uniform mat3 turned; uniform vec4 steps[4]; uniform vec3 reach; uniform vec4 mist, second; uniform vec3 clear; uniform sampler2D band, dust;
vec4 seen(vec3 s) { vec2 p = s.xz / (1. + abs(s.y)) * .98; return texture(band, vec2(s.y > 0. ? .25 + p.x * .25 : .75 + p.x * .25, .5 + p.y * .5)); }
void main() {
  vec3 d = normalize(ahead + across * at.x + upward * at.y); float e = asin(clamp(d.y, 0., 1.)) / 1.5708;
  vec3 c = mix(steps[0].rgb, steps[1].rgb, smoothstep(reach.x, reach.y, e)); c = mix(c, steps[2].rgb, smoothstep(reach.y * .6, reach.z, e)); c = mix(c, steps[3].rgb, smoothstep(reach.z * .8, 1., e));
  float open = smoothstep(clear.x, clear.y, e) * clear.z; vec4 n = seen(turned * d);
  vec3 light = mix(mist.rgb, second.rgb, n.b * second.a); vec3 pale = mix(light, vec3(.984, .988, .98), smoothstep(.35, 1., n.r) * .55);
  float shown = n.r * (1. - .86 * n.g); c += open * mist.a * (pale * shown * 1.55 + light * n.a * .075); c = mix(c, c * mix(vec3(.62, .58, .64), vec3(.8), n.b), open * n.g * .55 * smoothstep(0., .25, n.r));
  c += (texture(dust, gl_FragCoord.xy / 128.).r - .5) / 255. * 2.; colour = vec4(c, 1.);
}`;
/** A sparkle's outline as a distance: four round bites out of a square, and round tips. */
export const SPARKLE = `float sparkle(vec2 p) { p = abs(p); if (p.x < p.y) p = p.yx; return p.x > .9163 ? length(p - vec2(.9163, 0.)) - .0837 : .8326 - length(p - .9163); }`;
const STAR_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aColour; uniform mat4 view; uniform mat3 back; uniform vec3 eye; uniform float t, pixel, still; uniform vec3 clear; out vec2 p; out vec4 c; flat out float px; flat out float big;
void main() {
  vec3 d = back * aAt.xyz; float e = asin(clamp(d.y, -1., 1.)) / 1.5708; float open = smoothstep(clear.x, clear.y, e) * clear.z;
  // Low over the ground the air moves, and they twinkle more.
  float low = 1. - smoothstep(0., .5, e); float w = aColour.w * 6.2832; float beat = sin(t * (1.3 + fract(aColour.w * 7.7) * 2.4) + w) * .6 + sin(t * (3.1 + fract(aColour.w * 3.3) * 3.) + w * 2.) * .4; beat *= still;
  float size = aAt.w * (1. + beat * (.10 + .10 * low)); float least = pixel * 1.05; float gain = min(1., size / least); size = max(size, least); big = smoothstep(.004, .012, aAt.w); float room = 1.35 + big * 3.4; px = pixel / size;
  vec3 r = normalize(cross(vec3(.0, 1., .001), d)); vec3 u = cross(d, r); vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; p = q * room;
  c = vec4(aColour.rgb, open * gain * gain * (.80 + .34 * beat * (.45 + low))); gl_Position = open * gain < .002 ? vec4(2., 2., 2., 1.) : (view * vec4(eye + (d + (r * p.x + u * p.y) * size) * 1000., 1.)).xyww; }`;
const STAR_F = `in vec2 p; in vec4 c; flat in float px; flat in float big; out vec4 colour; ${SPARKLE}
void main() {
  float d = sparkle(p); float a = clamp(.5 - d / px, 0., 1.); float r = length(p); vec3 heart = mix(c.rgb, vec3(.984, .988, .98), (1. - smoothstep(0., .95, r)) * .92); vec3 s = heart * a;
  // The light round a bright one, longer along its points.
  float g = exp(-r * 2.1) * .34 + exp(-r * 6.) * .5; g += (exp(-abs(p.x) * 13. - abs(p.y) * .95) + exp(-abs(p.y) * 13. - abs(p.x) * .95)) * .20; g *= (1. - smoothstep(1.2, 4.75, max(abs(p.x), abs(p.y)))) * big; s = max(s, c.rgb * g); colour = vec4(s * c.a, 1.);
}`;
const STONE_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aCut; layout(location=2) in vec4 aTurn; uniform mat4 view; uniform vec3 eye, axis, first, second; uniform float t; out vec2 on; out float e; out float far; out vec3 way;
void main() {
  float a = aAt.x + t * .0016; float lift = aAt.y + sin(t * .05 * aTurn.w + aTurn.z) * .012; vec3 d = normalize((first * cos(a) + second * sin(a)) * cos(lift) + axis * sin(lift)); e = asin(clamp(d.y, -1., 1.)) / 1.5708; far = aAt.w;
  vec3 r = normalize(cross(axis, d)); vec3 u = cross(d, r); float w = aTurn.z + sin(t * .021 * aTurn.w + aTurn.z * 3.) * .22 + t * .004 * aTurn.w; vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); on = mix(aCut.xy, aCut.zw, vec2(q.x, 1. - q.y)); vec2 s = (q * 2. - 1.) * aTurn.xy; s = vec2(s.x * cos(w) - s.y * sin(w), s.x * sin(w) + s.y * cos(w));
  way = d + r * s.x + u * s.y; gl_Position = e < -.12 ? vec4(2., 2., 2., 1.) : (view * vec4(eye + way * 1000., 1.)).xyww; }`;
const STONE_F = `in vec2 on; in float e; in float far; in vec3 way; out vec4 colour; uniform sampler2D art; uniform vec4 steps[4]; uniform vec3 reach; uniform vec4 tint, mist; uniform float dim;
void main() {
  vec4 s = texture(art, on); if (s.a < .01) discard; vec3 c = s.rgb * tint.rgb; vec3 air = mix(steps[0].rgb, steps[1].rgb, smoothstep(reach.x, reach.y, e)); air = mix(air, steps[2].rgb, smoothstep(reach.y * .6, reach.z, e));
  // Far things take the colour of the air, most of all low over the ground, and there they go out in it.
  float low = asin(clamp(normalize(way).y, -1., 1.)) / 1.5708;   float k = clamp(dim + (1. - far) * .34 + exp(-max(low, 0.) * 9.) * .75, 0., .97); c = mix(c * mix(vec3(1.), mist.rgb * 1.5, .16), air, k); colour = vec4(c, s.a * smoothstep(.012, .13, low));
}`;
const FALL_V = `uniform mat4 view; uniform vec3 eye, from, way; uniform vec2 size; out vec2 p; void main() { vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); p = q; vec3 u = normalize(cross(from, way)); vec3 d = from + way * (.5 - q.x) * size.x + u * (q.y - .5) * size.y; gl_Position = (view * vec4(eye + d * 1000., 1.)).xyww; }`;
const FALL_F = `in vec2 p; out vec4 colour; uniform sampler2D key; uniform vec4 tint; uniform float shape; void main() {
  // The first part is the key itself, the rest is the light it leaves.
  float head = shape; vec2 k = vec2(p.x / head, p.y); float a = texture(key, vec2(min(k.x, 1.), k.y)).a * step(k.x, 1.); float y = abs(p.y - .5) * 2.; float tail = exp(-p.x * 3.4) * exp(-y * y * mix(26., 90., p.x)) * smoothstep(0., head * .22, p.x) * .8; float glow = exp(-length((p - vec2(head * .24, .5)) * vec2(1. / head, 1.)) * 5.2) * .55;
  vec3 c = mix(tint.rgb, vec3(.984, .988, .98), a * .85); colour = vec4(c * max(a, max(tail, glow)) * tint.a * (1. - smoothstep(.82, 1., y)), 1.); }`;

/** Where each of the stones lies on their sheet of 1024. */
const CUTS: readonly (readonly [number, number, number, number])[] = [[2, 335, 327, 261], [237, 600, 221, 214], [422, 818, 190, 176], [208, 820, 210, 198], [681, 173, 200, 161], [2, 600, 231, 216], [2, 2, 243, 329], [249, 2, 257, 231], [333, 237, 245, 210], [590, 447, 135, 118], [510, 2, 167, 172], [2, 820, 202, 202], [681, 2, 147, 167], [462, 596, 165, 137], [832, 2, 161, 167], [729, 447, 157, 112], [890, 447, 129, 108], [333, 451, 141, 141], [885, 173, 131, 135], [582, 338, 133, 104], [478, 451, 108, 133], [890, 559, 122, 92], [885, 312, 104, 131], [719, 338, 153, 104]];
const STONES = 46; const SMALL = 15500; const MIDDLE = 1500; const LARGE = 120; const STARS = SMALL + MIDDLE + LARGE;

/** The stars of the sky: where, how large and of which colour. The band has the most of them. */
function stars(): Float32Array {
  const next = chance(20261227); const out = new Float32Array(STARS * 8); let i = 0;
  while (i < STARS) {
    const y = next() * 2 - 1; const a = next() * TAU; const r = Math.sqrt(1 - y * y); const d: V3 = [Math.cos(a) * r, y, Math.sin(a) * r]; const lat = dot(d, POLE); const large = i >= SMALL + MIDDLE; const middle = !large && i >= SMALL;
    const many = 0.16 + 0.95 * Math.exp(-((lat / 0.2) ** 2)) * (0.6 + 0.5 * clamp(dot(d, HEART))); if (next() > (large ? 0.45 + many * 0.5 : middle ? 0.25 + many * 0.8 : many)) continue;
    // A few bright ones, and always more of the fainter ones, as it is.
    const u = next(); const size = large ? 0.0062 + 0.0125 * u ** 3.2 : middle ? 0.0019 + 0.0026 * u ** 2 : 0.0005 + 0.0012 * u ** 2.6; const hue = Math.floor(next() * 30) * 12; const pale = next(); const c = hsl(hue, large ? 46 : 38, large ? 78 : 70 + pale * 18);
    out.set([d[0], d[1], d[2], size, c[0], c[1], c[2], next()], i * 8); i += 1;
  }
  return out;
}

export type Watch = { view: M44Like; eye: V3; across: V3; upward: V3; ahead: V3; /** How much of the sky one point of the picture covers. */ pixel: number };
export class Sky {
  private readonly gl: GL; private readonly none: WebGLVertexArrayObject; private readonly dome: Program; private readonly star: Program; private readonly stone: Program; private readonly fall: Program; private readonly band: Easel; private readonly dots: WebGLVertexArrayObject; private readonly rocks: WebGLVertexArrayObject; private readonly art: WebGLTexture; private readonly key: WebGLTexture; private readonly dust: WebGLTexture;
  /** A key that falls: when, from where and which way. */ private falling: { from: number; long: number; at: V3; way: V3; far: number; hue: number } | null = null; private next = 9; private readonly luck = chance(77);
  constructor(gl: GL, dust: WebGLTexture, stones: TexImageSource, side = 1024) {
    this.gl = gl; this.dust = dust; this.none = form(gl, []); this.dome = program(gl, WHOLE, DOME); this.star = program(gl, STAR_V, STAR_F); this.stone = program(gl, STONE_V, STONE_F); this.fall = program(gl, FALL_V, FALL_F);
    this.band = easel(gl, side * 2, side); const paint = program(gl, WHOLE, BAND); paint.use(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.band.frame); gl.viewport(0, 0, side * 2, side); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.none); gl.uniform3f(paint.at('pole'), ...POLE); gl.uniform3f(paint.at('heart'), ...HEART); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST);
    this.dots = form(gl, [[numbers(gl, stars()), [{ at: 0, size: 4, step: 32, each: true }, { at: 1, size: 4, step: 32, from: 16, each: true }]]]);
    this.art = picture(gl, stones, { least: 5 }); const next = chance(4181); const rocks = new Float32Array(STONES * 12);
    // They lie along a belt of their own, in groups: large ones with small ones round them, and no two on each other.
    const places = [0.62, 1.12, 1.75, 2.35, 3.05, 4.1, 5.0, 5.8]; const laid: [number, number, number][] = [];
    for (let i = 0; i < STONES; i++) {
      const [x, y, w, h] = CUTS[(i * 7 + Math.floor(i / 24)) % CUTS.length]; const kind = i < 9 ? 0 : i < 22 ? 1 : 2; const size = [0.08 + next() * 0.062, 0.028 + next() * 0.024, 0.008 + next() * 0.012][kind]; const wide = Math.max(w, h); let at = 0; let lift = 0;
      for (let k = 0; k < 40; k++) { at = places[i % places.length] + (next() - 0.5) * (kind ? 0.74 : 0.2) + k * 0.011; lift = (next() - 0.5) * (kind ? 0.5 : 0.2); if (laid.every(([p, q, r]) => Math.hypot(p - at, q - lift) > (r + size) * 1.12)) break; } laid.push([at, lift, size]);
      rocks.set([at, lift, 0, [1, 0.72, 0.42][kind], x / 1024, y / 1024, (x + w) / 1024, (y + h) / 1024, (size * w) / wide, (size * h) / wide, (next() - 0.5) * 1.5, 0.6 + next() * 0.9], (STONES - 1 - i) * 12);
    }
    this.rocks = form(gl, [[numbers(gl, rocks), [{ at: 0, size: 4, step: 48, each: true }, { at: 1, size: 4, step: 48, from: 16, each: true }, { at: 2, size: 4, step: 48, from: 32, each: true }]]]);
    const paper = document.createElement('canvas'); paper.width = 512; paper.height = 256; const pen = paper.getContext('2d'); if (!pen) throw new Error('No canvas.'); pen.translate(8, 10); pen.scale(4.96, 4.92); pen.fillStyle = '#fff'; pen.fill(new Path2D(KEY)); this.key = picture(gl, paper);
  }
  /** Lets a key fall now, somewhere before the eyes. */
  drop(t: number, ahead: V3) { const { luck } = this; const a = Math.atan2(ahead[0], ahead[2]) + (luck() - 0.5) * 1.1; const e = clamp(Math.asin(clamp(ahead[1], -1, 1)) + 0.1 + luck() * 0.35, 0.42, 1.25); const at: V3 = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; const side = unit(cross([0, 1, 0], at)); const up = cross(at, side); const s = luck() < 0.5 ? -1 : 1; this.falling = { from: t, long: 1.5 + luck() * 0.6, at, way: unit([side[0] * s - up[0] * 0.45, side[1] * s - up[1] * 0.45, side[2] * s - up[2] * 0.45]), far: 0.7 + luck() * 0.35, hue: Math.floor(luck() * 30) * 12 }; this.next = t + 16 + luck() * 26; }
  paint({ view, eye, across, upward, ahead, pixel }: Watch, t: number, colours: Colours, hue: number, clear: V3, still: boolean) {
    const { gl } = this; const steps = colours.steps.flat(); const reach = colours.at; const turn = t * 0.0011; const [c, s] = [Math.cos(turn), Math.sin(turn)];
    // The whole sky goes round one axis, slowly: the turn, and the way back.
    const [x, y, z] = unit([0.25, 0.72, -0.5]); const k = 1 - c; const m = [x * x * k + c, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, y * y * k + c, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, z * z * k + c]; const back = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
    const second: RGBA = [...hex('#9d89ae').slice(0, 3), 0.75] as RGBA; const { dome, star, stone, fall } = this; const { mist } = colours;
    dome.use(); gl.bindVertexArray(this.none); show(gl, 0, this.band.sheet, dome.at('band')); show(gl, 1, this.dust, dome.at('dust')); gl.uniform3f(dome.at('across'), ...across); gl.uniform3f(dome.at('upward'), ...upward); gl.uniform3f(dome.at('ahead'), ...ahead); gl.uniformMatrix3fv(dome.at('turned'), true, back); gl.uniform4fv(dome.at('steps'), steps); gl.uniform3f(dome.at('reach'), ...reach); gl.uniform4fv(dome.at('mist'), mist); gl.uniform4fv(dome.at('second'), second); gl.uniform3f(dome.at('clear'), ...clear);
    gl.depthMask(false); gl.depthFunc(gl.LEQUAL); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    star.use(); gl.bindVertexArray(this.dots); gl.uniformMatrix4fv(star.at('view'), false, view); gl.uniformMatrix3fv(star.at('back'), true, m); gl.uniform3f(star.at('eye'), ...eye); gl.uniform1f(star.at('t'), t); gl.uniform1f(star.at('pixel'), pixel); gl.uniform1f(star.at('still'), still ? 0 : 1); gl.uniform3f(star.at('clear'), ...clear); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, STARS);
    if (!still && t > this.next) this.drop(t, ahead); const f = this.falling; if (f && t > f.from) { const u = (t - f.from) / f.long; if (u >= 1) this.falling = null; else { const go = (u * 1.25 - 0.25) * f.far; const at = unit([f.at[0] + f.way[0] * go, f.at[1] + f.way[1] * go, f.at[2] + f.way[2] * go]); const way = unit([f.way[0] - at[0] * dot(f.way, at), f.way[1] - at[1] * dot(f.way, at), f.way[2] - at[2] * dot(f.way, at)]); const long = 0.62; const high = 0.052; const tint = hsl(f.hue, 40, 80); fall.use(); gl.bindVertexArray(this.none); show(gl, 0, this.key, fall.at('key')); gl.uniformMatrix4fv(fall.at('view'), false, view); gl.uniform3f(fall.at('eye'), ...eye); gl.uniform3f(fall.at('from'), ...at); gl.uniform3f(fall.at('way'), ...way); gl.uniform2f(fall.at('size'), long, high); gl.uniform1f(fall.at('shape'), (high * 2) / long); gl.uniform4f(fall.at('tint'), tint[0], tint[1], tint[2], Math.sin(Math.PI * clamp(u)) ** 0.6 * clear[2]); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); const axis = unit([-0.34, 0.62, -0.71]); const first = unit(cross(axis, [0, 1, 0])); const second_ = cross(axis, first);
    stone.use(); gl.bindVertexArray(this.rocks); show(gl, 0, this.art, stone.at('art')); gl.uniformMatrix4fv(stone.at('view'), false, view); gl.uniform3f(stone.at('eye'), ...eye); gl.uniform3f(stone.at('axis'), ...axis); gl.uniform3f(stone.at('first'), ...first); gl.uniform3f(stone.at('second'), ...second_); gl.uniform1f(stone.at('t'), t); gl.uniform4fv(stone.at('steps'), steps); gl.uniform3f(stone.at('reach'), ...reach); gl.uniform4fv(stone.at('tint'), colours.stone); gl.uniform4fv(stone.at('mist'), over(mist, main(hue))); gl.uniform1f(stone.at('dim'), 0.16); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, STONES);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LESS);
  }
}
/** How far down the stars are seen under each of the skies: where they begin, where all of them are there, and how bright they get. */
export const clearOf = (sky: 'light' | 'dark' | 'colored'): V3 => (sky === 'dark' ? [0.005, 0.12, 1] : sky === 'light' ? [0.24, 0.6, 0.95] : [0.2, 0.55, 0.95]);
