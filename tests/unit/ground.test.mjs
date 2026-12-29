/** The ground every page stands on: how many cubes it has, which are open, which are missing, and what the pointer does to them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cells } from '../../src/own/cells.ts';
import { CUBE, Cubes, opened, PETALS, readHoles, steps, writeHoles } from '../../src/own/ground.ts';
import { laid } from '../../src/own/place.ts';

/** Windows of every size: a wide one, a phone, a very wide one, the smallest, a tablet. */
const PAGES = [[1440, 900], [390, 844], [2560, 1440], [320, 568], [1024, 768]].map(([width, height]) => cells(width, height));

test('the cubes fit every window, as wide as they are high', () => {
  for (const { width, height, columns, rows, cell, row, phone } of PAGES) { assert.ok(Math.abs(columns * cell - width) < 1e-6 && Math.abs(rows * row - height) < 1e-6); assert.ok(Math.abs(cell / row - 1) < 0.05); assert.equal(phone, width < 700); }
  assert.deepEqual([cells(1920, 1080).columns, cells(1920, 1080).rows, cells(390, 845).columns, cells(390, 845).rows], [64, 36, 18, 39], 'as the design has them');
});

test('a page that was opened where nobody sees it has cubes as well, before it has a size', () => {
  for (const [width, height] of [[0, 0], [390, 0], [0, 800], [NaN, NaN]]) { const { columns, rows, cell, row } = cells(width, height); for (const n of [columns, rows, cell, row]) assert.ok(Number.isFinite(n) && n > 0, `${width} by ${height}`); assert.ok(columns * rows < 6000); }
  assert.deepEqual([cells(390, 0).phone, cells(390, 0).width, cells(390, 0).height], [true, 390, 0], 'and it is known that this is not its size');
});

test('every cube holds his four petals, and they are the same from every side', () => {
  assert.equal((PETALS.match(/M/g) ?? []).length, 1, 'one figure'); const ends = [...PETALS.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=[MCLZ]|$)/g)].map(([, x, y]) => [Number(x), Number(y)]);
  const key = (all) => [...new Set(all.map(([x, y]) => `${x} ${y}`))].sort().join('|'); assert.ok(ends.length > 20); assert.equal(key(ends.map(([x, y]) => [CUBE - y, x])), key(ends)); assert.equal(key(ends.map(([x, y]) => [CUBE - x, y])), key(ends));
  // They keep a little room to the lines of the cube.
  assert.equal(Math.min(...ends.flat()), 4); assert.equal(Math.max(...ends.flat()), CUBE - 4);
});

test('the open cubes gather above on the right and below on the left, and the middle is quiet', () => {
  for (const { columns, rows } of PAGES) {
    const open = opened(columns, rows, 5); assert.deepEqual(open, opened(columns, rows, 5), 'the same page has the same ground at every visit'); assert.notDeepEqual(open, opened(columns, rows, 6));
    const inside = (left, right, top, bottom) => { let n = 0; let all = 0; for (let r = Math.floor(rows * top); r < rows * bottom; r++) for (let c = Math.floor(columns * left); c < columns * right; c++) { all += 1; if (open.has(r * columns + c)) n += 1; } return n / all; };
    const [corners, middle] = [(inside(0.8, 1, 0, 0.2) + inside(0, 0.2, 0.8, 1)) / 2, inside(0.35, 0.65, 0.35, 0.65)]; assert.ok(corners > 0.15 && corners > middle * 3, `${columns}: ${corners} and ${middle}`); assert.ok(open.size < columns * rows * 0.4);
  }
});

test('what is taken away is taken from the grid, whole cubes of it', () => {
  const holes = readHoles('3 2 10 4;3 7 10 2'); assert.deepEqual(holes, [[3, 2, 10, 4], [3, 7, 10, 2]]); assert.equal(writeHoles(holes), '3 2 10 4;3 7 10 2'); assert.deepEqual(readHoles(' ; 1 2 3;a b c d;4 4 0 2'), []);
  const cubes = new Cubes(5); cubes.size(20, 12); cubes.holes(holes, 0, true); for (let r = 0; r < 12; r++) for (let c = 0; c < 20; c++) assert.equal(cubes.there(r * 20 + c, 1), !(c >= 3 && c < 13 && ((r >= 2 && r < 6) || (r >= 7 && r < 9))), `${c} ${r}`);
  // Later they go one after another and come back the same way; in the end all of them are there again.
  cubes.holes([], 10); const missing = (t) => { let n = 0; for (let i = 0; i < 240; i++) if (!cubes.there(i, t)) n += 1; return n; }; assert.equal(missing(10 - 0.001), 60); const half = missing(10.06); assert.ok(half > 0 && half < 60, `${half}`); assert.equal(missing(11), 0);
});

test('a large hole has a few more cubes missing at its corners, and never touches the next one', () => {
  const holes = [[4, 3, 16, 12], [24, 3, 16, 12], [30, 20, 2, 2]]; const more = steps(holes, 64, 36); assert.ok(more.length > 4); assert.deepEqual(more, steps(holes, 64, 36));
  for (const [x, y, w, h] of more) { assert.deepEqual([w, h], [1, 1]); assert.ok(x >= 0 && x < 64 && y >= 0 && y < 36); const near = holes.filter(([c, r, a, b]) => x >= c - 2 && x < c + a + 2 && y >= r - 2 && y < r + b + 3); assert.equal(near.length, 1, `${x} ${y}`); assert.notDeepEqual(near[0], holes[2], 'a button stays as it is'); }
  // Each decides for itself: what happens to one leaves the others as they are.
  const alone = steps([holes[0]], 64, 36).map(String); assert.ok(alone.every((one) => more.map(String).includes(one)));
});

test('a pattern drawn for one page stands on another as it was meant', () => {
  const pattern = [[0, 5, 3, 7], [31, 10, 2, 2], [61, 6, 3, 9]]; assert.deepEqual(laid(pattern, cells(1920, 1080)), pattern);
  const wide = cells(2560, 1440); const [left, middle, right] = laid(pattern, wide); assert.equal(left[0], 0); assert.equal(middle[0] + 1, wide.columns / 2); assert.equal(right[0] + right[2], wide.columns);
});

test('the pointer opens the cube it is on, and it closes when the pointer is gone', () => {
  const cubes = new Cubes(5); cubes.size(20, 12); const at = 4 * 20 + 7; assert.equal(cubes.light(at, 0), null); cubes.touch(7.5, 4.5, 1);
  assert.ok(cubes.light(at, 1.6).alpha > 0.99 && cubes.light(at, 30).alpha > 0.99, 'as long as it is there'); cubes.touch(8.5, 4.5, 31); assert.ok(cubes.light(at, 31.2)); assert.equal(cubes.light(at, 34), null);
  // A press goes out from its place like a drop in water: further away it comes later and is weaker.
  const calm = new Cubes(5); calm.size(20, 12); calm.wave(10.5, 6.5, 1); const near = calm.light(6 * 20 + 11, 1.12); const far = calm.light(6 * 20 + 15, 1.12); assert.ok(near && !far); assert.ok(calm.light(6 * 20 + 15, 1.5));
});
