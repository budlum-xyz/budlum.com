/** Pictures: what leaves with one, and how wide the tab is it stands in. And the way the flower takes to the pointer. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 } from 'node:zlib';
import { bare, bareFilm, pictured } from '../../src/garden/bare.ts';
import { towards } from '../../src/garden/spot.ts';
import { plan, widened } from '../../src/garden/tabs.ts';
import { WRITTEN } from './photographs.ts';

const bytes = (...parts) => Uint8Array.from(parts.flatMap((part) => (typeof part === 'string' ? [...Buffer.from(part, 'latin1')] : typeof part === 'number' ? [part] : [...part])));
const whole = (parts) => bytes(...parts);
const segment = (kind, body) => bytes(0xff, kind, (body.length + 2) >> 8, (body.length + 2) & 255, body);
const holds = (all, words) => Buffer.from(all).includes(Buffer.from(words, 'latin1'));
/** The tags of a photograph: which way up it is, and after them where it was taken. */
const tags = (up) => bytes('MM', 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, up, 0, 0, 0, 0, 0, 0, 'GPS 41.0082N 28.9784E');
const scan = bytes(0xff, 0xda, 0, 4, 1, 2, 9, 8, 0xff, 0, 7, 0xff, 0xd3, 6, 5, 0xff, 0xd9);
const long = (n) => bytes(n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255);
const chunk = (kind, body) => bytes(long(body.length), kind, body, long(crc32(bytes(kind, body))));
const PNG = bytes(0x89, 'PNG\r\n', 0x1a, '\n');
const riff = (kind, body) => bytes(kind, body.length & 255, body.length >> 8, 0, 0, body, body.length % 2 ? [0] : []);
const box = (kind, ...body) => { const inside = bytes(...body); return bytes(long(inside.length + 8), kind, inside); };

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

test('garden_a_broken_photograph_leaves_without_its_place_too', () => {
  // Tags that end before they begin, and others after them: none of it goes on, and nothing breaks off on the way.
  for (const short of [bytes('Exif'), bytes('Exif', 0), bytes('Exif', 0, 0), bytes('Exif', 0, 0, 'MM'), bytes()]) { const left = whole(bare(bytes(0xff, 0xd8, segment(0xe1, short), segment(0xe1, bytes('Exif', 0, 0, tags(6))), scan))); assert.ok(!holds(left, 'GPS')); assert.equal(left.length, 2 + 36 + scan.length); }
  // Neither does what programs of other makers write, nor what stands between two layers of the picture.
  const first = scan.subarray(0, scan.length - 2); const layered = whole(bare(bytes(0xff, 0xd8, segment(0xe0, bytes('JFIF', 0)), segment(0xe0, bytes('JFXX', 0, 'GPS')), segment(0xe2, bytes('ICC_PROFILE', 0, 1, 1)), segment(0xe2, bytes('MPF', 0, 'GPS')), segment(0xeb, bytes('JP GPS')), segment(0xec, bytes('Ducky GPS')), segment(0xee, bytes('Adobe', 0)), first, segment(0xfe, bytes('GPS')), segment(0xc4, bytes(1, 2)), scan)));
  assert.ok(!holds(layered, 'GPS')); for (const word of ['JFIF', 'ICC_PROFILE', 'Adobe']) assert.ok(holds(layered, word), word); assert.equal(layered.filter((one, i) => one === 0xff && layered[i + 1] === 0xda).length, 2);
});

test('garden_what_a_phone_hangs_on_behind_a_photograph_goes_no_further', () => {
  const photo = bytes(0xff, 0xd8, segment(0xe0, bytes('JFIF', 0)), scan); const moment = bytes(photo, box('ftyp', 'mp42', 0, 0, 0, 0), box('moov', box('udta', box('\xa9xyz', 0, 8, 0, 0, '+41.0082'))));
  assert.deepEqual(whole(bare(moment)), photo, 'the film of the moment has a place too'); assert.deepEqual(whole(bare(bytes(photo, photo))), photo);
  const drawn = bytes(PNG, chunk('IHDR', bytes(1)), chunk('IDAT', bytes(2)), chunk('IEND', bytes())); assert.deepEqual(whole(bare(bytes(drawn, 'GPS'))), drawn); const web = bytes('RIFF', 14, 0, 0, 0, 'WEBP', riff('VP8 ', bytes(1, 2))); assert.deepEqual(whole(bare(bytes(web, riff('EXIF', bytes('GPS'))))), web);
});

