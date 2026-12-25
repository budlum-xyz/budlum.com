/**
 * A flower in space. Its petals are the petals of a cell of the grid, where
 * two circles of the same radius meet, only that here they rise from their
 * foot, bend and stand around a heart, so it can look anywhere: up, to a side,
 * across. Folded together they make a bud as tall as the flower was.
 */
import { back, circle, path, PETAL, sparkle, through, type Curve, type P } from './shape.ts';
import { between, clamp, cross, dot, lay, unit, type Eye, type Face, type Stuff, type V } from './solid.ts';
import type { Tone } from './tones.ts';

const RAD = Math.PI / 180;
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** How wide a petal is, from its foot to its tip: the two arcs of the radius ten. */
const reach = (u: number) => { const x = (u - 0.5) * PETAL.length; return Math.max(0, Math.sqrt(PETAL.radius ** 2 - x * x) - (PETAL.radius - PETAL.half)); };

export type Blade = { foot: V; /** Where it goes when it lies flat, and what is above it then. */ out: V; up: V; long: number; wide: number; /** How steep it stands at its foot, and how far it bends until its tip. */ rise: number; bend: number; /** How much its two halves stand towards each other. */ cup: number };

/** A petal or a leaf: two halves, each in its own light, and the line around them. */
export function blade(eye: Eye, name: string, b: Blade, stuff: Stuff, edge: { tone: Tone; width: number } | null, shade = 1.4, plain = false): { faces: Face[]; depth: number } {
  const across = unit(cross(b.up, b.out)); const k = (b.long * PETAL.length) / 48; const psi = b.cup * RAD;
  const mid: V[] = [b.foot]; const lean: number[] = []; const N = 48; let p = b.foot;
  for (let i = 0; i <= N; i++) { const a = (b.rise + (b.bend * i) / N) * RAD; lean.push(a); if (i) { p = add(add(p, b.out, Math.cos(a) * k), b.up, Math.sin(a) * k); mid.push(p); } }
  const normal = (i: number): V => add([b.up[0] * Math.cos(lean[i]), b.up[1] * Math.cos(lean[i]), b.up[2] * Math.cos(lean[i])], b.out, -Math.sin(lean[i]));
  const at = [0, 10, 24, 38, 48]; const rib = through(at.map((i) => eye.put(mid[i])));
  const side = (s: 1 | -1): Curve[] => {
    const point = (i: number): P => { const w = reach(i / N) * b.wide * b.long; return eye.put(add(add(mid[i], across, s * w * Math.cos(psi)), normal(i), w * Math.sin(psi))); };
    // At its ends the edge leaves the rib at the angle at which the circles cut each other.
    return through([0, 5, 14, 24, 34, 43, 48].map(point));
  };
  const faces: Face[] = []; const [foot, tip] = [eye.put(mid[0]), eye.put(mid[N])]; const long = Math.hypot(tip[0] - foot[0], tip[1] - foot[1]);
  const turned = eye.see(normal(26))[2] < 0; const own: Stuff = turned ? { ...stuff, from: Math.max(1, stuff.from - 0.8), to: Math.max(2, stuff.to - 1.3), shine: 0 } : stuff;
  const halves = ([1, -1] as const).map((s) => {
    const n = (i: number): V => { const u = add([normal(i)[0] * Math.cos(psi), normal(i)[1] * Math.cos(psi), normal(i)[2] * Math.cos(psi)], across, -s * Math.sin(psi)); return turned ? [-u[0], -u[1], -u[2]] : u; };
    const steps = Array.from({ length: 13 }, (_, j) => { const u = j / 12; const light = eye.light(n(Math.round(u * N))); return clamp(own.from + (own.to - own.from) * light + (own.shine ?? 0) * eye.shine(n(Math.round(u * N))) - shade * (1 - Math.min(1, u / 0.62)) ** 1.6, 1, 9); });
    return { edge: side(s), steps };
  });
  // From far off the two halves are one, in the light between theirs.
  if (plain) return { faces: [{ name, d: path([...halves[0].edge, ...back(halves[1].edge)]), fill: long < 0.4 ? { tone: `${own.ramp}${Math.round(halves[0].steps[6])}` as Tone } : between(foot, tip, own.ramp, halves[0].steps.map((v, i) => (v + halves[1].steps[i]) / 2)), ...(edge ? { line: edge } : {}) }], depth: eye.depth(mid[30]) };
  halves.forEach(({ edge: rim, steps }, j) => { faces.push({ name: `${name} ${j ? 'left' : 'right'}`, d: path([...rim, ...back(rib)]), fill: long < 0.4 ? { tone: `${own.ramp}${Math.round(steps[6])}` as Tone } : between(foot, tip, own.ramp, steps) }); });
  if (edge) faces.push({ name: `${name} line`, d: `${path([...halves[0].edge, ...back(halves[1].edge)])}${path(rib.slice(0, 3), true)}`, line: edge });
  return { faces, depth: eye.depth(mid[30]) };
}

