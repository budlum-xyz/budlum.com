/**
 * The floor: the small cubes of the site laid down, flat, from under somebody's
 * feet to the horizon. A cube is closed, or its four petals are open, or it is
 * in flower as in the brand's kit: the same four petals again, each time turned
 * a little further, eight of them and then sixteen. That is also how one comes
 * into flower when somebody is near. Its line, its petals, their stroke and how
 * light they are come out of the design file as they are drawn there.
 */
import { easel, form, numbers, program, sheet, show, WHOLE, type Easel, type GL, type M44Like, type Program } from './gl.ts';
import { LIGHT, shine, type Light } from './light.ts';
import type { Floor as Colours } from './look.ts';
import { clamp, smooth, type V3 } from './math.ts';
import { CELL, PERIOD, REST, TIP } from './plan.ts';
import { FALLS, KEPT as KEPT_HIGH, type Lamp, type Relief } from './relief.ts';
import { curve, type Curve } from './time.ts';

/** So many cubes each way are kept in mind; further away nobody sees them open. */
const KEPT = 128; const KEEPS = 1e9; /** And so many things go on in one of them at a time. */ const LAYERS = 6;
type Lit = { c: number; r: number; from: number; hold: number; to: number; part: number; /** How far it comes into flower, and in which of the four colours; less than nothing is its own. */ flower: number; kind: number };
export type Way = { part?: number; hold?: number; over?: boolean; flower?: number; kind?: number };
/** Which cubes are open, and how far. The timing is the one of the site. */
export class Cubes {
  /** What goes on in each cube. Each runs to its own end, so that a second press does not break off the first. */ private lit = new Map<string, Lit[]>(); readonly now = new Uint8Array(KEPT * KEPT * 4); fresh = true; private shown = new Set<number>();
  bloom(c: number, r: number, t: number, { part = 1, hold = 0.3, over = false, flower = 0, kind = -1 }: Way = {}) { const key = `${c} ${r}`; const all = this.lit.get(key); const one: Lit = { c, r, from: t, hold, to: t + 1.1 + hold, part, flower, kind }; if (!all) { this.lit.set(key, [one]); return; } if (all.some((had) => had.hold >= KEEPS || (!over && t < had.to))) return; all.push(one); if (all.length > LAYERS) all.shift(); }
  /** Somebody steps on a place. */
  step(x: number, z: number, t: number, part = 1) { this.bloom(Math.floor(x / CELL), Math.floor(z / CELL), t, { part, hold: 0.12, over: true }); }
  /** Somebody comes down on it: like a drop into water. */
  wave(x: number, z: number, t: number, far = 7.3) { const c = Math.floor(x / CELL); const r = Math.floor(z / CELL); for (let j = Math.ceil(-far); j <= far; j++) for (let i = Math.ceil(-far); i <= far; i++) { const d = Math.hypot(i, j); if (d < far) this.bloom(c + i, r + j, t + d * 0.055, { part: 1 - d / (far * 1.15), hold: 0, over: true }); } }
  /** A flower stands there: its cube flowers under it until it goes. */
  keep(x: number, z: number, t: number, kind: number) { const [c, r] = [Math.floor(x / CELL), Math.floor(z / CELL)]; this.lit.set(`${c} ${r}`, [{ c, r, from: t, hold: KEEPS, to: 2 * KEEPS, part: 1, flower: 1, kind }]); }
  leave(x: number, z: number, t: number) { const one = this.lit.get(`${Math.floor(x / CELL)} ${Math.floor(z / CELL)}`)?.find((had) => had.hold >= KEEPS); if (!one) return; one.hold = Math.max(0.2, t - one.from - 0.36); one.to = t + 1.4; }
  forget() { this.lit.clear(); this.fresh = true; }
  private light({ from, hold, part, flower }: Lit, t: number): [alpha: number, size: number, flower: number] | null {
    if (t < from) return null; const u = t - from; const way = (at: number, long: number, a: number, b: number, e: Curve) => a + (b - a) * curve(e, clamp((u - at) / long));
    const alpha = u < 0.36 + hold ? way(0, 0.12, 0, part, 'o') : way(0.36 + hold, 0.7, part, 0, 's'); const size = u < 0.5 + hold ? way(0, 0.36, 0.2, 1, 'b') : way(0.5 + hold, 0.56, 1, 0.3, 'io'); return [alpha, size, flower * Math.min(smooth(0.14, 0.95, u), 1 - smooth(hold + 0.36, hold + 1.05, u))];
  }
  /** One number, and whether it is another one than before: only then the card has to hear of it. */
  private write(i: number, value: number) { if (this.now[i] === value) return; this.now[i] = value; this.fresh = true; }
  read(t: number) {
    const before = this.shown; this.shown = new Set();
    for (const [key, all] of this.lit) {
      if (all.some((one) => t > one.to)) { const left = all.filter((one) => t <= one.to); if (!left.length) { this.lit.delete(key); continue; } this.lit.set(key, left); }
      let dark = 1; let sum = 0; let sizes = 0; let flower = 0; let kind = -1; for (const one of this.lit.get(key) ?? []) { const seen = this.light(one, t); if (!seen) continue; const alpha = clamp(seen[0]); dark *= 1 - alpha; sum += alpha; sizes += alpha * seen[1]; if (seen[2] >= flower) { flower = seen[2]; kind = one.kind; } } if (!sum) continue;
      const { c, r } = all[0]; const i = ((((r % KEPT) + KEPT) % KEPT) * KEPT + (((c % KEPT) + KEPT) % KEPT)) * 4; this.write(i, Math.round((1 - dark) * 255)); this.write(i + 1, Math.round(clamp(sizes / sum / 1.275) * 255)); this.write(i + 2, Math.round(clamp(flower) * 255)); this.write(i + 3, kind + 1); this.shown.add(i); before.delete(i);
    }
    for (const i of before) { this.now.fill(0, i, i + 4); this.fresh = true; }
  }
}

