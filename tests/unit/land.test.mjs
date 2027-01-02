/**
 * The land all wallets share, and the garden of a group that lies over the same
 * ground: where somebody's lot is, here and on budlum.xyz; that nobody is moved
 * when a layer opens or shuts; that two pages mean the same place, however far
 * out it is; and what goes on on a lot while its owner is away.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readPlays, saysPlays } from '../../src/garden/plays.ts';
import { layersOf, read as tabs, restOf, write as address } from '../../src/garden/tabs.ts';
import { DEEDS } from '../../src/soon/acts.ts';
import { calledOf, EXAMPLES, LISTED } from '../../src/soon/examples.ts';
import { Layers } from '../../src/soon/layers.ts';
import { at, flowersOf, lived, pairs, partOf, rests, seedOf } from '../../src/soon/lives.ts';
import { areaOf, canTake, FAR, gathered, heardOf, HOME, inArea, isHome, keyOf, placeFor, readSought, saidOf, saidSpot, spotOf, spreads, TEAM } from '../../src/soon/lots.ts';
import { CELL, PERIOD, SPAN } from '../../src/soon/plan.ts';
import { Plots, REACHES, SIGNS_OF } from '../../src/soon/plots.ts';
import { read, shortOf, write } from '../../src/soon/state.ts';

const of = (n) => `0x${createHash('sha256').update(`budlum ${n}`).digest('hex')}`;
const lot = (n, x, y, more = {}) => ({ address: of(n), x, y, role: 'validator', name: null, ...more });
/** The land as an app has it, which says what it was asked. */
const landOf = (lots, more = {}) => { const asked = []; return { asked, lots: async (from, to) => { asked.push([from, to]); return lots.filter((one) => one.x >= from.x && one.x <= to.x && one.y >= from.y && one.y <= to.y); }, find: async (who) => lots.find((one) => one.address === who) ?? null, ...more }; };
const settles = () => new Promise((done) => { setImmediate(done); });
/** Where somebody stands in the painted world who is in the middle of a lot. */
const middle = ({ i, j }) => [i * SPAN, j * SPAN];

test('a wallet has the same cube here and on budlum.xyz, and the neighbour who was there first keeps it', () => {
  // Worked out by the code of that site, which has the same list in its own tests.
  for (const [n, x, y] of [[0, -89, 19], [1, 43, 51], [2, -39, 80], [3, 30, -43], [4, -41, 59], [5, 13, -66], [6, -68, -28], [7, 49, 74], [8, -66, -25], [9, -54, -6]]) assert.deepEqual(placeFor(of(n)), { x, y });
  const taken = new Set(); const all = []; for (let n = 0; n < 400; n++) { const spot = placeFor(createHash('sha256').update(`wallet ${n}`).digest('hex'), (one) => !taken.has(keyOf(one))); assert.ok(canTake(spot) && !taken.has(keyOf(spot))); taken.add(keyOf(spot)); all.push(`${spot.x},${spot.y}`); }
  assert.equal(createHash('sha256').update(all.join(' ')).digest('hex'), 'bab822f9fc857e96e630cb7a7a29b35da5e21a0530e749a291f6b73c310ed105');
});

test('the examples are those of budlum.xyz, each at its own cube, and on our own land stand those of the team and nobody else', () => {
  assert.equal(EXAMPLES.length, 112); assert.equal(createHash('sha256').update(LISTED).digest('hex'), '9e012d015490db7b56365d516bdc3e4faba7bc63a91ed0be4a04502abcb5b05f');
  assert.equal(new Set(EXAMPLES.map(keyOf)).size, EXAMPLES.length); const team = new Set(TEAM.map(keyOf)); assert.ok(EXAMPLES.every((one) => one.example && canTake(one) !== team.has(keyOf(one)))); assert.equal(EXAMPLES.filter((one) => team.has(keyOf(one))).length, team.size); assert.ok(TEAM.every(isHome)); assert.equal(HOME.right - HOME.left + 1, 64); assert.equal(HOME.high - HOME.low + 1, 36);
  // Over each of them stands what that page calls it, or its address.
  const names = EXAMPLES.map(calledOf); for (const name of ['Ayaz', 'Beyza', 'At\u00f6lye', 'Ma\u011faza']) assert.ok(names.includes(name), name); assert.equal(calledOf({ name: null, address: `0x${'ab'.repeat(32)}` }), '0xabab\u2026abab'); assert.ok(names.every((name) => name.length));
});

