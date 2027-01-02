/**
 * What stands upright, far out in the garden, as houses do: the name, in the
 * letters of the brand's own font and built of its cubes, under the star; Bud's
 * face, which sees whoever comes; and a heart. All of them are walls that one
 * can walk round, stand under, and run into. Their cubes are those of the
 * floor: some are lit, those that somebody is near come into flower, and a
 * knock goes over them in rings.
 */
import { FLOWER, NOTED } from './cubes.ts';
import { form, numbers, program, show, type GL, type M44Like, type Program } from './gl.ts';
import { LIGHT, shine, type Light } from './light.ts';
import { clamp, noted, type V3 } from './math.ts';
import { CELL, HERE, SPAN } from './plan.ts';

/** The letters as the wordmark has them, twenty-four cubes high; every row is a number, one bit for each cube, its left the highest. */
const LETTERS: Record<string, readonly [wide: number, rows: string]> = {
  b: [30, '3800ff00 3803ffc0 3807ffe0 381f81f8 381e0078 383c003c 3878001e 3870000e 38f0000f 38e00007 38e00007 38e00007 38e00007 38e00007 38e00007 3cf0000f 3c70000e 3e78001e 3f3c003c 3f9e0078 3fff81f0 3fffffe0 3fffffc0 3ffffe00'],
  u: [24, 'e00007 e00007 e00007 e00007 e00007 e00007 e00007 e00007 e00007 e00007 e00007 e00007 e00007 e00007 e00007 f0000f f0000f f8001f fc003f fe007f ff81ff ffffff ffffff ffffff'],
  d: [30, '3fc007 fff007 1fff807 7e07e07 7801e07 f000f07 1e000787 1c000387 3c0003c7 380001c7 380001c7 380001c7 380001c7 380001c7 380001c7 3c0003cf 1c00038f 1e00079f f000f3f 7801e7f 3e07fff 1ffffff ffffff 1fffff'],
  l: [30, '38000000 38000000 38000000 38000000 38000000 38000000 38000000 38000000 38000000 38000000 38000000 38000000 38000000 38000000 38000000 3c000000 3c000000 3e000000 3f000000 3f800000 3fe00000 3fffffff 3fffffff 3fffffff'],
  m: [30, '3fffffff 3fffffff 3fffffff 3fe1e1ff 3f81e07f 3f01e03f 3e01e01f 3c01e00f 3c01e00f 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007 3801e007'],
};
const HEART = ['..###...###..', '.#####.#####.', '#############', '#############', '#############', '#############', '.###########.', '..#########..', '...#######...', '....#####....', '.....###.....', '......#......'];
/** Bud's own face: two eyes of cubes and a mouth, on a wall that has room for them to look round. */
const FACE = { wide: 30, high: 17, left: 9, top: 6 } as const;

