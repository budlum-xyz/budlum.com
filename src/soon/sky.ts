/**
 * The sky is the ground of the site, folded up round the floor: his cubes from
 * the horizon to straight above, with the four petals in each. Some are open,
 * in his three strengths, and lie together in one band that goes over the whole
 * of it. The sparkles sit in the cubes, the large ones where cubes are missing,
 * and fill in four steps. On each side the open cubes make one of the signs of
 * the brand. Whoever lands sends a wave through all of it, from the horizon up,
 * and behind the wave there are other signs. The stones drift before it, and
 * now and then the key falls.
 */
import { PETAL_AT, NOTED } from './floor.ts';
import { form, numbers, picture, program, show, WHOLE, type GL, type M44Like, type Program } from './gl.ts';
import { hsl, main, type Sky as Colours } from './look.ts';
import { chance, clamp, cross, dot, unit, type V3 } from './math.ts';
import { KEY } from './shapes.ts';

/** Across the band of open cubes, and the middle of it, where it is the widest: it stands high over the place one starts at. */
const POLE = unit([0.62, 0.36, -0.7]); const HEART = unit(cross(POLE, unit(cross([0.18, 0.9, 0.42], POLE)))); const FLOWS = cross(POLE, HEART);
/** So many cubes lie side by side on each of the six sides, a quarter of the way round: one is as large as a cube on the site. */
export const SIDE = 48;
/** The signs, each a row of cubes after another from above, 25 wide and 21 high: the flower of eight, the heart of cubes, the sparkle and the key. */
const WIDE = 25; const HIGH = 21; const SIGNS = 4;
const ROWS = '4096u,14336u,31744u,1849456u,2046448u,2079728u,1038304u,513984u,257920u,4139512u,8367100u,4139512u,257920u,513984u,1038304u,2079728u,2046448u,1849456u,31744u,14336u,4096u,0u,492480u,1034208u,2093040u,4194296u,8388604u,8388604u,8388604u,8388604u,8388604u,4194296u,2097136u,1048544u,524224u,262016u,130816u,65024u,31744u,14336u,4096u,0u,0u,4096u,4096u,14336u,14336u,14336u,31744u,65024u,130816u,1048544u,4194296u,1048544u,130816u,65024u,31744u,14336u,14336u,14336u,4096u,4096u,0u,0u,0u,0u,0u,96u,96u,96u,240u,504u,33554431u,33554431u,6291960u,2097392u,96u,96u,96u,0u,0u,0u,0u,0u';
/** How many cubes are remembered that a pointer opened. */
const TOUCHED = 12;
/** The side of the world a direction lies on, and where on it: to the right and up as one looks at it. */
export function cubeOf(d: V3): [side: number, column: number, row: number] {
  const [x, y, z] = d; const [a, b, c] = [Math.abs(x), Math.abs(y), Math.abs(z)]; const at = (v: number) => Math.min(SIDE - 1, Math.floor((Math.atan(v) / (Math.PI / 4) * 0.5 + 0.5) * SIDE));
  if (b > a && b > c) return [y > 0 ? 4 : 5, at(x / b), at(z / b)]; if (a > c) return [x > 0 ? 0 : 1, at((z * Math.sign(x)) / a), at(y / a)]; return [z > 0 ? 2 : 3, at((-x * Math.sign(z)) / c), at(y / c)];
}
/** A sparkle's outline as a distance: four round bites out of a square, and round tips. */
export const SPARKLE = `float sparkle(vec2 p) { p = abs(p); if (p.x < p.y) p = p.yx; return p.x > .9163 ? length(p - vec2(.9163, 0.)) - .0837 : .8326 - length(p - .9163); }`;
const DOME = `in vec2 at; out vec4 colour; uniform vec3 across, upward, ahead; uniform vec4 steps[4], line, open, glows[4], press[4], under[${TOUCHED}]; uniform vec3 reach, pole, heart, flows; uniform vec2 wave; uniform float t, pixel, still, pale, hue; uniform int now; uniform sampler2D dust;
const float N = ${SIDE}.; const uint ROWS[${HIGH * SIGNS}] = uint[](${ROWS});
${NOTED}
${PETAL_AT}
${SPARKLE}
vec3 hsl(float h, float s, float l) { vec3 k = mod(vec3(0., 8., 4.) + h / 30., 12.); return l - s * min(l, 1. - l) * max(vec3(-1.), min(min(k - 3., 9. - k), vec3(1.))); }
vec3 way(int f, vec2 u) { u = tan(u * .785398); vec3 d = f == 0 ? vec3(1., u.y, u.x) : f == 1 ? vec3(-1., u.y, -u.x) : f == 2 ? vec3(-u.x, u.y, 1.) : f == 3 ? vec3(u.x, u.y, -1.) : vec3(u.x, f == 4 ? 1. : -1., u.y); return normalize(d); }
/** A cube that opens and closes again: how open, and how large its petals are. The timing is the one of the site. */
vec2 opens(float u) { if (u < 0. || u > 1.1) return vec2(0.); float x = min(u / .36, 1.) - 1.; float big = mix(.2, 1., 1. + 2.7 * x * x * x + 1.7 * x * x); return vec2(smoothstep(0., .12, u) * (1. - smoothstep(.36, 1.06, u)), mix(big, .3, smoothstep(.5, 1.06, u))); }
float petals(vec2 f, float size, float w) { vec2 g = (f - .5) / max(size, .05); return max(abs(g.x), abs(g.y)) > .5 ? 0. : clamp(petalAt(g) / (w / max(size, .05)) + .5, 0., 1.); }
/** Which cubes are part of a sign: 0 or 1. */
float signAt(int which, ivec2 i) { return i.x < 0 || i.y < 0 || i.x >= ${WIDE} || i.y >= ${HIGH} ? 0. : float((ROWS[which * ${HIGH} + ${HIGH - 1} - i.y] >> uint(i.x)) & 1u); }
void main() {
  vec3 d = normalize(ahead + across * at.x + upward * at.y); float e = asin(clamp(d.y, 0., 1.)) / 1.5708;
  vec3 c = mix(steps[0].rgb, steps[1].rgb, smoothstep(reach.x, reach.y, e)); c = mix(c, steps[2].rgb, smoothstep(reach.y * .6, reach.z, e)); c = mix(c, steps[3].rgb, smoothstep(reach.z * .8, 1., e));
  // The light in the corners of a page, here in the four directions between the signs.
  for (int i = 0; i < 4; i++) { float a = .7854 + 1.5708 * float(i); vec3 to = vec3(sin(a) * .8, .6, cos(a) * .8); float far = acos(clamp(dot(d, to), -1., 1.)) / .85; c = mix(c, glows[i].rgb, glows[i].a * .55 * (1. - smoothstep(0., 1., far))); }
  vec3 b = abs(d); int f; vec2 u; if (b.y > b.x && b.y > b.z) { f = d.y > 0. ? 4 : 5; u = d.xz / b.y; } else if (b.x > b.z) { f = d.x > 0. ? 0 : 1; u = vec2(d.z * sign(d.x), d.y) / b.x; } else { f = d.z > 0. ? 2 : 3; u = vec2(-d.x * sign(d.z), d.y) / b.z; }
  vec2 p = (atan(u) / .785398 * .5 + .5) * N; vec2 cell = min(floor(p), N - 1.); vec2 q = p - cell; ivec2 i = ivec2(cell) + f * 101; vec3 m = way(f, (cell + .5) / N * 2. - 1.); float up = asin(clamp(m.y, -1., 1.)) * N / 1.5708; float w = max(pixel * N / 1.5708 * 192., .01);
  // One of the signs of the brand on each side. A wave goes over them, and behind it there is the next one.
  float late = wave.x - .22 - max(up, 0.) * .034; float moved = late > .16 ? 0. : 1.; int which = (f + now - int(moved) + 8) % ${SIGNS}; float part = 0.; if (f < 4) part = signAt(which, ivec2(cell) - ivec2(int(N) / 2 - ${(WIDE - 1) / 2}, int(N) / 2 + 3)); vec2 room = abs(cell - vec2(N * .5, N * .5 + 13.)); bool sign_ = f < 4 && room.x < 14. && room.y < 12.;
  // The band: more cubes are open towards its middle, and a light runs along it, cube by cube.
  float lat = dot(m, pole), mid = dot(m, heart); float many = exp(-pow(lat / .20, 2.)) * (.62 + .38 * mid); if (sign_) many *= .25; float near = (noted(i + ivec2(1, 0), 0) + noted(i + ivec2(0, 1), 0) + noted(i, 0)) / 3.; float rest = near < many * .56 ? many > .72 ? 1. : many > .42 ? .62 : .32 : 0.;
  float run = fract(t * .11 - atan(dot(m, flows), mid) / 6.2832 * 4. + noted(i, 6) * .05) * 9.; vec2 lit = opens(run) * vec2(near < many * .64 ? .9 * still : 0., 1.);
  vec2 gone = opens(late) * vec2(wave.y * (1. - .5 * clamp(up / 48., 0., 1.)), 1.); if (gone.x > lit.x) lit = gone;
  for (int k = 0; k < ${TOUCHED}; k++) if (int(under[k].x) == f && under[k].yz == cell) { vec2 one = opens(t - under[k].w); if (one.x > lit.x) lit = one; }
  // Large sparkles stand where cubes are missing, and those round them are missing here and there as well.
  vec2 wide = floor(cell / 8.); vec2 big = p - (wide + .5) * 8.; ivec2 g = ivec2(wide) + f * 37; float there = step(noted(g, 71), .20) * (sign_ || length(max(abs((wide + .5) * 8. - vec2(N * .5, N * .5 + 13.)) - vec2(10., 8.), 0.)) < 3. && f < 4 ? 0. : 1.); float size = 1.2 + 1.7 * pow(noted(g, 72), 2.); float out_ = max(abs(cell.x + .5 - (wide.x + .5) * 8.), abs(cell.y + .5 - (wide.y + .5) * 8.)) - ceil(size); float bare = there * step(out_ - step(noted(i, 73), .22), 0.);
  float fades = smoothstep(.0, .035, e) * (1. - bare);
  // The lines of the cubes, their petals, and those that are open.
  float edge = min(min(q.x, 1. - q.x), min(q.y, 1. - q.y)) * 192.; float at_ = petalAt(q - .5); float thin = max(3.6, w * .5); float rim = clamp((thin - edge) / w + .5, 0., 1.); float vein = clamp(at_ / w + .5, 0., 1.) * clamp((thin * 1.3 - at_) / w + .5, 0., 1.);
  c = mix(c, line.rgb, min(1., line.a * 1.15) * max(rim, vein) * fades);
  float body = petals(q, 1., w); c = mix(c, open.rgb, open.a * rest * body * fades * (1. - part)); if (lit.x > .004) c = mix(c, open.rgb, min(1., open.a * 1.7) * (lit.x - rest * lit.x * .5) * petals(q, lit.y, w) * fades);
  // A sign is made of cubes that are full.
  float grown = f < 4 ? clamp(.86 + .14 * sin(t * 1.4 * still + noted(i, 9) * 6.28), 0., 1.) : 0.; vec3 full = pale < 60. ? mix(press[1].rgb, press[2].rgb, .55 * body) : mix(press[1].rgb, press[0].rgb, .55 * body); c = mix(c, full, part * (.16 + .74 * body) * grown * (1. - .75 * rim) * smoothstep(.02, .16, e));
  // The small sparkles sit in the middle of cubes that are closed.
  float dice = noted(i, 21); if (rest == 0. && part == 0. && dice < .045 + .11 * many) { float h = noted(i, 22); float r = .13 + .30 * h * h * h; float beat = sin(t * (1.1 + noted(i, 23) * 1.7) + h * 40.) * still; r *= 1. + .16 * beat; float s = sparkle((q - .5) / r) * r; float px = w / 192.; float a = clamp(.5 - s / px, 0., 1.); float tone = noted(i, 24); vec3 own = tone < .5 ? press[3].rgb : hsl(hue + floor(tone * 30.) * 12., pale < 60. ? .19 : .34, pale / 100.); c = mix(c, own, a * fades * (.72 + .28 * beat)); }
  // The large ones fill in four steps, stay full, and are empty again.
  if (there > 0.) { float s = sparkle(big / size) * size; float px = w / 192.; float a = clamp(.5 - s / px, 0., 1.); float beat = still > .5 ? mod(t + noted(g, 75) * 17., 17.) : 9.; float level = beat < 4. ? floor(beat) + smoothstep(0., .34, fract(beat)) : beat < 15. ? 4. : 4. * (1. - smoothstep(15., 15.6, beat)); float y = mix(-1.02, 1.02, level / 4.) * size; float shine = dot(big / size, vec2(-.6, .8)); vec3 own = noted(g, 76) < .3 ? mix(vec3(.522, .443, .627), vec3(.80, .74, .85), smoothstep(-.5, .8, shine)) : shine > 0. ? mix(press[1].rgb, press[0].rgb, smoothstep(0., .7, shine)) : mix(press[1].rgb, press[2].rgb, smoothstep(0., .8, -shine));
    float ring = a * clamp((s + .085 * size) / px + .5, 0., 1.); float full_ = clamp((y - big.y) / px + .5, 0., 1.); vec3 one = mix(mix(c, press[3].rgb, ring), own, full_ * a); c = mix(c, one, a * smoothstep(.02, .10, e)); }
  c += (texture(dust, gl_FragCoord.xy / 128.).r - .5) / 255. * 2.; colour = vec4(c, 1.);
}`;
const STONE_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aCut; layout(location=2) in vec4 aTurn; uniform mat4 view; uniform vec3 eye, axis, first, second; uniform float t; out vec2 on; out float e; out float far; out vec3 way;
void main() {
  float a = aAt.x + t * .0016; float lift = aAt.y + sin(t * .05 * aTurn.w + aTurn.z) * .012; vec3 d = normalize((first * cos(a) + second * sin(a)) * cos(lift) + axis * sin(lift)); e = asin(clamp(d.y, -1., 1.)) / 1.5708; far = aAt.w;
  vec3 r = normalize(cross(d, axis)); vec3 u = cross(r, d); float w = aTurn.z + sin(t * .021 * aTurn.w + aTurn.z * 3.) * .22 + t * .004 * aTurn.w; vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); on = mix(aCut.xy, aCut.zw, vec2(q.x, 1. - q.y)); vec2 s = (q * 2. - 1.) * aTurn.xy; s = vec2(s.x * cos(w) - s.y * sin(w), s.x * sin(w) + s.y * cos(w));
  way = d + r * s.x + u * s.y; gl_Position = e < -.12 ? vec4(2., 2., 2., 1.) : (view * vec4(eye + way * 1000., 1.)).xyww; }`;
/** A stone from its darkest to its lightest. Far ones take the colour of the air, most of all low over the ground. */
const STONE_F = `in vec2 on; in float e; in float far; in vec3 way; out vec4 colour; uniform sampler2D art; uniform vec4 steps[4], stone[2]; uniform vec3 reach; uniform float dim;
void main() {
  vec4 s = texture(art, on); if (s.a < .01) discard; vec3 c = mix(stone[0].rgb, stone[1].rgb, s.rgb); vec3 air = mix(steps[0].rgb, steps[1].rgb, smoothstep(reach.x, reach.y, e)); air = mix(air, steps[2].rgb, smoothstep(reach.y * .6, reach.z, e));
  float low = asin(clamp(normalize(way).y, -1., 1.)) / 1.5708; float k = clamp(dim + (1. - far) * .34 + exp(-max(low, 0.) * 9.) * .75, 0., .97); colour = vec4(mix(c, air, k), s.a * smoothstep(.012, .13, low));
}`;
const FALL_V = `uniform mat4 view; uniform vec3 eye, from, way; uniform vec2 size; out vec2 p; void main() { vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); p = q; vec3 u = normalize(cross(from, way)); vec3 d = from + way * (.5 - q.x) * size.x + u * (q.y - .5) * size.y; gl_Position = (view * vec4(eye + d * 1000., 1.)).xyww; }`;
/** The key, and after it the light of a sign that is pressed, getting thinner. */
const FALL_F = `in vec2 p; out vec4 colour; uniform sampler2D key; uniform vec4 tint, ink; uniform float shape; void main() {
  float head = shape; vec2 k = vec2(p.x / head, p.y); float a = texture(key, vec2(min(k.x, 1.), k.y)).a * step(k.x, 1.); float y = abs(p.y - .5) * 2.; float tail = step(head * .3, p.x) * exp(-(p.x - head * .3) * 3.) * (1. - smoothstep(.05, .13, y + p.x * .05)) * .7;
  colour = vec4(mix(tint.rgb, ink.rgb, a), max(a, tail) * tint.a); }`;

/** Where each of the stones lies on their sheet of 1024. */
const CUTS: readonly (readonly [number, number, number, number])[] = [[2, 335, 327, 261], [237, 600, 221, 214], [422, 818, 190, 176], [208, 820, 210, 198], [681, 173, 200, 161], [2, 600, 231, 216], [2, 2, 243, 329], [249, 2, 257, 231], [333, 237, 245, 210], [590, 447, 135, 118], [510, 2, 167, 172], [2, 820, 202, 202], [681, 2, 147, 167], [462, 596, 165, 137], [832, 2, 161, 167], [729, 447, 157, 112], [890, 447, 129, 108], [333, 451, 141, 141], [885, 173, 131, 135], [582, 338, 133, 104], [478, 451, 108, 133], [890, 559, 122, 92], [885, 312, 104, 131], [719, 338, 153, 104]];
const STONES = 46;

export type Watch = { view: M44Like; eye: V3; across: V3; upward: V3; ahead: V3; /** How much of the sky one point of the picture covers. */ pixel: number };
export class Sky {
  private readonly gl: GL; private readonly none: WebGLVertexArrayObject; private readonly dome: Program; private readonly stone: Program; private readonly fall: Program; private readonly rocks: WebGLVertexArrayObject; private readonly art: WebGLTexture; private readonly key: WebGLTexture; private readonly dust: WebGLTexture;
  /** A key that falls: when, from where and which way. */ private falling: { from: number; long: number; at: V3; way: V3; far: number; hue: number } | null = null; private next = 9; private readonly luck = chance(77);
  /** The last wave, how strong it is, and which signs are behind it. */ private waved = -99; private hard = 0; private signs = 0; private readonly under = new Float32Array(TOUCHED * 4).fill(-9); private touched = 0; private last = '';
  constructor(gl: GL, dust: WebGLTexture, stones: TexImageSource) {
    this.gl = gl; this.dust = dust; this.none = form(gl, []); this.dome = program(gl, WHOLE, DOME); this.stone = program(gl, STONE_V, STONE_F); this.fall = program(gl, FALL_V, FALL_F);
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
  /** Somebody came down: it goes through the cubes from the horizon up. Where it is hard enough, other signs come out behind it. */
  wave(t: number, hard: number) { if (t - this.waved < 1.9) return; this.waved = t; this.hard = clamp(0.35 + hard * 0.65); this.signs = (this.signs + 1) % SIGNS; }
  /** The pointer is on a cube of the sky: it opens, as one of the page does. */
  touch(t: number, d: V3) { const [side, c, r] = cubeOf(d); const name = `${side} ${c} ${r}`; if (name === this.last) return; this.last = name; this.under.set([side, c, r, t], this.touched * 4); this.touched = (this.touched + 1) % TOUCHED; }
  /** Lets a key fall now, somewhere before the eyes. */
  drop(t: number, ahead: V3) { const { luck } = this; const a = Math.atan2(ahead[0], ahead[2]) + (luck() - 0.5) * 1.1; const e = clamp(Math.asin(clamp(ahead[1], -1, 1)) + 0.1 + luck() * 0.35, 0.42, 1.25); const at: V3 = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; const side = unit(cross([0, 1, 0], at)); const up = cross(at, side); const s = luck() < 0.5 ? -1 : 1; this.falling = { from: t, long: 1.5 + luck() * 0.6, at, way: unit([side[0] * s - up[0] * 0.45, side[1] * s - up[1] * 0.45, side[2] * s - up[2] * 0.45]), far: 0.7 + luck() * 0.35, hue: Math.floor(luck() * 30) * 12 }; this.next = t + 16 + luck() * 26; }
  paint({ view, eye, across, upward, ahead, pixel }: Watch, t: number, colours: Colours, hue: number, still: boolean) {
    const { gl, dome, stone, fall } = this; const steps = colours.steps.flat(); const reach = colours.at; const { cubes, press } = colours;
    dome.use(); gl.bindVertexArray(this.none); show(gl, 1, this.dust, dome.at('dust')); gl.uniform3f(dome.at('across'), ...across); gl.uniform3f(dome.at('upward'), ...upward); gl.uniform3f(dome.at('ahead'), ...ahead); gl.uniform4fv(dome.at('steps'), steps); gl.uniform3f(dome.at('reach'), ...reach); gl.uniform4fv(dome.at('line'), cubes.line); gl.uniform4fv(dome.at('open'), cubes.open); gl.uniform4fv(dome.at('glows'), cubes.glows.flat()); gl.uniform4fv(dome.at('press'), press.flat()); gl.uniform4fv(dome.at('under'), this.under);
    gl.uniform3f(dome.at('pole'), ...POLE); gl.uniform3f(dome.at('heart'), ...HEART); gl.uniform3f(dome.at('flows'), ...FLOWS); gl.uniform2f(dome.at('wave'), still ? 99 : t - this.waved, this.hard); gl.uniform1f(dome.at('t'), t); gl.uniform1f(dome.at('pixel'), pixel); gl.uniform1f(dome.at('still'), still ? 0 : 1); gl.uniform1f(dome.at('pale'), colours.pale); gl.uniform1f(dome.at('hue'), hue); gl.uniform1i(dome.at('now'), this.signs);
    gl.depthMask(false); gl.depthFunc(gl.LEQUAL); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (!still && t > this.next) this.drop(t, ahead); const f = this.falling; if (f && t > f.from) { const u = (t - f.from) / f.long; if (u >= 1) this.falling = null; else { const go = (u * 1.25 - 0.25) * f.far; const at = unit([f.at[0] + f.way[0] * go, f.at[1] + f.way[1] * go, f.at[2] + f.way[2] * go]); const way = unit([f.way[0] - at[0] * dot(f.way, at), f.way[1] - at[1] * dot(f.way, at), f.way[2] - at[2] * dot(f.way, at)]); const long = 0.62; const high = 0.052; const tint = f.hue % 24 ? main(hue) : hsl(f.hue, 18.6, 61); const [, , , ink] = press;  fall.use(); gl.bindVertexArray(this.none); show(gl, 0, this.key, fall.at('key')); gl.uniformMatrix4fv(fall.at('view'), false, view); gl.uniform3f(fall.at('eye'), ...eye); gl.uniform3f(fall.at('from'), ...at); gl.uniform3f(fall.at('way'), ...way); gl.uniform2f(fall.at('size'), long, high); gl.uniform1f(fall.at('shape'), (high * 2) / long); gl.uniform4f(fall.at('tint'), tint[0], tint[1], tint[2], Math.sin(Math.PI * clamp(u)) ** 0.6); gl.uniform4fv(fall.at('ink'), ink); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
    const axis = unit([-0.34, 0.62, -0.71]); const first = unit(cross(axis, [0, 1, 0])); const second = cross(axis, first);
    stone.use(); gl.bindVertexArray(this.rocks); show(gl, 0, this.art, stone.at('art')); gl.uniformMatrix4fv(stone.at('view'), false, view); gl.uniform3f(stone.at('eye'), ...eye); gl.uniform3f(stone.at('axis'), ...axis); gl.uniform3f(stone.at('first'), ...first); gl.uniform3f(stone.at('second'), ...second); gl.uniform1f(stone.at('t'), t); gl.uniform4fv(stone.at('steps'), steps); gl.uniform3f(stone.at('reach'), ...reach); gl.uniform4fv(stone.at('stone'), colours.stone.flat()); gl.uniform1f(stone.at('dim'), 0.08); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, STONES);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LESS);
  }
}
