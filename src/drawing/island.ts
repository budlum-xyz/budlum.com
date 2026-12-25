/**
 * The garden: a sparkle of earth that floats, three layers of it, and the
 * flowers of the people in it. The outline is the brand's sparkle, looked at
 * from above and in front; the camera may turn a little, and all of it turns.
 */
import { at, back, path, PETAL, sparkle, tangent, through, type Curve, type Outline, type P } from './shape.ts';
import { between, body, clamp, Eye, ground, lay, unit, type Camera, type Face, type Stuff, type V } from './solid.ts';
import { flower, type Bloom, type Kind, type Stand } from './flower.ts';
import type { Ground, Tone } from './tones.ts';

const RAD = Math.PI / 180;
/** From the middle to a tip. */
export const REACH = 60;
export const VIEW = { yaw: 0, pitch: 37, zoom: 1 } satisfies Camera;

/** The same garden every time: a drawing does not shuffle itself. */
export function chance(seed: number) { let state = seed >>> 0; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; }
/** Whether a place lies on the sparkle, `room` away from its edge. */
export function inside(x: number, z: number, room = 0, reach = REACH): boolean {
  const s = reach / 12; const [a, b] = [Math.abs(x), Math.abs(z)]; if (a > reach - room || b > reach - room) return false;
  const [dx, dz] = [11 * s - a, 11 * s - b]; if (dx < 0) return b < s - room; if (dz < 0) return a < s - room; return Math.hypot(dx, dz) > 10 * s + room;
}

/** A single blade, one outline of it: grass, and the leaves of what hangs down. */
function sprig(eye: Eye, foot: V, out: V, long: number, wide: number, rise: number, bend: number): Curve[] {
  const points: V[] = []; let p = foot; const N = 6; const step = (long * PETAL.length) / N; const side = unit([out[2], 0, -out[0]]);
  for (let i = 0; i <= N; i++) { points.push(p); const a = (rise + (bend * (i + 0.5)) / N) * RAD; p = [p[0] + out[0] * Math.cos(a) * step, p[1] + Math.sin(a) * step, p[2] + out[2] * Math.cos(a) * step]; }
  const edge = (s: number) => through([0, 2, 4, 6].map((i): P => { const w = Math.sin((i / N) * Math.PI) ** 0.8 * PETAL.half * wide * long * s; const q = points[i]; return eye.put([q[0] + side[0] * w, q[1], q[2] + side[2] * w]); }));
  return [...edge(1), ...back(edge(-1))];
}
/** Many small outlines of one tone are one face: a layer one can hold, not a thousand. */
const heap = (name: string, all: Curve[][], tone: Tone, more: Partial<Face> = {}): Face[] => (all.length ? [{ name, d: all.map((one) => path(one)).join(''), fill: { tone }, ...more }] : []);

export type Earth = { grass: Stuff; soil: Stuff; base: Stuff; blades: [Tone, Tone, Tone]; seams: Tone; pebble: Tone; vine: Tone; leaf: [Tone, Tone] };
export type Layers = { base?: number; soil?: number; grass?: number };

/** What the garden is made of on each ground: green on white and on black, white on the coloured one, as the buttons are. */
export function earth(look: Ground): Earth {
  if (look === 'colored') return { grass: { ramp: 'i', from: 5.4, to: 8.2 }, soil: { ramp: 's', from: 2, to: 6 }, base: { ramp: 'n', from: 6, to: 9.4 }, blades: ['i5', 'i7', 'i9'], seams: 's2', pebble: 's7', vine: 's3', leaf: ['i6', 'i5'] };
  return { grass: { ramp: 'm', from: 3.6, to: 7 }, soil: { ramp: 's', from: 2.4, to: 6.6 }, base: { ramp: 'n', from: look === 'dark' ? 5 : 5.6, to: 9.4 }, blades: ['m4', 'm5', 'm8'], seams: 's3', pebble: 's7', vine: 's4', leaf: ['m5', 'm4'] };
}

