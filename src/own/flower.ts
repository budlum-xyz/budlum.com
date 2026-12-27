/**
 * His flower, so that it can open, look about and speak. Every petal is his
 * petal, the quarter of the figure on a cell; it hangs in a hinge at the
 * middle, and four, eight or sixteen of them stand round it in rings, as his
 * last drawings have them. Seen from the front and open it is the drawing.
 * The design file builds it the same way: the numbers are the same.
 */
import { points, RAD, type P } from './shapes.ts';

export const PETAL: readonly P[] = points('M92 92L89.17 89.17C92.3 86.05 92.3 80.98 89.17 77.86C57.93 46.62 57.93 -4.04 89.17 -35.28L92 -38.11L94.83 -35.28C126.07 -4.04 126.07 46.62 94.83 77.86C91.7 80.98 91.7 86.05 94.83 89.17Z').map(([x, y]): P => [x - 92, y - 92]);
/** How long a petal is. */
export const LONG = 130.11;
/** Its sides are quarters of two circles: how large those are, how far beside the petal their middles lie, and where along it they are the furthest apart. */
const ROUND = 80; const BESIDE = 53.74; const WIDEST = -70.71;
/** A petal inside a line of this width: the same circles, that much smaller. No line is finer than 3.4, and that fills the neck of the petal. */
export function inside(line: number): P[] {
  const round = ROUND - line; if (round < BESIDE + 1) return []; const half = Math.acos(BESIDE / round); const [high, pull] = [round * Math.sin(half), (4 / 3) * Math.tan(half / 2) * round]; const [x, y] = [pull * Math.sin(half), high - pull * Math.cos(half)];
  return [[0, WIDEST + high], [-x, WIDEST + y], [-x, WIDEST - y], [0, WIDEST - high], [x, WIDEST - y], [x, WIDEST + y], [0, WIDEST + high]];
}
export const HEART: readonly P[] = points('M96 0C100.42 0 104 3.58 104 8C104.05 18.74 106.12 29.02 110.09 38.61C114.11 48.32 120 57.14 127.43 64.57C134.86 72 143.68 77.89 153.39 81.91C162.98 85.88 173.26 87.95 184 88C188.42 88 192 91.58 192 96C192 100.42 188.42 104 184 104C173.26 104.05 162.98 106.12 153.39 110.09C143.68 114.11 134.86 120 127.43 127.43C120 134.86 114.11 143.68 110.09 153.39C106.12 162.98 104.05 173.26 104 184C104 188.42 100.42 192 96 192C91.58 192 88 188.42 88 184C87.95 173.26 85.88 162.98 81.91 153.39C77.89 143.68 72 134.86 64.57 127.43C57.14 120 48.32 114.11 38.61 110.09C29.02 106.12 18.74 104.05 8 104C3.58 104 0 100.42 0 96C0 91.58 3.58 88 8 88C18.74 87.95 29.02 85.88 38.61 81.91C48.32 77.89 57.14 72 64.57 64.57C72 57.14 77.89 48.32 81.91 38.61C85.88 29.02 87.95 18.74 88 8C88 3.58 91.58 0 96 0Z').map(([x, y]): P => [x - 96, y - 96]);
/** The leaf of his flower with a stem: it touches the stem at 0,0 and its tip is on the left. */
export const LEAF: readonly P[] = points('M0 -40C-67 -65 -177 -65 -267 -40C-337 -20 -392 28 -447 75C-507 125 -567 177 -677 179L-697 180C-711 181 -720 192 -719 210C-711 320 -587 433 -419 433C-277 433 -167 325 -97 222C-52 155 -17 90 0 45Z');
const LEAF_BOX = { top: -58.75, high: 491.75 }; const LEAF_SIZE = 0.148;

