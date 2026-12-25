/**
 * What a drawing is made of: outlines, each with the name of a paint. The
 * same list is painted on a canvas, written into an SVG, taken into the
 * design file and into the app, so all four show one drawing.
 */
export type P = readonly [number, number];
/** The names of the paints; colour.ts says what each is for a hue and a ground. */
export type Paint =
  | 'petal' | 'petal-back' | 'petal-foot' | 'heart' | 'leaf' | 'leaf-back' | 'line'
  | 'grass' | 'grass-lit' | 'grass-low' | 'tick' | 'soil' | 'soil-lit' | 'soil-low' | 'furrow' | 'stone' | 'stone-low' | 'stone-edge' | 'seam' | 'shade';
export type Wash = { from: P; to: P; stops: readonly (readonly [at: number, paint: Paint])[] };
export type Shape = { name: string; d: string; fill?: Paint | Wash; line?: Paint; wide?: number; /** Rings inside one another leave a hole. */ holes?: boolean; alpha?: number };

const n = (v: number) => { const r = Math.round(v * 10) / 10; return Object.is(r, -0) ? '0' : String(r); };
/** Points as the path of one closed outline: the first, then three for every curve. */
export function curves(points: readonly P[], open = false): string {
  let d = `M${n(points[0][0])} ${n(points[0][1])}`;
  for (let i = 1; i + 2 < points.length + 1; i += 3) d += `C${n(points[i][0])} ${n(points[i][1])} ${n(points[i + 1][0])} ${n(points[i + 1][1])} ${n(points[i + 2][0])} ${n(points[i + 2][1])}`;
  return open ? d : `${d}Z`;
}
export const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Quick at first, then settling. */
export const settle = (t: number) => 1 - (1 - clamp(t)) ** 3;
/** Slow at both ends. */
export const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
/** The same numbers every time: a drawing does not shuffle itself. */
export function chance(seed: number) { let state = seed >>> 0; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; }
