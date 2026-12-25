/** What the pages are drawn with: the brand's colours and its own drawings, and how they open, close and talk. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { paints } from '../../src/own/colour.ts';
import { flower, MIDDLE, PETAL, TALL } from '../../src/own/flower.ts';
import { DEEP, FRONT, land, LAYERS, WIDE } from '../../src/own/land.ts';
import { laid, LAID, Living, LONG } from '../../src/own/living.ts';
import { stands } from '../../src/own/meadow.ts';
import { pointer } from '../../src/own/pointer.ts';
import { PLANES } from '../../src/own/pressed.ts';
import { SIGNS } from '../../src/own/signs.ts';
import { GREEN, ring, tones } from '../../src/own/tones.ts';

/** Every end and handle of a path that is written with absolute commands. */
const points = (d) => {
  const out = []; let x = 0; let y = 0;
  for (const [, kind, rest] of d.matchAll(/([MLHVCAZ])([^MLHVCAZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (kind === 'H') for (const v of n) out.push([x = v, y]); else if (kind === 'V') for (const v of n) out.push([x, y = v]);
    else if (kind === 'A') for (let i = 0; i < n.length; i += 7) out.push([x = n[i + 5], y = n[i + 6]]);
    else for (let i = 0; i < n.length; i += 2) out.push([x = n[i], y = n[i + 1]]);
  }
  return out;
};
const bounds = (some) => { const all = some.flatMap(points); const [x, y] = [all.map((p) => p[0]), all.map((p) => p[1])]; return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) }; };
const named = (shapes, name) => shapes.filter((shape) => shape.name === name);
const people = (count, here = true) => Array.from({ length: count }, (_, i) => ({ id: `somebody ${i}`, here }));

test('the green and the purple of the brand stand on one ring, across from each other', () => {
  const own = tones(GREEN, 'light');
  assert.deepEqual([own.m6, own.m4, own.s6, own.s4], ['#98ae89', '#606953', '#9d89ae', '#585369']);
  assert.equal(ring(GREEN), '#98ae89'); assert.equal(ring(272), '#9d89ae');
});

test('every colour of the ring is as light and as strong as the green', () => {
  const read = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)]; const l = (high + low) / 2; return [(high - low) / (1 - Math.abs(2 * l - 1)), l]; };
  const [strength, light] = read(ring(GREEN));
  for (let hue = 0; hue < 360; hue += 12) { const [s, l] = read(ring(hue)); assert.ok(Math.abs(s - strength) < 0.02 && Math.abs(l - light) < 0.01, `${hue}`); assert.ok(Object.values(tones(hue, 'colored')).every((value) => /^#[0-9a-f]{6}$/.test(value))); }
});

test('the garden has the colours of the brand page, and is white on the coloured ground', () => {
  const own = paints(GREEN, 'light'); assert.equal(own.grass, '#98ae89'); assert.equal(own.soil, '#aea889');
  const on = paints(GREEN, 'colored'); assert.notEqual(on.grass, ring(GREEN)); const light = (hex) => [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0) / 3; assert.ok(light(on.grass) > 240 && light(on.leaf) > light(ring(GREEN)) + 25);
});

test('an open flower seen from the front is the drawing', () => {
  const size = 1000; const shapes = flower({ x: 0, y: TALL * size, size }); const petals = named(shapes, 'petal'); assert.equal(petals.length, 4);
  // Four petals of one length, and every point of their outline where the drawing has it.
  const drawn = PETAL.flatMap(([along, out]) => [[along, out], [along, -out]]); const four = [([x, y]) => [x, y], ([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [y, -x]];
  const all = petals.flatMap((petal) => points(petal.d)); for (const turn of four) for (const point of drawn) { const [x, y] = turn(point).map((v) => v * size); assert.ok(all.some(([a, b]) => Math.hypot(a - x, b - y) < 0.6), `${x.toFixed(0)} ${y.toFixed(0)} is not on a petal`); }
  const heart = bounds(named(shapes, 'heart').map((one) => one.d)); assert.ok(Math.abs(heart.right - heart.left - 0.6632 * size) < 2 && Math.abs(heart.bottom - heart.top - 0.6632 * size) < 2); assert.equal(MIDDLE.length % 4, 1);
});

test('a flower comes up on its stem, then its middle is there, and only then its petals open', () => {
  const at = (grown) => { const shapes = flower({ x: 0, y: 0, size: 100, grown }); const wide = (name) => { const some = named(shapes, name); if (!some.length) return 0; const { left, right } = bounds(some.map((one) => one.d)); return right - left; }; return { stem: named(shapes, 'stem').length, heart: wide('heart'), petals: wide('petal') }; };
  assert.deepEqual(flower({ x: 0, y: 0, size: 100, grown: 0 }), []);
  assert.deepEqual([at(0.3).stem, at(0.3).heart, at(0.3).petals], [1, 0, 0], 'a stem alone');
  const bud = at(0.45); assert.ok(bud.heart > 20 && bud.petals === 0, 'its middle, and no petal yet');
  // From there on it only gets wider, all four together.
  let before = 0; for (let grown = 0.55; grown <= 1.001; grown += 0.05) { const { petals } = at(grown); assert.ok(petals >= before, `${grown.toFixed(2)}: ${petals} after ${before}`); before = petals; assert.equal(named(flower({ x: 0, y: 0, size: 100, grown }), 'petal').length, 4); } assert.ok(before > 199);
});

test('whoever goes keeps their plant: the flower closes into itself and stands where it stood, as large as it was', () => {
  for (const count of [1, 2, 3, 4, 9]) {
    const garden = new Living(); garden.set(people(count), 0, true); const open = garden.beings(10_000, { talks: false }); garden.set(people(count, false), 10_000, true); const closed = garden.beings(10_000 + LONG.open + 1000, { talks: false }); assert.equal(closed.length, count);
    open.forEach((one, i) => { const two = closed[i]; assert.deepEqual([two.x, two.y, two.size, two.tall, two.grown], [one.x, one.y, one.size, one.tall, 1]); assert.equal(two.open, 0); });
  }
  const wide = (open) => { const { left, right } = bounds(named(flower({ x: 0, y: 0, size: 100, open }), 'petal').map((one) => one.d)); return right - left; }; assert.ok(wide(0) < wide(1) * 0.55, 'closed it is a bud');
});

test('one flower stands in the middle, two side by side, three as a triangle, four as in the drawing', () => {
  const mid = WIDE / 2; assert.deepEqual(stands(0), []); assert.equal(stands(1)[0].x, mid);
  const [a, b] = stands(2); assert.equal(a.y, b.y); assert.equal(a.x + b.x, WIDE); assert.notEqual(a.x, b.x);
  const three = stands(3); assert.equal(three[0].x, mid); assert.equal(three[1].y, three[2].y); assert.equal(three[1].x + three[2].x, WIDE); assert.ok(three[0].y < three[1].y);
  assert.deepEqual(stands(4).map(({ x, y, size }) => [x, y, size]), [[mid, 379, 259.6], [646, 606, 259.6], [1390, 606, 259.6], [mid, 887, 259.6]]);
});

test('many flowers look different ways, stand on the grass, and none is too small to be seen', () => {
  for (const count of [5, 6, 9, 14, 24, 60]) {
    const all = stands(count); assert.equal(all.length, count); assert.ok(all.some(({ side }) => side < -12) && all.some(({ side }) => side > 12), `${count} all look one way`); assert.ok(new Set(all.map(({ side }) => Math.round(side))).size > count / 2);
    for (const one of all) { assert.ok(one.size >= 72, `${count}: ${one.size}`); assert.ok(one.x > 0 && one.x < WIDE && one.y > 0 && one.y < FRONT, `${count}: ${one.x} ${one.y}`); }
    assert.deepEqual(stands(count), all, 'the same garden is the same picture');
  }
});

test('two who talk turn to each other, and one speaks at a time', () => {
  const garden = new Living(); garden.set(people(2), 0, true); let met = 0; let both = 0;
  for (let now = 0; now < 30_000; now += 40) {
    const [one, two] = garden.beings(now); if (one.side > 30 && two.side < -30) { met += 1; if (one.open < 0.9 && two.open < 0.9) both += 1; }
  }
  assert.ok(met > 60, `they stood face to face in ${met} pictures`); assert.ok(both < met * 0.1, `both spoke in ${both} of ${met}`);
  // Alone, nobody talks; and in a call the petals follow the voices.
  const alone = new Living(); alone.set(people(1), 0, true); for (let now = 0; now < 20_000; now += 200) assert.ok(Math.abs(alone.beings(now)[0].side) < 3);
  const call = new Living(); call.set(people(2), 0, true); const [quiet, loud] = call.beings(9000, { voices: [0, 1] }); assert.ok(quiet.open > 0.99 && loud.open < 0.8);
});

test('the garden is its three layers, laid on one another from below', () => {
  assert.deepEqual(LAYERS.map((layer) => layer.key), ['stone', 'soil', 'grass']); const names = (time) => land(laid(time)).map((shape) => shape.name).filter((name) => !name.includes(' '));
  assert.deepEqual(names(0), []); assert.deepEqual(names(100), ['stone']); assert.deepEqual(names(300), ['stone', 'soil']); assert.deepEqual(names(LAID), ['stone', 'soil', 'grass']);
  // Where they lie nothing is seen between them, and lifted off one another each is whole.
  assert.ok(LAYERS[0].down > LAYERS[1].down && LAYERS[1].down > LAYERS[2].down && LAYERS[0].down < 200); assert.ok(DEEP < 1700); assert.equal(land({}, 1).length, 9);
});

test('a pressed button is the same drawing in its planes, and nothing is added to it', () => {
  for (const [name, planes] of Object.entries(PLANES)) {
    const { body = [], line = [] } = SIGNS[name]; assert.ok(planes.length >= 5, name); assert.ok(new Set(planes.map((plane) => plane.tone)).size > 1, `${name} has one tone only`);
    // Every plane is cut to a part the drawing has at rest, and every part has one.
    for (const { part } of planes) assert.ok(part >= 0 && part < body.length, `${name}: a plane on part ${part} of ${body.length}`);
    for (let part = 0; part < body.length; part++) assert.ok(planes.some((plane) => plane.part === part), `${name}: part ${part} is left empty`);
    for (const d of [...body, ...line]) assert.match(d, /^M/, name);
  }
});

test('a closed eye is the open one without its upper half', () => {
  const [open, shut] = [bounds([SIGNS.eye.full]), bounds([SIGNS.shut.full])]; for (const side of ['left', 'right']) assert.ok(Math.abs(open[side] - shut[side]) < 0.8, side); assert.equal(open.bottom, shut.bottom); assert.ok(shut.top > (open.top + open.bottom) / 2 - 4);
});

test('the point of the pointer is the tip of the sign for a word', () => {
  const tail = points(SIGNS.word.full).reduce((best, point) => (point[1] - point[0] > best[1] - best[0] ? point : best));
  for (const kind of ['point', 'press']) { const { svg, x, y } = pointer(kind, '#000000', '#ffffff', '#98ae89'); const side = Number(/width="(\d+)"/.exec(svg)?.[1]); assert.ok(svg.includes(SIGNS.word.full)); assert.ok(Math.hypot(x - (tail[0] / 100) * side, y - (tail[1] / 100) * side) < 2, `${kind}: ${x} ${y}, and the tail ends at ${tail}`); }
  const text = pointer('text', '#000000', '#ffffff', '#98ae89'); const { left, right, top, bottom } = bounds([/d="([^"]+)"/.exec(text.svg)[1]]); assert.ok(Math.abs((left + right) / 2 - text.x) < 0.5 && Math.abs((top + bottom) / 2 - text.y) < 0.5);
});
