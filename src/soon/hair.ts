/**
 * Hair is paper. A book has nothing else, so what grows on its head are strips
 * of its own pages: somebody takes hold of a page at the top, pulls a strip out
 * of it, and lets go. It comes up out of the page, bends over, and falls to the
 * side it was let go on; a long one hangs down far.
 *
 * Nobody sees strips, though. Where they lie beside each other they are one soft
 * whole, as the hair of the others is: thick, round at its ends, with a fold
 * where one goes over into the next, and the same from behind. So every strip
 * is a soft body in space, all of them melt into one, and what is painted is
 * the skin of that.
 *
 * Out of the same strips every device makes the same hair: where one lies
 * follows from where it began, where it was let go and how long it is, and from
 * nothing else.
 */
import { clamp, cross, mix, noted, smooth, unit, type V3 } from './math.ts';
import { AWAY, DEEP, LEFT, LONGEST, RIGHT, SHORTEST, type Strip } from './recipe.ts';

/** The book they come out of, in its own measure: Lubo's. */
export type Head = { readonly x: readonly [number, number]; readonly top: number; readonly front: number; readonly low: number };
/** A strip as it lies: its points from the page to its end, each with half of how wide it is there and half of how thick, and which way it is wide. */
export type Lock = { readonly n: number; readonly at: Float32Array; /** wide, thick, and the direction it is wide in, in the plane of the floor */ readonly of: Float32Array };
/** So many points a strip has, whatever its length. */
export const NODES = 22;

/** How far the middle of a strip lies over a cover, and how thick and how wide it is at most, halved. An eye stands out of the cover, and hair lies over it. */
const OVER = 0.94; const THICK = 0.8; const WIDE = 1.42;
/** How deep in its page it begins, and how high it goes over the book before it bends. */
const ROOT = 1.1; const RISE = 0.86; /** How much further out it goes over the edge than it hangs below: that is how full hair is. */ const FULL = 0.5;
/** How far over the sides of the book hair may hang that falls in front of it or behind it. */ const BESIDE = 2.1;

