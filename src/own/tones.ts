/**
 * The colours of everything that is drawn. One hue is the user's own, taken
 * from the ring of the brand page; the ring holds that lightness and strength
 * all around (the green #98AE89 and the purple #9D89AE both stand on it).
 * From the hue come two ramps of nine steps, the darkest first: `m`, its own,
 * and `s`, the one across the ring, the way the purple stands to the green.
 * A drawing names steps and never colours, so it is right on every ground.
 */
export const GREEN = 96;
const ACROSS = 176;

export type Ground = 'light' | 'dark' | 'colored';
export type Tone = `${'m' | 's' | 'n' | 'i'}${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

/** How far the hue turns, how strong and how light each step is; 4 and 6 are the brand's own pairs. */
const STEPS: [turn: number, strength: number, light: number][] = [
  [-14, 26, 10], [-12, 20, 20.5], [-12, 15, 28.5], [-11, 11.7, 36.9], [-5, 14.5, 49], [0, 18.6, 61], [2, 25, 74], [4, 30, 86], [4, 24, 95],
];
/** Stone and metal: next to no colour, still of the same family. */
const GREYS: [turn: number, strength: number, light: number][] = [
  [-14, 12, 7], [-12, 8, 15], [-12, 6, 26], [-11, 5, 38], [-5, 5, 52], [0, 6, 66], [2, 8, 79], [4, 12, 90], [4, 20, 98.3],
];
export const WHITE = '#fbfcfa';
export const BLACK = '#060705';

export function hsl(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360; const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const part = (n: number) => { const k = (n + hue / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${part(0)}${part(8)}${part(4)}`;
}
/** The colour of the ring at `hue`: what the ground is when it is coloured. */
export const ring = (hue: number) => hsl(hue, 18.6, 61);

/**
 * Every step as a colour. `i` is what the pressed icons are made of: the hue
 * on white and on black, white on the coloured ground.
 */
export function tones(hue: number, ground: Ground): Record<Tone, string> {
  const out = {} as Record<Tone, string>;
  STEPS.forEach(([turn, strength, light], i) => {
    const n = (i + 1) as 1; const [gt, gs, gl] = GREYS[i];
    out[`m${n}`] = hsl(hue + turn, strength, light);
    out[`s${n}`] = hsl(hue + ACROSS + turn * 1.6, strength, light);
    out[`n${n}`] = hsl(hue + gt, gs, gl);
  });
  for (let i = 0; i < 9; i++) {
    const n = (i + 1) as 1;
    // White things keep their shade in the hue of the ground, and none of its steps is the ground itself.
    out[`i${n}`] = ground === 'colored' ? hsl(hue + 2, 20 - i * 0.4, [22, 33, 42, 51, 71, 82, 90, 95, 98.5][i]) : out[`m${n}`];
  }
  return out;
}
