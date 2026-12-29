/**
 * What is soft in them. An arm or a leg is one piece of silicone from the book
 * to its end, and there is nothing hard in it: no knee is a hinge, no shoulder
 * a joint, and nothing ever turns as a whole. It leaves the book the way it is
 * drawn, and whatever it does it does by bending along its length, most of all
 * in its middle. So a line of small bones lies in each, evenly, and every point
 * of its skin follows the two it lies between, gently from one into the other.
 *
 * Nothing here changes how somebody looks. As long as nobody moves every bone
 * is where it was drawn, and so is every point; and however a limb is bent it
 * stays as long as it is.
 */
import { add, clamp, cross, dot, long, mix, put, smooth, sub, TAU, times, unit, type M34, type V3 } from './math.ts';

export type Ends = Record<`${'hip' | 'knee' | 'ankle' | 'ball' | 'heel' | 'toe'}${'L' | 'R'}` | `${'shoulder' | 'elbow' | 'wrist' | 'tip'}${'B' | 'S'}`, V3>;
/** Into how many pieces a leg and an arm are divided. */
export const LEG = 10; export const ARM = 9;
/** The bones, in the order the painter counts them. A leg ends in its foot; the arm at the open side begins on something that slides along the layer. `0` is always the book. */
export const BONE = { body: 0, legL: 1, footL: LEG, toeL: LEG + 1, legR: LEG + 2, footR: LEG * 2 + 1, toeR: LEG * 2 + 2, armB: LEG * 2 + 3, rootS: LEG * 2 + 3 + ARM, armS: LEG * 2 + 4 + ARM } as const;
export const BONES = BONE.armS + ARM;

/** The line in the middle of a limb: its points, from the book to its end, and which way it goes from each of them to the next. */
export type Line = { readonly at: readonly V3[]; readonly parts: readonly V3[]; readonly long: number };
export type Lines = { readonly legL: Line; readonly legR: Line; readonly armB: Line; readonly armS: Line };
/** The same way in pieces that are all as long. */
export function even(points: readonly V3[], n: number): Line {
  const far = [0]; for (let i = 1; i < points.length; i++) far.push(far[i - 1] + long(sub(points[i], points[i - 1]))); const whole = far[far.length - 1]; const at: V3[] = [];
  for (let i = 0, k = 0; i <= n; i++) { const s = (whole * i) / n; while (k < points.length - 2 && far[k + 1] < s) k += 1; at.push(add(points[k], times(sub(points[k + 1], points[k]), (s - far[k]) / (far[k + 1] - far[k] || 1)))); }
  return { at, parts: at.slice(1).map((p, i) => sub(p, at[i])), long: whole };
}
/** How far along a line something lies, in pieces. Asked for every point of a limb, so in plain numbers. */
function along(p: V3, { at, parts }: Line): number {
  const x = p[0]; const y = p[1]; const z = p[2]; const last = parts.length - 1; let best = Infinity; let far = 0; for (let k = 0; k <= last; k++) {
    const a = at[k]; const d = parts[k]; const px = x - a[0]; const py = y - a[1]; const pz = z - a[2]; let u = (px * d[0] + py * d[1] + pz * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1); if (k > 0 && u < 0) u = 0; if (k < last && u > 1) u = 1;
    const ox = px - d[0] * u; const oy = py - d[1] * u; const oz = pz - d[2] * u; const off = ox * ox + oy * oy + oz * oz; if (off < best - 1e-9) { best = off; far = k + u; }
  } return far;
}
/** A line that goes through the middle of what is drawn round it, and still begins and ends where it did. */
function amidst(points: readonly V3[], skin: readonly V3[], n: number): Line {
  let line = even(points, n); for (let round = 0; round < 5; round++) {
    const where = skin.map((p) => along(p, line)); const { at } = line; const next = at.map((c, i): V3 => {
      if (!i || i >= n - 1) return c; const way = unit(sub(at[i + 1], at[i - 1])); const a = unit(cross([0, 0, 1], way)); const b = cross(way, a); const box = [Infinity, -Infinity, Infinity, -Infinity];
      skin.forEach((p, k) => { if (Math.abs(where[k] - i) > 0.5) return; const d = sub(p, c); const [x, y] = [dot(d, a), dot(d, b)]; box[0] = Math.min(box[0], x); box[1] = Math.max(box[1], x); box[2] = Math.min(box[2], y); box[3] = Math.max(box[3], y); }); return box[0] > box[1] ? c : add(c, add(times(a, (box[0] + box[1]) * 0.35), times(b, (box[2] + box[3]) * 0.35)));
    });
    line = even(next.map((c, i): V3 => (i && i < n ? add(times(c, 0.5), times(add(next[i - 1], next[i + 1]), 0.25)) : c)), n);
  } return line;
}

