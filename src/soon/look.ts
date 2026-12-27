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
 * The sky is the same ground, folded up behind the floor: the cubes of the garden
 * from the horizon to straight above, in one of the three grounds the site has.
 */
export type Sky = { /** At the horizon, a little over it, half way, and above. */ steps: readonly [RGBA, RGBA, RGBA, RGBA]; /** How high the first three reach, in parts of the way up. */ at: readonly [number, number, number]; /** Its cubes, as those of the floor. */ cubes: Floor; /** A sign that is pressed, from its light side to its dark one, and its edge at rest. */ press: readonly [RGBA, RGBA, RGBA, RGBA]; /** The darkest and the lightest of a stone. */ stone: readonly [RGBA, RGBA]; /** How light the small sparkles are. */ pale: number };
export function skyOf(sky: Ground, h: number): Sky {
  const cubes = floorOf(sky, h); const top = cubes.ground; const at = [0, 0.17, 0.5] as const; const press = (a: RGBA, b: RGBA, c: RGBA, d: RGBA) => [a, b, c, d] as const;
  if (sky === 'light') return { steps: [over(hsl(h, 18.6, 61, 0.4), top), over(hsl(h, 18.6, 61, 0.15), top), top, top], at, cubes, press: press(hsl(h - 3.4, 23.6, 89.2), hsl(h - 1.1, 19.8, 67.3), hsl(h - 1.4, 14.9, 46.1), hsl(h - 1.4, 18.9, 7.25)), stone: [hsl(h, 3, 50), hex(WHITE)], pale: 58 };
  if (sky === 'colored') return { steps: [over(hsl(h + 2.3, 32.6, 82, 0.62), top), over(hsl(h + 2.3, 32.6, 82, 0.25), top), top, top], at, cubes, press: press(hex(WHITE), hsl(h + 1.1, 24, 90), hsl(h + 1.1, 21.7, 74), hsl(h - 12.6, 31.7, 5)), stone: [hsl(h - 7.3, 12, 42), hsl(h + 2.2, 31.1, 88)], pale: 92 };
  return { steps: [over(hsl(h, 18.6, 61, 0.24), top), over(hsl(h, 18.6, 61, 0.08), top), top, top], at, cubes, press: press(hsl(h - 1.4, 24.7, 83.3), main(h), hsl(h - 1.7, 16, 36.9), hex(WHITE)), stone: [hex('#000000'), hex('#ffffff')], pale: 84 };
}
/** The ring as it is painted: the green stands above on the right, and the others follow it clockwise. Where each colour is on it, in degrees from above. */
const ON_RING: readonly (readonly [hue: number, degrees: number])[] = [[96, 45], [168, 110], [204, 165], [272, 235], [350, 305], [405, 360], [456, 405]];
const meets = (from: 0 | 1, value: number) => { const to = from ? 0 : 1; let v = value; const low = ON_RING[0][from]; while (v < low) v += 360; while (v >= low + 360) v -= 360; const i = Math.max(1, ON_RING.findIndex((one) => one[from] > v)); const [a, b] = [ON_RING[i - 1], ON_RING[i]]; return a[to] + ((v - a[from]) / (b[from] - a[from])) * (b[to] - a[to]); };
export const degreesOf = (hue: number) => meets(0, hue);
export const hueAt = (degrees: number) => snap(meets(1, degrees));
