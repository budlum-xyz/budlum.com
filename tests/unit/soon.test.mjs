import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { ACTS, HOLDS, Mood } from '../../src/soon/acts.ts';
import { aim, bent, petalsOf, Rig, SHUT } from '../../src/soon/blossom.ts';
import { Cubes } from '../../src/soon/cubes.ts';
import { Face, FACES, MIENS, PARTS } from '../../src/soon/face.ts';
import { marked, plan, read } from '../../src/soon/figure.ts';
import { BONE, BONES, HEAVEN, MANNERS, RUN, WALK, Walker } from '../../src/soon/gait.ts';
import { Stir } from '../../src/soon/light.ts';
import { degreesOf, FIRST, floorOf, following, gardenOf, GROUNDS, hueAt, petals, RING, skyOf, STEP } from '../../src/soon/look.ts';
import { chance, put, RAD } from '../../src/soon/math.ts';
import { Meadow, tintsOfBed } from '../../src/soon/meadow.ts';
import { away, BED, bedOf, beside, CELL, cubesOf, middle, OPEN, PERIOD, PLACES, placed, SIGNS, signOf, SPAN, sparkle, TIP, turned, WORD } from '../../src/soon/plan.ts';
import { HEART, LEAF, PETAL } from '../../src/soon/shapes.ts';
import { MOON } from '../../src/soon/sky.ts';
import { Spring, Track } from '../../src/soon/time.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const NAMES = ['lubo', 'bordo', 'green', 'white'];
const shapes = new Map();
const shapeOf = (name) => { if (!shapes.has(name)) { const raw = gunzipSync(readFileSync(`${root}src/soon/figures/${name}.gz`)); shapes.set(name, read(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))); } return shapes.get(name); };
const walkerOf = (name) => new Walker(shapeOf(name).head, MANNERS[name]);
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
  for (const name of NAMES) for (const speed of [14, WALK, RUN]) {
    const walker = walkerOf(name); const was = [null, null];
    go(walker, 5, { x: 0, z: speed }, (t) => walker.feet.forEach((foot, i) => { const at = world(walker, put(bone(walker, `foot${foot.side}`), walker.build.joints[`ball${foot.side}`])); if (t > 1 && foot.down) { was[i] ??= at; assert.ok(Math.hypot(at[0] - was[i][0], at[2] - was[i][2]) < 0.45, `${name} slides at ${speed}`); } else was[i] = null; if (t > 1) assert.ok(at[1] - walker.build.joints[`ball${foot.side}`][1] > -0.12, `${name} goes through the floor`); }));
    assert.ok(Math.abs(walker.speed - speed) < 0.5); assert.ok(walker.z > speed * 4);
  }
});

test('knees are soft: they bend a little, and a little more in a run', () => {
  const angle = (a, b) => Math.acos(Math.min(1, a.reduce((sum, v, i) => sum + v * b[i], 0) / Math.hypot(...a) / Math.hypot(...b))); const way = (a, b) => b.map((v, i) => v - a[i]);
  for (const name of NAMES) for (const [speed, most] of [[WALK, 27], [RUN, 44]]) {
    const walker = walkerOf(name); const { joints } = walker.build; go(walker, 4, { x: 0, z: speed }, () => { for (const side of ['L', 'R']) { const [upper, lower] = [bone(walker, `hip${side}`), bone(walker, `knee${side}`)]; const now = angle(way(put(upper, joints[`hip${side}`]), put(upper, joints[`knee${side}`])), way(put(lower, joints[`knee${side}`]), put(lower, joints[`ankle${side}`]))); const drawn = angle(way(joints[`hip${side}`], joints[`knee${side}`]), way(joints[`knee${side}`], joints[`ankle${side}`])); assert.ok((now - drawn) / RAD < most, `${name}: ${((now - drawn) / RAD).toFixed(1)} at ${speed}`); } });
  }
});

