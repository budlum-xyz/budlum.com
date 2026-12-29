/** What the pages are drawn with: his flower and how it lives, his signs, the pointer, and the colours of the ring. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { GREEN, GROUNDS, readLook, ring, snap, STEP, turnGround, turnInk, writeLook } from '../../src/look/look.ts';
import { bent, inside, LONG, PETAL, petalsOf, SHUT } from '../../src/own/flower.ts';
import { aim, Flowers, kindOf, onLand, Rig } from '../../src/own/living.ts';
import { pointer } from '../../src/own/pointer.ts';
import { numberOf } from '../../src/own/shapes.ts';
import { BLOOM, SIGNS } from '../../src/own/signs.ts';
import { curve, Track } from '../../src/own/time.ts';
import { chance } from '../../src/soon/math.ts';

/** Every end and handle of a path that is written with absolute commands. */
const points = (d) => {
  const out = []; let x = 0; let y = 0;
  for (const [, kind, rest] of d.matchAll(/([MLHVCQAZ])([^MLHVCQAZ]*)/g)) {
    const n = (rest.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
    if (kind === 'H') for (const v of n) out.push([x = v, y]); else if (kind === 'V') for (const v of n) out.push([x, y = v]);
    else if (kind === 'A') for (let i = 0; i < n.length; i += 7) out.push([x = n[i + 5], y = n[i + 6]]);
    else for (let i = 0; i < n.length; i += 2) out.push([x = n[i], y = n[i + 1]]);
  }
  return out;
};
const bounds = (all) => { const [x, y] = [all.map((p) => p[0]), all.map((p) => p[1])]; return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) }; };
const stand = { x: 100, y: 300, s: 1, stem: 200, bend: 0, rx: 12, ry: 0 };
const people = (count, here = true) => Array.from({ length: count }, (_, i) => ({ id: `somebody ${i}`, kind: kindOf(i), here }));

test('a petal is the one he draws in a cube, from its middle to its corner', () => {
  assert.ok(Math.abs(LONG - Math.hypot(92, 92)) < 0.01); const { top, bottom, left, right } = bounds(PETAL.filter((_, i) => i % 3 === 0)); assert.ok(Math.abs(top + LONG) < 0.2 && Math.abs(bottom) < 0.01); assert.ok(Math.abs(left + right) < 0.01, 'both sides of it are alike');
});

test('the line of a petal is as wide on every side of it, from the finest there is', () => {
  const along = (outline, count) => { const out = []; for (let i = 0; i + 3 < outline.length; i += 3) for (let k = 0; k < count; k++) { const u = k / count; const v = 1 - u; out.push([0, 1].map((q) => v ** 3 * outline[i][q] + 3 * v * v * u * outline[i + 1][q] + 3 * v * u * u * outline[i + 2][q] + u ** 3 * outline[i + 3][q])); } return out; };
  const edge = along(PETAL, 400); for (const line of [3.4, 4, 5.5, 7.5]) for (const [x, y] of along(inside(line), 24)) { const far = Math.min(...edge.map(([a, b]) => Math.hypot(a - x, b - y))); assert.ok(Math.abs(far - line) < 0.12, `${line}: ${far.toFixed(2)} at ${x.toFixed(1)} ${y.toFixed(1)}`); }
  assert.deepEqual(inside(30), [], 'a line wider than the petal leaves nothing of it');
});

test('four, eight or sixteen of them stand round the middle, one as far from the next as all others', () => {
  for (const n of [4, 8, 16]) { const turned = petalsOf(n).map((petal) => petal.angle % 360).sort((a, b) => a - b); assert.equal(turned.length, n); turned.forEach((angle, i) => assert.equal(angle, turned[0] + (i * 360) / n)); }
  assert.equal(bent(24, 1), 24); assert.equal(bent(24, 0), SHUT, 'closed they all stand up');
});

