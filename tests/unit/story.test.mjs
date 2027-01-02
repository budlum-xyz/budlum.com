/** The story of the first page, as far as it is numbers: when what happens, and where everything is then. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { cells } from '../../src/own/cells.ts';
import { pictured } from '../../src/own/place.ts';
import { courseOf, STANDS } from '../../src/story/course.ts';
import { face, spotOf, WALLETS, way } from '../../src/story/face.ts';
import { ARMS, CUBE, HANDS, held, passes } from '../../src/story/hands.ts';
import { heartHoles, heartOf } from '../../src/story/heart3.ts';
import { ring } from '../../src/story/ring.ts';
import { grounds, LONG, REACH, slid, TIMES, upperRows } from '../../src/story/times.ts';
import { hops, near, wayTo } from '../../src/story/walk.ts';
import { across, gather, globe, POSE } from '../../src/story/world.ts';

const root = new URL('../../', import.meta.url); const text = (path) => readFileSync(new URL(path, root), 'utf8');
const WIDE = cells(1440, 810); const PHONE = cells(390, 844); const SIZES = [[1440, 810], [1920, 1080], [2560, 1300], [1280, 640], [1024, 768], [820, 1180], [390, 844], [360, 640]].map(([w, h]) => cells(w, h));
/** What is known of his stones: their names, the middle of each in his drawing and how large it is. */
const { stones } = (() => { const raw = gunzipSync(readFileSync(new URL('src/story/art/stones.gz', root))); return JSON.parse(raw.subarray(4, 4 + raw.readUInt32LE(0)).toString('utf8')); })();
const steps = (n, from = 0, to = 1) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n); const close = (a, b, by = 1e-6) => Math.abs(a - b) <= by;

