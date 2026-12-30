/**
 * The ground of the world: what it may do and what it may not. It may rise,
 * sink, come apart and come together; but it is the same for everybody who is
 * there, it never does it for no reason, and it shuts nobody in.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { Clock, ROUNDS } from '../../src/soon/clock.ts';
import { Cubes } from '../../src/soon/cubes.ts';
import { FACES } from '../../src/soon/face.ts';
import { read as figure } from '../../src/soon/figure.ts';
import { DASH, MANNERS, RUN, WALK, Walker } from '../../src/soon/gait.ts';
import { COVER, dawned, KEPT, Land, STEP, TOLD } from '../../src/soon/land.ts';
import { Stir } from '../../src/soon/light.ts';
import { driftOf, Edge, FIRSTS, gardenOf, gaze, GROWS, kept, KEEPS, lay, LOOKS, Places, Rift, strikeOf, TILE } from '../../src/soon/places.ts';
import { CELL, PERIOD, TIP } from '../../src/soon/plan.ts';
import { Raisings } from '../../src/soon/raise.ts';
import { read, write } from '../../src/soon/state.ts';
import { Town } from '../../src/soon/towers.ts';

const { head } = (() => { const raw = gunzipSync(readFileSync(fileURLToPath(new URL('../../src/soon/figures/lubo.gz', import.meta.url)))); return figure(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)); })();
const one = (c, r, more = {}) => ({ x: c * CELL, z: r * CELL, y: 0, fast: 0, rest: 9, ...more });
/** A page of somebody, whose clock says `w` when it begins. */
function page(w = 1000, bare = undefined) { const places = new Places(bare); const land = new Land(null, places.plan, lay, bare); const here = { land, places, w, t: 0, goes(seconds, people, calm = false, each) { for (let i = 0; i < Math.round(seconds * 60); i++) { this.t += 1 / 60; this.w += 1 / 60; const all = typeof people === 'function' ? people(i / 60) : people; land.begin(this.t, this.w, all[0].x, all[0].z, all, calm); each?.(all[0], i / 60); } return this; } }; return here; }
/** From every cube one gets to by single steps up, and down as far as one likes. */
function reached(land, from, out, most = 200000) { const seen = new Set([`${from}`]); const next = [from]; while (next.length && seen.size < most) { const [c, r] = next.pop(); if (out(c, r)) return true; const high = land.top(c, r); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const to = [c + i, r + j]; if (seen.has(`${to}`) || land.top(...to) > high + STEP) continue; seen.add(`${to}`); next.push(to); } } return false; }

test('where one arrives it is flat and nothing moves, and most of the world is as calm', () => {
  const { land } = page().goes(1, [one(0, 0)]); for (let r = -44; r < 44; r++) for (let c = -44; c < 44; c++) if (Math.hypot(c, r) < 44) { assert.equal(land.lies((c + 0.5) * CELL, (r + 0.5) * CELL), 0, `${c} ${r}`); if (Math.hypot(c, r) < 5) assert.ok(land.top(c, r) === 0 && land.whole(c, r)); } assert.equal(land.moves, 0);
  for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) assert.equal(gardenOf(i, j), 0); let flat = 0; let all = 0; for (let r = -240; r < 240; r += 3) for (let c = -240; c < 240; c += 3) { all += 1; if (Math.abs(land.lies((c + 0.5) * CELL, (r + 0.5) * CELL)) < 0.1) flat += 1; } assert.ok(flat / all > 0.68 && flat / all < 0.97, `${(flat / all).toFixed(2)} of it is flat`);
});

test('under the walls of the name, the face and the heart nothing gets up', () => {
  const town = new Town(false); const bare = (x, z, room) => { const near = town.round(x, z, room + 40).filter((w) => Math.hypot(w.x - x, w.z - z) < w.wide + room + 40); return near.length ? (px, pz) => near.some((w) => Math.hypot(px - w.x, pz - w.z) < w.wide) : null; };
  for (const wall of town.first) { const { land } = page(1000, bare).goes(0.2, [one(wall.x / CELL, wall.z / CELL)]); for (let a = 0; a < 40; a++) { const far = wall.wide * 0.9 * (a / 40); assert.equal(land.top(Math.floor((wall.x + far * wall.along[0]) / CELL), Math.floor((wall.z + far * wall.along[1]) / CELL)), 0, wall.name); } }
});

