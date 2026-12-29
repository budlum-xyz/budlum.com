/**
 * What moves is a number that goes somewhere. The curves are those of the
 * films in the design file, by the same letters, so that what is timed there
 * is timed here; and one more, `f`, for what falls: as heavy things do, slowly
 * first, and never faster than an eye can follow. Time is counted in seconds.
 */
export type Curve = 'l' | 'o' | 'io' | 's' | 'd' | 'i' | 'b' | 'bb' | 'up' | 'dn' | 'f';
const CURVES: Record<Exclude<Curve, 'l'>, readonly [number, number, number, number]> = {
  o: [0.23, 1, 0.32, 1], io: [0.65, 0, 0.35, 1], s: [0.37, 0, 0.63, 1], d: [0.32, 0.72, 0, 1], i: [0.55, 0, 0.9, 0.45], b: [0.34, 1.45, 0.5, 1], bb: [0.3, 1.9, 0.5, 1], up: [0.2, 0.6, 0.4, 1], dn: [0.6, 0, 0.85, 0.45], f: [0.36, 0, 0.7, 0.28],
};
/** Where a curve is at `u` of its time. Read once for every hundredth, and between them straight. */
const known = new Map<Curve, Float32Array>(); const STEPS = 100;
function table(name: Exclude<Curve, 'l'>): Float32Array {
  const had = known.get(name); if (had) return had; const [x1, y1, x2, y2] = CURVES[name]; const out = new Float32Array(STEPS + 1);
  const at = (a: number, b: number, t: number) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  for (let i = 0; i <= STEPS; i++) { let low = 0; let high = 1; let t = 0; for (let k = 0; k < 22; k++) { t = (low + high) / 2; if (at(x1, x2, t) < i / STEPS) low = t; else high = t; } out[i] = at(y1, y2, t); }
  out[0] = 0; out[STEPS] = 1; known.set(name, out); return out;
}
export function curve(name: Curve, u: number): number {
  if (u <= 0) return 0; if (u >= 1) return 1; if (name === 'l') return u;
  const all = table(name); const x = u * STEPS; const i = Math.floor(x); return all[i] + (all[i + 1] - all[i]) * (x - i);
}

type Part = { from: number; to: number; a: number; b: number; e: Curve };
/** One number over time. Moves can be said ahead of time; what is said later for the same time takes over from where the number is then. */
export class Track {
  private parts: Part[] = []; private rest: number;
  constructor(value: number) { this.rest = value; }
  set(value: number) { this.parts = []; this.rest = value; }
  /** From `t` on, go to `value` in `long`. */
  to(t: number, long: number, value: number, e: Curve = 'o') {
    const a = this.at(t); while (this.parts.length && this.parts[this.parts.length - 1].from >= t) this.parts.pop();
    const last = this.parts[this.parts.length - 1]; if (last && last.to > t) { this.parts.pop(); this.cut(last, t); }
    this.parts.push({ from: t, to: t + Math.max(long, 0.001), a, b: value, e });
  }
  /** A move that is broken off keeps its way until then. */
  private cut({ from, to, a, b, e }: Part, until: number) {
    const steps = clampSteps((until - from) / 0.03); let before = a;
    for (let i = 1; i <= steps; i++) { const t = from + ((until - from) * i) / steps; const value = a + (b - a) * curve(e, (t - from) / (to - from)); this.parts.push({ from: from + ((until - from) * (i - 1)) / steps, to: t, a: before, b: value, e: 'l' }); before = value; }
  }
  at(t: number): number {
    for (let i = this.parts.length - 1; i >= 0; i--) { const one = this.parts[i]; if (t >= one.to) return one.b; if (t >= one.from) return one.a + (one.b - one.a) * curve(one.e, (t - one.from) / (one.to - one.from)); }
    return this.parts.length ? this.parts[0].a : this.rest;
  }
  /** The same, and what is over by then is forgotten. */
  now(t: number): number { while (this.parts.length > 1 && this.parts[0].to < t && this.parts[1].from <= t) this.parts.shift(); if (this.parts.length === 1 && this.parts[0].to <= t) { this.rest = this.parts[0].b; this.parts = []; } return this.at(t); }
  busy(t: number): boolean { return this.parts.length > 0 && this.parts[this.parts.length - 1].to > t; }
  get end(): number { return this.parts.length ? this.parts[this.parts.length - 1].b : this.rest; }
}
const clampSteps = (n: number) => Math.min(8, Math.max(1, Math.ceil(n)));

/** A number on a spring: it follows what it is told, a little late and a little too far. */
export class Spring {
  v = 0; x: number; aim: number; pull: number; hold: number;
  constructor(x = 0, pull = 170, hold = 19) { this.x = x; this.aim = x; this.pull = pull; this.hold = hold; }
  step(dt: number, aim = this.aim): number { this.aim = aim; let left = Math.min(dt, 0.1); while (left > 1e-6) { const h = Math.min(left, 0.008); this.v += ((this.aim - this.x) * this.pull - this.v * this.hold) * h; this.x += this.v * h; left -= h; } return this.x; }
  /** The same without ever going too far: it leaves gently and arrives gently, and the more `rate` is the sooner. As exact for a long picture as for a short one. */
  soft(dt: number, aim: number, rate: number): number { this.aim = aim; const off = this.x - aim; const goes = this.v + rate * off; const stays = Math.exp(-rate * dt); this.x = aim + (off + goes * dt) * stays; this.v = (this.v - rate * goes * dt) * stays; return this.x; }
  set(x: number) { this.x = x; this.aim = x; this.v = 0; }
}
