/**
 * Outlines as cubic curves. Everything here is cut from the brand's own
 * figure: a cell of twenty-four units, tips of one unit, arcs of ten.
 */
export type P = readonly [number, number];
/** One curve: where it begins, its two handles, where it ends. */
export type Curve = readonly [P, P, P, P];
/** A closed outline, clockwise on the screen (y goes down). */
export type Outline = Curve[];

const K = 0.5522847498307936;
export const line = (a: P, b: P): Curve => [a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [b[0] - (b[0] - a[0]) / 3, b[1] - (b[1] - a[1]) / 3], b];
/** An arc around `c` from the angle `from` to `to`, a quarter or less at a time. */
export function arc(c: P, r: number, from: number, to: number): Curve[] {
  const count = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2) - 1e-9)); const step = (to - from) / count; const k = (4 / 3) * Math.tan(step / 4);
  return Array.from({ length: count }, (_, i): Curve => {
    const a = from + i * step; const b = a + step;
    const at = (t: number): P => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
    const p = at(a); const q = at(b);
    return [p, [p[0] - k * r * Math.sin(a), p[1] + k * r * Math.cos(a)], [q[0] + k * r * Math.sin(b), q[1] - k * r * Math.cos(b)], q];
  });
}
const Q = Math.PI / 2;

/** A box with round corners, around the middle; `r` for all four or for each: above left, above right, below right, below left. */
export function box(w: number, h: number, r: number | [number, number, number, number]): Outline {
  const [a, b, c, d] = typeof r === 'number' ? [r, r, r, r] : r; const x = w / 2; const y = h / 2; const out: Outline = [];
  const corner = (cx: number, cy: number, radius: number, from: number) => { if (radius > 0) out.push(...arc([cx, cy], radius, from, from + Q)); };
  const to = (from: P, end: P) => { if (Math.hypot(end[0] - from[0], end[1] - from[1]) > 1e-6) out.push(line(from, end)); };
  to([-x + a, -y], [x - b, -y]); corner(x - b, -y + b, b, -Q); to([x, -y + b], [x, y - c]); corner(x - c, y - c, c, 0);
  to([x - c, y], [-x + d, y]); corner(-x + d, y - d, d, Q); to([-x, y - d], [-x, -y + a]); corner(-x + a, -y + a, a, Math.PI);
  return out;
}
export const circle = (r: number, c: P = [0, 0]): Outline => arc(c, r, -Math.PI, Math.PI);

/** The sparkle: four tips of `tip`, and between them arcs that bend inwards. Its reach is 12. */
export function sparkle(reach = 12, tip = 1): Outline {
  const s = reach / 12; const e = 11 * s; const t = tip * s; const r = e - t; const o: Outline = [];
  const tips: [P, number][] = [[[0, -e], -Math.PI], [[e, 0], -Q], [[0, e], 0], [[-e, 0], Q]]; const corners: P[] = [[e, -e], [e, e], [-e, e], [-e, -e]];
  tips.forEach(([c, from], i) => { o.push(...arc(c, t, from, from + Math.PI)); const turn = Math.PI - i * -Q; o.push(...arc(corners[i], r, turn, turn - Q)); });
  return o;
}
/** One petal of a cell: where two circles of the radius ten meet. It stands on the point 0,0 and rises to -14.8. */
export const PETAL = { length: 14.816, half: 3.283, radius: 10, foot: 1.41 } as const;

export const map = (o: Outline, to: (p: P) => P): Outline => o.map((c) => [to(c[0]), to(c[1]), to(c[2]), to(c[3])]);
export const move = (o: Outline, dx: number, dy: number) => map(o, ([x, y]) => [x + dx, y + dy]);
export const scale = (o: Outline, sx: number, sy = sx) => map(o, ([x, y]) => [x * sx, y * sy]);
export const turn = (o: Outline, degrees: number) => { const a = (degrees * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a); return map(o, ([x, y]) => [x * c - y * s, x * s + y * c]); };
export const back = (o: readonly Curve[]): Curve[] => [...o].reverse().map((c) => [c[3], c[2], c[1], c[0]]);

const n = (v: number) => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? '0' : String(r); };
const flat = (c: Curve) => { const [a, b, d, e] = c; const w = Math.hypot(e[0] - a[0], e[1] - a[1]); if (w < 1e-9) return true; const off = (p: P) => Math.abs((e[0] - a[0]) * (p[1] - a[1]) - (e[1] - a[1]) * (p[0] - a[0])) / w; return off(b) < 0.004 && off(d) < 0.004; };
/** Curves as the path of an SVG; `open` leaves it open. */
export function path(curves: readonly Curve[], open = false): string {
  if (!curves.length) return '';
  let d = `M${n(curves[0][0][0])} ${n(curves[0][0][1])}`; let at = curves[0][0];
  for (const c of curves) {
    if (Math.hypot(c[0][0] - at[0], c[0][1] - at[1]) > 0.01) d += `L${n(c[0][0])} ${n(c[0][1])}`;
    d += flat(c) ? `L${n(c[3][0])} ${n(c[3][1])}` : `C${n(c[1][0])} ${n(c[1][1])} ${n(c[2][0])} ${n(c[2][1])} ${n(c[3][0])} ${n(c[3][1])}`; at = c[3];
  }
  return open ? d : `${d}Z`;
}
export const at = (c: Curve, t: number): P => { const u = 1 - t; const a = u * u * u; const b = 3 * u * u * t; const d = 3 * u * t * t; const e = t * t * t; return [a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0], a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1]]; };
export const tangent = (c: Curve, t: number): P => { const u = 1 - t; const d = (i: 0 | 1) => 3 * u * u * (c[1][i] - c[0][i]) + 6 * u * t * (c[2][i] - c[1][i]) + 3 * t * t * (c[3][i] - c[2][i]); return [d(0), d(1)]; };
/** The part of a curve between `a` and `b`. */
export function cut(c: Curve, a: number, b: number): Curve {
  const p = at(c, a); const q = at(c, b); const s = (b - a) / 3; const u = tangent(c, a); const v = tangent(c, b);
  return [p, [p[0] + u[0] * s, p[1] + u[1] * s], [q[0] - v[0] * s, q[1] - v[1] * s], q];
}
/** Smooth curves through points, with the tangents that a drawing pen would take. */
export function through(points: readonly P[]): Curve[] {
  const m = points.map((_, i): P => { const a = points[Math.max(0, i - 1)]; const b = points[Math.min(points.length - 1, i + 1)]; const w = i === 0 || i === points.length - 1 ? 1 : 2; return [(b[0] - a[0]) / w, (b[1] - a[1]) / w]; });
  // The ends lean on what comes after them, so that a stem does not stand off straight.
  if (points.length > 2) { const e = points.length - 1; m[0] = [2 * (points[1][0] - points[0][0]) - m[1][0], 2 * (points[1][1] - points[0][1]) - m[1][1]]; m[e] = [2 * (points[e][0] - points[e - 1][0]) - m[e - 1][0], 2 * (points[e][1] - points[e - 1][1]) - m[e - 1][1]]; }
  return points.slice(1).map((q, i): Curve => { const p = points[i]; return [p, [p[0] + m[i][0] / 3, p[1] + m[i][1] / 3], [q[0] - m[i + 1][0] / 3, q[1] - m[i + 1][1] / 3], q]; });
}
export { K as QUARTER };
