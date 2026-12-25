/**
 * The small signs of the design file, drawn anew on the brand's measure: a
 * paper of forty-eight, tips and arcs of the sparkle, one line for the edge
 * and a thinner one for what is inside. The form of each is the design's own.
 */
import { arc, box, circle, line, move, path, PETAL, scale, sparkle, turn, type Curve, type Outline, type P } from './shape.ts';
import type { Sketch } from './things.ts';

const p = (...all: Outline[]) => all.map((o) => path(o)).join('');
const o = (...all: Curve[][]) => all.map((c) => path(c, true)).join('');
const Q = Math.PI / 2;

/** A figure of straight sides whose corners are round, `r` for all or one each. */
export function soft(points: readonly P[], r: number | number[], closed = true): Curve[] {
  const n = points.length; const out: Curve[] = []; const corner = (i: number) => {
    const [a, b, c] = [points[(i + n - 1) % n], points[i], points[(i + 1) % n]]; const [la, lc] = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(c[0] - b[0], c[1] - b[1])]; const u: P = [(a[0] - b[0]) / la, (a[1] - b[1]) / la]; const v: P = [(c[0] - b[0]) / lc, (c[1] - b[1]) / lc];
    const half = Math.acos(Math.min(1, Math.max(-1, u[0] * v[0] + u[1] * v[1]))) / 2; const want = typeof r === 'number' ? r : r[i]; const cut = Math.min(want / Math.tan(half), la * 0.499, lc * 0.499); const k = (4 / 3) * Math.tan((Math.PI / 2 - half) / 2) * (cut * Math.tan(half));
    const from: P = [b[0] + u[0] * cut, b[1] + u[1] * cut]; const to: P = [b[0] + v[0] * cut, b[1] + v[1] * cut]; return { from, to, curve: [from, [from[0] - u[0] * k, from[1] - u[1] * k], [to[0] - v[0] * k, to[1] - v[1] * k], to] as Curve };
  };
  const corners = points.map((b, i) => (!closed && (i === 0 || i === n - 1) ? { from: b, to: b, curve: null } : corner(i)));
  corners.forEach((c, i) => { if (c.curve) out.push(c.curve); if (closed || i < n - 1) out.push(line(c.to, corners[(i + 1) % n].from)); });
  return out;
}
const rect = (x: number, y: number, w: number, h: number, r: number) => move(box(w, h, r), x + w / 2, y + h / 2);
/** The right tip of a sparkle with its arcs open behind it: what sends. */
const tip = (x = 9, r = 17, t = 1.6): Curve[] => [...arc([x, -r - t], r, Math.PI, Q), ...arc([x, 0], t, -Q, Q), ...arc([x, r + t], r, -Q, -Math.PI)];
/** Concave from a point to a point around `c`. */
const petal = (long: number, wide: number): Outline => { const k = long / PETAL.length; const h = (PETAL.half * k * wide) * 1.32; return [[[0, 0], [-h, -long * 0.3], [-h, -long * 0.7], [0, -long]], [[0, -long], [h, -long * 0.7], [h, -long * 0.3], [0, 0]]]; };
const handset = (): Outline => { const lobe = (sx: number): P[] => [[sx * 21, 4], [sx * 21, 9.4], [sx * 12, 9.4], [sx * 11, 2.6]]; const l = lobe(-1); const r = lobe(1); return soft([[-20.6, 0], ...l, [-7, 0.4], [7, 0.4], ...r.reverse(), [20.6, 0], [14, -7], [0, -9.4], [-14, -7]], [6, 2, 2.4, 2.4, 3, 7, 7, 3, 2.4, 2.4, 2, 6, 12, 26, 12]); };