export type Tint = 'white' | 'green' | 'purple' | 'deep';
export type Kind = { n: 4 | 8 | 16; tint: Tint };
/** How far each ring of petals lifts when the flower is open, the front one first; closed, all stand at 82. */
const LIFT: Record<Kind['n'], readonly number[]> = { 4: [24], 8: [32, 14], 16: [40, 30, 18, 8] };
/** How each ring is turned against the first. */
const TURN: Record<Kind['n'], readonly number[]> = { 4: [0], 8: [0, 45], 16: [0, 45, 22.5, 67.5] };
export const SHUT = 82;
export type Petal = { ring: number; angle: number; lift: number };
export const petalsOf = (n: Kind['n']): Petal[] => LIFT[n].flatMap((lift, ring) => [0, 1, 2, 3].map((i) => ({ ring, angle: TURN[n][ring] + i * 90, lift })));
/** The petals bend this far at `open`, from 0, closed, to 1. */
export const bent = (lift: number, open: number) => lift + (1 - open) * (SHUT - lift);

/** Everything of a flower at one moment. Lengths are in the drawing's own units, before `s`. */
export type Pose = {
  kind: Kind; petals: readonly Petal[]; /** How far each petal is bent forwards, in degrees. */ bends: readonly number[];
  /** Where it looks: up and to the right are more. */ rx: number; ry: number; /** The head: moved, grown, there. */ hx: number; hy: number; head: number; there: number; heart: number;
  /** How much of the stem is there, how long it is and how it leans at the top. */ up: number; stem: number; bend: number;
  leafAt: number; leaves: readonly [Leaf, Leaf]; /** The whole of it round its foot. */ lean: number; wide: number; high: number; shade: number; /** How far it is over the ground: its shadow stays there. */ lift: number;
};
export type Leaf = { grown: number; turn: number };
export type Colours = Record<`${Tint}-${'petal' | 'foot' | 'line'}`, string> & { shine: string };
/** What does not change with the ground: it is his. */
const OWN = { stem: '#6f8462', 'stem-line': '#3e4a33', leaf: '#7c9069', 'leaf-line': '#4e5b42', heart: '#adac88' } as const;

type Brush = CanvasRenderingContext2D;
/** Draw it with its foot at 0,0. `s` is its size: a petal is 130 times that. */
export function draw(brush: Brush, pose: Pose, s: number, colours: Colours, grain: CanvasPattern | null, small = false) {
  if (pose.up <= 0.002 && pose.there <= 0.01) return;
  if (pose.shade > 0.01) { const r = 46 * s * (1 - Math.min(0.45, pose.lift / 260)); brush.save(); brush.translate(0, pose.lift * s); brush.scale(1, 11 / 46); const wash = brush.createRadialGradient(0, 0, 0, 0, 0, r); wash.addColorStop(0, `rgb(29 42 24 / ${0.42 * pose.shade})`); wash.addColorStop(1, 'rgb(29 42 24 / 0)'); brush.fillStyle = wash; brush.fillRect(-r, -r, 2 * r, 2 * r); brush.restore(); }
  brush.save(); brush.rotate(pose.lean * RAD); brush.scale(pose.wide, pose.high); brush.lineJoin = 'round'; brush.lineCap = 'round';
  const tall = pose.stem * s * pose.up; const top: P = [pose.bend * s + pose.hx * s, -tall - (6 - pose.hy) * s]; const low: P = [pose.bend * s * 0.1, -tall * 0.5];
  // The stem goes from its foot to behind the head.
  if (pose.up > 0.01) {
    const half = 5.5 * s; const end: P = [top[0], top[1] + 8 * s]; const line = Math.max(0.6, 3 * s);
    brush.beginPath(); brush.moveTo(-half, 0); brush.quadraticCurveTo(low[0] - half * 0.91, low[1], end[0] - half * 0.82, end[1]); brush.lineTo(end[0] + half * 0.82, end[1]); brush.quadraticCurveTo(low[0] + half * 0.91, low[1], half, 0); brush.closePath();
    brush.strokeStyle = OWN['stem-line']; brush.lineWidth = line * 1.5; brush.stroke(); brush.fillStyle = OWN.stem; brush.fill();
    const t = pose.leafAt; const at: P = [2 * (1 - t) * t * low[0] + t * t * end[0], 2 * (1 - t) * t * low[1] + t * t * end[1]];
    pose.leaves.forEach((leaf, i) => {
      if (leaf.grown <= 0.01) return; const side = i ? -1 : 1; const k = LEAF_SIZE * s; brush.save(); brush.translate(at[0] - side * 3.3 * s, at[1]);
      const pivot = (LEAF_BOX.top + LEAF_BOX.high * 0.24) * k; brush.translate(0, pivot); brush.rotate(leaf.turn * RAD); brush.scale(leaf.grown, leaf.grown); brush.translate(0, -pivot);
      trace(brush, LEAF, side * k, k); const wash = brush.createLinearGradient(0, LEAF_BOX.top * k, 0, (LEAF_BOX.top + LEAF_BOX.high) * k); wash.addColorStop(0, OWN.leaf); wash.addColorStop(1, OWN.stem); brush.fillStyle = wash; brush.fill(); inner(brush, OWN['leaf-line'], line); if (grain) dust(brush, grain, s); brush.restore();
    });
  }
  if (pose.there > 0.01 && pose.head > 0.01) { brush.translate(top[0], top[1]); brush.globalAlpha = pose.there; head(brush, pose, s * pose.head, colours, grain, small); brush.globalAlpha = 1; }
  brush.restore();
}