test('garden_a_picture_of_every_kind_stays_the_way_up_it_was', () => {
  for (let up = 2; up <= 8; up++) {
    const photo = whole(bare(bytes(0xff, 0xd8, segment(0xe1, bytes('Exif', 0, 0, tags(up))), scan))); const drawn = whole(bare(bytes(PNG, chunk('IHDR', bytes(1)), chunk('eXIf', tags(up)), chunk('caBX', bytes('GPS')), chunk('gAMA', long(45455)), chunk('IDAT', bytes(2)), chunk('IEND', bytes()))));
    const web = whole(bare(bytes('RIFF', 98, 0, 0, 0, 'WEBP', riff('VP8X', bytes(0x0c, 0, 0, 0, 1, 0, 0, 1, 0, 0)), riff('VP8 ', bytes(1, 2)), riff('EXIF', bytes('Exif', 0, 0, tags(up)))))); assert.equal(web[20] & 0x0c, 8, 'the first part of it says that there are tags');
    for (const left of [photo, drawn, web]) { const at = Buffer.from(left).indexOf(bytes('MM', 0, 0x2a)); assert.ok(at > 0); assert.equal(left[at + 19], up); assert.ok(!holds(left, 'GPS')); }
    assert.ok(holds(drawn, 'gAMA')); const at = Buffer.from(drawn).indexOf('eXIf'); assert.deepEqual(drawn.subarray(at + 30, at + 34), long(crc32(drawn.subarray(at, at + 30))), 'and the part ends with its own sum');
  }
});

test('garden_a_picture_written_like_a_film_leaves_without_its_place', () => {
  // One an encoder wrote: its tags and its words lie before the picture, and the picture is found where it was.
  const real = Uint8Array.from(WRITTEN); const seen = real.subarray(real.length - 46); assert.ok(holds(real, 'GPS') && holds(real, 'mine')); const left = whole(bare(real));
  assert.equal(left.length, real.length); assert.ok(!holds(left, 'GPS') && !holds(left, 'mine') && !holds(left, 'adobe')); assert.deepEqual(left.subarray(left.length - 46), seen); assert.deepEqual(left.subarray(0, 412), real.subarray(0, 412), 'and all that says where it is');
  // The other ways to say where something lies: by numbers of other sizes, in two pieces, and inside the head itself.
  const entry = (version, id, what, more = '') => box('infe', version, 0, 0, 0, ...(version > 2 ? [0, 0, id >> 8, id & 255] : [id >> 8, id & 255]), 0, 0, what, more, 0); const nil = bytes(0, 0, 0, 0);
  const made = (inside) => { const head = box('ftyp', 'heic', nil, 'mif1'); const before = box('meta', nil, box('hdlr', nil, nil, 'pict'), box('iinf', 1, 0, 0, 0, 0, 0, 0, 3, entry(2, 1, 'hvc1'), entry(2, 2, 'Exif'), entry(3, 3, 'mime', 'XMP')), box('iloc', 1, 0, 0, 0, 0x44, 0x04, 0, 3, inside)); return { head, before }; };
  const places = (at) => bytes(0, 1, 0, 0, 0, 0, 0, 1, nil, long(at), long(5), 0, 2, 0, 0, 0, 0, 0, 2, nil, long(at + 5), long(4), nil, long(at + 9), long(9), 0, 3, 0, 1, 0, 0, 0, 1, nil, long(0), long(4));
  const { head, before } = made(places(0)); const at = head.length + before.length + 12 + 8; const file = bytes(head, box('meta', bytes(made(places(at)).before).subarray(8), box('idat', 'mine')), box('mdat', 'BLOOM', 'GPS ', '41.0082N!'), box('mpvd', 'GPS and sound'), box('uuid', 'GPS'), 'SEFT GPS');
  const phone = whole(bare(file)); assert.ok(holds(file, 'BLOOM') && holds(phone, 'BLOOM')); for (const word of ['GPS', '41.0', 'mine', 'sound', 'SEFT']) assert.ok(!holds(phone, word), word); assert.equal(Buffer.from(phone).indexOf('BLOOM'), Buffer.from(file).indexOf('BLOOM'));
  // Where it cannot be told what belongs to what, it is said that this is a picture and none that can be read.
  const odd = bytes(head, box('meta', nil, box('iinf', nil, 0, 1, box('infe', 1, 0, 0, 0, 0, 2, 0, 0, 'Exif')), box('iloc', nil, 0x44, 0, 0, 0)), box('mdat', 'GPS')); assert.ok(pictured(odd)); assert.equal(bare(odd), null);
});

