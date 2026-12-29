/**
 * A photograph as it was taken, without what its file says about where, when
 * and with what. Not one of its pixels is touched: only the parts of the file
 * that show the picture go on, and what else is in it stays behind. Which way
 * up it is stays. And a film leaves the same behind.
 */
const text = (bytes: Uint8Array, at: number, long: number) => String.fromCharCode(...bytes.subarray(at, at + long));
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Which way up a photograph is, from the one place among its tags that says so. */
function upOf(tags: Uint8Array): number {
  if (tags.length < 14) return 1; const view = viewOf(tags); const small = view.getUint16(0) === 0x4949; const first = view.getUint32(4, small); if (first + 2 > tags.length) return 1; const count = view.getUint16(first, small);
  for (let i = 0; i < count; i++) { const one = first + 2 + i * 12; if (one + 12 > tags.length) break; if (view.getUint16(one, small) === 0x0112) { const up = view.getUint16(one + 8, small); return up >= 1 && up <= 8 ? up : 1; } }
  return 1;
}
/** The tags of a file, after the word that stands before them in most. */
const tagged = (part: Uint8Array) => (text(part, 0, 4) === 'Exif' ? part.subarray(6) : part);
/** The smallest tags there are: which way up a picture is, and nothing else. */
const only = (up: number) => [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, up, 0, 0, 0, 0, 0, 0];

/** Of what programs write into a photograph a picture needs three: how large a dot is, which colours are meant, and how they are written. */
const drawn = (kind: number, part: Uint8Array) => (kind === 0xe0 ? text(part, 4, 4) === 'JFIF' : kind === 0xe2 ? text(part, 4, 11) === 'ICC_PROFILE' : kind === 0xee ? text(part, 4, 5) === 'Adobe' : kind < 0xe0 || (kind > 0xef && kind !== 0xfe));
function jpeg(bytes: Uint8Array): Uint8Array[] | null {
  const view = viewOf(bytes); const out: Uint8Array[] = [bytes.subarray(0, 2)]; let at = 2; let seen = false;
  while (at + 2 <= bytes.length) {
    if (bytes[at] !== 0xff) return null; const kind = bytes[at + 1]; if (kind === 0xff) { at += 1; continue; }
    // Here it ends. The film of the moment and the second picture that phones hang on behind it are not in the picture.
    if (kind === 0xd9) { out.push(bytes.subarray(at, at + 2)); return out; }
    if (kind === 0x01 || (kind >= 0xd0 && kind <= 0xd8)) { out.push(bytes.subarray(at, at + 2)); at += 2; continue; }
    if (at + 4 > bytes.length) break; const long = 2 + view.getUint16(at + 2); if (long < 4 || at + long > bytes.length) return null; const part = bytes.subarray(at, at + long);
    // After this part comes the picture itself, or one layer of it, up to the next part.
    if (kind === 0xda) { seen = true; let end = bytes.indexOf(0xff, at + long); while (end >= 0 && (bytes[end + 1] === 0 || (bytes[end + 1] >= 0xd0 && bytes[end + 1] <= 0xd7))) end = bytes.indexOf(0xff, end + 2); if (end < 0 || end + 1 >= bytes.length) end = bytes.length; out.push(bytes.subarray(at, end)); at = end; continue; }
    if (kind === 0xe1) { const up = text(part, 4, 4) === 'Exif' ? upOf(tagged(part.subarray(4))) : 1; if (up !== 1) out.push(Uint8Array.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, ...only(up)])); } else if (drawn(kind, part)) out.push(part); at += long;
  }
  return seen ? out : null;
}