type Turned = Pick<Pose, 'petals' | 'bends' | 'rx' | 'ry'>;
/** From the flower's own space to the page: turned to the side, then up, and nearer is larger. */
function view({ rx, ry }: Turned, s: number) {
  const far = 900 * s; const [cy, sy, cx, sx] = [Math.cos(ry * RAD), Math.sin(ry * RAD), Math.cos(rx * RAD), Math.sin(rx * RAD)];
  return (x: number, y: number, z: number): [number, number, number] => { const x1 = x * cy + z * sy; const z1 = -x * sy + z * cy; const y1 = y * cx - z1 * sx; const z2 = y * sx + z1 * cx; const f = far / (far - z2); return [x1 * f, y1 * f, z2]; };
}
/** Where a point of a petal comes to be: `y` along it and `x` beside that. */
function hang(pose: Turned, i: number, s: number, seen: ReturnType<typeof view>) {
  const petal = pose.petals[i]; const bend = pose.bends[i] * RAD; const [cb, sb, ca, sa] = [Math.cos(bend), Math.sin(bend), Math.cos(petal.angle * RAD), Math.sin(petal.angle * RAD)]; const back = -petal.ring * 3 * s;
  return (x: number, y: number) => { const y1 = y * s * cb; const z = -y * s * sb + back; return seen(x * s * ca - y1 * sa, x * s * sa + y1 * ca, z); };
}