/** The rim one sees, as places in space with the way out of it there. */
function rim(outline: Outline, every: number): { p: P; out: P }[] {
  const found: { p: P; out: P }[] = []; let left = 0;
  for (const c of outline) { let was = c[0]; for (let i = 1; i <= 24; i++) { const p = at(c, i / 24); left -= Math.hypot(p[0] - was[0], p[1] - was[1]); was = p; if (left <= 0) { const d = tangent(c, Math.min(0.98, i / 24)); const l = Math.hypot(...d) || 1; found.push({ p, out: [d[1] / l, -d[0] / l] }); left += every; } } }
  return found;
}

/**
 * The earth alone. Each layer comes with how much of it is there: at nothing
 * the soil and the grass have not grown yet, and between they rise.
 */
export function soil(eye: Eye, look: Ground, layers: Layers = {}): { below: Face[]; top: Face[] } {
  const made = earth(look); const { base = 1, soil: deep = 1, grass = 1 } = layers; const outline = sparkle(REACH); const next = chance(41); const below: Face[] = []; const top: Face[] = [];
  const small = (k: number): Outline => outline.map((c) => c.map(([x, y]) => [x * k, y * k] as P) as unknown as Curve);
  const FLOOR = -13; const TURF = -2.4;
  if (base > 0) below.push(...body(eye, { name: 'base', outline: small(1), plane: ground(FLOOR), deep: 4 * base, stuff: made.base, taper: 0.965 }));
  if (deep > 0) {
    const up = FLOOR + (TURF - FLOOR) * deep; const layer = body(eye, { name: 'soil', outline: small(0.99), plane: ground(up), deep: up - FLOOR + 0.6, stuff: made.soil, taper: 0.955 }); below.push(...layer);
    // Seams in the earth, and what lies in it.
    const seen = rim(small(0.985), 1.2).filter(({ out }) => eye.see([out[0], 0, out[1]])[2] > 0.12);
    const seam = (y: number, k: number) => { const runs: P[][] = [[]]; seen.forEach(({ p }, i) => { const before = seen[i - 1]; if (before && Math.hypot(before.p[0] - p[0], before.p[1] - p[1]) > 4) runs.push([]); if (i % 4 === 0) { const q = eye.put([p[0] * k, y + Math.sin(i * 0.9) * 0.45, p[1] * k]); runs.at(-1)?.push(q); } }); return runs.filter((run) => run.length > 2).map((run) => path(through(run), true)).join(''); };
    if (deep > 0.6) { for (const [i, [part, k]] of [[0.36, 0.982], [0.68, 0.97]].entries()) below.push({ name: `soil seam ${i + 1}`, d: seam(up - (up - FLOOR) * part, k), line: { tone: made.seams, width: 0.32 * eye.zoom }, glow: 0.7 });
      const stones = seen.filter(() => next() < 0.085).map(({ p, out }) => { const y = up - (up - FLOOR) * (0.2 + next() * 0.66); const s = 0.5 + next() * 0.75; const k = 0.99 - 0.035 * ((up - y) / (up - FLOOR)) + 0.004; const c: V = [p[0] * k, y, p[1] * k]; const t: V = [-out[1], 0, out[0]]; return ([[-s, 0], [0, s * 0.8], [s, 0], [0, -s * 0.8]] as P[]).map((a, i, all): Curve => { const b = all[(i + 1) % 4]; const put = ([x, h]: P) => eye.put([c[0] + t[0] * x, c[1] + h, c[2] + t[2] * x]); const [m, n] = [put(a), put(b)]; const bend = put([(a[0] + b[0]) * 0.78, (a[1] + b[1]) * 0.78]); return [m, [m[0] + (bend[0] - m[0]) * 0.75, m[1] + (bend[1] - m[1]) * 0.75], [n[0] + (bend[0] - n[0]) * 0.75, n[1] + (bend[1] - n[1]) * 0.75], n]; }); });
      below.push(...heap('pebbles', stones, made.pebble, { glow: 0.55 })); }
  }
  if (grass > 0) {
    const y = TURF + 2.4 * grass; top.push(...body(eye, { name: 'grass', outline, plane: ground(y), deep: 2.6 * grass, stuff: made.grass, taper: 0.992 }));
    // The light lies on the turf from behind on the left and thins out towards the front.
    const face = top[top.length - 1]; const f = made.grass; face.fill = between(eye.put([-REACH * 0.62, y, -REACH * 0.5]), eye.put([REACH * 0.5, y, REACH * 0.66]), f.ramp, [f.to + 0.9, f.to + 0.35, f.to - 0.3, f.to - 1.1]);
    const dark: Curve[][] = []; const mid: Curve[][] = []; const light: Curve[][] = [];
    // The turf hangs over the edge of the earth.
    for (const { p, out } of rim(outline, 2.1)) { const to = eye.see([out[0], 0, out[1]])[2]; if (to < 0.02) continue; const a = (next() - 0.5) * 0.9; const way = unit([out[0] - out[1] * a, 0, out[1] + out[0] * a]); const long = (0.2 + next() * 0.2) * grass; (next() < 0.55 ? mid : dark).push(sprig(eye, [p[0] * 0.985, y + 0.1, p[1] * 0.985], way, long, 1.25, 4, -104)); }
    // Tufts of three, thicker towards the arms, where no flower stands before them.
    for (let i = 0, tries = 0; i < 74 && tries < 900; tries++) { const x = (next() * 2 - 1) * REACH; const z = (next() * 2 - 1) * REACH; if (!inside(x, z, 2.2)) continue; i++; const first = next() * 360; const size = (0.14 + next() * 0.13) * grass; for (let j = 0; j < 3; j++) { const a = (first + j * 120 + next() * 40) * RAD; (j === 0 ? light : j === 1 ? mid : dark).push(sprig(eye, [x, y, z], [Math.cos(a), 0, Math.sin(a)], size * (1 - j * 0.12), 1.1, 58, -46)); } }
    top.push(...heap('grass dark', dark, made.blades[0]), ...heap('grass middle', mid, made.blades[1]), ...heap('grass light', light, made.blades[2], { glow: 0.8 }));
  }
  return { below, top };
}