test('the layer in the middle stays straight, and the pages behind it open more than those before it when somebody runs', () => {
  for (const name of NAMES) {
    const most = (speed) => { const walker = walkerOf(name); const seen = { front: 0, back: 0, lean: 0 }; go(walker, 4, { x: 0, z: speed }, (t) => { if (t < 1) return; seen.front = Math.max(seen.front, walker.front.x / RAD); seen.back = Math.max(seen.back, walker.back.x / RAD); seen.lean = Math.max(seen.lean, Math.acos(Math.min(1, bone(walker, 'body')[5])) / RAD); }); return seen; };
    const [stands, walks, runs] = [most(0), most(WALK), most(RUN)]; assert.ok(walks.front < 8 && walks.back < 8, `${name}: walking they open a little, ${walks.front.toFixed(1)} and ${walks.back.toFixed(1)}`); assert.ok(walks.back > stands.back); assert.ok(runs.back > runs.front * 2, `${name}: ${runs.back.toFixed(1)} and ${runs.front.toFixed(1)}`); assert.ok(runs.back > walks.back * 2); assert.ok(walks.lean < 8 && runs.lean < 17, `${name}: ${walks.lean.toFixed(1)} and ${runs.lean.toFixed(1)}`);
  }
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

const guest = (more = {}) => ({ x: 0, z: 0, y: 0, eye: 37, seen: null, far: 150, eyeAt: [0, -150], ahead: 0, speed: 0, way: [0, 0], rest: 2, ...more });
const live = (meadow, from, seconds, who, each) => { let t = from; for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; const one = who(t - from); meadow.step(t, 1 / 60, one); each?.(t, one); } return t; };
const everybody = (meadow) => meadow['minds']; const garden = () => { const meadow = new Meadow(new Cubes(), new Stir(), 700); meadow.begin(1, 0, 0); return meadow; };
/** The edge of the bed ahead of the first place, on its left, where somebody has flowers round them. */
const EDGE = (() => { const [x, , z] = [0, 1, 2].map((k) => { const [bx, bz] = middle(0, 0); return [bx - 62, 0, bz - 62][k]; }); return { x, z }; })();

test('a bed is the sparkle in cubes: the same on both sides, lowest at its edge, with a flower on every cube but those round it', () => {
  assert.ok(Math.abs(sparkle(1, 0)) < 1e-9 && Math.abs(sparkle(0, -1)) < 1e-9); assert.ok(sparkle(0, 0) < -0.4 && sparkle(0.6, 0.6) > 0.2); const at = new Map(BED.map((one) => [`${one.x} ${one.z}`, one])); for (const { x, z, deep, high, flower } of BED) { assert.equal(at.get(`${-1 - x} ${z}`)?.deep, deep); assert.equal(at.get(`${z} ${x}`)?.deep, deep); assert.equal(flower, deep > 1); assert.ok(flower ? high > 3 && high < 9 : high < 2); }
  const [first] = BED; assert.deepEqual(beside(first).map((high) => high > 0).filter(Boolean).length > 0, true); assert.ok(PLACES.length > 50 && PLACES.every(({ x, z }) => at.get(`${x} ${z}`)?.flower)); assert.deepEqual([...new Set(PLACES.map((one) => one.row))].sort(), [0, 1, 2]);
  // Two flowers never stand on cubes that touch.
  for (const one of PLACES) for (const two of PLACES) if (one !== two) assert.ok(Math.hypot(one.x - two.x, one.z - two.z) >= 2);
});

test('beds lie on the floor like the petals of a cube, and between four of them one can walk through', () => {
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const [a, b, c, d] = turned(i, j); assert.equal(Math.abs(a * d - b * c), 1); const [x, z] = placed(i, j, 0, 0); assert.deepEqual(bedOf(x, z), [i, j]); assert.ok(away(...middle(i, j)) < -30); assert.ok(away(i * SPAN, j * SPAN) > 100, 'a place is free'); assert.ok(away((i + 0.5) * SPAN, j * SPAN) > 2.5 * CELL, 'and so are its gates'); }
  assert.ok(PERIOD - 2 * TIP >= 5); let open = 0; for (let r = 0; r < PERIOD; r++) for (let c = 0; c < PERIOD; c++) { const v = OPEN[r * PERIOD + c]; assert.ok([0, 0.32, 0.62, 1].some((one) => Math.abs(one - v) < 1e-6)); if (v) { open += 1; assert.ok(away((c + 0.5) * CELL, (r + 0.5) * CELL) > -CELL * 1.5, 'no cube is open under a bed'); } } assert.ok(open > 150 && open < 500, `${open}`);
});

