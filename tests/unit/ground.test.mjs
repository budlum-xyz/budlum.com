/** The grid behind every page, and the flowers in its cells. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL, FLOWER, spots } from '../../src/own/ground.ts';
import { plan } from '../../src/garden/tabs.ts';

/** Windows of every size, as the page cuts them into cells: a wide one, a phone, a very wide one, the smallest. */
const PAGES = [[1440, 900], [390, 844], [2560, 1440], [320, 568], [1024, 768]].map(([width, height]) => { const { columns, rows } = plan(width, height); return [columns, rows]; });

test('every flower fills one whole cell of the page, and no two stand in the same', () => {
  for (const [columns, rows] of PAGES) {
    const all = spots(columns, rows).flat(); const seen = new Set(all.map((spot) => `${spot.column} ${spot.row}`)); assert.ok(all.length > 8, `${columns}: ${all.length} flowers`); assert.equal(seen.size, all.length);
    for (const { column, row, near } of all) { assert.ok(Number.isInteger(column) && Number.isInteger(row)); assert.ok(column >= 0 && column < columns && row >= 0 && row < rows); assert.ok(near > 0 && near <= 1); }
  }
});

test('no flower stands where the cells were taken away', () => {
  const taken = [[10, 4, 54, 20], [0, 0, 6, 6], [50, 30, 64, 40]]; const all = spots(64, 40, taken).flat(); assert.ok(all.length > 8);
  for (const { column, row } of all) for (const [left, top, right, bottom] of taken) assert.ok(column + 1 <= left || column >= right || row + 1 <= top || row >= bottom, `${column} ${row} stands in a hole`);
});

test('the same page has the same ground at every visit', () => {
  for (const [columns, rows] of PAGES) assert.deepEqual(spots(columns, rows), spots(columns, rows));
  assert.notDeepEqual(spots(64, 40), spots(60, 40));
});

test('flowers grow along the edges, close together there and fewer inside', () => {
  const all = spots(64, 40).flat(); const depth = ({ column, row }) => Math.min(column, row, 63 - column, 39 - row); const counts = [0, 1, 2, 3, 4, 5].map((deep) => all.filter((spot) => depth(spot) === deep).length);
  assert.ok(counts[0] > counts[1] && counts[1] > counts[3] && counts[3] > counts[5], counts.join(' ')); assert.ok(all.every((spot) => depth(spot) < 9));
});

test('the flower of a cell is the one of his cube: four petals and the middle they meet in, one figure', () => {
  assert.equal((FLOWER.match(/M/g) ?? []).length, 1, 'nothing is drawn on top of it'); assert.equal((FLOWER.match(/A80 80/g) ?? []).length, 8, 'two arcs a petal'); assert.equal((FLOWER.match(/A8 8/g) ?? []).length, 4, 'and four between them');
  // It is the same from every side of the cell.
  const ends = [...FLOWER.matchAll(/(?:M|A(?:80 80|8 8) 0 0 [01] )(\d+) (\d+)|([HV])(\d+)/g)].reduce((all, [, x, y, way, to]) => { const [a, b] = all.at(-1) ?? [0, 0]; return [...all, way === 'H' ? [Number(to), b] : way === 'V' ? [a, Number(to)] : [Number(x), Number(y)]]; }, []);
  const key = (all) => [...new Set(all.map(([x, y]) => `${x} ${y}`))].sort().join('|'); assert.equal(key(ends.map(([x, y]) => [CELL - y, x])), key(ends)); assert.equal(key(ends.map(([x, y]) => [CELL - x, y])), key(ends));
});