test('two pages have the same ground, whenever each of them came', () => {
  const people = [one(-118, 98, { fast: 0 }), one(2, 150, { y: 0 })]; const at = [[-118, 98], [-110, 92], [-100, 98], [0, 150], [0, 160], [2, 141]]; const early = page(5030).goes(9, people); const late = page(5036.5).goes(2.5, people); assert.ok(Math.abs(early.w - late.w) < 1e-6); for (const [c, r] of at) { assert.ok(Math.abs(early.land.top(c, r) - late.land.top(c, r)) < 0.6, `${c} ${r}: ${early.land.top(c, r)} and ${late.land.top(c, r)}`); assert.equal(early.land.slabsAt(c, r).length, late.land.slabsAt(c, r).length); }
  for (let k = 0; k < 200; k++) { const [c, r] = [(k * 7919) % 900 - 450, (k * 104729) % 900 - 450]; assert.equal(early.land.lies(c * CELL, r * CELL), late.land.lies(c * CELL, r * CELL)); }
});

test('one clock counts for all: it goes to that of whoever says it, a little at a time or at once, and round and round', () => {
  let now = 100; const clock = new Clock(() => now); assert.equal(clock.time, 100); clock.hear(900); assert.ok(Math.abs(clock.time - 900) < 1e-9); clock.hear(901, 0.016); assert.ok(clock.time > 900 && clock.time < 900.2); now += 50; assert.ok(Math.abs(clock.time - 950) < 0.2); clock.hear(ROUNDS - 1); clock.hear(1, 1); assert.ok(clock.time > ROUNDS - 1.1 || clock.time < 1.1, 'over the end of it');
  const state = { who: 1, air: false, held: false, x: 3, y: -77.5, z: 4, yaw: 0, speed: 0, leaps: 0, deeds: 0, act: null, gifts: [], clock: 1234.56 }; const bytes = write(state); assert.ok(bytes.length <= 32, `${bytes.length} bytes`); const back = read(bytes); assert.ok(Math.abs(back.y + 77.5) < 0.02, 'whoever is down in a cleft is down there for all'); assert.ok(Math.abs(back.clock - 1234.56) < 0.011); assert.equal(read(write({ ...state, clock: undefined, y: 5 })).clock, undefined);
});

test('whoever goes over the cleft has a way under their feet, at every pace, and behind them it comes apart', () => {
  for (const fast of [WALK, RUN, DASH]) { const here = page().goes(2, [one(0, 126)]); let z = 126; let least = 0; here.goes((66 * CELL) / fast, () => { z += fast / 60 / CELL; return [one(0, z, { fast, rest: 0 })]; }, false, (who) => { least = Math.min(least, here.land.floor(who.x, who.z, 0)); }); assert.ok(least > -2.6, `${fast}: ${least.toFixed(1)}`); here.goes(3, [one(0, 200)]); assert.ok(here.land.floor(0, 158 * CELL, 0) < -10 * CELL, 'and there is nothing where nobody is'); }
  const two = page().goes(4, [one(0, 138), one(0, 178)]); for (let r = 143; r < 174; r++) assert.ok(two.land.floor(0.5 * CELL, (r + 0.5) * CELL, 0) > -1, 'two on both sides have all of it');
});

