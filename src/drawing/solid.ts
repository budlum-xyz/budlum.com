/**
 * Bodies in space, drawn as outlines: no pixels and no mesh, only the faces a
 * person would draw, each with the light it stands in. The camera is a long
 * way off, so what is straight stays straight and a circle becomes an ellipse;
 * a turn of the camera changes the outlines, and that is the whole animation.
 */
import { at, back, cut, map, path, tangent, type Curve, type Outline, type P } from './shape.ts';
import type { Tone } from './tones.ts';

/** Right, up, and towards the one who looks. */
export type V = readonly [number, number, number];
export type Stop = { at: number; tone: Tone };
export type Fill = { tone: Tone } | { from: P; to: P; stops: Stop[] };
/** One face of a drawing. `line` is a stroke, `glow` how much of the face is there. */
export type Face = { name: string; d: string; fill?: Fill; line?: { tone: Tone; width: number }; glow?: number };
/** From which step of a ramp to which a body goes, from its shade to its light. */
export type Stuff = { ramp: 'm' | 's' | 'n' | 'i'; from: number; to: number; shine?: number };

const RAD = Math.PI / 180;
const unit = (v: V): V => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Where the light comes from: over the left shoulder. It stays there when the camera turns. */
const LIGHT = unit([-0.5, 0.78, 0.62]);
const HALF = unit([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);

export type Camera = { yaw: number; pitch: number; roll?: number; zoom?: number; x?: number; y?: number };

export class Eye {
  private readonly m: readonly [V, V, V]; readonly zoom: number; readonly x: number; readonly y: number;
  constructor({ yaw, pitch, roll = 0, zoom = 1, x = 0, y = 0 }: Camera) {
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw * RAD), Math.sin(yaw * RAD), Math.cos(pitch * RAD), Math.sin(pitch * RAD), Math.cos(roll * RAD), Math.sin(roll * RAD)];
    const a: V = [cy, 0, sy]; const b: V = [sy * sp, cp, -cy * sp];
    this.m = [[a[0] * cr - b[0] * sr, a[1] * cr - b[1] * sr, a[2] * cr - b[2] * sr], [a[0] * sr + b[0] * cr, a[1] * sr + b[1] * cr, a[2] * sr + b[2] * cr], [-sy * cp, sp, cy * cp]];
    this.zoom = zoom; this.x = x; this.y = y;
  }
  /** A direction as the camera sees it. */
  see(v: V): V { return [dot(this.m[0], v), dot(this.m[1], v), dot(this.m[2], v)]; }
  /** Where a point stands on the paper. */
  put(v: V): P { const s = this.see(v); return [this.x + s[0] * this.zoom, this.y - s[1] * this.zoom]; }
  depth(v: V) { return dot(this.m[2], v); }
  /** How much light a face with this normal has, from none to all. */
  light(normal: V): number { const s = this.see(unit(normal)); return 0.2 + 0.8 * Math.max(0, dot(s, LIGHT)); }
  shine(normal: V): number { const s = this.see(unit(normal)); return Math.max(0, dot(s, HALF)) ** 26; }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const step = (stuff: Stuff, light: number, shine = 0) => clamp(stuff.from + (stuff.to - stuff.from) * light + (stuff.shine ?? 0) * shine, 1, 9);
export const toneOf = (stuff: Stuff, light: number, shine = 0) => `${stuff.ramp}${Math.round(step(stuff, light, shine))}` as Tone;
/** A step that lies between two, as the stops of a gradient from one to the other. */
export const tone = (eye: Eye, stuff: Stuff, normal: V): Tone => toneOf(stuff, eye.light(normal), eye.shine(normal));

/** The stops of a gradient whose steps are given at even distances: one where each step of the ramp is crossed. */
function stopsOf(ramp: Stuff['ramp'], steps: number[]): Stop[] {
  const last = steps.length - 1; const out: Stop[] = [{ at: 0, tone: `${ramp}${Math.round(steps[0])}` as Tone }];
  for (let i = 0; i < last; i++) {
    const a = steps[i]; const b = steps[i + 1]; const up = b > a;
    for (let k = up ? Math.ceil(a + 1e-6) : Math.floor(a - 1e-6); up ? k < b : k > b; k += up ? 1 : -1) out.push({ at: (i + (k - a) / (b - a)) / last, tone: `${ramp}${k}` as Tone });
  }
  out.push({ at: 1, tone: `${ramp}${Math.round(steps[last])}` as Tone });
  return out.filter((stop, i) => i === 0 || i === out.length - 1 || stop.tone !== out[i - 1].tone || stop.tone !== out[i + 1]?.tone);
}
export const between = (from: P, to: P, ramp: Stuff['ramp'], steps: number[]): Fill => { const stops = stopsOf(ramp, steps); return stops.every((stop) => stop.tone === stops[0].tone) ? { tone: stops[0].tone } : { from, to, stops }; };