/** What hangs down from the garden: a vine from a place of the rim, its leaves in pairs. */
export function vine(eye: Eye, name: string, look: Ground, from: V, long: number, sway: number, seed: number): Face[] {
  const made = earth(look); const next = chance(seed); const count = 7; const points: V[] = [];
  for (let i = 0; i <= count; i++) { const u = i / count; points.push([from[0] + sway * Math.sin(u * 2.5) * (0.5 + u * 0.5), from[1] - long * u * (1 - 0.16 * u), from[2] + 3 * Math.sin(u * 2 + seed)]); }
  const seen = points.map((p) => eye.put(p)); const leaves: [Curve[][], Curve[][]] = [[], []];
  points.forEach((p, i) => { if (!i) return; for (const s of [1, -1] as const) { if (next() < 0.12) continue; const a = (s > 0 ? 20 : 160) + (next() - 0.5) * 60; leaves[s > 0 ? 0 : 1].push(sprig(eye, p, [Math.cos(a * RAD), 0, Math.sin(a * RAD)], (0.24 + next() * 0.12) * (1 - i / count / 2.6), 1.05, 24, -72)); } });
  return [{ name: `${name} / twig`, d: path(through(seen), true), line: { tone: made.vine, width: 0.95 * eye.zoom } }, ...heap(`${name} / leaf`, leaves[1], made.leaf[1]), ...heap(`${name} / leaf light`, leaves[0], made.leaf[0])];
}