test('there is no cube 0, and what somebody writes to go somewhere is read as that page writes it', () => {
  for (const n of [-999_999, -2, -1, 0, 1, 41, 999_998]) assert.equal(heardOf(saidOf(n)), n); assert.equal(heardOf(0), null); assert.equal(saidSpot({ x: 0, y: -1 }), '1, -1');
  for (const [text, x, y] of [['44, 20', 43, 19], ['44 20', 43, 19], [' -5,7 ', -5, 6], ['x 12 y -3', 11, -3], ['X: 12, Y: 9', 11, 8], ['\u22125;+7', -5, 6], ['999999/-999999', 999_998, -999_999]]) assert.deepEqual(readSought(text), { spot: { x, y } }, text);
  for (const text of ['', '   ', '0, 4', '4, 0', '9999999, 1']) assert.equal(readSought(text), null, text); assert.deepEqual(readSought(of(3).toUpperCase().replace('0X', '0x')), { address: of(3) }); assert.deepEqual(readSought(of(3).slice(2)), { address: of(3) }); assert.deepEqual(readSought('Zeynep'), { name: 'Zeynep' }); assert.deepEqual(readSought('0x12'), { name: '0x12' });
});

test('from above it is the map of that page: what is right there is right here, and up is ahead', () => {
  // The camera looks along +z, and then -x is on its right.
  const [i, j] = areaOf({ x: 5, y: 9 }); const [right] = areaOf({ x: 6, y: 9 }); const [, up] = areaOf({ x: 5, y: 10 }); assert.equal(right, i - 1); assert.equal(up, j + 1);
  for (const spot of [{ x: 0, y: -1 }, { x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: -1 }, { x: FAR, y: -FAR }]) assert.deepEqual(spotOf(...areaOf(spot)), spot);
  // The point where four cubes meet lies in the middle of a garden of flowers.
  const round = [[0, 0], [0, -1], [-1, -1], [-1, 0]].map(([x, y]) => areaOf({ x, y })); assert.deepEqual(round.reduce(([a, b], [c, d]) => [a + c / 4, b + d / 4], [0, 0]), [0.5, 0.5]);
  // And the cubes of the team are the face they are there, not one in a mirror: two eyes that open outwards over a mouth.
  const seen = TEAM.map((one) => { const [i, j] = areaOf(one); return [-i, -j, one.role]; }); const [left, top] = [0, 1].map((axis) => Math.min(...seen.map((one) => one[axis]))); const face = Array.from({ length: 7 }, () => Array(12).fill('.')); for (const [x, y, role] of seen) face[y - top][x - left] = role === 'validator' ? 'o' : '#';
  assert.deepEqual(face.map((row) => row.join('')), [
    '.#........#.',
    'o##......##o',
    '#.#......#.o',
    '#.#......#.#',
    '#.#......#.#',
    '###.#..#.###',
    '.#...##...#.',
  ]);
});

test('the lots of a garden lie side by side where everybody arrives, and whoever comes later moves nobody', () => {
  const all = Array.from({ length: 300 }, (_, n) => gathered(n)); assert.equal(new Set(all.map(String)).size, 300); assert.deepEqual(all[0], [0, 0]);
  for (let n = 1; n < all.length; n++) assert.ok(all.slice(0, n).some(([i, j]) => Math.abs(i - all[n][0]) + Math.abs(j - all[n][1]) === 1), `the lot of ${n} touches none`);
  for (const many of [1, 2, 5, 9, 10, 26, 300]) assert.equal(Math.max(...all.slice(0, many).flat().map(Math.abs)), spreads(many));
  const layers = new Layers(); const garden = Array.from({ length: 7 }, (_, n) => lot(n, 0, 0, { seat: n })); layers.opens(garden, null, 0, 0); const before = new Map(layers.lays(0, 0).map((one) => [one.address, `${one.i} ${one.j}`]));
  // One of them leaves and another one comes: the others stay where they are.
  layers.opens([...garden.filter((one) => one.seat !== 2), lot(9, 0, 0, { seat: 9 })], null, 0, 0); for (const one of layers.lays(0, 0)) if (before.has(one.address)) assert.equal(before.get(one.address), `${one.i} ${one.j}`);
  assert.equal(layers.spot(0, 0), null, 'side by side there is no land they would be on');
});

