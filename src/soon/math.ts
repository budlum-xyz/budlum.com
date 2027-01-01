/** Small sums for a world of three directions. A matrix is twelve numbers: three rows of a turn and a place, each row `x y z t`. */
export type V3 = readonly [number, number, number];
export type M34 = Float32Array;
export const RAD = Math.PI / 180; export const TAU = Math.PI * 2;
export const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Closer to where it should be, as fast at every rate of pictures. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
/** A turn the short way round, between minus and plus half a round. */
export const around = (a: number) => { const t = (a + Math.PI) % TAU; return (t < 0 ? t + TAU : t) - Math.PI; };
/** The same numbers every time. */
export function chance(seed: number) { let state = seed >>> 0; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; }
/** One number for a place, always the same one: from 0 to 1. */
export function noted(x: number, y: number, salt = 0): number { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(salt | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const long = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const l = long(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const between = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export const still = (): M34 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
/** `a` after `b`: what `b` does comes first. */
export function after(a: M34, b: M34, out: M34 = new Float32Array(12)): M34 {
  for (let r = 0; r < 3; r++) { const [p, q, s, t] = [a[r * 4], a[r * 4 + 1], a[r * 4 + 2], a[r * 4 + 3]]; for (let c = 0; c < 4; c++) out[r * 4 + c] = p * b[c] + q * b[4 + c] + s * b[8 + c] + (c === 3 ? t : 0); }
  return out;
}
export const put = (m: M34, p: V3): V3 => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
/** The same the other way round, for one that only turns. */ export const turnBack = (m: M34, p: V3): V3 => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
export const turnOnly = (m: M34, p: V3): V3 => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[4] * p[0] + m[5] * p[1] + m[6] * p[2], m[8] * p[0] + m[9] * p[1] + m[10] * p[2]];
/** The way back: what a turn, a size and a place did is undone. */
export function inverse(m: M34): M34 {
  const [a, b, c, x, d, e, f, y, g, h, i, z] = m; const A = e * i - f * h; const B = c * h - b * i; const C = b * f - c * e; const k = 1 / (a * A + d * B + g * C || 1e-9); const out = new Float32Array([A * k, B * k, C * k, 0, (f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k, 0, (d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k, 0]); for (let r = 0; r < 12; r += 4) out[r + 3] = -(out[r] * x + out[r + 1] * y + out[r + 2] * z); return out;
}
export const moved = (x: number, y: number, z: number): M34 => new Float32Array([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]);
export function turnX(a: number): M34 { const [c, s] = [Math.cos(a), Math.sin(a)]; return new Float32Array([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]); }
export function turnY(a: number): M34 { const [c, s] = [Math.cos(a), Math.sin(a)]; return new Float32Array([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]); }
export function turnZ(a: number): M34 { const [c, s] = [Math.cos(a), Math.sin(a)]; return new Float32Array([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]); }
export const scaled = (x: number, y: number, z: number): M34 => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]);
export const all = (...list: M34[]): M34 => list.reduce((a, b) => after(a, b));
/** Something turned round a place of its own, and that place carried to another. */
export const about = (from: V3, turn: M34, to: V3 = from): M34 => all(moved(to[0], to[1], to[2]), turn, moved(-from[0], -from[1], -from[2]));
/** The shortest turn that brings the direction `a` to `b`. Both have the length one. */
export function toward(a: V3, b: V3): M34 {
  const v = cross(a, b); const c = dot(a, b); if (c < -0.9999) return new Float32Array([-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0]); const k = 1 / (1 + c);
  return new Float32Array([v[0] * v[0] * k + c, v[0] * v[1] * k - v[2], v[0] * v[2] * k + v[1], 0, v[1] * v[0] * k + v[2], v[1] * v[1] * k + c, v[1] * v[2] * k - v[0], 0, v[2] * v[0] * k - v[1], v[2] * v[1] * k + v[0], v[2] * v[2] * k + c, 0]);
}
/** A part of the way from one turn to another, the short way round, and nothing of where they are. */
export function partly(a: M34, b: M34, k: number): M34 {
  const m = after(new Float32Array([a[0], a[4], a[8], 0, a[1], a[5], a[9], 0, a[2], a[6], a[10], 0]), new Float32Array([b[0], b[1], b[2], 0, b[4], b[5], b[6], 0, b[8], b[9], b[10], 0])); const far = Math.acos(clamp((m[0] + m[5] + m[10] - 1) / 2, -1, 1)); const way: V3 = [m[9] - m[6], m[2] - m[8], m[4] - m[1]]; const only = after(a, still()); only[3] = 0; only[7] = 0; only[11] = 0; if (far < 1e-4) return only; const [x, y, z] = long(way) < 1e-5 ? [1, 0, 0] : unit(way); const [c, s] = [Math.cos(far * k), Math.sin(far * k)]; const t = 1 - c;
  return after(only, new Float32Array([c + t * x * x, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, c + t * y * y, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, c + t * z * z, 0]));
}
/** Longer along a direction and thinner across it, as something soft is. */
export function drawn(way: V3, along: number, across: number): M34 { const d = along - across; const [x, y, z] = way; return new Float32Array([across + d * x * x, d * x * y, d * x * z, 0, d * y * x, across + d * y * y, d * y * z, 0, d * z * x, d * z * y, across + d * z * z, 0]); }

/** What a camera sees, in the order the graphics card reads: four columns. */
export type M44 = Float32Array;
export function lens(fov: number, aspect: number, near: number, far: number): M44 { const f = 1 / Math.tan(fov / 2); const n = 1 / (near - far); return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * n, -1, 0, 0, 2 * far * near * n, 0]); }
export function flat(half: number, aspect: number, near: number, far: number): M44 { return new Float32Array([1 / (half * aspect), 0, 0, 0, 0, 1 / half, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]); }
/** From the world to an eye at `at` that has these three directions: right, up and back. */
export function seen(at: V3, right: V3, up: V3, back: V3): M44 { return new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, at), -dot(up, at), -dot(back, at), 1]); }
export function joined(a: M44, b: M44, out: M44 = new Float32Array(16)): M44 { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return out; }
