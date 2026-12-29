/**
 * The stones as bodies. Each is cut out of the owner's drawing of it: its
 * outline is the drawing's, from its middle to its edge all the way round, and
 * the drawing lies on it, on its front as he drew it and on its back the other
 * way round. Between them it is as thick as a stone is, with a few flat sides,
 * so that it can turn, and has a side that is lit and one that is not.
 */
import { chance, mix, type V3 } from './math.ts';

/** How strong a picture is at each of its points, from nothing to one. */
export type Cover = { wide: number; high: number; at: (x: number, y: number) => number };
export type Body = { /** For each corner: where it is, and where on the picture. The larger half of the picture is one. */ data: Float32Array; order: Uint16Array };
export const ROUND = 40; export const LONG = 5;

/** What is covered of a picture. It is looked at a little smaller than it is. */
export function coverOf(source: CanvasImageSource & { width: number; height: number }, small = 4): Cover {
  const [wide, high] = [Math.round(source.width / small), Math.round(source.height / small)]; const paper = document.createElement('canvas'); paper.width = wide; paper.height = high; const pen = paper.getContext('2d', { willReadFrequently: true }); if (!pen) return { wide, high, at: () => 1 }; pen.drawImage(source, 0, 0, wide, high); const { data } = pen.getImageData(0, 0, wide, high);
  return { wide: source.width, high: source.height, at: (x, y) => { const [c, r] = [Math.floor(x / small), Math.floor(y / small)]; return c < 0 || r < 0 || c >= wide || r >= high ? 0 : data[(r * wide + c) * 4 + 3] / 255; } };
}
/** How far it is from its middle to its edge, all the way round. */
export function outline(there: (x: number, y: number) => boolean, [mx, my]: readonly [number, number], most: number, round = ROUND): number[] {
  const far = Array.from({ length: round }, (_, i) => { const a = (i / round) * Math.PI * 2; const [c, s] = [Math.cos(a), Math.sin(a)]; let last = most * 0.12; let gap = 0; for (let r = 0; r < most * 1.5 && gap < most * 0.12; r += 1) { if (there(mx + c * r, my - s * r)) { last = r; gap = 0; } else gap += 1; } return last; });
  // One ray that slips through a crack does not make a notch in it.
  return far.map((r, i) => Math.max(r, Math.min(far[(i + round - 1) % round], far[(i + 1) % round]) * 0.9));
}
/** The middle of what is there. */
export function middleOf(there: (x: number, y: number) => boolean, [x0, y0, w, h]: readonly number[]): [number, number] { let [sx, sy, n] = [0, 0, 0]; const step = Math.max(1, Math.round(Math.max(w, h) / 60)); for (let y = y0; y < y0 + h; y += step) for (let x = x0; x < x0 + w; x += step) if (there(x, y)) { sx += x; sy += y; n += 1; } return n ? [sx / n, sy / n] : [x0 + w / 2, y0 + h / 2]; }