/** Where a strip lies that fell. */
export function drape(strip: Strip, { x: [left, right], top, front }: Head): Lock {
  const [x0, z0, side, ahead, far] = strip.map((v) => v / 10) as unknown as [number, number, number, number, number];
  // It falls to where it was let go. What was let go right over its page falls to the side of the book its page is on.
  let [dx, dz] = [side, ahead]; if (Math.hypot(dx, dz) < 1.2) { dz += z0 >= 0 ? 1.2 : -1.2; } const out = Math.hypot(dx, dz); dx /= out; dz /= out;
  const toFront = Math.abs(dz) < 1e-4 ? Infinity : (dz > 0 ? front - z0 : front + z0) / Math.abs(dz); const toSide = Math.abs(dx) < 1e-4 ? Infinity : (dx > 0 ? right - x0 : x0 - left) / Math.abs(dx); const ends = Math.min(toFront, toSide); const over = toFront <= toSide;
  // The way over the top: up out of the page, round, along, and round once more over the edge. So far it goes sideways, from above.
  /* No two of them are quite alike. */ const [one, two, three] = [1, 2, 3].map((salt) => noted(strip[0] * 7 + strip[2], strip[1] * 13 + strip[3], salt + strip[4]) - 0.5); const whole = ends + OVER + FULL + 0.2 * one; const first = Math.min(whole * 0.5, 1.6); const last = Math.min(whole - first, 2.3); const high = top + RISE + 0.42 * Math.min(first, 1.5) + 0.34 * two;
  // Where it hangs at last: under where it was let go, as far as paper leans that way.
  const [exitX, exitZ] = [x0 + dx * whole, z0 + dz * whole]; const hangs = over ? clamp(mix(exitX, x0 + side, 0.72), left - BESIDE, right + BESIDE) : clamp(mix(exitZ, z0 + ahead, 0.6), -front - 0.9, front + 0.9);
  const points: [number, number, number][] = []; const go = (s: number, y: number) => points.push([x0 + dx * s, y, z0 + dz * s]); const turns = 7; for (let y = top - ROOT; y < high - first; y += 0.3) go(0, y);
  for (let i = 0; i <= turns; i++) { const a = (i / turns) * (Math.PI / 2); go(first * (1 - Math.cos(a)), high - first + first * Math.sin(a)); } for (let s = first + 0.5; s < whole - last; s += 0.5) go(s, high);
  for (let i = 1; i <= turns; i++) { const a = (i / turns) * (Math.PI / 2); go(whole - last + last * Math.sin(a), high - last * (1 - Math.cos(a))); }
  const from = high - last; const [cx, cz] = [x0 + dx * whole, z0 + dz * whole]; const edge = over ? Math.sign(dz) * (front + OVER + FULL) : Math.sign(dx) > 0 ? right + OVER + FULL : left - OVER - FULL; const wave = 0.34 + 0.3 * three; const begins = one * 5; const flares = far > 6 ? 0.5 + 0.6 * two : 0; const lands = top - Math.max(0, far - whole - 1); for (let y = from - 0.5; y > from - 30; y -= 0.5) { const fell = from - y; const k = smooth(0, 7.5, fell); /* It lies closer to the book as it goes down, and a little away from it again where it ends; and it is never quite straight. */ const near = (FULL + 0.12) * smooth(0, 4.5, fell) - flares * smooth(lands + 3.2, lands - 0.6, y); const aside = wave * Math.sin(fell * 0.52 + begins) * smooth(1, 6, fell); points.push(over ? [mix(cx, hangs, k) + aside, y, edge - Math.sign(dz) * near] : [edge - Math.sign(dx) * near, y, mix(cz, hangs, k) + aside * 0.6]); }
  return along(points, far + ROOT, (u, way) => shaped(u, far, way), [dx, dz], over);
}
/** How wide and how thick it is at a part of its way: it comes narrow out of its page, is widest in its middle and ends round. */
function shaped(u: number, far: number, _way: number): [wide: number, thick: number] {
  const grown = 0.62 + 0.38 * smooth(1, 7, far); const end = Math.min(1.5, far * 0.42) / (far + ROOT); const tip = Math.sqrt(Math.max(0, 1 - clamp((u - (1 - end)) / end) ** 2)); return [WIDE * grown * mix(0.66, 1, smooth(0, 0.32, u)) * mix(1, 0.88, smooth(0.6, 1, u)) * mix(0.34, 1, tip), THICK * grown * mix(1.5, 1, smooth(1.4, 3.8, u * (far + ROOT))) * mix(0.5, 1, tip)];
}
/** The same way in points that lie evenly on it, as long as the strip is. */
function along(points: readonly (readonly [number, number, number])[], far: number, shape: (u: number, far: number) => readonly [number, number], [dx, dz]: readonly [number, number], over: boolean): Lock {
  const at = new Float32Array(NODES * 3); const of = new Float32Array(NODES * 4); let k = 0; let gone = 0; let next = Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1], points[1][2] - points[0][2]);
  for (let i = 0; i < NODES; i++) {
    const u = i / (NODES - 1); const s = u * far; while (k < points.length - 2 && gone + next < s) { gone += next; k += 1; next = Math.hypot(points[k + 1][0] - points[k][0], points[k + 1][1] - points[k][1], points[k + 1][2] - points[k][2]); }
    const t = Math.min(1, (s - gone) / (next || 1)); for (let a = 0; a < 3; a++) at[i * 3 + a] = mix(points[k][a], points[k + 1][a], t);
    // A page is wide along itself, and so is a strip where it leaves it. It lies flat on whatever it falls over.
    const turned = smooth(0.02, 0.3, u); const [fx, fz] = over ? [1, 0] : [0, 1]; const [ax, az] = [Math.abs(dz), dx * Math.sign(dz || 1) * -1]; let [wx, wz] = [mix(1, mix(ax, fx, smooth(0.3, 0.6, u)), turned), mix(0, mix(az, fz, smooth(0.3, 0.6, u)), turned)]; const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l; const [wide, thick] = shape(u, far); of.set([wide, thick, wx, wz], i * 4);
  } return { n: NODES, at, of };
}

/** The space round a head, in small cells: what melts together is added up in it. */
const CELL = 0.44; const FROM = [-11.6, -21.4, -6.4] as const; const SIZE = [54, 84, 29] as const; const [NX, NY, NZ] = SIZE; const ROW = NX; const LAYER = NX * NY;
/** How softly two of them become one: the less, the softer. And how far outside of a strip it is still felt. */
const MELTS = 2.5; const FELT = 1.3;
/** The skin of a head of hair, as the painter wants it. */
export type Skin = { readonly v: number; readonly i: number; readonly place: Float32Array; readonly normal: Int8Array; /** How light the colour lies there, half of it being as it is, and how deep in a fold. */ readonly tone: Uint8Array; readonly order: Uint16Array; /** How high it goes. */ readonly top: number };