test('straight ahead one reads the name of the brand, and every sign is thirteen cubes wide', () => {
  assert.equal([1, 2, 3, 4, 5, 6].map((j) => signOf(0, j)).join(''), 'budlum'); assert.equal(WORD.join(''), 'budlum'); assert.equal(signOf(0, 0), 'sparkle'); for (const [name, rows] of Object.entries(SIGNS)) { assert.equal(rows.length, 13, name); for (const row of rows) assert.match(row, /^[.#]{13}$/, name); assert.equal(cubesOf(name).length, rows.join('').replaceAll('.', '').length); }
  // Its left as one reads it is where x is more: the stem of the b.
  const b = cubesOf('b'); assert.ok(b.filter(([x]) => x === 6).length > b.filter(([x]) => x === -6).length);
});

test('the cubes under somebody go down like keys, and rise where they land', () => {
  const stir = new Stir(); stir.step(1, 0, 0, 1); assert.ok(stir.sunk(0, 0) > 0.99 && stir.sunk(5, 5) > 0.9); assert.equal(stir.sunk(40, 0), 0); assert.ok(stir.top(0, 0, 6) < 0.1); assert.equal(stir.top(60, 0, 6), 6); for (let t = 1; t < 2.2; t += 1 / 60) stir.step(t, 80, 0, 1); assert.equal(stir.sunk(0, 0), 0, 'and come up again behind them'); stir.step(3, 0, 0, 0); assert.equal(stir.sunk(0, 0), 0, 'nobody presses them out of the air');
  stir.wave(0, 0, 4, 1); let [near, far] = [0, 0]; for (let t = 4; t < 6.4; t += 1 / 60) { stir.step(t, 0, 0, 0); near = Math.max(near, stir.heave(12, 0)); far = Math.max(far, stir.heave(60, 0)); } assert.ok(near > far && far > 0.2, `${near} ${far}`); assert.equal(stir.heave(12, 0), 0); assert.equal(stir.rolls, false);
});

test('flowers stand on cubes of their own, always the same ones, and only those near somebody are there themselves', () => {
  const names = () => { const meadow = garden(); live(meadow, 1, 4, () => guest({ ...EDGE })); return everybody(meadow).filter((one) => !one.roams).map(({ bed, place, rig }) => [bed.i, bed.j, place, rig.kind.n, rig.kind.tint].join()).sort().join(' '); }; assert.equal(names(), names());
  const meadow = garden(); assert.equal(meadow.size, 0); const t = live(meadow, 1, 5, () => guest({ ...EDGE })); assert.ok(meadow.size > 12, `${meadow.size}`); const gone = meadow.round(EDGE.x, EDGE.z).reduce((n, bed) => n + [...bed.gone].reduce((m, v) => m + v.toString(2).replaceAll('0', '').length, 0), 0); assert.equal(gone, meadow.size, 'the place of each is empty meanwhile');
  live(meadow, t, 14, (u) => guest({ x: EDGE.x + u * RUN, z: EDGE.z, speed: RUN, way: [RUN, 0], rest: 0 }), () => assert.ok(meadow.size <= meadow.most)); for (const bed of meadow.round(EDGE.x, EDGE.z)) if (Math.hypot(bed.x - EDGE.x, bed.z - EDGE.z) < 200) assert.deepEqual([...bed.gone], [0, 0, 0], 'and full again when nobody is there');
});

test('the curious climb down when somebody stands still, come along, and never stand in the way of whoever watches', () => {
  const meadow = garden(); const { x, z } = EDGE; const seen = Math.PI; const looks = (more = {}) => guest({ x, z, seen, eyeAt: [x, z - 150], ...more }); let t = live(meadow, 1, 16, () => looks()); assert.ok(meadow.along > 0 && meadow.along <= 5, `${meadow.along}`); for (const { rig, roams } of everybody(meadow)) if (roams) assert.ok(away(rig.x.end, rig.z.end) > 0, 'they stand on the floor, not in a bed');
  const way = everybody(meadow).filter(({ rig, roams, leaving }) => { const [dx, dz] = [rig.x.end - x, rig.z.end - z]; return roams && !leaving && dz < -10 && Math.abs(dx) < -dz * 0.3; }); assert.equal(way.length, 0);
  t = live(meadow, t, 9, (u) => looks({ z: z + u * RUN, speed: RUN, way: [0, RUN], rest: 0, eyeAt: [x, z + u * RUN - 150] })); live(meadow, t, 4, () => looks({ z: z + 9 * RUN, eyeAt: [x, z + 9 * RUN - 150] })); assert.ok(everybody(meadow).every(({ rig, roams }) => !roams || Math.hypot(rig.x.end - x, rig.z.end - z - 9 * RUN) < 240), 'whoever is left behind goes home');
});

test('whoever walks through them takes the flowers along, and they stand up again', () => {
  const meadow = garden(); meadow.calm = true; let t = live(meadow, 1, 4, () => guest({ ...EDGE })); const one = everybody(meadow)[0]; const leans = () => Math.hypot(one.push[0].x, one.push[1].x); assert.ok(leans() < 5); const [x, z] = [one.rig.x.end, one.rig.z.end]; t = live(meadow, t, 0.5, () => guest({ x: x + 4, z, speed: WALK, way: [-WALK, 0], rest: 0 })); assert.ok(leans() > 24, `${leans()}`); live(meadow, t, 2, () => guest({ x: x + 50, z, rest: 0 })); assert.ok(leans() < 5, `${leans()}`);
});

test('whoever lands throws up those who stand near, and the cubes run out like a wave', () => {
  const cubes = new Cubes(); const meadow = new Meadow(cubes, new Stir(), 700); meadow.begin(1, 0, 0); const t = live(meadow, 1, 4, () => guest({ ...EDGE })); meadow.landed(t, EDGE.x, EDGE.z, 1); let lifted = 0; live(meadow, t, 1.5, () => guest({ ...EDGE }), (now) => { lifted = Math.max(lifted, ...everybody(meadow).map((one) => one.rig.pose(now).lift)); }); assert.ok(lifted > 3);
  const wave = new Cubes(); wave.wave(0.5, 0.5, 0, 6); const open = (at) => { wave.read(at); let n = 0; for (let i = 0; i < wave.now.length; i += 4) n += wave.now[i] ? 1 : 0; return n; }; assert.ok(open(0.05) < open(0.3)); assert.equal(open(3), 0);
  const step = new Cubes(); step.step(CELL * 3.5, CELL * 2.5, 0); step.read(0.3); assert.ok(step.now[(2 * 128 + 3) * 4] > 200);
});

test('nobody who is not seen keeps anything that is over', () => {
  const meadow = garden(); const bed = { add() { assert.fail('nobody is seen'); } }; const none = [0, 0, 0, 0]; live(meadow, 1, 40, () => guest({ ...EDGE }), (t) => meadow.give(bed, t, false, none, none, () => false)); assert.ok(meadow.size > 12); for (const { rig } of everybody(meadow)) for (const track of rig['line']) assert.ok(track['parts'].length < 60, `${track['parts'].length}`);
});

test('a book flies: it claps its covers and rises, never higher than it may, and comes down slowly on open ones', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); let high = 0; let claps = 0; let wide = 0; go(walker, 14, (t) => ({ x: 0, z: WALK, leap: t > 0.5 && (t * 2.4) % 1 < 0.04 }), () => { high = Math.max(high, walker.y); claps = Math.max(claps, walker.claps); }); assert.ok(claps > 5); assert.ok(high > 120 && high < HEAVEN + 30, `${name}: ${high.toFixed(0)}`);
    const from = walker.y; let slow = 0; go(walker, 1.6, { x: 0, z: WALK, held: true }, () => { wide = Math.max(wide, walker.back.x / RAD); slow = Math.max(slow, from - walker.y); }); assert.ok(wide > 30, `${name}: its covers are wings, ${wide.toFixed(0)}`); assert.ok(slow < 100, `${name}: ${slow.toFixed(0)}`); let landed = 0; go(walker, 6, { x: 0, z: 0 }, () => { landed += walker.landed ? 1 : 0; }); assert.equal(landed, 1); assert.equal(walker.y, 0); assert.equal(walker.claps, 0);
  }
});

