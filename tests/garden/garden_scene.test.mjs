/** Nine QR codes as one picture in nine colours, and out of it again. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { qrOf, versionFor } from '../../src/garden/qr.ts';
import { apart, merge, ninefold, TOGETHER } from '../../src/garden/scene.ts';

const packed = (modules) => { const side = modules.length; const bits = new Uint8Array(Math.ceil((side * side) / 8)); modules.flat().forEach((dark, i) => { if (dark) bits[i >> 3] |= 128 >> (i & 7); }); return { side, bits }; };
const letters = (text) => new TextEncoder().encode(text);
const symbol = (text, version = 3) => qrOf(letters(text), version);

test('garden_nine_codes_are_one_picture_and_can_be_told_apart', () => {
  // What travels is sealed: no two of the codes have anything in common.
  const sealed = (of) => { let state = of * 2654435761 + 7; return Uint8Array.from({ length: 40 }, () => { state = Math.imul(state ^ (state >>> 15), 2246822519) + 13; return state & 255; }); };
  const nine = Array.from({ length: TOGETHER }, (_, i) => qrOf(sealed(i + 1), 3)); const scene = merge(nine.map(packed)); assert.equal(scene.side, nine[0].length);
  nine.forEach((modules, which) => assert.deepEqual(apart(scene, which), modules.flat(), `the ${which + 1}. code`));
  // Every place shows the sum of the codes that are dark there: one of 512 colours.
  assert.ok(Math.max(...scene.sums) <= 511); assert.ok(new Set(scene.sums).size > 150, 'most sums are there');
});

test('garden_fewer_codes_share_the_nine_colours', () => {
  const [a, b, c] = ['one', 'two', 'three'].map((text) => symbol(text)); const alone = merge([packed(a)]); assert.deepEqual([...new Set(alone.sums)].sort((x, y) => x - y), [0, 511], 'one alone is black');
  const three = merge([a, b, c].map(packed)); a.flat().forEach((dark, i) => { assert.equal(three.sums[i], (dark ? 7 : 0) + (b.flat()[i] ? 56 : 0) + (c.flat()[i] ? 448 : 0)); });
  assert.equal(merge([]), null);
});

test('garden_a_short_word_has_every_colour_too', () => {
  for (const text of ['ok', 'Bring the gloves', 'x'.repeat(400)]) {
    const scene = ninefold(letters(text)); const codes = Array.from({ length: TOGETHER }, (_, which) => apart(scene, which).map(Number).join('')); assert.equal(new Set(codes).size, TOGETHER, `${text.slice(0, 9)}: nine codes, and no two alike`);
    const bits = [0, 0, 0]; for (const sum of scene.sums) { if (sum & 7) bits[0] += 1; if (sum & 56) bits[1] += 1; if (sum & 448) bits[2] += 1; } for (const count of bits) assert.ok(count > scene.sums.length * 0.5, `${text.slice(0, 9)}: ${bits}`);
    assert.deepEqual(ninefold(letters(text)).sums, scene.sums, 'the same words are the same picture');
  }
  assert.ok(versionFor(14) <= versionFor(200));
});
