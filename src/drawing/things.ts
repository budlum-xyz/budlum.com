/**
 * The five things the buttons are: a sparkle, a glass, a blender, a plug and a
 * book. At rest one looks at them straight on, as the design file draws them,
 * and sees their lines and through them; pressed, the camera walks round them
 * and they are the things themselves. `turn` goes from the one to the other.
 */
import { arc, box, circle, line, move, path, scale, sparkle, turn as rotate, type Curve, type Outline, type P } from './shape.ts';
import { between, body, clamp, Eye, front, ground, lay, on, tone, unit, type Face, type Stuff, type V } from './solid.ts';

export const THINGS = ['sparkle', 'glass', 'blender', 'plug', 'book'] as const;
export type Thing = (typeof THINGS)[number];
/** The paper a thing is drawn on: forty-eight units each way, its middle in the middle. */
export const PAPER = [-24, -24, 48, 48] as const;

const STUFF: Stuff = { ramp: 'i', from: 2.6, to: 7.6, shine: 1.6 }; const DARK: Stuff = { ramp: 'i', from: 1.4, to: 5 }; const PALE: Stuff = { ramp: 'i', from: 5, to: 9, shine: 1 }; const METAL: Stuff = { ramp: 'i', from: 3.6, to: 9, shine: 2 };
const at = (x: number, y: number, z: number): V => [x, y, z];
/** A box footprint for something that stands on the ground: its depth goes away from the one who looks. */
const foot = (w: number, d: number, r: number) => box(w, d, r);

/** Where each thing is looked at from, once it is pressed. */
const LOOK: Record<Thing, { yaw: number; pitch: number; roll?: number }> = { sparkle: { yaw: -26, pitch: 20 }, glass: { yaw: -30, pitch: 16 }, blender: { yaw: -30, pitch: 21 }, plug: { yaw: -32, pitch: 22 }, book: { yaw: -34, pitch: 19 } };

/** The thing itself, seen from as far round as `turn` says. */
export function solid(thing: Thing, turn = 1, more: { yaw?: number; pitch?: number; zoom?: number } = {}): Face[] {
  const look = LOOK[thing]; const t = turn; const eye = new Eye({ yaw: look.yaw * t + (more.yaw ?? 0), pitch: look.pitch * t + (more.pitch ?? 0), roll: (look.roll ?? 0) * t, zoom: more.zoom ?? 1 });
  switch (thing) { case 'sparkle': return gem(eye); case 'glass': return glass(eye); case 'blender': return blender(eye); case 'plug': return plug(eye); case 'book': return book(eye); }
}

/** A sparkle cut like a stone: from its middle a ridge to each tip, and a facet on either side of it. */
function gem(eye: Eye): Face[] {
  const R = 21; const o = sparkle(R, 1.15); const s = R / 12; const HIGH = 6.2; const faces: Face[] = [];
  faces.push(...body(eye, { name: 'body', outline: o, plane: front(0), deep: 4.6, stuff: { ...STUFF, from: 1.6, to: 5.6 } }));
  const tips: P[] = [[0, -1], [1, 0], [0, 1], [-1, 0]]; const e = 11 * s; const w = 1.15 * s; const r = e - w;
  const put = (p: P, z: number) => eye.put([p[0], -p[1], z]); const lift = (v: P): number => { const d = Math.hypot(...v) / (R * 0.98); return HIGH * Math.max(0, 1 - d) ** 1.15; };
  const facets: { face: Face; depth: number }[] = [];
  tips.forEach((tip, i) => {
    const next = tips[(i + 1) % 4]; const corner: P = [(tip[0] + next[0]) * e, (tip[1] + next[1]) * e];
    // The arc between two arms, halved: each half belongs to the facet of its own arm.
    const from = Math.atan2(tip[1] * e + next[0] * 0 - corner[1], tip[0] * e - corner[0]); const mid = from - Math.PI / 4; const whole = [arc(corner, r, from, mid), arc(corner, r, mid, mid - Math.PI / 4)];
    whole.forEach((half, k) => {
      const arm = k === 0 ? tip : next; const end: P = [arm[0] * R * 0.965, arm[1] * R * 0.965]; const inner = half[k === 0 ? half.length - 1 : 0][k === 0 ? 3 : 0]; const outer = half[k === 0 ? 0 : half.length - 1][k === 0 ? 0 : 3];
      const curves: Curve[] = half.map((c) => c.map((p) => put(p, 0)) as unknown as Curve); const a = put([0, 0], HIGH); const b = put(end, 0.3); const [first, last] = [curves[0][0], curves[curves.length - 1][3]];
      const loop: Curve[] = k === 0 ? [line(a, b), line(b, first), ...curves, line(last, a)] : [line(a, first), ...curves, line(last, b), line(b, a)];
      const u: V = [end[0], -end[1], -HIGH]; const v: V = [inner[0], -inner[1], -HIGH]; let n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      const light = eye.light([n[0] * 1.5, n[1] * 1.5, n[2]]); const base = STUFF.from + (STUFF.to + 1 - STUFF.from) * light;
      facets.push({ face: { name: `facet ${i * 2 + k + 1}`, d: path(loop), fill: between(a, b, 'i', [clamp(base + 1.1, 1, 9), clamp(base + 0.2, 1, 9), clamp(base - 0.5, 1, 9)]) }, depth: eye.depth([outer[0] / 2, -outer[1] / 2, lift([outer[0] / 2, outer[1] / 2])]) });
    });
  });
  facets.sort((p, q) => p.depth - q.depth); faces.push(...facets.map((one) => one.face));
  faces.push(on(eye, 'light', { ...front(HIGH + 0.1), at: eyeward(eye, [0, 0, HIGH], 0.4) }, sparkle(3.4, 1.3), { fill: { tone: 'i9' } }));
  return faces;
}
const eyeward = (eye: Eye, v: V, by: number): V => { const z = eye.see([0, 0, 1]); return [v[0], v[1], v[2] + by * Math.sign(z[2] || 1)]; };