export class Hair {
  private readonly head: Head; /** All strips but the one in somebody's hand, added up. */ private readonly rest = new Float32Array(NX * NY * NZ); private readonly all = new Float32Array(NX * NY * NZ); private readonly near = new Float32Array(NX * NY * NZ).fill(9); private readonly touched = new Int32Array(NX * NY * NZ); private readonly vertex = new Int32Array(NX * NY * NZ); /** How far each cell is from the skin, once somebody asked. */ private readonly deep = new Float32Array(NX * NY * NZ); private box = nowhere();
  constructor(head: Head) { this.head = head; }
  /** These strips lie there from now on, and nobody has them in their hand. */
  lie(locks: readonly Lock[]) { this.rest.fill(0); this.box = nowhere(); for (const one of locks) this.add(one, this.rest, this.box); }
  /** One more lies there; and somebody takes one of them up again. */
  lay(one: Lock) { this.add(one, this.rest, this.box); }
  lift(one: Lock) { this.add(one, this.rest, this.box, -1); }
  private add({ at, of, n }: Lock, into: Float32Array, box: Box, way: 1 | -1 = 1) {
    const { near, touched } = this; let many = 0; const [fx, fy, fz] = FROM; const cell = (v: number, k: number, up: boolean) => clamp(up ? Math.ceil((v - FROM[k]) / CELL) : Math.floor((v - FROM[k]) / CELL), 0, SIZE[k] - 1);
    for (let s = 0; s < n - 1; s++) {
      const ax = at[s * 3]; const ay = at[s * 3 + 1]; const az = at[s * 3 + 2]; const dx = at[s * 3 + 3] - ax; const dy = at[s * 3 + 4] - ay; const dz = at[s * 3 + 5] - az; const l2 = dx * dx + dy * dy + dz * dz || 1e-6; const w0 = of[s * 4]; const t0 = of[s * 4 + 1]; const ux = of[s * 4 + 2]; const uz = of[s * 4 + 3]; const w1 = of[s * 4 + 4] - w0; const t1 = of[s * 4 + 5] - t0;
      const [w, t] = [Math.max(w0, w0 + w1), Math.max(t0, t0 + t1)]; const rx = w * Math.abs(ux) + t * Math.sqrt(Math.max(0, 1 - ux * ux)) + FELT; const ry = t + FELT; const rz = w * Math.abs(uz) + t * Math.sqrt(Math.max(0, 1 - uz * uz)) + FELT;
      const x0 = cell(Math.min(ax, ax + dx) - rx, 0, true); const x1 = cell(Math.max(ax, ax + dx) + rx, 0, false); const y0 = cell(Math.min(ay, ay + dy) - ry, 1, true); const y1 = cell(Math.max(ay, ay + dy) + ry, 1, false); const z0 = cell(Math.min(az, az + dz) - rz, 2, true); const z1 = cell(Math.max(az, az + dz) + rz, 2, false);
      if (x0 < box[0][0]) box[0][0] = x0; if (y0 < box[0][1]) box[0][1] = y0; if (z0 < box[0][2]) box[0][2] = z0; if (x1 > box[1][0]) box[1][0] = x1; if (y1 > box[1][1]) box[1][1] = y1; if (z1 > box[1][2]) box[1][2] = z1;
      for (let z = z0; z <= z1; z++) { const pz = fz + z * CELL - az; for (let y = y0; y <= y1; y++) { const py = fy + y * CELL - ay; let c = z * LAYER + y * ROW + x0; const yz = py * dy + pz * dz; for (let x = x0; x <= x1; x++, c++) {
        const px = fx + x * CELL - ax; let u = (px * dx + yz) / l2; u = u < 0 ? 0 : u > 1 ? 1 : u; const ox = px - dx * u; const oy = py - dy * u; const oz = pz - dz * u; const wide = w0 + w1 * u; const thick = t0 + t1 * u; const q = ox * ux + oz * uz; const q2 = q * q; const r2 = ox * ox + oy * oy + oz * oz - q2;
        // As far from the skin of an oval as it is, near enough.
        const w2 = 1 / (wide * wide); const t2 = 1 / (thick * thick); const a = q2 * w2; const b = r2 > 0 ? r2 * t2 : 0; const k1 = a * w2 + b * t2; const k0 = Math.sqrt(a + b); const d = k1 > 1e-9 ? (k0 * (k0 - 1)) / Math.sqrt(k1) : -thick; if (d < near[c]) { if (near[c] === 9) { if (d > FELT) continue; touched[many++] = c; } near[c] = d; }
      } } }
    } for (let i = 0; i < many; i++) { const c = touched[i]; const d = near[c]; /* What is hardly felt any more ends gently. */ const ends = d > 0.7 ? 1 - ((d - 0.7) / (FELT - 0.7)) ** 2 : 1; into[c] += way * Math.exp(-MELTS * d) * ends; near[c] = 9; }
  }
  /** The skin of all of it, with those that are in somebody's hand or still fall. */
  skin(held: readonly Lock[] = []): Skin | null { const made = this.melts(held); const far = held.length ? beyond(held) : null; return far ? joined(made, far) : made; }
  private melts(held: readonly Lock[]): Skin | null {
    const { all, vertex } = this; const box: Box = [[...this.box[0]] as Three, [...this.box[1]] as Three]; all.set(this.rest); for (const one of held) this.add(one, all, box); if (box[0][0] > box[1][0]) return null;
    const x0 = Math.max(1, box[0][0] - 1); const y0 = Math.max(1, box[0][1] - 1); const z0 = Math.max(1, box[0][2] - 1); const x1 = Math.min(NX - 3, box[1][0] + 1); const y1 = Math.min(NY - 3, box[1][1] + 1); const z1 = Math.min(NZ - 3, box[1][2] + 1); const { x: [left, right], top, front, low } = this.head; const FLOOR = Math.exp(-MELTS * 2.2); const { deep } = this; for (let z = z0 - 1; z <= z1 + 2; z++) deep.fill(99, z * LAYER, (z + 1) * LAYER); const far = (c: number) => { const had = deep[c]; if (had < 99) return had; const v = all[c]; return (deep[c] = v <= FLOOR ? 2.2 : Math.log(v) / -MELTS); };
    let v = 0; let tallest = -99; let place = new Float32Array(3 * 9000); let grid = new Int32Array(9000);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
      let c = z * LAYER + y * ROW + x0; let had = (all[c] > 1 ? 1 : 0) | (all[c + ROW] > 1 ? 4 : 0) | (all[c + LAYER] > 1 ? 16 : 0) | (all[c + LAYER + ROW] > 1 ? 64 : 0);
      for (let x = x0; x <= x1; x++, c++) {
        const next = (all[c + 1] > 1 ? 1 : 0) | (all[c + 1 + ROW] > 1 ? 4 : 0) | (all[c + 1 + LAYER] > 1 ? 16 : 0) | (all[c + 1 + LAYER + ROW] > 1 ? 64 : 0); const mask = had | (next << 1); had = next; if (mask === 0 || mask === 255) { vertex[c] = -1; continue; }
        let sx = 0; let sy = 0; let sz = 0; let n = 0; for (let e = 0; e < 36; e += 3) { const p = EDGES[e]; const q = EDGES[e + 1]; if (((mask >> p) & 1) === ((mask >> q) & 1)) continue; const dp = far(c + (p & 1) + ((p >> 1) & 1) * ROW + (p >> 2) * LAYER); const dq = far(c + (q & 1) + ((q >> 1) & 1) * ROW + (q >> 2) * LAYER); const t = dp / (dp - dq); const way = EDGES[e + 2]; sx += (p & 1) + (way === 0 ? t : 0); sy += ((p >> 1) & 1) + (way === 1 ? t : 0); sz += (p >> 2) + (way === 2 ? t : 0); n += 1; }
        if (v * 3 === place.length) { const [more, cells] = [new Float32Array(place.length * 2), new Int32Array(grid.length * 2)]; more.set(place); cells.set(grid); place = more; grid = cells; } const py = FROM[1] + (y + sy / n) * CELL; if (py > tallest) tallest = py; place[v * 3] = FROM[0] + (x + sx / n) * CELL; place[v * 3 + 1] = py; place[v * 3 + 2] = FROM[2] + (z + sz / n) * CELL; grid[v] = c; vertex[c] = v; v += 1;
      }
    } if (!v || v > 65000) return null;
    /** What lies inside of the book is seen by nobody. */ const within = (i: number) => place[i * 3] > left + 0.2 && place[i * 3] < right - 0.2 && place[i * 3 + 1] < top - 0.12 && place[i * 3 + 1] > low && Math.abs(place[i * 3 + 2]) < front - 0.1;
    let order = new Uint16Array(v * 7); let n = 0; for (let m = 0; m < v; m++) {
      const c = grid[m]; const here = all[c] > 1; if (n + 18 > order.length) { const more = new Uint16Array(order.length * 2); more.set(order); order = more; }
      for (let way = 0; way < 3; way++) { const next = c + (way === 0 ? 1 : way === 1 ? ROW : LAYER); if (all[next] > 1 === here) continue; const u = way === 0 ? ROW : way === 1 ? LAYER : 1; const w = way === 0 ? LAYER : way === 1 ? 1 : ROW; const a = vertex[c - u - w]; const b = vertex[c - w]; const e = vertex[c - u]; if (a < 0 || b < 0 || e < 0 || a >= v || b >= v || e >= v || (within(a) && within(b) && within(m) && within(e))) continue; order[n] = a; order[n + 3] = a; if (here) { order[n + 1] = b; order[n + 2] = m; order[n + 4] = m; order[n + 5] = e; } else { order[n + 1] = m; order[n + 2] = b; order[n + 4] = e; order[n + 5] = m; } n += 6; }
    }
    // Which way each place looks, how deep in a fold it lies, and how the colour dried there.
    const normal = new Int8Array(v * 3); const tone = new Uint8Array(v * 2); for (let i = 0; i < v; i++) {
      const c = grid[i]; /* The middle of its cell, by its eight corners. */ const [a, b, d, e, f, g, h, k] = [far(c), far(c + 1), far(c + ROW), far(c + ROW + 1), far(c + LAYER), far(c + LAYER + 1), far(c + LAYER + ROW), far(c + LAYER + ROW + 1)]; const nx = b + e + g + k - a - d - f - h; const ny = d + e + h + k - a - b - f - g; const nz = f + g + h + k - a - b - d - e; const l = 127 / (Math.hypot(nx, ny, nz) || 1); normal[i * 3] = nx * l; normal[i * 3 + 1] = ny * l; normal[i * 3 + 2] = nz * l;
      const px = place[i * 3]; const py = place[i * 3 + 1]; const pz = place[i * 3 + 2]; let bent = -3 * (a + b + d + e + f + g + h + k); for (let m = 0; m < 24; m++) bent += far(c + ROUND[m]); bent /= 8 * CELL * CELL; const dried = 0.6 * (cloud(px * 0.23, py * 0.17, pz * 0.3) - 0.5) + 0.4 * (cloud(px * 0.61 + 9, py * 0.42, pz * 0.7) - 0.5); tone[i * 2] = Math.round(255 * clamp(0.5 + dried * 0.55)); tone[i * 2 + 1] = Math.round(255 * clamp(-bent * 1.1));
    } /* A fold goes over into what lies beside it. */ const sum = new Float32Array(v); const many = new Uint16Array(v); for (let round = 0; round < 2; round++) { sum.fill(0); many.fill(0); for (let t = 0; t < n; t += 3) { const a = order[t]; const b = order[t + 1]; const c = order[t + 2]; const [x, y, z] = [tone[a * 2 + 1], tone[b * 2 + 1], tone[c * 2 + 1]]; sum[a] += y + z; sum[b] += x + z; sum[c] += x + y; many[a] += 2; many[b] += 2; many[c] += 2; } for (let i = 0; i < v; i++) if (many[i]) tone[i * 2 + 1] = tone[i * 2 + 1] * 0.4 + (sum[i] / many[i]) * 0.6; }
    return { v, i: n, place: place.subarray(0, v * 3), normal, tone, order: order.subarray(0, n), top: tallest };
  }
}
/** Where hair lies there is room for what melts. A strip in a hand goes further: what is out there is a strip by itself, and seen as that. */
const WITHIN = [[-9.3, 9.5], [-20, 13.2], [-4.6, 4.4]] as const; const ROUNDS = 14;
function beyond(held: readonly Lock[]): Skin | null {
  const place: number[] = []; const normal: number[] = []; const tone: number[] = []; const order: number[] = []; let top = -99;
  for (const { n, at, of } of held) {
    const p = (i: number): V3 => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]; const out = (i: number) => WITHIN.some(([low, high], a) => at[i * 3 + a] < low || at[i * 3 + a] > high); let first = -1; for (let i = 1; i < n; i++) if (out(i)) { first = Math.max(0, i - 2); break; } if (first < 0) continue;
    /* Its ends are round: after the last of its points come two that are smaller. */ const rings: { c: V3; way: V3; wide: number; thick: number; side: readonly [number, number] }[] = []; for (let i = first; i < n; i++) { const a = p(Math.max(0, i - 1)); const b = p(Math.min(n - 1, i + 1)); const k = i === first ? 0.9 : 1; rings.push({ c: p(i), way: unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), wide: of[i * 4] * k, thick: of[i * 4 + 1] * k, side: [of[i * 4 + 2], of[i * 4 + 3]] }); } const last = rings[rings.length - 1]; for (const [far, small] of [[0.5, 0.8], [0.84, 0.42]]) rings.push({ ...last, c: [0, 1, 2].map((a) => last.c[a] + last.way[a] * last.thick * far) as unknown as V3, wide: last.wide * small, thick: last.thick * small });
    const base = place.length / 3; rings.forEach(({ c, way, wide, thick, side: [sx, sz] }, r) => { const along_ = sx * way[0] + sz * way[2]; const w = unit([sx - way[0] * along_, -way[1] * along_, sz - way[2] * along_]); const t = cross(way, w); const ends = Math.max(0, r - (rings.length - 3)) * 0.8; for (let k = 0; k < ROUNDS; k++) { const a = (k / ROUNDS) * Math.PI * 2; const [x, y] = [Math.cos(a), Math.sin(a)]; const o = [0, 1, 2].map((i) => w[i] * x * wide + t[i] * y * thick); const q = [c[0] + o[0], c[1] + o[1], c[2] + o[2]]; if (q[1] > top) top = q[1]; place.push(...q); const d = unit([0, 1, 2].map((i) => w[i] * x * thick + t[i] * y * wide + way[i] * ends) as unknown as V3); normal.push(...d.map((v) => v * 127)); tone.push(Math.round(255 * clamp(0.5 + 0.33 * (cloud(q[0] * 0.23, q[1] * 0.17, q[2] * 0.3) - 0.5))), 0); } });
    for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < ROUNDS; k++) { const [a, b] = [base + r * ROUNDS + k, base + r * ROUNDS + ((k + 1) % ROUNDS)]; order.push(a, b, a + ROUNDS, b, b + ROUNDS, a + ROUNDS); } const tip = place.length / 3; place.push(...[0, 1, 2].map((a) => last.c[a] + last.way[a] * last.thick)); normal.push(...last.way.map((v) => v * 127)); tone.push(128, 0); const end = base + (rings.length - 1) * ROUNDS; for (let k = 0; k < ROUNDS; k++) order.push(end + k, end + ((k + 1) % ROUNDS), tip);
  } return place.length ? { v: place.length / 3, i: order.length, place: new Float32Array(place), normal: new Int8Array(normal), tone: new Uint8Array(tone), order: new Uint16Array(order), top } : null;
}
function joined(a: Skin | null, b: Skin): Skin { if (!a || a.v + b.v > 65000) return a ?? b; const both = <T extends Float32Array | Int8Array | Uint8Array | Uint16Array>(x: T, y: T): T => { const out = new (x.constructor as new (n: number) => T)(x.length + y.length); out.set(x); out.set(y, x.length); return out; }; return { v: a.v + b.v, i: a.i + b.i, place: both(a.place, b.place), normal: both(a.normal, b.normal), tone: both(a.tone, b.tone), order: both(a.order, b.order.map((one) => one + a.v)), top: Math.max(a.top, b.top) }; }
/** The twenty-four places round the eight corners of a cell. */
const ROUND = [-1, 2, ROW - 1, ROW + 2, LAYER - 1, LAYER + 2, LAYER + ROW - 1, LAYER + ROW + 2, -ROW, ROW * 2, 1 - ROW, 1 + ROW * 2, LAYER - ROW, LAYER + ROW * 2, LAYER + 1 - ROW, LAYER + 1 + ROW * 2, -LAYER, LAYER * 2, 1 - LAYER, 1 + LAYER * 2, ROW - LAYER, ROW + LAYER * 2, ROW + 1 - LAYER, ROW + 1 + LAYER * 2] as const;
/** The twelve edges of a cell: from which corner to which, and along what. */
const EDGES = [0, 1, 0, 2, 3, 0, 4, 5, 0, 6, 7, 0, 0, 2, 1, 1, 3, 1, 4, 6, 1, 5, 7, 1, 0, 4, 2, 1, 5, 2, 2, 6, 2, 3, 7, 2] as const;
type Three = [number, number, number]; type Box = [Three, Three]; const nowhere = (): Box => [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
/** How watercolour lies: in clouds. The same ones everywhere, from nothing to one. */
function cloud(x: number, y: number, z: number): number { const i = Math.floor(x); const j = Math.floor(y); const k = Math.floor(z); let u = x - i; let v = y - j; let w = z - k; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); w *= w * (3 - 2 * w); return mix(mix(mix(noted(i, j, k), noted(i + 1, j, k), u), mix(noted(i, j + 1, k), noted(i + 1, j + 1, k), u), v), mix(mix(noted(i, j, k + 1), noted(i + 1, j, k + 1), u), mix(noted(i, j + 1, k + 1), noted(i + 1, j + 1, k + 1), u), v), w); }
/** Where a page is that somebody takes hold of, as near as there is one. */
export const PAGES = [-DEEP, -Math.round(DEEP * 0.6), -Math.round(DEEP * 0.2), Math.round(DEEP * 0.2), Math.round(DEEP * 0.6), DEEP] as const;
/** A strip in somebody's hand: it comes up out of its page and goes to where they hold its end, through the air, or over the edge of the book and down its cover. What is between comes a little after the hand, as far as `late` says. And how long it is by now. */
export function pulled(x0: number, z0: number, to: V3, late: V3, head: Head): { lock: Lock; long: number } {
  const { x: [left, right], top, front } = head; /* Over the pages themselves there is no edge. */ const beyond_ = Math.max(Math.abs(to[2]) - front, to[0] - right, left - to[0]); const below = smooth(top + 2.4, top - 0.6, to[1]) * smooth(-0.9, 0.5, beyond_); const free = below < 1 ? through(x0, z0, to, late, head) : null; const over = below > 0 ? around(x0, z0, to, late, head) : null; const lock = free && over ? amid(free, over, below) : ((free ?? over) as Lock); let long = -ROOT; for (let i = 1; i < lock.n; i++) long += Math.hypot(lock.at[i * 3] - lock.at[i * 3 - 3], lock.at[i * 3 + 1] - lock.at[i * 3 - 2], lock.at[i * 3 + 2] - lock.at[i * 3 - 1]); return { lock, long: Math.max(0, long) };
}
type Line = (readonly [number, number, number])[]; const far = (points: Line) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1], p[2] - points[i][2]), 0);
const held = (points: Line, [dx, dz]: readonly [number, number], over: boolean): Lock => { const all = far(points); const l = Math.hypot(dx, dz) || 1; return along(points, all, (u) => shaped(u, Math.max(1.2, all - ROOT), 0), [dx / l, dz / l || 1e-3], over); };
/** Through the air: up out of the page, and in a bow to the hand. */
function through(x0: number, z0: number, to: V3, late: V3, { top }: Head): Lock {
  const [ax, ay, az] = [x0, top - ROOT, z0]; const straight = Math.hypot(to[0] - ax, to[1] - ay, to[2] - az); const bow = Math.max(Math.min(1.4, straight * 0.7), straight * 0.3); const [bx, bz] = [(to[0] - ax) * 0.22, (to[2] - az) * 0.22];
  const points: Line = Array.from({ length: 31 }, (_, i) => { const u = i / 30; const [a, b, c, d] = [(1 - u) ** 3, 3 * (1 - u) ** 2 * u, 3 * (1 - u) * u * u, u ** 3]; const y = a * ay + b * (ay + bow + late[1] * 0.4) + c * (to[1] + bow * 0.5 + late[1]) + d * to[1]; return [a * ax + b * (ax + late[0] * 0.4) + c * (to[0] - bx + late[0]) + d * to[0], u > 0.2 ? Math.max(y, Math.min(top + 0.7, to[1])) : y, a * az + b * (az + late[2] * 0.4) + c * (to[2] - bz + late[2]) + d * to[2]]; });
  return held(points, [to[0] - x0, to[2] - z0], Math.abs(to[0] - x0) <= Math.abs(to[2] - z0) * 2.4);
}
/** Over the edge that is on its way: up out of the page, round, along the top, and round once more to the hand. */
function around(x0: number, z0: number, to: V3, late: V3, { x: [left, right], top, front }: Head): Lock {
  const out = OVER + 0.1; const [before, behind, aside, beside] = [to[2] - front, -front - to[2], to[0] - right, left - to[0]]; const most = Math.max(before, behind, aside, beside); const over = most === before || most === behind; const edge = most === before ? front + out : most === behind ? -front - out : most === aside ? right + out : left - out;
  /* As far along it as that is of the whole way. */ const level = Math.abs(edge - (over ? z0 : x0)); const down = Math.max(0.5, top + RISE - to[1]); const part = level / (level + down); const [ex, ez] = over ? [mix(x0, to[0], part), edge] : [edge, mix(z0, to[2], part)]; const whole = Math.hypot(ex - x0, ez - z0) || 1e-3; const [dx, dz] = [(ex - x0) / whole, (ez - z0) / whole]; const first = Math.min(whole * 0.5, 1.6); const last = Math.min(whole - first, 2.1, down); const high = top + RISE + 0.5 * Math.min(first, 1.5);
  const points: [number, number, number][] = []; const go = (s: number, y: number) => points.push([x0 + dx * s, y, z0 + dz * s]); for (let y = top - ROOT; y < high - first; y += 0.3) go(0, y); for (let i = 0; i <= 7; i++) { const a = (i / 7) * (Math.PI / 2); go(first * (1 - Math.cos(a)), high - first + first * Math.sin(a)); } for (let s = first + 0.5; s < whole - last; s += 0.5) go(s, high);
  const [a, b] = [[x0 + dx * (whole - last), high, z0 + dz * (whole - last)], [x0 + dx * (whole + 0.4), high, z0 + dz * (whole + 0.4)]]; const c = [ex, top + 0.5, ez].map((v, k) => mix(v, to[k], 0.42) + late[k] * 0.7); const k = over ? 2 : 0; for (let i = 1; i <= 20; i++) { const u = i / 20; const [p, q, r, s] = [(1 - u) ** 3, 3 * (1 - u) ** 2 * u, 3 * (1 - u) * u * u, u ** 3]; const at = [0, 1, 2].map((n) => p * a[n] + q * b[n] + r * c[n] + s * to[n]) as [number, number, number]; /* Never into the cover. */ if (u < 1 && at[1] < top && Math.sign(edge) * (edge - at[k]) > 0.25) at[k] = edge - Math.sign(edge) * 0.25; points.push(at); }
  return held(points, [dx, dz], over);
}
/** Between two strips, point by point. */
export function amid(a: Lock, b: Lock, k: number): Lock { if (k >= 1) return b; return { n: b.n, at: b.at.map((v, i) => mix(a.at[i], v, k)), of: b.of.map((v, i) => mix(a.of[i], v, k)) }; }
/** A strip that goes back into its page: what is left of it there. */
export function sunk({ n, at, of }: Lock, k: number): Lock { const [x, y, z] = at; const out = at.slice(); for (let i = 0; i < n; i++) { out[i * 3] = x + (at[i * 3] - x) * k; out[i * 3 + 1] = y + (at[i * 3 + 1] - y) * k - (1 - k) * 0.6; out[i * 3 + 2] = z + (at[i * 3 + 2] - z) * k; } return { n, at: out, of: of.map((v, i) => (i % 4 < 2 ? v * mix(0.3, 1, k) : v)) }; }