test('out of every hollow a way leads that one can walk', () => {
  for (const [name, c, r, round] of [['rift', ...FIRSTS.rift, 160], ['well', ...FIRSTS.well, 30]]) { const { land } = page().goes(5, [one(c, r, { y: -60 })]); let deepest = [c, r]; for (let j = -round; j <= round; j += 2) for (let i = -round; i <= round; i += 2) if (land.top(c + i, r + j) < land.top(...deepest)) deepest = [c + i, r + j]; assert.ok(land.top(...deepest) < -5 * CELL, name); assert.ok(reached(land, deepest, (a, b) => land.top(a, b) > -0.5), name); }
  const places = new Places(); let found = 0; for (const spot of places.plan(-1400, -1400, 1400, 1400)) { if (!(spot instanceof Rift) || found > 6) continue; found += 1; const fake = { top: (a, b) => (spot.lies(a, b) ?? 0) * CELL }; let deepest = [spot.c, spot.r]; for (let j = -90; j <= 90; j++) for (let i = -90; i <= 90; i++) if (fake.top(spot.c + i, spot.r + j) < fake.top(...deepest)) deepest = [spot.c + i, spot.r + j]; assert.ok(reached(fake, deepest, (a, b) => fake.top(a, b) >= 0), `${spot.c} ${spot.r}`); } assert.ok(found > 1);
});

test('the stair comes together under whoever climbs it, one cube higher each time, and leads to the top', () => {
  const here = page(); const { stair } = here.places; const [c, r] = FIRSTS.stair; let a = -Math.PI / 2 - 0.28 * 26 - 0.5; let y = 0; const fast = WALK * 1.6; const at = () => [c + Math.cos(a) * 10.6, r + Math.sin(a) * 10.6]; here.goes(2, () => [one(...at())]); let falls = 0; for (let i = 0; i < 60 * 14 && y < stair.top[1] - 1; i++) { a += fast / 60 / (10.6 * CELL); here.goes(1 / 60, [one(...at(), { y, fast, rest: 0 })]); const [px, pz] = at(); const high = here.land.floor(px * CELL, pz * CELL, y); if (high < y - 1.5 * CELL) falls += 1; y = high; } assert.equal(falls, 0); assert.ok(Math.abs(y - stair.top[1]) < 1, `${y} of ${stair.top[1]}`);
  here.goes(8, [one(c, r, { y: stair.top[1] })]); assert.ok(here.land.shown(c * CELL, r * CELL).threads.some(({ to }) => to[1] > 700), 'and the star answers'); here.goes(4, [one(c, r + 60)]); assert.equal(here.land.slabsAt(c + 10, r).length, 0, 'nobody is on it any more');
});

test('at the edge the floor is there when a foot comes down, and whoever is under it is lifted out', () => {
  const [c, r] = [40, FIRSTS.edge[1] - 60]; const here = page().goes(1.5, [one(c, r)]); assert.ok(here.land.lies(c * CELL, r * CELL) <= -Edge.DEEP * CELL); let least = 0; let z = r; here.goes(3.5, (late) => { const fast = Math.min(DASH, 60 + 80 * late); z += fast / 60 / CELL; return [one(c, z, { fast, rest: 0 })]; }, false, (who) => { least = Math.min(least, here.land.floor(who.x, who.z, 0)); }); assert.ok(least > -3, `${least}`); assert.ok(here.land.top(c, r) < -60, 'behind them it is light again');
  let y = -Edge.DEEP * CELL; const deep = page().goes(0.5, [one(c, r, { y: 400 })]); for (let i = 0; i < 60 * 6; i++) { deep.goes(1 / 60, [one(c, r, { y })]); y = deep.land.floor(c * CELL, r * CELL, y); } assert.ok(y > -1, `${y}`);
});

test('the field gets up when the star looks at it, for everybody at the same time, and one can walk on it all the while', () => {
  const [c, r] = FIRSTS.tide; const when = Array.from({ length: 1000 }, (_, i) => i / 10).find((t) => gaze(t).there > 0.9 && Math.abs(gaze(t).x / CELL - c) < 2); assert.ok(when !== undefined); const here = page(LOOKS * 40 + when - 7).goes(1, [one(c, r)]); assert.ok(here.land.top(c, r) <= CELL + 0.1); here.goes(6.4, [one(c, r)]); assert.ok(here.land.top(c, r) > 4.5 * CELL, `${here.land.top(c, r)}`); let steep = 0; for (let j = -24; j < 24; j++) for (let i = -24; i < 24; i++) if (Math.abs(here.land.top(c + i, r + j) - here.land.top(c + i + 1, r + j)) > STEP) steep += 1; assert.ok(steep < 48 * 48 * 0.1, `${steep}`);
  here.goes(12, [one(c, r)]); assert.ok(here.land.top(c, r) <= CELL + 0.1); const calm = page(LOOKS * 40 + when - 7).goes(7.4, [one(c, r)], true); assert.ok(calm.land.top(c, r) < 2 * CELL, 'and whoever wants less of it has less');
});