export type Name = 'budlum' | 'bud' | 'heart';
/** A wall: where its middle stands, which way it looks, how large its cubes are (where they are larger than those of the floor each is made of as many of them as it takes), how deep it is, and which cubes it has: 0 is none, and else one more than its colour. */
export type Tower = { name: Name; x: number; z: number; yaw: number; size: number; deep: number; cols: number; rows: number; grid: Uint8Array; /** Which way it is written, and where it looks. */ along: readonly [number, number]; ahead: readonly [number, number]; /** How far from its middle it reaches. */ wide: number };
function tower(name: Name, x: number, z: number, yaw: number, size: number, deep: number, cols: number, rows: number, fill: (c: number, r: number) => number): Tower { const grid = new Uint8Array(cols * rows); for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) grid[r * cols + c] = fill(c, r); return { name, x, z, yaw, size, deep, cols, rows, grid, along: [-Math.cos(yaw), Math.sin(yaw)], ahead: [-Math.sin(yaw), -Math.cos(yaw)], wide: (cols * size) / 2 }; }
/** `r` counts from the ground up. */
export function word(x: number, z: number, yaw: number): Tower {
  const text = 'budlum'; const gap = 6; const wide = [...text].reduce((n, one) => n + LETTERS[one][0] + gap, -gap); const rows = 24; const on = new Uint8Array(wide * rows); let from = 0; [...text].forEach((one, k) => { const [w, all] = LETTERS[one]; all.split(' ').forEach((row, down) => { const bits = Number.parseInt(row, 16); for (let c = 0; c < w; c++) if (Math.floor(bits / 2 ** (w - 1 - c)) % 2) on[(rows - 1 - down) * wide + from + c] = k + 1; }); from += w + gap; });
  return tower('budlum', x, z, yaw, CELL, 5 * CELL, wide, rows, (c, r) => { const kind = on[r * wide + c]; const dice = noted(c, r, 71); return kind ? 1 + (dice < 0.13 ? 3 : dice < 0.22 ? 0 : dice < 0.26 ? 2 : 1) : 0; });
}
export const bud = (x: number, z: number, yaw: number) => tower('bud', x, z, yaw, 3 * CELL, 12 * CELL, FACE.wide, FACE.high, (c, r) => ((c === 0 || c === FACE.wide - 1) && (r === FACE.high - 1) ? 0 : 3));
export const heart = (x: number, z: number, yaw: number) => tower('heart', x, z, yaw, 3 * CELL, 9 * CELL, 13, 12, (c, r) => (HEART[11 - r][c] === '#' ? 1 + (noted(c, r, 73) < 0.24 ? 1 : noted(c, r, 74) < 0.16 ? 0 : 3) : 0));