/** The light round a head: its middle, seen from the foot, and how far it goes. It keeps to the petals however the head is turned, and grows as they open. */
export function lightOf(pose: Pose, s: number): { x: number; y: number; far: number } | null {
  if (pose.there <= 0.01 || pose.head < 0.05) return null; const size = s * pose.head; const seen = view(pose, size); let [left, right, top, low] = [0, 0, 0, 0];
  pose.petals.forEach((_, i) => { const [x, y] = hang(pose, i, size, seen)(0, -LONG); left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); low = Math.max(low, y); });
  const [dx, dy] = [(pose.bend + pose.hx) * s + (left + right) / 2, -(pose.stem * pose.up + 6 - pose.hy) * s + (top + low) / 2]; const lean = pose.lean * RAD;
  return { x: dx * Math.cos(lean) - dy * Math.sin(lean), y: dx * Math.sin(lean) + dy * Math.cos(lean), far: Math.max(right - left, low - top) / 2 + 53 * size };
}
/** Where the ground is dark or has the colour a flower shines. The light lies behind everybody, so it is painted before them. */
export function shine(brush: Brush, pose: Pose, s: number, colour: string) {
  const parts = colour.match(/[\d.]+/g)?.map(Number) ?? []; const strength = (parts[3] ?? 1) * pose.there; const light = strength < 0.01 ? null : lightOf(pose, s); if (!light) return; const { x, y, far: r } = light;
  const wash = brush.createRadialGradient(x, y, r * 0.3, x, y, r); const at = (part: number) => `rgb(${parts.slice(0, 3).join(' ')} / ${strength * part})`; wash.addColorStop(0, at(0.8)); wash.addColorStop(0.4, at(0.44)); wash.addColorStop(0.72, at(0.13)); wash.addColorStop(1, at(0)); brush.fillStyle = wash; brush.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function trace(brush: Brush, outline: readonly P[], kx: number, ky: number) {
  brush.beginPath(); brush.moveTo(outline[0][0] * kx, outline[0][1] * ky);
  for (let i = 1; i + 2 < outline.length + 1; i += 3) brush.bezierCurveTo(outline[i][0] * kx, outline[i][1] * ky, outline[i + 1][0] * kx, outline[i + 1][1] * ky, outline[i + 2][0] * kx, outline[i + 2][1] * ky);
  brush.closePath();
}
/** A line inside the edge, as his leaves have it. */
function inner(brush: Brush, colour: string, wide: number) { brush.save(); brush.clip(); brush.strokeStyle = colour; brush.lineWidth = 2 * wide; brush.stroke(); brush.restore(); }

/** The grain on what was filled just now: fine where it is small. */
function dust(brush: Brush, grain: CanvasPattern, s: number) { const alpha = brush.globalAlpha; brush.globalAlpha = alpha * Math.min(1, 0.3 + s * 0.7); brush.fillStyle = grain; brush.fill(); brush.globalAlpha = alpha; }

/** The head alone, its middle at 0,0. */
export function head(brush: Brush, pose: Pick<Pose, 'kind' | 'petals' | 'bends' | 'rx' | 'ry' | 'heart'>, s: number, colours: Colours, grain: CanvasPattern | null, small = false) {
  const { tint, n } = pose.kind; const seen = view(pose, s);
  const all = pose.petals.map((petal, i) => { const put = hang(pose, i, s, seen); return { petal, put, deep: put(0, -LONG * 0.55)[2], near: put(0, -LONG * 0.3)[2] }; }).sort((a, b) => a.deep - b.deep || b.petal.ring - a.petal.ring);
  const middle = seen(0, 0, 27 * s); const size = (n === 4 ? 0.46 : 0.42) * s * pose.heart; let done = size <= 0.002;
  const heart = () => {
    done = true; const [ux, uy] = seen(1, 0, 27 * s); const [vx, vy] = seen(0, 1, 27 * s); const [a, b, c, d] = [ux - middle[0], uy - middle[1], vx - middle[0], vy - middle[1]];
    brush.save(); brush.transform(a, b, c, d, middle[0], middle[1]); trace(brush, HEART, size, size); brush.fillStyle = OWN.heart; brush.fill(); brush.restore();
  };
  // The line lies on the petal and bends with it: the whole petal has its colour, and what is inside it the petal's own.
  const body = inside(Math.max(small ? 0.5 : 0.75, (n === 4 ? 4 : 3.4) * s) / s); const outline = (p: readonly (readonly number[])[]) => { brush.beginPath(); brush.moveTo(p[0][0], p[0][1]); for (let i = 1; i + 2 < p.length + 1; i += 3) brush.bezierCurveTo(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], p[i + 2][0], p[i + 2][1]); brush.closePath(); };
  for (const one of all) {
    // Petals that stand up before the middle hide it.
    if (!done && one.near > middle[2]) heart();
    outline(PETAL.map(([x, y]) => one.put(x, y))); brush.fillStyle = colours[`${tint}-line`]; brush.fill(); if (!body.length) continue;
    const tip = one.put(0, -LONG); const foot = one.put(0, 0); const wash = brush.createLinearGradient(foot[0], foot[1], tip[0], tip[1]); wash.addColorStop(0, colours[`${tint}-foot`]); wash.addColorStop(0.62, colours[`${tint}-petal`]);
    outline(body.map(([x, y]) => one.put(x, y))); brush.fillStyle = wash; brush.fill(); if (grain) dust(brush, grain, small ? 0 : s);
  }
  if (!done) heart();
}
/** How much room it needs over its foot and to each side, whatever it does there. */
export const reach = (s: number, stem: number) => ({ up: (stem + 190) * s, side: 215 * s });