test('a garden goes up with whoever rests in it, and does not come down on anybody', () => {
  const { c, r } = new Places().rising; const here = page(); let y = 0; here.goes(3, () => [one(c, r, { rest: 0.5 })]); assert.equal(here.places.rising.lift, 0, 'somebody who only goes by'); for (let i = 0; i < 60 * 14; i++) { here.goes(1 / 60, [one(c, r, { y })]); y = here.land.floor(c * CELL, r * CELL, y); } assert.ok(y > 80, `${y}`); assert.ok(here.land.top(c, r) < -CELL, 'one sees what was under it'); assert.ok(here.land.slabsAt(c, r).length === 1);
  const below = [one(c, r, { y: here.land.floor(c * CELL, r * CELL, 0) })]; here.goes(14, below); assert.ok(here.places.rising.lift > below[0].y + 104, `${here.places.rising.lift}`); here.goes(16, [one(c, r + 40)]); assert.equal(here.places.rising.lift, 0); assert.equal(here.land.top(c, r), 0);
});

test('whoever comes while a garden is up finds it up, and it stops well over the head of whoever is under it', () => {
  const { c, r } = new Places().rising; const far = one(c - 60, r); const late = page(); late.goes(1, [far]); const up = one(c, r, { y: 90 }); late.goes(0.1, [far, up]); assert.ok(late.places.rising.lift > 85, `${late.places.rising.lift}`); assert.ok(late.land.floor(c * CELL, r * CELL, 90) > 85); const flying = page().goes(0.1, [far, one(c, r, { y: 90, flies: true })]); assert.ok(flying.places.rising.lift < 1, 'whoever flies by says nothing of it');
  const thick = Math.max(...late.land.slabsAt(c, r).map(({ low, high }) => high - low)); const under = one(c, r, { y: -thick }); let least = 1e9; late.goes(20, [far, under], false, () => { least = Math.min(least, ...late.land.slabsAt(c, r).map(({ low }) => low)); }); assert.ok(least - under.y > 42, `${least - under.y} over their feet`); late.goes(20, [far]); assert.equal(late.places.rising.lift, 0);
});

test('where the clock goes on by a leap nothing of before is left, and what fell from the star does not glow for ever', () => {
  let found = null; for (let b = -3; b <= 3 && !found; b++) for (let a = -3; a <= 3 && !found; a++) for (let hour = 1; hour < 6 && !found; hour++) { const it = strikeOf(a, b, hour); if (!it) continue; const here = page(it.at - 1).goes(0.5, [one(it.c - 30, it.r)]); const next = here.places.next(it.at - 1, it.x, it.z, 20); if (next && next.at === it.at) found = it; } assert.ok(found);
  const from = [one(found.c - 30, found.r)]; const here = page(found.at + 6).goes(4, from); const key = [Math.floor(found.x / CELL), Math.floor(found.z / CELL)]; const glows = () => { here.land.gather(from[0].x, from[0].z, () => true); const { data, many } = here.land; for (let i = 0; i < many; i++) if (data[i * TOLD] === key[0] && data[i * TOLD + 1] === key[1]) return data[i * TOLD + 13]; return 0; };
  assert.ok(here.land.top(...key) > CELL); const bright = glows(); assert.ok(bright > 0.1, `${bright}`); let last = bright; here.goes(20, from, false, () => { last = glows(); }); assert.ok(last < 0.02, `${last} is left of ${bright}`);
  here.w = found.at + 9000; here.goes(15, from); assert.equal(here.land.top(...key), page(here.w).goes(0.2, from).land.top(...key));
});

