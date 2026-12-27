/** Small sums that everything drawn here is made with. */
export type P = readonly [number, number];
export const RAD = Math.PI / 180;
export const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** The same numbers every time: a drawing does not shuffle itself. */
export function chance(seed: number) { let state = seed >>> 0; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; }
/** A number that stays with a word: which flower somebody is, which colour their picture has. */
export function numberOf(word: string): number { let h = 2166136261; for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619); return (h ^ (h >>> 13)) >>> 0; }
/** An outline of absolute M, L, C and Z as numbers: the first point, then three for each part. A straight part is a curve that does not bend. */
export function points(d: string): P[] {
  const found = d.match(/[MLCZ]|-?\d*\.?\d+/g) ?? []; const out: P[] = []; let kind = ''; let last: P = [0, 0];
  for (let i = 0; i < found.length;) {
    if (/[A-Z]/.test(found[i])) { kind = found[i]; i += 1; if (kind === 'Z') continue; }
    if (kind === 'C') { for (let k = 0; k < 3; k++) { last = [Number(found[i]), Number(found[i + 1])]; out.push(last); i += 2; } continue; }
    const to: P = [Number(found[i]), Number(found[i + 1])]; i += 2;
    if (kind === 'M') out.push(to); else out.push([mix(last[0], to[0], 1 / 3), mix(last[1], to[1], 1 / 3)], [mix(last[0], to[0], 2 / 3), mix(last[1], to[1], 2 / 3)], to);
    last = to; kind = 'L';
  }
  return out;
}