/** So far apart lie the places where something may stand, once one has left the first garden. */
const WILD = SPAN * 12;
/** Where everything stands. The name stands under the star, as far away as there is room for it in the picture. */
export class Town {
  readonly first: readonly Tower[]; private readonly far = new Map<string, Tower | null>(); private readonly reach: number; private readonly hx: number; private readonly hz: number; private readonly more: number;
  /** `out` is how many gardens further all of it stands, for the lots of a group have the room before it; and `home` how many gardens further the land is than the world that is painted. */
  constructor(narrow: boolean, out = 0, home: { readonly i: number; readonly j: number } = HERE) { const away = SPAN * ((narrow ? 13 : 7) + out); this.more = out * SPAN; this.hx = home.i * SPAN; this.hz = home.j * SPAN; this.reach = away; const at = (round: number, far: number): [number, number, number] => { const a = (round * Math.PI) / 180; return [Math.sin(a) * (far + this.more) - this.hx, Math.cos(a) * (far + this.more) - this.hz, a]; }; this.first = [word(0 - this.hx, away - this.hz, 0), bud(...at(57, 1480)), heart(...at(-61, 1500))]; }
  private wild(a: number, b: number): Tower | null {
    const key = `${a} ${b}`; const had = this.far.get(key); if (had !== undefined) return had; const x = (a + (noted(a, b, 91) - 0.5) * 0.5) * WILD; const z = (b + (noted(a, b, 92) - 0.5) * 0.5) * WILD; let made: Tower | null = null;
    /* Behind the name there is nothing but the sky. */ const behind = z > 0 && z < this.reach + 5200 && Math.abs(x) < 600 + z * 0.42; if (Math.hypot(x, z) > this.reach + 1500 && !behind && noted(a, b, 93) < 0.7) { const yaw = Math.atan2(x, z) + (noted(a, b, 94) - 0.5) * 1.2; const q = noted(a, b, 95); made = (q < 0.45 ? heart : q < 0.8 ? bud : word)(x - this.hx, z - this.hz, yaw); } this.far.set(key, made); if (this.far.size > 90) this.far.delete(this.far.keys().next().value as string); return made;
  }
  /** Nothing of it stands in anybody's way: the land belongs to the lots. */ away = false;
  /** Whatever somebody may run into there. */
  round(x: number, z: number, far: number): Tower[] { return this.away ? [] : this.seen(x, z, far); }
  /** Whatever can be seen from a place. */
  seen(x: number, z: number, far: number): Tower[] { const out = this.first.filter((one) => Math.hypot(one.x - x, one.z - z) < far + one.wide + 1400); const [a, b] = [Math.round((x + this.hx) / WILD), Math.round((z + this.hz) / WILD)]; for (let j = b - 1; j <= b + 1; j++) for (let i = a - 1; i <= a + 1; i++) { const one = this.wild(i, j); if (one && Math.hypot(one.x - x, one.z - z) < far + one.wide) out.push(one); } return out; }
  /** Whether a flower has no room there. */
  taken(x: number, z: number): boolean { for (const one of this.round(x, z, 60)) { const [dx, dz] = [x - one.x, z - one.z]; const u = dx * one.along[0] + dz * one.along[1]; const v = dx * one.ahead[0] + dz * one.ahead[1]; if (Math.abs(v) < one.deep / 2 + 9 && Math.abs(u) < one.wide + 9) return true; } return false; }
  /** Somebody as wide as `room` stands at a place, their feet at `y`: how far they are pushed out of a wall, and which. */
  hit(x: number, z: number, y: number, room: number, tall = 44): { x: number; z: number; wall: Tower; u: number; from: readonly [number, number] } | null {
    for (const one of this.round(x, z, 40)) {
      const [dx, dz] = [x - one.x, z - one.z]; const u = dx * one.along[0] + dz * one.along[1] + one.wide; const v = dx * one.ahead[0] + dz * one.ahead[1]; if (Math.abs(v) > one.deep / 2 + room || u < -room || u > one.wide * 2 + room || y > one.rows * one.size) continue;
      const low = Math.max(0, Math.floor((y + 1) / one.size)); const high = Math.min(one.rows - 1, Math.floor((y + tall) / one.size)); const solid = (c: number) => { if (c < 0 || c >= one.cols) return false; for (let r = low; r <= high; r++) if (one.grid[r * one.cols + c]) return true; return false; };
      let best: [number, number, number] | null = null; const [c0, c1] = [Math.floor((u - room) / one.size), Math.floor((u + room) / one.size)];
      for (let c = c0; c <= c1; c++) { if (!solid(c)) continue; let [a, b] = [c, c]; while (solid(a - 1) && a > c0 - 2) a -= 1; while (solid(b + 1) && b < c1 + 2) b += 1; const [l, r] = [a * one.size, (b + 1) * one.size]; const [nu, nv] = [clamp(u, l, r), clamp(v, -one.deep / 2, one.deep / 2)]; let [pu, pv] = [u - nu, v - nv]; let far = Math.hypot(pu, pv); if (far >= room) { c = b; continue; }
        if (far < 1e-4) { const side = v < 0 ? -1 : 1; const out = [[side * (one.deep / 2 - Math.abs(v)), 0], [0, u - l < r - u ? l - u : r - u]] as const; if (Math.abs(out[0][0]) < Math.abs(out[1][1])) { pv = Math.sign(out[0][0]) || 1; pu = 0; far = -Math.abs(out[0][0]); } else { pu = Math.sign(out[1][1]) || 1; pv = 0; far = -Math.abs(out[1][1]); } } else { pu /= far; pv /= far; }
        const push = room - far; if (!best || push > best[2]) best = [pu, pv, push]; c = b; }
      if (best) { const [pu, pv, push] = best; const [wx, wz] = [one.along[0] * pu + one.ahead[0] * pv, one.along[1] * pu + one.ahead[1] * pv]; return { x: x + wx * push, z: z + wz * push, wall: one, u, from: [wx, wz] }; }
    } return null;
  }
  /** How high the floor is there for somebody whose feet are at `y`: the upper side of the cubes that are under them, wherever nothing stands on those. */
  floor(x: number, z: number, y: number, step = 5, room = 3.4): number {
    let high = 0; for (const one of this.round(x, z, 10)) { const [dx, dz] = [x - one.x, z - one.z]; const u = dx * one.along[0] + dz * one.along[1] + one.wide; const v = dx * one.ahead[0] + dz * one.ahead[1]; if (Math.abs(v) > one.deep / 2 + room || u < -room || u > one.wide * 2 + room) continue; const solid = (c: number, r: number) => c >= 0 && c < one.cols && r >= 0 && r < one.rows && one.grid[r * one.cols + c] > 0;
      for (let c = Math.floor((u - room) / one.size); c <= Math.floor((u + room) / one.size); c++) for (let r = Math.min(one.rows - 1, Math.floor((y + step) / one.size) - 1); r >= 0; r--) { if (!solid(c, r) || solid(c, r + 1)) continue; high = Math.max(high, (r + 1) * one.size); break; } } return high;
  }
  /** On which of them somebody stands whose feet are at `y`, and how far along it. */
  under(x: number, z: number, y: number): { wall: Tower; u: number } | null { if (y < 2) return null; for (const wall of this.round(x, z, 10)) { const [dx, dz] = [x - wall.x, z - wall.z]; const u = dx * wall.along[0] + dz * wall.along[1] + wall.wide; const v = dx * wall.ahead[0] + dz * wall.ahead[1]; if (Math.abs(v) > wall.deep / 2 + 3.4 || u < -3.4 || u > wall.wide * 2 + 3.4) continue; const r = Math.round(y / wall.size); if (Math.abs(r * wall.size - y) > 2 || r < 1) continue; for (const c of [Math.floor(u / wall.size), Math.floor((u - 3.4) / wall.size), Math.floor((u + 3.4) / wall.size)]) if (c >= 0 && c < wall.cols && r <= wall.rows && wall.grid[(r - 1) * wall.cols + c] > 0) return { wall, u }; } return null; }
  /** Whether something small is in a wall there. */
  inside(x: number, y: number, z: number): boolean { return this.hit(x, z, y - 1, 0.2, 0.5) !== null; }
  /** How much of the way from one place to another is free, from nothing to one: for an eye that stands behind somebody. */
  free(a: V3, b: V3): number { const far = Math.hypot(b[0] - a[0], b[2] - a[2]); if (!this.round(a[0], a[2], far + 40).some((one) => Math.hypot(one.x - a[0], one.z - a[2]) < one.wide + one.deep + far + 40)) return 1; const steps = Math.max(14, Math.ceil(far / 5)); for (let i = 1; i <= steps; i++) { const k = i / steps; if (this.hit(a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k, a[1] + (b[1] - a[1]) * k - 4, 5, 8)) return Math.max(0.02, (i - 1.2) / steps); } return 1; }
}

