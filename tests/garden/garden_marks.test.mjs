/** What is given a post, the square laid over a picture of oneself, and the bytes of what is worth something only now. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { after, givenOf, mean } from '../../src/garden/marks.ts';
import { bytesOf, hexOf } from '../../src/garden/now.ts';
import { cornered, held, LEAST } from '../../src/garden/square.ts';

test('garden_the_sparkle_goes_a_quarter_at_a_time_then_to_nought_and_then_to_nothing', () => {
  const seen = []; let now = null; for (let i = 0; i < 7; i++) { now = after(now); seen.push(now); } assert.deepEqual(seen, [1, 2, 3, 4, 0, null, 1]);
  assert.equal(givenOf({ sum: 0, count: 0, mine: 0 }), null); assert.equal(givenOf({ sum: 0, count: 1, mine: 0, given: true }), 0); assert.equal(givenOf({ sum: 9, count: 3, mine: 3 }), 3);
});
test('garden_what_everybody_gave_is_said_out_of_four', () => {
  // Two gave four and three: three and a half on the whole.
  assert.equal(mean({ sum: 7, count: 2, mine: 0 }, null, null), 3.5); assert.equal(mean({ sum: 4, count: 1, mine: 4 }, 4, 4), 4); assert.equal(mean({ sum: 0, count: 0, mine: 0 }, null, null), null);
  // While one gives, it is in it already; a nought counts, and what is taken back does not.
  assert.equal(mean({ sum: 7, count: 2, mine: 0 }, null, 2), 3); assert.equal(mean({ sum: 7, count: 2, mine: 3 }, 3, 0), 2); assert.equal(mean({ sum: 7, count: 2, mine: 3 }, 3, null), 4); assert.equal(mean({ sum: 3, count: 1, mine: 3 }, 3, null), null);
});
test('garden_the_square_never_leaves_the_picture', () => {
  assert.deepEqual(held({ x: 0.5, y: 0.5, side: 0.8 }, 1.5, 1), { side: 0.8, x: 0.5, y: 0.5 }); assert.deepEqual(held({ x: -3, y: 9, side: 0.5 }, 1.5, 1), { side: 0.5, x: 0.25, y: 0.75 }); assert.equal(held({ x: 0.5, y: 0.5, side: 7 }, 1.5, 1).side, 1); assert.equal(held({ x: 0.5, y: 0.5, side: 0 }, 1.5, 1).side, LEAST);
  // A corner is drawn, and the one across from it stays where it is.
  const now = { x: 0.5, y: 0.5, side: 0.4 }; const next = cornered(now, [1, 1], 0.95, 0.6, 1.5, 1); assert.ok(Math.abs(next.x - next.side / 2 - 0.3) < 1e-9 && Math.abs(next.y - next.side / 2 - 0.3) < 1e-9); assert.ok(Math.abs(next.side - 0.65) < 1e-9); const all = cornered(now, [-1, -1], -5, -5, 1.5, 1); assert.ok(Math.abs(all.side - 0.7) < 1e-9 && all.x - all.side / 2 > -1e-9);
});
test('garden_numbers_of_the_chain_are_bytes_and_come_back', () => {
  assert.equal(hexOf(bytesOf('0x4741a0123a73329a', 8)), '0x4741a0123a73329a'); assert.deepEqual([...bytesOf('0x1', 8)], [0, 0, 0, 0, 0, 0, 0, 1]); assert.equal(bytesOf(`0x${'ab'.repeat(32)}`, 32).length, 32);
});