test('whoever stands on somebody\'s lot goes along with it, when the land opens over the garden and when it shuts', async () => {
  const layers = new Layers(); const garden = [lot(0, 0, 0), lot(1, 0, 0), lot(2, 0, 0)]; const spots = new Map([[of(0), { x: 812_345, y: -7 }], [of(1), { x: -400_000, y: 9 }]]); const net = landOf([lot(0, 812_345, -7), lot(1, -400_000, 9)], { at: (who) => spots.get(who) ?? null });
  layers.opens(garden, null, 0, 0); layers.lays(0, 0); const [x, z] = middle(layers.of(of(1))); layers.lays(x, z);
  assert.equal(layers.opens(garden, net, x + 31, z - 12), true); layers.lays(x, z); assert.deepEqual(middle(layers.of(of(1))), [x, z], 'their lot is where they stand'); assert.deepEqual(layers.spot(x + 31, z - 12), spots.get(of(1)));
  // Whoever of them has no word on the chain stands where their address says.
  assert.deepEqual(spotOf(...Object.values(layers.of(of(2))).map((v, k) => v + [layers.home.i, layers.home.j][k])), placeFor(of(2)));
  layers.opens(garden, null, x, z); assert.deepEqual(middle(layers.of(of(1))), [x, z]);
  // Without a layer it is the same clearing of the same world, and nobody lives in it.
  const { home } = layers; assert.equal(layers.opens(null, null, x, z), false); assert.deepEqual(layers.home, home); assert.deepEqual(layers.lays(x, z), []); assert.equal(layers.alone, true);
});

test('whoever stands where it was only reckoned that they live is where they do once that is known, unless they have gone on', () => {
  let turn = 0; const spots = new Map(); const net = landOf([], { at: (who) => spots.get(who) ?? null, turn: () => turn }); const garden = [lot(0, 0, 0), lot(1, 0, 0)]; const said = { x: 44, y: 20 }; const knows = (spot) => { spots.set(of(1), spot); turn += 1; };
  const begins = () => { spots.clear(); const layers = new Layers(); layers.opens(garden, null, 0, 0); layers.lays(0, 0); const [x, z] = middle(layers.of(of(1))); layers.lays(x, z); layers.opens(garden, net, x, z); layers.news(x, z); layers.lays(x, z); assert.deepEqual(layers.spot(x, z), placeFor(of(1))); return [layers, x, z]; };
  const [layers, x, z] = begins(); assert.equal(layers.news(x, z), false); knows(said); assert.equal(layers.news(x + 20, z - 30), true); assert.deepEqual(layers.spot(x, z), said); layers.lays(x, z); assert.deepEqual(middle(layers.of(of(1))), [x, z]); assert.equal(layers.here(x, z).address, of(1));
  // From then on it is their lot that goes elsewhere, and not whoever stands on it.
  knows({ x: 90, y: 90 }); assert.equal(layers.news(x, z), false); assert.deepEqual(layers.spot(x, z), said); layers.lays(x, z); assert.notDeepEqual(middle(layers.of(of(1))), [x, z]);
  const [other, a, b] = begins(); knows(said); assert.equal(other.news(a + SPAN, b), false); assert.deepEqual(other.spot(a, b), placeFor(of(1)));
  // Somebody who comes before it is known where they live begins in the middle, and that is their lot then.
  spots.clear(); const first = new Layers(); first.opens(null, net, 0, 0); assert.equal(first.of(of(1)), null); first.waits(of(1)); knows(said); assert.equal(first.news(0, 0), true); assert.deepEqual(first.spot(0, 0), said);
});