test('a flower comes up on its stem, then its middle is there, and only then its petals open', () => {
  for (const kind of [kindOf(0), kindOf(2), kindOf(3)]) {
    const rig = new Rig(kind, stand).gone(); const under = rig.pose(0); assert.deepEqual([under.up, under.there, under.heart], [0, 0, 0]); rig.grow(0, stand); const first = {};
    for (let t = 0; t < 3; t += 0.02) { const now = rig.pose(t); if (now.up > 0.3) first.stem ??= t; if (now.heart > 0.7) first.heart ??= t; if (now.bends.some((bend) => bend < 70)) first.petal ??= t; if (now.bends.every((bend) => bend < 50)) first.all ??= t; }
    assert.ok(first.stem < first.petal && first.heart < first.petal && first.petal < first.all, JSON.stringify(first));
    const open = rig.pose(4); assert.deepEqual([open.up, open.there, open.head, open.heart].map((v) => Math.round(v * 100)), [100, 100, 100, 100]); open.bends.forEach((bend, i) => assert.ok(Math.abs(bend - open.petals[i].lift) < 0.01)); assert.ok(!rig.busy(4));
  }
});

test('whoever goes keeps their plant: the flower closes into itself and stands where it stood', () => {
  for (const count of [1, 2, 3, 4, 9]) {
    const stands = onLand(count, 1080); const flowers = new Flowers(); flowers.set(people(count), stands, 0, { grown: true }); flowers.set(people(count, false), stands, 1); assert.equal(flowers.size, count);
    people(count).forEach(({ id }, i) => { const pose = flowers.find(id).pose(9); assert.ok(pose.bends.every((bend) => Math.abs(bend - SHUT) < 0.01), 'a bud'); assert.deepEqual([flowers.find(id).x.at(9), flowers.find(id).y.at(9), pose.up], [stands[i].x, stands[i].y, 1]); assert.ok(pose.rx > 40, 'it looks up'); });
    // And when they are back it opens again.
    flowers.set(people(count), stands, 10); for (const { id } of people(count)) { const rig = flowers.find(id); assert.ok(rig.pose(14).bends.every((bend, i) => Math.abs(bend - rig.petals[i].lift) < 0.01)); }
  }
});

test('a flower looks where the pointer is, in every direction, and further the further it is', () => {
  const [up, side] = aim(0, 0, 1); assert.equal(side, 0); assert.ok(aim(0, -200, 1)[0] > up + 20 && aim(0, 200, 1)[0] < up - 20); assert.ok(aim(200, 0, 1)[1] > 30 && aim(-200, 0, 1)[1] < -30);
  assert.ok(aim(300, 0, 1)[1] > aim(80, 0, 1)[1] && Math.abs(aim(9000, 0, 1)[1]) <= 48.001, 'and never turns away'); const [rx, ry] = aim(150, -150, 1); assert.ok(rx > up && ry > 0);
});

test('a hop leaves the ground and comes down where it was meant to', () => {
  for (const [dx, dy] of [[60, 0], [-60, 0], [0, 40], [0, -40], [50, -30]]) { const rig = new Rig(kindOf(0), stand); const land = rig.hop(0, dx, dy); let highest = 0; for (let t = 0; t < land; t += 0.01) highest = Math.max(highest, rig.pose(t).lift); assert.ok(highest > 60, `${highest}`); const end = rig.pose(land + 1); assert.equal(end.lift, 0); assert.deepEqual([rig.x.at(land + 1), rig.y.at(land + 1)], [stand.x + dx, stand.y + dy]); assert.deepEqual([end.wide, end.high, end.lean].map((v) => Math.round(v * 1000)), [1000, 1000, 0]); }
});