/** Somebody in the garden: `here` is how open their flower is. */
export type Person = { id: string; here: number; label?: string };
/** Which kind of flower somebody is, and in which colour: theirs alone, and the same on every phone. */
export function kindOf(id: string): { kind: Kind; colour: 0 | 1 | 2; turn: number } {
  let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); h = (h ^ (h >>> 13)) >>> 0;
  return { kind: ([8, 4, 16, 8] as const)[h % 4], colour: ((h >>> 4) % 3) as 0 | 1 | 2, turn: (h >>> 8) % 45 };
}
/** The three colours flowers come in, each with its line and its heart, as they stand out from each ground. */
export function petals(look: Ground, colour: 0 | 1 | 2): Pick<Bloom, 'stuff' | 'edge' | 'heart' | 'leaf' | 'leafEdge'> {
  const leaf: Stuff = look === 'colored' ? { ramp: 'm', from: 2, to: 5 } : { ramp: 'm', from: 3, to: 7 }; const leafEdge: Tone = look === 'colored' ? 'm1' : 'm2';
  const white = { stuff: { ramp: 'n', from: 6.4, to: 9.4 } as Stuff, edge: (look === 'dark' ? 'n3' : 'n4') as Tone, heart: { ramp: 's', from: 4, to: 8 } as Stuff };
  const across = { stuff: { ramp: 's', from: 4.4, to: 9 } as Stuff, edge: 's4' as Tone, heart: { ramp: 'm', from: 5, to: 9 } as Stuff };
  const own = look === 'colored' ? { stuff: { ramp: 'm', from: 6, to: 9.4 } as Stuff, edge: 'm3' as Tone, heart: { ramp: 's', from: 3, to: 7 } as Stuff } : { stuff: { ramp: 'm', from: 4.6, to: 9.2 } as Stuff, edge: 'm4' as Tone, heart: { ramp: 's', from: 4, to: 8 } as Stuff };
  return { ...[white, across, own][colour], leaf, leafEdge };
}

type Place = { x: number; z: number; tall: number; side: number; nod: number; lean: number };
/** Most that are drawn; whoever is beyond them is counted beside the drawing. */
export const MOST = 24;
/** Where the flowers stand, how tall and which way each looks, for `count` people. The first is whoever looks. */
export function places(count: number): { size: number; at: Place[] } {
  if (count <= 1) return { size: 1.5, at: [{ x: 0, z: 3, tall: 49, side: 8, nod: 54, lean: 3 }] };
  if (count === 2) return { size: 1.3, at: [{ x: -20, z: 3, tall: 45, side: -28, nod: 56, lean: -5 }, { x: 20, z: 3, tall: 45, side: 28, nod: 56, lean: 5 }] };
  if (count === 3) return { size: 1.16, at: [{ x: 0, z: 17, tall: 33, side: 6, nod: 58, lean: 1 }, { x: -29, z: -3, tall: 45, side: -38, nod: 56, lean: -6 }, { x: 29, z: -3, tall: 45, side: 38, nod: 56, lean: 6 }] };
  if (count === 4) return { size: 1.06, at: [{ x: 0, z: 25, tall: 29, side: -8, nod: 58, lean: -1 }, { x: -34, z: 0, tall: 40, side: -46, nod: 58, lean: -6 }, { x: 34, z: 0, tall: 40, side: 46, nod: 58, lean: 6 }, { x: 0, z: -20, tall: 52, side: 10, nod: 50, lean: 2 }] };
  // More: along the four arms and round the middle, those behind taller, each looking out from where it stands.
  const spots: [number, number][] = [[-3, 27], [-36, 1], [36, 1], [2, -27], [5, 3], [-18, 13], [18, 13], [-17, -11], [17, -11], [-49, 0], [49, 0], [2, 41], [-2, -41], [-29, -4], [29, -4], [-9, 21], [9, 21], [-10, -22], [10, -22], [-26, 6], [26, 6], [-6, -13], [-43, 3], [43, -3]];
  const next = chance(count * 7 + 3); const size = clamp(1.02 * Math.sqrt(5.4 / count), 0.52, 0.98);
  return { size, at: spots.slice(0, count).map(([x, z]) => ({ x, z, tall: (35 - z * 0.42) * (0.62 + size * 0.42) * (0.9 + next() * 0.2), side: (x / REACH) * 104 + (next() - 0.5) * 34, nod: 46 + next() * 20, lean: (x / REACH) * 9 + (next() - 0.5) * 5 })) };
}