test('a cube is heavy: it does not jump, and it comes to rest a little too far', () => {
  const here = page().goes(1, [one(0, -90)]); const [c, r] = [0, FIRSTS.well[1]]; let was = here.land.top(c, r); let most = 0; let over = 0; here.goes(6, [one(c, r)], false, () => { const now = here.land.top(c, r); most = Math.max(most, Math.abs(now - was)); over = Math.min(over, now); was = now; }); assert.ok(most < 2.4, `${most}`); assert.ok(was < -8 * CELL && over < was + 0.01);
});

test('what falls from the star falls seldom, for all at once, and stays for a while as a hill in flower', () => {
  let many = 0; for (let hour = 0; hour < 60; hour++) for (let a = -2; a < 2; a++) { const strike = strikeOf(a, 1, hour); if (!strike) continue; many += 1; assert.deepEqual(strike, strikeOf(a, 1, hour)); assert.ok(strike.at >= 0 && Math.floor(strike.c / TILE) >= a - 1 && Math.floor(strike.c / TILE) <= a + 1); } assert.ok(many > 60 && many < 240, `${many}`);
  const places = new Places(); let next = null; let t = 7000; while (!next) { places.plan(-512, -512, 512, 512).forEach((spot) => spot.name === 'fallen' && spot.step({ t, dt: 0, people: [], calm: false })); next = places.next(t, 0, 0, 2400); t += 20; } const here = page(next.at - 1).goes(0.5, [one(next.c + 20, next.r)]); assert.equal(here.land.top(next.c, next.r), here.land.lies((next.c + 0.5) * CELL, (next.r + 0.5) * CELL)); here.goes(12, [one(next.c + 20, next.r)]); assert.ok(here.land.top(next.c, next.r) >= 2 * CELL); const after = page(next.at + GROWS + 5).goes(0.2, [one(next.c + 20, next.r)]); assert.equal(after.land.top(next.c, next.r), 0);
});

test('what is painted is all of the ground, once', () => {
  for (const [c, r] of [[0, 0], [3, 150], [-50, 60], [20, 440]]) {
    const here = page().goes(1, [one(c, r)]); here.land.gather(c * CELL, r * CELL, () => true); const { data, many, cubes } = here.land; const at = new Uint8Array(200 * 200); for (let i = 0; i < many; i++) { const [c0, r0, wide, long] = data.subarray(i * TOLD, i * TOLD + 4); const high = data[i * TOLD + 8]; assert.ok(Number.isFinite(high)); if (i >= cubes) assert.equal(high, 0); if (here.land.hanging.some((s) => !s.own && s.c === c0 && s.r === r0 && Math.abs(s.high - high) < 0.01)) continue; for (let b = Math.max(r0, r - 100); b < Math.min(r0 + long, r + 100); b++) for (let a = Math.max(c0, c - 100); a < Math.min(c0 + wide, c + 100); a++) at[(b - r + 100) * 200 + a - c + 100] += 1; } assert.ok(at.every((n) => n === 1), `at ${c} ${r}`);
  } assert.ok(KEPT >= 512);
});

test('nothing under a cube is bare: wherever one has gone there are blocks with nothing on them, and none of the floor', () => {
  const here = page().goes(3, [one(0, 150, { y: -100 })]); here.land.gather(0, 150 * CELL, () => true); const { data, cubes } = here.land; const covers = new Set(); for (let i = 0; i < cubes; i++) { const high = data[i * TOLD + 8]; const cover = data[i * TOLD + 10]; if (high < -3 * CELL && Math.abs(data[i * TOLD + 1] - 158) < 20 && Math.abs(data[i * TOLD]) < 140) { covers.add(cover); assert.notEqual(cover, COVER.cube, `${data[i * TOLD]} ${data[i * TOLD + 1]}`); } } assert.deepEqual([...covers], [COVER.plain]);
});

test('the ground comes to whoever lands, ring after ring, and it is under them at once', () => {
  const here = page().goes(0.5, [one(0, 0)]); here.land.dawn = { x: 0, z: 0, t: here.t }; let early = 0; here.goes(0.2, [one(0, 0)], false, () => { assert.ok(Math.abs(here.land.top(0, 0)) < 0.01); early = Math.min(early, here.land.top(12, 0)); }); assert.ok(early < -2 * CELL); here.goes(4, [one(0, 0)]); assert.equal(here.land.dawn, null); assert.equal(here.land.top(12, 0), 0); assert.ok(dawned(0) > 2 * CELL && dawned(2) > 500);
});