test('where nobody knows more of a wallet than its address the page still knows where its own lot is', () => {
  const layers = new Layers(); layers.opens(null, landOf([], { at: (who) => (who === of(4) ? { x: 20_000, y: 20_001 } : null) }), 0, 0); assert.deepEqual(layers.of(of(4)), { i: -20_000, j: 20_002 }); assert.equal(layers.of(of(5)), null);
  layers.goes({ i: -20_000, j: 20_002 }); assert.deepEqual(layers.of(of(4)), { i: 0, j: 0 }); assert.deepEqual(layers.spot(0, 0), { x: 20_000, y: 20_001 });
});

test('an example makes room for whoever really lives there, and nobody has two lots', async () => {
  const layers = new Layers(); const shown = lot(20, 100, 100, { example: true }); const net = landOf([shown, lot(1, 100, 100), lot(2, 101, 100), lot(21, 103, 100, { example: true })]); layers.opens([lot(2, 0, 0), lot(3, 0, 0)], net, 0, 0); layers.goes({ i: -100, j: 101 }); layers.asksFor(0, 0, 0); await settles();
  const there = layers.lays(0, 0); assert.deepEqual(there.map((one) => one.address).sort(), [of(1), of(2), of(21)].sort()); assert.ok(!there.some((one) => one.address === shown.address));
});

test('the land is asked for round whoever walks, no further than it goes, and again when something is another', async () => {
  let changed = () => undefined; const net = landOf([lot(1, FAR, FAR)], { hears: (tell) => { changed = tell; return () => undefined; } }); const layers = new Layers(); layers.opens(null, net, 0, 0); const [i, j] = areaOf({ x: FAR - 1, y: FAR - 1 }); layers.goes({ i, j }); let heard = 0; layers.changed = () => { heard += 1; };
  layers.asksFor(0, 0, 0); await settles(); assert.equal(net.asked.length, 1); for (const { x, y } of net.asked[0]) assert.ok(Math.abs(x) <= FAR && Math.abs(y) <= FAR); assert.equal(heard, 1); assert.equal(layers.lays(0, 0).length, 1);
  layers.asksFor(1, 0, 0); layers.asksFor(2, SPAN * 3, 0); assert.equal(net.asked.length, 1, 'a few steps are no reason to ask again'); layers.asksFor(3, SPAN * 9, 0); assert.equal(net.asked.length, 2); await settles(); changed(); layers.asksFor(5, SPAN * 9, 0); assert.equal(net.asked.length, 3); await settles(); assert.equal(heard, 1, 'what is as it was moves nothing'); layers.asksFor(26, SPAN * 9, 0); assert.equal(net.asked.length, 4);
});

/** A state with all there is in one: whatever is added later has to come out of it as well. */
const full = (site, more = {}) => ({ who: 4, made: '0123456789abcdef', site, air: false, held: false, x: 12.25, y: -0.5, z: -64.5, yaw: 1.25, speed: 30, leaps: 3, deeds: 9, act: 2, gifts: [{ n: 7, to: '0x1122334455667788', coins: 3 }], duel: { life: 33, round: 2, carries: 1, tries: 4, blows: [{ n: 1, kind: 'card', ago: 0.5, to: '0x1122334455667788', from: [1, 2, 3], at: [4, 5, 6], bend: 0.5 }], stuck: [{ x: 0.5, y: 0.5, turn: 0, behind: true, ago: 2 }], raised: [{ c: 3, r: -4, high: 2, ago: 1 }, { c: 4, r: -4, high: 1.5, ago: 1 }] }, writes: '0xaabbccddeeff0011', calls: true, clock: 158_591.65, pair: 1, ...more });

