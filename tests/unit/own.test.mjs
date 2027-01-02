/**
 * Somebody of one's own: what they are made of is a few numbers, and out of
 * those every device makes the same. What comes from somebody else is read and
 * not believed, and with limbs of any size they stand, walk and give a hand as
 * the four do.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { readPlays, saysPlays } from '../../src/garden/plays.ts';
import { darker, dyed, hexOf, inkOf, labOf, LINE, rgbOf } from '../../src/soon/dye.ts';
import { FACES } from '../../src/soon/face.ts';
import { read } from '../../src/soon/figure.ts';
import { RUN, WALK, Walker } from '../../src/soon/gait.ts';
import { drape, Falling, Hair, pulled, stripOf } from '../../src/soon/hair.ts';
import { outlineOf } from '../../src/soon/hollow.ts';
import { BONE, LEG } from '../../src/soon/limb.ts';
import { built, faceOf, hairOf, headOf, LONG, mannerOf, THICK } from '../../src/soon/made.ts';
import { put } from '../../src/soon/math.ts';
import { BLANK, isBlank, LETTERS, LONGEST, MOST, nameFrom, readRecipe, written } from '../../src/soon/recipe.ts';
import { shadeIn, shadeOf } from '../../src/soon/shades.ts';
import { seenOf, Stand } from '../../src/soon/stand.ts';

const root = fileURLToPath(new URL('../../', import.meta.url)); const shapes = new Map();
const shapeOf = (name) => { if (!shapes.has(name)) { const raw = gunzipSync(readFileSync(`${root}src/soon/figures/${name}.gz`)); shapes.set(name, read(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))); } return shapes.get(name); };
const lubo = shapeOf('lubo'); const head = headOf(lubo); const SIZES = [0, 1, 2];
const row = (z, side, front, long, n = 9) => Array.from({ length: n }, (_, i) => [Math.round(-62 + (124 * i) / (n - 1)), z, side, front, long]);
const one = (more = {}) => ({ ...BLANK, name: 'Ayaz', hair: [...row(12, 0, 70, 50), ...row(-12, 0, -90, 160)], inks: { hair: '#5a2a82', cover: '#f6d9ff', lid: '#3aa37c', limb: '#101010' }, eye: 2, thick: 2, long: 0, ...more });
/** How many pieces a skin is made of that do not hang together. */
const pieces = ({ v, order }) => { const of = Int32Array.from({ length: v }, (_, i) => i); const root_ = (i) => { let a = i; while (of[a] !== a) { of[a] = of[of[a]]; a = of[a]; } return a; }; const used = new Set(); for (let t = 0; t < order.length; t += 3) { for (let k = 0; k < 3; k++) used.add(order[t + k]); of[root_(order[t])] = root_(order[t + 1]); of[root_(order[t + 2])] = root_(order[t + 1]); } return new Set([...used].map(root_)).size; };

test('what somebody made comes back as it was, and is as small as the chain has room for', () => {
  const full = one({ hair: Array.from({ length: MOST }, (_, i) => [-68 + (i % 69) * 2, -21, -260, -260, LONGEST]), name: '\u011e'.repeat(LETTERS) }); for (const recipe of [one(), full, BLANK]) assert.deepEqual(readRecipe(JSON.parse(JSON.stringify(written(recipe)))), recipe);
  assert.ok(Buffer.byteLength(JSON.stringify(written(full))) < 6 * 1024, 'the app and the chain take six thousand bytes'); assert.ok(isBlank(BLANK) && !isBlank(one()) && !isBlank({ ...BLANK, eye: 1 }));
});