/** The same dice as everywhere, for a shader. */
export const NOTED = `float noted(ivec2 p, int salt) { uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + uint(salt) * 1274126177u; h = (h ^ (h >> 13)) * 1103515245u; h = h ^ (h >> 16); return float(h) / 4294967296.; }`;
/**
 * A cube in flower. `p` is a place from its middle, one is as wide as the cube:
 * the petals of a flower reach over its edges. `e` is how far the second four
 * have turned out from under the first, `s` the same for the last eight.
 */
export const FLOWER = `uniform sampler2D petals; uniform vec4 kinds[12];
vec3 four(vec2 p, float a, float k, vec2 dx, vec2 dy) { float c = cos(a), s = sin(a); mat2 m = mat2(c, -s, s, c) / k; vec2 u = m * p + .5; vec2 in_ = step(vec2(0.), u) * step(u, vec2(1.)); if (in_.x * in_.y < .5) return vec3(0.); return textureGrad(petals, u, m * dx, m * dy).gbr; }
void lay(inout vec3 c, vec3 q, vec3 full, vec3 foot, vec3 ink, float there) { vec3 o = mix(mix(foot, full, q.z), ink, q.y); c = mix(c, o, clamp(q.x * there, 0., 1.)); }
void flower(inout vec3 c, vec2 p, float e, float s, vec3 full, vec3 foot, vec3 ink, float bright, vec2 dx, vec2 dy) {
  full *= bright; foot *= bright; ink *= bright; if (s > .01) { float a = .3927 * s, k = mix(.8, 1., s); lay(c, four(p, a, k, dx, dy), full * .70, foot * .62, ink, min(1., s * 3.)); lay(c, four(p, -a, k, dx, dy), full * .80, foot * .72, ink, min(1., s * 3.)); }
  lay(c, four(p, 0., 1., dx, dy), full * mix(1., .9, e), foot * .92, ink, 1.); if (e > .01) lay(c, four(p, .7854 * e, mix(.74, 1., e), dx, dy), full, foot, ink, min(1., e * 3.)); }`;

const SPARKLE = `float sparkle(vec2 p) { p = abs(p); if (p.x < p.y) p = p.yx; return p.x > .9163 ? length(p - vec2(.9163, 0.)) - .0837 : .8326 - length(p - .9163); }`;
const [C, P] = [CELL.toFixed(2), PERIOD.toFixed(1)]; /** So far away the floor is flat again: nobody sees from there how high it is, and it comes up as somebody comes nearer. */ export const RISES = [1120, 1400] as const;
/** How high every cube is, as the sheet has it; and what there is of that from where one looks. */
const HIGHS = `uniform sampler2D relief; uniform vec3 eye;
float eased(vec2 mid) { vec2 d = abs(mid - eye.xz); return 1. - smoothstep(${RISES[0].toFixed(1)}, ${RISES[1].toFixed(1)}, max(d.x, d.y)); }
vec2 highAt(ivec2 c) { float k = eased((vec2(c) + .5) * ${C}); return k <= 0. ? vec2(0.) : texelFetch(relief, c & ${KEPT_HIGH - 1}, 0).rg * k; }`;
const FLOOR_V = `uniform mat4 view; uniform vec3 eye; uniform float reach; out vec3 at; void main() { vec2 p = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; at = vec3(eye.x + p.x * reach, 0., eye.z + p.y * reach); gl_Position = view * vec4(at, 1.); }`;
/** What is not simply floor: a cube with its upper side, the two sides that look at whoever sees it, and the one under it where it hangs free. Its sides go down as far as the cube beside it lies: nothing is painted that nobody sees. */
const HIGH_V = `layout(location=0) in vec4 aCell; layout(location=1) in float aHow; uniform mat4 view; ${HIGHS}
out vec3 at; out vec2 f; flat out vec3 n; flat out ivec2 cell; flat out vec2 how;
void main() {
  int side = gl_VertexID / 4; vec2 q = vec2(gl_VertexID % 2, (gl_VertexID / 2) % 2); cell = ivec2(aCell.xy); bool lies = aCell.z > 1e8; float s = ${C}; vec3 low = vec3(aCell.x, 0., aCell.y) * s; vec2 mid = low.xz + s * .5; float k = eased(mid); float top = lies ? highAt(cell).x : aCell.w * k; float base = lies ? -1e4 : aCell.z * k; how = vec2(top, aHow); vec3 p; gl_Position = vec4(2., 2., 2., 1.); if (k <= 0.) return;
  if (side == 0) { if (lies && top == 0.) return; n = vec3(0., 1., 0.); p = low + vec3(q.x * s, top, q.y * s); f = q; }
  else if (side == 3) { if (lies || eye.y > base) return; n = vec3(0., -1., 0.); p = low + vec3(q.x * s, base, q.y * s); f = q; }
  else { bool over = side == 1; float d = (over ? eye.x > mid.x : eye.z > mid.y) ? 1. : -1.; ivec2 to = over ? ivec2(int(d), 0) : ivec2(0, int(d)); if (lies) base = highAt(cell + to).x; if (base >= top - .005) return; n = vec3(to.x, 0., to.y); float e = d > 0. ? s : 0.; p = low + (over ? vec3(e, 0., q.x * s) : vec3(q.x * s, 0., e)); p.y = mix(base, top, q.y); f = vec2(q.x, 0.); }
  at = p; gl_Position = view * vec4(p, 1.); }`;
