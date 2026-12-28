import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { ACTS, DEEDS, HOLDS, LEANS, LETS_GO, Mood } from '../../src/soon/acts.ts';
import { aim, bent, petalsOf, Rig, SHUT } from '../../src/soon/blossom.ts';
import { body as coinOf, reach, WIDE } from '../../src/soon/coin.ts';
import { Cubes } from '../../src/soon/cubes.ts';
import { Face, FACES, MIENS, PARTS } from '../../src/soon/face.ts';
import { marked, plan, read } from '../../src/soon/figure.ts';
import { BONE, BONES, DASH, HEAVEN, MANNERS, RUN, STRAIGHT, Streak, WALK, Walker } from '../../src/soon/gait.ts';
import { Keys } from '../../src/soon/keys.ts';
import { Stir } from '../../src/soon/light.ts';
import { degreesOf, FIRST, floorOf, following, GROUNDS, hueAt, inkOf, kindsOf, lookOf, petals, RING, skyOf, STEP } from '../../src/soon/look.ts';
import { chance, put, RAD } from '../../src/soon/math.ts';
import { Meadow, tintsOfBed } from '../../src/soon/meadow.ts';
import { away, BED, bedOf, CELL, middle, PERIOD, PLACES, placed, REST, SPAN, sparkle, TIP, turned } from '../../src/soon/plan.ts';
import { HEART, LEAF, PETAL } from '../../src/soon/shapes.ts';
import { MOON } from '../../src/soon/sky.ts';
import { coinsOf, read as heard, shortOf, write as said } from '../../src/soon/state.ts';
import { Spring, Track } from '../../src/soon/time.ts';
import { Town } from '../../src/soon/towers.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const NAMES = ['lubo', 'bordo', 'green', 'white'];
const shapes = new Map();
const shapeOf = (name) => { if (!shapes.has(name)) { const raw = gunzipSync(readFileSync(`${root}src/soon/figures/${name}.gz`)); shapes.set(name, read(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))); } return shapes.get(name); };
const walkerOf = (name) => new Walker(shapeOf(name).head, MANNERS[name], 5, FACES[name]);
const bone = (walker, name) => walker.bones.subarray(BONE[name] * 12, BONE[name] * 12 + 12);
const world = (walker, p) => { const [c, s] = [Math.cos(walker.yaw), Math.sin(walker.yaw)]; return [walker.x + p[0] * c + p[2] * s, walker.y + p[1], walker.z - p[0] * s + p[2] * c]; };
const go = (walker, seconds, want, each) => { for (let i = 0; i < seconds * 60; i++) { walker.step(1 / 60, typeof want === 'function' ? want(i / 60) : want); each?.(i / 60); } };

test('each of the four is whole: every point has a bone, a place on its picture and a face it belongs to', () => {
  for (const name of NAMES) {
    const { head, place, on, bone: bones, ink, order } = shapeOf(name); assert.equal(place.length, head.v * 3); assert.equal(on.length, head.v * 2); assert.equal(ink.length, head.v * 4); assert.equal(order.length, head.i); assert.equal(head.i % 3, 0);
    assert.equal(Math.max(...order.reduce((most, i) => { most[0] = Math.max(most[0], i); return most; }, [0])), head.v - 1, name); const kinds = new Set(); for (let i = 0; i < head.v; i++) { assert.ok(bones[i * 4] < BONES && bones[i * 4 + 1] < BONES); kinds.add(bones[i * 4 + 3]); }
    assert.ok([0, 1, 2, 4].every((kind) => kinds.has(kind)), `${name}: limbs, book, layer and pages`); for (const file of [`${name}.webp`, `${name}-small.webp`]) assert.ok(existsSync(`${root}src/soon/figures/${file}`));
  }
});

test('a foot that stands on the floor stays where it is, however fast somebody goes', () => {
  for (const name of NAMES) for (const speed of [14, WALK, RUN, DASH]) {
    const walker = walkerOf(name); const was = [null, null];
    go(walker, 5, { x: 0, z: speed }, (t) => walker.feet.forEach((foot, i) => { const at = world(walker, put(bone(walker, `foot${foot.side}`), walker.build.joints[`ball${foot.side}`])); if (t > 1 && foot.down) { was[i] ??= at; assert.ok(Math.hypot(at[0] - was[i][0], at[2] - was[i][2]) < 0.45, `${name} slides at ${speed}`); } else was[i] = null; if (t > 1) assert.ok(at[1] - walker.build.joints[`ball${foot.side}`][1] > -0.12, `${name} goes through the floor`); }));
    assert.ok(Math.abs(walker.speed - speed) < 0.5); assert.ok(walker.z > speed * 4);
  }
});

test('knees are soft: they bend a little, and a little more in a run', () => {
  const angle = (a, b) => Math.acos(Math.min(1, a.reduce((sum, v, i) => sum + v * b[i], 0) / Math.hypot(...a) / Math.hypot(...b))); const way = (a, b) => b.map((v, i) => v - a[i]);
  for (const name of NAMES) for (const [speed, most] of [[WALK, 27], [RUN, 44], [DASH, 44]]) {
    const walker = walkerOf(name); const { joints } = walker.build; go(walker, 4, { x: 0, z: speed }, () => { for (const side of ['L', 'R']) { const [upper, lower] = [bone(walker, `hip${side}`), bone(walker, `knee${side}`)]; const now = angle(way(put(upper, joints[`hip${side}`]), put(upper, joints[`knee${side}`])), way(put(lower, joints[`knee${side}`]), put(lower, joints[`ankle${side}`]))); const drawn = angle(way(joints[`hip${side}`], joints[`knee${side}`]), way(joints[`knee${side}`], joints[`ankle${side}`])); assert.ok((now - drawn) / RAD < most, `${name}: ${((now - drawn) / RAD).toFixed(1)} at ${speed}`); } });
  }
});

test('the layer in the middle stays straight, and of a bare book the pages behind it open more than those before it when somebody runs', () => {
  for (const name of NAMES) {
    const most = (speed) => { const walker = walkerOf(name); const seen = { front: 0, back: 0, lean: 0 }; go(walker, 4, { x: 0, z: speed }, (t) => { if (t < 1) return; const [front, back] = walker.opens; seen.front = Math.max(seen.front, front / RAD); seen.back = Math.max(seen.back, back / RAD); seen.lean = Math.max(seen.lean, Math.acos(Math.min(1, bone(walker, 'body')[5])) / RAD); }); return seen; };
    const [stands, walks, runs] = [most(0), most(WALK), most(RUN)]; assert.ok(walks.front < 6 && walks.back < 6, `${name}: walking they open a little, ${walks.front.toFixed(1)} and ${walks.back.toFixed(1)}`); assert.ok(walks.lean < 8 && runs.lean < 17, `${name}: ${walks.lean.toFixed(1)} and ${runs.lean.toFixed(1)}`);
    if (name === 'lubo') { assert.ok(walks.back > stands.back); assert.ok(runs.back > runs.front * 1.8, `${name}: ${runs.back.toFixed(1)} and ${runs.front.toFixed(1)}`); assert.ok(runs.back > walks.back * 2); }
  }
});