test('a character of somebody else is read within its bounds', () => {
  const good = written(one()); const no = (more, why) => assert.equal(readRecipe({ ...good, ...more }), null, why); for (const nothing of [null, undefined, 7, 'x', [], {}]) assert.equal(readRecipe(nothing), null);
  no({ v: 2 }, 'of a later version nothing is guessed'); no({ name: 7 }, 'a name is text'); no({ hair: good.hair.slice(1) }, 'a strip is whole'); no({ hair: Array(5 * (MOST + 1)).fill(10) }, 'and there is an end to them'); no({ eye: 4 }, 'there are four eyes'); no({ limbs: [1, 3] }, 'and three sizes'); no({ limbs: [1] }); no({ inks: good.inks.slice(1) }); no({ inks: [...good.inks.slice(1), 'red'] }, 'a colour is a number'); no({ inks: [...good.inks.slice(1), '#12345g'] }); no({ inks: [...good.inks.slice(1), 'url(x)'] });
  for (const [at, value] of [[0, -69], [0, 71], [1, 22], [2, 261], [3, -261], [4, 8], [4, 261], [0, 1.5], [0, '3'], [4, null], [4, Infinity]]) { const hair = [...good.hair]; hair[at] = value; no({ hair }, `${at}: ${value}`); }
  // What it says besides is not taken along.
  assert.deepEqual(Object.keys(readRecipe({ ...good, more: 1, __proto__: { x: 1 } })).sort(), ['eye', 'hair', 'inks', 'limb', 'long', 'name', 'thick'].filter((key) => key !== 'limb'));
  assert.equal(nameFrom('  Ay\u0000az\n\u202e  the   first '), 'Ayaz the first'); assert.equal([...nameFrom('\u015f'.repeat(90))].length, LETTERS); assert.equal(nameFrom('\u200b\u2028'), '');
});

test('hair lies on the side it was let go on, and the longer it is the further down', () => {
  const end = (strip) => { const { at, n } = drape(strip, head); return [...at.subarray((n - 1) * 3)]; }; const [front, back, left, right, up] = [[0, 12, 0, 80, 120], [0, -12, 0, -80, 120], [-60, 0, -90, 0, 120], [62, 0, 90, 0, 120], [0, 12, 0, 0, 120]].map(end);
  assert.ok(front[2] > head.front && back[2] < -head.front, 'before the book and behind it'); assert.ok(left[0] < head.x[0] && right[0] > head.x[1], 'and beside it'); assert.ok(up[1] < head.top - 4, 'what was let go upwards falls as well');
  let last = Infinity; for (const long of [30, 60, 120, 200, 260]) { const [, y] = end([0, 12, 0, 80, long]); assert.ok(y < last, `${long}`); last = y; } assert.ok(last > -24, 'and never to the floor');
  for (const strip of [...one().hair, [-68, 21, 260, -260, 260], [70, -21, -260, 260, 60]]) { const { at, n } = drape(strip, head); for (let i = 5; i < n; i++) { const [x, y, z] = at.subarray(i * 3, i * 3 + 3); assert.ok(!(y < head.top && y > head.low && x > head.x[0] && x < head.x[1] && Math.abs(z) < head.front), `${strip}: ${i} is not in the book`); } }
});

test('strips beside each other are one soft whole, and every device makes the same of them', () => {
  const made = hairOf(one(), head); const again = hairOf(one(), head, new Hair(head)); for (const key of ['place', 'normal', 'tone', 'order']) assert.deepEqual(made[key], again[key], key); assert.equal(pieces(made), 1, 'a whole head of hair'); assert.equal(pieces(hairOf(one({ hair: [[-60, 12, 0, 80, 90], [60, 12, 0, 80, 90]] }), head)), 2, 'two that are far apart are two');
  assert.equal(hairOf(one({ hair: [] }), head), null); assert.ok(made.v < 65000 && made.i % 3 === 0 && made.order.every((i) => i < made.v)); // Every side of it looks outwards, so that the line round it can be drawn.
  let out = 0; const { place, order, normal } = made; for (let t = 0; t < order.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => place.subarray(order[t + k] * 3, order[t + k] * 3 + 3)); const [u, v] = [b, c].map((p) => p.map((x, i) => x - a[i])); const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const m = normal.subarray(order[t] * 3, order[t] * 3 + 3); if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0) out += 1; } assert.ok(out / (order.length / 3) > 0.97, `${out} of ${order.length / 3}`);
});

