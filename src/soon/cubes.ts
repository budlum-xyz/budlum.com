/**
 * The upper side of the ground: the small cubes of the site laid down, from
 * under somebody's feet to the horizon, each as high as it is. A cube is closed, or its four petals are open, or it is
 * in flower as in the brand's kit: the same four petals again, each time turned
 * a little further, eight of them and then sixteen. That is also how one comes
 * into flower when somebody is near. Its line, its petals, their stroke and how
 * light they are come out of the design file as they are drawn there.
 */
import { easel, form, numbers, program, sheet, show, WHOLE, type Easel, type GL, type M44Like, type Program } from './gl.ts';
import { LIGHT, shine, type Light } from './light.ts';
import type { Floor as Colours } from './look.ts';
import { clamp, smooth, type V3 } from './math.ts';
import { TOLD, type Land, type Reach } from './land.ts';
import { CELL, PERIOD, REST, TIP } from './plan.ts';
import { curve, type Curve } from './time.ts';

/** So many cubes each way are kept in mind; further away nobody sees them open. */
const KEPT = 128; const KEEPS = 1e9; /** And so many things go on in one of them at a time. */ const LAYERS = 6;
type Lit = { c: number; r: number; from: number; hold: number; to: number; part: number; /** How far it comes into flower, and in which of the four colours; less than nothing is its own. */ flower: number; kind: number; /** It is not the floor that opens there, but what stands or hangs over it. */ up: boolean };
export type Way = { part?: number; hold?: number; over?: boolean; flower?: number; kind?: number; up?: boolean };
/** Which cubes are open, and how far. The timing is the one of the site. */
export class Cubes {
  /** What goes on in each cube. Each runs to its own end, so that a second press does not break off the first. */ private lit = new Map<string, Lit[]>(); /** First the floor, and then what is over it. */ readonly now = new Uint8Array(KEPT * KEPT * 8); fresh = true; private shown = new Set<number>();
  bloom(c: number, r: number, t: number, { part = 1, hold = 0.3, over = false, flower = 0, kind = -1, up = false }: Way = {}) { const key = `${c} ${r}${up ? ' up' : ''}`; const all = this.lit.get(key); const one: Lit = { c, r, from: t, hold, to: t + 1.1 + hold, part, flower, kind, up }; if (!all) { this.lit.set(key, [one]); return; } if (all.some((had) => had.hold >= KEEPS || (!over && t < had.to))) return; all.push(one); if (all.length > LAYERS) all.shift(); }
  /** Somebody steps on a place. */
  step(x: number, z: number, t: number, part = 1, up = false) { this.bloom(Math.floor(x / CELL), Math.floor(z / CELL), t, { part, hold: 0.12, over: true, up }); }
  /** Somebody comes down on what is there: it opens as far as it goes on, and nothing under it does. */
  over(all: readonly Reach[], t: number, far: number) { for (const { c, r, d, up } of all) this.bloom(c, r, t + d * 0.055, { part: 1 - d / (far * 1.15), hold: 0, over: true, up }); }
  /** How far what stands or hangs over a cube of the floor is open. */
  above(c: number, r: number): number { return this.now[KEPT * KEPT * 4 + (((r % KEPT) + KEPT) % KEPT * KEPT + (((c % KEPT) + KEPT) % KEPT)) * 4] / 255; }
  /** Somebody comes down on it: like a drop into water. */
  wave(x: number, z: number, t: number, far = 7.3) { const c = Math.floor(x / CELL); const r = Math.floor(z / CELL); for (let j = Math.ceil(-far); j <= far; j++) for (let i = Math.ceil(-far); i <= far; i++) { const d = Math.hypot(i, j); if (d < far) this.bloom(c + i, r + j, t + d * 0.055, { part: 1 - d / (far * 1.15), hold: 0, over: true }); } }
  /** A flower stands there: its cube flowers under it until it goes. */
  keep(x: number, z: number, t: number, kind: number) { const [c, r] = [Math.floor(x / CELL), Math.floor(z / CELL)]; this.lit.set(`${c} ${r}`, [{ c, r, from: t, hold: KEEPS, to: 2 * KEEPS, part: 1, flower: 1, kind, up: false }]); }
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
      const { c, r, up } = all[0]; const i = ((up ? KEPT * KEPT : 0) + (((r % KEPT) + KEPT) % KEPT) * KEPT + (((c % KEPT) + KEPT) % KEPT)) * 4; this.write(i, Math.round((1 - dark) * 255)); this.write(i + 1, Math.round(clamp(sizes / sum / 1.275) * 255)); this.write(i + 2, Math.round(clamp(flower) * 255)); this.write(i + 3, kind + 1); this.shown.add(i); before.delete(i);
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

/** What is told of each piece of the ground: its first cube, how wide and how long it is; how high the four beside it are, left, right, before and behind; how high it is and how high the shadow is over it; and what is on it. */
export const PIECE_IN = `layout(location=0) in vec4 aBox; layout(location=1) in vec4 aBy; layout(location=2) in vec2 aHigh; layout(location=3) in vec4 aHow;`;
/**
 * A block with nothing on it: everything under the floor is made of them, and
 * they are of the colour of the floor. `f` is a place on one side of it, `n`
 * where that side looks, and `s` and `u` which way `f` goes there. Its edges are
 * rounded, and that and the light on it are all one sees of it.
 */
export const PLAIN = `vec3 plain(vec2 f, vec3 n, vec3 s, vec3 u, float px, float dice, vec3 ground, vec3 opened) {
  float fine = 1. - smoothstep(.16, .62, px), dark = 1. - dot(ground, vec3(.3, .6, .1)); vec2 e = f - .5, b = smoothstep(.37, .5, abs(e)) * sign(e) * fine; float lit = .5 + .5 * dot(normalize(n + .75 * (b.x * s + b.y * u)), normalize(vec3(moon.x, .9, moon.z)));
  vec3 c = (ground * mix(.68, .99, lit) + (1. - ground) * opened * (.07 + .17 * lit) * dark) * (.88 + .24 * dice); float edge = .5 - max(abs(e.x), abs(e.y)); return c * (1. - mix(.20, .62, dark) * (1. - smoothstep(px * .4, px * 1.2 + .035, edge)) * mix(.4, 1., fine));
}`;
/** A side of a cube as it lies in the floor: its lines and its petals, on the colour of the ground. */
export const DRAWN = `vec3 drawn(vec2 u, vec2 dx, vec2 dy, float lit, vec3 ground, vec4 line, vec3 opened) { float fine = 1. - smoothstep(.16, .62, max(length(dx), length(dy))); vec3 c = mix(ground, opened, .10 + .08 * lit); c = mix(c, opened, .42 * mix(.46, textureGrad(petals, u, dx, dy).g, fine)); return mix(c, line.rgb, min(1., line.a * 2.6) * mix(.17, textureGrad(lines, u, dx, dy).r, fine)) * mix(.80, 1.10, lit); }`;
/** When the ground gets another colour, one cube after another turns over, from where somebody stands to the horizon, and with each of them all that is under it: whether that at a place has. */
export const TURNS = `uniform vec4 now_[5], then_[5]; uniform vec3 turn; float turned_(vec2 mid) { return step(distance(mid, turn.xy) + noted(ivec2(floor(mid / ${CELL.toFixed(2)})), 5) * 14., turn.z); }`;
/** And how the shadow of whoever walks falls on it: on what is higher it lies nearer to the light. */
export const FELL = `uniform sampler2D fell; uniform vec4 fellAt; uniform float stands; float fellOn(vec3 p) { vec2 q = (p.xz + vec2(.07, -.6) * (p.y - stands) - fellAt.xy) / fellAt.z + .5; return q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1. ? texture(fell, q).r * fellAt.w : 0.; }`;
const FLOOR_V = `${PIECE_IN} uniform mat4 view; out vec3 at; flat out vec4 box, by, how; flat out vec2 high; void main() { vec2 q = vec2(gl_VertexID % 2, gl_VertexID / 2); vec2 p = (aBox.xy + q * aBox.zw) * ${CELL.toFixed(2)} + (q - .5) * .06; at = vec3(p.x, aHigh.x, p.y); box = aBox; by = aBy; how = aHow; high = aHigh; gl_Position = view * vec4(at, 1.); }`;
const SPARKLE = `float sparkle(vec2 p) { p = abs(p); if (p.x < p.y) p = p.yx; return p.x > .9163 ? length(p - vec2(.9163, 0.)) - .0837 : .8326 - length(p - .9163); }`;
const [C, P] = [CELL.toFixed(2), PERIOD.toFixed(1)];
const FLOOR_F = `in vec3 at; flat in vec4 box, by, how; flat in vec2 high; out vec4 colour; uniform vec3 eye; uniform sampler2D lines, lit, rest; uniform vec2 odd; uniform vec4 guest; uniform float t, grown, dusk; uniform vec2 from; uniform vec4 pool;
${NOTED}
${SPARKLE}
${LIGHT}
${FLOWER}
${PLAIN}
${FELL}
${TURNS}
struct Cube { float open, flower, near, lit, size; int kind; };
/** How far a cube is open, and how far it is in flower. */
Cube cubeAt(vec2 cell) {
  Cube k; vec3 r = texelFetch(rest, ivec2(mod(cell, ${P})), 0).rgb; vec2 mid = (cell + .5) * ${C}; float far = distance(mid, guest.xy); vec2 bed = floor(mid / ${(PERIOD * CELL).toFixed(2)}); float edge = sparkle((mid / ${(PERIOD * CELL).toFixed(2)} - bed - .5) * ${(PERIOD / TIP).toFixed(5)}) * ${(TIP * CELL).toFixed(2)}; float dice = noted(ivec2(cell), 21); float there = smoothstep(0., 26., grown - distance(mid, from));
  k.kind = int(r.b * 255. + .5); if (mod(bed.x + bed.y + mix(odd.y, odd.x, turned_(mid)), 2.) > .5 && k.kind != 1 && k.kind != 2) k.kind = 3 - k.kind; k.near = guest.w * (1. - smoothstep(26., 150., far + dice * 24.));
  // A garden comes out to meet whoever comes near: one cube after another flowers, further and further from it. And round whoever stands still the floor does so by itself.
  float pour = (1. - smoothstep(2., 34., max(edge, 0.) + dice * 26.)) * guest.w * (1. - smoothstep(24., 72., far + dice * 26.)); float ring = guest.w * smoothstep(0., 20., guest.z - far - dice * 15.); float more = max(pour, ring);
  k.flower = max(r.g, more * (dice > .78 ? 1. : dice > .42 ? .56 : 0.)) * there; k.open = max(r.r, smoothstep(0., .3, more)) * there; k.lit = 0.; k.size = 1.;
  if (distance(mid, eye.xz) < 390.) { vec4 l = texelFetch(lit, ivec2(mod(cell, ${KEPT}.)) + ivec2(0, high.y < -150. ? ${KEPT} : 0), 0); k.lit = l.r; k.size = max(.05, l.g * 1.275); if (l.b > k.flower) { k.flower = l.b; k.near = max(k.near, .8); if (l.a > 0.) k.kind = int(l.a * 255. + .5) - 1; } } return k;
}
void main() {
  vec2 c = at.xz / ${C}; bool alone = box.z < 1.5, under = how.x > .5; vec2 cell = alone ? box.xy : floor(c); vec2 f = c - cell; vec2 dx = dFdx(c), dy = dFdy(c); vec3 way = at - eye; float d = length(way); vec2 mid = (cell + .5) * ${C}; /* Where nobody has come yet nothing is there but light. */ if (distance(mid, from) > grown) discard;
  float over = turned_(mid); vec4 ground = mix(then_[0], now_[0], over), line = mix(then_[1], now_[1], over), opened = mix(then_[2], now_[2], over), shade = mix(then_[3], now_[3], over), glow = mix(then_[4], now_[4], over);
  float px = max(length(dx), length(dy)); float fine = 1. - smoothstep(.16, .62, px); vec3 g = ground.rgb; float n = seenAt(at.xz);
  // Close to a garden the ground is a little lighter, as in the corners of a page.
  vec2 b = (fract(at.xz / ${(PERIOD * CELL).toFixed(2)}) - .5) * ${(PERIOD / TIP).toFixed(5)}; float edge = sparkle(b) * ${(TIP * CELL).toFixed(2)}; float there = smoothstep(0., 26., grown - distance(mid, from)); g = mix(g, glow.rgb, glow.a * .8 * exp(-max(edge, 0.) / 34.) * there);
  // The lines, as fine and as faint as on the site.
  float seen = exp(-d / 560.); g = mix(g, line.rgb, min(1., line.a * mix(1.1, 1.9, fine)) * mix(.17, textureGrad(lines, f, dx, dy).r, fine) * seen);
  Cube k = cubeAt(cell); if (alone) { float kind = floor((how.z + 1.) * .5) - 1.; if (how.y > -.5) k.open = how.y; if (how.z > -.5) { k.flower = how.z - 2. * (kind + 1.); k.near = max(k.near, .8); } if (kind > -.5) k.kind = int(kind); } float full = mix(.46, textureGrad(petals, f, dx, dy).g, fine);
  // The large star lies on the floor as the moon does on water: here and there a cube has it.
  float rough = mix(.16, 1., fine); vec3 tilt = normalize(vec3((noted(ivec2(cell), 11) - .5) * .30 * rough, 1., (noted(ivec2(cell), 12) - .5) * .42 * rough)); vec3 back = reflect(normalize(vec3(mid.x, 0., mid.y) - eye), tilt); float hits = 1.5 * pow(max(dot(back, normalize(moon)), 0.), 34.) * (.72 + .28 * sin(t * (.7 + noted(ivec2(cell), 13) * 1.3) + noted(ivec2(cell), 14) * 6.28 * rough)) * mix(.5, 1., fine);
  float e = smoothstep(.12, .55, k.flower), s = smoothstep(.55, 1., k.flower); g = mix(g, opened.rgb, min(1., opened.a * mix(1.18, 1.8, k.near)) * k.open * full * (1. - e)); g = mix(g, mix(opened.rgb, airUnder.rgb, .35), clamp(hits * airUnder.a, 0., .85) * full * (1. - e));
  if (k.lit > .004) { vec2 u = (f - .5) / k.size + .5; vec2 in_ = step(vec2(0.), u) * step(u, vec2(1.)); g = mix(g, opened.rgb, min(1., opened.a * 2.3) * k.lit * textureGrad(petals, u, dx / k.size, dy / k.size).g * in_.x * in_.y * (1. - e)); }
  // Cubes in flower. Those beside this one reach over its edge, and which of two lies above is always the same.
  float low = mix(.34, 1., dusk); vec2 o = f - .5; float own = noted(ivec2(cell), 31); vec3 bloom = g; float some = e;
  if (e > .001) { vec3 paper = kinds[k.kind * 3 + 2].rgb * mix(low * .5, .62, k.near); bloom = mix(bloom, paper, .62 * e); }
  if (fine > .002) {
    Cube side[2]; vec2 to[2]; float lies[2]; for (int i = 0; i < 2; i++) { vec2 way_ = i == 0 ? vec2(sign(o.x), 0.) : vec2(0., sign(o.y)); float out_ = i == 0 ? abs(o.x) : abs(o.y); to[i] = way_; lies[i] = -1.; if (out_ < .30) continue; float by_ = i == 0 ? (o.x < 0. ? by.x : by.y) : (o.y < 0. ? by.z : by.w); if (abs(by_ - high.x) > .7) continue; side[i] = cubeAt(cell + way_); lies[i] = side[i].flower > .12 ? noted(ivec2(cell + way_), 31) : -1.; }
    for (int pass = 0; pass < 3; pass++) { if (pass == 1) { if (e > .001) { int j = k.kind * 3; flower(bloom, o, e, s, kinds[j].rgb, kinds[j + 1].rgb, kinds[j + 2].rgb, mix(low, 1., k.near) * (.90 + .16 * noted(ivec2(cell), 33)), dx, dy); } continue; }
      for (int i = 0; i < 2; i++) { if (lies[i] < 0. || (lies[i] > own) != (pass == 2)) continue; float e_ = smoothstep(.12, .55, side[i].flower); int j = side[i].kind * 3; flower(bloom, o - to[i], e_, smoothstep(.55, 1., side[i].flower), kinds[j].rgb, kinds[j + 1].rgb, kinds[j + 2].rgb, mix(low, 1., side[i].near) * (.90 + .16 * noted(ivec2(cell + to[i]), 33)), dx, dy); some = max(some, e_); } }
  }
  vec3 flat_ = mix(g, mix(kinds[k.kind * 3].rgb, kinds[k.kind * 3 + 1].rgb, .42) * mix(low, 1., k.near), .84 * e); g = mix(flat_, bloom, fine);
  if (alone || under) {
    vec2 in_ = c - box.xy; if (under) g = plain(f, vec3(0., 1., 0.), vec3(1., 0., 0.), vec3(0., 0., 1.), px, noted(ivec2(cell), 52), ground.rgb, opened.rgb) * mix(.55, 1., smoothstep(-110., 0., at.y));
    // What stands beside it takes some of its light, and more in a corner.
    vec4 far = vec4(in_.x, box.z - in_.x, in_.y, box.w - in_.y); vec4 shut = smoothstep(vec4(.2), vec4(11.), by - high.x) * exp(-far * 2.4); g *= (1. - .5 * shut.x) * (1. - .5 * shut.y) * (1. - .5 * shut.z) * (1. - .5 * shut.w);
    g = mix(g, shade.rgb, shade.a * .8 * smoothstep(-1.4, 1.4, high.y - far.w * ${(CELL / 0.6).toFixed(3)} - high.x)); if (!under) g = mix(g, opened.rgb, clamp(how.w, 0., 1.) * mix(.45, full, .7));
  }
  // A light goes along with whoever walks, and their shadow.
  float by_ = max(0., 1. - distance(at.xz, pool.xy) / pool.z); g = mix(g, glow.rgb, pool.w * by_ * by_ * (3. - 2. * by_)); g = mix(g, shade.rgb, shade.a * fellOn(at));
  g = mix(ground.rgb, g, mix(.55, 1., n)); g = lamped(g, at, vec3(0., 1., 0.)); g = aired(g, way); g += (noted(ivec2(gl_FragCoord.xy), 77) - .5) / 255. * 1.6; colour = vec4(g, 1.);
}`;
/** Shadows and pools of light that lie on the floor: one soft round each. */
const SPOT_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aColour; uniform mat4 view; out vec2 p; out vec4 c; void main() { p = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.; c = aColour; gl_Position = view * vec4(aAt.x + p.x * aAt.w, aAt.y, aAt.z + p.y * aAt.w, 1.); gl_Position.z -= .0002 * gl_Position.w; }`;
const SPOT_F = `in vec2 p; in vec4 c; out vec4 colour; void main() { float r = length(p); if (r > 1.) discard; float a = (1. - r); colour = vec4(c.rgb, c.a * a * a * (3. - 2. * a)); }`;
/** What is written on the floor: a word that lies on some of its cubes. */
const WORD_V = `layout(location=0) in vec4 aAt; layout(location=1) in vec4 aHow; uniform mat4 view; uniform float many; out vec2 on; flat out vec4 how; out vec2 q; void main() { q = vec2(gl_VertexID % 2, gl_VertexID / 2); how = aHow; on = vec2((aHow.x + 1. - q.x) / many, 1. - q.y); vec2 p = aAt.xy + aAt.zw * q; gl_Position = view * vec4(p.x, aHow.w + .05, p.y, 1.); gl_Position.z -= .0004 * gl_Position.w; }`;
const WORD_F = `in vec2 on, q; flat in vec4 how; out vec4 colour; uniform sampler2D letters; uniform vec4 ink; void main() { float a = texture(letters, on).r; vec2 e = min(q, 1. - q) * vec2(9., 5.); float paper = smoothstep(0., 1., min(e.x, e.y)); colour = vec4(ink.rgb, how.y * clamp(a * (.86 + .14 * how.z) + paper * (.055 + .16 * how.z), 0., 1.)); }`;
const BLUR = `in vec2 at; out vec4 colour; uniform sampler2D from; uniform vec2 way; void main() { vec2 u = at * .5 + .5; float s = texture(from, u).r * .204; s += (texture(from, u + way * 1.41).r + texture(from, u - way * 1.41).r) * .304 * .82; s += (texture(from, u + way * 3.29).r + texture(from, u - way * 3.29).r) * .15; colour = vec4(s, s, s, 1.); }`;

/** Something written on the floor: where it begins, how wide and how long it is, which word of the sheet, how much of it is there, and how far it is pressed. */
export type Word = { x: number; /** How high it lies. */ y: number; z: number; wide: number; long: number; which: number; there: number; pressed: number };
export type Guest = { x: number; z: number; /** How far round them the floor is in flower. */ ring: number; /** How much of them is on the floor. */ on: number; /** The light that goes along with them: where it is, how wide, and how strong. */ pool: readonly [x: number, z: number, wide: number, strong: number] };
const WORDS = 18;
/** How what is told of a piece is read. */
export const piecesIn = [{ at: 0, size: 4, step: TOLD * 4, each: true }, { at: 1, size: 4, step: TOLD * 4, from: 16, each: true }, { at: 2, size: 2, step: TOLD * 4, from: 32, each: true }, { at: 3, size: 4, step: TOLD * 4, from: 40, each: true }];
export class Ground {
  readonly cubes = new Cubes(); private readonly gl: GL; /** The pieces of the ground that are painted now. */ readonly told: WebGLBuffer; private room = 4096; private readonly pieces: WebGLVertexArrayObject; /** How high the ground is that somebody's shadow falls on. */ stands = 0; private readonly floor: Program; private readonly spots: Program; private readonly words: Program; private readonly blur: Program; readonly petals: WebGLTexture; readonly lines: WebGLTexture; private readonly lit: WebGLTexture; private readonly rest: WebGLTexture; private readonly none: WebGLVertexArrayObject; private readonly round: WebGLVertexArrayObject; private readonly roundOf: WebGLBuffer; private readonly wordForm: WebGLVertexArrayObject; private readonly wordOf: WebGLBuffer; private readonly letters: WebGLTexture;
  /** The shadow of whoever walks: painted from where the light is, and then made soft. */ readonly cast: Easel; private readonly soft: Easel; castAt: [x: number, z: number, size: number, strength: number] = [0, 0, 1, 0]; /** The brand's four colours on this floor, each as its petal, its foot and its line. */ kinds: readonly number[] = [];
  constructor(gl: GL, petals: WebGLTexture, lines: WebGLTexture, letters: WebGLTexture) {
    this.gl = gl; this.petals = petals; this.lines = lines; this.letters = letters; this.floor = program(gl, FLOOR_V, FLOOR_F); this.spots = program(gl, SPOT_V, SPOT_F); this.words = program(gl, WORD_V, WORD_F); this.blur = program(gl, WHOLE, BLUR);
    this.lit = sheet(gl, KEPT, KEPT * 2, this.cubes.now, { small: false, sharp: true, repeat: true }); const o = new Uint8Array(PERIOD * PERIOD * 4); for (let i = 0; i < PERIOD * PERIOD; i++) o.set([Math.round(REST[i * 3] * 255), Math.round(REST[i * 3 + 1] * 255), REST[i * 3 + 2], 255], i * 4); this.rest = sheet(gl, PERIOD, PERIOD, o, { small: false, sharp: true, repeat: true }); this.none = form(gl, []);
    const pair = (list: WebGLBuffer) => form(gl, [[list, [{ at: 0, size: 4, step: 32, each: true }, { at: 1, size: 4, step: 32, from: 16, each: true }]]]); this.roundOf = numbers(gl, 64, true); this.round = pair(this.roundOf); this.wordOf = numbers(gl, WORDS * 32, true); this.wordForm = pair(this.wordOf); this.cast = easel(gl, 384, 384, { depth: true }); this.soft = easel(gl, 384, 384); this.told = numbers(gl, 4096, true); this.pieces = form(gl, [[this.told, piecesIn]]);
  }
  /** Makes the shadow soft: twice along and twice across. */
  soften() { const { gl, blur } = this; blur.use(); gl.bindVertexArray(this.none); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, 384, 384); for (const wide of [1.0, 1.9]) for (const [from, to, way] of [[this.cast, this.soft, [wide / 384, 0]], [this.soft, this.cast, [0, wide / 384]]] as const) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame); show(gl, 0, from.sheet, blur.at('from')); gl.uniform2f(blur.at('way'), way[0], way[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.DEPTH_TEST); }
  /** What is to be painted of the ground in this picture. */
  tell(land: Land) { const { gl } = this; const long = land.many * TOLD * 4; gl.bindBuffer(gl.ARRAY_BUFFER, this.told); if (long > this.room) { this.room = long * 2; gl.bufferData(gl.ARRAY_BUFFER, this.room, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, land.data, 0, land.many * TOLD); }
  /** Whose shadow lies on the ground, and on whatever is under it. */
  shaded(p: Program, unit: number) { const { gl } = this; show(gl, unit, this.cast.sheet, p.at('fell')); gl.uniform4f(p.at('fellAt'), ...this.castAt); gl.uniform1f(p.at('stands'), this.stands); }
  /** Whether the beds have each other's colours, for the land begins in another one of them; and whether they had. */ odd: readonly [now: number, before: number] = [0, 0];
  /** Which colours the ground has, which it had before, and how far round where the new ones have come. */
  colours(now: Colours, before: Colours, turn: readonly [number, number, number]) { const list = (c: Colours) => [c.ground, c.line, c.open, c.shade, c.glows[1]].flat(); this.now_ = [list(now), list(before), turn]; } private now_: readonly [readonly number[], readonly number[], readonly [number, number, number]] = [[], [], [0, 0, 0]];
  turned(p: Program) { const { gl, now_: [now, before, turn] } = this; gl.uniform4fv(p.at('now_'), now); gl.uniform4fv(p.at('then_'), before); gl.uniform3f(p.at('turn'), ...turn); }
  /** The floor from here to the horizon. `grown` is how far the world has come up round `from`, and `dusk` how light the flowers are where nobody is. */
  paint(view: M44Like, eye: V3, t: number, light: Light, from: readonly [number, number], grown: number, guest: Guest, dusk: number, land: Land) {
    const { gl, cubes, floor: p } = this; cubes.read(t); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.lit); if (cubes.fresh) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KEPT, KEPT * 2, gl.RGBA, gl.UNSIGNED_BYTE, cubes.now); cubes.fresh = false; }
    p.use(); gl.bindVertexArray(this.pieces); show(gl, 0, this.petals, p.at('petals')); show(gl, 1, this.lines, p.at('lines')); show(gl, 2, this.lit, p.at('lit')); show(gl, 3, this.rest, p.at('rest')); this.shaded(p, 4); gl.uniform4f(p.at('guest'), guest.x, guest.z, guest.ring, guest.on); gl.uniform4f(p.at('pool'), ...guest.pool); gl.uniform4fv(p.at('kinds'), this.kinds); gl.uniform1f(p.at('dusk'), dusk); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), eye[0], eye[1], eye[2]); gl.uniform1f(p.at('t'), t); gl.uniform2f(p.at('from'), from[0], from[1]); gl.uniform1f(p.at('grown'), grown); gl.uniform2f(p.at('odd'), this.odd[0], this.odd[1]); shine(gl, p, light);
    this.turned(p); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, land.many);
  }
  /** What is written on it. `of` is how many words the sheet has. */
  write(view: M44Like, list: readonly Word[], of: number, ink: readonly number[]) { const { gl, words: p } = this; const seen = list.filter((one) => one.there > 0.01).slice(0, WORDS); if (!seen.length) return; p.use(); gl.bindVertexArray(this.wordForm); gl.bindBuffer(gl.ARRAY_BUFFER, this.wordOf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(seen.flatMap((w) => [w.x, w.z, w.wide, w.long, w.which, w.there, w.pressed, w.y]))); show(gl, 0, this.letters, p.at('letters')); gl.uniform4f(p.at('ink'), ink[0], ink[1], ink[2], 1); gl.uniform1f(p.at('many'), of); gl.uniformMatrix4fv(p.at('view'), false, view); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, seen.length); gl.depthMask(true); gl.disable(gl.BLEND); }
  /** `list` has eight numbers for each: its place and size, and its colour. */
  spot(view: M44Like, list: Float32Array, count: number, light = false) { if (!count) return; const { gl, spots: p } = this; p.use(); gl.bindVertexArray(this.round); gl.bindBuffer(gl.ARRAY_BUFFER, this.roundOf); gl.bufferData(gl.ARRAY_BUFFER, list.subarray(0, count * 8), gl.DYNAMIC_DRAW); gl.uniformMatrix4fv(p.at('view'), false, view); gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, light ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); gl.depthMask(true); gl.disable(gl.BLEND); }
}
