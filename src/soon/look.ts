/**
 * The colours of the world. They are those of the design file: white, black
 * and one colour of the brand's ring, and every other one keeps its distance
 * from it, so that turning the ring turns them all. The floor has one of the
 * three and the sky has one, each chosen by a cube of its own.
 */
export type Ground = 'light' | 'dark' | 'colored';
export type Look = { floor: Ground; sky: Ground; hue: number };
export type RGBA = [number, number, number, number];
/** The brand's own green on its ring; the ring is turned in steps, thirty colours in all. */
export const GREEN = 96; export const STEP = 12;
export const FIRST: Look = { floor: 'dark', sky: 'dark', hue: GREEN };
/** In the order they follow one another. */
export const GROUNDS = ['light', 'dark', 'colored'] as const;
export const following = (one: Ground): Ground => GROUNDS[(GROUNDS.indexOf(one) + 1) % GROUNDS.length];
export const snap = (hue: number) => (((Math.round(hue / STEP) * STEP) % 360) + 360) % 360;

export function hsl(h: number, s: number, l: number, a = 1): RGBA { const q = (s / 100) * Math.min(l / 100, 1 - l / 100); const part = (n: number) => { const k = (((n + h / 30) % 12) + 12) % 12; return l / 100 - q * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [part(0), part(8), part(4), a]; }
export const hex = (v: string, a = 1): RGBA => [parseInt(v.slice(1, 3), 16) / 255, parseInt(v.slice(3, 5), 16) / 255, parseInt(v.slice(5, 7), 16) / 255, a];
export const over = (top: RGBA, under: RGBA): RGBA => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as RGBA;
export const css = ([r, g, b, a]: RGBA) => `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)}${a < 1 ? ` / ${+a.toFixed(3)}` : ''})`;
const WHITE = '#fbfcfa'; const BLACK = '#060705';
/** The colour the ring has there: all of them are as strong and as light as the green. */
export const main = (hue: number) => hsl(hue, 18.6, 61);

export type Tint = 'white' | 'green' | 'purple' | 'deep' | number;
export type Petal = { petal: RGBA; foot: RGBA; line: RGBA };
/** A petal's colours: those of the garden, and for a number the ones the ring has there, as far from each other as the green ones are. */
export function petals(tint: Tint, floor: Ground, h: number): Petal {
  if (typeof tint === 'number') return { petal: main(tint), foot: hsl(tint, 14.6, 50.4), line: floor === 'dark' ? hsl(tint - 7.1, 13.7, 30) : hsl(tint - 11.1, 11.7, 36.9) };
  if (floor === 'colored') return { white: { petal: hex(WHITE), foot: hsl(h + 1.2, 21.3, 88), line: hsl(h - 11, 9.83, 33.9) }, green: { petal: hsl(h - 1.1, 28.3, 82), foot: hsl(h + 1.1, 21.7, 72), line: hsl(h - 12.2, 14.1, 32) }, purple: { petal: hsl(h + 8, 24.4, 91.2), foot: hsl(h, 21.6, 80), line: hsl(h - 12.8, 12.1, 33.9) }, deep: { petal: hsl(h - 10.3, 14.9, 34.1), foot: hsl(h - 12.2, 17.3, 26.1), line: hsl(h - 9.4, 22.2, 14.1) } }[tint];
  const dark = floor === 'dark';
  return { white: { petal: hex(WHITE), foot: dark ? hsl(h - 1.4, 17.1, 83.9) : hsl(h - 2.9, 17.5, 87.6), line: hsl(0, 0, 41.2) }, green: { petal: main(h), foot: hsl(h, 14.6, 50.4), line: dark ? hsl(h - 7.1, 13.7, 30) : hsl(h - 11.1, 11.7, 36.9) }, purple: { petal: hex('#9d89ae'), foot: hex('#8571a0'), line: hex(dark ? '#4d4860' : '#585369') }, deep: { petal: hex(dark ? '#6c6681' : '#585369'), foot: hex(dark ? '#58526c' : '#47425a'), line: hex('#312d40') } }[tint];
}
/** What does not change with the ground. */
export const OWN = { stem: hex('#6f8462'), stemLine: hex('#3e4a33'), leaf: hex('#7c9069'), leafLine: hex('#4e5b42'), heart: hex('#adac88') } as const;

export type Floor = { ground: RGBA; line: RGBA; open: RGBA; shade: RGBA; shine: RGBA; glows: readonly [RGBA, RGBA, RGBA, RGBA] };
export function floorOf(floor: Ground, h: number): Floor {
  if (floor === 'light') return { ground: hex(WHITE), line: hsl(h, 16.1, 30.4, 0.129), open: hsl(h, 18.6, 61, 0.439), shade: [29 / 255, 42 / 255, 24 / 255, 0.42], shine: [1, 1, 1, 0], glows: [hsl(h, 18.6, 61, 0.259), hsl(h, 18.6, 61, 0.361), hsl(h, 18.6, 61, 0.22), hsl(h, 18.6, 61, 0.4)] };
  if (floor === 'dark') return { ground: hex(BLACK), line: hsl(h - 3.9, 25.4, 86.9, 0.102), open: hsl(h, 18.6, 61, 0.322), shade: [0, 0, 0, 0.62], shine: hex(WHITE, 0.502), glows: [hsl(h, 18.6, 61, 0.22), hsl(h, 18.6, 61, 0.278), hsl(h, 18.6, 61, 0.2), hsl(h, 18.6, 61, 0.322)] };
  return { ground: main(h), line: hsl(h - 11, 23.9, 13.9, 0.169), open: hex(WHITE, 0.361), shade: hsl(h - 11, 23.9, 13.9, 0.42), shine: [1, 1, 1, 0.24], glows: [hsl(h + 2.3, 32.6, 82, 0.62), hsl(h - 7.3, 16.8, 42, 0.4), hsl(h + 2.3, 32.6, 82, 0.439), hsl(h - 7.4, 16.7, 40, 0.42)] };
}
/**
 * The sky is deep, and nothing lies in it but what the brand has: its sparkle,
 * its stones, its light. The air is lighter at the horizon, lightest under the
 * large sparkle, and on the other side it has the brand's other colour.
 */
export type Sky = {
  /** At the horizon: everywhere, under the large sparkle, and on the side it does not reach. */ air: RGBA; under: RGBA; away: RGBA; /** Half way up, and above. */ half: RGBA; top: RGBA;
  /** The light round the large sparkle, and the two that lie among the stars. */ glow: RGBA; veil: readonly [RGBA, RGBA];
  /** A large sparkle from its lightest to its darkest, and its edge where it is not full. */ moon: readonly [RGBA, RGBA, RGBA]; edge: RGBA;
  /** The darkest and the lightest of a stone. */ stone: readonly [RGBA, RGBA]; /** The ten colours of the ring as the small sparkles have them. */ small: readonly RGBA[]; /** 1 where what shines is added to what is behind it, 0 where it covers it. */ shines: number;
};
/** The ten colours of the brand's ring, each as strong and as light as its green. */
export const RING = [96, 131, 169, 204, 240, 276, 311, 349, 24, 60] as const;
const VIOLET = '#9d89ae';
export function skyOf(sky: Ground, h: number): Sky {
  const { ground } = floorOf(sky, h); const at = (a: RGBA) => over(a, ground); const g = (a: number) => at(hsl(h, 18.6, 61, a)); const violet = (a: number) => at(hex(VIOLET, a));
  if (sky === 'light') return { air: g(0.3), under: g(0.5), away: violet(0.26), half: g(0.1), top: ground, glow: hsl(h, 18.6, 61, 0.5), veil: [hsl(h, 18.6, 61, 0.22), hex(VIOLET, 0.16)], moon: [hsl(h - 3.4, 23.6, 89.2), hsl(h - 1.1, 19.8, 67.3), hsl(h - 1.4, 14.9, 46.1)], edge: hsl(h - 1.4, 18.9, 7.25), stone: [hsl(h, 3, 46), hex(WHITE)], small: RING.map((one) => hsl(one, 20, 52)), shines: 0 };
  if (sky === 'colored') return { air: at(hsl(h + 2.3, 32.6, 82, 0.56)), under: at(hsl(h + 2.3, 36, 90, 0.86)), away: at(hsl(h - 7.3, 16.8, 42, 0.34)), half: at(hsl(h + 2.3, 32.6, 82, 0.16)), top: at(hsl(h - 7.3, 16.8, 42, 0.3)), glow: hsl(h + 2.3, 40, 93, 0.6), veil: [hsl(h + 2.3, 32.6, 82, 0.3), hsl(h - 7.4, 16.7, 40, 0.24)], moon: [hex(WHITE), hsl(h + 1.1, 24, 90), hsl(h + 1.1, 21.7, 74)], edge: hsl(h - 12.6, 31.7, 5), stone: [hsl(h - 7.3, 12, 38), hsl(h + 2.2, 31.1, 90)], small: RING.map((one) => hsl(one, 40, 92)), shines: 0.35 };
  return { air: g(0.17), under: g(0.62), away: violet(0.3), half: g(0.05), top: at([0, 0, 0, 0.45]), glow: hsl(h + 2, 30, 78, 0.6), veil: [hsl(h, 22, 56, 0.24), hsl(271, 30, 58, 0.36)], moon: [hex(WHITE), hsl(h - 1.4, 24.7, 83.3), main(h)], edge: hex(WHITE), stone: [hex('#000000'), hex('#ffffff')], small: RING.map((one) => hsl(one, 42, 84)), shines: 1 };
}
/** What is built of cubes: its top, its line, its side where it is light and at its foot, as the heart has them. */
export type Built = { full: RGBA; line: RGBA; side: RGBA; foot: RGBA };
export type Garden = { /** Every other bed has the other colour. */ beds: readonly [Built, Built]; /** What lies in the middle of a place. */ sign: Built; /** The cubes of the floor when they rise. */ loose: Built; /** The flower on a cube, and how much of it is seen from far away. */ white: RGBA; ink: RGBA };
export function gardenOf(floor: Ground, h: number): Garden {
  const of = floorOf(floor, h); const full = main(h); const line: RGBA = [0, 0, 0, 0.2]; const violet = hex(VIOLET);
  if (floor === 'colored') { const pale = hex(WHITE); const side = hsl(h, 21.6, 80); return { beds: [{ full: pale, line: hsl(h - 11, 23.9, 13.9, 0.24), side, foot: hsl(h - 7, 16.8, 46) }, { full: hsl(276, 26, 88), line: hsl(276, 23.9, 13.9, 0.24), side: hsl(276, 20, 76), foot: hsl(h - 7, 16.8, 46) }], sign: { full: pale, line: hsl(h - 11, 23.9, 13.9, 0.24), side, foot: hsl(h - 7, 16.8, 46) }, loose: { full: of.ground, line: of.line, side: hsl(h - 7.3, 16.8, 48), foot: hsl(h, 21.6, 84) }, white: [1, 1, 1, 0.16], ink: hsl(h - 12.6, 31.7, 12) }; }
  const dark = floor === 'dark'; const foot = dark ? hsl(h - 6, 17, 13) : hsl(h - 1.4, 14.9, 40);
  return { beds: [{ full, line, side: dark ? hsl(h - 4, 15.5, 41) : hsl(h - 1.4, 14.9, 50), foot }, { full: violet, line, side: dark ? hsl(272, 15, 41) : hsl(272, 15, 51), foot: dark ? hsl(268, 14, 14) : hsl(270, 14, 40) }], sign: { full, line, side: dark ? hsl(h - 4, 15.5, 41) : hsl(h - 1.4, 14.9, 50), foot }, loose: { full: of.ground, line: of.line, side: over([...main(h).slice(0, 3), dark ? 0.22 : 0.42] as RGBA, of.ground), foot: main(h) }, white: [1, 1, 1, 0.12], ink: hsl(h - 1.4, 18.9, 7.25) };
}
/** The ring as it is painted: the green stands above on the right, and the others follow it clockwise. Where each colour is on it, in degrees from above. */
const ON_RING: readonly (readonly [hue: number, degrees: number])[] = [[96, 45], [168, 110], [204, 165], [272, 235], [350, 305], [405, 360], [456, 405]];
const meets = (from: 0 | 1, value: number) => { const to = from ? 0 : 1; let v = value; const low = ON_RING[0][from]; while (v < low) v += 360; while (v >= low + 360) v -= 360; const i = Math.max(1, ON_RING.findIndex((one) => one[from] > v)); const [a, b] = [ON_RING[i - 1], ON_RING[i]]; return a[to] + ((v - a[from]) / (b[from] - a[from])) * (b[to] - a[to]); };
export const degreesOf = (hue: number) => meets(0, hue);
export const hueAt = (degrees: number) => snap(meets(1, degrees));
