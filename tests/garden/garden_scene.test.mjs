/** Twenty-four QR codes as one picture, and out of it again. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { qrOf, versionFor } from '../../src/garden/qr.ts';
import { apart, merge, gathered, TOGETHER } from '../../src/garden/scene.ts';

const packed = (modules) => { const side = modules.length; const bits = new Uint8Array(Math.ceil((side * side) / 8)); modules.flat().forEach((dark, i) => { if (dark) bits[i >> 3] |= 128 >> (i & 7); }); return { side, bits }; };
const letters = (text) => new TextEncoder().encode(text);
const symbol = (text, version = 3) => qrOf(letters(text), version);

test('garden_twenty_four_codes_are_one_picture_and_can_be_told_apart', () => {
  // What travels is sealed: no two of the codes have anything in common.
  const sealed = (of) => { let state = of * 2654435761 + 7; return Uint8Array.from({ length: 40 }, () => { state = Math.imul(state ^ (state >>> 15), 2246822519) + 13; return state & 255; }); };
  const all = Array.from({ length: TOGETHER }, (_, i) => qrOf(sealed(i + 1), 3)); const scene = merge(all.map(packed)); assert.equal(scene.side, all[0].length);
  all.forEach((modules, which) => assert.deepEqual(apart(scene, which), modules.flat(), `the ${which + 1}. code`));
  // Every place shows the sum of the codes that are dark there: a colour of its own.
  assert.equal(TOGETHER, 24); assert.ok(Math.max(...scene.sums) < 2 ** 24); assert.ok(new Set(scene.sums).size > scene.sums.length * 0.3, 'most places have a colour of their own');
});

test('garden_fewer_codes_share_the_inks', () => {
  const [a, b, c] = ['one', 'two', 'three'].map((text) => symbol(text)); const alone = merge([packed(a)]); assert.deepEqual([...new Set(alone.sums)].sort((x, y) => x - y), [0, 2 ** 24 - 1], 'one alone is black');
  const three = merge([a, b, c].map(packed)); a.flat().forEach((dark, i) => { assert.equal(three.sums[i], (dark ? 0xff : 0) + (b.flat()[i] ? 0xff00 : 0) + (c.flat()[i] ? 0xff0000 : 0)); });
  assert.equal(merge([]), null);
});

test('garden_a_short_word_has_every_colour_too', () => {
  for (const text of ['ok', 'Bring the gloves', 'x'.repeat(400)]) {
    const scene = gathered(letters(text)); const codes = Array.from({ length: TOGETHER }, (_, which) => apart(scene, which).map(Number).join('')); assert.equal(new Set(codes).size, TOGETHER, `${text.slice(0, 9)}: all of them, and no two alike`);
    const bits = [0, 0, 0]; for (const sum of scene.sums) { if (sum & 0xff) bits[0] += 1; if (sum & 0xff00) bits[1] += 1; if (sum & 0xff0000) bits[2] += 1; } for (const count of bits) assert.ok(count > scene.sums.length * 0.5, `${text.slice(0, 9)}: ${bits}`);
    assert.deepEqual(gathered(letters(text)).sums, scene.sums, 'the same words are the same picture');
  }
  assert.ok(versionFor(14) <= versionFor(200));
});