/** A flat place in space: where it begins, and which way its right and its down go. */
export type Plane = { at: V; right: V; down: V };
export const lay = (eye: Eye, plane: Plane, o: readonly Curve[]): Outline => map([...o], ([x, y]) => eye.put([plane.at[0] + plane.right[0] * x + plane.down[0] * y, plane.at[1] + plane.right[1] * x + plane.down[1] * y, plane.at[2] + plane.right[2] * x + plane.down[2] * y]));
/** Out of the face: towards the one who looks at it from its front. */
export const normalOf = (plane: Plane): V => cross(plane.down, plane.right);

/** The planes of things that stand: the ground at a height, and the front at a depth. */
export const ground = (y: number): Plane => ({ at: [0, y, 0], right: [1, 0, 0], down: [0, 0, 1] });
export const front = (z: number, x = 0, y = 0): Plane => ({ at: [x, y, z], right: [1, 0, 0], down: [0, -1, 0] });

/** The runs of an outline on the paper whose outside looks along `v`: what one sees of the wall that goes that way. */
function runs(o: Outline, v: P): { curves: Curve[]; of: [number, number, number][] }[] {
  const area = o.reduce((sum, c) => sum + c[0][0] * c[3][1] - c[3][0] * c[0][1], 0); const side = area >= 0 ? 1 : -1;
  const facing = (c: Curve, t: number) => { const d = tangent(c, t); return side * (d[1] * v[0] - d[0] * v[1]); };
  const found: { curves: Curve[]; of: [number, number, number][] }[] = []; let open: (typeof found)[number] | null = null;
  o.forEach((c, i) => {
    const marks = [0]; const N = 8; let was = facing(c, 0.002);
    for (let j = 1; j <= N; j++) {
      const t = j === N ? 0.998 : j / N; const now = facing(c, t);
      if (was * now < 0) { let a = (j - 1) / N; let b = t; for (let k = 0; k < 24; k++) { const mid = (a + b) / 2; if (facing(c, mid) * was > 0) a = mid; else b = mid; } marks.push((a + b) / 2); }
      was = now;
    }
    marks.push(1);
    for (let j = 1; j < marks.length; j++) {
      const [a, b] = [marks[j - 1], marks[j]]; if (b - a < 1e-6) continue;
      if (facing(c, (a + b) / 2) > 1e-7) { if (!open) { open = { curves: [], of: [] }; found.push(open); } open.curves.push(a === 0 && b === 1 ? c : cut(c, a, b)); open.of.push([i, a, b]); } else open = null;
    }
  });
  // The first and the last are one where the outline begins in the middle of a wall.
  if (found.length > 1) { const first = found[0]; const last = found[found.length - 1]; const [p, q] = [first.curves[0][0], last.curves[last.curves.length - 1][3]]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3 && first.of[0][0] === 0 && first.of[0][1] === 0) { found.pop(); first.curves.unshift(...last.curves); first.of.unshift(...last.of); } }
  return found;
}

/**
 * The wall between an outline and the same outline further on: `near` and
 * `far` are its two ends in space, `normal` which way the wall looks at a
 * place of the outline. Its light goes along the wall and nothing else.
 */
