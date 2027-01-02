// Where those who speak in a call stand, how large their pictures go, and that each of them is told of by its own voice.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bitsFor, codeOf, most, NEW, OLD } from '../../src/garden/codes.ts';
import { APART, columnsOf, speakers } from '../../src/garden/stands.ts';
import { Flowers } from '../../src/own/living.ts';

const WIDE = [540, 227]; const PHONE = [374, 250];
test('garden_two_who_speak_stand_as_the_design_has_them_and_so_do_four', () => {
  const two = speakers(2, false, false)(540, 380).stands; assert.deepEqual(two.map(({ x }) => Math.round(x)), [162, 378]); assert.ok(two.every(({ s }) => s === 0.46));
  const four = speakers(4, false, false)(540, 410).stands; [0.19, 0.37, 0.64, 0.82].forEach((at, i) => assert.ok(Math.abs(four[i].x / 540 - at) < 0.007)); assert.deepEqual(four.map(({ stem }) => stem), [205, 330, 300, 190]); assert.ok(Math.abs(four[0].s - 0.39) < 0.004);
});
test('garden_with_everybody_who_comes_the_flowers_are_smaller_and_nobody_stands_before_another', () => {
  for (const small of [false, true]) for (const phone of [false, true]) {
    let before = Infinity; for (let n = 2; n <= 15; n++) {
      const [width, height] = phone ? PHONE : WIDE; const { stands } = speakers(n, small, phone)(width, small ? 113 : height); const [{ s }] = stands;
      assert.ok(s <= before + 1e-9, `${n} are not larger than ${n - 1}`); before = s; assert.ok(stands.every((one) => one.s === s));
      for (let i = 1; i < n; i++) if (n > 2) assert.ok(stands[i].x - stands[i - 1].x >= APART * s - 0.01, `${i} of ${n}`);
      for (const one of stands) { assert.ok(one.x - 120 * s > -2 && one.x + 120 * s < width + 2, `${n} in ${width}`); assert.ok((one.stem + 130) * s <= (small ? 113 : height) + 1, `${n} are as high as there is room`); }
    }
    assert.ok(speakers(3, small, phone)(540, 400).stands[0].s < speakers(2, small, phone)(540, 400).stands[0].s, 'a third one makes the others smaller');
  }
});
test('garden_whoever_comes_later_is_heard_as_themselves', () => {
  // The third stands between the two who were there, and it is their flower that opens with their voice.
  const some = (...ids) => ids.map((id) => ({ id, kind: { n: 8, tint: 'white' }, here: true })); const flowers = new Flowers(false); const at = (n) => speakers(n, false, false)(540, 227).stands;
  flowers.set(some('a', 'me'), at(2), 0, { grown: true, glide: true }); flowers.set(some('a', 'late', 'me'), at(3), 10, { glide: true }); let t = 10; for (; t < 14; t += 0.016) flowers.step(t, { voices: [0, 0, 0] });
  const bendsOf = () => new Map(flowers.poses(t).map(({ id, pose }) => [id, pose.bends[0] - pose.petals[0].lift])); for (let i = 0; i < 20; i++) { t += 0.016; flowers.step(t, { voices: [0, 1, 0] }); } const bends = bendsOf();
  assert.ok(bends.get('late') > 5, `${bends.get('late')}`); assert.ok(Math.abs(bends.get('me')) < 5 && Math.abs(bends.get('a')) < 5);
});
test('garden_they_make_room_without_a_hop_and_all_at_once', () => {
  const some = (...ids) => ids.map((id) => ({ id, kind: { n: 8, tint: 'white' }, here: true })); const flowers = new Flowers(false); const at = (n) => speakers(n, false, false)(540, 227).stands;
  flowers.set(some('a', 'me'), at(2), 0, { grown: true, glide: true }); flowers.set(some('a', 'late', 'me'), at(3), 10, { glide: true }); const end = new Map(['a', 'late', 'me'].map((id, i) => [id, at(3)[i]]));
  for (let t = 10; t < 10.6; t += 0.05) for (const { id, pose } of flowers.poses(t)) if (id !== 'late') assert.equal(pose.lift, 0);
  for (const { id, x, s } of flowers.poses(10.6)) { assert.ok(Math.abs(x - end.get(id).x) < 0.01); assert.ok(Math.abs(s - end.get(id).s) < 1e-6); }
});
test('garden_all_pictures_of_a_call_are_seen_at_once', () => { for (const narrow of [false, true]) { let before = 0; for (let n = 1; n <= 30; n++) { const columns = columnsOf(n, narrow); assert.ok(columns >= 1 && columns <= 5); if (n > 3) assert.ok(columns >= Math.min(before, 2)); before = columns; assert.ok(Math.ceil(n / columns) <= (n <= 16 ? 4 : 8), `${n}`); } } });
test('garden_what_goes_to_many_is_together_what_goes_to_one', () => {
  const steps = [[180, 12, 100_000], [270, 15, 220_000], [360, 20, 480_000], [540, 24, 1_100_000], [720, 30, 2_200_000], [1080, 30, 4_500_000]]; assert.equal(most(steps, false, 0), 5); assert.equal(most(steps, false, 1), 5); assert.equal(most(steps, false, 2), 4); assert.equal(most(steps, false, 400), 0);
  let before = 5; for (let n = 1; n < 40; n++) { const best = most(steps, false, n); assert.ok(best <= before); before = best; if (best) assert.ok(steps[best][2] * n <= 4_500_000); assert.ok(most(steps, true, n) >= best); }
});
test('garden_a_whole_picture_says_by_its_beginning_how_it_is_coded', () => {
  assert.equal(codeOf(Uint8Array.of(0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a)), OLD); assert.equal(codeOf(Uint8Array.of(0x82, 0x49, 0x83, 0x42, 0x00)), NEW); assert.equal(codeOf(new Uint8Array()), OLD); assert.ok(bitsFor(NEW, 1000) < bitsFor(OLD, 1000));
});