test('a strip in a hand ends where the hand is, goes as far as it is pulled, and is a page again when it is pushed back', () => {
  for (const to of [[2, 30, -4], [22, 12, 1], [0, 2, 9], [-9, -6, 8]]) { const { lock, long } = pulled(0, 2.1, to, [0, 0, 0], head); const end = lock.at.subarray((lock.n - 1) * 3); assert.ok(Math.hypot(...to.map((v, i) => v - end[i])) < 0.9 || to[1] < head.top, `${to}: ${[...end]}`); assert.ok(long > Math.hypot(to[0], to[1] - head.top, to[2] - 2.1) * 0.95); const skin = new Hair(head).skin([lock]); assert.ok(skin.top > Math.min(to[1], head.top) - 0.5 && skin.place.every(Number.isFinite), 'it is seen out there as well'); }
  const near = pulled(0, 2.1, [0.1, head.top + 0.5, 2.1], [0, 0, 0], head).long; const far = pulled(0, 2.1, [0.1, head.top + 9, 2.1], [0, 0, 0], head).long; assert.ok(near < 1.2 && far > 8.5); assert.equal(stripOf(0, 2.1, [0, head.top, 2.1], 0.4), null); assert.deepEqual(stripOf(-99, 9, [0, 10, 99], 99), [-68, 21, 260, 260, LONGEST]);
});

test('what was let go falls over to its side and not through the book, is as long as it is all the while, and comes to lie where it lies for everybody', () => {
  for (const [x, z, to] of [[0, 1.3, [0.5, 24, -7]], [3, -1.3, [3, 20, -14]], [6, 0, [20, 16, -2]], [-3, 2.1, [-3, 0, 7]], [1, 2.1, [1, 18, 3]]]) for (const hand of [[0, 0, 0], [90, 60, -90]]) {
    const { lock, long } = pulled(x, z, to, [0, 0, 0], head); const end = drape(stripOf(x, z, to, long), head); const falls = new Falling(lock, end, head, hand); const size = ({ at, n }) => { let sum = 0; for (let i = 1; i < n; i++) sum += Math.hypot(at[i * 3] - at[i * 3 - 3], at[i * 3 + 1] - at[i * 3 - 2], at[i * 3 + 2] - at[i * 3 - 1]); return sum; }; const own = size(end); let t = 0; let last = [...falls.lock.at]; let there = false;
    while (!there && t < 4) { there = falls.step(1 / 60); t += 1 / 60; assert.ok(Math.abs(size(falls.lock) - own) < own * 0.24 + 0.4, `${to}: ${size(falls.lock)} of ${own} at ${t}`); const now = [...falls.lock.at]; for (let i = 0; i < now.length; i++) assert.ok(Math.abs(now[i] - last[i]) < 4.5, 'nothing leaps'); last = now; }
    assert.ok(there && t > 0.3 && t < 3.2, `${to}: ${t}`); const off = Math.max(...end.at.map((v, i) => Math.abs(v - falls.lock.at[i]))); assert.ok(off < 0.35, `${to}: ${off} beside where it lies`);
  }
});

test('limbs are as thin, wide, short and long as those of the four are, and no further', () => {
  const wide = (shape) => { let sum = 0; let n = 0; const { half, mid } = shape.head; for (let i = 0; i < shape.head.v; i++) { const b = shape.bone[i * 4 + 1]; if (shape.bone[i * 4 + 3] !== 0 || b < BONE.legL + 2 || b > BONE.legL + LEG - 3) continue; const u = shape.bone[i * 4 + 2] / 255; const k = b - BONE.legL; const c = [0, 1, 2].map((a) => shape.head.lines.legL.at[k][a] + shape.head.lines.legL.parts[k][a] * u); sum += Math.hypot(...[0, 2].map((a) => (shape.place[i * 3 + a] / 32767) * half + mid[a] - c[a])); n += 1; } return sum / n; };
  const thin = wide(built(lubo, 0, 1)); for (const thick of SIZES) assert.ok(Math.abs(wide(built(lubo, thick, 1)) / thin - THICK[thick]) < 0.09, `${thick}: ${wide(built(lubo, thick, 1)) / thin}`); const all = ['bordo', 'green', 'white'].map((name) => wide(shapeOf(name))); const most = wide(built(lubo, 2, 1)); assert.ok(most < Math.max(...all) * 1.16, `${most} beside ${all}`);
  const long = (shape) => shape.head.lines.legL.long; for (const size of SIZES) assert.ok(Math.abs(long(built(lubo, 1, size)) / long(lubo) - LONG[size]) < 0.02); const legs = ['lubo', 'bordo', 'green', 'white'].map((name) => long(shapeOf(name))); assert.ok(long(built(lubo, 1, 0)) > Math.min(...legs) * 0.94 && long(built(lubo, 1, 2)) < Math.max(...legs) * 1.06, `${legs}`);
});