export function wall(eye: Eye, name: string, near: Outline, far: Outline, normal: (curve: number, t: number) => V, stuff: Stuff, more: { glow?: number } = {}): Face[] {
  const v: P = [far[0][0][0] - near[0][0][0], far[0][0][1] - near[0][0][1]]; const long = Math.hypot(...v);
  if (long < 1e-3) return [];
  // Which way it goes: the middle of the one to the middle of the other.
  const mid = (o: Outline): P => { let x = 0; let y = 0; for (const c of o) { x += c[0][0] + c[3][0]; y += c[0][1] + c[3][1]; } return [x / o.length / 2, y / o.length / 2]; };
  const [a, b] = [mid(near), mid(far)]; const way: P = [b[0] - a[0], b[1] - a[1]]; const w = Math.hypot(...way) || 1; const across: P = [-way[1] / w, way[0] / w];
  return runs(near, way).map(({ curves, of }, i) => {
    const other = of.map(([c, from, to]) => cut(far[c], from, to));
    const seen: [number, number][] = [];
    of.forEach(([c, from, to]) => { for (let k = 0; k <= 6; k++) { const t = from + ((to - from) * k) / 6; const p = at(near[c], t); const u = normal(c, t); seen.push([p[0] * across[0] + p[1] * across[1], step(stuff, eye.light(u), eye.shine(u))]); } });
    seen.sort((p, q) => p[0] - q[0]);
    const [low, high] = [seen[0][0], seen[seen.length - 1][0]]; const N = 24; const steps: number[] = []; let j = 0;
    for (let k = 0; k <= N; k++) { const s = low + ((high - low) * k) / N; while (j < seen.length - 2 && seen[j + 1][0] < s) j++; const [p, q] = [seen[j], seen[j + 1] ?? seen[j]]; const part = q[0] - p[0] < 1e-6 ? 0 : clamp((s - p[0]) / (q[0] - p[0]), 0, 1); steps.push(p[1] + (q[1] - p[1]) * part); }
    const base = curves[0][0]; const off = base[0] * across[0] + base[1] * across[1]; const point = (s: number): P => [base[0] + across[0] * (s - off), base[1] + across[1] * (s - off)];
    return { name: i ? `${name} ${i + 1}` : name, d: path([...curves, ...back(other)]), fill: between(point(low), point(high), stuff.ramp, steps), ...more };
  });
}

/** The outside of a flat outline at a place of it, in its own plane. */
const outside = (o: Outline, plane: Plane, slope = 0) => {
  const area = o.reduce((sum, c) => sum + c[0][0] * c[3][1] - c[3][0] * c[0][1], 0); const side = area >= 0 ? 1 : -1; const up = unit(normalOf(plane));
  return (curve: number, t: number): V => { const d = tangent(o[curve], clamp(t, 0.02, 0.98)); const l = Math.hypot(...d) || 1; const x = (side * d[1]) / l; const y = (-side * d[0]) / l; return [plane.right[0] * x + plane.down[0] * y + up[0] * slope, plane.right[1] * x + plane.down[1] * y + up[1] * slope, plane.right[2] * x + plane.down[2] * y + up[2] * slope]; };
};

export type Body = { name: string; outline: Outline; plane: Plane; /** How far it goes on behind its face. */ deep: number; stuff: Stuff; /** What it narrows to at its far end. */ taper?: number; face?: Stuff; glow?: number; bare?: boolean };
/** A body: its face, and the wall that goes back from it. The wall comes first, the face lies on it. */
export function body(eye: Eye, { name, outline, plane, deep, stuff, taper = 1, face = stuff, glow, bare = false }: Body): Face[] {
  const up = unit(normalOf(plane)); const away: V = [plane.at[0] - up[0] * deep, plane.at[1] - up[1] * deep, plane.at[2] - up[2] * deep];
  const near = lay(eye, plane, outline); const small = taper === 1 ? outline : map(outline, ([x, y]) => [x * taper, y * taper]); const far = lay(eye, { ...plane, at: away }, small);
  const wide = Math.max(...outline.map((c) => Math.hypot(...c[0]))); const slope = taper === 1 ? 0 : -((1 - taper) * wide) / Math.max(0.01, deep);
  const seen = eye.see(up)[2] >= 0; const more = glow === undefined ? {} : { glow };
  const side = wall(eye, `${name} side`, seen ? near : far, seen ? far : near, outside(outline, plane, slope), stuff, more);
  const lid: Face = { name, d: path(seen ? near : far), fill: { tone: tone(eye, face, seen ? up : [-up[0], -up[1], -up[2]]) }, ...more };
  return bare ? side : [...side, lid];
}
/** A flat outline drawn on a plane: a window, a sign, a line on a cover. */
export const on = (eye: Eye, name: string, plane: Plane, o: readonly Curve[], what: Omit<Face, 'name' | 'd'>, open = false): Face => ({ name, d: path(lay(eye, plane, o), open), ...what });
export { unit, dot, clamp };