/** What every part of a PNG ends with. */
function sum(bytes: Uint8Array): number { let crc = ~0; for (const one of bytes) { crc ^= one; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); } return ~crc >>> 0; }
/** The parts a PNG may be without and a picture is shown with: its colours, what can be seen through, the size of a dot, and how it moves. */
const SHOWN = ['tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'mDCV', 'cLLI', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT'];
function png(bytes: Uint8Array): Uint8Array[] | null {
  const view = viewOf(bytes); const out: Uint8Array[] = [bytes.subarray(0, 8)]; let at = 8;
  while (at + 12 <= bytes.length) {
    const long = 12 + view.getUint32(at); if (at + long > bytes.length) return null; const kind = text(bytes, at + 4, 4);
    if (kind === 'eXIf') { const up = upOf(tagged(bytes.subarray(at + 8, at + long - 4))); if (up !== 1) { const part = Uint8Array.from([0, 0, 0, 26, 0x65, 0x58, 0x49, 0x66, ...only(up), 0, 0, 0, 0]); viewOf(part).setUint32(34, sum(part.subarray(4, 34))); out.push(part); } }
    else if (/^[A-Z]/.test(kind) || SHOWN.includes(kind)) out.push(bytes.subarray(at, at + long)); at += long; if (kind === 'IEND') return out;
  }
  return null;
}
function webp(bytes: Uint8Array): Uint8Array[] | null {
  const view = viewOf(bytes); const out: Uint8Array[] = []; const end = Math.min(bytes.length, 8 + view.getUint32(4, true)); let at = 12; let first: Uint8Array | null = null;
  while (at + 8 <= end) {
    const long = 8 + view.getUint32(at + 4, true); const whole = long + (long % 2); if (at + long > bytes.length) return null; const kind = text(bytes, at, 4);
    // The first part says which others there are.
    if (kind === 'VP8X') { first = bytes.slice(at, at + whole); first[8] &= ~0x0c; out.push(first); } else if (['VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP'].includes(kind)) out.push(bytes.subarray(at, at + whole));
    else if (kind === 'EXIF' && first) { const up = upOf(tagged(bytes.subarray(at + 8, at + long))); if (up !== 1 && !(first[8] & 0x08)) { first[8] |= 0x08; out.push(Uint8Array.from([0x45, 0x58, 0x49, 0x46, 26, 0, 0, 0, ...only(up)])); } } at += whole;
  }
  const head = bytes.slice(0, 12); viewOf(head).setUint32(4, 4 + out.reduce((n, part) => n + part.length, 0), true); return out.length ? [head, ...out] : null;
}

/** Films, and the pictures phones write in the way of films, are boxes in boxes. Everything in one is found by its place in the file, so nothing is taken out of it: what goes no further is emptied where it lies. */
type Box = { kind: string; /** Where its name stands, and where what is in it begins and ends. */ name: number; from: number; to: number };
function boxes(bytes: Uint8Array, from = 0, to = bytes.length): Box[] {
  const view = viewOf(bytes); const all: Box[] = []; for (let at = from; at + 8 <= to;) { const [head, long] = boxed(view, at, to); if (long < head || at + long > to) break; all.push({ kind: text(bytes, at + 4, 4), name: at + 4, from: at + head, to: at + long }); at += long; } return all;
}
/** How long the box at a place says it is, and how much of that is its head. */
const boxed = (view: DataView, at: number, to: number): [head: number, long: number] => { const long = view.getUint32(at); return long === 1 && at + 16 <= view.byteLength ? [16, view.getUint32(at + 8) * 2 ** 32 + view.getUint32(at + 12)] : [8, long || to - at]; };
/** From here on this box is only room. */
function empty(bytes: Uint8Array, { name, from, to }: Box) { bytes.set([0x66, 0x72, 0x65, 0x65], name); bytes.fill(0, from, to); }