test('rare things are rare, and the same for all', () => {
  let sum = 0; for (let t = 0; t < KEEPS; t++) sum += kept(t) > 0.01 ? 1 : 0; assert.ok(sum > 20 && sum < KEEPS * 0.03); let passes = 0; for (let t = 0; t < 8400; t += 10) if (driftOf(t, 0)) passes += 1; assert.ok(passes / 840 > 0.1 && passes / 840 < 0.3); assert.ok(TIP < PERIOD / 2);
});

test('one walks straight on over the blocks, down and up again, without a leap, and only a little more slowly than where it is flat', () => {
  for (const [name, c, r, yaw, seconds] of [['over the cleft', 40, 100, 0, 8], ['askew', 30, 110, 0.6, 8], ['out of it', 30, 158, 0, 4], ['over the well', 0, -160, 0, 8]]) for (const [pace, fast] of [['walks', WALK], ['runs', RUN]]) {
    const land = new Land(null, new Places().plan, lay); let t = 0; const lubo = new Walker(head, MANNERS.lubo, 5, FACES.lubo); lubo.floors = (x, z, y) => land.floor(x, z, y); lubo.x = c * CELL; lubo.z = r * CELL; const picture = () => { t += 1 / 60; land.begin(t, 1000 + t, lubo.x, lubo.z, [{ x: lubo.x, z: lubo.z, y: lubo.y, fast: lubo.speed, rest: lubo.rest, flies: lubo.air }]); }; for (let i = 0; i < 60; i++) picture(); lubo.base = land.floor(lubo.x, lubo.z, name === 'out of it' ? 1e4 : 0); lubo.place(lubo.x, lubo.z, yaw); const [x0, z0] = [lubo.x, lubo.z]; let deepest = 0; let was = null;
    for (let i = 0; i < seconds * 60; i++) { picture(); lubo.tired = 0; lubo.base = land.floor(lubo.x, lubo.z, lubo.y); lubo.step(1 / 60, { x: Math.sin(yaw) * fast, z: Math.cos(yaw) * fast }); const post = land.hit(lubo.x, lubo.z, Math.max(lubo.y, land.floor(lubo.x, lubo.z, lubo.y)), 7); if (post) { lubo.x = post.x; lubo.z = post.z; } assert.equal(lubo.air, false, `${name} ${pace}: nobody falls`); assert.notEqual(lubo.acts, 'climb'); const seen = lubo.y + lubo.lag.x; if (was !== null) assert.ok(Math.abs(seen - was) < 2.6, `${name} ${pace}: they jolt by ${(seen - was).toFixed(1)}`); was = seen; deepest = Math.min(deepest, lubo.y); }
    const way = ((lubo.x - x0) * Math.sin(yaw) + (lubo.z - z0) * Math.cos(yaw)) / (fast * seconds); assert.ok(way > 0.84 && way < 0.985, `${name} ${pace}: ${way.toFixed(2)}`); if (name !== 'out of it') assert.ok(deepest < -6 * CELL, `${name}: ${deepest}`); }
});