test('hair holds the pages: whoever has some opens a little in front and never behind, and Lubo opens little as well, whatever they do', () => {
  for (const name of NAMES) {
    const most = { front: 0, back: 0 }; const see = (walker) => { const [front, back] = walker.opens; assert.ok(front >= 0 && back >= 0); most.front = Math.max(most.front, front / RAD); most.back = Math.max(most.back, back / RAD); assert.ok(Math.abs(walker.bow) < 0.23); };
    const jumps = walkerOf(name); go(jumps, 12, (t) => ({ x: 0, z: t % 4 < 2 ? DASH : 0, leap: (t * 1.7) % 1 < 0.03, held: t % 3 > 2 }), () => see(jumps)); for (const act of Object.keys(ACTS)) { const walker = walkerOf(name); walker.do(act); go(walker, 4, { x: 0, z: 0 }, () => see(walker)); } const hit = walkerOf(name); hit.bump(0, 1, 1.2); go(hit, 2, { x: 0, z: 0 }, () => see(hit));
    const jump = walkerOf(name); let wide = 0; go(jump, 2, (t) => ({ x: 0, z: 0, leap: t > 0.3 && t < 0.32 }), () => { wide = Math.max(wide, ...jump.opens); }); assert.ok(wide / RAD < 6, `${name}: in a jump ${(wide / RAD).toFixed(1)}`);
    if (name === 'lubo') assert.ok(most.front <= 8 && most.back <= 17 && most.back > 9, `${most.front} ${most.back}`); else { assert.ok(most.front <= 3.4 && most.front > 1.5, `${name}: ${most.front}`); assert.equal(most.back, 0, name); }
  }
});

test('whoever runs straight ahead becomes faster and faster, and runs as before once they turn', () => {
  const streak = new Streak(); const run = (seconds, way, holds) => { let fast = 0; for (let i = 0; i < seconds * 60; i++) fast = streak.step(1 / 60, way, holds); return fast; };
  assert.equal(run(0.8, 0), RUN); const some = run(1.6, 0); assert.ok(some > RUN && some < DASH); assert.ok(run(3, 0) > DASH - 0.1); assert.ok(run(0.1, STRAIGHT * 0.8) > DASH - 0.1, 'a little to the side is still straight'); assert.ok(run(0.1, -STRAIGHT * 0.8) > DASH - 0.1); assert.equal(run(0.1, 15 * RAD), RUN); assert.ok(run(5, 15 * RAD) > DASH - 0.1, 'and it begins again'); assert.equal(run(0.02, null), RUN);
  assert.ok(STRAIGHT >= 9 * RAD && STRAIGHT <= 15 * RAD); run(5, Math.PI - 0.02); assert.ok(run(0.1, -Math.PI + 0.02) > DASH - 0.1, 'round the back it is the same way'); run(0.1, 0); assert.equal(run(3, 0, true), RUN, 'nobody becomes faster in the air');
  const walker = walkerOf('lubo'); go(walker, 3, { x: 0, z: DASH }); assert.ok(Math.abs(walker.speed - DASH) < 0.5); go(walker, 1, { x: 0, z: RUN }); assert.ok(Math.abs(walker.speed - RUN) < 0.5);
});

test('the arm at the open side goes along the layer and never leaves it, and the other one stays below', () => {
  for (const name of NAMES) { const walker = walkerOf(name); const { book, joints } = walker.build; go(walker, 6, (t) => ({ x: 0, z: RUN, leap: Math.floor(t) % 2 === 1 && t % 1 < 0.02, held: true }), () => { const slide = bone(walker, 'rootS'); const at = joints.shoulderS[1] + slide[7] - bone(walker, 'body')[7]; assert.ok(at > book.sily[0] - 3 && at < book.sily[1] + 3, name); }); assert.ok(joints.shoulderB[1] <= book.y[0] + 1, `${name}: it comes out below`); assert.ok(joints.shoulderS[0] > 0 && joints.shoulderB[0] < 0, `${name}: the spine is on the other side`); }
});

test('somebody who jumps bends first, comes down again, and is pressed when they land', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); let high = 0; let landed = 0; let left = 0; let press = 0; go(walker, 3, (t) => ({ x: 0, z: 0, leap: t > 0.5 && t < 0.52 }), () => { high = Math.max(high, walker.y); landed += walker.landed ? 1 : 0; left += walker.left ? 1 : 0; press = Math.max(press, walker.press.x); });
    assert.equal(left, 1); assert.equal(landed, 1); assert.ok(high > 12 && high < 45, `${name}: ${high.toFixed(1)}`); assert.equal(walker.y, 0); assert.equal(walker.air, false); assert.ok(press > 0.25, `${name}: the layer gives`); assert.ok(Math.abs(walker.press.x) < 0.05, 'and comes back');
  }
});

test('whoever becomes another in the air goes on as fast and as high', () => {
  const walker = walkerOf('lubo'); go(walker, 1.4, (t) => ({ x: 0, z: RUN, leap: t > 1 && t < 1.02 })); assert.ok(walker.air); const other = walkerOf('white'); other.follow(walker); assert.deepEqual([other.x, other.y, other.z, other.speed, other.air], [walker.x, walker.y, walker.z, walker.speed, true]); let landed = 0; go(other, 2, { x: 0, z: 0 }, () => { landed += other.landed ? 1 : 0; }); assert.equal(landed, 1);
});

test('whoever takes over in the air hangs there as the one before did, from the first picture on', () => {
  const walker = walkerOf('lubo'); go(walker, 1.3, (t) => ({ x: 0, z: RUN, leap: t > 1 && t < 1.02 })); assert.ok(walker.air); const other = walkerOf('lubo'); const stands = Float32Array.from(other.bones); other.follow(walker); const far = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0); assert.ok(far(stands, walker.bones) > 3); assert.ok(far(other.bones, walker.bones) < 0.6, `${far(other.bones, walker.bones)}`);
});

test('a flower is the one of the garden: four, eight or sixteen petals in rings, open and shut', () => {
  assert.deepEqual([4, 8, 16].map((n) => petalsOf(n).length), [4, 8, 16]); assert.deepEqual([...new Set(petalsOf(8).map((one) => one.lift))], [32, 14]); assert.deepEqual([...new Set(petalsOf(16).map((one) => one.lift))], [40, 30, 18, 8]); assert.equal(bent(24, 0), SHUT); assert.equal(bent(24, 1), 24);
  assert.equal(PETAL.long, 130.11); assert.ok(HEART.length > 40 && LEAF.length > 20);
  const stand = { x: 0, z: 0, yaw: 0, s: 0.07, stem: 205, bend: 0, rx: 14, ry: 0 }; const rig = new Rig({ n: 8, tint: 'white' }, stand); assert.equal(rig.pose(0).bends[0], 32); rig.gone().grow(0, stand); assert.equal(rig.pose(0).up, 0); const grown = rig.pose(3); assert.equal(grown.up, 1); assert.ok(Math.abs(grown.bends[0] - 32) < 0.01); const land = rig.hop(4, CELL, 0, { high: 6 }); assert.ok(rig.pose(4.3).lift > 3); assert.ok(Math.abs(rig.pose(land).lift) < 0.01); assert.equal(rig.pose(land).x, CELL);
  const [up, side] = aim(10, 10, 0, 0); assert.ok(Math.abs(up) < 1e-9); assert.ok(Math.abs(side - 45) < 1e-9);
});