test('the whole story is at most six screens of scrolling, one part after the other, and the page is as long as it', () => {
  assert.ok(LONG <= 6); const css = text('src/story/story.css'); const [, high] = /\.is-told \{ height: calc\(([\d.]+) \* 100vh\)/.exec(css); assert.ok(close(Number(high), LONG + 1), `${high} screens for a story of ${LONG}`);
  const all = ['slides', 'hands', 'leaves', 'land', 'empties', 'gathers', 'world', 'opens'].map((name) => TIMES[name]); for (const [from, to] of Object.values(TIMES)) assert.ok(from < to && to <= LONG); all.slice(1).forEach(([from], i) => assert.ok(from >= all[i][1], 'nothing begins before what is before it is over'));
});

test('what is said has at most two lines, one word in the colour and no full stop, in both languages', () => {
  for (const language of ['en', 'tr-TR']) { const words = JSON.parse(text(`src/garden/l10n/${language}/strings.json`)); for (const name of ['hands1', 'hands2', 'hands3', 'land1', 'land2']) { const said = words[`story.${name}`]; assert.ok(said.split('\n').length <= 2, said); assert.equal(said.match(/\*[^*\s]+\*/g)?.length, 1, said); assert.equal(said.match(/\*/g).length, 2, said); assert.doesNotMatch(said, /[.!:]$/m, said); } }
});

test('the land, both arms and both hands are on one screen when the page has gone down for them', () => {
  for (const size of SIZES) {
    const { unit, top } = pictured(size); const first = slid(size, { top, unit }); const up = first * size.row; assert.ok(first >= 0 && first < size.rows); const [head, foot] = REACH.map((y) => top + y * unit - up);
    const where = `${size.width} by ${size.height}`; const room = foot - head; /** Where the small land begins in his picture. */ const land = top + 728 * unit - up;
    assert.ok(foot <= size.height + 1 && land >= 0, `${where}: the land begins at ${land} and the hands end at ${foot}`); if (room < size.height - size.row * 0.5) assert.ok(head >= size.row * -0.34, `${where}: the stones begin at ${head}`); if (room < size.height - size.row * (size.phone ? 5 : 4)) assert.ok(head >= size.row * 2.5, `${where}: the first row has its place`);
    // A third of a screen, as in the design.
    if (Math.abs(size.width / size.height - 16 / 9) < 0.05) assert.ok(up > size.height * 0.2 && up < size.height * 0.42, `${up} of ${size.height}`);
  }
});

test('every stone of his drawing is there once, and eight fingers of them are the hands', () => {
  assert.equal(stones.length, 131); assert.equal(new Set(stones.map(([name]) => name)).size, 131); const hands = HANDS(stones);
  for (const side of [-1, 1]) { const mine = hands.filter((one) => one?.side === side); assert.deepEqual([...new Set(mine.map(({ finger }) => finger))].sort(), [0, 1, 2, 3]); assert.ok(mine.length >= 15, `${mine.length} stones`); for (const finger of [0, 1, 2, 3]) { const all = mine.filter((one) => one.finger === finger).map(({ along }) => along); assert.deepEqual([Math.min(...all), Math.max(...all)], [0, 1]); } }
  const down = ARMS(stones); assert.ok(down.every((one) => one >= 0 && one <= 1)); hands.forEach((one, i) => { if (one) assert.ok(down[i] > 0.7, 'the light comes to the hands last'); });
});

test('only the hands move, by less than two cubes, and in the end every stone lies as he laid it', () => {
  const hands = HANDS(stones).filter(Boolean); const still = { x: 0, y: 0, yaw: 0, pitch: 0, roll: 0 }; let most = 0;
  for (const one of hands) { assert.deepEqual(held(one, 1, 12.3, false), still); assert.deepEqual(held(one, 0.4, 3, false, 0), still, 'before they come apart they are his drawing'); assert.deepEqual(held(one, 0.4, 3, true), still, 'where nothing may move they are it always'); for (const u of steps(120, 0, 0.999)) { const { x, y, yaw, pitch, roll } = held(one, u, 3, false); most = Math.max(most, Math.hypot(x, y) / CUBE); assert.ok(Math.max(...[yaw, pitch, roll].map(Math.abs)) < 0.5, 'none is turned over'); } }
  assert.ok(most > 0.8 && most < 2, `${most} cubes`);
  // They come to it without a jump.
  for (const one of hands) { const { x, y } = held(one, 0.995, 3, false); assert.ok(Math.hypot(x, y) < CUBE * 0.1); } assert.equal(passes(0.5, 0.3), 0); assert.equal(passes(0.5, 1), 0);
});

test('the land begins and ends at the same height and as near, is far away in the middle, and looks at us there', () => {
  const [from, to] = TIMES.land; for (const size of SIZES) {
    const [a, b, c] = [from, (from + to) / 2, to].map((s) => courseOf(s, size)); assert.ok(close(a.large, c.large, 1e-6) && close(a.y, c.y, 1e-6) && close(a.y, size.height / 2, 1e-6)); assert.ok(close(a.x + c.x, size.width, size.width * 0.001)); assert.ok(close(b.x, size.width / 2, 1)); assert.ok(b.large < a.large * 0.72); assert.ok(close(a.yaw, -c.yaw, 1e-6) && Math.abs(a.yaw) > 0.45 && close(b.yaw, 0, 1e-6));
    // It goes to the left all the time and never back, and looks round with it.
    const all = steps(200, from, to).map((s) => courseOf(s, size)); all.slice(1).forEach((one, i) => { assert.ok(one.x <= all[i].x + 1e-6 && one.yaw >= all[i].yaw - 1e-6); assert.ok(close(one.y, size.height / 2)); });
  }
  // It stands a moment at either end, so that what is said can be read.
  const stands = (TIMES.land[1] - TIMES.land[0]) * STANDS * 0.98; assert.deepEqual(courseOf(from + stands, WIDE).x, courseOf(from, WIDE).x); assert.deepEqual(courseOf(to - stands, WIDE).x, courseOf(to, WIDE).x);
});

test('between the two grounds there is a screen with nothing on it, and wherever one stops is a place of its own', () => {
  for (const size of [WIDE, PHONE]) { const first = 12; const half = size.rows / 2;
    for (const s of steps(40, TIMES.empties[1], TIMES.gathers[0])) { const { above, below, gathered } = grounds(s, size.rows, first); assert.ok(above >= half && below <= -half, `${s}: the edges lie at ${above} and ${below}`); assert.equal(gathered, 0); }
    assert.equal(grounds(0, size.rows, first).upper, 0); const end = grounds(LONG, size.rows, first); assert.deepEqual([end.below, end.gathered], [half, 0]); assert.ok(end.upper >= upperRows(size.rows, first) - size.rows);
    // Nothing leaps: a small step of the page is a small step of everything.
    let was = grounds(0, size.rows, first); for (const s of steps(2400, 0, LONG)) { const now = grounds(s, size.rows, first); for (const name of ['upper', 'above', 'below']) assert.ok(Math.abs(now[name] - was[name]) < 0.2, `${name} at ${s}`); assert.ok(Math.abs(now.gathered - was.gathered) < 0.01); was = now; }
  }
  assert.equal(grounds((TIMES.world[0] + TIMES.world[1]) / 2, 36, 12).gathered, 1);
});

test('the world is made of cubes of both screens: none is added, none is lost, and none is used twice', () => {
  for (const [size, many] of [[WIDE, 2272], [PHONE, 728]]) {
    const one = globe(size.columns, size.rows); assert.equal(one.stones.length * 2, many); assert.equal(one.rings.reduce((a, b) => a + b, 0), one.stones.length); assert.ok(one.rings.every((n) => n % 2 === 0), 'the face is straight');
    const taken = new Set(one.stones.map(({ x, row }) => `${x + size.columns / 2 - 0.5} ${row}`)); assert.equal(taken.size, one.stones.length); assert.ok(one.rows <= size.rows / 2 + 2, 'they all come from the nearer half of a screen');
    // Of the last row some are not needed: with those the rows are whole.
    for (const column of one.stays) { assert.ok(!taken.has(`${column} ${one.rows - 1}`)); taken.add(`${column} ${one.rows - 1}`); } assert.equal(taken.size, one.rows * size.columns);
  }
  // As large as the design asks for: three quarters of the screen, and on a phone almost as wide as it.
  assert.equal(across(64, 36), 27); assert.ok(across(18, 39) > 14.5 && across(18, 39) < 16);
});

test('the cubes lie in their screens, close to a ball and are never drawn out on the way', () => {
  for (const size of [WIDE, PHONE]) {
    const one = globe(size.columns, size.rows); const n = one.stones.length; const half = size.rows / 2; const flat = new Float32Array(n * POSE); gather(one, 0, half, 1, flat); one.stones.forEach(({ x, row }, i) => { const p = flat.subarray(i * POSE, i * POSE + POSE); assert.ok(close(p[0], x, 1e-4) && close(p[1], half + row + 0.5, 1e-4) && close(p[2], 0, 1e-4), 'at first each is where it lay'); assert.deepEqual([...p.subarray(3)].map(Math.abs), [1, 0, 0, 0, 1, 0]); });
    const up = new Float32Array(n * POSE); const down = new Float32Array(n * POSE); gather(one, 1, half, 1, up); gather(one, 1, -half, -1, down); const middle = one.near - one.radius;
    for (let i = 0; i < n; i++) { const [x, y, z] = up.subarray(i * POSE, i * POSE + 3); assert.ok(close(Math.hypot(x, y, z - middle), one.radius, 0.35), `${Math.hypot(x, y, z - middle)} of ${one.radius}`); assert.ok(y > 0); const [a, b, c] = down.subarray(i * POSE, i * POSE + 3); assert.ok(close(a, x, 1e-4) && close(b, -y, 1e-4) && close(c, z, 1e-4), 'the lower half is the upper one in a mirror'); }
    // The edges meet: the two lowest rows are neighbours, as all the others are.
    const seam = [...one.stones.keys()].filter((i) => one.stones[i].ring === 0); assert.ok(seam.every((i) => close(up[i * POSE + 1], one.high / 2, 0.02)));
    for (const t of steps(12)) for (const [way_, edge] of [[1, half], [-1, -half], [-1, half * 0.6]]) { gather(one, t, edge, way_, up); for (let i = 0; i < n; i += 7) { const [, , , ...d] = up.subarray(i * POSE, i * POSE + POSE); const right = d.slice(0, 3); const high = d.slice(3); assert.ok(close(Math.hypot(...right), 1, 1e-4) && close(Math.hypot(...high), 1, 1e-4) && close(right.reduce((sum, v, k) => sum + v * high[k], 0), 0, 1e-4), `at ${t} it is a square`); } }
  }
});

test('the lower half lies down on the very ground it came from', () => {
  // As long as its edge is over the seam it goes with its ground: nothing slides over the cubes that stayed, and nothing tears.
  const one = globe(64, 36); const out = new Float32Array(one.stones.length * POSE); for (const s of steps(30, 5.34, TIMES.opens[0] + (TIMES.opens[1] - TIMES.opens[0]) * 0.8)) { const { below, gathered } = grounds(s, 36, 12); if (below <= 0) continue; gather(one, gathered, below, -1, out); one.stones.forEach(({ row }, i) => { if (row === 0) assert.ok(close(out[i * POSE + 1], below - 0.5, 0.06), `${s}: ${out[i * POSE + 1]} under ${below}`); }); }
});

test('the face is whole on the front of the world, and those who live there are not in it', () => {
  const one = globe(64, 36); const eyes = face(9, 1, -1); assert.ok(eyes.length > 20); const taken = new Set(eyes.map(({ at }) => `${at}`)); assert.equal(taken.size, eyes.length); for (const { at: [x, y] } of eyes) { const ring_ = y < 0 ? -1 - y : y; assert.ok(ring_ < one.rings.length && Math.abs(x) < one.rings[ring_] / 4, 'it does not reach round the edge'); }
  const homes = WALLETS.map(([round, high]) => spotOf(one, round, high)); assert.equal(new Set(homes.map(String)).size, homes.length); for (const home of homes) assert.ok(!taken.has(`${home}`)); const [a, b] = homes; const goes = [a, ...way(one, a, b), b];
  // What one sends to another goes from cube to cube: along a ring, and then up or down to where the next one is nearest.
  goes.slice(1).forEach(([x, y], i) => { const [c, r] = goes[i]; const turn = (at, high) => (at + 0.5) / one.rings[high < 0 ? -1 - high : high]; assert.ok(Math.abs(y - r) <= 1); assert.ok(y === r ? Math.abs(x - c) === 1 : Math.abs(turn(x, y) - turn(c, r)) < 0.03, `from ${goes[i]} to ${[x, y]}`); });
});

test('the heart is his plan, exactly in the middle, and every cube of it steps by half of itself', () => {
  for (const size of [WIDE, PHONE, cells(800, 360)]) {
    const parts = heartOf(size); const at = parts.map(({ c, r, dx, dy }) => [c + dx / 2, r + dy / 2]); const there = new Set(at.map(([x, y]) => `${x} ${y}`)); for (const [x, y] of at) assert.ok(there.has(`${size.columns - 1 - x} ${y}`), 'both halves are alike');
    assert.ok(at.every(([x, y]) => x >= 0.5 && x <= size.columns - 1.5 && y > 2 && y < size.rows - 2)); const flowers = parts.filter(({ flower }) => flower); assert.ok(flowers.length > 20 && flowers.length < there.size); assert.equal(new Set(flowers.map(({ c, r, dx, dy }) => `${c + dx / 2} ${r + dy / 2}`)).size, flowers.length, 'one flower on a cube');
    assert.equal(heartHoles(size).reduce((sum, [, , w, h]) => sum + w * h, 0), new Set(parts.map(({ c, r }) => `${c} ${r}`)).size);
  }
});

test('on a phone the name goes round the world, each half in the middle of it', () => {
  for (const [word, under] of [['budlum', false], ['xyz', true]]) { const letters = [...word].map((_, i) => ({ left: i * 11, wide: 10 })); const all = ring(letters, 20, 150, under); assert.equal(all.length, word.length); assert.ok(close(all.reduce((sum, { x }) => sum + x, 0), 0, 1e-6)); for (const { x, y } of all) { assert.ok(under ? y > 0 : y < 0); assert.ok(Math.hypot(x, y) > 150); } assert.ok(all[0].x < all.at(-1).x, 'it is read from the left'); assert.ok(under ? all[0].turn > 0 : all[0].turn < 0); } assert.deepEqual(ring([], 20, 150, false), []);
});

test('the flower goes only where nothing stands, and finds no way where there is none', () => {
  const walls = new Set(); for (let y = -6; y <= 6; y++) if (y !== 5) walls.add(`0 ${y}`); const free = ({ x, y }) => Math.abs(x) < 20 && Math.abs(y) < 8 && !walls.has(`${x} ${y}`); const from = { x: -5, y: 0 }; const to = { x: 5, y: 0 }; const found = wayTo(from, to, free); assert.ok(found); assert.ok(found.every(free)); assert.deepEqual(found.at(-1), to); const jumps = hops(from, found, free); assert.deepEqual(jumps.at(-1), to); assert.ok(jumps.length < found.length); assert.ok(jumps.every(free));
  const beside = near(to, from, free, () => true); assert.ok(beside && free(beside) && (beside.x !== to.x || beside.y !== to.y)); assert.equal(wayTo(from, to, (place) => free(place) && place.x < 0), null); assert.deepEqual(wayTo(from, from, free), []);
});