test('whatever somebody says of themselves comes out as it went in, all of it at once', () => {
  for (const site of [{ of: null, i: -4001, j: 13 }, { of: '99887766554433aa', i: 2, j: -3 }, { of: null, i: FAR, j: -FAR }]) {
    const said = full(site); const bytes = write(said); const back = read(bytes); assert.ok(back, 'it is read at all'); assert.ok(bytes.length < 220); assert.deepEqual(back.site, site); assert.equal(back.made, said.made); assert.equal(back.writes, said.writes); assert.equal(back.calls, true); assert.ok(Math.abs(back.clock - said.clock) < 0.011); assert.equal(back.pair, 1); assert.deepEqual(back.duel.raised.map(({ c, r }) => [c, r]), [[3, -4], [4, -4]]); assert.equal(back.duel.life, 33); assert.ok(Math.abs(back.y + 0.5) < 0.02);
    // Every part of it may be missing, and the others come out all the same.
    for (const part of ['duel', 'writes', 'calls', 'clock', 'site', 'made']) { const { [part]: gone, ...less } = said; const next = read(write(part === 'made' ? { ...less, who: 2 } : less)); assert.ok(next, `without ${part} nothing is read`); assert.equal(next[part] ?? undefined, undefined); for (const other of ['duel', 'writes', 'calls', 'clock', 'site', 'made']) if (other !== part) assert.ok(next[other] !== undefined, `${other} is lost without ${part}`); }
  }
});

test('what is cut short or made up is nobody', () => {
  const bytes = write(full({ of: null, i: 5, j: 6 })); for (let n = 0; n < bytes.length; n++) { const some = read(bytes.subarray(0, n)); assert.equal(some, null, `${n} of ${bytes.length} bytes are taken for somebody`); }
  const wild = write(full({ of: null, i: 9_000_000, j: 0 })); assert.equal(read(wild), null, 'no lot lies there'); const nameless = { ...full({ of: null, i: 1, j: 1 }), made: undefined }; assert.equal(read(write(nameless)), null, 'whoever is none of the four says who they are');
});

test('two pages mean the same place, whatever each of them has under its feet, and nobody trembles at the end of the land', () => {
  const lots = [lot(0, 0, 0), lot(1, 0, 0), lot(2, 0, 0)]; const far = { x: FAR - 1, y: -FAR + 1 }; const spots = new Map([[of(0), far], [of(1), { x: far.x - 1, y: far.y }], [of(2), { x: 70, y: 70 }]]); const net = () => landOf([], { at: (who) => spots.get(who) ?? null });
  const page = (garden, land, home) => { const layers = new Layers(); layers.opens(garden, land, 0, 0); if (home) layers.goes(home); layers.lays(0, 0); return layers; }; const [i, j] = areaOf(far);
  /* One has only the garden open, and the other the land as well. */ const a = page(lots, null); const b = page(lots, net(), { i, j }); const own = a.of(of(1)); const [x, z] = [own.i * SPAN + 17.125, own.j * SPAN - 64.375];
  const says = a.sites(of(0)).at(x, z); assert.deepEqual(says.map((one) => one.lane), ['garden']); const [{ site, x: mx, z: mz }] = says; const state = read(write({ ...full(undefined), site, x: x - mx, z: z - mz })); const from = b.sites(of(2)).of(state.site); const lies = b.of(of(1)); assert.ok(Math.abs(from[0] + state.x - (lies.i * SPAN + 17.125)) < 1e-3); assert.ok(Math.abs(from[1] + state.z - (lies.j * SPAN - 64.375)) < 1e-3);
  /* Strangers out there: both have the land, and each of them the middle of the world somewhere else. */ const c = page(null, net(), { i, j }); const d = page(null, net(), { i: i + 9, j: j - 4 }); const [out] = c.sites(of(0)).at(31.0625, -12.5); assert.equal(out.lane, 'net'); const there = d.sites(of(1)).of(read(write({ ...full(undefined), site: out.site, x: 31.0625 - out.x, z: -12.5 - out.z })).site); assert.deepEqual(there, [-9 * SPAN, 4 * SPAN]); assert.ok(Math.fround(there[0] + 31.0625) === there[0] + 31.0625);
  /* A garden whose lots lie side by side has no land: nobody from out there is seen in it. */ assert.equal(a.sites(of(0)).of(out.site), null);
  const [area, off] = inArea(SPAN * 3 + 40); assert.deepEqual([area, off], [3, 40]);
});