const guest = (more = {}) => ({ x: 0, z: 0, y: 0, eye: 37, seen: null, far: 150, eyeAt: [0, -150], ahead: 0, sky: 0, speed: 0, way: [0, 0], rest: 2, night: 0, ...more });
const live = (meadow, from, seconds, who, each) => { let t = from; for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; const one = who(t - from); meadow.step(t, 1 / 60, one); each?.(t, one); } return t; };
const everybody = (meadow) => meadow['minds']; const garden = (taken = () => false) => { const meadow = new Meadow(new Cubes(), new Stir(), 700, taken); meadow.begin(1, 0, 0, 0); return meadow; };
const roamers = (meadow) => everybody(meadow).filter((one) => one.roams && !one.leaving); const bits = (list) => [...list].reduce((n, v) => n + v.toString(2).replaceAll('0', '').length, 0);

test('the floor is flat: nothing on it has a height, and somebody walks over a garden as over everything else', () => {
  for (const one of [...BED, ...PLACES]) assert.ok(!('high' in one)); const floor = readFileSync(`${root}src/soon/cubes.ts`, 'utf8'); assert.match(floor, /at = vec3\(eye\.x \+ p\.x \* reach, 0\., eye\.z \+ p\.y \* reach\)/); assert.match(floor, /vec4\(p\.x, \.05, p\.y, 1\.\)/, 'and what is written on it lies on it');
  const walker = walkerOf('lubo'); const [x, z] = middle(0, 0); walker.place(x, z - SPAN, 0); go(walker, 9, { x: 0, z: WALK }, () => { assert.equal(walker.y, 0); });
});

test('a garden is the sparkle in cubes, the same on both sides, and the few flowers in it have room', () => {
  assert.ok(Math.abs(sparkle(1, 0)) < 1e-9 && Math.abs(sparkle(0, -1)) < 1e-9); assert.ok(sparkle(0, 0) < -0.4 && sparkle(0.6, 0.6) > 0.2); const at = new Map(BED.map((one) => [`${one.x} ${one.z}`, one])); for (const { x, z, deep } of BED) { assert.equal(at.get(`${-1 - x} ${z}`)?.deep, deep); assert.equal(at.get(`${z} ${x}`)?.deep, deep); }
  assert.ok(PLACES.length >= 14 && PLACES.length <= 22, `${PLACES.length}`); assert.deepEqual([...new Set(PLACES.map((one) => one.row))].sort(), [0, 1, 2]); for (const one of PLACES) { assert.ok(at.get(`${one.x} ${one.z}`)?.deep > 1); const near = PLACES.filter((two) => two !== one).map((two) => Math.hypot(one.x - two.x, one.z - two.z)); assert.ok(Math.min(...near) >= 2.2, 'their heads do not touch'); assert.ok(Math.min(...near) < 7, 'and nobody stands alone'); }
});

test('gardens lie on the floor like the petals of a cube, in flower, and between four of them one can walk through', () => {
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const [a, b, c, d] = turned(i, j); assert.equal(Math.abs(a * d - b * c), 1); const [x, z] = placed(i, j, 0, 0); assert.deepEqual(bedOf(x, z), [i, j]); assert.ok(away(...middle(i, j)) < -30); assert.ok(away(i * SPAN, j * SPAN) > 100, 'a place is free'); assert.ok(away((i + 0.5) * SPAN, j * SPAN) > 2.5 * CELL, 'and so are its gates'); }
  let [open, blooms, closed] = [0, 0, 0]; for (let r = 0; r < PERIOD; r++) for (let c = 0; c < PERIOD; c++) { const [much, flower, kind] = REST.subarray((r * PERIOD + c) * 3, (r * PERIOD + c) * 3 + 3); assert.ok([0, 0.32, 0.62, 1].some((one) => Math.abs(one - much) < 1e-6)); assert.ok([0, 0.55, 1].some((one) => Math.abs(one - flower) < 1e-6)); assert.ok([0, 1, 2, 3].includes(kind)); if (flower) { blooms += 1; assert.ok(away((c + 0.5) * CELL, (r + 0.5) * CELL) < 0, 'nothing flowers outside of a garden by itself'); } else if (much) open += 1; else closed += 1; }
  assert.ok(blooms > 20 && open > 150 && closed > open * 2, `${blooms} ${open} ${closed}`);
});

test('under the star stands the name of the brand, upright and built of cubes, and one reads it from where one arrives', () => {
  for (const narrow of [false, true]) {
    const [name, bud, heart] = new Town(narrow).first; assert.deepEqual([name.name, bud.name, heart.name], ['budlum', 'bud', 'heart']); assert.equal(name.x, 0); assert.ok(name.z > 1500 && MOON[2] > 0.9); assert.ok(name.rows * name.size > 3 * 52, 'as high as a house'); assert.ok(name.along[0] === -1, 'its left as one reads it is where x is more');
    const solid = (c) => Array.from({ length: name.rows }, (_, r) => name.grid[r * name.cols + c]).filter(Boolean).length; const columns = Array.from({ length: name.cols }, (_, c) => solid(c)); assert.equal(columns[0], name.rows, 'the stem of the b'); assert.equal(columns.at(-1), name.rows, 'and that of the m'); assert.equal(columns.join(' ').split(/(?:\b0 ){3,}/).length, 6, 'six letters');
    const far = new Town(narrow).round(0, name.z + 2000, 4000).filter((one) => one !== name && one.z > name.z && one.z < name.z + 5000 && Math.abs(one.x) < one.z * 0.4); assert.equal(far.length, 0, 'behind it there is only the sky');
    // His wall reaches further than his face on every side, and the face stands as high as it always did.
    assert.deepEqual([bud.cols, bud.rows], [30, 17]); assert.match(readFileSync(`${root}src/soon/towers.ts`, 'utf8'), /high: 17, left: 9, top: 6/);
    // Both of the others can be seen from there as soon as one turns round, one to each side.
    assert.ok(bud.x > 600 && heart.x < -600); const wide = Math.atan((name.cols * name.size) / 2 / name.z) * 2; assert.ok(wide < (narrow ? 0.48 : 0.84) && wide > 0.3, `${wide}`);
  }
});