/** How a picture begins that was written in the way of films. */
const HEIF = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'mif2', 'msf1', 'avif', 'avis'];
/** Tags that say nothing. */
const NOTHING = [0, 0, 0, 6, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0];
function heif(bytes: Uint8Array): Uint8Array[] | null {
  const own = bytes.slice(); const view = viewOf(own); const top = boxes(own); const meta = top.find(({ kind }) => kind === 'meta'); if (!meta) return null; const inside = boxes(own, meta.from + 4, meta.to); const [names, places] = ['iinf', 'iloc'].map((one) => inside.find(({ kind }) => kind === one)); if (!names || !places) return null;
  // First which of the things in it are not the picture: tags, and what programs write in words.
  const away = new Map<number, string>(); for (const { kind, from } of boxes(own, names.from + (own[names.from] ? 8 : 6), names.to)) { if (kind !== 'infe') return null; const version = own[from]; if (version < 2) return null; const wide = version > 2 ? 4 : 2; const what = text(own, from + 4 + wide + 2, 4); if (['Exif', 'mime', 'uri '].includes(what)) away.set(wide > 2 ? view.getUint32(from + 4) : view.getUint16(from + 4), what); }
  // Then where they lie.
  const version = own[places.from]; const sizes = view.getUint16(places.from + 4); const [offset, length, base, index] = [12, 8, 4, 0].map((by) => (sizes >> by) & 15); let at = places.from + 6; const read = (wide: number) => { let n = 0; for (let i = 0; i < wide; i++) n = n * 256 + view.getUint8(at + i); at += wide; return n; };
  const data = inside.find(({ kind }) => kind === 'idat')?.from ?? null; let found = 0;
  for (let left = read(version < 2 ? 2 : 4); left > 0; left--) {
    const what = away.get(read(version < 2 ? 2 : 4)); const way = version ? read(2) & 15 : 0; const other = read(2); const start = read(base); const pieces = read(2); if (what) found += 1;
    for (let i = 0; i < pieces; i++) {
      if (version) read(index); const from = start + read(offset); const long = read(length); if (!what) continue; const begin = way === 0 ? from : way === 1 && data !== null ? data + from : NaN; const end = begin + long; if (other || !long || !(begin >= 0 && end <= own.length)) return null;
      own.fill(what === 'mime' ? 0x20 : 0, begin, end); if (what === 'Exif' && !i && long >= NOTHING.length) own.set(NOTHING, begin);
    }
  }
  if (found < away.size) return null;
  // And what hangs beside it: a film of the moment, and whatever a program thought of.
  for (const one of top) if (one.kind === 'moov') told(own, one); else if (!['ftyp', 'meta', 'mdat', 'moof', 'mfra', 'sidx', 'free', 'skip', 'wide'].includes(one.kind)) empty(own, one);
  return [own.subarray(0, top[top.length - 1].to)];
}
/** Empties what the head of a film says of the place, of the time and of the phone. The words a song or a chapter is called by stay. */
function told(bytes: Uint8Array, head: Box) {
  for (const one of boxes(bytes, head.from, head.to)) {
    if (['trak', 'mdia'].includes(one.kind)) told(bytes, one); else if (['mvhd', 'tkhd', 'mdhd'].includes(one.kind)) bytes.fill(0, one.from + 4, Math.min(one.to, one.from + (bytes[one.from] ? 20 : 12)));
    else if (one.kind === 'udta') told(bytes, one); else if (['\xa9xyz', 'loci', '\xa9mak', '\xa9mod', '\xa9day', '\xa9swr', 'smta'].includes(one.kind)) empty(bytes, one);
    // What phones say of themselves stands in one of these under names of their makers. In a film it begins at once, in a song four bytes later.
    else if (one.kind === 'meta' && [0, 4].some((late) => boxes(bytes, one.from + late, one.to).some(({ kind, from }) => kind === 'hdlr' && text(bytes, from + 8, 4) === 'mdta'))) empty(bytes, one);
  }
}
/** The largest head of a film that is read here. */
const HEAD = 256 * 1024 * 1024;
/** A film without the same. Only its head is read, however large the film is, and one that is made otherwise is what it was. */
export async function bareFilm(film: Blob): Promise<Blob> {
  const parts: BlobPart[] = []; let at = 0;
  while (at + 8 <= film.size) {
    const view = viewOf(new Uint8Array(await film.slice(at, at + 16).arrayBuffer())); const [head, long] = boxed(view, 0, film.size - at); const kind = text(new Uint8Array(view.buffer), 4, 4); if (long < head || at + long > film.size || (!at && !['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(kind)) || kind === 'moof') break;
    if ((kind !== 'moov' && kind !== 'uuid') || long > HEAD) parts.push(film.slice(at, at + long));
    else { const bytes = new Uint8Array(await film.slice(at, at + long).arrayBuffer()); const [whole] = boxes(bytes); if (kind === 'moov') told(bytes, whole); else empty(bytes, whole); parts.push(bytes); } at += long;
  }
  return at ? new Blob([...parts, film.slice(at)], { type: film.type }) : film;
}

/** Which kind of picture a file is, by how it begins. */
const kindOf = (bytes: Uint8Array) => (bytes.length < 16 ? null : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? jpeg : text(bytes, 1, 3) === 'PNG' ? png : text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 4) === 'WEBP' ? webp : text(bytes, 4, 4) === 'ftyp' && HEIF.includes(text(bytes, 8, 4)) ? heif : null);
/** Whether the first bytes of a file are those of a picture that is known here. */
export const pictured = (bytes: Uint8Array): boolean => kindOf(bytes) !== null;
/** The parts of `bytes` that are the picture, or nothing where this is no file of a kind that is known here, or one that cannot be read. */
export function bare(bytes: Uint8Array): Uint8Array[] | null { try { return kindOf(bytes)?.(bytes) ?? null; } catch { return null; } }
