import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { aim, bent, petalsOf, Rig, SHUT } from '../../src/soon/blossom.ts';
import { read } from '../../src/soon/figure.ts';
import { CELL, Cubes } from '../../src/soon/floor.ts';
import { BONE, BONES, MANNERS, RUN, WALK, Walker } from '../../src/soon/gait.ts';
import { degreesOf, FIRST, floorOf, following, GROUNDS, hueAt, petals, skyOf, STEP } from '../../src/soon/look.ts';
import { put, RAD } from '../../src/soon/math.ts';
import { Meadow } from '../../src/soon/meadow.ts';
import { HEART, LEAF, PETAL } from '../../src/soon/shapes.ts';
import { cubeOf, SIDE } from '../../src/soon/sky.ts';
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
    const [stands, walks, runs] = [most(0), most(WALK), most(RUN)]; assert.ok(walks.front < 5 && walks.back < 5, `${name}: walking they open a little`); assert.ok(walks.back > stands.back); assert.ok(runs.back > runs.front * 2.5, `${name}: ${runs.back.toFixed(1)} and ${runs.front.toFixed(1)}`); assert.ok(runs.back > walks.back * 2); assert.ok(walks.lean < 6 && runs.lean < 12);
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

const guest = (more = {}) => ({ x: 0, z: 0, y: 0, eye: 37, room: 0, seen: null, speed: 0, way: [0, 0], rest: 2, ...more });
const live = (meadow, from, seconds, who, each) => { let t = from; for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; const one = who(t - from); meadow.step(t, 1 / 60, one); each?.(t, one); } return t; };
const everybody = (meadow) => meadow['minds'];

test('the same flowers live on the same part of the floor every time, and never more than there is room for', () => {
  const places = () => { const meadow = new Meadow(new Cubes(), 400, 190); meadow.begin(1, 0, 0, 1); return everybody(meadow).map(({ stand, rig }) => [stand.x, stand.z, rig.kind.n, rig.kind.tint].join()).join(' '); }; assert.equal(places(), places());
  const meadow = new Meadow(new Cubes(), 320, 110); meadow.begin(1, 0, 0, 1); const kinds = new Set(everybody(meadow).map((one) => one.rig.kind.n)); assert.ok(kinds.has(4) && kinds.has(8)); live(meadow, 1, 20, (t) => guest({ z: t * RUN, speed: RUN, way: [0, RUN], rest: 0 }), () => assert.ok(meadow.size <= 110)); assert.ok(meadow.size > 25);
});

test('nobody stays between somebody and those who watch them, and some come closer when nobody moves', () => {
  const meadow = new Meadow(new Cubes(), 400, 190); meadow.begin(1, 0, 0, 1); const before = meadow.near(0, 0, 60); const t = live(meadow, 1, 14, () => guest({ seen: Math.PI })); assert.ok(meadow.near(0, 0, 60) > before);
  const way = everybody(meadow).filter(({ rig, asleep, leaving }) => { const [x, z] = [rig.x.end, rig.z.end]; return !asleep && !leaving && Math.hypot(x, z) < 150 && z < 0 && Math.abs(x) < -z * 0.45; }); assert.equal(way.length, 0, `${way.length} at ${t.toFixed(0)}`);
});

test('nobody stands before what is to be read, and whoever is not seen keeps nothing that is over', () => {
  const meadow = new Meadow(new Cubes(), 400, 190); meadow.covers = (x, z) => Math.abs(x) < 70 && Math.abs(z) < 60; meadow.begin(1, 0, 0, 1); const bed = { add() { assert.fail('nobody is seen'); } }; const none = [0, 0, 0, 0]; live(meadow, 1, 40, () => guest(), (t) => meadow.give(bed, t, false, none, none, () => false));
  assert.ok(meadow.size > 60); for (const { rig } of everybody(meadow)) { assert.ok(!meadow.covers(rig.x.end, rig.z.end)); for (const track of rig['line']) assert.ok(track['parts'].length < 60, `${track['parts'].length}`); }
});

test('whoever stands before what is opened to be read makes room for it', () => {
  const meadow = new Meadow(new Cubes(), 400, 190); meadow.begin(1, 0, 0, 1); const looks = () => guest({ seen: Math.PI, ahead: 0 }); const corner = (x, z) => x < -16 && x > -110 && z > -90 && z < 60; const there = () => everybody(meadow).filter(({ rig, leaving }) => !leaving && corner(rig.x.end, rig.z.end)).length;
  const t = live(meadow, 1, 3, looks); assert.ok(there() > 2, `${there()}`); meadow.covers = corner; live(meadow, t, 6, looks); assert.equal(there(), 0);
});

test('whoever is passed on the way between somebody and those who watch them bows aside, and stands up again', () => {
  const meadow = new Meadow(new Cubes(), 400, 190); meadow.calm = true; meadow.begin(1, 0, 0, 1); let t = live(meadow, 1, 4, () => guest()); const one = everybody(meadow).filter(({ rig, leaving }) => !leaving && Math.hypot(rig.x.end, rig.z.end) < 200).sort((a, b) => b.rig.stem.end * b.rig.s.end - a.rig.stem.end * a.rig.s.end)[0]; const leans = () => Math.hypot(one.push[0].x, one.push[1].x); assert.ok(leans() < 5);
  const [x, z] = [one.rig.x.end, one.rig.z.end]; t = live(meadow, t, 0.6, () => guest({ x: x + 2, z: z + 70, seen: Math.PI, far: 148, rest: 0 })); assert.ok(leans() > 34, `${leans()}`); live(meadow, t, 2, () => guest({ x: x + 70, z: z + 70, seen: Math.PI, far: 148, rest: 0 })); assert.ok(leans() < 5, `${leans()}`);
});