test('nobody walks through a wall: they are held before it, can stand under it, and no flower grows in it', () => {
  const town = new Town(false); const [name] = town.first; const at = (col, off) => [name.x + name.along[0] * (col * name.size - name.wide), name.z + off]; const front = -name.deep / 2; const [x, z] = at(1.5, front - 3); const hit = town.hit(x, z, 0, 10); assert.ok(hit); assert.equal(hit.wall, name); assert.ok(hit.from[1] < -0.99 && Math.abs(hit.z - (name.z + front - 10)) < 1e-6); assert.equal(town.hit(hit.x, hit.z - 0.01, 0, 10), null);
  assert.equal(town.hit(...at(33, 0), 0, 10), null, 'between two letters there is a way'); assert.equal(town.hit(x, z, name.rows * name.size + 1, 10), null, 'and over them'); assert.equal(town.hit(0, 0, 0, 10), null); assert.ok(town.taken(...at(1.5, 0)) && !town.taken(0, 0));
  assert.equal(town.free([0, 40, 0], [0, 60, -150]), 1); assert.ok(town.free([x, 40, name.z - 60], [x, 40, name.z + 60]) < 0.5, 'and the eye does not stand behind one'); const close = town.free([x, 40, name.z + front - 10], [x, 40, name.z + front + 146]); assert.ok(close * 156 < 10, `nor in one: ${close}`);
  const walker = walkerOf('green'); walker.place(x, name.z - 160, 0); let thrown = 0; go(walker, 3, { x: 0, z: RUN }, () => { const wall = town.hit(walker.x, walker.z, walker.y, 10); if (!wall) return; const fast = walker.speed; walker.x = wall.x; walker.z = wall.z; if (fast > WALK) { thrown += 1; walker.bump(wall.from[0], wall.from[1], fast / RUN); } assert.ok(walker.z <= name.z + front - 9.99); }); assert.ok(thrown > 0 && walker.acts === 'bump');
});

test('whatever comes down goes through the floor like a wave, and out again', () => {
  const stir = new Stir(); stir.wave(0, 0, 4, 1); let [near, far] = [0, 0]; for (let t = 4; t < 6.4; t += 1 / 60) { stir.step(t); near = Math.max(near, stir.heave(12, 0)); far = Math.max(far, stir.heave(60, 0)); } assert.ok(near > far && far > 0.2, `${near} ${far}`); assert.equal(stir.heave(12, 0), 0); stir.wave(0, 0, 7, 1); stir.clear(); stir.step(7.1); assert.equal(stir.heave(2, 0), 0);
});

test('the crosses in the cubes open where somebody steps, flower where a flower stands, and shut again behind them', () => {
  const cubes = new Cubes(); const at = (c, r) => [...cubes.now.subarray((r * 128 + c) * 4, (r * 128 + c) * 4 + 4)]; cubes.step(CELL * 3.5, CELL * 2.5, 0); cubes.read(0.3); assert.ok(at(3, 2)[0] > 200); assert.equal(at(4, 2)[0], 0); cubes.read(3); assert.deepEqual(at(3, 2), [0, 0, 0, 0]);
  cubes.keep(CELL * 5.5, CELL * 5.5, 4, 3); cubes.read(5.5); assert.deepEqual(at(5, 5).slice(2), [255, 4]); cubes.step(CELL * 5.5, CELL * 5.5, 6); cubes.read(60); assert.equal(at(5, 5)[2], 255, 'it flowers as long as somebody stands on it'); cubes.leave(CELL * 5.5, CELL * 5.5, 61); cubes.read(64); assert.deepEqual(at(5, 5), [0, 0, 0, 0]);
  const wave = new Cubes(); wave.wave(0.5, 0.5, 0, 6); const open = (t) => { wave.read(t); let n = 0; for (let i = 0; i < wave.now.length; i += 4) n += wave.now[i] ? 1 : 0; return n; }; assert.ok(open(0.05) < open(0.3)); assert.equal(open(3), 0);
});

test('the keys are words that lie on the floor, and go when somebody knows them', () => {
  for (const touch of [false, true]) { const keys = new Keys(touch); keys.shown = true; const none = new Set(); for (let i = 0; i < 90; i++) keys.step(1 / 60, none, true, () => undefined); const { list } = keys; assert.equal(list.length, touch ? 1 : 6); for (const one of list) { assert.ok(one.there > 0.9 && one.wide > 0 && one.long > 0); assert.ok(!('high' in one)); } keys.shown = false; for (let i = 0; i < 90; i++) keys.step(1 / 60, none, true, () => undefined); assert.ok(keys.list.every((one) => one.there < 0.05)); }
});

test('the first friends come up right beside whoever arrives, each on a cube of its own that flowers under it', () => {
  const meadow = garden(); meadow.calm = true; const t = live(meadow, 1, 6, () => guest({ seen: Math.PI })); const all = roamers(meadow); assert.ok(all.length >= 5 && all.length <= 8, `${all.length}`); for (const { rig, on } of all) { assert.ok(Math.hypot(rig.x.end, rig.z.end) < 60); assert.ok(on && Math.abs(on[0] - rig.x.end) < 1e-6); }
  for (const one of all) for (const two of all) if (one !== two) assert.ok(Math.hypot(one.rig.x.end - two.rig.x.end, one.rig.z.end - two.rig.z.end) > CELL - 0.01, 'never two on one cube'); meadow.cubes.read(t); let blooms = 0; for (let i = 2; i < meadow.cubes.now.length; i += 4) blooms += meadow.cubes.now[i] === 255 ? 1 : 0; assert.equal(blooms, all.length);
});

test('flowers stand in the gardens, always the same ones, and every one of them that is in sight is alive', () => {
  const [x, z] = middle(0, 0); const names = () => { const meadow = garden(); live(meadow, 1, 6, () => guest({ x: x - 40, z: z - 40 })); return everybody(meadow).filter((one) => !one.roams && one.bed).map(({ bed, place, rig }) => [bed.i, bed.j, place, rig.kind.n, rig.kind.tint].join()); }; const [one, two] = [names(), names()]; assert.ok(one.length > 200); assert.ok(one.filter((name) => two.includes(name)).length > one.length * 0.97);
  const meadow = garden(); let t = live(meadow, 1, 7, () => guest({ x: x - 40, z: z - 40 })); const beds = meadow.round(x - 40, z - 40); let there = 0; for (const bed of beds) for (let k = 0; k < PLACES.length; k++) { if (Math.hypot(bed.at[k * 2] - x + 40, bed.at[k * 2 + 1] - z + 40) > meadow.reach - 10) continue; there += 1; assert.ok(bed.gone[k >> 5] >>> (k & 31) & 1, 'nobody is only a picture'); } assert.ok(there > 200);
  // Each of them breathes and does something of its own, the furthest as well, and none of them hops.
  const far = everybody(meadow).filter((mind) => !mind.roams && Math.hypot(mind.rig.x.end - x, mind.rig.z.end - z) > 300); const did = new Set(); live(meadow, t, 20, () => guest({ x: x - 40, z: z - 40 }), (now) => far.forEach((mind) => { if (mind.rig.busy(now)) did.add(mind); assert.ok(Math.abs(mind.rig.lift.at(now)) < 1e-6); })); assert.ok(did.size > far.length * 0.95, `${did.size} of ${far.length}`);
  t = live(meadow, t + 20, 16, (u) => guest({ x: x + u * RUN, z, speed: RUN, way: [RUN, 0], rest: 0 }), () => assert.ok(meadow.size <= meadow.most + 16)); assert.equal(meadow.round(x, z).filter((bed) => Math.hypot(bed.x - x, bed.z - z) < 200).reduce((n, bed) => n + bits(bed.gone), 0), 0, 'and they are home again when nobody is there');
});

