/** Where one's own flower stands: the film of the tabs in the design file, in cubes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spotOf, underOf } from '../../src/garden/spot.ts';
import { plan } from '../../src/garden/tabs.ts';

const wide = plan(1920, 1080); const phone = plan(390, 844);
test('garden_flower_falls_as_far_as_in_the_film', () => {
  // The film: chats open, a group beside them, and a call beside the group. Its page is 64 by 36.
  assert.deepEqual([wide.columns, wide.rows], [64, 36]); assert.deepEqual(spotOf(wide, [{ kind: 'chats' }]), [22, 15]); assert.equal(spotOf(wide, [{ kind: 'chats' }, { kind: 'group' }]), undefined);
  assert.deepEqual(underOf(wide, [[13, 3, 18, 13], [33, 3, 18, 21]]), [22, 23]); assert.deepEqual(underOf(wide, [[13, 3, 18, 21], [33, 3, 18, 16]]), [22, 31]);
});
test('garden_flower_stands_only_where_there_is_ground', () => {
  // Too long on the left: under the right one. Both too long: beside them. No room at all: it is gone.
  assert.deepEqual(underOf(wide, [[13, 3, 18, 30], [33, 3, 18, 10]]), [42, 20]); const beside = underOf(wide, [[13, 3, 18, 30], [33, 3, 18, 30]]); assert.ok(beside && beside[0] > 51 && beside[0] < 62 && beside[1] < 36);
  assert.equal(underOf({ ...wide, columns: 54 }, [[7, 3, 20, 30], [29, 3, 20, 30]]), null);
  // On a phone a tab has the page for itself, as in its frames: the whole flower is under the edge.
  const out = spotOf(phone, [{ kind: 'chats' }]); assert.ok(out && out[1] >= phone.rows + 7);
});
test('garden_flower_does_not_jump_for_a_line_more', () => {
  const spot = underOf(wide, [[13, 3, 18, 10]]); assert.ok(spot); assert.equal(underOf(wide, [[13, 3, 18, 9]], spot), spot); assert.equal(underOf(wide, [[13, 3, 18, 11]], spot)?.[1], spot[1] + 1);
  assert.equal(spotOf(phone, [{ kind: 'begin' }]), null); assert.deepEqual(spotOf(phone, []), [8, 20]);
});