test('every act begins and ends in the way they stand, bends no elbow further than it can, and shows only signs that are drawn', () => {
  const drawn = ['flower', 'shut', 'more', 'key', 'book', 'clock', 'bell', 'eye', 'word', 'pencil', 'heart', 'sparkle', 'stars'];
  for (const [name, act] of Object.entries(ACTS)) { const long = Math.min(act.long, 6); for (const t of act.stays ? [0] : [0, long]) for (const key of HOLDS) assert.ok(Math.abs(act.hold(t)[key] ?? 0) < 0.6, `${name}: ${key} at ${t}`); for (let t = 0; t < long; t += 0.02) { const hold = act.hold(t); assert.ok(act.mien(t) in MIENS, name); assert.ok(Math.abs(hold.bendS ?? 0) <= 41 && Math.abs(hold.bendB ?? 0) <= 41, name); assert.ok((hold.front ?? 0) < 41 && (hold.back ?? 0) < 41, name); } for (const [at, sign] of act.signs ?? []) { assert.ok(drawn.includes(sign)); assert.ok(at < long); } }
  for (const name of NAMES) for (const act of Object.keys(ACTS)) { const walker = walkerOf(name); go(walker, 0.5, { x: 0, z: 0 }); walker.do(act); const said = []; go(walker, 6, { x: 0, z: 0 }, () => { said.push(...walker.says); for (const v of walker.bones) assert.ok(Number.isFinite(v)); }); assert.ok(said.length > 0, `${act} shows a sign`); assert.equal(walker.acts, ACTS[act].stays ? act : null); go(walker, 0.4, { x: 0, z: WALK }); assert.equal(walker.acts === 'surprise' ? null : walker.acts, null, `${act}: whoever walks on does nothing else`); }
});