test('it is quiet: one hops after another, low, and nobody does it for nothing', () => {
  const meadow = garden(); const up = new Set(); let [hops, most, high] = [0, 0, 0]; const see = (now) => { let n = 0; for (const mind of everybody(meadow)) { const lift = mind.rig.lift.at(now); high = Math.max(high, lift); if (lift > 0.5) { n += 1; if (!up.has(mind)) { up.add(mind); hops += 1; } } else up.delete(mind); } most = Math.max(most, n); };
  let t = live(meadow, 1, 30, (u) => guest({ seen: Math.PI, rest: u }), see); assert.ok(most <= 1, `${most} at once`); assert.ok(hops < 30, `${hops} in half a minute`); hops = 0; t = live(meadow, t, 10, (u) => guest({ z: u * WALK, speed: WALK, way: [0, WALK], rest: 0, seen: Math.PI, eyeAt: [0, u * WALK - 150] }), see); assert.ok(most <= 3 && hops < 30, `${most} ${hops}`); assert.ok(hops > 4, 'but they come along'); assert.ok(high < 9, `${high}`);
});

test('they gather round whoever stands still, look at them, and never stand in the way of whoever watches', () => {
  const meadow = garden(); const [x, z] = [SPAN, SPAN]; const looks = (more = {}) => guest({ x, z, seen: Math.PI, eyeAt: [x, z - 150], ...more }); let t = live(meadow, 1, 4, (u) => guest({ x: (x * u) / 4, z: (z * u) / 4, seen: Math.PI, eyeAt: [(x * u) / 4, (z * u) / 4 - 150], speed: 90, way: [64, 64], rest: 0 })); t = live(meadow, t, 18, (u) => looks({ rest: u })); assert.ok(meadow.along >= 4 && meadow.along <= meadow.crowd + 2, `${meadow.along}`);
  assert.equal(roamers(meadow).filter(({ rig }) => { const [dx, dz] = [rig.x.end - x, rig.z.end - z]; return dz < -14 && Math.abs(dx) < 8; }).length, 0); const turned_ = roamers(meadow).filter(({ rig, see }) => { const to = Math.atan2(x - rig.x.end, z - 80 - rig.z.end); const sees = rig.yaw.end + (see[1].x * Math.PI) / 180; return Math.cos(to - sees) > 0.5; }).length; assert.ok(turned_ > meadow.along * 0.7, `${turned_} of ${meadow.along} look`);
  t = live(meadow, t, 9, (u) => looks({ z: z + u * WALK, speed: WALK, way: [0, WALK], rest: 0, eyeAt: [x, z + u * WALK - 150] })); t = live(meadow, t, 9, () => looks({ z: z + 9 * WALK, eyeAt: [x, z + 9 * WALK - 150] })); assert.ok(meadow.close(x, z + 9 * WALK, 80) >= 3, 'and they come along'); t = live(meadow, t, 14, (u) => looks({ z: z + 9 * WALK + u * RUN, speed: RUN, way: [0, RUN], rest: 0, eyeAt: [x, z + 9 * WALK + u * RUN - 150] })); t = live(meadow, t, 12, (u) => looks({ z: z + 9 * WALK + 14 * RUN, rest: u, eyeAt: [x, z + 9 * WALK + 14 * RUN - 150] })); assert.ok(meadow.along >= 3, `whoever stops has company again: ${meadow.along}`);
});

test('nobody stands in a wall, and new ones come up where something fell', () => {
  const taken = (x) => x > 12; const meadow = garden(taken); const t = live(meadow, 1, 14, () => guest({ seen: Math.PI })); for (const { rig } of roamers(meadow)) assert.ok(!taken(rig.x.end)); for (const bed of meadow.round(0, 0)) if (bed.x > 100) assert.equal(bits(bed.never), PLACES.length);
  const other = garden(); const before = other.along; other.sprout(1.2, 90, 60, 7); assert.equal(other.along, before + 7); for (const { rig } of roamers(other).slice(-7)) assert.ok(Math.hypot(rig.x.end - 90, rig.z.end - 60) < 30); assert.ok(t > 0);
});

test('two never have one cube, however they are thrown about, and there are never too many of them', () => {
  const meadow = garden(); let t = live(meadow, 1, 5, () => guest({ seen: Math.PI })); const apart = () => { const all = roamers(meadow); for (const one of all) for (const two of all) if (one !== two) assert.ok(Math.hypot(one.rig.x.end - two.rig.x.end, one.rig.z.end - two.rig.z.end) > CELL * 0.85); };
  for (let i = 0; i < 14; i++) { meadow.landed(t, 0, 0, 1.2); apart(); meadow.sprout(t, 60 + i, 70, 7); apart(); t = live(meadow, t, 3, () => guest({ seen: Math.PI })); apart(); } t = live(meadow, t, 12, () => guest({ seen: Math.PI })); assert.ok(meadow.along <= meadow.crowd + 3, `${meadow.along}`);
  // The floor is made again, and still flowers where somebody stands.
  meadow.calm = true; t = live(meadow, t, 3, () => guest({ seen: Math.PI })); const cubes = new Cubes(); meadow.lie(cubes, t); cubes.read(t + 2); let blooms = 0; for (let i = 2; i < cubes.now.length; i += 4) blooms += cubes.now[i] === 255 ? 1 : 0; assert.equal(blooms, roamers(meadow).length);
});

test('whoever walks through them takes the flowers along, and they stand up again', () => {
  const meadow = garden(); meadow.calm = true; const [mx, mz] = middle(0, 0); let t = live(meadow, 1, 4, () => guest({ x: mx - 30, z: mz - 30 })); const one = everybody(meadow).find((mind) => !mind.roams); const leans = () => Math.hypot(one.push[0].x, one.push[1].x); assert.ok(leans() < 5); const [x, z] = [one.rig.x.end, one.rig.z.end]; t = live(meadow, t, 0.5, () => guest({ x: x + 4, z, speed: WALK, way: [-WALK, 0], rest: 0 })); assert.ok(leans() > 24, `${leans()}`); live(meadow, t, 2, () => guest({ x: x + 60, z })); assert.ok(leans() < 4, `${leans()}`);
});

test('whoever lands makes those who stand near duck, and nobody is thrown about', () => {
  const meadow = garden(); const t = live(meadow, 1, 4, () => guest()); meadow.calm = true; const now_ = t + 3; live(meadow, t, 3, () => guest()); meadow.landed(now_, 0, 0, 1); let [low, lifted] = [1, 0]; live(meadow, now_, 1, () => guest(), (now) => { for (const { rig, roams } of everybody(meadow)) { const pose = rig.pose(now); low = Math.min(low, pose.high); if (!roams) lifted = Math.max(lifted, pose.lift); } }); assert.ok(low < 0.98 && low > 0.8, `${low}`); assert.equal(lifted, 0);
});

test('nobody who is not seen keeps anything that is over', () => {
  const meadow = garden(); const bed = { add() { assert.fail('nobody is seen'); } }; const none = [0, 0, 0, 0]; live(meadow, 1, 40, () => guest(), (t) => meadow.give(bed, t, false, none, none, () => false)); assert.ok(meadow.size >= 12); for (const { rig } of everybody(meadow)) for (const track of rig['line']) assert.ok(track['parts'].length < 60, `${track['parts'].length}`);
});