/**
 * A strip that was let go. Every part of it turns, from the way it went in the
 * hand to the way it hangs at last: what is near the page first and its end
 * after that, slowly in the beginning and faster the further it has to fall, a
 * little too far and back again. So it is as long as it is all the time, falls
 * over to the side it was let go on and not into itself, and comes to lie as it
 * lies on every device. Whoever takes hold of it again on its way has it as it
 * is at that moment.
 */
export class Falling {
  /** How it lies in this moment, and where it comes to. */ readonly lock: Lock; readonly to: Lock; private readonly from: Lock; private readonly head: Head; private t = 0;
  /** For each part: how long it is, before and after; which way it goes, as an angle over the side it falls to and another beside it; how soon it is there, and how fast it was. */ private readonly parts: { long: readonly [number, number]; fell: readonly [number, number]; beside: readonly [number, number]; soon: number; fast: number }[]; private readonly side: readonly [number, number];
  constructor(from: Lock, to: Lock, head: Head, /** How fast the hand went that let go of it. */ hand: V3 = [0, 0, 0]) {
    const { n } = from; this.from = from; this.to = to; this.head = head; this.lock = { n, at: from.at.slice(), of: from.of.slice() }; const e = (n - 1) * 3; const [x, z] = [to.at[e] - to.at[0], to.at[e + 2] - to.at[2]]; const l = Math.hypot(x, z) || 1; const [sx, sz] = (this.side = [x / l, z / l]);
    const way = (one: Lock, i: number) => { const d = [0, 1, 2].map((a) => one.at[i * 3 + 3 + a] - one.at[i * 3 + a]); const long = Math.hypot(...d) || 1e-4; const over = (d[0] * sx + d[2] * sz) / long; let fell = Math.atan2(over, d[1] / long); /* What hangs and leans back to the book has come round all the way. */ if (fell < -Math.PI / 2) fell += Math.PI * 2; return { long, fell, beside: Math.asin(clamp((d[2] * sx - d[0] * sz) / long, -1, 1)) }; };
    const all = this.to.at.length ? Array.from({ length: n - 1 }, (_, i) => way(to, i).long).reduce((a, b) => a + b, 0) : 1; const goes = clamp((hand[0] * sx + hand[2] * sz - hand[1] * 0.4) / Math.max(4, all), -6, 9);
    this.parts = Array.from({ length: n - 1 }, (_, i) => { const [a, b] = [way(from, i), way(to, i)]; const u = i / (n - 2); const far = Math.abs(b.fell - a.fell); const turns = b.fell - a.fell; return { long: [a.long, b.long], fell: [a.fell, b.fell], beside: [a.beside, b.beside], soon: (0.8 + 0.5 * u) * Math.sqrt(clamp(all / 14, 0.4, 1.9)) * mix(0.62, 1.12, clamp(far / Math.PI)), fast: (goes * u) / Math.max(0.35, Math.abs(turns)) }; });
  }
  /** Goes on, and says whether it is there. */
  step(dt: number): boolean {
    this.t += dt; const { lock: { n, at, of }, from, to, parts, side: [sx, sz], t, head: { x: [left, right], top, front, low } } = this; let last = 0; const gone = clamp(t / 0.16); for (let a = 0; a < 3; a++) at[a] = mix(from.at[a], to.at[a], gone);
    for (let i = 0; i < n - 1; i++) {
      const { long, fell, beside, soon, fast } = parts[i]; const s = t / soon; const ends = Math.exp(-5.2 * s); const k = 1 - ends * (Math.cos(5.6 * s) + (5.2 / 5.6) * Math.sin(5.6 * s)) + fast * soon * ends * Math.sin(5.6 * s) * 0.11; last = Math.max(last, s); /* What swings too far comes against the book, and off it again. */ const f = mix(fell[0], fell[1], k > 1 ? 1 - (k - 1) * 0.7 : k); const b = mix(beside[0], beside[1], k); const l = mix(long[0], long[1], clamp(k)); const flat = Math.cos(b) * l; const [out, up, by] = [Math.sin(f) * flat, Math.cos(f) * flat, Math.sin(b) * l]; const c = i * 3;
      at[c + 3] = at[c] + out * sx - by * sz; at[c + 4] = at[c + 1] + up; at[c + 5] = at[c + 2] + out * sz + by * sx; for (let a = 0; a < 4; a++) of[i * 4 + 4 + a] = mix(from.of[i * 4 + 4 + a], to.of[i * 4 + 4 + a], clamp(k)); const o = i * 4 + 6; const w = Math.hypot(of[o], of[o + 1]) || 1; of[o] /= w; of[o + 1] /= w;
    }
    /* It goes round the book on its way. */ const free = 1 - smooth(0.7, 1.05, last); if (free > 0) for (let i = 4; i < n; i++) { const k = i * 3; const over = top + 0.75 - at[k + 1]; const before = front + OVER - Math.abs(at[k + 2]); const aside = Math.min(at[k] - left, right - at[k]) + OVER; if (over <= 0 || before <= 0 || aside <= 0 || at[k + 1] < low) continue; if (over <= before && over <= aside) at[k + 1] += over * free; else if (before <= aside) at[k + 2] += (Math.sign(at[k + 2]) || Math.sign(sz) || 1) * before * free; else at[k] += (at[k] - left < right - at[k] ? -1 : 1) * aside * free; }
    return parts.every(({ soon }) => t > soon * 1.25);
  }
}
/** Where a strip was let go from, and how far: what is kept of it. Nothing when it was put back into its page. */
export function stripOf(x0: number, z0: number, to: V3, far: number): Strip | null { const long = Math.round(far * 10); if (long < SHORTEST) return null; const near = (v: number) => Math.round(clamp(v * 10, -AWAY, AWAY)); return [Math.round(clamp(x0 * 10, LEFT, RIGHT)), Math.round(clamp(z0 * 10, -DEEP, DEEP)), near(to[0] - x0), near(to[2] - z0), Math.min(long, LONGEST)]; }