/** The bones the files know, a few to each limb: the second one of a point says what it is a part of. */
const FILED = { legL: [1, 2, 3], legR: [5, 6, 7], armB: [9, 10, 11], armS: [12, 13, 14] } as const; type Limb = keyof typeof FILED;
/** Lays the lines into somebody, and ties every point of a limb to the two bones it lies between. The points stay where they are. */
export function soften(v: number, joints: Ends, place: (i: number) => V3, bone: Uint8Array): Lines {
  const own = Object.fromEntries((Object.keys(FILED) as Limb[]).map((limb) => { const list: number[] = []; for (let i = 0; i < v; i++) if (bone[i * 4 + 3] === 0 && (FILED[limb] as readonly number[]).includes(bone[i * 4 + 1])) list.push(i); return [limb, list]; })) as unknown as Record<Limb, number[]>;
  const j = joints; const lines: Lines = { legL: even([j.hipL, j.kneeL, j.ankleL], LEG), legR: even([j.hipR, j.kneeR, j.ankleR], LEG), armB: even([j.shoulderB, j.elbowB, j.wristB, j.tipB], ARM), armS: amidst([j.shoulderS, j.elbowS, j.wristS, j.tipS], own.armS.map(place), ARM) };
  for (let i = 0; i < v; i++) if (bone[i * 4 + 3] === 0) { const b = bone[i * 4 + 1]; if (b === 4) bone.set([BONE.footL, BONE.toeL], i * 4); else if (b === 8) bone.set([BONE.footR, BONE.toeR], i * 4); }
  for (const limb of Object.keys(FILED) as Limb[]) {
    const line = lines[limb]; const n = line.parts.length; const first = BONE[limb]; const root = limb === 'armS' ? BONE.rootS : BONE.body;
    for (const i of own[limb]) { const s = clamp(along(place(i), line), 0, n); const k = Math.min(n - 1, Math.floor(s)); bone.set([k ? first + k - 1 : root, first + k, Math.round(255 * smooth(0, 1, s - k))], i * 4); }
  } return lines;
}

/* Turns, as nine numbers: rows of three. */
type M33 = Float64Array; const turnOf = (): M33 => new Float64Array(9);
const carried = (m: ArrayLike<number>, p: V3): V3 => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]];
function joined(a: M33, b: M33, out: M33): M33 { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return out; }
/** A turn round `way`, as far as it is long. */
function round(way: V3, out: M33): M33 { const a = long(way); const [x, y, z] = way; const s = a < 1e-5 ? 1 : Math.sin(a) / a; const t = a < 1e-4 ? 0.5 : (1 - Math.cos(a)) / (a * a); out[0] = 1 - t * (y * y + z * z); out[1] = t * x * y - s * z; out[2] = t * x * z + s * y; out[3] = t * x * y + s * z; out[4] = 1 - t * (x * x + z * z); out[5] = t * y * z - s * x; out[6] = t * x * z - s * y; out[7] = t * y * z + s * x; out[8] = 1 - t * (x * x + y * y); return out; }
/** The way round and how far from one direction to another. */
function between(a: V3, b: V3): V3 { const v = cross(a, b); const s = long(v); if (s < 1e-7) return [0, 0, 0]; return times(v, Math.atan2(s, dot(a, b)) / s); }
/** Writes one bone: what lay round `from` lies round `to` now, turned, and longer along `way` and thinner across it. All of that on something that stands as `base` says. */
function write(bones: Float32Array, i: number, base: M34, to: V3, turn: M33, from: V3, way: V3, give: number, across = 1 / Math.sqrt(give)) {
  const more = give - across; const q = i * 12; const s = scratch; const t = carried(turn, way);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s[r * 3 + c] = turn[r * 3 + c] * across + more * t[r] * way[c];
  for (let r = 0; r < 3; r++) { const [a, b, c, d] = [base[r * 4], base[r * 4 + 1], base[r * 4 + 2], base[r * 4 + 3]]; let off = a * to[0] + b * to[1] + c * to[2] + d; for (let k = 0; k < 3; k++) { const v = a * s[k] + b * s[3 + k] + c * s[6 + k]; bones[q + r * 4 + k] = v; off -= v * from[k]; } bones[q + r * 4 + 3] = off; }
}
const scratch = turnOf(); const ROOTED: M34 = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]); const wayAt = ({ parts }: Line, i: number): V3 => unit(i <= 0 ? parts[0] : i >= parts.length ? parts[parts.length - 1] : add(parts[i - 1], parts[i]));