test('what they feel like has to do with where they stand', () => {
  const feels = (scene, seconds = 60) => { const mood = new Mood(chance(4)); const out = []; for (let rest = 0; rest < seconds; rest += 1 / 30) { const one = mood.step({ t: rest, rest, sign: null, along: 0, falls: false, alone: false, ...scene }); if (one) out.push(one); } return out; }; assert.equal(feels({ sign: 'heart' })[0], 'love'); assert.equal(feels({ sign: 'key' })[0], 'find'); assert.ok(['write', 'read'].includes(feels({ sign: 'b' })[0])); assert.equal(feels({ falls: true }, 1)[0], 'wonder'); assert.deepEqual(feels({ alone: true }), []); const all = feels({}, 70); assert.ok(new Set(all).size > 4); all.forEach((one, i) => assert.notEqual(one, all[i + 1]));
});

test('a face is only what is drawn: its own parts are pulled, and at rest nothing is', () => {
  for (const name of NAMES) {
    const shape = shapeOf(name); const face = FACES[name]; const bones = shape.bone.slice(); const under = marked({ ...shape, bone: bones }, face); const [ax, bx, ay, by] = plan(shape); const { head, place, on, normal } = shape; const parts = new Set(); let flat = 0;
    for (let i = 0; i < head.v; i++) { assert.equal(bones[i * 4 + 3] & 7, shape.bone[i * 4 + 3], 'its kind stays'); parts.add(bones[i * 4 + 3] >> 3); const [x, y, z] = [0, 1, 2].map((k) => (place[i * 3 + k] / 32767) * head.half + head.mid[k]); if (shape.bone[i * 4 + 3] === 1 && normal[i * 3 + 2] > 118 && Math.abs(z - head.book.front) < 0.01) { flat += 1; assert.ok(Math.abs(x * ax + bx - on[i * 2] / 65535) < 2e-3 && Math.abs(y * ay + by - on[i * 2 + 1] / 65535) < 2e-3, `${name}: the cover is painted flat`); } } assert.ok(flat > 100);
    for (const [i, part] of PARTS.entries()) { if (!face[part]) { assert.equal(under[i * 4 + 1], 900, `${name} has no ${part}`); continue; } const [left, low, right, high] = face[part]; assert.ok(left < right && low < high); assert.ok(under[i * 4 + 2] >= (right - left) / 2 && under[i * 4 + 3] >= (high - low) / 2); assert.ok(left > head.book.x[0] && right < head.book.x[1] && low > head.book.y[0] && high < head.book.y[1], `${name}: ${part} lies on the cover`); }
  }
  const face = new Face(); for (let i = 0; i < 60; i++) face.step(1 / 60, 'calm', 0); PARTS.forEach((_, i) => { assert.equal(face.bend[i * 4 + 3], 0); assert.deepEqual([...face.pull.subarray(i * 4, i * 4 + 2)], [1, 1]); }); for (let i = 0; i < 90; i++) face.step(1 / 60, 'surprise', 0); assert.ok(face.pull[8] < 0.8 && face.pull[9] > 1.8, 'a mouth that wonders is narrow and tall'); assert.ok(face.pull[1] > 1.1); for (let i = 0; i < 90; i++) face.step(1 / 60, 'wink', 0); assert.ok(face.pull[1] > 0.9 && face.pull[5] < 0.12, 'one eye is shut'); for (let i = 0; i < 90; i++) face.step(1 / 60, 'calm', 1); assert.ok(face.pull[1] < 0.1 && face.pull[5] < 0.1, 'and both when they blink');
});