const drawings = {
  sparkle: () => { const s = sparkle(21, 1.15); return { body: p(s), line: p(s), inside: '' }; },
  cross: () => { const s = turn(sparkle(21, 1.3), 45); return { body: p(s), line: p(s), inside: '' }; },
  fold: () => { const s = soft([[0, -11.5], [19, 9.5], [-19, 9.5]], [3.4, 3.8, 3.8]); return { body: p(s), line: p(s), inside: '' }; },
  send: () => ({ body: '', line: o(tip()), inside: '' }),
  word: () => bubble(),
  gear: () => { const points: P[] = []; for (let i = 0; i < 6; i++) for (const [a, r] of [[-13.5, 13.6], [-12, 20.6], [12, 20.6], [13.5, 13.6]]) { const t = ((i * 60 + a - 90) * Math.PI) / 180; points.push([r * Math.cos(t), r * Math.sin(t)]); } const s = soft(points, points.map((_, i) => (i % 4 === 1 || i % 4 === 2 ? 3.4 : 2.2))); return { body: p(s), line: p(s), inside: p(circle(7)) }; },
  pencil: () => { const put = (c: Outline) => turn(c, 32); const s = put(soft([[-6.2, -19.6], [6.2, -19.6], [6.2, 13], [0, 20.6], [-6.2, 13]], [3.2, 3.2, 3, 1.6, 3])); return { body: p(s), line: p(s), inside: o(put([line([-6.2, -12.6], [6.2, -12.6])]), put([line([-3.4, 16.4], [3.4, 16.4])])) }; },
  bell: () => { const s: Outline = [[[-17.5, 11.5], [-13.2, 7.8], [-12.6, 3.6], [-12.6, -4.4]], ...arc([0, -5.6], 12.6, Math.PI, 2 * Math.PI), [[12.6, -5.6], [12.6, 3.6], [13.2, 7.8], [17.5, 11.5]], ...soft([[17.5, 11.5], [18.6, 14.6], [-18.6, 14.6], [-17.5, 11.5]], [0, 2.4, 2.4, 0], false)]; return { body: p(s), line: p(s) + o(arc([0, 14.6], 5, 0.18, Math.PI - 0.18)), inside: '' }; },
  shovel: () => { const blade = move(box(23, 21, [3, 3, 10.4, 10.4]), 0, 10.3); return { body: p(blade), line: p(blade) + o([line([0, 0], [0, -20])], [line([-6.4, -20.4], [6.4, -20.4])]), inside: o([line([0, 5.6], [0, 13])]) }; },
  pin: () => { const s = soft([[-10.4, -20], [10.4, -20], [10.4, -5], [17, 1], [17, 6.6], [-17, 6.6], [-17, 1], [-10.4, -5]], [3.4, 3.4, 3, 2.4, 2.4, 2.4, 2.4, 3]); return { body: p(s), line: p(s) + o([line([0, 6.6], [0, 20.4])]), inside: o([line([-10.4, -5], [10.4, -5])]) }; },
  page: () => { const s = soft([[-15, -20], [5.4, -20], [15, -10.4], [15, 20], [-15, 20]], [3.6, 1.6, 1.6, 3.6, 3.6]); return { body: p(s), line: p(s) + o(soft([[5.4, -19.6], [5.4, -10.4], [14.6, -10.4]], 2.4, false)), inside: o([line([-7.6, -1], [7.6, -1])], [line([-7.6, 6], [7.6, 6])], [line([-7.6, 13], [1.6, 13])]) }; },
  clock: () => { const s = box(38, 38, 11); return { body: p(s), line: p(s) + o(soft([[0, -10], [0, 2.4], [7.6, -4.6]], 0.6, false)), inside: '' }; },
  copy: () => { const a = rect(-19, -19, 29, 31, 6.4); return { body: p(a), line: p(a) + o([[[10, -13.4], [15.6, -13.4], [19, -10.4], [19, -6.4]], line([19, -6.4], [19, 12.6]), ...arc([12.6, 12.6], 6.4, 0, Q), line([12.6, 19], [-5, 19]), [[-5, 19], [-9, 19], [-12, 16.4], [-12.4, 12]]]), inside: '' }; },
  clip: () => ({ body: '', line: o(turn([line([7.6, -9], [7.6, 10]), ...arc([0, 10], 7.6, 0, Math.PI), line([-7.6, 10], [-7.6, -12.4]), ...arc([-2.4, -12.4], 5.2, Math.PI, 2 * Math.PI), line([2.8, -12.4], [2.8, 8.6]), ...arc([0.2, 8.6], 2.6, 0, Math.PI), line([-2.4, 8.6], [-2.4, -6])], 32)), inside: '' }),
  receive: () => { const big = [rect(-20, -20, 18, 18, 5), rect(2, -20, 18, 18, 5), rect(-20, 2, 18, 18, 5)]; const small = [rect(3, 3, 7, 7, 2.2), rect(12.6, 3, 7, 7, 2.2), rect(3, 12.6, 7, 7, 2.2), rect(12.6, 12.6, 7, 7, 2.2)]; return { body: p(...big, ...small), line: p(...big), inside: p(...small) }; },
  give: () => { const r = 17; const s: Outline = [...arc([1.6, -18.4], 1.7, Math.PI, 2 * Math.PI), ...arc([20.3, -18.7], r, Math.PI, Q), ...arc([19.6, 0], 1.7, -Q, Q), ...arc([20.3, 18.7], r, -Q, -Math.PI), ...arc([1.6, 18.4], 1.7, 0, Math.PI), line([-0.1, 18.4], [-0.1, 1.9]), line([-0.1, 1.9], [-18.6, 1.9]), ...arc([-18.6, 0], 1.9, Q, 3 * Q), line([-18.6, -1.9], [-0.1, -1.9]), line([-0.1, -1.9], [-0.1, -18.4])]; return { body: p(s), line: p(s), inside: '' }; },
  eye: () => { const s: Outline = [...arc([-20, 0], 1.4, Q, 3 * Q), [[-20, -1.4], [-12, -2.6], [-10.6, -10.6], [0, -10.6]], [[0, -10.6], [10.6, -10.6], [12, -2.6], [20, -1.4]], ...arc([20, 0], 1.4, -Q, Q), [[20, 1.4], [12, 2.6], [10.6, 10.6], [0, 10.6]], [[0, 10.6], [-10.6, 10.6], [-12, 2.6], [-20, 1.4]]]; return { body: p(s), line: p(s), inside: p(circle(5)) }; },
  /** The eye closed: its lid, and the lashes under it. */
  asleep: () => ({ body: '', line: o([[[-20, -3.4], [-13, 5.4], [-7, 7.4], [0, 7.4]], [[0, 7.4], [7, 7.4], [13, 5.4], [20, -3.4]]]) , inside: o([line([-13.4, 5], [-16.4, 10])], [line([0, 7.6], [0, 13.6])], [line([13.4, 5], [16.4, 10])], [line([-6.6, 7.2], [-8, 12.8])], [line([6.6, 7.2], [8, 12.8])]) }),
  /** A voice: what one speaks into, on its foot. */
  voice: () => { const s = rect(-6.6, -20.4, 13.2, 25.6, 6.6); return { body: p(s), line: p(s) + o([[[-13, -3], [-13, 6], [-7.4, 12], [0, 12]], [[0, 12], [7.4, 12], [13, 6], [13, -3]]], [line([0, 12], [0, 20.4])], [line([-6.4, 20.4], [6.4, 20.4])]), inside: o([line([-2.4, -12.6], [2.4, -12.6])], [line([-2.4, -7], [2.4, -7])]) }; },
  hush: () => { const s = rect(-6.6, -20.4, 13.2, 25.6, 6.6); return { body: p(s), line: o([line([-17, -17.6], [17, 17.6])]) + p(s) + o([[[-13, -3], [-13, 6], [-7.4, 12], [0, 12]], [[0, 12], [7.4, 12], [13, 6], [13, -3]]], [line([0, 12], [0, 20.4])], [line([-6.4, 20.4], [6.4, 20.4])]), inside: '' }; },
  /** A call ends as the handset is laid down. */
  hang: () => { const s = handset(); return { body: p(s), line: p(s), inside: '' }; },
  ring: () => { const s = turn(handset(), -135); return { body: p(s), line: p(s), inside: '' }; },
  screen: () => { const s = rect(-20.4, -17, 40.8, 27, 4.4); return { body: p(s), line: p(s) + o([line([-8.4, 18.6], [8.4, 18.6])], [line([0, 10], [0, 18.6])]), inside: p(move(sparkle(7.6, 1.4), 0, -3.5)) }; },
  link: () => { const half = (d: number): Curve[] => turn([line([2.4, -4.8], [2.4, -12.4]), ...arc([-3.8, -12.4], 6.2, 0, -Math.PI), line([-10, -12.4], [-10, -2.6]), ...arc([-3.8, -2.6], 6.2, Math.PI, Q + 0.35)].map((c) => c.map(([x, y]) => [x + 3.8, y - 2.4] as P) as unknown as Curve), d); return { body: '', line: o(half(45), half(225)), inside: '' }; },
  people: () => { const one = (x: number, s: number) => [move(circle(6.4 * s), x, -7), [line([x - 11 * s, 15.6], [x - 11 * s, 14]), [[x - 11 * s, 14], [x - 11 * s, 7.4], [x - 5.6 * s, 4.4], [x, 4.4]] as Curve, [[x, 4.4], [x + 5.6 * s, 4.4], [x + 11 * s, 7.4], [x + 11 * s, 14]] as Curve, line([x + 11 * s, 14], [x + 11 * s, 15.6]), line([x + 11 * s, 15.6], [x - 11 * s, 15.6])]]; const [head, body] = one(-6, 1.05); return { body: p(head, body), line: p(head, body) + o(arc([9.4, -7.6], 6.2, -1.9, 1.5), [[[12.4, 4.8], [17.6, 5.6], [20.4, 9], [20.4, 15.6]]]), inside: '' }; },
  flower: () => { const s = [0, 90, 180, 270].map((d) => turn(move(petal(18.6, 1), 0, -1.8), d + 45)); return { body: p(...s), line: p(...s), inside: '' }; },
  grid: () => { const cells = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => rect(x * 13.4 - 5.6, y * 13.4 - 5.6, 11.2, 11.2, 2.4))); return { body: p(cells[4], cells[2], cells[6]), line: p(...cells), inside: '' }; },
  wifi: () => ({ body: '', line: o(arc([0, 14], 28, -Q - 0.72, -Q + 0.72), arc([0, 14], 18.4, -Q - 0.72, -Q + 0.72), arc([0, 14], 9, -Q - 0.72, -Q + 0.72)) + p(move(circle(1.2), 0, 14)), inside: '' }),
  power: () => ({ body: '', line: o(arc([0, 2], 17, -Q + 0.62, -Q + 2 * Math.PI - 0.62), [line([0, -19.6], [0, -2])]), inside: '' }),
  room: () => { const s = [rect(-19, -19, 38, 11, 3.4), rect(-19, -5.4, 38, 11, 3.4), rect(-19, 8.2, 38, 11, 3.4)]; return { body: p(s[2]), line: p(...s), inside: o([line([-12.6, -13.5], [-8.4, -13.5])], [line([-12.6, 0.1], [-8.4, 0.1])], [line([-12.6, 13.7], [-8.4, 13.7])]) }; },
  key: () => { const s = keyShape(); return { body: p(s), line: p(s), inside: '' }; },
  leave: () => ({ body: '', line: o(soft([[4, -14.6], [4, -20], [-17, -20], [-17, 20], [4, 20], [4, 14.6]], 3.6, false), [line([-5, 0], [18, 0])], soft([[10.6, -8], [18.8, 0], [10.6, 8]], 1.2, false)), inside: '' }),
  search: () => { const c: P = [3.4, -3.6]; const s = move(turn(box(27, 27, 9.4), 32), ...c); return { body: p(s), line: p(s) + o([line([-5.4, 7.7], [-13.8, 18.4])]), inside: '' }; },
  /** Nine symbols that lie on each other. */
  nine: () => { const s = [rect(-19, -19, 25, 25, 4), rect(-6, -6, 25, 25, 4)]; return { body: p(s[1]), line: p(s[1]) + o([line([6, -12.5], [6, -15]), ...arc([2, -15], 4, 0, -Q), line([2, -19], [-15, -19]), ...arc([-15, -15], 4, -Q, -Math.PI), line([-19, -15], [-19, 2]), ...arc([-15, 2], 4, Math.PI, Q), line([-15, 6], [-12.5, 6])]), inside: p(rect(-0.4, -0.4, 5, 5, 1), rect(8.4, -0.4, 5, 5, 1), rect(-0.4, 8.4, 5, 5, 1)) }; },
  tick: () => ({ body: '', line: o(soft([[-15, 1], [-5, 11], [15.6, -11]], 1.4, false)), inside: '' }),
} satisfies Record<string, () => Sketch>;

