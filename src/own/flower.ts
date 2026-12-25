/**
 * The flower of the brand page, so that it can open, close, turn and speak.
 * Its outlines are those of the drawing: seen from the front and open it is
 * the drawing, to a third of a line. All measures are parts of one petal.
 */
import { clamp, curves, ease, settle, type P, type Shape } from './shapes.ts';

type V = readonly [number, number, number];
const RAD = Math.PI / 180;
/** Half a petal, from where it leaves the next one to its tip: along it, and out from its middle. */
export const PETAL: readonly P[] = [[0.1992, 0.1992], [0.268, 0.2377], [0.3392, 0.2718], [0.4191, 0.28], [0.6039, 0.299], [0.7967, 0.2299], [0.9325, 0.1052], [0.9626, 0.0776], [1, 0.0437], [1, 0]];
/** The left leaf, from the stem over its upper edge to the tip and back below; the right one mirrors it. */
export const LEAF: readonly P[] = [[-0.036, 0.36], [-0.2, 0.235], [-0.42, 0.2], [-0.594, 0.272], [-0.69, 0.312], [-0.79, 0.412], [-0.932, 0.415], [-0.965, 0.416], [-0.99, 0.432], [-0.974, 0.471], [-0.905, 0.638], [-0.745, 0.73], [-0.606, 0.725], [-0.47, 0.722], [-0.355, 0.655], [-0.284, 0.579], [-0.2, 0.49], [-0.1, 0.46], [-0.036, 0.5]];
/** The middle: a sparkle whose arms grow wider inwards. How far it reaches, and an eighth of it, from its upper tip to between two arms. */
const HEART = 0.3316;
const ARM: readonly P[] = [[0, -1], [0.0434, -1], [0.0785, -0.965], [0.0785, -0.925], [0.083, -0.89], [0.093, -0.866], [0.1019, -0.8325], [0.1492, -0.6553], [0.2464, -0.5052], [0.3688, -0.3688]];
export const MIDDLE: readonly P[] = (() => {
  const quarter = [...ARM.slice(1), ...ARM.slice(0, -1).reverse().map(([x, y]): P => [-y, -x])]; const out: P[] = [ARM[0]];
  for (let i = 0; i < 4; i++) for (const [x, y] of quarter) out.push(([[x, y], [-y, x], [-x, -y], [y, -x]] as const)[i]);
  return out;
})();
export const LINE = 0.0139;
const STEM = 0.0834;
/** How long the stem of the drawing is, from the middle of the flower to its foot. */
export const TALL = 1.42;

export type Pose = {
  /** Where it stands. */ x: number; y: number; /** How long a petal is. */ size: number;
  /** The stem, in petals. */ tall?: number; /** How far the head has gone aside, in petals. */ lean?: number;
  /** Where it looks, in degrees: to a side, upwards, and round itself. */ side?: number; nod?: number; turn?: number;
  /** 0 is closed into itself, 1 is open. */ open?: number;
  /** 0 is not there yet, 1 is whole: first the stem, then the middle, then the petals open. */ grown?: number;
};

const K = 0.5522847498;
/** The outline of the brand's sparkle, a tip at each side; its reach is 1. */
export const SPARKLE: readonly P[] = (() => {
  const t = 1 / 12; const e = 1 - t; const r = e - t; const out: P[] = [[-t, -e]];
  const quarter: P[] = [[-t, -e - t * K], [-t * K, -1], [0, -1], [t * K, -1], [t, -e - t * K], [t, -e], [t, -e + r * K], [e - r * K, -t], [e, -t]];
  for (let i = 0; i < 4; i++) { const a = i * 90 * RAD; const [c, s] = [Math.cos(a), Math.sin(a)]; for (const [x, y] of quarter) out.push([x * c - y * s, x * s + y * c]); }
  return out;
})();