/** The glass one looks for things with: a soft square of the design, with its handle to the lower left. */
function glass(eye: Eye): Face[] {
  const c: P = [3.4, -3.6]; const outer = move(rotate(box(27, 27, 9.4), 32), ...c); const inner = move(rotate(box(20.6, 20.6, 6.6), 32), ...c); const plane = front(2.2); const faces: Face[] = [];
  const dir = unit([-0.62, -0.785, 0]); const from: V = [c[0] + dir[0] * 13.4, -c[1] + dir[1] * 13.4, 0]; const handle = (a: number, b: number, r: number, name: string, stuff: Stuff) => rod(eye, name, [from[0] + dir[0] * a, from[1] + dir[1] * a, 0], [from[0] + dir[0] * b, from[1] + dir[1] * b, 0], r, stuff);
  const post = [...handle(-0.6, 3.4, 1.5, 'neck', METAL), ...handle(2.6, 14.6, 2.7, 'handle', STUFF)];
  // The far rim shows through the pane.
  faces.push(...post, ...body(eye, { name: 'frame', outline: outer, plane, deep: 4.4, stuff: STUFF }));
  faces.push(on(eye, 'glass back', plane, inner, { fill: { tone: 'i3' } }));
  const pane = lay(eye, { ...plane, at: [0, 0, 0.2] }, inner); const b = bounds(pane); faces.push({ name: 'glass', d: path(pane), fill: between([b[0], b[1]], [b[2], b[3]], 'i', [8.8, 7.6, 6.2, 5.2]) });
  faces.push(on(eye, 'reflection', { ...plane, at: [0, 0, 0.4] }, move(rotate(box(4.2, 14, 2.1), 32), c[0] - 4.6, c[1] - 1.8), { fill: { tone: 'i9' }, glow: 0.62 }), on(eye, 'reflection thin', { ...plane, at: [0, 0, 0.4] }, move(rotate(box(1.7, 9, 0.85), 32), c[0] + 0.6, c[1] - 0.4), { fill: { tone: 'i9' }, glow: 0.45 }));
  return faces;
}
const bounds = (o: readonly Curve[]): [number, number, number, number] => { const xs = o.flatMap((c) => [c[0][0], c[3][0]]); const ys = o.flatMap((c) => [c[0][1], c[3][1]]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };

/** A round rod between two places, its ends round. */
function rod(eye: Eye, name: string, a: V, b: V, r: number, stuff: Stuff): Face[] {
  const [p, q] = [eye.put(a), eye.put(b)]; const long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; const u: P = [(q[0] - p[0]) / long, (q[1] - p[1]) / long]; const w: P = [-u[1], u[0]]; const s = r * eye.zoom; const a0 = Math.atan2(w[1], w[0]);
  const o: Outline = [line([p[0] - w[0] * s, p[1] - w[1] * s], [q[0] - w[0] * s, q[1] - w[1] * s]), ...arc(q, s, a0 - Math.PI, a0), line([q[0] + w[0] * s, q[1] + w[1] * s], [p[0] + w[0] * s, p[1] + w[1] * s]), ...arc(p, s, a0, a0 + Math.PI)];
  const steps = Array.from({ length: 11 }, (_, i) => { const k = -1 + (2 * i) / 10; const z = Math.sqrt(Math.max(0, 1 - k * k)); const n: V = [w[0] * k, -w[1] * k, z]; const l = 0.2 + 0.8 * Math.max(0, (n[0] * -0.5 + n[1] * 0.78 + n[2] * 0.62) / 1.115); return clamp(stuff.from + (stuff.to - stuff.from) * l, 1, 9); });
  return [{ name, d: path(o), fill: between([p[0] - w[0] * s, p[1] - w[1] * s], [p[0] + w[0] * s, p[1] + w[1] * s], stuff.ramp, steps) }];
}

/** The letter B is a blender: its jar on its foot. What turns in it is a sparkle. */
function blender(eye: Eye): Face[] {
  const faces: Face[] = []; const add = (...more: Face[]) => faces.push(...more);
  add(...body(eye, { name: 'foot', outline: foot(33, 24, 7), plane: ground(-20), deep: 2, stuff: DARK, taper: 0.97 }));
  // The foot of it widens downwards: from its shoulder to the ground.
  const shoulder = foot(25.5, 18.5, 5.6); add(...body(eye, { name: 'body', outline: shoulder, plane: ground(-3.4), deep: 17, stuff: STUFF, taper: 1.24, face: { ...STUFF, from: 3.4, to: 6.6 } }));
  const face = (y: number, x = 0): { at: V; right: V; down: V } => { const k = (-3.4 - y) / 17; const z = 9.25 * (1 + 0.24 * k) + 0.12; return { at: [x, y, z], right: [1, 0, 0], down: [0, -1, 0.13] }; };
  add(on(eye, 'dial seat', face(-12), circle(4.7), { fill: { tone: 'i2' } }), ...body(eye, { name: 'dial', outline: circle(3.7), plane: { ...face(-12), at: [0, -12, face(-12).at[2] + 1.7] }, deep: 1.7, stuff: PALE }), on(eye, 'dial line', { ...face(-12), at: [0, -12, face(-12).at[2] + 1.8] }, box(0.9, 2.6, 0.45).map((c) => c.map(([x, y]) => [x, y - 1.6] as P) as unknown as Curve), { fill: { tone: 'i3' } }));
  for (const x of [-8.6, 8.6]) add(on(eye, x < 0 ? 'light left' : 'light right', face(-12, x), circle(0.95), { fill: { tone: 'i8' } }));
  add(...body(eye, { name: 'collar', outline: foot(20.5, 14.6, 5), plane: ground(-1.2), deep: 2.3, stuff: DARK }));
  // The jar: its far wall, what is in it, its near wall, its rim.
  const FLOOR = -1; const RIM = 19; const low = foot(18.4, 13, 4.6); const wide = 1.24; const jar = (y: number) => 1 + ((wide - 1) * (y - FLOOR)) / (RIM - FLOOR);
  const ring = (y: number) => scale(low, jar(y)); const back = lay(eye, ground(RIM), ring(RIM)); add({ name: 'jar inside', d: path(back), fill: { tone: 'i7' }, glow: 0.55 });
  add(...body(eye, { name: 'jar back', outline: ring(RIM), plane: ground(RIM), deep: RIM - FLOOR, stuff: { ramp: 'i', from: 5, to: 8 }, taper: 1 / wide, bare: true, glow: 0.42 }));
  add(on(eye, 'blade', ground(FLOOR + 2.2), scale(sparkle(7.4, 1.3), 1, 0.8), { fill: { tone: 'i1' } }));
  const LEVEL = 9.6; add(...body(eye, { name: 'content', outline: ring(LEVEL), plane: ground(LEVEL), deep: LEVEL - FLOOR, stuff: { ramp: 'i', from: 3.4, to: 6.6 }, taper: 1 / jar(LEVEL), face: { ramp: 'i', from: 6, to: 7.4 }, glow: 0.66 }));
  const walls = body(eye, { name: 'jar', outline: ring(RIM), plane: ground(RIM), deep: RIM - FLOOR, stuff: { ramp: 'i', from: 5, to: 9, shine: 1 }, taper: 1 / wide, bare: true, glow: 0.26 }); add(...walls);
  // The spout at the upper left, as in the design: the corner that makes it a jar.
  const lip = eye; const [a, b, c, d] = [lip.put([-9.4, RIM + 0.1, 7.6]), lip.put([-16, RIM + 0.1, 5.4]), lip.put([-10.8, RIM + 0.1, 0.4]), lip.put([-9.8, RIM - 7, 5.6])];
  add({ name: 'spout side', d: path([line(a, b), line(b, d), line(d, a)]), fill: { tone: 'i7' }, glow: 0.9 }, { name: 'spout top', d: path([line(a, b), line(b, c), line(c, a)]), fill: { tone: 'i9' } });
  for (const [i, y] of [4, 8, 12].entries()) { const k = jar(y); add(on(eye, `measure ${i + 1}`, { at: [6.4 * k, y, 6.5 * k + 0.05], right: [1, 0, 0], down: [0, -1, 0] }, box(3.2, 0.75, 0.37), { fill: { tone: 'i9' }, glow: 0.9 })); }
  add(on(eye, 'glass light', { at: [-6.6, 9.4, 7.6], right: [1, 0, 0], down: [0.1, -1, -0.1] }, box(1.7, 12.5, 0.85), { fill: { tone: 'i9' }, glow: 0.6 }));
  add(...body(eye, { name: 'lid', outline: foot(24.4, 17.6, 6), plane: ground(RIM + 1.9), deep: 1.9, stuff: STUFF, face: { ...STUFF, from: 4, to: 7.4 } }), ...body(eye, { name: 'lid knob', outline: foot(9, 6.6, 3), plane: ground(RIM + 4.2), deep: 2.4, stuff: DARK, face: { ...STUFF, from: 3, to: 6 } }));
  return faces;
}

/** The letter U is a plug: two contacts that stand up out of its grip. */
function plug(eye: Eye): Face[] {
  const faces: Face[] = []; const add = (...more: Face[]) => faces.push(...more);
  add(...body(eye, { name: 'cord', outline: foot(6, 5, 2.4), plane: ground(-16.4), deep: 4.6, stuff: DARK }));
  add(...body(eye, { name: 'grip below', outline: foot(36, 17, 4), plane: ground(-14.6), deep: 1.8, stuff: DARK, taper: 0.93 }), ...body(eye, { name: 'handle', outline: foot(38, 18, 4), plane: ground(-4), deep: 10.8, stuff: STUFF, face: { ...STUFF, from: 4, to: 7 } }));
  const wall = front(9.06); for (let i = -2; i <= 2; i++) add(on(eye, `ridge ${i + 3}`, { ...wall, at: [i * 3 + 9.6, -9.4, 9.06] }, box(1.15, 5.6, 0.57), { fill: { tone: 'i3' }, glow: 0.75 }));
  add(on(eye, 'sign', { ...wall, at: [-10.4, -9.4, 9.06] }, sparkle(3.7, 1.3), { fill: { tone: 'i9' } }));
  // Two contacts in a shell of metal, with a seam of dark between them.
  add(...body(eye, { name: 'socket', outline: foot(30, 12.4, 1.6), plane: ground(-3.6), deep: 0.4, stuff: DARK }));
  const TOP = 19.4; const DEEP = TOP + 3.6; const one = (side: -1 | 1, name: string) => { const x = side * 6.9; const plane = { ...ground(TOP), at: at(x, TOP, 0) }; const o = foot(12.6, 10, 1.3); add(...body(eye, { name, outline: o, plane, deep: DEEP, stuff: METAL, face: PALE }));
    add(on(eye, `${name} mouth`, { ...plane, at: [x, TOP + 0.04, 0] }, foot(9.8, 7.2, 0.7), { fill: { tone: 'i2' } }), on(eye, `${name} tongue`, { ...plane, at: [x, TOP + 0.06, 1.7] }, foot(9.8, 3, 0.5), { fill: { tone: 'i8' } }));
    add(on(eye, `${name} window`, { ...front(5.04), at: [x, 8.6, 5.04] }, box(5.4, 6.4, 0.7), { fill: { tone: 'i2' } }), on(eye, `${name} spring`, { ...front(5.06), at: [x, 7.4, 5.06] }, box(3.4, 3.4, 0.6), { fill: { tone: 'i6' } })); };
  // The one that stands farther off is painted first.
  if (eye.depth([-1, 0, 0]) < eye.depth([1, 0, 0])) { one(-1, 'left end'); one(1, 'right end'); } else { one(1, 'right end'); one(-1, 'left end'); }
  return faces;
}

/** The letter D is a book, its spine on the left. */
function book(eye: Eye): Face[] {
  const faces: Face[] = []; const add = (...more: Face[]) => faces.push(...more); const cover: [number, number, number, number] = [2.6, 5.6, 5.6, 2.6]; const W = 32; const H = 40;
  add(...body(eye, { name: 'back cover', outline: box(W, H, cover), plane: front(-3.5), deep: 1.7, stuff: STUFF }));
  const leaves = move(box(W - 3.4, H - 3.6, [1, 4.4, 4.4, 1]), -0.3, 0); add(...body(eye, { name: 'pages', outline: leaves, plane: front(3.4), deep: 6.8, stuff: { ramp: 'i', from: 6.4, to: 9.2 } }));
  // The edges of the pages, along the side and the top one sees.
  for (let i = 1; i <= 4; i++) { const z = 3.4 - i * 1.36; add(on(eye, `page ${i}`, { at: [0, 0, z], right: [1, 0, 0], down: [0, -1, 0] }, edge(leaves), { line: { tone: 'i5', width: 0.28 * eye.zoom }, glow: 0.7 }, true)); }
  add(...ribbon(eye));
  add(...body(eye, { name: 'spine', outline: box(6.2, H, [2.6, 0.4, 0.4, 2.6]).map((c) => c.map(([x, y]) => [x - W / 2 + 3.1, y] as P) as unknown as Curve), plane: front(5.1), deep: 10.3, stuff: DARK }));
  add(...body(eye, { name: 'front cover', outline: box(W, H, cover), plane: front(5.2), deep: 1.8, stuff: STUFF, face: { ...STUFF, from: 3, to: 7.2 } }));
  const face = front(5.24); const seen = lay(eye, face, box(W, H, cover)); const b = bounds(seen); const own = faces[faces.length - 1]; own.fill = between([b[0], b[1]], [b[2], b[3]], 'i', [6.6, 5.9, 5.2, 4.6]);
  add(on(eye, 'binding line', face, [line([-W / 2 + 6.2, -H / 2 + 0.6], [-W / 2 + 6.2, H / 2 - 0.6])], { line: { tone: 'i3', width: 0.9 * eye.zoom } }, true), on(eye, 'binding light', face, [line([-W / 2 + 7.2, -H / 2 + 0.8], [-W / 2 + 7.2, H / 2 - 0.8])], { line: { tone: 'i7', width: 0.4 * eye.zoom }, glow: 0.8 }, true));
  add(on(eye, 'cover frame', face, move(box(W - 12.4, H - 7, 2.8), 3.1, 0), { line: { tone: 'i8', width: 0.55 * eye.zoom }, glow: 0.75 }), on(eye, 'cover sparkle', { ...front(5.26), at: [3.1, 1.6, 5.26] }, sparkle(7, 1.1), { fill: { tone: 'i9' } }), on(eye, 'cover title', { ...front(5.26), at: [3.1, -11.4, 5.26] }, box(9, 1.5, 0.75), { fill: { tone: 'i8' }, glow: 0.85 }));
  return faces;
}
/** The edge of a page that shows: along the top and down the right. */
const edge = (o: Outline): Curve[] => o.filter((c) => { const [x, y] = [(c[0][0] + c[3][0]) / 2, (c[0][1] + c[3][1]) / 2]; return y < -17 || x > 13; });
function ribbon(eye: Eye): Face[] { const x = 9.6; const p = (dx: number, y: number) => eye.put([x + dx, y, 1.2]); const o: Curve[] = [line(p(-1.5, -17), p(1.5, -17)), line(p(1.5, -17), p(1.5, -23.6)), line(p(1.5, -23.6), p(0, -21.9)), line(p(0, -21.9), p(-1.5, -23.6)), line(p(-1.5, -23.6), p(-1.5, -17))]; return [{ name: 'ribbon', d: path(o), fill: { tone: tone(eye, PALE, [0, 0.2, 1]) } }]; }

/** What stands out at rest: the line of the thing, and thinner what is inside it. */
export type Sketch = { line: string; inside: string; body: string };
export function sketch(thing: Thing): Sketch {
  const p = (...all: Outline[]) => all.map((o) => path(o)).join(''); const o = (d: Curve[]) => path(d, true); const flip = (y: number) => -y;
  const loft = (yTop: number, wTop: number, yLow: number, wLow: number, r: number): Outline => { const top = flip(yTop); const low = flip(yLow); const [a, b] = [wTop / 2, wLow / 2]; const s = (b - a) / (low - top); const x = (y: number) => a + (y - top) * s;
    return [line([-a + r, top], [a - r, top]), ...bend([a - r, top], [a, top], [x(top + r), top + r]), line([x(top + r), top + r], [x(low - r), low - r]), ...bend([x(low - r), low - r], [b, low], [b - r, low]), line([b - r, low], [-b + r, low]), ...bend([-b + r, low], [-b, low], [-x(low - r), low - r]), line([-x(low - r), low - r], [-x(top + r), top + r]), ...bend([-x(top + r), top + r], [-a, top], [-a + r, top])]; };
  switch (thing) {
    case 'sparkle': { const out = sparkle(21, 1.15); return { body: p(out), line: p(out), inside: p(scale(sparkle(21, 1.15), 0.42)) }; }
    case 'glass': { const c: P = [3.4, -3.6]; const frame = move(rotate(box(27, 27, 9.4), 32), ...c); return { body: p(frame), line: p(frame) + o([line([-5.4, 7.7], [-13.8, 18.4])]), inside: o([...arc([c[0], c[1]], 8.6, -2.75, -1.75)]) }; }
    case 'blender': { const base = loft(-2, 25.4, -20.4, 32, 3.6); const mouth = move(loft(20.4, 24, -2, 19.4, 2.4), 0, 0); const sides: Curve[] = [line([-9.7, 2], [-11.9, -17.9]), ...bend([-11.9, -17.9], [-12.2, -20.4], [-9.7, -20.4]), line([-9.7, -20.4], [9.7, -20.4]), ...bend([9.7, -20.4], [12.2, -20.4], [11.9, -17.9]), line([11.9, -17.9], [9.7, 2])]; const spout: Curve[] = [line([-11, -20.4], [-15.2, -20.4]), ...bend([-15.2, -20.4], [-17, -20.4], [-15.9, -19]), line([-15.9, -19], [-11.3, -12.9])]; return { body: p(mouth, base), line: p(base) + o(sides) + o(spout), inside: p(move(sparkle(5.4, 1.5), 0, -4.6), move(circle(3.6), 0, 11.6)) + o([line([-10.5, -11], [10.5, -11])]) }; }
    case 'plug': { const grip = move(box(39, 13.4, 3.8), 0, 10.7); const shell: Curve[] = [line([-14, 4], [-14, -16]), ...bend([-14, -16], [-14, -18.4], [-11.6, -18.4]), line([-11.6, -18.4], [11.6, -18.4]), ...bend([11.6, -18.4], [14, -18.4], [14, -16]), line([14, -16], [14, 4])]; return { body: p(move(box(28, 22.4, [2.4, 2.4, 0, 0]), 0, -7.2), grip), line: p(grip) + o(shell) + o([line([0, -18.4], [0, 4])]), inside: p(move(box(5.6, 6.6, 1.1), -7, -9), move(box(5.6, 6.6, 1.1), 7, -9), move(sparkle(3.8, 1.4), -10.6, 10.7)) + o([line([6, 8.2], [6, 13.2])]) + o([line([10, 8.2], [10, 13.2])]) + o([line([14, 8.2], [14, 13.2])]) }; }
    case 'book': { const cover = box(32, 40, [2.6, 5.6, 5.6, 2.6]); return { body: p(cover), line: p(cover) + o([line([-9.8, -20], [-9.8, 20])]), inside: p(move(sparkle(7, 1.1), 3.1, -2)) + o([line([-1.2, 11.4], [7.4, 11.4])]) }; }
  }
}
const bend = (a: P, corner: P, b: P): Curve[] => { const k = 0.5522847498; return [[a, [a[0] + (corner[0] - a[0]) * k, a[1] + (corner[1] - a[1]) * k], [b[0] + (corner[0] - b[0]) * k, b[1] + (corner[1] - b[1]) * k], b]]; };