const TOWER_V = `layout(location=0) in vec4 aCell; layout(location=1) in vec4 aBeside; uniform mat4 view; uniform vec3 eye; uniform vec4 place, axes, sizes, face; uniform vec4 looks; uniform float grown;
out vec2 f; out vec3 at; flat out vec3 n; flat out ivec2 cell; flat out int kind; flat out float lamp; flat out vec2 many; out vec2 on;
/** Whether a cube of Bud's wall is lit: his eyes, which look to a side, shut and laugh, and his mouth. */
bool budAt(ivec2 p) { ivec2 q = p - ivec2(face.x + looks.x, face.y + looks.y); if (q.y >= 0 && q.y < 7) for (int s = 0; s < 2; s++) { int x = q.x - s * 9; if (x < 0 || x > 2) continue; if (looks.z > 1.5) return q.y == (x == 1 ? 2 : 3); if (looks.z > .5) return q.y == 3; if (q.y == 0 || q.y == 6) return x == 1; if (q.y == 1 || q.y == 5) return true; return x != 1; }
  int m = q.x - 4; int wide = looks.w > .5 ? 1 : 0; if (m >= -wide && m < 4 + wide) { if (m == -wide || m == 3 + wide) return q.y == 5 - wide; if (wide == 1 && (m == 0 || m == 3)) return q.y == 5; return q.y == 6; } return false; }
void main() {
  int side = gl_VertexID / 4; vec2 q = vec2(gl_VertexID % 2, (gl_VertexID / 2) % 2); cell = ivec2(aCell.xy); kind = int(aCell.z); float s = sizes.x, deep = sizes.y; vec3 along = vec3(axes.x, 0., axes.y), ahead = vec3(axes.z, 0., axes.w); many = vec2(max(1., floor(s / ${CELL.toFixed(2)} + .5)));
  if ((side == 2 && aBeside.x > .5) || (side == 3 && aBeside.y > .5) || (side == 4 && aBeside.z > .5) || (side == 5 && aBeside.w > .5)) { gl_Position = vec4(2., 2., 2., 1.); return; }
  // They rise out of the ground one row after another.
  float up = smoothstep(0., 1., grown * 1.6 - aCell.y * .025 - aCell.w * .25); if (up <= .001) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 low = place.xyz + along * (aCell.x - sizes.z * .5) * s + vec3(0., aCell.y * s, 0.) ; vec3 p; if (side < 2) { float d = side == 0 ? 1. : -1.; n = ahead * d; p = low + along * q.x * s + vec3(0., q.y * s, 0.) + n * deep * .5; f = q; } else if (side < 4) { float d = side == 2 ? 0. : 1.; n = along * (d * 2. - 1.); p = low + along * d * s + vec3(0., q.y * s, 0.) + ahead * (q.x - .5) * deep; many.x = deep / ${CELL.toFixed(2)}; f = q; } else { float d = side == 4 ? 1. : 0.; n = vec3(0., d * 2. - 1., 0.); p = low + vec3(0., d * s, 0.) + along * q.x * s + ahead * (q.y - .5) * deep; many.y = deep / ${CELL.toFixed(2)}; f = q; }
  p.y -= (1. - up) * s * 3.; on = vec2(aCell.x + .5, aCell.y + .5) * s; lamp = side < 2 && sizes.w > .5 ? (budAt(ivec2(aCell.x, int(face.w) - 1 - int(aCell.y))) ? 1. : 0.) : -1.; at = p; gl_Position = view * vec4(p, 1.); }`;
