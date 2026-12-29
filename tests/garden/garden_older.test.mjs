/** What stands under the first page of a stream: nothing is lost between the two, and nothing that was taken back stays. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { anew, behind, grown } from '../../src/garden/older.ts';

const posts = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => ({ id: from - i, at: (from - i) * 10 })); const ids = (all) => all.map(({ id }) => id);

test('garden_a_new_post_moves_the_last_of_the_page_under_it', () => {
  const [first, older] = [posts(30, 21), posts(20, 11)]; assert.deepEqual(ids(behind(first, first, older)), ids(older));
  // Two came: the last two of the page are the first of those after it, and none stands twice.
  assert.deepEqual(ids(behind(posts(32, 23), first, older)), [22, 21, ...ids(older)]);
  // One of the page was taken back: the first of those after it is in the page now.
  const without = [...posts(30, 26), ...posts(24, 20)]; assert.deepEqual(ids(behind(without, first, older)), ids(posts(19, 11)));
  // Those of one moment stand in the order the app has them.
  assert.deepEqual(ids(behind([{ id: 9, at: 5 }], [{ id: 9, at: 5 }, { id: 7, at: 5 }], [{ id: 3, at: 5 }])), [7, 3]); assert.deepEqual(behind([], first, older), []);
});

test('garden_what_came_while_it_was_asked_again_stays', () => {
  const end = { id: 41, at: 410 }; const before = { posts: posts(40, 31), more: true }; const now = { posts: posts(40, 11), more: false }; const again = { posts: posts(40, 31), more: true };
  const all = grown(end, again, before, now); assert.deepEqual(ids(all.posts), ids(posts(40, 11))); assert.equal(all.more, false);
  // Nothing came: what was asked for is all there is. And where the end was reached, nothing comes after it.
  assert.equal(grown(end, again, before, before), again); const last = { posts: posts(40, 35), more: false }; assert.equal(grown(end, last, before, now), last);
  assert.deepEqual(ids(grown(end, { posts: [], more: true }, { posts: [], more: true }, { posts: posts(40, 31), more: true }).posts), ids(posts(40, 31)));
});

test('garden_what_was_read_is_read_again_and_no_more', async () => {
  const all = posts(100, 1); const asked = []; const ask = async (after) => { asked.push(after); const from = all.findIndex(({ id }) => id === after) + 1; return { posts: all.slice(from, from + 30), more: all.length > from + 30 }; };
  const some = await anew(all[29], 45, ask); assert.deepEqual(asked, [71, 41]); assert.equal(some.posts.length, 60); assert.equal(some.more, true); assert.equal(some.posts[0].id, 70);
  const rest = await anew(all[29], 1000, ask); assert.equal(rest.posts.length, 70); assert.equal(rest.more, false); assert.deepEqual(await anew(all[29], 0, ask), { posts: [], more: true });
});