test('with limbs of every size their feet are flat on the floor, standing and walking, and stay where they stand', () => {
  for (const thick of SIZES) for (const long of SIZES) {
    const recipe = one({ thick, long }); const shape = built(lubo, thick, long); const { half, mid, v, sole } = shape.head; const lows = { L: Infinity, R: Infinity }; for (let i = 0; i < v; i++) { const b = shape.bone[i * 4 + 1]; const side = b === BONE.footL || b === BONE.toeL ? 'L' : b === BONE.footR || b === BONE.toeR ? 'R' : null; if (side) lows[side] = Math.min(lows[side], (shape.place[i * 3 + 1] / 32767) * half + mid[1]); } for (const side of ['L', 'R']) assert.ok(Math.abs(lows[side] - sole) < 0.3, `${thick} ${long} ${side}: ${lows[side]} over ${sole}`);
    for (const speed of [0, WALK, RUN]) { const walker = new Walker(shape.head, mannerOf(recipe, null), 5, faceOf(recipe.eye)); const was = [null, null]; for (let i = 0; i < 240; i++) { walker.step(1 / 60, { x: 0, z: speed }); if (i < 70) continue; walker.feet.forEach((foot, k) => { const b = BONE[`foot${foot.side}`]; const at = put(walker.bones.subarray(b * 12, b * 12 + 12), walker.build.joints[`ball${foot.side}`]); const ground = walker.build.joints[`ball${foot.side}`][1]; assert.ok(at[1] - ground > -0.14, `${thick} ${long} at ${speed} goes through the floor`); if (!foot.down) { was[k] = null; return; } const z = walker.z + at[2]; was[k] ??= z; assert.ok(Math.abs(z - was[k]) < 0.5, `${thick} ${long} slides at ${speed}`); }); } }
  }
});

test('whoever has no hair is as light as Lubo, and hair holds the pages together', () => {
  const bare = mannerOf(one(), null); const held = mannerOf(one(), hairOf(one(), head)); const opens = (manner) => { const walker = new Walker(built(lubo, 1, 1).head, manner, 5, faceOf(0)); let most = 0; for (let i = 0; i < 200; i++) { walker.step(1 / 60, { x: 0, z: RUN, leap: i % 80 === 3, held: true }); most = Math.max(most, Math.abs(walker.opens[1])); } return most; }; assert.ok(opens(bare) > 0.15 && opens(held) < 0.05, `${opens(bare)} and ${opens(held)}`);
});

test('the eyes of any of the four look out of the same face, and the mouth under them is Lubo\'s', () => {
  for (const eye of [0, 1, 2, 3]) { const face = faceOf(eye); assert.equal(face.mouth, FACES.lubo.mouth); for (const k of [0, 1]) { assert.deepEqual(face.eyes[k].box.slice(0, 2), FACES.lubo.eyes[k].box.slice(0, 2)); const line = outlineOf(face, k); assert.ok(line.length > 30 && line.every(([x, y]) => Math.hypot(x, y) > 0.3 && Math.hypot(x, y) < 3.4)); } }
});