/** Where the faces of the flowers turn: to a side and down, in degrees, from how they stand by themselves. */
export type Facing = { side: number; nod: number };
export type Garden = { look: Ground; people: Person[]; layers?: Layers; /** From 0 to 1: how far the flowers have come up. */ grown?: number; vines?: boolean; camera?: Partial<Camera>; facing?: Facing };
export type Part = { name: string; who?: number; faces: Face[] };
/** The earth of a garden, and what hangs down from it. */
export function land({ look, layers = {}, vines = true, camera = {} }: Pick<Garden, 'look' | 'layers' | 'vines' | 'camera'>): Part[] {
  const eye = new Eye({ ...VIEW, ...camera }); const { below, top } = soil(eye, look, layers); const has = (layers.soil ?? 1) > 0.5 && vines;
  const hung = has ? [[-57, 0, 30, -7, 3], [57, 0, 26, 8, 5], [-24, 21, 25, -4, 9], [25, 20, 31, 5, 12], [0, 57, 22, 3, 15]].map(([x, z, long, sway, seed], i): Part => ({ name: `vine ${i + 1}`, faces: vine(eye, `vine ${i + 1}`, look, [x * 0.97, -6, z * 0.97], long * Math.min(1, layers.soil ?? 1), sway, seed) })) : [];
  return [{ name: 'soil', faces: below }, ...hung, { name: 'grass', faces: top }];
}
/** The flowers of the people in it, from the farthest to the nearest. */
export function crowd({ look, people, grown = 1, camera = {}, facing = { side: 0, nod: 0 } }: Pick<Garden, 'look' | 'people' | 'grown' | 'camera' | 'facing'>): Part[] {
  const eye = new Eye({ ...VIEW, ...camera }); const shown = people.slice(0, MOST); const { size, at: all } = places(shown.length);
  return shown.map((person, i) => ({ person, i, p: all[i] })).sort((a, b) => eye.depth([a.p.x, 0, a.p.z]) - eye.depth([b.p.x, 0, b.p.z])).map(({ person, i, p }) => {
    const own = kindOf(person.id); const tall = p.tall * clamp(grown, 0.02, 1); const stand: Stand = { root: [p.x, 0, p.z], head: [p.lean * grown, tall, 2 * grown], side: p.side + facing.side, nod: p.nod + facing.nod, size: size * (0.35 + 0.65 * clamp(grown, 0, 1)), turn: own.turn };
    const shade: Face = { name: `shadow ${i + 1}`, d: path(lay(eye, { ...ground(0.15), at: [p.x + 3 * size, 0.15, p.z + 1] }, arcs(6.5 * size, 4.4 * size))), fill: { tone: look === 'colored' ? 'm1' : 'm3' }, glow: 0.34 };
    return { name: `person ${i + 1}`, who: i, faces: [shade, ...flower(eye, `person ${i + 1}`, stand, { kind: own.kind, open: person.here * clamp(grown * 1.6 - 0.6, 0, 1), ...petals(look, own.colour) })] };
  });
}
/** The whole drawing in the order it is painted, in parts that can be moved, pressed and named. */
export const garden = (all: Garden): Part[] => [...land(all), ...((all.layers?.grass ?? 1) >= 0.5 ? crowd(all) : [])];
const arcs = (a: number, b: number): Outline => { const k = 0.5522847498; return [[[a, 0], [a, b * k], [a * k, b], [0, b]], [[0, b], [-a * k, b], [-a, b * k], [-a, 0]], [[-a, 0], [-a, -b * k], [-a * k, -b], [0, -b]], [[0, -b], [a * k, -b], [a, -b * k], [a, 0]]]; };