test('nobody jumps: a head turns on from where it is, whatever comes in between, and whoever was not seen for a while breathes on', () => {
  /** Two thirds of a minute at sixty pictures a second, with a pointer that goes about and is gone again, or with rests of minutes in which nobody looks. Returns the most that anything turned between two pictures. */
  const story = (seed, rests) => {
    const next = chance(seed); const flowers = new Flowers(true); let t = 100; flowers.set(people(5), onLand(5, 400), t, { grown: true }); let pointer = null; let aims = [200, 100]; let was = null; let due = t + 9; const most = { head: 0, breath: 0 };
    for (let i = 0; i < 2400; i++) {
      t += 1 / 60; let rested = false; if (rests && t > due && !flowers.busy(t - 1 / 60)) { t += 60 + next() * 300; due = t + 12; rested = true; }
      if (!rests && t % 6 < 4) { if (i % 40 === 0) aims = [next() * 400, next() * 200]; const [x, y] = pointer ? [pointer.x + (aims[0] - pointer.x) * 0.16, pointer.y + (aims[1] - pointer.y) * 0.16] : aims; const fast = pointer ? Math.hypot(x - pointer.x, y - pointer.y) / Math.max(0.008, t - pointer.at) : 0; pointer = { x, y, speed: pointer ? pointer.speed * 0.6 + fast * 0.4 : 0, at: t }; }
      flowers.step(t, { pointer, plays: true }); const now = new Map(flowers.poses(t).map(({ id, pose }) => [id, pose]));
      if (was) for (const [id, pose] of now) { const had = was.get(id); most.head = Math.max(most.head, Math.abs(pose.rx - had.rx), Math.abs(pose.ry - had.ry)); if (rested) most.breath = Math.max(most.breath, Math.abs(pose.lean - had.lean), Math.abs(pose.leaves[0].turn - had.leaves[0].turn)); } was = now;
    }
    return most;
  };
  for (let seed = 0; seed < 24; seed++) { const { head } = story(seed, false); assert.ok(head < 28, `story ${seed}: a head turns ${head.toFixed(1)} degrees at once`); const { head: later, breath } = story(seed + 100, true); assert.ok(later < 28, `story ${seed + 100}: ${later.toFixed(1)} degrees`); assert.ok(breath < 0.7, `story ${seed + 100}: after a rest it stands ${breath.toFixed(2)} degrees further`); }
});

test('two who stand beside each other talk, and one speaks at a time', () => {
  const flowers = new Flowers(); flowers.set(people(2), onLand(2, 1080), 0, { grown: true }); const [a, b] = people(2).map(({ id }) => flowers.find(id)); const speaks = (rig, t) => { const { bends } = rig.pose(t); return bends.filter((bend, i) => bend - rig.petals[i].lift > 6).length > bends.length / 2; }; let one = 0; let both = 0; let faced = 0;
  for (let t = 0; t < 60; t += 0.04) { flowers.step(t); const [x, y] = [speaks(a, t), speaks(b, t)]; if (x || y) one += 1; if (x && y) both += 1; if (a.pose(t).ry > 20 && b.pose(t).ry < -20) faced += 1; } assert.ok(one > 60, `they spoke in ${one} pictures`); assert.ok(both < one * 0.12, `both at once in ${both} of ${one}`); assert.ok(faced > 100, `they faced each other in ${faced}`);
});

test('everybody has a flower of their own, stands on the grass, and none stands on another', () => {
  assert.deepEqual(kindOf(numberOf('0xab')), kindOf(numberOf('0xab'))); assert.ok(new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(kindOf(numberOf(`0x${i}`))))).size >= 8);
  for (const count of [1, 2, 3, 4, 5, 6, 9, 14, 24, 60]) {
    const all = onLand(count, 1080); assert.equal(all.length, count); assert.deepEqual(onLand(count, 1080), all, 'the same group is the same picture');
    for (const [i, one] of all.entries()) { assert.ok(one.x > 60 && one.x < 1020 && one.y > 20 && one.y < 520, `${count}: ${one.x} ${one.y}`); for (const two of all.slice(i + 1)) assert.ok(Math.hypot(one.x - two.x, (one.y - two.y) * 1.7) > 50, `${count}: too near`); assert.ok(one.x < 500 ? one.ry > 0 : one.x > 580 ? one.ry < 0 : true, 'they turn to the middle'); }
  }
});

test('what moves goes where it is told, and what is said later takes over from where it is', () => {
  for (const name of ['l', 'o', 'io', 's', 'd', 'i', 'b', 'bb', 'up', 'dn']) { assert.equal(curve(name, 0), 0); assert.equal(curve(name, 1), 1); }
  const track = new Track(0); track.to(0, 1, 100, 'l'); assert.equal(track.at(0.5), 50); track.to(0.5, 1, 0, 'l'); assert.ok(Math.abs(track.at(0.5) - 50) < 0.01 && Math.abs(track.at(1) - 25) < 0.01); assert.equal(track.end, 0); assert.ok(track.busy(1.4) && !track.busy(1.6)); assert.equal(track.now(2), 0);
});

test('every colour of the ring is as light and as strong as the green, and his purple is across from it', () => {
  assert.equal(ring(GREEN), '#98ae89'); assert.equal(ring(272), '#9d89ae'); const read = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)]; const l = (high + low) / 2; return [(high - low) / (1 - Math.abs(2 * l - 1)), l]; };
  const [strength, light] = read(ring(GREEN)); for (let hue = 0; hue < 360; hue += STEP) { const [s, l] = read(ring(hue)); assert.ok(Math.abs(s - strength) < 0.02 && Math.abs(l - light) < 0.01, `${hue}`); } assert.equal(GREEN % STEP, 0); assert.equal(snap(-5), 0); assert.equal(snap(359), 0); assert.equal(snap(100), 96);
});