test('garden_a_film_leaves_without_its_place', async () => {
  const clock = (late) => bytes(0, 0, 0, 0, 'when', 'then', late); const says = box('hdlr', 0, 0, 0, 0, 0, 0, 0, 0, 'mdta'); const sings = box('hdlr', 0, 0, 0, 0, 0, 0, 0, 0, 'mdir');
  const moov = box('moov', box('mvhd', clock('RATE')), box('trak', box('tkhd', clock('WIDE')), box('mdia', box('mdhd', clock('BEAT')), box('minf', 'where every picture lies')), box('udta', box('loci', 'GPS'))), box('meta', says, box('keys', 'com.maker.location'), box('ilst', '+41.0082')), box('udta', box('\xa9xyz', '+41.0082'), box('\xa9mak', 'maker'), box('meta', 0, 0, 0, 0, sings, box('ilst', 'a song')), 0, 0, 0, 0));
  const parts = [box('ftyp', 'qt  '), box('mdat', 'the film itself'), moov, box('uuid', 'maker')]; const film = new Blob(parts, { type: 'video/quicktime' }); const read = []; const cut = film.slice.bind(film); film.slice = (from, to) => { const part = cut(from, to); const all = part.arrayBuffer.bind(part); part.arrayBuffer = () => { read.push([from, to]); return all(); }; return part; };
  const out = await bareFilm(film); const left = new Uint8Array(await out.arrayBuffer()); assert.equal(out.type, film.type); assert.equal(left.length, film.size, 'everything lies where it lay');
  for (const word of ['GPS', '41.0', 'maker', 'when', 'then']) assert.ok(!holds(left, word), word); for (const word of ['the film itself', 'where every picture lies', 'RATE', 'WIDE', 'BEAT', 'a song']) assert.ok(holds(left, word), word);
  assert.ok(read.every(([from, to]) => to - from <= 16 || from >= parts[0].length + parts[1].length), 'the film itself is not read for it');
  // What is made in another way, or cut off, is what it was.
  for (const other of [bytes(0x1a, 0x45, 0xdf, 0xa3, 'webm GPS'), bytes(parts[0], long(4000), 'moov', 'GPS'), bytes('GPS')]) assert.deepEqual(new Uint8Array(await (await bareFilm(new Blob([other]))).arrayBuffer()), other);
});

test('garden_no_file_however_broken_breaks_what_takes_its_place_out', async () => {
  // Whole ones of every kind, hurt in up to four places, cut off, or drawn out: a story for each seed.
  const heic = Uint8Array.from(WRITTEN); const film = bytes(box('ftyp', 'isom'), box('moov', box('mvhd', 0, 0, 0, 0, 'when', 'then'), box('udta', box('\xa9xyz', 'GPS')), box('meta', box('hdlr', 0, 0, 0, 0, 0, 0, 0, 0, 'mdta'))), box('mdat', 'pictures'));
  const all = [bytes(0xff, 0xd8, segment(0xe1, bytes('Exif', 0, 0, tags(3))), segment(0xdb, bytes(1, 2)), scan), bytes(PNG, chunk('IHDR', bytes(1)), chunk('eXIf', tags(3)), chunk('IDAT', bytes(2)), chunk('IEND', bytes())), bytes('RIFF', 90, 0, 0, 0, 'WEBP', riff('VP8X', bytes(0x0c, 0, 0, 0, 1, 0, 0, 1, 0, 0)), riff('VP8 ', bytes(1, 2)), riff('EXIF', tags(3))), heic, film];
  for (let seed = 1; seed <= 12_000; seed++) {
    let s = Math.imul(seed, 2654435761) >>> 0; const next = (n) => { s = (Math.imul(s ^ (s >>> 15), 2246822507) + 3266489909) >>> 0; return s % n; }; const file = bytes(all[seed % all.length]);
    for (let i = next(5); i > 0; i--) file[next(next(2) ? file.length : 48)] = next(3) ? next(256) : [0, 255, 1, 7][next(4)]; const story = next(3) ? file : next(2) ? file.subarray(0, next(file.length)) : bytes(file, file.subarray(next(file.length)));
    let out; assert.doesNotThrow(() => { out = bare(story); }, `story ${seed}`); if (out) assert.ok(out.reduce((n, part) => n + part.length, 0) <= story.length + 36, `story ${seed}: longer than it was`);
    if (seed % 5 === 4 && seed % 25 < 5) assert.equal((await bareFilm(new Blob([story]))).size, story.length, `story ${seed}`);
  }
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