/**
 * What an arm does, in radians. It leaves the book as it is drawn. `out` lifts
 * it away from the book, softly from its root on; `bend` is what its middle
 * does, and `curl` the hand. `open` undoes the bow it is drawn in, from nothing
 * to one. `swing` brings the whole of it to the front, `fore` what is behind its
 * middle, and `dip` the hand; and `twist` turns it round itself.
 */
export type Bend = { out: number; bend: number; curl: number; open: number; swing: number; fore: number; dip: number; twist: number };
export const BENDS = ['out', 'bend', 'curl', 'open', 'swing', 'fore', 'dip', 'twist'] as const satisfies readonly (keyof Bend)[];
/** What of it brings a hand to a place, how dear it is to an arm to stay as it would like to be, and how thick it is round its line. */
export const REACHES = ['out', 'bend', 'swing', 'fore'] as const; const LIKES = 1.5; const SKIN = 1.1;
/** What is far away is reached for with an arm that is nearly straight, and never quite: from this part of its length on it comes less and less far. */
const NEARLY = 0.86; const LEFT = 0.11; const reached = (u: number) => (u <= NEARLY ? 1 : (NEARLY + LEFT * (1 - Math.exp((NEARLY - u) / LEFT))) / u);
/** The floor, in the measure of whoever stands over it: how much higher one is there for a step to each side, and how high in the middle. And how high over it an arm begins to feel it. */
export type Level = readonly [x: number, y: number, z: number, at: number]; const highOver = (floor: Level, p: V3) => floor[0] * p[0] + floor[1] * p[1] + floor[2] * p[2] + floor[3]; const FEELS = 0.9;
/** How much of each has been done at a part of the way: soft shoulders, a long middle, a wrist. The hand itself stays whole. */
const rootOf = (u: number) => smooth(-0.04, 0.42, u); const middleOf = (u: number) => smooth(0.16, 0.72, u); const wristOf = (u: number) => smooth(0.58, 0.88, u);
export class Arm {
  readonly line: Line; private readonly side: number; private readonly palm: number; private readonly a: number[]; private readonly b: number[]; private readonly a_: number[]; private readonly b_: number[]; private readonly turn = turnOf(); private readonly more = turnOf(); private readonly whole = turnOf();
  /** `side` is one for the arm on the side where x is more, and `palm` how thick its hand is, from its line to the floor it lies on. */
  constructor(line: Line, side: 1 | -1, palm = SKIN) {
    this.line = line; this.side = side; this.palm = palm; const angles = (ways: V3[]): [number[], number[]] => { const a: number[] = []; let was = -Math.PI / 2; for (const w of ways) { let one = Math.atan2(w[1], w[0]); while (one - was > Math.PI) one -= TAU; while (one - was < -Math.PI) one += TAU; a.push(one); was = one; } return [a, ways.map((w) => Math.asin(clamp(w[2], -1, 1)))]; };
    [this.a, this.b] = angles(line.at.map((_, i) => wayAt(line, i))); [this.a_, this.b_] = angles(line.parts.map(unit));
  }
  /** How it is turned at a part of the way: from the direction it is drawn in, `a` round in the plane of the book and `b` to its front, to the one it has now. */
  private at(u: number, a: number, b: number, d: Bend, out: M33): M33 {
    const m = middleOf(u); const [r, w] = [rootOf(u), wristOf(u)]; const A = a + this.side * (d.out * r + d.bend * m + d.curl * w) + d.open * (this.a[0] - a); const B = b + d.swing * r + d.fore * m + d.dip * w; const turned = d.twist * m;
    const [ca, sa, cb, sb, cA, sA, cB, sB, cw, sw] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(A), Math.sin(A), Math.cos(B), Math.sin(B), Math.cos(turned), Math.sin(turned)];
    const t0 = [cb * ca, cb * sa, sb]; const n0 = [-sa, ca, 0]; const o0 = [-sb * ca, -sb * sa, cb]; const t = [cB * cA, cB * sA, sB]; const n = [-sA, cA, 0]; const o = [-sB * cA, -sB * sA, cB];
    for (let i = 0; i < 3; i++) { const [x, y] = [n[i] * cw + o[i] * sw, o[i] * cw - n[i] * sw]; for (let k = 0; k < 3; k++) out[i * 3 + k] = t[i] * t0[k] + x * n0[k] + y * o0[k]; } return out;
  }
  /** Where its points are when it is bent like this, in the measure of the book. */
  private points(d: Bend, give: number): V3[] { const { at, parts } = this.line; const n = parts.length; const out: V3[] = [at[0]]; for (let i = 0; i < n; i++) out.push(add(out[i], times(carried(this.at((i + 0.5) / n, this.a_[i], this.b_[i], d, this.turn), parts[i]), give))); return out; }
  /** Where something on its hand is then: `hand` is how far along the arm, from nothing to one. */
  hand(d: Bend, give = 1, hand = 0.86): V3 { const all = this.points(d, give); const x = hand * (all.length - 1); const i = Math.min(all.length - 2, Math.floor(x)); return add(all[i], times(sub(all[i + 1], all[i]), x - i)); }
  put(bones: Float32Array, base: M34, d: Bend, give = 1, floor?: Level) {
    const { line } = this; const n = line.parts.length; const all = this.points(d, give); const to = floor ? this.laid(all, floor) : all; const first = this.side > 0 ? BONE.armS : BONE.armB; const way = (q: readonly V3[], i: number) => unit(add(unit(sub(q[i], q[i - 1])), i < n ? unit(sub(q[i + 1], q[i])) : [0, 0, 0]));
    for (let i = 1; i <= n; i++) { let turn = this.at(i / n, this.a[i], this.b[i], d, this.turn); if (to !== all) turn = joined(round(between(way(all, i), way(to, i)), this.more), turn, this.whole); write(bones, first + i - 1, base, to[i], turn, line.at[i], wayAt(line, i), give); }
  }
  /** How thick it is below its line, at one of its points. */
  private thick(i: number): number { return mix(SKIN, this.palm, smooth(5, 7, i)); }
  /**
   * What would go into the floor lies on it. It feels the floor a little before it is there, and what is lifted lifts what comes before it as well, so that it bends softly: along the floor then,
   * away from the book, and as long as it was. All of that follows from how the arm would be without a floor and from nothing else, so it goes as smoothly as that does.
   */
  private laid(all: V3[], floor: Level): V3[] {
    const n = all.length - 1; const up: V3 = [floor[0], floor[1], floor[2]]; const flat = (v: V3) => sub(v, times(up, dot(v, up))); const deep = (p: V3, i: number) => { const u = (this.thick(i) + FEELS - highOver(floor, p)) / FEELS; return u > 0 ? FEELS * (u - 1 + Math.exp(-u)) : 0; };
    if (!all.some((p, i) => i > 1 && deep(p, i) > 0)) return all; const lifts = all.map(() => 0); const out = unit(add(flat(sub(all[n], all[0])), times(flat([this.side, 0, 0]), 4))); let now = all;
    for (let round_ = 0; round_ < 4; round_++) {
      now.forEach((p, i) => { if (i > 1) lifts[i] += deep(p, i); }); for (let soft = 0; soft < 3; soft++) for (let i = 1; i < n; i++) lifts[i] = Math.max(lifts[i], (lifts[i - 1] + lifts[i + 1]) / 2); now = [all[0]];
      for (let i = 0; i < n; i++) { const d = sub(all[i + 1], all[i]); const l = long(d); const more = lifts[i + 1] - lifts[i]; let v = unit(add(d, add(times(up, more), times(out, 0.4 * Math.abs(more))))); const least = Math.min(0.95, (this.thick(i + 1) - highOver(floor, now[i])) / l); if (round_ === 3 && i && dot(v, up) < least) v = add(times(unit(add(flat(v), times(out, 0.05))), Math.sqrt(1 - least * least)), times(up, least)); now.push(add(now[i], times(v, l))); }
    } return now;
  }
  /**
   * The same silicone, somewhere else than it was drawn. `flows` is how much of
   * it is still in this arm: what is missing goes back into the layer, its hand
   * first. `swells` is how much of the other one has come out here: it runs down
   * the arm as a thickening, and gathers in the hand. Where the arm leaves the
   * book it is as thick as ever: nothing in the middle shows that it came through.
   */
  pour(bones: Float32Array, base: M34, d: Bend, give: number, flows: number, swells: number) {
    const { line } = this; const n = line.parts.length; const first = this.side > 0 ? BONE.armS : BONE.armB; const left = clamp(flows); const longer = 1 + 0.34 * smooth(0.25, 1, swells); const all = this.points(d, give * Math.max(0.04, left) * longer);
    for (let i = 1; i <= n; i++) { const u = i / n; const runs = Math.exp(-(((u - swells * 1.25) / 0.2) ** 2)) * smooth(0, 0.12, swells) * smooth(1, 0.72, swells) * smooth(0.12, 0.42, u); const thick = Math.max(0.05, smooth(-0.1, 0.55, left - u * 0.55 + 0.1)) * (1 + 0.55 * runs + 1.05 * smooth(0.5, 1, swells) * smooth(0.25, 0.8, u)); write(bones, first + i - 1, base, all[i], this.at(u, this.a[i], this.b[i], d, this.turn), line.at[i], wayAt(line, i), give * mix(0.3, 1, left) * Math.max(1, thick), thick / Math.sqrt(give)); }
  }
  /** Drawn out into a rope that goes through these places, one for each joint, which stand in the measure the bones are in: as thin as `thin` says, and its hand at the end. */
  rope(bones: Float32Array, through: readonly V3[], thin: number) {
    const { line } = this; const n = line.parts.length; const first = this.side > 0 ? BONE.armS : BONE.armB;
    for (let i = 1; i <= n; i++) { const own = wayAt(line, i); const to = unit(sub(through[Math.min(n, i + 1)], through[i - 1])); round(between(own, to), this.turn); const stretch = Math.max(0.2, long(sub(through[i], through[i - 1])) / long(line.parts[i - 1])); const u = i / n; const thick = mix(mix(0.92, thin, smooth(0, 0.35, u)), 0.8, smooth(0.86, 1, u)); const last = i >= n; write(bones, first + i - 1, ROOTED, through[i], this.turn, line.at[i], own, last ? thick : stretch, thick); }
  }
  /**
   * How it has to bend for its hand to be at a place of the book. There are many ways for that, and it takes the one that is nearest to `like`: so
   * there is one for every place, and a place beside another one is reached nearly as that one is. It goes on from where it was a moment ago, `from`,
   * no further at once than `most`, and round the book, which lies between the corners of `book`: nothing soft goes through a cover. For what is too far away it only stretches out.
   */
  reach(to: V3, like: Bend, { from = like, steps = 9, most = Infinity, book, hand = 0.86 }: { from?: Bend; steps?: number; most?: number; book?: readonly [low: V3, high: V3]; hand?: number } = {}): Bend {
    const [start] = this.line.at; const way = sub(to, start); const goal = add(start, times(way, reached(long(way) / (hand * this.line.long)))); const now: Bend = { ...like }; for (const key of REACHES) now[key] = from[key]; const n = this.line.parts.length; const x = hand * n; const k = Math.min(n - 1, Math.floor(x));
    /* How far it is from there, and how deep each piece of it between the shoulder and the hand would be in the book. */
    const off = (d: Bend): number[] => { const all = this.points(d, 1); const out = [0, 1, 2].map((i) => mix(all[k][i], all[k + 1][i], x - k) - goal[i]); if (book) for (let i = 2; i < n - 1; i++) { const deep = Math.min(...[0, 1, 2].map((a) => Math.min(all[i][a] - book[0][a], book[1][a] - all[i][a]) + SKIN)); out.push(deep > 0 ? (1.6 * deep * deep) / (deep + 0.8) : 0); } return out; };
    /* What all of that costs. A step that makes it dearer is taken only half as far, and half again: so a hand that cannot get where it should be comes to rest as near as it can, and does not tremble there. */
    const costs = (r: readonly number[], d: Bend) => r.reduce((all, v) => all + v * v, 0) + REACHES.reduce((all, key) => all + LIKES * (d[key] - like[key]) ** 2, 0); let r = off(now); let cost = costs(r, now);
    for (let step = 0; step < steps; step++) {
      const J = REACHES.map((key) => off({ ...now, [key]: now[key] + 0.01 }).map((v, i) => (v - r[i]) * 100)); const A = J.map((a, i) => J.map((b, j) => a.reduce((all, v, q) => all + v * b[q], i === j ? LIKES : 0))); const g = J.map((a, i) => -a.reduce((all, v, q) => all + v * r[q], LIKES * (now[REACHES[i]] - like[REACHES[i]])));
      // The change that makes all of that together as small as it can be.
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const f = A[j][i] / A[i][i]; for (let q = i; q < 4; q++) A[j][q] -= f * A[i][q]; g[j] -= f * g[i]; } for (let i = 3; i >= 0; i--) { for (let j = i + 1; j < 4; j++) g[i] -= A[i][j] * g[j]; g[i] /= A[i][i]; } let part = Math.min(1, 0.45 / Math.max(...g.map(Math.abs), 1e-9)); let better = false; for (let half = 0; half < 5 && !better; half++, part /= 2) { const next: Bend = { ...now }; REACHES.forEach((key, i) => { next[key] = clamp(now[key] + g[i] * part, -3.4, 3.4); }); const q = off(next); const c = costs(q, next); if (c < cost) { better = cost - c > 1e-7; r = q; cost = c; Object.assign(now, next); if (!better) break; } } if (!better) break;
    } for (const key of REACHES) now[key] = from[key] + clamp(now[key] - from[key], -most, most); return now;
  }
}