const TOWER_F = `in vec2 f, on; in vec3 at; flat in vec3 n; flat in ivec2 cell; flat in int kind; flat in float lamp; flat in vec2 many; out vec4 colour; uniform vec3 eye; uniform sampler2D lines; uniform vec4 ground, knock, sizes; uniform vec4 guest; uniform float t, dusk, still;
${NOTED}
${LIGHT}
${FLOWER}
void main() {
  vec2 c = f * many; vec2 dx = dFdx(c), dy = dFdy(c); vec2 u = fract(c); ivec2 own = cell * 7 + ivec2(floor(c)) * 3 + ivec2(kind); float px = max(length(dx), length(dy)); float fine = 1. - smoothstep(.16, .62, px); float dice = noted(own, 61);
  int j = kind * 3; vec3 full = kinds[j].rgb, foot = kinds[j + 1].rgb, ink = kinds[j + 2].rgb; bool wall = lamp > -.5; if (!wall) { full = mix(full, vec3(.98, .99, .97), .22); foot = mix(foot, full, .34); } vec3 paper = wall ? mix(ground.rgb, foot, .13) : foot * .80;
  // Some are lit, as windows are, each in its own time.
  float beat = .5 + .5 * sin(t * still * (.18 + .3 * dice) + dice * 40.); float open = wall ? 0. : (1. - smoothstep(.60, .86, dice + .22 * beat));
  // Whoever is near is seen: there they flower. And a knock goes over them.
  float d = distance(on, guest.xy); float near = guest.w * (1. - smoothstep(18., 96., length(vec2(d, guest.z)) + dice * 26.)); float e = smoothstep(.15, .6, near), s = smoothstep(.55, 1., near); float late = t - knock.z - distance(on, knock.xy) / 190.; float ring = late > 0. && late < .8 ? sin(3.1416 * pow(late / .8, .6)) * knock.w * (1. - smoothstep(40., 320., distance(on, knock.xy))) : 0.; open = max(open, ring); if (ring > .5) e = max(e, (ring - .5) * 2.);
  float to = dot(n, normalize(vec3(moon.x, .5, moon.z))); float light = wall ? mix(.70, 1.12, clamp(to * .5 + .5, 0., 1.)) : mix(.92, 1.16, clamp(to * .5 + .5, 0., 1.)); vec3 g = mix(paper, wall ? foot : ink, (wall ? .30 : .55) * mix(.17, textureGrad(lines, u, dx, dy).r, fine)); g *= mix(.82, 1., u.y * step(abs(n.y), .5) + step(.5, abs(n.y)));
  float petal = mix(.46, textureGrad(petals, u, dx, dy).g, fine); g = mix(g, full * mix(1., 1.16, 1. - dusk), open * petal * (wall ? .5 : 1.) * (1. - e)); if (e > .001) { vec3 b = mix(g, foot, .5 * e); flower(b, (u - .5) / .74, e, s, full, foot, ink, 1., dx / .74, dy / .74); g = mix(mix(g, full * .82, .8 * e), b, fine); }
  if (lamp > .5) { vec3 lit = kinds[0].rgb * 1.18; g = mix(lit * mix(.86, 1.06, textureGrad(petals, u, dx, dy).r * fine + (1. - fine) * .7), lit * .82, textureGrad(lines, u, dx, dy).r * .55 * fine); light = 1.; } g *= light;
  vec3 way = at - eye; float far = length(way.xz); float air = 1. - exp(-pow(far / 3100., 1.4)); g = mix(g, horizon(way.xz), air * (lamp > .5 ? .35 : .74) * mix(1., .55, smoothstep(0., 260., at.y))); colour = vec4(g, 1.); }`;