test('a lot comes and goes cube by cube, and whoever changes their mind meanwhile finds all of it where it belongs', () => {
  const plots = new Plots(); const seen = []; plots.changed = (rect) => seen.push(rect); const homes = [{ i: 0, j: 0, address: of(1), role: 'validator' }, { i: 2, j: 1, address: of(2), role: 'person' }, { i: -1, j: 0, address: of(3), role: 'developer' }];
  const high = (one) => plots.plan(one.i * PERIOD - REACHES, one.j * PERIOD - REACHES, one.i * PERIOD + REACHES, one.j * PERIOD + REACHES)[0]; const runs = (seconds) => { for (let n = 0; n < seconds * 60; n++) { for (const plot of plots.plan(-1e6, -1e6, 1e6, 1e6)) plot.step({ dt: 1 / 60 }); plots.step(0, 0); } };
  plots.set(homes, 0, 0); assert.equal(high(homes[0]).lies(-8, -8), null, 'nothing lies there yet'); runs(0.5); plots.set([], 0, 0); runs(0.2); plots.set(homes, 0, 0); runs(4); assert.equal(plots.many, 3);
  for (const one of homes) { const plot = high(one); const rows = SIGNS_OF[one.role]; rows.forEach((row, r) => [...row].forEach((mark, c) => assert.equal(plot.lies(one.i * PERIOD + c - row.length / 2, one.j * PERIOD + r - rows.length / 2), mark === '#' ? 1 : null))); }
  plots.set([homes[1]], 0, 0); runs(4); assert.equal(plots.many, 1); assert.equal(plots.at(0, 0), null); assert.ok(seen.length >= 6, 'the ground hears of each of them');
  // Each sign is the same on both sides, and fits between the beds.
  for (const rows of Object.values(SIGNS_OF)) { assert.deepEqual([...rows].reverse(), rows.map((row) => [...row].reverse().join(''))); assert.ok(Math.max(rows.length, rows[0].length) <= REACHES * 2); }
});

test('who lives on a lot while its owner is away does the same for everybody who looks, and stays on it', () => {
  const all = []; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if ((i * 7 + j * 3) % 5) all.push({ address: of(`${i} ${j}`), i, j }); const PART = [0, 1, 2, 3].map((n) => { let t = 0; while (partOf(t) < n) t += 1; return t; }); const long = PART[1] - PART[0]; let met = 0; let moved = 0; let stood = 0;
  for (const part of [0, 1, 2, 3, 40]) {
    const two = pairs(all, part); /* Whoever sees only half of it says the same of those in the middle. */ const some = pairs(all.filter((one) => one.i >= -2), part); for (const one of all) { const mate = two.get(one.address); if (mate) { met += 1; assert.equal(two.get(mate.address).address, one.address); assert.equal(Math.abs(mate.i - one.i) + Math.abs(mate.j - one.j), 1); } if (one.i > 2) assert.equal(some.get(one.address)?.address, mate?.address); }
    for (const one of all.slice(0, 24)) {
      const mate = two.get(one.address) ?? null; const { steps } = lived(one, mate, part); const again = lived(one, mate, part).steps; assert.deepEqual(steps, again); const seed = seedOf(one.address); for (let k = 1; k < steps.length; k++) assert.ok(steps[k].at >= steps[k - 1].at, 'one thing comes after the other'); let was = null;
      for (let t = part * long; t < (part + 1) * long; t += 0.25) { const now = at(steps, seed, t); assert.ok(Math.max(Math.abs(now.x), Math.abs(now.z)) <= SPAN / 2, 'nobody leaves their lot'); if (was) { const far = Math.hypot(now.x - was.x, now.z - was.z); assert.ok(far < 9, `they leap by ${far}`); if (far > 0.01) moved += 1; else stood += 1; } was = now; if (now.step?.act) assert.ok(DEEDS.includes(now.step.act)); }
      // It ends where it began, so the next part goes on from there.
      const home = rests(seed); const end = at(steps, seed, (part + 1) * long - 0.01); assert.ok(Math.hypot(end.x - home.x, end.z - home.z) < 1, 'they are not back');
    }
  } assert.ok(met > 20, 'neighbours meet'); assert.ok(moved > 200, 'they walk'); assert.ok(stood > moved, 'and mostly they stand, sit or look at something');
});