export function flower(pose: Pose): Shape[] {
  const { x, y, size: R, tall = TALL, lean = 0 } = pose; const grown = clamp(pose.grown ?? 1); const open = clamp(pose.open ?? 1);
  if (grown <= 0) return [];
  const up = settle(grown / 0.42); const middle = settle((grown - 0.34) / 0.2); const out = ease((grown - 0.46) / 0.54);
  // Closing, the head lifts, and the petals stand up round the middle and wind a little.
  const shut = 1 - open; const turn = (pose.turn ?? 0) + 45 * ease(shut); const side = (pose.side ?? 0) * RAD; const nod = ((pose.nod ?? 0) + 64 * ease(shut)) * RAD;
  const head: P = [x + lean * R, y - tall * R * up]; const a: V = [Math.sin(side) * Math.cos(nod), Math.sin(nod), Math.cos(side) * Math.cos(nod)];
  const u: V = [-Math.sin(side) * Math.sin(nod), Math.cos(nod), -Math.cos(side) * Math.sin(nod)]; const r: V = [Math.cos(side), 0, -Math.sin(side)];
  const put = (px: number, py: number, pz: number): P => [head[0] + R * (r[0] * px + u[0] * py + a[0] * pz), head[1] - R * (r[1] * px + u[1] * py + a[1] * pz)];
  const line = 2 * LINE * R; const under: Shape[] = []; const shapes: Shape[] = [];

  // The stem goes up from its foot and comes to the head from behind.
  const half = (STEM * R) / 2; const foot = half * 0.7; const back = 0.42 * R * up; const top: P = [head[0], head[1]];
  const bend: P = [top[0] - a[0] * back * 0.8, top[1] + Math.max(back * 0.6, back - a[1] * 0)]; const low: P = [x, y - 0.4 * (y - top[1])];
  const rod = [[x - half, y - foot], [low[0] - half, low[1]], [bend[0] - half, bend[1]], [top[0] - half, top[1]], [top[0] - half, top[1] - 1], [top[0] + half, top[1] - 1], [top[0] + half, top[1]], [bend[0] + half, bend[1]], [low[0] + half, low[1]], [x + half, y - foot], [x + half, y - foot * 0.3], [x + half - foot * 0.7, y], [x + half - foot, y], [x + half - foot * 2, y], [x - half + foot * 2, y], [x - half + foot, y], [x - half + foot * 0.3, y], [x - half, y - foot * 0.3], [x - half, y - foot]] as P[];
  const stem = curves(rod); under.push({ name: 'stem line', d: stem, line: 'line', wide: line }); shapes.push({ name: 'stem', d: stem, fill: 'leaf' });
  // The leaves hold on to the stem, whatever the head does.
  const leaf = settle((grown - 0.16) / 0.4);
  if (leaf > 0) for (const s of [1, -1]) {
    const narrow = Math.cos(side * 0.55); const d = curves(LEAF.map(([px, py]): P => { const far = (px + 0.036) * leaf * narrow - 0.036; const drop = 0.43 + (py - 0.43) * leaf; const down = Math.min(1, drop / tall); return [x + (lean * (1 - down) ** 0.8 + s * far) * R, y - (tall - drop) * R * up]; }));
    under.push({ name: 'leaf line', d, line: 'line', wide: line }); shapes.push({ name: 'leaf', d, fill: 'leaf' });
  }

  // The petals, those further from the eye first.
  const e0 = (shut * 82 + (1 - out) * 58) * RAD; const e1 = (shut * 108 + (1 - out) * 74) * RAD; const de = e1 - e0; const cup = 0.4 * Math.max(shut, 1 - out);
  const along = (t: number): P => (Math.abs(de) < 1e-4 ? [t * Math.cos(e0), t * Math.sin(e0)] : [(Math.sin(e0 + de * t) - Math.sin(e0)) / de, (Math.cos(e0) - Math.cos(e0 + de * t)) / de]);
  const petals = [0, 1, 2, 3].map((i) => {
    const w = (turn + i * 90) * RAD; const d: P = [Math.sin(w), Math.cos(w)]; const t: P = [Math.cos(w), -Math.sin(w)];
    const at = (s: number, [px, py]: P): P => {
      const [far, high] = along(px); const e = e0 + de * px; const c = (cup * py * py) / 0.28; const radius = (far - Math.sin(e) * c) * out; const rise = (high + Math.cos(e) * c) * out; const wide = s * py * out;
      return put(d[0] * radius + t[0] * wide, d[1] * radius + t[1] * wide, rise);
    };
    const edge = [...PETAL.map((p) => at(-1, p)), ...PETAL.slice(0, -1).reverse().map((p) => at(1, p))]; const [far, high] = along(0.62);
    const deep = r[2] * d[0] * far + u[2] * d[1] * far + a[2] * high; const root = put(0, 0, 0);
    // Whether one looks into the petal or at its back.
    const e = e0 + de * 0.5; const inner = -Math.sin(e) * (r[2] * d[0] + u[2] * d[1]) + Math.cos(e) * a[2]; const tip = at(1, [1, 0]);
    return { deep: deep * out, edge, root, inner, tip };
  }).sort((one, two) => Number(one.inner <= 0) - Number(two.inner <= 0) || one.deep - two.deep);
  // Where one looks into the flower its middle lies on the petals; those that stand up before it hide it.
  const small = HEART * middle * (1 - 0.7 * ease(shut * 1.4)); const heart: Shape | null = middle > 0 ? { name: 'heart', d: curves(MIDDLE.map(([px, py]) => put(px * small, -py * small, 0.015))), fill: 'heart' } : null;
  // The line goes round the whole figure, never between a petal and what it lies on; only closing petals are told apart by it.
  const apart = ease((shut - 0.08) / 0.3); let shown = false; const p1 = (v: number) => Math.round(v * 10) / 10;
  for (const petal of petals) {
    const before = petal.inner <= 0; if (before && !shown && heart) { shapes.push(heart); shown = true; }
    const rim = curves(petal.edge, true); const closed = `${rim}L${p1(petal.root[0])} ${p1(petal.root[1])}Z`;
    const edge: Shape = { name: 'petal line', d: before ? closed : rim, line: 'line', wide: line };
    const paint: Shape = { name: 'petal', d: closed, fill: { from: petal.root, to: petal.tip, stops: before ? [[0, 'petal-back'], [0.7, 'petal'], [1, 'petal']] : [[0, 'petal-foot'], [0.5, 'petal'], [1, 'petal']] } };
    if (out <= 0.01) continue; if (before) shapes.push(edge); else { under.push(edge); if (apart > 0.02) shapes.push({ ...edge, alpha: apart }); } shapes.push(paint);
  }
  if (!shown && heart) shapes.push(heart);
  return [...under, ...shapes];
}
/** How high above its foot a flower reaches, and how far to a side. */
export const reach = (size: number, tall = TALL) => ({ up: (tall + 1.02) * size, side: 1.02 * size });