/** So many lights of places are seen at once. */
export const LAMPS = 6;
/** What the upper side of a cube looks like, wherever it is. */
const UPPER = `uniform sampler2D lines, lit, rest, fell; uniform vec4 fellAt, guest; uniform vec3 fellOn; uniform vec4 now_[5], then_[5]; uniform vec3 turn; uniform float t, grown, dusk; uniform vec2 from, gaze; uniform vec4 lampAt[${LAMPS}], lampOf[${LAMPS}];
${HIGHS}
${NOTED}
${SPARKLE}
${LIGHT}
${FLOWER}
struct Cube { float open, flower, near, lit, size; int kind; }; struct Tones { vec4 ground, line, open, shade, glow; };
/** What the places give of light: a little to what is dark, and more to what has a colour. */
vec3 lamps(vec3 at, vec3 n) { vec3 sum = vec3(0.); for (int i = 0; i < ${LAMPS}; i++) { vec4 l = lampAt[i]; if (lampOf[i].a < .004) continue; vec3 d = l.xyz - at; float far = length(d) / l.w; if (far > 1.) continue; sum += lampOf[i].rgb * lampOf[i].a * (1. - far) * (1. - far) * (.45 + .55 * max(dot(n, d / (far * l.w + .01)), 0.)); } return sum; }
/** How much of the star's look goes over a place now. */
float looks(float x) { float d = (x - gaze.x) / 150.; return gaze.y * exp(-d * d); }
/** Whether the light of the star comes there: what is high lies before it, along one row of cubes. */
float litAt(ivec2 cell, vec3 at) { float edge = highAt(cell).y - (float(cell.y + 1) - at.z / ${C}) * ${FALLS.toFixed(3)}; return smoothstep(-3.2, -.2, at.y - edge); }
/** When the floor gets another colour, one cube after another turns over, from where somebody stands to the horizon. */
Tones tonesAt(vec2 mid, ivec2 cell) { float over = step(distance(mid, turn.xy) + noted(cell, 5) * 14., turn.z); return Tones(mix(then_[0], now_[0], over), mix(then_[1], now_[1], over), mix(then_[2], now_[2], over), mix(then_[3], now_[3], over), mix(then_[4], now_[4], over)); }
/** How far a cube is open, and how far it is in flower. */
Cube cubeAt(vec2 cell) {
  Cube k; vec3 r = texelFetch(rest, ivec2(mod(cell, ${P})), 0).rgb; vec2 mid = (cell + .5) * ${C}; float far = distance(mid, guest.xy); vec2 bed = floor(mid / ${(PERIOD * CELL).toFixed(2)}); float edge = sparkle((mid / ${(PERIOD * CELL).toFixed(2)} - bed - .5) * ${(PERIOD / TIP).toFixed(5)}) * ${(TIP * CELL).toFixed(2)}; float dice = noted(ivec2(cell), 21); float there = smoothstep(0., 26., grown - distance(mid, from));
  k.kind = int(r.b * 255. + .5); if (mod(bed.x + bed.y, 2.) > .5 && k.kind != 1 && k.kind != 2) k.kind = 3 - k.kind; k.near = guest.w * (1. - smoothstep(26., 150., far + dice * 24.));
  // A garden comes out to meet whoever comes near: one cube after another flowers, further and further from it. And round whoever stands still the floor does so by itself. And where the star looks everything opens for as long as it does.
  float pour = (1. - smoothstep(2., 34., max(edge, 0.) + dice * 26.)) * guest.w * (1. - smoothstep(24., 72., far + dice * 26.)); float ring = guest.w * smoothstep(0., 20., guest.z - far - dice * 15.); float more = max(pour, ring); float seen = looks(mid.x + dice * 60. - 30.);
  k.flower = max(r.g, more * (dice > .78 ? 1. : dice > .42 ? .56 : 0.)) * there; k.open = max(max(r.r, smoothstep(0., .3, more)), seen * (dice > .4 ? .9 : .45)) * there; k.lit = 0.; k.size = 1.;
  if (distance(mid, eye.xz) < 390.) { vec4 l = texelFetch(lit, ivec2(mod(cell, ${KEPT}.)), 0); k.lit = l.r; k.size = max(.05, l.g * 1.275); if (l.b > k.flower) { k.flower = l.b; k.near = max(k.near, .8); if (l.a > 0.) k.kind = int(l.a * 255. + .5) - 1; } } return k;
}
vec3 upper(vec3 at, bool raised, float worn, vec3 under) {
  vec2 c = at.xz / ${C}; vec2 cell = floor(c); vec2 f = c - cell; vec2 dx = dFdx(c), dy = dFdy(c); vec3 way = at - eye; float d = length(way); vec2 mid = (cell + .5) * ${C}; Tones tone = tonesAt(mid, ivec2(cell)); vec4 ground = tone.ground, line = tone.line, opened = tone.open, shade = tone.shade, glow = tone.glow;
  float px = max(length(dx), length(dy)); float fine = 1. - smoothstep(.16, .62, px); vec3 g = mix(ground.rgb, under, worn); float n = seenAt(at.xz); float left = 1. - worn * .72;
  // Close to a garden the ground is a little lighter, as in the corners of a page.
  vec2 b = (fract(at.xz / ${(PERIOD * CELL).toFixed(2)}) - .5) * ${(PERIOD / TIP).toFixed(5)}; float edge = sparkle(b) * ${(TIP * CELL).toFixed(2)}; float there = smoothstep(0., 26., grown - distance(mid, from)); g = mix(g, glow.rgb, glow.a * .8 * exp(-max(edge, 0.) / 34.) * there * left);
  // The lines, as fine and as faint as on the site.
  float seen = exp(-d / 560.); g = mix(g, line.rgb, min(1., line.a * mix(1.1, 1.9, fine)) * mix(.17, textureGrad(lines, f, dx, dy).r, fine) * seen);
  Cube k = cubeAt(cell); float full = mix(.46, textureGrad(petals, f, dx, dy).g, fine);
  // The large star lies on the floor as the moon does on water: here and there a cube has it.
  float rough = mix(.16, 1., fine); vec3 tilt = normalize(vec3((noted(ivec2(cell), 11) - .5) * .30 * rough, 1., (noted(ivec2(cell), 12) - .5) * .42 * rough)); vec3 back = reflect(normalize(vec3(mid.x, at.y, mid.y) - eye), tilt); float hits = 1.5 * pow(max(dot(back, normalize(moon)), 0.), 34.) * (.72 + .28 * sin(t * (.7 + noted(ivec2(cell), 13) * 1.3) + noted(ivec2(cell), 14) * 6.28 * rough)) * mix(.5, 1., fine);
  float light = litAt(ivec2(cell), at); hits *= light; float look = looks(mid.x); float e = smoothstep(.12, .55, k.flower), s = smoothstep(.55, 1., k.flower); g = mix(g, opened.rgb, min(1., opened.a * mix(1.18, 1.8, max(k.near, look))) * k.open * full * (1. - e) * left); g = mix(g, mix(opened.rgb, airUnder.rgb, .35), clamp((hits + look * .30) * airUnder.a, 0., .85) * full * (1. - e));
  if (k.lit > .004) { vec2 u = (f - .5) / k.size + .5; vec2 in_ = step(vec2(0.), u) * step(u, vec2(1.)); g = mix(g, opened.rgb, min(1., opened.a * 2.3) * k.lit * textureGrad(petals, u, dx / k.size, dy / k.size).g * in_.x * in_.y * (1. - e)); }
  // Cubes in flower. Those beside this one reach over its edge, if they lie as high as it does, and which of two lies above is always the same.
  float low = mix(.34, 1., dusk); vec2 o = f - .5; float own = noted(ivec2(cell), 31); vec3 bloom = g; float some = e;
  if (e > .001) { vec3 paper = kinds[k.kind * 3 + 2].rgb * mix(low * .5, .62, k.near); bloom = mix(bloom, paper, .62 * e); }
  if (fine > .002) {
    Cube side[2]; vec2 to[2]; float high[2]; for (int i = 0; i < 2; i++) { vec2 way_ = i == 0 ? vec2(sign(o.x), 0.) : vec2(0., sign(o.y)); float out_ = i == 0 ? abs(o.x) : abs(o.y); to[i] = way_; high[i] = -1.; if (out_ < .30) continue; if (abs(highAt(ivec2(cell + way_)).x - highAt(ivec2(cell)).x) > .4) continue; side[i] = cubeAt(cell + way_); high[i] = side[i].flower > .12 ? noted(ivec2(cell + way_), 31) : -1.; }
    for (int pass = 0; pass < 3; pass++) { if (pass == 1) { if (e > .001) { int j = k.kind * 3; flower(bloom, o, e, s, kinds[j].rgb, kinds[j + 1].rgb, kinds[j + 2].rgb, mix(low, 1., k.near) * (.90 + .16 * noted(ivec2(cell), 33)), dx, dy); } continue; }
      for (int i = 0; i < 2; i++) { if (high[i] < 0. || (high[i] > own) != (pass == 2)) continue; float e_ = smoothstep(.12, .55, side[i].flower); int j = side[i].kind * 3; flower(bloom, o - to[i], e_, smoothstep(.55, 1., side[i].flower), kinds[j].rgb, kinds[j + 1].rgb, kinds[j + 2].rgb, mix(low, 1., side[i].near) * (.90 + .16 * noted(ivec2(cell + to[i]), 33)), dx, dy); some = max(some, e_); } }
  }
  vec3 flat_ = mix(g, mix(kinds[k.kind * 3].rgb, kinds[k.kind * 3 + 1].rgb, .42) * mix(low, 1., k.near), .84 * e); g = mix(flat_, bloom, fine);
  // What stands beside it keeps the light away from its edge; and a cube that is higher than the rest has an edge itself, which the light catches.
  float dim = 0.; if (d < 900.) { vec4 by = vec4(highAt(ivec2(cell) + ivec2(1, 0)).x, highAt(ivec2(cell) - ivec2(1, 0)).x, highAt(ivec2(cell) + ivec2(0, 1)).x, highAt(ivec2(cell) - ivec2(0, 1)).x) - at.y; vec4 near_ = vec4(1. - f.x, f.x, 1. - f.y, f.y); vec4 a = clamp(by / ${(CELL * 1.2).toFixed(2)}, 0., 1.) * (1. - near_) * (1. - near_); dim = 1. - (1. - a.x) * (1. - a.y) * (1. - a.z) * (1. - a.w); if (raised) { vec4 rim = step(by, vec4(-1.)) * (1. - smoothstep(0., .07 + px * 1.5, near_)); g = mix(g, mix(opened.rgb, airUnder.rgb, .4), .55 * fine * max(max(rim.x, rim.y), max(rim.z, rim.w * .6))); } }
  g = mix(g, shade.rgb, shade.a * (1. - (1. - .62 * (1. - light)) * (1. - .8 * dim)));
  vec2 q = (at.xz + fellOn.xy * (at.y - fellOn.z) - fellAt.xy) / fellAt.z + .5; if (q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1. && at.y < fellOn.z + 40.) { float a = texture(fell, q).r; g = mix(g, shade.rgb, shade.a * fellAt.w * a); }
  vec3 more = lamps(at, vec3(0., 1., 0.)); g += more * (.10 + .75 * g); return mix(ground.rgb, g, mix(.55, 1., n));
}
/** What lies deep is seen through the light that comes from down there; and all of it through the air. */
vec3 far(vec3 g, vec3 at, vec3 way) { g = mix(g, mix(airUnder.rgb, airAt.rgb, .45), .94 * (1. - smoothstep(-172., -58., at.y))); g = aired(g, way); return g + (noted(ivec2(gl_FragCoord.xy), 77) - .5) / 255. * 1.6; }`;
const FLOOR_F = `in vec3 at; out vec4 colour;
${UPPER}
void main() { vec2 c = floor(at.xz / ${C}); if (highAt(ivec2(c)).x != 0.) discard; colour = vec4(far(upper(at, false, 0., vec3(0.)), at, at - eye), 1.); }`;
/** The cubes that are higher or lower. Over their sides goes the same cube once more, and under it what the floor lies on: earth with its furrows, and then stone. */
const HIGH_F = `in vec3 at; in vec2 f; flat in vec3 n; flat in ivec2 cell; flat in vec2 how; out vec4 colour; uniform sampler2D earth;
${UPPER}
/** A piece of the owner's earth or stone: which of the four, and where on it. Every other cube has it the other way round. */
vec3 piece(vec2 u, vec2 which, float dice, vec2 dx, vec2 dy) { if (dice > .5) u.x = 1. - u.x; if (fract(dice * 7.) > .5) u.y = 1. - u.y; vec2 inside = clamp(u, 0., 1.) * .4531 + .0234; return textureGrad(earth, which * .5 + inside, dx * .45, dy * .45).rgb; }
/** Earth and stone in the light of this floor. */
vec3 toned(vec3 c, vec3 ground) { float day = dot(ground, vec3(.3, .59, .11)); vec3 hue = ground / max(max(ground.r, ground.g), max(ground.b, .12)); return c * mix(.40, 1.02, smoothstep(0., .92, day)) * mix(vec3(1.), hue, .30 * smoothstep(.1, .5, day) * (1. - smoothstep(.8, 1., day))); }
/** What lies there, so many cubes under the floor: earth, then stone. */
vec3 ground_(vec2 u, float deep, float dice, vec3 tone, vec2 dx, vec2 dy, bool flat_) { float turns = 2.6 + 2.2 * noted(cell >> 1, 501); vec3 c = deep < turns ? mix(piece(u, vec2(0., 0.), dice, dx, dy), piece(u, vec2(0., 1.), dice, dx, dy), flat_ ? .15 : .35) : mix(piece(u, vec2(1., 0.), dice, dx, dy), piece(u, vec2(1., 1.), dice, dx, dy), flat_ ? .7 : .2); return toned(c * (.93 + .14 * dice), tone); }
void main() {
  vec3 way = at - eye; float s = ${C}; vec2 mid = (vec2(cell) + .5) * s; bool cut = how.y > .5 && how.y < 1.5, wall = how.y > 1.5; Tones tone = tonesAt(mid, cell); vec3 g;
  if (n.y > .5 && !wall) { vec2 dx = dFdx(at.xz / s), dy = dFdy(at.xz / s); float deep = cut ? floor(-at.y / s + .5) : 0.; vec3 low = deep > .5 ? ground_(f, deep, noted(cell, 503), tone.ground.rgb, dx, dy, true) : vec3(0.); g = upper(at, abs(at.y) > .01, deep > .5 ? 1. : 0., low); colour = vec4(far(g, at, way), 1.); return; }
  float base = cut ? 0. : how.x; float v = (base - at.y) / s; vec2 u = abs(n.y) > .5 ? f : vec2(f.x, 1. - fract(v)); float layer = abs(n.y) > .5 ? floor((how.x - at.y) / s + .5) : floor(v + 1e-3); vec2 dx = vec2(dFdx(f.x), -dFdx(v)), dy = vec2(dFdy(f.x), -dFdy(v)); if (abs(n.y) > .5) { dx = dFdx(f); dy = dFdy(f); } float px = max(length(dx), length(dy)); float fine = 1. - smoothstep(.16, .62, px); float dice = noted(cell * 3 + ivec2(int(layer) * 7, int(n.x) * 2 + int(n.z)), 502); float ink = mix(.17, textureGrad(lines, u, dx, dy).r, fine), full = mix(.46, textureGrad(petals, u, dx, dy).g, fine);
  Cube k = cubeAt(vec2(cell)); float sun = max(dot(n, normalize(vec3(moon.x, .35, moon.z))), 0.); float light = litAt(cell, at + n * .5) * step(-.5, n.z); vec2 to_ = min(u, 1. - u); float seam = 1. - smoothstep(px * .6, px * 1.6 + .035, min(to_.x, to_.y));
  if (wall) { /* What Lubo draws out: every piece of it is one of the brand's cubes, in its full colour. */ int j = (dice < .5 ? 0 : dice < .72 ? 3 : dice < .86 ? 1 : 2) * 3; vec3 c = mix(tone.ground.rgb, kinds[j + 1].rgb, .40); flower(c, (u - .5) / .90, 0., 0., kinds[j].rgb, kinds[j + 1].rgb, kinds[j + 2].rgb, 1., dx / .90, dy / .90); vec3 plain = mix(kinds[j + 1].rgb, kinds[j].rgb, .55); g = mix(plain, c, fine); g = mix(g, kinds[j + 2].rgb, .62 * seam * fine); g *= n.y > .5 ? 1.06 : mix(.74, 1.04, .35 + .65 * sun); g = mix(g, tone.shade.rgb, tone.shade.a * .30 * (1. - light) * (1. - step(.5, n.y))); }
  else if (layer < .5) { float open = max(k.open, .34 * step(.5, dice)); g = tone.ground.rgb * mix(.86, 1., sun); g = mix(g, kinds[k.kind * 3 + 1].rgb, .10 + .10 * sun); g = mix(g, tone.line.rgb, min(1., tone.line.a * 2.3) * ink); g = mix(g, tone.open.rgb, min(1., tone.open.a * 1.5) * open * full); if (k.flower > .12) g = mix(g, mix(kinds[k.kind * 3].rgb, kinds[k.kind * 3 + 1].rgb, .5), .55 * smoothstep(.12, .6, k.flower) * full); g = mix(g, mix(tone.open.rgb, airUnder.rgb, .4), .5 * fine * (1. - smoothstep(0., .07 + px * 1.5, 1. - u.y)) * step(abs(n.y), .5)); }
  else { g = ground_(u, layer, dice, tone.ground.rgb, dx, dy, false); g = mix(g, tone.shade.rgb, .34 * seam * fine); g = mix(g, tone.open.rgb, .10 * full * fine * step(.8, dice)); }
  if (!wall) { g *= mix(.80, 1.10, .3 + .7 * sun); g = mix(g, tone.shade.rgb, tone.shade.a * .55 * (1. - light)); if (n.y < -.5) g = mix(g, tone.shade.rgb, tone.shade.a * .4); }
  // Where it stands on something it is darker.
  float foot = highAt(cell + ivec2(int(n.x), int(n.z))).x; if (abs(n.y) < .5) g = mix(g, tone.shade.rgb, tone.shade.a * .7 * exp(-max(at.y - foot, 0.) / 5.5));
  vec2 q = (at.xz + fellOn.xy * (at.y - fellOn.z) - fellAt.xy) / fellAt.z + .5; if (q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1. && at.y < fellOn.z + 40. && n.y > -.5) g = mix(g, tone.shade.rgb, tone.shade.a * fellAt.w * texture(fell, q).r * .8);
  g += mix(tone.open.rgb, airUnder.rgb, .4) * looks(mid.x) * (.06 + .22 * full) * (wall ? .4 : 1.); vec3 more = lamps(at, n); g += more * (.10 + .85 * g); g = mix(tone.ground.rgb, g, mix(.55, 1., seenAt(at.xz))); colour = vec4(far(g, at, way), 1.); }`;