test('whoever gives their neighbour a hand does it where the other one does, at the same moment', () => {
  const all = Array.from({ length: 30 }, (_, n) => ({ address: of(n), i: n % 6, j: Math.floor(n / 6) })); let hands = 0; for (let part = 0; part < 30; part++) for (const [who, mate] of pairs(all, part)) { const one = all.find((each) => each.address === who); const back = lived(mate, one, part).steps; for (const step of lived(one, mate, part).steps) { if (!step.joins) continue; hands += 1; const other = back.find((each) => each.joins === step.joins && Math.abs(each.at - step.at) < 0.01); assert.ok(other, 'the other one does not hold out their hand'); const far = Math.hypot(one.i * SPAN + step.x - mate.i * SPAN - other.x, one.j * SPAN + step.z - mate.j * SPAN - other.z); assert.ok(far > 8 && far < 46, `they stand ${far.toFixed(1)} apart`); } } assert.ok(hands > 4, `nobody ever did (${hands})`);
});

test('a flower somebody goes to from their lot stands in one of the beds round it, and can be reached from there', () => { for (const [i, j] of [[0, 0], [3, -2], [-7, 5]]) { const all = flowersOf(i, j); assert.ok(all.length > 1); for (const one of all) { assert.ok([[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].some(([a, b]) => a === one.bed[0] && b === one.bed[1])); assert.ok(Math.max(Math.abs(one.x), Math.abs(one.z)) <= SPAN / 2 + 3); } } });

test('which layers are open stands in the address of the page, and comes out as it went in', () => {
  const group = '0x474112a6af0fcbff'; for (const layers of [{ group, garden: true, net: false }, { group, garden: true, net: true }, { group, garden: false, net: true }, { group, garden: false, net: false }, { group: '', garden: false, net: true }, { group: '', garden: false, net: false }]) { assert.deepEqual(layersOf(restOf(layers)), layers); const hash = address([{ kind: 'land', rest: restOf(layers), by: 'd' }]); assert.deepEqual(layersOf(tabs(hash)[0].rest), layers, hash); }
  assert.deepEqual(layersOf(''), { group: '', garden: false, net: false }); assert.equal(layersOf('.x').net, false);
});

test('whoever comes from the world without an app is led back to what they wanted there, and to nothing else', () => {
  for (const wish of [{ layer: 'garden' }, { layer: 'net' }, { layer: 'net', to: { x: 0, y: -1 } }, { layer: 'net', to: { x: 999_998, y: -999_999 } }, { layer: 'net', to: of(1) }, { layer: 'net', to: of(1), talk: true }]) assert.deepEqual(readPlays(saysPlays(wish)), { ...wish }, saysPlays(wish)); assert.equal(saysPlays({ layer: 'net', to: { x: 0, y: -1 } }), 'budlum-com-plays-net-x1y-1');
  for (const text of [null, '', 'budlum', 'budlum-com-plays-', 'budlum-com-plays-net-a12', 'budlum-com-plays-net-x1y1-x', 'budlum-com-plays-talk-x1y99999999', 'budlum-com-plays-else', '7KQF-3MZX-9TPA']) assert.equal(readPlays(text), null, String(text)); /* A place that is none leads nowhere, and the land opens all the same. */ for (const text of ['budlum-com-plays-net-x0y3', 'budlum-com-plays-net-x9999999y3', 'budlum-com-plays-talk']) assert.deepEqual(readPlays(text), { layer: 'net' }); assert.equal(shortOf(of(1)).length, 16); assert.equal(CELL * PERIOD, SPAN);
});