/** A stone. `seed` says which way its flat sides lie. One that is seen from near has more of them. */
export function rock(cover: Cover, box: readonly number[], seed: number, near = false): Body {
  const [RINGS, round_] = near ? [22, 72] : [6, ROUND];
  const next = chance(900 + seed); const there = (x: number, y: number) => x >= box[0] && y >= box[1] && x < box[0] + box[2] && y < box[1] + box[3] && cover.at(x, y) > 0.5; const middle = middleOf(there, box); const half = Math.max(box[2], box[3]) / 2; let edge = outline(there, middle, half, round_); /* An edge that is seen from near has no teeth. */ edge = edge.map((r, i) => (edge[(i + round_ - 1) % round_] + 2 * r + edge[(i + 1) % round_]) / 4); const thin = Math.min(box[2], box[3]) / Math.max(box[2], box[3]);
  const face = () => { const many = near ? 9 : 6; const planes = Array.from({ length: many }, (_, k) => { const a = (k / many) * Math.PI * 2 * (near ? 2 : 1) + next() * 0.9; const steep = (near ? 0.18 : 0.35) + 0.75 * next(); return [Math.cos(a) * steep, Math.sin(a) * steep, (near ? 0.5 : 0.62) + 0.22 * next()] as const; }); return (x: number, y: number) => Math.min(0.58, ...planes.map(([a, b, d]) => d - a * x - b * y)) * mix(0.62, 1, thin); }; const [front, back] = [face(), face()];
  const data: number[] = []; const order: number[] = []; const put = (x: number, y: number, z: number, on: readonly [number, number]) => { data.push(x, y, z, on[0] / cover.wide, on[1] / cover.high); return data.length / LONG - 1; };
  const side = (s: 1 | -1, of: (x: number, y: number) => number) => { const rows: number[][] = []; for (let k = 0; k <= RINGS; k++) rows.push(edge.map((r, i) => { const a = (i / round_) * Math.PI * 2; const u = Math.sin((k / RINGS) * Math.PI * 0.5); const [c, d] = [Math.cos(a) * r * u, Math.sin(a) * r * u]; const [x, y] = [c / half, d / half]; const z = Math.max(0.05, of(x, y)) * (1 - 0.42 * u ** 6); return put(x, y, s * z, [middle[0] + c * 0.97, middle[1] - d * 0.97]); })); for (let k = 0; k < RINGS; k++) for (let i = 0; i < round_; i++) { const j = (i + 1) % round_; const [a, b, c, d] = [rows[k][i], rows[k][j], rows[k + 1][i], rows[k + 1][j]]; /* Where two flat sides meet the line between them is as straight as it can be. */ const h = (v: number) => data[v * LONG + 2]; const at = (v: number, k: number) => data[v * LONG + k]; const true_ = s * of((at(a, 0) + at(b, 0) + at(c, 0) + at(d, 0)) / 4, (at(a, 1) + at(b, 1) + at(c, 1) + at(d, 1)) / 4); const over = Math.abs((h(a) + h(d)) / 2 - true_) <= Math.abs((h(b) + h(c)) / 2 - true_); order.push(...(over ? (s > 0 ? [a, c, d, a, d, b] : [a, d, c, a, b, d]) : s > 0 ? [a, c, b, b, c, d] : [a, b, c, b, d, c])); } return rows[RINGS]; };
  const [rim, other] = [side(1, front), side(-1, back)]; for (let i = 0; i < round_; i++) { const j = (i + 1) % round_; order.push(rim[i], other[i], other[j], rim[i], other[j], rim[j]); } return { data: new Float32Array(data), order: new Uint16Array(order) };
}

/** The star is a slab: he drew its face, and under it the edge it stands on. The face is what lies over what is there once more a little lower; and round it goes the edge he drew. */
export const EDGE = 0.0275; export const DEEP = 0.16;
export function slab(cover: Cover): Body {
  const { wide, high } = cover; const low = EDGE * high; const there = (x: number, y: number) => cover.at(x, y) > 0.5 && cover.at(x, y + low * 1.7) > 0.5; const middle: [number, number] = [wide / 2, high / 2 - low]; const round = ROUND * 4; const edge = outline(there, middle, wide / 2, round); const half = wide / 2; const data: number[] = []; const order: number[] = []; const put = (x: number, y: number, z: number, on: readonly [number, number]) => { data.push(x, y, z, on[0] / wide, on[1] / high); return data.length / LONG - 1; };
  const at = (i: number, k = 1): [number, number] => { const a = (i / round) * Math.PI * 2; const r = edge[(i + round) % round] * k; return [Math.cos(a) * r, Math.sin(a) * r]; }; const rim: number[][] = [];
  // The edge goes first, and the face over it. Above, where he drew none, it is the one from below.
  for (const z of [1, -1]) rim.push(Array.from({ length: round }, (_, i) => { const [x, y] = at(i); const [ex, ey] = at(y > 0 ? round - i : i); return put(x / half, y / half, z * DEEP * 0.5, [middle[0] + ex * 0.995, middle[1] - ey + low * (z > 0 ? 0.35 : 1.75)]); })); for (let i = 0; i < round; i++) { const j = (i + 1) % round; order.push(rim[0][i], rim[1][i], rim[1][j], rim[0][i], rim[1][j], rim[0][j]); }
  const mid = put(0, 0, DEEP * 0.5, middle); const face = Array.from({ length: round }, (_, i) => { const [x, y] = at(i); return put(x / half, y / half, DEEP * 0.5, [middle[0] + x * 0.992, middle[1] - y * 0.992]); }); for (let i = 0; i < round; i++) order.push(mid, face[i], face[(i + 1) % round]); return { data: new Float32Array(data), order: new Uint16Array(order) };
}
/** One direction turned round another. */
export function round(v: V3, axis: V3, a: number): V3 { const [c, s] = [Math.cos(a), Math.sin(a)]; const d = (v[0] * axis[0] + v[1] * axis[1] + v[2] * axis[2]) * (1 - c); return [v[0] * c + (axis[1] * v[2] - axis[2] * v[1]) * s + axis[0] * d, v[1] * c + (axis[2] * v[0] - axis[0] * v[2]) * s + axis[1] * d, v[2] * c + (axis[0] * v[1] - axis[1] * v[0]) * s + axis[2] * d]; }