/**
 * A leg stands: it leaves the book straight, as one piece with the layer it
 * comes from, and ends in its foot, wherever that is. Between them it bends
 * evenly. What is too much of it goes into a bow to the front, and a little of
 * that into itself: then it is shorter and thicker.
 */
/** How it bends to a side, how it bows, and how it turns at its end without going anywhere: at each part of the way. A bow leaves the book straight as well, and is widest where the knee is drawn. */
const swayOf = (u: number) => 1.5 * (2 * u - u * u); const endOf = (u: number) => 3 * u * u - 2 * u;
const bowOf = (u: number) => (u < 0.35 ? smooth(0, 0.35, u) : u < 0.77 ? Math.cos((Math.PI * (u - 0.35)) / 0.42) : -smooth(1, 0.77, u));
/** How far the direction of the foot goes up into the leg; the rest of it is done by the ankle. And how often it is looked for how much a leg has to bow: whoever sits with their legs crossed has them bent far, and then it takes longer. */
const ANKLE = 0.55; const ROUNDS = 9; const WAYS = 2; /** A leg that is nearly straight bows only a little for what it is too long by, and takes the rest into itself: no knee ever snaps. */ const EASES = 0.13;
export class Leg {
  readonly line: Line; private readonly first: number; private readonly turn = turnOf(); private readonly other = turnOf(); private readonly third = turnOf(); /** How much it bows now, in radians. */ bow = 0; /** How long it is, in the measure of how it is drawn. */ give = 1;
  constructor(line: Line, side: 'L' | 'R') { this.line = line; this.first = side === 'L' ? BONE.legL : BONE.legR; }
  /** From the book as it stands to a foot as it stands. `front` is where the knee goes, round from straight ahead, `shake` how it trembles, and `squash` how much of a bow it takes into itself. */
  put(bones: Float32Array, body: M34, foot: M34, front: number, shake: readonly [number, number] = [0, 0], squash = 0.3) {
    const { line, turn, other, third } = this; const { at, parts } = line; const n = parts.length; const inside = (m: M34, p: V3): V3 => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
    const end = inside(body, sub(put(foot, at[n]), put(body, at[0]))); const last = unit(parts[n - 1]); const footed = (p: V3) => inside(body, sub(put(foot, p), [foot[3], foot[7], foot[11]]));
    // The foot, as the leg sees it: how far it is tilted, and how far it is turned round the leg.
    const tilt = between(last, unit(footed(last))); const beside = unit(cross(last, [1, 0, 0.2])); round(times(tilt, -1), turn); const e = carried(turn, footed(beside)); const round_ = Math.atan2(dot(cross(beside, e), last), dot(beside, e));
    const side = front - round_ * 0.5; const over: V3 = [-Math.cos(side), 0, Math.sin(side)]; const want = long(end); const to = unit(end); let sway = between(unit(sub(at[n], at[0])), to); let bow = 0; let full = 1; let goal = 1; let less = 0; let sure = 0; let p: V3 = [0, 0, 0]; const ways: V3[] = [];
    const bent = (u: number): V3 => { const [a, b, c] = [swayOf(u), endOf(u) * ANKLE, bowOf(u)]; return [0, 1, 2].map((k) => sway[k] * (a - 1.5 * b) + tilt[k] * b + (over[k] * bow + (k === 0 ? shake[0] : k === 2 ? shake[1] : 0)) * c) as unknown as V3; };
    for (let step = 0; step < ROUNDS; step++) {
      p = [0, 0, 0]; for (let i = 0; i < n; i++) { ways[i] = carried(round(bent((i + 0.5) / n), turn), parts[i]); p = add(p, ways[i]); } const now = long(p);
      // First without a bow, until it goes where it should. What it is too long by is divided between the two, and never begins at once; and only a deep bow has to be looked for.
      if (step === WAYS) { const short = Math.max(0, 1 - want / now); const soft = short * (1 - Math.exp(-((short / EASES) ** 3))); const into = (squash * soft) / (1 + 2.2 * squash * soft); less = 1 - (1 - soft) / (1 - into); full = now; goal = full * (1 - less); sure = smooth(0, 0.3, less); } else if (step > WAYS) less += (0.6 * sure * (now - goal)) / full;
      if (step < ROUNDS - 1) { if (step >= WAYS) { const y = clamp(less, 0, 0.8); bow = 2 * Math.sqrt(y + y * y * 0.25 + y * y * y * 0.14); } sway = add(sway, between(unit(p), to)); }
    }
    this.bow = bow; const give = want / (long(p) || 1); this.give = give; const rest = sub(end, times(p, give)); let q: V3 = at[0];
    for (let i = 1; i < n; i++) { q = add(q, times(ways[i - 1], give)); const u = i / n; const way = wayAt(line, i); joined(round(bent(u), turn), round(times(way, round_ * smooth(0.05, 1, u)), other), third); write(bones, this.first + i - 1, body, add(q, times(rest, smooth(0, 1, u))), third, at[i], way, mix(1, give, smooth(0, 0.2, u))); }
  }
}