test('a flower steps aside for whoever runs at it', () => {
  const meadow = new Meadow(new Cubes(), 400, 190); meadow.begin(1, 0, 0, 1); let t = live(meadow, 1, 5, () => guest()); let hit = 0; const run = 9; t = live(meadow, t, run, (u) => guest({ x: u * RUN * 0.6, z: u * RUN * 0.8, speed: RUN, way: [RUN * 0.6, RUN * 0.8], rest: 0 }), (now, one) => { for (const { rig, asleep, born } of everybody(meadow)) if (!asleep && now > born + 1.5 && Math.hypot(rig.x.at(now) - one.x, rig.z.at(now) - one.z) < 4.5) hit += 1; }); assert.ok(hit < 60, `${hit} pictures in ${run * 60}`);
});

test('whoever lands wakes and throws up those who stand near, and the cubes run out like a wave', () => {
  const cubes = new Cubes(); const meadow = new Meadow(cubes, 400, 190); meadow.begin(1, 0, 0, 1); const t = live(meadow, 1, 5, () => guest()); meadow.landed(t, 0, 0, 1); let lifted = 0; live(meadow, t, 1.5, () => guest(), (now) => { lifted = Math.max(lifted, ...everybody(meadow).map((one) => one.rig.pose(now).lift)); }); assert.ok(lifted > 3);
  const wave = new Cubes(); wave.wave(0.5, 0.5, 0, 6); const open = (at) => { wave.read(at); let n = 0; for (let i = 0; i < wave.now.length; i += 4) n += wave.now[i] ? 1 : 0; return n; }; assert.ok(open(0.05) < open(0.3)); assert.equal(open(3), 0);
  const step = new Cubes(); step.step(CELL * 3.5, CELL * 2.5, 0); step.read(0.3); assert.ok(step.now[(2 * 128 + 3) * 4] > 200);
});

test('every sky is the ground of the site folded up, and one ground follows the other', () => {
  for (const sky of GROUNDS) for (let hue = 0; hue < 360; hue += STEP) { const { steps, cubes } = skyOf(sky, hue); assert.deepEqual(cubes, floorOf(sky, hue)); assert.deepEqual(steps[3], cubes.ground, `${sky} ${hue}`); }
  assert.deepEqual(GROUNDS.map(following), ['dark', 'colored', 'light']); assert.deepEqual(FIRST, { floor: 'dark', sky: 'dark', hue: 96 }); for (let hue = 0; hue < 360; hue += STEP) assert.equal(hueAt(degreesOf(hue)), hue);
  for (const floor of GROUNDS) { assert.equal(floorOf(floor, 96).ground[3], 1); assert.equal(petals('white', floor, 96).petal.length, 4); }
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
  for (const name of ['figure', 'floor', 'flowers', 'keys', 'sky']) for (const [all, from, to] of readFileSync(`${root}src/soon/${name}.ts`, 'utf8').matchAll(/smoothstep\(([^,()]+), ([^,()]+), /g)) { if (/^[\d.]+$/.test(from) && /^[\d.]+$/.test(to)) assert.ok(Number(from) < Number(to), `${name}: ${all}`); else assert.ok(!(to.startsWith(`${from} - `)), `${name}: ${all}`); }
});

test('no page leads to the world at /soon/, no search finds it, and nothing of it is kept', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'public', 'index.html', 'scripts'], { cwd: root, encoding: 'utf8' }).split('\n').filter((name) => /\.(tsx?|mjs|js|css|html|svg|json|txt|xml)$/.test(name) && !name.startsWith('src/soon/')); for (const name of files) assert.doesNotMatch(readFileSync(root + name, 'utf8'), /["'`(/]soon\/?["'`)?#]/, name);
  const page = readFileSync(`${root}src/soon/index.html`, 'utf8'); assert.match(page, /<meta name="robots" content="noindex, nofollow" \/>/); assert.match(page, /script-src 'self';/); assert.doesNotMatch(page, /<a\b/);
});

test('every direction of the sky belongs to one cube, and what lies side by side does so there', () => {
  const at = (yaw, up) => cubeOf([Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)]);
  for (let yaw = 0; yaw < 360; yaw += 7) for (let up = 1; up < 90; up += 4) { const [side, column, row] = at(yaw * RAD, up * RAD); assert.ok(side >= 0 && side < 5); for (const v of [column, row]) assert.ok(v >= 0 && v < SIDE); if (side < 4) assert.ok(row >= SIDE / 2, 'over the horizon'); }
  // Whoever turns to the right sees the columns count up, on all four sides.
  for (const yaw of [0, 90, 180, 270]) assert.ok(at((yaw - 12) * RAD, 0.1)[1] > at((yaw + 12) * RAD, 0.1)[1], `${yaw}`);
});

test('nothing in the sky or on the floor is made of clouds: only what is drawn for the brand', () => {
  for (const name of ['sky', 'floor']) assert.doesNotMatch(readFileSync(`${root}src/soon/${name}.ts`, 'utf8'), /cloud|ridge|mist/i, name);
});