const FACES = new Uint16Array([0, 1, 2, 3, 4, 5].flatMap((k) => [0, 1, 2, 1, 3, 2].map((i) => k * 4 + i)));
/** Light round what is lit, so far away that one sees nothing else of it. */
type Built = { form: WebGLVertexArrayObject; list: WebGLBuffer; count: number };
export type Seen = { x: number; y: number; z: number; /** How much of them is there. */ on: number };
export class Towers {
  private readonly gl: GL; private readonly wall: Program; private readonly built = new Map<Tower, Built>(); private readonly lines: WebGLTexture; private readonly petals: WebGLTexture; /** The last knock on each. */ private readonly knocks = new Map<Tower, [number, number, number, number]>(); private readonly faces = new Map<Tower, { x: number; y: number; next: number; blink: number; glad: number }>();
  constructor(gl: GL, petals: WebGLTexture, lines: WebGLTexture) { this.gl = gl; this.petals = petals; this.lines = lines; this.wall = program(gl, TOWER_V, TOWER_F); }
  private build(one: Tower): Built { const had = this.built.get(one); if (had) return had; const { gl } = this; const { cols, rows, grid } = one; const has = (c: number, r: number) => (c >= 0 && r >= 0 && c < cols && r < rows && grid[r * cols + c] ? 1 : 0); const list: number[] = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const kind = grid[r * cols + c]; if (kind) list.push(c, r, kind - 1, noted(c, r, 75), has(c - 1, r), has(c + 1, r), has(c, r + 1), has(c, r - 1)); } const cubes = numbers(gl, new Float32Array(list)); const made = { list: cubes, form: form(gl, [[cubes, [0, 1].map((at) => ({ at, size: 4, step: 32, from: at * 16, each: true }))]], FACES), count: list.length / 8 }; this.built.set(one, made); if (this.built.size > 12) { const [first] = this.built.keys(); this.built.delete(first); } return made; }
  /** Somebody ran into it, there: how far along it, and how high. */
  /** Other walls stand there from now on. */
  forget() { for (const { form, list } of this.built.values()) { this.gl.deleteVertexArray(form); this.gl.deleteBuffer(list); } this.built.clear(); this.knocks.clear(); this.faces.clear(); }
  knock(one: Tower, u: number, y: number, t: number, hard: number) { this.knocks.set(one, [u, y, t, clamp(0.45 + hard * 0.6)]); const face = this.faces.get(one); if (face) { face.blink = t + 0.3; face.glad = t + 3; } }
  /** Whether Bud is glad now. */
  glad(one: Tower, t: number) { return (this.faces.get(one)?.glad ?? 0) > t; }
  paint(view: M44Like, eye: V3, t: number, light: Light, list: readonly Tower[], kinds: readonly number[], ground: readonly number[], guest: Seen, dusk: number, still: boolean, grown: number) {
    if (!list.length || grown <= 0) return; const { gl, wall: p } = this; p.use(); show(gl, 0, this.petals, p.at('petals')); show(gl, 1, this.lines, p.at('lines')); gl.uniformMatrix4fv(p.at('view'), false, view); gl.uniform3f(p.at('eye'), ...eye); gl.uniform4fv(p.at('kinds'), kinds as number[]); gl.uniform4f(p.at('ground'), ground[0], ground[1], ground[2], 1); gl.uniform1f(p.at('t'), t); gl.uniform1f(p.at('dusk'), dusk); gl.uniform1f(p.at('still'), still ? 0 : 1); gl.uniform1f(p.at('grown'), grown); shine(gl, p, light);
    for (const one of list) {
      const made = this.build(one); const [dx, dz] = [guest.x - one.x, guest.z - one.z]; const u = dx * one.along[0] + dz * one.along[1] + one.wide; const v = dx * one.ahead[0] + dz * one.ahead[1]; gl.bindVertexArray(made.form); gl.uniform4f(p.at('place'), one.x, 0, one.z, 0); gl.uniform4f(p.at('axes'), one.along[0], one.along[1], one.ahead[0], one.ahead[1]); gl.uniform4f(p.at('sizes'), one.size, one.deep, one.cols, one.name === 'bud' ? 1 : 0); gl.uniform4f(p.at('guest'), u, guest.y + 26, Math.max(0, Math.abs(v) - one.deep / 2), guest.on); gl.uniform4f(p.at('knock'), ...(this.knocks.get(one) ?? [0, 0, -99, 0] as const));
      if (one.name === 'bud') { let face = this.faces.get(one); if (!face) { face = { x: 0, y: 0, next: 0, blink: 0, glad: 0 }; this.faces.set(one, face); } const far = Math.hypot(u - one.wide, v); if (far < 330 && face.glad < t && far > 0) face.glad = Math.max(face.glad, t + 0.2); if (t > face.next) { face.next = t + (far < 900 ? 0.5 : 2.6) + noted(Math.floor(t * 10), 3) * (far < 900 ? 0.6 : 3); const to = far < 1400 ? clamp(Math.round(((u - one.wide) / Math.max(160, Math.abs(v))) * 3.4), -3, 3) : Math.round((noted(Math.floor(t), 5) - 0.5) * 4); face.x = to; face.y = far < 420 ? 1 : 0; if (noted(Math.floor(t * 10), 4) < 0.34) face.blink = t + 0.16; } const laughs = face.glad > t && far < 200; gl.uniform4f(p.at('face'), FACE.left, FACE.top, 0, FACE.high); gl.uniform4f(p.at('looks'), face.x, face.y, still ? 0 : laughs ? 2 : face.blink > t ? 1 : 0, face.glad > t ? 1 : 0); } else gl.uniform4f(p.at('looks'), 0, 0, 0, 0);
      gl.drawElementsInstanced(gl.TRIANGLES, FACES.length, gl.UNSIGNED_SHORT, 0, made.count);
    }
  }
}