test('a book flies: it claps its covers and rises, never higher than it may, and comes down slowly on open ones', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); let high = 0; let claps = 0; let wide = 0; go(walker, 14, (t) => ({ x: 0, z: WALK, leap: t > 0.5 && (t * 2.4) % 1 < 0.04 }), () => { high = Math.max(high, walker.y); claps = Math.max(claps, walker.claps); }); assert.ok(claps > 5); assert.ok(high > 120 && high < HEAVEN + 30, `${name}: ${high.toFixed(0)}`);
    const from = walker.y; let slow = 0; go(walker, 1.6, { x: 0, z: WALK, held: true }, () => { wide = Math.max(wide, walker.wing.x); slow = Math.max(slow, from - walker.y); }); assert.ok(wide > 0.8, `${name}: it glides, ${wide.toFixed(2)}`); assert.ok(slow < 100, `${name}: ${slow.toFixed(0)}`); let landed = 0; go(walker, 6, { x: 0, z: 0 }, () => { landed += walker.landed ? 1 : 0; }); assert.equal(landed, 1); assert.equal(walker.y, 0); assert.equal(walker.claps, 0);
  }
});

test('every act begins and ends in the way they stand, bends no elbow further than it can, and shows only signs that are drawn', () => {
  const drawn = ['flower', 'shut', 'more', 'key', 'book', 'clock', 'bell', 'eye', 'word', 'pencil', 'heart', 'sparkle', 'stars'];
  for (const [name, act] of Object.entries(ACTS)) { const long = Math.min(act.long, 6); for (const t of act.stays ? [0] : [0, long]) for (const key of HOLDS) assert.ok(Math.abs(act.hold(t)[key] ?? 0) < 0.6, `${name}: ${key} at ${t}`); for (let t = 0; t < long; t += 0.02) { const hold = act.hold(t); assert.ok(act.mien(t) in MIENS, name); assert.ok(Math.abs(hold.bendS ?? 0) <= 41 && Math.abs(hold.bendB ?? 0) <= 41, name); assert.ok((hold.front ?? 0) < 41 && (hold.back ?? 0) < 41, name); } for (const [at, sign] of act.signs ?? []) { assert.ok(drawn.includes(sign)); assert.ok(at < long); } }
  for (const name of NAMES) for (const act of Object.keys(ACTS)) { const walker = walkerOf(name); go(walker, 0.5, { x: 0, z: 0 }); walker.do(act); const said = []; go(walker, 6, { x: 0, z: 0 }, () => { said.push(...walker.says); for (const v of walker.bones) assert.ok(Number.isFinite(v)); }); assert.equal(said.length > 0, !!ACTS[act].signs, `${act} shows its sign`); assert.equal(walker.acts, ACTS[act].stays ? act : null); go(walker, 0.4, { x: 0, z: WALK }); assert.equal(walker.acts === 'surprise' ? null : walker.acts, null, `${act}: whoever walks on does nothing else`); }
});

test('what they feel like has to do with where they are, and every look has a place where it is worn', () => {
  const calm = { close: 0, along: 0, falls: false, night: 0, sky: false, wall: null, glad: false, ran: 0, alone: false }; const feels = (scene, seconds = 60) => { const mood = new Mood(chance(4)); const out = []; for (let rest = 0; rest < seconds; rest += 1 / 30) { const one = mood.step({ ...calm, t: rest, rest, ...scene }); if (one) out.push(one); } return out; };
  assert.ok(['love', 'dance'].includes(feels({ wall: 'heart' })[0])); assert.equal(feels({ wall: 'bud', glad: true })[0], 'laugh'); assert.ok(['wonder', 'read', 'write'].includes(feels({ wall: 'budlum' })[0])); assert.equal(feels({ ran: 5 })[0], 'pant'); assert.equal(feels({ sky: true })[0], 'gaze'); assert.equal(feels({ night: 1 })[0], 'awe'); assert.equal(feels({ falls: true })[0], 'wonder'); assert.ok(['hello', 'love'].includes(feels({ along: 5 })[0]));
  assert.ok(feels({ close: 9 }, 120).filter((one) => ['pet', 'love', 'laugh', 'dance', 'hello', 'wink'].includes(one)).length > 4); assert.ok(feels({}, 150).includes('sleep')); assert.deepEqual(feels({ alone: true }), []); const mood = new Mood(chance(2)); assert.deepEqual([mood.look(calm, 1), mood.look({ ...calm, night: 1 }, 0), mood.look({ ...calm, wall: 'bud' }, 0), mood.look({ ...calm, close: 6 }, 0), mood.look(calm, 0)], ['love', 'wonder', 'joy', 'joy', null]);
  const worn = new Set([...readFileSync(`${root}src/soon/gait.ts`, 'utf8').matchAll(/'(shut|fright|joy|glad|will|calm)'/g)].map((one) => one[1])); for (const act of Object.values(ACTS)) for (let t = 0; t < Math.min(act.long, 6); t += 0.02) worn.add(act.mien(t)); assert.deepEqual(Object.keys(MIENS).filter((one) => !worn.has(one)), []);
});

test('of an eye only its lids and its pupil ever move: it never becomes larger, and its pupil never leaves it', () => {
  for (const name of NAMES) {
    const shape = shapeOf(name); const drawn = FACES[name]; const bones = shape.bone.slice(); const under = marked({ ...shape, bone: bones }, drawn); const { head } = shape; for (let i = 0; i < head.v; i++) assert.equal(bones[i * 4 + 3] & 7, shape.bone[i * 4 + 3], 'its kind stays');
    for (const [i, part] of PARTS.entries()) { if (!drawn[part]) { assert.equal(under[i * 4 + 1], 900, `${name} has no ${part}`); continue; } const [left, low, right, high] = drawn[part]; assert.ok(left < right && low < high); assert.ok(left > head.book.x[0] && right < head.book.x[1] && low > head.book.y[0] && high < head.book.y[1], `${name}: ${part} lies on the cover`); }
    for (const mien of Object.keys(MIENS)) for (const [x, y] of [[0, 0], [1, 0], [-1, 0.4], [0.3, 1], [0, -1]]) for (const blink of [0, 0.5, 1]) {
      const face = new Face(drawn); face.gaze = [x, y]; for (let i = 0; i < 60; i++) { face.step(1 / 60, mien, blink); drawn.eyes.forEach((eye, k) => { if (!eye) return; const [px, py] = face.pupils.subarray(k * 2, k * 2 + 2); assert.ok(Math.abs(px - eye.box[0]) + drawn.pupil[0] / 2 < eye.inner[0] / 2 + drawn.pupil[0] * 0.3, `${name} ${mien}: a pupil at the side`); assert.ok(Math.abs(py - eye.box[1]) + drawn.pupil[1] / 2 < eye.inner[1] / 2 + drawn.pupil[1] * 0.3, `${name} ${mien}: a pupil above`); }); }
      drawn.eyes.forEach((eye, k) => { if (!eye) return; const [up, low] = face.lids.subarray(k * 4, k * 4 + 2); assert.ok(up >= 0 && up <= 1 && low >= 0 && low <= 1); if (blink === 1 && !drawn.lid.most) assert.ok(up > 0.98 && low > 0.98, `${name}: shut is shut`); if (drawn.lid.most) assert.ok(up + low < 2 * drawn.lid.most + 1e-3, `${name} ${mien}: the sparkle stays between the lids`); }); const [wide, high] = face.mouth; assert.ok(wide >= 0.92 && wide <= 1.05 && high >= 0.86 && high <= 1.15, `${name} ${mien}: a mouth opens a little`);
    }
    // At rest it is as it is drawn.
    const face = new Face(drawn); face.settle(); drawn.eyes.forEach((eye, k) => { if (!eye) return; assert.ok(Math.abs(face.lids[k * 4] - eye.rest[0]) < 1e-3 && Math.abs(face.lids[k * 4 + 1] - eye.rest[1]) < 1e-3); assert.ok(Math.abs(face.pupils[k * 2] - eye.pupil[0]) < 1e-3 && Math.abs(face.pupils[k * 2 + 1] - eye.pupil[1]) < 1e-3); }); assert.ok(Math.abs(face.mouth[0] - 1) < 1e-3 && Math.abs(face.mouth[1] - 1) < 1e-3);
  }
  // Lubo's lids meet at the sides first. What is left between them is a sparkle, and the hollow of the eye fills it.
  const lubo = new Face(FACES.lubo); for (const mien of ['laugh', 'shut', 'sleep', 'yawn', 'love']) { lubo.settle(mien); FACES.lubo.eyes.forEach((eye, k) => { const [up, low] = lubo.lids.subarray(k * 4, k * 4 + 2); const between = eye.inner[1] * (2 - up - low); assert.ok(between > 1.3 && between < 1.45, `${mien}: ${between}`); const middle_ = eye.box[1] + (eye.inner[1] * (low - up)) / 2; assert.ok(Math.abs(lubo.pupils[k * 2 + 1] - middle_) < 0.14, `${mien}: ${lubo.pupils[k * 2 + 1] - middle_}`); }); }
  assert.deepEqual(Object.keys(new Face()).filter((key) => /size|scale|bend|pull/.test(key)), []);
});