test('every ground has its own sky, beds and flowers, and one follows the other', () => {
  const numbers = (one) => (Array.isArray(one) ? one.flatMap(numbers) : typeof one === 'object' ? Object.values(one).flatMap(numbers) : [one]); const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  for (const ground of GROUNDS) for (let hue = 0; hue < 360; hue += STEP) { const sky = skyOf(ground, hue); const garden_ = gardenOf(ground, hue); for (const v of [...numbers(sky), ...numbers(garden_)]) assert.ok(v >= -1e-9 && v <= 1.0001, `${ground} ${hue}: ${v}`); assert.equal(sky.small.length, RING.length); const { ground: floor } = floorOf(ground, hue); for (const { full, side, foot } of garden_.beds) { assert.ok(Math.abs(light(full) - light(floor)) > 0.08, 'a bed is seen on its floor'); assert.ok(light(full) > light(side) && light(side) > light(foot), 'and has light from above'); } assert.ok(Math.abs(light(sky.moon[1]) - light(sky.half)) > 0.12, `the sparkle is seen in its sky: ${ground} ${hue}`); }
  assert.deepEqual(GROUNDS.map(following), ['dark', 'colored', 'light']); assert.deepEqual(FIRST, { floor: 'dark', sky: 'dark', hue: 96 }); for (let hue = 0; hue < 360; hue += STEP) assert.equal(hueAt(degreesOf(hue)), hue); for (const floor of GROUNDS) { assert.equal(floorOf(floor, 96).ground[3], 1); assert.equal(petals('white', floor, 96).petal.length, 4); }
  assert.ok(Math.abs(Math.hypot(...MOON) - 1) < 1e-9 && MOON[2] > 0.9 && Math.abs(MOON[0]) < 1e-9, 'it stands straight ahead'); assert.equal(new Set([0, 1, 2, 3, 4, 5, 6].map((i) => tintsOfBed(i, 0)[2])).size, 7, 'no two beds beside each other have the same middle');
});

