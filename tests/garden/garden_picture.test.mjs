/** Pictures: what leaves with one, and how wide the tab is it stands in. And the way the flower takes to the pointer. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bare } from '../../src/garden/bare.ts';
import { towards } from '../../src/garden/spot.ts';
import { plan, widened } from '../../src/garden/tabs.ts';

const bytes = (...parts) => Uint8Array.from(parts.flatMap((part) => (typeof part === 'string' ? [...Buffer.from(part, 'latin1')] : typeof part === 'number' ? [part] : [...part])));
const whole = (parts) => bytes(...parts);
const segment = (kind, body) => bytes(0xff, kind, (body.length + 2) >> 8, (body.length + 2) & 255, body);
const holds = (all, words) => Buffer.from(all).includes(Buffer.from(words, 'latin1'));

test('garden_a_photograph_leaves_without_its_place', () => {
  // A photograph on its side, whose file also names a place: what is seen stays to the last byte, and which way up it is.
  const side = bytes('Exif', 0, 0, 'MM', 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, 'GPS 41.0082N 28.9784E');
  const scan = bytes(0xff, 0xda, 0, 4, 1, 2, 9, 8, 7, 6, 5, 0xff, 0xd9); const table = segment(0xdb, bytes(1, 2, 3, 4)); const photo = bytes(0xff, 0xd8, segment(0xe0, bytes('JFIF', 0)), segment(0xe1, side), segment(0xfe, bytes('made by somebody')), table, scan);
  const left = whole(bare(photo)); assert.ok(!holds(left, 'GPS')); assert.ok(!holds(left, 'somebody')); assert.ok(holds(left, 'JFIF')); assert.deepEqual(left.subarray(left.length - scan.length), scan); assert.ok(Buffer.from(left).includes(Buffer.from(table)));
  const at = Buffer.from(left).indexOf('Exif'); assert.ok(at > 0); assert.equal(left[at + 6 + 8 + 2 + 9], 6);
  const chunk = (kind, body) => bytes(0, 0, 0, body.length, kind, body, 0, 0, 0, 0); const png = bytes(0x89, 'PNG\r\n', 0x1a, '\n', chunk('IHDR', bytes(1, 2, 3)), chunk('eXIf', bytes('GPS')), chunk('tEXt', bytes('by me')), chunk('IDAT', bytes(5, 6)), chunk('IEND', bytes()));
  const drawn = whole(bare(png)); assert.ok(!holds(drawn, 'GPS')); assert.ok(!holds(drawn, 'by me')); for (const part of ['IHDR', 'IDAT', 'IEND']) assert.ok(holds(drawn, part), part);
  const part = (kind, body) => bytes(kind, body.length, 0, 0, 0, body, body.length % 2 ? [0] : []); const inner = bytes(part('VP8X', bytes(0x0c, 0, 0, 0, 1, 0, 0, 1, 0, 0)), part('VP8 ', bytes(1, 2, 3)), part('EXIF', bytes('GPS!')), part('XMP ', bytes('mine'))); const webp = bytes('RIFF', inner.length + 4, 0, 0, 0, 'WEBP', inner);
  const web = whole(bare(webp)); assert.ok(!holds(web, 'GPS')); assert.ok(!holds(web, 'mine')); assert.equal(new DataView(web.buffer).getUint32(4, true), web.length - 8); assert.equal(web[20] & 0x0c, 0);
  // What is no picture known here is left as it is, and so is a file that is cut off.
  assert.equal(bare(bytes('%PDF-1.7 and so on, a document')), null); assert.equal(bare(photo.subarray(0, 40)), null);
});

test('garden_a_picture_that_lies_down_has_a_wider_tab', () => {
  for (const [w, h] of [[1920, 1080], [1440, 1000], [2560, 1300], [1180, 820]]) {
    const page = plan(w, h); const up = widened(page, 0.75, false); const lies = widened(page, 2.4, false);
    assert.ok(lies.large > up.large, `${w}`); if (!page.one) { assert.ok(lies.beside >= Math.min(page.wide, Math.ceil(356 / page.cell)), `${w}`); assert.equal(lies.right, lies.left + lies.beside + 2); } assert.ok(lies.right + lies.large <= page.columns, `${w}`); assert.ok(lies.left >= 7, `${w}`);
  }
  const page = plan(1920, 1080); assert.equal(widened(page, 0.75, false).large, page.wide); const phone = plan(390, 844); assert.equal(widened(phone, 2, false).large, phone.columns); assert.equal(widened(phone, 0.7, false).large, phone.wide);
});

test('garden_the_flower_comes_to_the_pointer_by_hops', () => {
  // Over open ground it comes nearer with every hop, never far at once, and stands still beside the pointer.
  let now = [10, 30]; let n = 0; for (; n < 60; n++) { const next = towards(now, [44, 12], () => true); if (!next) break; assert.ok(Math.hypot(next[0] - now[0], next[1] - now[1]) <= 3.4); now = next; }
  assert.ok(n > 6 && n < 60); assert.ok(Math.hypot(now[0] - 40, now[1] - 15) < 2.6, now.join());
  // It never stands where there is no ground: not under a tab, and not with its head in one.
  const free = (c, r) => !(c >= 20 && c < 38 && r >= 3 && r < 28); let at = [12, 16]; for (let i = 0; i < 60; i++) { const next = towards(at, [50, 14], free); if (!next) break; at = next; assert.ok(free(at[0], at[1]) && free(at[0] + 1, at[1] - 1)); } assert.ok(at[0] < 20);
});