const SIDES = new Uint16Array([0, 1, 2, 3].flatMap((k) => [0, 1, 2, 1, 3, 2].map((i) => k * 4 + i)));
/** Shadows and pools of light that lie on the floor: one soft round each. */
const SPOT_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aColour; uniform mat4 view; out vec2 p; out vec4 c; void main() { p = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; c = aColour; gl_Position = view * vec4(aAt.x + p.x * aAt.w, aAt.y, aAt.z + p.y * aAt.w, 1.); gl_Position.z -= .0002 * gl_Position.w; }`;
const SPOT_F = `in vec2 p; in vec4 c; out vec4 colour; void main() { float r = length(p); if (r > 1.) discard; float a = (1. - r); colour = vec4(c.rgb, c.a * a * a * (3. - 2. * a)); }`;
/** What is written on the floor: a word that lies on some of its cubes. */
const WORD_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aHow; layout(location=2) in float aUp; uniform mat4 view; out vec2 on; flat out vec4 how; out vec2 q; void main() { q = vec2(gl_VertexID % 2, gl_VertexID / 2); how = aHow; on = vec2((aHow.x + 1. - q.x) / aHow.w, 1. - q.y); vec2 p = aAt.xy + aAt.zw * q; gl_Position = view * vec4(p.x, aUp + .05, p.y, 1.); gl_Position.z -= .0004 * gl_Position.w; }`;
const WORD_F = `in vec2 on, q; flat in vec4 how; out vec4 colour; uniform sampler2D letters; uniform vec4 ink; void main() { float a = texture(letters, on).r; vec2 e = min(q, 1. - q) * vec2(9., 5.); float paper = smoothstep(0., 1., min(e.x, e.y)); colour = vec4(ink.rgb, how.y * clamp(a * (.86 + .14 * how.z) + paper * (.055 + .16 * how.z), 0., 1.)); }`;
const BLUR = `in vec2 at; out vec4 colour; uniform sampler2D from; uniform vec2 way; void main() { vec2 u = at * .5 + .5; float s = texture(from, u).r * .204; s += (texture(from, u + way * 1.41).r + texture(from, u - way * 1.41).r) * .304 * .82; s += (texture(from, u + way * 3.29).r + texture(from, u - way * 3.29).r) * .15; colour = vec4(s, s, s, 1.); }`;