test('every ground has its own sky, floor and flowers, and one follows the other', () => {
  const numbers = (one) => (Array.isArray(one) ? one.flatMap(numbers) : typeof one === 'object' ? Object.values(one).flatMap(numbers) : [one]); const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const light = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b); const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  for (const ground of GROUNDS) for (let hue = 0; hue < 360; hue += STEP) { const sky = skyOf(ground, hue); const kinds = kindsOf(ground, hue); assert.equal(kinds.length, 48, 'four colours, each with its petal, its foot and its line'); for (const v of [...numbers(sky), ...kinds]) assert.ok(v >= -1e-9 && v <= 1.0001, `${ground} ${hue}: ${v}`); assert.equal(sky.small.length, RING.length); assert.ok(contrast(inkOf(ground, hue), floorOf(ground, hue).ground) > 4.5, `${ground} ${hue}: what is written on the floor can be read`); }
  assert.deepEqual(GROUNDS.map(following), ['dark', 'colored', 'light']); assert.deepEqual(FIRST, { floor: 'dark', sky: 'dark', hue: 96 }); for (let hue = 0; hue < 360; hue += STEP) assert.equal(hueAt(degreesOf(hue)), hue); for (const floor of GROUNDS) { assert.equal(floorOf(floor, 96).ground[3], 1); assert.equal(petals('white', floor, 96).petal.length, 4); }
  assert.ok(Math.abs(Math.hypot(...MOON) - 1) < 1e-9 && MOON[2] > 0.9 && Math.abs(MOON[0]) < 1e-9, 'it stands straight ahead'); for (let i = 0; i < 9; i++) { assert.notDeepEqual(tintsOfBed(i, 0), tintsOfBed(i + 1, 0), 'no two gardens beside each other are the same'); assert.ok(new Set(tintsOfBed(i, 0)).size === 2, 'and none has more than two colours'); }
});

test('what is written over the world can be read there, at every place of the ring', () => {
  const css = readFileSync(`${root}src/soon/world.css`, 'utf8'); const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const light = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const hsl = (h, s, l) => { const q = (s / 100) * Math.min(l / 100, 1 - l / 100); return [0, 8, 4].map((n) => { const k = (((n + h / 30) % 12) + 12) % 12; return l / 100 - q * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }); }; const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const [, low, high] = /l < ([\d.]+) \? 'dark' : l > ([\d.]+) \? 'light' : 'colored'/.exec(readFileSync(`${root}src/soon/world.ts`, 'utf8')) ?? []; assert.ok(low && high);
  // The palest and the darkest ground each set of signs may stand on.
  const grounds = { dark: [0, Number(low)], colored: [Number(low), Number(high)], light: [Number(high), 1] };
  for (const [on, range] of Object.entries(grounds)) { const rule = new RegExp(`\\[data-on='${on}'\\] \\{([^}]+)\\}`).exec(css)?.[1] ?? ''; const sign = /--sign: ([^;]+);/.exec(rule)?.[1] ?? ''; for (let hue = 0; hue < 360; hue += STEP) { const parts = /hsl\((?:calc\(var\(--hue\) ([-+]) ([\d.]+)\)|var\(--hue\)) ([\d.]+)% ([\d.]+)%\)/.exec(sign); const colour = parts ? hsl(hue + (parts[2] ? Number(`${parts[1]}${parts[2]}`) : 0), Number(parts[3]), Number(parts[4])) : [1, 3, 5].map((i) => parseInt(sign.slice(i, i + 2), 16) / 255); for (const grey of range) assert.ok(contrast(light(colour), light([grey, grey, grey])) >= 3, `${on} at ${hue}`); } }
});

test('whoever comes from the site brings its colours along', () => {
  assert.deepEqual(lookOf(null), FIRST); assert.deepEqual(lookOf('light-276'), { floor: 'light', sky: 'light', hue: 276 }); assert.deepEqual(lookOf('colored-w'), { floor: 'colored', sky: 'colored', hue: 96 }); for (const word of ['', 'red', 'dark-999', '<b>', 'light-276-x']) assert.deepEqual(lookOf(word), FIRST);
});

test('a track goes on from where it is, and a spring comes to rest', () => {
  const track = new Track(0); track.to(0, 1, 10, 'l'); track.to(0.5, 1, 0, 'l'); assert.ok(Math.abs(track.at(0.5) - 5) < 0.01); assert.equal(track.at(2), 0); assert.equal(track.busy(1), true); assert.equal(track.busy(2), false); const spring = new Spring(0); spring.aim = 1; for (let i = 0; i < 240; i++) spring.step(1 / 60); assert.ok(Math.abs(spring.x - 1) < 0.001);
});