test('nothing is ever written in the colour it stands on', () => {
  for (const ground of GROUNDS) for (const ink of GROUNDS) { if (ground === ink) continue; let look = { ground, ink, hue: 144 }; assert.deepEqual(readLook(writeLook(look)), look); for (const turn of [turnGround, turnInk, turnInk, turnGround, turnGround]) { const next = turn(look); assert.notEqual(next.ground, next.ink); assert.notDeepEqual(next, look); look = next; } }
  // The first cube leads from ground to ground, each as it is drawn; the second leaves the ground alone, and what it chose stays for as long as it can be read.
  const walk = (look, ...turns) => writeLook(turns.reduce((now, turn) => turn(now), look)); const black = readLook('dark');
  assert.deepEqual([walk(black, turnGround), walk(black, turnGround, turnGround), walk(black, turnGround, turnGround, turnGround)], ['colored', 'light', 'dark']);
  for (const ground of GROUNDS) { const own = readLook(ground); assert.equal(turnInk(own).ground, ground); assert.equal(walk(own, turnInk, turnInk), ground); }
  assert.deepEqual([walk(readLook('light'), turnInk), walk(readLook('light'), turnInk, turnGround), walk(readLook('light'), turnInk, turnGround, turnGround)], ['light-c', 'dark-c', 'colored']);
  assert.equal(readLook('light-96-w'), null); assert.equal(readLook('purple'), null); assert.equal(writeLook({ ground: 'dark', ink: 'light', hue: GREEN }), 'dark');
});

test('every sign lies on its paper of a hundred', () => {
  for (const [name, { body = [], line = [], full, rest }] of Object.entries(SIGNS)) { const all = [...body, ...line, full, rest].filter(Boolean); assert.ok(all.length, name); for (const d of all) { assert.match(d, /^M/, name); const { left, right, top, bottom } = bounds(points(d)); assert.ok(left >= -14 && top >= -14 && right <= 108 && bottom <= 108, `${name}: ${left} ${top} ${right} ${bottom}`); } }
  // What switches on and off is his flower of eight.
  assert.equal(BLOOM.petals.length, 2); assert.ok(BLOOM.heart.startsWith('M'));
});

test('a closed eye is the open one without its upper half', () => {
  const [open, shut] = [bounds(points(SIGNS.eye.full)), bounds(points(SIGNS.shut.full))]; for (const side of ['left', 'right']) assert.ok(Math.abs(open[side] - shut[side]) < 0.8, side); assert.ok(Math.abs(open.bottom - shut.bottom) < 0.8); assert.ok(shut.top > (open.top + open.bottom) / 2 - 4);
});

test('the pointer touches with the sharp end of his sign for a word, above on the left, and its round part hangs under it', () => {
  for (const kind of ['point', 'press']) {
    const { svg, x, y } = pointer(kind, '#000000', '#ffffff', '#98ae89'); const side = Number(/width="(\d+)"/.exec(svg)?.[1]); const [left, top, wide] = /viewBox="([^"]+)"/.exec(svg)[1].split(' ').map(Number); const all = points(/<path d="([^"]+)"/.exec(svg)[1]).map(([a, b]) => [((a - left) / wide) * side, ((b - top) / wide) * side]);
    const tip = all.reduce((best, point) => (point[0] + point[1] < best[0] + best[1] ? point : best)); assert.ok(Math.hypot(tip[0] - x, tip[1] - y) < 1.2, `${tip} and ${x} ${y}`); const middle = [bounds(all).right, bounds(all).bottom]; assert.ok(middle[0] > x + 15 && middle[1] > y + 15); assert.equal(svg.includes('fill="#98ae89"'), kind === 'press', 'over what can be pressed it is filled');
  }
  const text = pointer('text', '#000000', '#ffffff', '#98ae89'); const { left, right, top, bottom } = bounds(points(/d="([^"]+)"/.exec(text.svg)[1])); assert.ok(Math.abs((left + right) / 2 - text.x) < 0.5 && Math.abs((top + bottom) / 2 - text.y) < 0.5);
});
