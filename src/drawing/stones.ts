/**
 * The stones round the garden of the first page: every one another network,
 * each cut in its own way and with its own sign. They are bodies with flat
 * faces, so that turning one is a matter of a few corners.
 */
import { circle, line, path, sparkle, type Curve, type Outline, type P } from './shape.ts';
import { between, clamp, cross, dot, Eye, lay, unit, type Face, type V } from './solid.ts';
import { chance } from './island.ts';

type Side = { corners: V[]; normal: V; size: number };
export type Cut = { sides: Side[]; sign: Outline[] | null; open?: boolean };

/** The flat sides of the smallest body that holds all points. */
function hull(points: V[]): Side[] {
  const sides: Side[] = []; const seen = new Set<string>(); const n = points.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    const [a, b, c] = [points[i], points[j], points[k]]; let normal = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]); if (Math.hypot(...normal) < 1e-6) continue; normal = unit(normal);
    let off = dot(normal, a); const all = points.map((p) => dot(normal, p) - off); const [low, high] = [Math.min(...all), Math.max(...all)]; if (low < -1e-6 && high > 1e-6) continue; if (high > 1e-6) { normal = [-normal[0], -normal[1], -normal[2]]; off = -off; }
    const on = points.map((_, at) => at).filter((at) => Math.abs(dot(normal, points[at]) - off) < 1e-6); const name = on.join(); if (seen.has(name)) continue; seen.add(name);
    const m: V = [0, 1, 2].map((d) => on.reduce((sum, at) => sum + points[at][d], 0) / on.length) as unknown as V; const e = unit([points[on[0]][0] - m[0], points[on[0]][1] - m[1], points[on[0]][2] - m[2]]); const f = cross(normal, e);
    const corners = on.map((at) => { const p = points[at]; const v: V = [p[0] - m[0], p[1] - m[1], p[2] - m[2]]; return { p, a: Math.atan2(dot(v, f), dot(v, e)) }; }).sort((p, q) => p.a - q.a).map((one) => one.p);
    let size = 0; corners.forEach((p, at) => { const q = corners[(at + 1) % corners.length]; const w = cross([p[0] - m[0], p[1] - m[1], p[2] - m[2]], [q[0] - m[0], q[1] - m[1], q[2] - m[2]]); size += Math.hypot(...w) / 2; }); sides.push({ corners, normal, size });
  }
  return sides;
}
const around = (count: number, r: number, y: number, from = 0, k = 1): V[] => Array.from({ length: count }, (_, i): V => { const a = from + (i / count) * 2 * Math.PI; return [Math.cos(a) * r, y, Math.sin(a) * r * k]; });
const rough = (seed: number, count: number, tall = 1, wide = 1): V[] => { const next = chance(seed); return Array.from({ length: count }, (_, i): V => { const y = 1 - (2 * (i + 0.5)) / count; const r = Math.sqrt(1 - y * y); const a = i * 2.399963 + next() * 0.7; const s = 8.4 + next() * 3; return [Math.cos(a) * r * s * wide, y * s * tall, Math.sin(a) * r * s]; }); };

const dot3 = [circle(1.1, [-3, 0]), circle(1.1), circle(1.1, [3, 0])];
const bar = (a: P, b: P, w: number): Outline => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n: P = [((b[1] - a[1]) / l) * w, (-(b[0] - a[0]) / l) * w]; const c: P[] = [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]]; return c.map((p, i): Curve => line(p, c[(i + 1) % 4])); };
/** What is cut into a face: none is anybody's mark, each only tells one stone from another. */
const SIGNS: (Outline[] | null)[] = [null, [circle(3.4), circle(2.3)], [bar([-3, -2], [3, -2], 0.6), bar([-3, 0.4], [3, 0.4], 0.6), bar([-3, 2.8], [3, 2.8], 0.6)], [bar([0, -3.6], [0, 3.6], 0.7), bar([-3.6, 0], [3.6, 0], 0.7)], [bar([-3.4, 2.6], [0, -3.2], 0.6), bar([0, -3.2], [3.4, 2.6], 0.6), bar([3.4, 2.6], [-3.4, 2.6], 0.6)], dot3, [sparkle(4.4, 1.4)], [bar([-3.2, -3], [-3.2, 3], 0.6), bar([0, -3], [0, 3], 0.6), bar([3.2, -3], [3.2, 3], 0.6)], [bar([-3, -3], [3, 3], 0.7), bar([3, -3], [-3, 3], 0.7)]];