test('no shader steps down from a higher number to a lower one: that is not defined on every card', () => {
  for (const name of ['coin', 'cubes', 'figure', 'flowers', 'light', 'signs', 'sky', 'towers']) for (const [all, from, to] of readFileSync(`${root}src/soon/${name}.ts`, 'utf8').matchAll(/smoothstep\(([^,()]+), ([^,()]+), /g)) { if (/^-?[\d.]+$/.test(from) && /^-?[\d.]+$/.test(to)) assert.ok(Number(from) < Number(to), `${name}: ${all}`); else assert.ok(!(to.startsWith(`${from} - `)), `${name}: ${all}`); }
});

test('one word on the first page leads to the world at /soon/ and nothing else does but the game of a group, which is made of it; no search finds it, and nothing of it is kept', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'public', 'index.html', 'scripts'], { cwd: root, encoding: 'utf8' }).split('\n').filter((name) => /\.(tsx?|mjs|js|css|html|svg|json|txt|xml)$/.test(name) && !name.startsWith('src/soon/')); assert.deepEqual(files.filter((name) => /["'`(/]soon\/?["'`)?#]/.test(readFileSync(root + name, 'utf8').replace(/from '\.\.\/soon\/[a-z]+\.(?:ts|css\?inline)'|className = 'soon'/g, ''))), ['src/pages/Home.tsx']);
  const page = readFileSync(`${root}src/soon/index.html`, 'utf8'); assert.match(page, /<meta name="robots" content="noindex, nofollow" \/>/); assert.match(page, /script-src 'self';/); assert.doesNotMatch(page, /<a\b/);
});

test('nothing here is drawn anew: every picture is one that came out of the design file', () => {
  const pictures = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src/soon'], { cwd: root, encoding: 'utf8' }).split('\n').filter((name) => /\.(webp|png|jpe?g|svg|avif)$/.test(name) && existsSync(root + name)).map((name) => name.replace('src/soon/', '')).sort();
  assert.deepEqual(pictures, [...['cube', 'eyes', 'lines', 'meteor', 'painting', 'petal', 'shade', 'signs', 'sparkles', 'star', 'stones', 'valley'].map((name) => `art/${name}.webp`), ...NAMES.toSorted().flatMap((name) => [`figures/${name}-small.webp`, `figures/${name}.webp`]), 'ring.webp']); const code = readFileSync(`${root}src/soon/world.ts`, 'utf8'); for (const name of pictures.filter((one) => one.startsWith('art/'))) assert.ok(code.includes(`'./${name}?url'`), `${name} is used`);
});

test('what somebody says of themselves in a shared garden is small, comes out as it went in, and nothing else is taken for it', () => {
  const state = { who: 2, air: true, held: false, x: -1234.5, y: 61.25, z: 987.75, yaw: -2.4, speed: 96.3, leaps: 300, deeds: 7, act: DEEDS.indexOf('give'), gifts: [{ n: 9, to: `0x${'ab'.repeat(32)}`, coins: 3 }] }; const bytes = said(state); assert.ok(bytes.length <= 32, `${bytes.length} bytes`); const back = heard(bytes);
  assert.equal(back.who, 2); assert.equal(back.air, true); assert.equal(back.held, false); assert.equal(back.leaps, 300 & 255); assert.equal(back.deeds, 7); assert.equal(DEEDS[back.act], 'give'); assert.deepEqual(back.gifts, [{ n: 9, to: 'ab'.repeat(8), coins: 3 }]); for (const [key, off] of [['x', 0.01], ['y', 0.02], ['z', 0.01], ['yaw', 0.001], ['speed', 0.01]]) assert.ok(Math.abs(back[key] - state[key]) <= off, key);
  // From a page that is newer, cut off, or of somebody who makes it up: it is nothing.
  assert.equal(heard(bytes.slice(0, 20)), null); assert.equal(heard(bytes.slice(0, -1)), null); assert.equal(heard(Uint8Array.from(bytes, (v, i) => (i === 0 ? 2 : v))), null); assert.equal(heard(Uint8Array.from(bytes, (v, i) => (i === 1 ? 4 : v))), null); const nowhere = bytes.slice(); new DataView(nowhere.buffer).setFloat32(10, NaN, true); assert.equal(heard(nowhere), null); assert.equal(heard(said({ ...state, x: Infinity, speed: NaN })).x, 0); assert.equal(shortOf('0xAB12'), 'ab12000000000000');
});

test('one coin is thrown for ten BUD, two for a hundred and three for a thousand', () => {
  assert.deepEqual([0.5, 1, 9, 10, 99, 100, 999, 1000, 9999, 10_000, 5e9].map(coinsOf), [1, 1, 1, 1, 1, 2, 2, 3, 3, 4, 5]);
});

test('a coin is round and whole, a little thick, and the sparkle stands out on both of its sides', () => {
  const data = coinOf(); assert.equal(data.length % 21, 0); const points = Array.from({ length: data.length / 7 }, (_, i) => [...data.subarray(i * 7, i * 7 + 7)]); assert.ok(points.every((p) => p.every(Number.isFinite) && Math.hypot(p[0], p[1]) <= WIDE + 1e-3)); const thick = Math.max(...points.map((p) => p[2])) - Math.min(...points.map((p) => p[2])); assert.ok(thick > WIDE * 0.3 && thick < WIDE * 0.6, `${thick}`);
  for (const side of [1, -1]) { const star = Math.max(...points.filter((p) => p[6] === 1).map((p) => p[2] * side)); const rim = Math.max(...points.filter((p) => p[6] === 0).map((p) => p[2] * side)); assert.ok(star > rim); } assert.ok(Math.abs(reach(0) - 1) < 1e-3 && Math.abs(reach(Math.PI / 2) - 1) < 1e-3); assert.ok(reach(Math.PI / 4) < 0.5);
  // The triangles look outwards: no side of it is missing.
  let volume = 0; for (let i = 0; i < points.length; i += 3) { const [a, b, c] = [points[i], points[i + 1], points[i + 2]]; const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]; assert.ok(n[0] * a[3] + n[1] * a[4] + n[2] * a[5] >= -1e-6 || Math.hypot(...n) < 1e-6, `${i}`); if (a[6]) continue; volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6; } assert.ok(volume > 0);
});

test('whoever gives lets go in the middle of the throw, and whoever catches leans forward before it comes and stands again after', () => {
  const lean = (act, t) => ACTS[act].hold(t).nod ?? 0; assert.ok(ACTS.give.hold(LETS_GO).swingS > 20); assert.ok(ACTS.give.hold(0.2).swingS < -10); assert.ok(lean('catch', LEANS) > 10); assert.ok(Math.abs(lean('catch', ACTS.catch.long)) < 0.5); assert.ok(ACTS.catch.long > LEANS);
});

test('a second press on the floor does not break off what the first one began', () => {
  const cubes = new Cubes(); const at = (t) => { cubes.read(t); let sum = 0; for (let i = 0; i < cubes.now.length; i += 4) sum += cubes.now[i]; return sum; }; cubes.wave(10, 10, 0, 5); const alone = [0.1, 0.2, 0.3, 0.4, 0.5].map(at); const both = new Cubes(); both.wave(10, 10, 0, 5); both.wave(14, 10, 0.05, 5); const now = (t) => { both.read(t); let sum = 0; for (let i = 0; i < both.now.length; i += 4) sum += both.now[i]; return sum; };
  [0.1, 0.2, 0.3, 0.4, 0.5].forEach((t, i) => assert.ok(now(t) >= alone[i], `${t}`)); both.read(9); assert.ok(both.now.every((v) => v === 0));
});