test('every colour can be had, white and black as well, and the line round it is darker by the same part', () => {
  for (const ink of ['#ffffff', '#000000', '#ff0000', '#8a44b5', '#0a9396', '#808080']) { assert.equal(inkOf(hexOf(ink)), ink); const [hue, strong, light] = shadeOf(hexOf(ink)); const back = shadeIn(hue, strong, light); assert.ok(back.every((v, i) => Math.abs(v - hexOf(ink)[i]) < 1.01), `${ink}: ${back}`); assert.ok(rgbOf(labOf(hexOf(ink))).every((v, i) => Math.abs(v - hexOf(ink)[i]) < 1)); }
  assert.deepEqual(shadeIn(200, 0, 1).map(Math.round), [255, 255, 255]); assert.deepEqual(shadeIn(200, 1, 0).map(Math.round), [0, 0, 0]); assert.equal(shadeOf([255, 255, 255], 200)[0], 200, 'what has no colour keeps the one it had'); for (const ink of ['#ffffff', '#8a44b5', '#f2b8c6']) { const lab = labOf(hexOf(ink)); assert.ok(Math.abs(darker(lab, LINE)[0] / lab[0] - LINE) < 0.02); } const white = labOf([255, 255, 255]); assert.ok(rgbOf(dyed(labOf([250, 190, 60]), labOf([250, 190, 60]), white)).every((v) => v > 253), 'what is painted white is white');
});

test('one looks at them from where the world was seen from, whatever is under a hand stays there, and it goes back to where it came from', () => {
  const aspect = 1.6; const look = (eye, yaw, pitch, fov = 0.9) => seenOf({ view: new Float32Array(16), eye, across: [0, 0, 0], upward: [0, 0, 0], ahead: [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], pixel: 0, fov }); const on = (seen, [x, y, z]) => { const v = seen.view; const w = v[3] * x + v[7] * y + v[11] * z + v[15]; return [(v[0] * x + v[4] * y + v[8] * z + v[12]) / w, (v[1] * x + v[5] * y + v[9] * z + v[13]) / w]; };
  const home = look([0, 50, -150], 0, -0.03); const stand = new Stand(home); const all = { at: [0, 26, 0], a: 0, b: 0, high: 70, yaw: 0, pitch: -0.04 }; const free = () => 1; let seen = stand.step(1 / 60, all, aspect, false, free); assert.ok(Math.hypot(...seen.eye.map((v, i) => v - home.eye[i])) < 4, 'without a cut'); for (let i = 0; i < 120; i++) { const next = stand.step(1 / 60, all, aspect, false, free); assert.ok(Math.hypot(...next.eye.map((v, k) => v - seen.eye[k])) < 9); seen = next; } assert.ok(on(seen, all.at).every((v) => Math.abs(v) < 0.01) && stand.calm);
  // Nearer to the head, with what the hand touched where it is.
  const hand = [5, 52, 0]; const was = on(seen, hand); stand.holds(hand); const near = { at: [0, 52, 0], a: 0, b: 0.1, high: 36, yaw: 0, pitch: -0.54 }; for (let i = 0; i < 150; i++) seen = stand.step(1 / 60, near, aspect, false, free); const now = on(seen, hand); assert.ok(Math.abs(now[0] - was[0]) < 0.12 && Math.abs(now[1] - was[1]) < 0.36, `${was} ${now}`); assert.ok(Math.abs(seen.pitch + 0.54) < 0.01 && seen.eye[1] > 60); for (let i = 0; i < 160 && !stand.near(home); i++) seen = stand.goes(1 / 60, home, aspect); assert.ok(Math.hypot(...seen.eye.map((v, i) => v - home.eye[i])) < 1.5, `${seen.eye}`);
});

test('whoever wants to make somebody and is not connected comes back to just that', () => { assert.equal(saysPlays({ layer: 'garden', make: true }), 'budlum-com-plays-make'); assert.deepEqual(readPlays('budlum-com-plays-make'), { layer: 'garden', make: true }); assert.equal(readPlays('budlum-com-plays-make-x1y1')?.make ?? true, true); });