/** The rounds of petals of a kind, as the brand draws them: a cross, two crosses, four crosses. */
export type Kind = 4 | 8 | 16;
type Round = { count: number; from: number; rise: number; bend: number; long: number; wide: number };
const ROUNDS: Record<Kind, Round[]> = {
  4: [{ count: 4, from: 45, rise: 26, bend: -30, long: 1, wide: 1.22 }],
  8: [{ count: 4, from: 0, rise: 12, bend: -26, long: 1.02, wide: 1.02 }, { count: 4, from: 45, rise: 34, bend: -30, long: 0.94, wide: 1.02 }],
  16: [{ count: 8, from: 22.5, rise: 4, bend: -20, long: 1.02, wide: 0.86 }, { count: 4, from: 0, rise: 24, bend: -30, long: 0.94, wide: 0.92 }, { count: 4, from: 45, rise: 42, bend: -32, long: 0.84, wide: 0.92 }],
};

export type Bloom = { kind: Kind; /** From 0, a bud, to 1, all open. */ open: number; stuff: Stuff; edge: Tone; heart: Stuff; leaf: Stuff; leafEdge: Tone };
export type Stand = { root: V; /** Where the head is, from the root. */ head: V; /** Where it looks: to a side, and how far down from straight up. */ side: number; nod: number; size: number; turn?: number };

/** What it looks along, and two ways that lie across. */
function frame(side: number, nod: number, turn: number): { axis: V; e: V; f: V } {
  const [s, c, sn, cn] = [Math.sin(side * RAD), Math.cos(side * RAD), Math.sin(nod * RAD), Math.cos(nod * RAD)];
  const axis: V = [s * sn, cn, c * sn]; const e0 = unit(cross([0, 1, 0.0001], axis)); const g: V = Math.hypot(...cross([0, 1, 0], axis)) < 1e-3 ? [1, 0, 0] : e0; const f0 = unit(cross(axis, g));
  const [ct, st] = [Math.cos(turn * RAD), Math.sin(turn * RAD)]; return { axis, e: [g[0] * ct + f0[0] * st, g[1] * ct + f0[1] * st, g[2] * ct + f0[2] * st], f: [f0[0] * ct - g[0] * st, f0[1] * ct - g[1] * st, f0[2] * ct - g[2] * st] };
}

/** The head of a flower, its middle at `at`. */
export function head(eye: Eye, name: string, at: V, look: { side: number; nod: number; turn?: number; size: number }, bloom: Bloom): Face[] {
  // A bud stands up straighter than the flower it becomes.
  const { axis, e, f } = frame(look.side, look.nod * (0.4 + 0.6 * clamp(bloom.open, 0, 1)), look.turn ?? 0); const closed = 1 - clamp(bloom.open, 0, 1); const petals: { faces: Face[]; depth: number }[] = []; const width = 0.3 * Math.sqrt(look.size);
  const plain = look.size < 0.66; const rounds = ROUNDS[plain && bloom.kind === 16 ? 8 : bloom.kind];
  rounds.forEach((round, r) => {
    for (let i = 0; i < round.count; i++) {
      const a = (round.from + (360 / round.count) * i) * RAD; const out: V = add([e[0] * Math.cos(a), e[1] * Math.cos(a), e[2] * Math.cos(a)], f, Math.sin(a));
      // Closed, they stand up and lean on each other; each opens a little after the one beside it.
      const late = clamp(bloom.open * 1.35 - (i / round.count) * 0.35 * (closed > 0 ? 1 : 0), 0, 1); const shut = 1 - late;
      const one = blade(eye, `petal ${r + 1}.${i + 1}`, { foot: add(at, out, (0.7 + 0.7 * shut) * look.size), out, up: axis, long: round.long * look.size * (1 + 0.04 * shut), wide: round.wide * (1 + 0.1 * shut), rise: round.rise + (66 - round.rise) * shut, bend: round.bend + (40 - round.bend) * shut, cup: 16 + 14 * shut }, bloom.stuff, { tone: bloom.edge, width }, 1.4, plain);
      petals.push({ ...one, depth: one.depth + r * 0.02 });
    }
  });
  petals.sort((a, b) => a.depth - b.depth);
  // The heart is a sparkle that lies on the petals; whatever stands nearer than it covers it.
  const lift = 1.5 * look.size; const seat: V = add(at, axis, lift); const plane = { at: seat, right: e, down: [-f[0], -f[1], -f[2]] as V }; const seen = eye.see(axis)[2];
  const heart: Face[] = bloom.open > 0.35 && seen > -0.05 ? [{ name: 'heart', d: path(lay(eye, plane, sparkle(2.9 * look.size * clamp(bloom.open * 1.4 - 0.4, 0.2, 1), 1.5))), fill: { tone: `${bloom.heart.ramp}${Math.round(clamp(bloom.heart.from + (bloom.heart.to - bloom.heart.from) * eye.light(axis), 1, 9))}` as Tone } }] : [];
  const limit = eye.depth(seat); const before = petals.filter((one) => one.depth <= limit + 2.2 * look.size); const after = petals.filter((one) => one.depth > limit + 2.2 * look.size);
  const named = (faces: Face[]) => faces.map((face) => ({ ...face, name: `${name} / ${face.name}` }));
  // What the petals grow from: it shows between their feet.
  const cup: Face = { name: 'cup', d: path(lay(eye, { at, right: e, down: [-f[0], -f[1], -f[2]] }, circle(1.9 * look.size))), fill: { tone: `${bloom.stuff.ramp}${Math.max(1, Math.round(bloom.stuff.from - 1))}` as Tone } };
  return named([...(seen < 0 ? [] : [cup]), ...before.flatMap((one) => one.faces), ...heart, ...after.flatMap((one) => one.faces), ...(seen < 0 ? [cup] : [])]);
}

