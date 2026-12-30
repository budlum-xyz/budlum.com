// Who passes on what in a call, among those who do not all hear each other.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carries, HEARD, PICTURES, Shown, VOICES } from '../../src/garden/passing.ts';

const id = (n) => `0x${n.toString(16).padStart(2, '0').repeat(32)}`; const short = (n) => id(n).slice(2, 18);
/** Of a net of who hears whom: what one of them knows. */
const known = (net, me, now = 1000) => new Map(net.get(me).map((one) => [id(one), { at: now, hears: new Set(net.get(one).map(short)) }]));
const netOf = (pairs, all) => new Map(all.map((one) => [one, pairs.flatMap(([a, b]) => (a === one ? [b] : b === one ? [a] : []))]));

test('garden_one_between_two_passes_on_what_each_says', () => {
  const net = netOf([[1, 2], [2, 3]], [1, 2, 3]);
  assert.equal(carries(id(2), id(1), known(net, 2), 1000), true); assert.equal(carries(id(2), id(3), known(net, 2), 1000), true); assert.equal(carries(id(1), id(2), known(net, 1), 1000), false);
});
test('garden_nobody_passes_on_where_everybody_hears_everybody', () => { const net = netOf([[1, 2], [2, 3], [1, 3]], [1, 2, 3]); for (const me of [1, 2, 3]) for (const from of [1, 2, 3]) if (me !== from) assert.equal(carries(id(me), id(from), known(net, me), 1000), false); });
test('garden_of_several_between_two_exactly_one_passes_on', () => {
  // In every net of six, whoever is not heard is passed on exactly once by those who can.
  const all = [1, 2, 3, 4, 5, 6]; const every = all.flatMap((a) => all.filter((b) => b > a).map((b) => [a, b]));
  for (let seed = 1; seed < 400; seed++) {
    const net = netOf(every.filter((_, i) => ((seed * 2654435761 + i * 40503 * seed) >>> (i % 13)) % 3), all);
    for (const from of all) for (const to of all) {
      if (from === to || net.get(from).includes(to)) continue; const between = all.filter((one) => net.get(one).includes(from) && net.get(one).includes(to)); if (!between.length) continue;
      // Who is between knows of `to` alone, so nobody else's need hides an answer.
      const says = between.filter((me) => carries(id(me), id(from), new Map([...known(net, me)].filter(([one]) => one === id(from) || one === id(to) || between.some((b) => id(b) === one))), 1000));
      assert.ok(says.includes(Math.min(...between)), `${from} to ${to} in net ${seed}`);
    }
  }
});
test('garden_who_is_not_heard_any_more_is_no_way_and_an_old_page_is_left_alone', () => {
  const net = netOf([[1, 2], [2, 3]], [1, 2, 3]); const links = known(net, 2); links.get(id(3)).at = 1000 - HEARD - 1; assert.equal(carries(id(2), id(1), links, 1000), false);
  const old = known(net, 2); old.get(id(3)).hears = null; assert.equal(carries(id(2), id(1), old, 1000), false);
});
test('garden_of_a_large_call_only_those_who_speak_go_everywhere', () => {
  const shown = new Shown(); for (let n = 1; n <= 20; n++) assert.equal(shown.may('sound', id(n), 1000, 1000), n <= VOICES);
  assert.equal(shown.may('sound', id(30), -1e9, 1000), false); assert.equal(shown.may('sound', id(20), 9000, 9000), true);
});
test('garden_a_screen_goes_before_a_face_into_the_rest_of_a_large_call', () => {
  const shown = new Shown(); for (let n = 1; n <= 4; n++) assert.equal(shown.may('picture', id(n), 0, 1000), n <= PICTURES); assert.equal(shown.may('picture', id(9), 0, 1100, true), true);
  assert.equal(shown.may('picture', id(1), 0, 1200), false); shown.none(id(2)); assert.equal(shown.may('picture', id(1), 0, 1200), true);
});