/** The brand's key: the sparkle, its bar and its tooth, as wide as the paper. */
function keyShape(): Outline {
  const s = 42 / 50; const e = (x: number, y: number): P => [(x - 25) * s, y * s]; const a = (c: P, r: number, f: number, t: number) => arc(c, r * s, f, t);
  return [...a(e(12, -11), 1, Math.PI, 2 * Math.PI), ...a(e(23, -11), 10, Math.PI, Q), line(e(23, -1), e(49, -1)), ...a(e(49, 0), 1, -Q, Q), ...a(e(49, 6), 5, -Q, -Math.PI), ...a(e(43.5, 6), 0.5, 0, Math.PI), ...a(e(38, 6), 5, 0, -Q), line(e(38, 1), e(23, 1)), ...a(e(23, 11), 10, -Q, -Math.PI), ...a(e(12, 11), 1, 0, Math.PI), ...a(e(1, 11), 10, 0, -Q), ...a(e(1, 0), 1, Q, 3 * Q), ...a(e(1, -11), 10, Q, 0)];
}

/**
 * What is said: a round word with a tail that ends in a point, as the design
 * has it. It is the pointer of the page as well: turned so that the point is
 * where a pointer points, up and to the left.
 */
export function bubble(degrees = 0, reach = 1): Sketch {
  const R = 14.4 * reach; const c: P = [4.6, -4]; const e: P = [-18, 17.6]; const d = Math.atan2(e[1] - c[1], e[0] - c[0]); const [f, t] = [d - 0.86, d + 0.86]; const at = (a: number): P => [c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]; const [q, r] = [at(t), at(f)]; const w = 1.5; const n: P = [-Math.sin(d), Math.cos(d)];
  const go = (a: number, k: number): P => [-Math.sin(a) * k, Math.cos(a) * k]; const [gq, gr] = [go(t, -10.6), go(f, 10.6)];
  const [low, high]: P[] = [[e[0] + n[0] * w, e[1] + n[1] * w], [e[0] - n[0] * w, e[1] - n[1] * w]]; const back: P = [Math.cos(d + Math.PI) * 10, Math.sin(d + Math.PI) * 10];
  const s: Outline = [...arc(c, R, t, f + 2 * Math.PI), [r, [r[0] + gr[0], r[1] + gr[1]], [high[0] + back[0], high[1] + back[1]], high], [high, [high[0] + Math.cos(d) * 2, high[1] + Math.sin(d) * 2], [low[0] + Math.cos(d) * 2, low[1] + Math.sin(d) * 2], low], [low, [low[0] + back[0], low[1] + back[1]], [q[0] + gq[0], q[1] + gq[1]], q]];
  const all = turn(s, degrees); return { body: path(all), line: path(all), inside: path(turn(circle(6.4 * reach, c), degrees)) };
}

export type Sign = keyof typeof drawings;
export const SIGNS = Object.keys(drawings) as Sign[];
const made = new Map<Sign, Sketch>();
export const sign = (name: Sign): Sketch => { const known = made.get(name); if (known) return known; const now = drawings[name](); made.set(name, now); return now; };
export { scale };
