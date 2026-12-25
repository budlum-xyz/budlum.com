/**
 * The brand's own letters, as strokes: a circle, its arcs, and lines that
 * touch it, all of one height. The headline and the wordmark are drawn this
 * way in the design file; here every heading that never changes is.
 */
/** One letter in a box fifty high: how wide it is, and its strokes. */
type Letter = [width: number, d: string];
const O = 'M25 0A25 25 0 0 1 25 50A25 25 0 0 1 25 0Z';
const U = 'M0 0L0 25A25 25 0 0 0 50 25L50 0';
const N = 'M0 50L0 25A25 25 0 0 1 50 25L50 50';
const S = 'M25 0A25 25 0 0 0 0 25L50 25A25 25 0 0 1 25 50';
const G = `${O}M46.6 12.5L62 50L25 50`;
const LETTERS: Record<string, Letter> = {
  a: [50, `${O}M50 0L50 50`], b: [62, 'M0 0L0 25A25 25 0 0 0 25 50M37 0A25 25 0 0 1 37 50A25 25 0 0 1 37 0Z'], c: [43, 'M42.7 7.3A25 25 0 1 0 42.7 42.7'], '\u00e7': [43, 'M42.7 7.3A25 25 0 1 0 42.7 42.7M25 0L25 50'],
  d: [62, `${O}M62 0L62 25A25 25 0 0 1 37 50`], e: [50, 'M25 50A25 25 0 1 1 50 25L0 25'], f: [48, 'M46 0A23 23 0 0 0 23 23L23 50M0 50L46 50'], g: [62, G], '\u011f': [62, `${G}M0 25L50 25`], h: [62, 'M0 0L0 50L12 50L12 25A25 25 0 0 1 62 25L62 50'],
  i: [46, 'M9 0L23 0L23 50M0 50L46 50'], '\u0131': [46, 'M23 0L23 50M0 50L46 50'], j: [46, 'M0 0L46 0M25 0L25 25A25 25 0 0 1 4 50'], k: [56, 'M0 0L0 25A25 25 0 0 0 25 50L56 50M10 42L40 12'], l: [58, 'M0 0L0 25A25 25 0 0 0 25 50L58 50'],
  m: [62, 'M0 50L0 25A25 25 0 0 1 25 0L37 0A25 25 0 0 1 62 25L62 50M31 0L31 50'], n: [50, N], o: [50, O], '\u00f6': [50, `${O}M0 25L50 25`], p: [62, 'M0 50L0 25A25 25 0 0 1 25 0M37 0A25 25 0 0 1 37 50A25 25 0 0 1 37 0Z'], q: [62, `${O}M37 0A25 25 0 0 1 62 25L62 50`],
  r: [50, 'M0 0L0 50M0 25A25 25 0 0 1 49.5 20'], s: [50, S], '\u015f': [50, `${S}M25 25L25 50`], t: [50, 'M0 0L0 25A25 25 0 0 0 25 50L50 50M0 25L27 25'], u: [50, U], '\u00fc': [50, `${U}M0 25L50 25`], v: [50, 'M0 0L25 50L50 0'], w: [62, 'M0 0L0 25A25 25 0 0 0 25 50L37 50A25 25 0 0 0 62 25L62 0M31 0L31 50'],
  x: [50, 'M0 0L50 50M50 0L0 50'], y: [62, 'M0 0L0 25A25 25 0 0 0 50 25L50 0L62 0L62 50'], z: [50, 'M0 0L50 0L0 50L50 50'], '.': [4, 'M2 50L2 50.1'], ',': [6, 'M4 48L1 58'],
};
const BETWEEN = 15; const SPACE = 34;

/** A line of them, `high` high, as the strokes of one path. Round ends, and a stroke of about a seventh of the height. */
export function letters(text: string, high: number): { d: string; width: number } {
  const k = high / 50; let x = 0; let d = '';
  const round = (v: number) => String(Math.round(v * 100) / 100);
  for (const one of text) {
    const letter = LETTERS[one]; if (!letter) { x += SPACE; continue; }
    d += letter[1].replace(/([ML])([\d.]+) ([\d.]+)/g, (_, to: string, a: string, b: string) => `${to}${round((+a + x) * k)} ${round(+b * k)}`)
      .replace(/A25 25 0 ([01]) ([01]) ([\d.]+) ([\d.]+)|A23 23 0 ([01]) ([01]) ([\d.]+) ([\d.]+)/g, (_, l1, s1, a1, b1, l2, s2, a2, b2) => { const r = round((l1 === undefined ? 23 : 25) * k); return `A${r} ${r} 0 ${l1 ?? l2} ${s1 ?? s2} ${round((+(a1 ?? a2) + x) * k)} ${round(+(b1 ?? b2) * k)}`; });
    x += letter[0] + BETWEEN;
  }
  return { d, width: Math.max(0, (x - BETWEEN) * k) };
}

/** The wordmark, 462 by 56: the corners between its lines and arcs are full, the rest is a stroke of seven. */
export const WORDMARK = {
  full: 'M3.5 28L3.5 52.5L28 52.5A24.5 24.5 0 0 1 3.5 28ZM87.5 28L87.5 52.5L136.5 52.5L136.5 28A24.5 24.5 0 0 1 87.5 28ZM220.5 28L220.5 52.5L196 52.5A24.5 24.5 0 0 0 220.5 28ZM241.5 28L241.5 52.5L266 52.5A24.5 24.5 0 0 1 241.5 28ZM325.5 28L325.5 52.5L374.5 52.5L374.5 28A24.5 24.5 0 0 1 325.5 28ZM395.5 28L395.5 3.5L420 3.5A24.5 24.5 0 0 0 395.5 28ZM458.5 28L458.5 3.5L434 3.5A24.5 24.5 0 0 1 458.5 28Z',
  line: 'M3.5 3.5L3.5 28M28 52.5L42 52.5M17.5 28A24.5 24.5 0 1 0 66.5 28A24.5 24.5 0 1 0 17.5 28M87.5 3.5L87.5 28M136.5 3.5L136.5 28M157.5 28A24.5 24.5 0 1 0 206.5 28A24.5 24.5 0 1 0 157.5 28M182 52.5L196 52.5M220.5 3.5L220.5 28M241.5 3.5L241.5 28M266 52.5L304.5 52.5M325.5 3.5L325.5 28M374.5 3.5L374.5 28M395.5 28L395.5 52.5M458.5 28L458.5 52.5M420 3.5L434 3.5M427 3.5L427 52.5',
} as const;