test('whoever comes down on something opens what they stand on, as far as it goes on, and nothing that lies under it', () => {
  const here = page(); const { stair } = here.places; const [c, r] = FIRSTS.stair; const [x, y, z] = stair.top; here.goes(3, [one(c, r, { y })]); const above = here.land.spreads(x, z, y, 6); assert.ok(above.length > 40); assert.ok(above.every(({ up, high }) => up && Math.abs(high - y) < CELL * 1.6), 'up there it is what hangs'); const below = here.land.spreads(x, z, 0, 6); assert.ok(below.length > 100 && below.every(({ up }) => !up), 'and down here the floor'); assert.deepEqual([below[0].c, below[0].r, below[0].d], [c, r, 0]);
  /* It ends where what they stand on does. */ const wide = here.land.spreads(x, z, y, 40); assert.ok(Math.max(...wide.map(({ d }) => d)) < 15 && wide.length < 500, `${wide.length}`);
  const cubes = new Cubes(); cubes.over(above, 0, 6); cubes.read(0.3); assert.ok(cubes.above(c, r) > 0.8); const at = ((((r % 128) + 128) % 128) * 128 + (((c % 128) + 128) % 128)) * 4; assert.equal(cubes.now[at], 0, 'the floor under them stays shut'); cubes.over(below, 0.3, 6); cubes.read(0.6); assert.ok(cubes.now[at] > 200); cubes.read(5); assert.equal(cubes.above(c, r), 0);
  /* On what Lubo has built as well, and beside it nothing. */ const all = new Raisings(); const land = new Land(); land.raised = all; let t = 0; for (const k of [0, 1, 2, 3]) all.draw(t, k, 0, 99); for (let i = 0; i < 180; i++) { t += 1 / 60; all.step(t, 1 / 60); } land.begin(t, t, 0, 0); const on = land.spreads(1.5 * CELL, 0.5 * CELL, all.top(1, 0), 7); assert.deepEqual(on.map((one_) => one_.c).sort(), [0, 1, 2, 3]); assert.ok(on.every(({ up, r: row }) => up && row === 0));
  /* A wave lifts only what is as high as where it began. */ const stir = new Stir(); stir.wave(0, 0, 0, 1, 60); stir.step(0.15); assert.ok(stir.heave(3, 3, 60) > 0.2); assert.equal(stir.heave(3, 3, 0), 0);
});

test('the crown stands where the floor is not done, also when somebody comes to it, and one gets up there and away again', () => {
  const [c, r] = FIRSTS.crown; for (const [i, j] of [[6, -6], [0, -14], [20, 0], [0, 15]]) { const { land, places } = page().goes(3, [one(c + i, r + j)]); const shut = places.crown.lies(c + i, r + j); assert.ok(shut > 0); assert.ok(Math.abs(land.top(c + i, r + j) - shut * CELL) < 0.1, `${i} ${j}: ${land.top(c + i, r + j)}`); assert.equal(land.lies((c + i + 0.5) * CELL, (r + j + 0.5) * CELL), shut * CELL); }
  for (const [seconds, rests] of [[3, false], [9, true]]) { const { land, places } = page().goes(seconds, [one(c, r)]); if (rests) assert.ok(places.crown.open.x > 0.9); assert.ok(reached(land, [c, r], (x, z) => places.crown.lies(x, z) === null && Math.hypot(x - c, z - r) > 14), 'nobody is shut in'); }
});

test('up on the stair it is a garden, and what hangs there is painted as one', () => {
  const here = page(); const { stair } = here.places; const [c, r] = FIRSTS.stair; const [, y] = stair.top; here.goes(3, [one(c, r, { y })]).land.gather(c * CELL, r * CELL, () => true); const { data, cubes } = here.land; let n = 0; for (let i = 0; i < cubes; i++) if (Math.abs(data[i * TOLD + 8] - y) < 0.1) { n += 1; const out = { cover: 0, open: -1, flower: -1, kind: -1, glow: 0 }; stair.look(data[i * TOLD], data[i * TOLD + 1], y, out); assert.ok(Math.abs(data[i * TOLD + 11] - out.open) < 1e-6 && Math.abs(data[i * TOLD + 12] - out.flower - 2 * (out.kind + 1)) < 1e-5, `${[...data.slice(i * TOLD, i * TOLD + TOLD)]}`); } assert.ok(n > 40, `${n}`);
});

test('whatever hangs loose is a card as large as a cube of the floor, and no block', () => {
  let n = 0; for (const [c, r] of [FIRSTS.rift, FIRSTS.stair, FIRSTS.rising, FIRSTS.edge, FIRSTS.crown, [0, 560]]) { const { land } = page().goes(4, [one(c, r)]); for (const { size, made } of land.shown(c * CELL, r * CELL).loose) { n += 1; assert.equal(made, 2); assert.ok(size <= CELL + 1e-9, `${size}`); } } assert.ok(n > 300, `${n}`);
});