test('what is written over the world can be read there, at every place of the ring', () => {
  const css = readFileSync(`${root}src/soon/soon.css`, 'utf8'); const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const light = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const hsl = (h, s, l) => { const q = (s / 100) * Math.min(l / 100, 1 - l / 100); return [0, 8, 4].map((n) => { const k = (((n + h / 30) % 12) + 12) % 12; return l / 100 - q * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }); }; const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const [, low, high] = /l < ([\d.]+) \? 'dark' : l > ([\d.]+) \? 'light' : 'colored'/.exec(readFileSync(`${root}src/soon/main.ts`, 'utf8')) ?? []; assert.ok(low && high);
  // The palest and the darkest ground each set of signs may stand on.
  const grounds = { dark: [0, Number(low)], colored: [Number(low), Number(high)], light: [Number(high), 1] };
  for (const [on, range] of Object.entries(grounds)) { const rule = new RegExp(`\\[data-on='${on}'\\] \\{([^}]+)\\}`).exec(css)?.[1] ?? ''; const sign = /--sign: ([^;]+);/.exec(rule)?.[1] ?? ''; for (let hue = 0; hue < 360; hue += STEP) { const parts = /hsl\((?:calc\(var\(--hue\) ([-+]) ([\d.]+)\)|var\(--hue\)) ([\d.]+)% ([\d.]+)%\)/.exec(sign); const colour = parts ? hsl(hue + (parts[2] ? Number(`${parts[1]}${parts[2]}`) : 0), Number(parts[3]), Number(parts[4])) : [1, 3, 5].map((i) => parseInt(sign.slice(i, i + 2), 16) / 255); for (const grey of range) assert.ok(contrast(light(colour), light([grey, grey, grey])) >= 3, `${on} at ${hue}`); } }
});

test('a track goes on from where it is, and a spring comes to rest', () => {
  const track = new Track(0); track.to(0, 1, 10, 'l'); track.to(0.5, 1, 0, 'l'); assert.ok(Math.abs(track.at(0.5) - 5) < 0.01); assert.equal(track.at(2), 0); assert.equal(track.busy(1), true); assert.equal(track.busy(2), false); const spring = new Spring(0); spring.aim = 1; for (let i = 0; i < 240; i++) spring.step(1 / 60); assert.ok(Math.abs(spring.x - 1) < 0.001);
});

test('no shader steps down from a higher number to a lower one: that is not defined on every card', () => {
  for (const name of ['cubes', 'figure', 'flowers', 'light', 'signs', 'sky']) for (const [all, from, to] of readFileSync(`${root}src/soon/${name}.ts`, 'utf8').matchAll(/smoothstep\(([^,()]+), ([^,()]+), /g)) { if (/^-?[\d.]+$/.test(from) && /^-?[\d.]+$/.test(to)) assert.ok(Number(from) < Number(to), `${name}: ${all}`); else assert.ok(!(to.startsWith(`${from} - `)), `${name}: ${all}`); }
});

test('no page leads to the world at /soon/, no search finds it, and nothing of it is kept', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'public', 'index.html', 'scripts'], { cwd: root, encoding: 'utf8' }).split('\n').filter((name) => /\.(tsx?|mjs|js|css|html|svg|json|txt|xml)$/.test(name) && !name.startsWith('src/soon/')); for (const name of files) assert.doesNotMatch(readFileSync(root + name, 'utf8'), /["'`(/]soon\/?["'`)?#]/, name);
  const page = readFileSync(`${root}src/soon/index.html`, 'utf8'); assert.match(page, /<meta name="robots" content="noindex, nofollow" \/>/); assert.match(page, /script-src 'self';/); assert.doesNotMatch(page, /<a\b/);
});

test('nothing here is drawn anew: every picture is one that came out of the design file', () => {
  const pictures = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src/soon'], { cwd: root, encoding: 'utf8' }).split('\n').filter((name) => /\.(webp|png|jpe?g|svg|avif)$/.test(name) && existsSync(root + name)).map((name) => name.replace('src/soon/', '')).sort();
  assert.deepEqual(pictures, ['art/bloom.webp', 'art/cube.webp', 'art/petal.webp', 'art/signs.webp', 'art/sky.webp', ...NAMES.toSorted().flatMap((name) => [`figures/${name}-small.webp`, `figures/${name}.webp`]), 'ring.webp', 'stones.webp']); for (const name of ['sky', 'cubes']) assert.doesNotMatch(readFileSync(`${root}src/soon/${name}.ts`, 'utf8'), /cloud|ridge|mist|nebula/i, name);
});