/** A stem from the root to the head, thinner on its way, with the light on its left. */
export function stem(eye: Eye, name: string, root: V, top: V, bow: V, thick: number, stuff: Stuff, edge?: Tone): Face[] {
  const point = (u: number): V => { const a = (1 - u) ** 2; const b = 2 * u * (1 - u); const c = u * u; const m = add([(root[0] + top[0]) / 2, (root[1] + top[1]) / 2, (root[2] + top[2]) / 2], bow); return [root[0] * a + m[0] * b + top[0] * c, root[1] * a + m[1] * b + top[1] * c, root[2] * a + m[2] * b + top[2] * c]; };
  const us = [0, 0.33, 0.66, 1]; const middle = us.map((u) => eye.put(point(u)));
  const beside = (from: number, to: number) => { const strip = (k: number) => through(middle.map((p, i): P => { const a = middle[Math.max(0, i - 1)]; const b = middle[Math.min(3, i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const w = thick * eye.zoom * (1 - 0.38 * us[i]) * k; return [p[0] - ((b[1] - a[1]) / l) * w, p[1] + ((b[0] - a[0]) / l) * w]; })); return path([...strip(from), ...back(strip(to))]); };
  return [{ name: `${name} / stem`, d: beside(-1, 1), fill: { tone: `${stuff.ramp}${Math.round(stuff.from)}` as Tone }, ...(edge ? { line: { tone: edge, width: 0.18 * eye.zoom } } : {}) }, { name: `${name} / stem light`, d: beside(-0.75, -0.05), fill: { tone: `${stuff.ramp}${Math.round((stuff.from + stuff.to) / 2)}` as Tone } }];
}

/** A whole flower: the leaves at its foot, the stem, the head. */
export function flower(eye: Eye, name: string, stand: Stand, bloom: Bloom): Face[] {
  const { root, size } = stand; const top = add(root, stand.head); const { axis } = frame(stand.side, stand.nod * (0.4 + 0.6 * clamp(bloom.open, 0, 1)), 0); const tall = Math.hypot(...stand.head); const seat = add(top, axis, -0.6 * size);
  const bow: V = [-axis[0] * tall * 0.16 - stand.head[0] * 0.28, tall * 0.1, -axis[2] * tall * 0.12];
  const leaves = [[0.1, stand.side + 104, 0.86], [0.2, stand.side - 82, 0.74], [0.36, stand.side + 188, 0.5]].map(([u, a, long], i) => {
    const out: V = [Math.sin(a * RAD), 0, Math.cos(a * RAD)]; const foot: V = [root[0] + stand.head[0] * u * 0.4, root[1] + tall * u, root[2] + stand.head[2] * u * 0.4];
    return { ...blade(eye, `${name} / leaf ${i + 1}`, { foot, out, up: [0, 1, 0], long: long * size * clamp(tall / (20 * size), 0.7, 1.15), wide: 0.92, rise: 62 - i * 8, bend: -74, cup: 24 }, bloom.leaf, { tone: bloom.leafEdge, width: 0.22 * Math.sqrt(size) * eye.zoom }, 0.9, size < 0.66), out };
  });
  const middle = eye.depth(add(root, stand.head, 0.3)); const far = leaves.filter((one) => one.depth <= middle).flatMap((one) => one.faces); const near = leaves.filter((one) => one.depth > middle).flatMap((one) => one.faces);
  const wide = head(eye, name, top, { side: stand.side, nod: stand.nod, turn: stand.turn, size }, bloom).map((face) => (face.line ? { ...face, line: { ...face.line, width: face.line.width * eye.zoom } } : face));
  const post = stem(eye, name, root, seat, bow, 0.62 * Math.sqrt(size), bloom.leaf);
  // Looked at from behind, the stem stands before its petals.
  return dot(eye.see(axis), [0, 0, 1]) >= -0.12 ? [...far, ...post, ...near, ...wide] : [...far, ...wide, ...post, ...near];
}