/** Something written on the floor: where it begins, how wide and how long it is, which word of the sheet, how much of it is there, how far it is pressed, and how high the floor is under it. */
export type Word = { x: number; z: number; up?: number; wide: number; long: number; which: number; there: number; pressed: number };
export type Guest = { x: number; z: number; /** How far round them the floor is in flower. */ ring: number; /** How much of them is on the floor. */ on: number };
const WORDS = 12;
export class Ground {
  readonly cubes = new Cubes(); private readonly gl: GL; private readonly floor: Program; private readonly spots: Program; private readonly words: Program; private readonly blur: Program; readonly petals: WebGLTexture; readonly lines: WebGLTexture; private readonly lit: WebGLTexture; private readonly rest: WebGLTexture; private readonly none: WebGLVertexArrayObject; private readonly round: WebGLVertexArrayObject; private readonly roundOf: WebGLBuffer; private readonly wordForm: WebGLVertexArrayObject; private readonly wordOf: WebGLBuffer; private readonly letters: WebGLTexture;
  private readonly high: Program; private readonly earth: WebGLTexture; private readonly relief: WebGLTexture; private readonly many: WebGLVertexArrayObject; private readonly manyOf: WebGLBuffer; private room = 1024; private fresh = true; /** What is not simply floor now, five numbers for each: which cube, from where to where, and of what it is. */ readonly list = { data: new Float32Array(1024 * 5) }; count = 0;
  /** The shadow of whoever walks: painted from where the light is, and then made soft. */ readonly cast: Easel; private readonly soft: Easel; castAt: [x: number, z: number, size: number, strength: number] = [0, 0, 1, 0]; /** Which way it falls for every step up, and how high the floor is that it was cast on. */ castOn: [x: number, z: number, on: number] = [0, 0, 0]; /** The brand's four colours on this floor, each as its petal, its foot and its line. */ kinds: readonly number[] = [];
  constructor(gl: GL, petals: WebGLTexture, lines: WebGLTexture, letters: WebGLTexture, earth: WebGLTexture) {
    this.earth = earth; this.high = program(gl, HIGH_V, HIGH_F); this.relief = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.relief); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG32F, KEPT_HIGH, KEPT_HIGH); for (const [what, how] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]] as const) gl.texParameteri(gl.TEXTURE_2D, what, how); this.manyOf = numbers(gl, this.room * 20, true); this.many = form(gl, [[this.manyOf, [{ at: 0, size: 4, step: 20, each: true }, { at: 1, size: 1, step: 20, from: 16, each: true }]]], SIDES);
    this.gl = gl; this.petals = petals; this.lines = lines; this.letters = letters; this.floor = program(gl, FLOOR_V, FLOOR_F); this.spots = program(gl, SPOT_V, SPOT_F); this.words = program(gl, WORD_V, WORD_F); this.blur = program(gl, WHOLE, BLUR);
    this.lit = sheet(gl, KEPT, KEPT, this.cubes.now, { small: false, sharp: true, repeat: true }); const o = new Uint8Array(PERIOD * PERIOD * 4); for (let i = 0; i < PERIOD * PERIOD; i++) o.set([Math.round(REST[i * 3] * 255), Math.round(REST[i * 3 + 1] * 255), REST[i * 3 + 2], 255], i * 4); this.rest = sheet(gl, PERIOD, PERIOD, o, { small: false, sharp: true, repeat: true }); this.none = form(gl, []);
    const pair = (list: WebGLBuffer) => form(gl, [[list, [{ at: 0, size: 4, step: 32, each: true }, { at: 1, size: 4, step: 32, from: 16, each: true }]]]); this.roundOf = numbers(gl, 64, true); this.round = pair(this.roundOf); this.wordOf = numbers(gl, WORDS * 36, true); this.wordForm = form(gl, [[this.wordOf, [{ at: 0, size: 4, step: 36, each: true }, { at: 1, size: 4, step: 36, from: 16, each: true }, { at: 2, size: 1, step: 36, from: 32, each: true }]]]); this.cast = easel(gl, 384, 384, { depth: true }); this.soft = easel(gl, 384, 384);
  }
  /** Makes the shadow soft: twice along and twice across. */
  soften() { const { gl, blur } = this; blur.use(); gl.bindVertexArray(this.none); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, 384, 384); for (const wide of [1.0, 1.9]) for (const [from, to, way] of [[this.cast, this.soft, [wide / 384, 0]], [this.soft, this.cast, [0, wide / 384]]] as const) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame); show(gl, 0, from.sheet, blur.at('from')); gl.uniform2f(blur.at('way'), way[0], way[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST); }
  /** How high everything is now goes to the card: only the rows that are not there yet. */
  private send(relief: Relief) { const { gl } = this; const { rows, data } = relief; if (this.fresh) { rows.fill(1); this.fresh = false; } gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.relief); for (let r = 0; r < KEPT_HIGH; r++) { if (!rows[r]) continue; let to = r; while (to + 1 < KEPT_HIGH && (rows[to + 1] || (to + 2 < KEPT_HIGH && rows[to + 2]))) to += 1; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r, KEPT_HIGH, to - r + 1, gl.RG, gl.FLOAT, data, r * KEPT_HIGH * 2); rows.fill(0, r, to + 1); r = to; } }
  /** The floor from here to the horizon. `grown` is how far the world has come up round `from`, and `dusk` how light the flowers are where nobody is. */
  paint(view: M44Like, eye: V3, t: number, light: Light, colours: Colours, before: Colours, turn: readonly [number, number, number], from: readonly [number, number], grown: number, guest: Guest, dusk: number, relief: Relief, gaze: readonly [number, number], lamps: readonly Lamp[]) {
    const { gl, cubes } = this; cubes.read(t); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.lit); if (cubes.fresh) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KEPT, KEPT, gl.RGBA, gl.UNSIGNED_BYTE, cubes.now); cubes.fresh = false; } this.send(relief);
    const list = (c: Colours) => [c.ground, c.line, c.open, c.shade, c.glows[1]].flat(); const [lampAt, lampOf] = [new Float32Array(LAMPS * 4), new Float32Array(LAMPS * 4)]; [...lamps].sort((a, b) => Math.hypot(a.at[0] - eye[0], a.at[2] - eye[2]) - a.round - Math.hypot(b.at[0] - eye[0], b.at[2] - eye[2]) + b.round).slice(0, LAMPS).forEach((one, i) => { lampAt.set([...one.at, one.round], i * 4); const k = one.kind * 12; lampOf.set([this.kinds[k], this.kinds[k + 1], this.kinds[k + 2], one.there], i * 4); });
    const dress = (p: Program) => { p.use(); show(gl, 0, this.petals, p.at('petals')); show(gl, 1, this.lines, p.at('lines')); show(gl, 2, this.lit, p.at('lit')); show(gl, 3, this.rest, p.at('rest')); show(gl, 4, this.cast.sheet, p.at('fell')); show(gl, 5, this.relief, p.at('relief')); gl.uniform4f(p.at('fellAt'), ...this.castAt); gl.uniform3f(p.at('fellOn'), ...this.castOn); gl.uniform4f(p.at('guest'), guest.x, guest.z, guest.ring, guest.on); gl.uniform4fv(p.at('kinds'), this.kinds); gl.uniform1f(p.at('dusk'), dusk); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform1f(p.at('t'), t); gl.uniform2f(p.at('from'), from[0], from[1]); gl.uniform1f(p.at('grown'), grown); gl.uniform2f(p.at('gaze'), ...gaze); gl.uniform4fv(p.at('lampAt'), lampAt); gl.uniform4fv(p.at('lampOf'), lampOf); shine(gl, p, light); gl.uniform4fv(p.at('now_'), list(colours)); gl.uniform4fv(p.at('then_'), list(before)); gl.uniform3f(p.at('turn'), ...turn); };
    if (this.count) { const { high: p } = this; dress(p); show(gl, 6, this.earth, p.at('earth')); gl.bindVertexArray(this.many); gl.bindBuffer(gl.ARRAY_BUFFER, this.manyOf); if (this.count > this.room) { this.room = this.count * 2; gl.bufferData(gl.ARRAY_BUFFER, this.room * 20, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.list.data, 0, this.count * 5); gl.drawElementsInstanced(gl.TRIANGLES, SIDES.length, gl.UNSIGNED_SHORT, 0, this.count); }
    const { floor: p } = this; dress(p); gl.bindVertexArray(this.none); gl.uniform1f(p.at('reach'), 3400); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** What is written on it. `of` is how many words the sheet has. */
  write(view: M44Like, list: readonly Word[], of: number, ink: readonly number[]) { const { gl, words: p } = this; const seen = list.filter((one) => one.there > 0.01).slice(0, WORDS); if (!seen.length) return; p.use(); gl.bindVertexArray(this.wordForm); gl.bindBuffer(gl.ARRAY_BUFFER, this.wordOf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(seen.flatMap((w) => [w.x, w.z, w.wide, w.long, w.which, w.there, w.pressed, of, w.up ?? 0]))); show(gl, 0, this.letters, p.at('letters')); gl.uniform4f(p.at('ink'), ink[0], ink[1], ink[2], 1); gl.uniformMatrix4fv(p.at('view'), false, view); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, seen.length); gl.depthMask(true); gl.disable(gl.BLEND); }
  /** `list` has eight numbers for each: its place and size, and its colour. */
  spot(view: M44Like, list: Float32Array, count: number, light = false) { if (!count) return; const { gl, spots: p } = this; p.use(); gl.bindVertexArray(this.round); gl.bindBuffer(gl.ARRAY_BUFFER, this.roundOf); gl.bufferData(gl.ARRAY_BUFFER, list.subarray(0, count * 8), gl.DYNAMIC_DRAW); gl.uniformMatrix4fv(p.at('view'), false, view); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, light ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); gl.depthMask(true); gl.disable(gl.BLEND); }
}