const CUTS: (() => { points: V[]; sign: number })[] = [
  () => ({ points: [[0, 11, 0], ...around(4, 11.6, -7, Math.PI / 4)], sign: 0 }),
  () => ({ points: [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): V => [x * 7.6, y * 7.6, z * 7.6]))), sign: 1 }),
  () => ({ points: [[0, 12, 0], [0, -12, 0], ...around(4, 9, 0)], sign: 0 }),
  () => ({ points: [...around(12, 7.2, 9.4), ...around(12, 7.2, -9.4)], sign: 0 }),
  () => ({ points: [[0, 12, 0], ...around(14, 8.6, -8)], sign: 0 }),
  () => ({ points: rough(7, 13), sign: 3 }), () => ({ points: rough(21, 15, 0.86, 1.18), sign: 4 }), () => ({ points: rough(38, 12, 1.16, 0.84), sign: 2 }), () => ({ points: rough(52, 16, 0.76, 1.24), sign: 5 }), () => ({ points: rough(75, 11, 1, 1), sign: 6 }), () => ({ points: rough(90, 14, 1.24, 0.9), sign: 7 }),
  () => ({ points: [...around(6, 10, 3.4), ...around(6, 10, -3.4), [0, 5.2, 0], [0, -5.2, 0]], sign: 8 }),
  () => ({ points: [...around(5, 7, 7.4), ...around(5, 11, 1.6, 0.63), ...around(5, 8.6, -7.6)], sign: 1 }),
  () => { const g = 1.618; const s = 5.7; const all: V[] = []; for (const a of [-1, 1]) for (const b of [-1, 1]) { for (const c of [-1, 1]) all.push([a * s, b * s, c * s]); all.push([0, (a / g) * s, b * g * s], [(a / g) * s, b * g * s, 0], [a * g * s, 0, (b / g) * s]); } return { points: all, sign: 6 }; },
];
export const KINDS = CUTS.length;
const known = new Map<number, Cut>();
export function cut(kind: number): Cut { const at = kind % KINDS; const had = known.get(at); if (had) return had; const { points, sign } = CUTS[at](); const made = { sides: hull(points), sign: SIGNS[sign] }; known.set(at, made); return made; }

/** How light a stone is, from its shade to its light: near ones on black are the palest. */
export type Rock = { from: number; to: number };
export function stone(eye: Eye, kind: number, rock: Rock, lit = 0): Face[] {
  const { sides, sign } = cut(kind); const faces: Face[] = []; const seen = sides.map((side, i) => ({ side, i, to: eye.see(side.normal)[2] })).filter((one) => one.to > 0.015);
  const largest = seen.reduce<(typeof seen)[number] | null>((best, one) => (one.side.size * one.to > (best ? best.side.size * best.to : 0) ? one : best), null);
  for (const { side, i } of seen) {
    const corners = side.corners.map((p) => eye.put(p)); const l = eye.light(side.normal) + 0.35 * eye.shine(side.normal); const base = clamp(rock.from + (rock.to - rock.from) * l + lit, 1, 9);
    const xs = corners.map((p) => p[0]); const ys = corners.map((p) => p[1]); const o: Outline = corners.map((p, at): Curve => line(p, corners[(at + 1) % corners.length]));
    faces.push({ name: `face ${i + 1}`, d: path(o), fill: between([Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], 'n', [clamp(base + 0.75, 1, 9), base, clamp(base - 0.8, 1, 9)]), line: { tone: `n${Math.round(clamp(base + 0.4, 1, 9))}` as 'n5', width: 0.22 * eye.zoom } });
  }
  if (sign && largest && largest.side.size > 60) {
    const { side } = largest; const m: V = [0, 1, 2].map((d) => side.corners.reduce((sum, p) => sum + p[d], 0) / side.corners.length) as unknown as V; const up: V = Math.abs(side.normal[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0]; const right = unit(cross(up, side.normal)); const down = cross(right, side.normal); const flip = dot(eye.see(down), [0, 1, 0]) > 0; const k = Math.min(1.15, Math.sqrt(side.size) / 12);
    const plane = { at: [m[0] + side.normal[0] * 0.02, m[1] + side.normal[1] * 0.02, m[2] + side.normal[2] * 0.02] as V, right: [right[0] * k, right[1] * k, right[2] * k] as V, down: (flip ? [-down[0] * k, -down[1] * k, -down[2] * k] : [down[0] * k, down[1] * k, down[2] * k]) as V };
    const l = clamp(rock.from + (rock.to - rock.from) * eye.light(side.normal) - 2.2, 1, 9); faces.push({ name: 'sign', d: sign.map((o) => path(lay(eye, plane, o))).join(''), fill: { tone: `n${Math.round(l)}` as 'n3' } });
  }
  return faces;
}
