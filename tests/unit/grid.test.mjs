import test from 'node:test';
import assert from 'node:assert/strict';
import { gridCellAt, gridGeometry } from '../../src/lib/grid.mjs';

const bounds = { width: 1440, height: 1620 };

test('desktop cells preserve the original design grid scale', () => {
  assert.deepEqual(gridGeometry(1440), { cellSize: 22.5, offsetX: 0, offsetY: 0 });
});

test('the highlighted tile is snapped to the background cell', () => {
  const cell = gridCellAt(101, 88, bounds, gridGeometry(bounds.width));
  assert.deepEqual(cell, { column: 4, row: 3, x: 90, y: 67.5, size: 22.5 });
});

test('the same cell is returned for movement inside its boundaries', () => {
  const geometry = gridGeometry(bounds.width);
  assert.deepEqual(gridCellAt(91, 68, bounds, geometry), gridCellAt(111, 89, bounds, geometry));
});

test('right and bottom edges are excluded instead of creating an extra cell', () => {
  const geometry = gridGeometry(bounds.width);
  assert.equal(gridCellAt(1440, 40, bounds, geometry), null);
  assert.equal(gridCellAt(40, 1620, bounds, geometry), null);
  assert.equal(gridCellAt(-1, 20, bounds, geometry), null);
  assert.equal(gridCellAt(20, -1, bounds, geometry), null);
  assert.deepEqual(gridCellAt(1439, 1619, bounds, geometry), { column: 63, row: 71, x: 1417.5, y: 1597.5, size: 22.5 });
});

test('compact grids match the original artwork scale and horizontal offset', () => {
  const geometry = gridGeometry(390, true);
  assert.deepEqual(geometry, { cellSize: 11.578125, offsetX: -175.5, offsetY: 0 });
  const cell = gridCellAt(0, 170, { width: 390, height: 1040 }, geometry);
  assert.ok(cell.x <= 0 && cell.x + cell.size > 0);
  assert.ok(cell.y <= 170 && cell.y + cell.size > 170);
});

test('invalid or hidden layouts produce no active cell', () => {
  for (const width of [0, -1, NaN, Infinity]) {
    assert.equal(gridCellAt(1, 1, bounds, gridGeometry(width)), null);
  }
  assert.equal(gridCellAt(NaN, 1, bounds, gridGeometry(1440)), null);
});
