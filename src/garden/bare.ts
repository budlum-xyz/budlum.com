/**
 * A photograph as it was taken, without what its file says about where, when
 * and with what. Not one of its pixels is touched: only the parts of the file
 * that are not the picture are left out. Which way up it is stays.
 */
const at32 = (view: DataView, at: number) => view.getUint32(at);
const text = (bytes: Uint8Array, at: number, long: number) => String.fromCharCode(...bytes.subarray(at, at + long));

/** Which way up a photograph is, from the one place in its file that says so. */
function upOf(bytes: Uint8Array): number {
  if (text(bytes, 0, 4) !== 'Exif') return 1; const view = new DataView(bytes.buffer, bytes.byteOffset + 6, bytes.byteLength - 6); const small = view.byteLength > 8 && view.getUint16(0) === 0x4949; if (view.byteLength < 14) return 1;
  const first = view.getUint32(4, small); if (first + 2 > view.byteLength) return 1; const count = view.getUint16(first, small);
  for (let i = 0; i < count; i++) { const one = first + 2 + i * 12; if (one + 12 > view.byteLength) break; if (view.getUint16(one, small) === 0x0112) { const up = view.getUint16(one + 8, small); return up >= 1 && up <= 8 ? up : 1; } }
  return 1;
}
/** The smallest part that says which way up a picture is, and nothing else. */
const only = (up: number) => Uint8Array.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, up, 0, 0, 0, 0, 0, 0]);

function jpeg(bytes: Uint8Array): Uint8Array[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const out: Uint8Array[] = [bytes.subarray(0, 2)]; let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null; const kind = bytes[at + 1]; if (kind === 0xff) { at += 1; continue; }
    // From here on it is the picture itself.
    if (kind === 0xda) { out.push(bytes.subarray(at)); return out; }
    const long = 2 + view.getUint16(at + 2); if (long < 4 || at + long > bytes.length) return null; const part = bytes.subarray(at, at + long);
    if (kind === 0xe1) { const up = upOf(part.subarray(4)); if (up !== 1) out.push(only(up)); } else if (kind !== 0xed && kind !== 0xfe) out.push(part); at += long;
  }
  return null;
}
function png(bytes: Uint8Array): Uint8Array[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const out: Uint8Array[] = [bytes.subarray(0, 8)]; let at = 8;
  while (at + 12 <= bytes.length) { const long = 12 + at32(view, at); if (at + long > bytes.length) return null; const kind = text(bytes, at + 4, 4); if (!['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'].includes(kind)) out.push(bytes.subarray(at, at + long)); at += long; if (kind === 'IEND') return out; }
  return null;
}
function webp(bytes: Uint8Array): Uint8Array[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const out: Uint8Array[] = []; let at = 12;
  while (at + 8 <= bytes.length) {
    const long = 8 + view.getUint32(at + 4, true); const whole = long + (long % 2); if (at + long > bytes.length) return null; const kind = text(bytes, at, 4);
    // The first part says which others there are.
    if (kind === 'VP8X') { const part = bytes.slice(at, at + whole); part[8] &= ~0x0c; out.push(part); } else if (kind !== 'EXIF' && kind !== 'XMP ') out.push(bytes.subarray(at, at + whole)); at += whole;
  }
  const head = bytes.slice(0, 12); new DataView(head.buffer).setUint32(4, 4 + out.reduce((n, part) => n + part.length, 0), true); return [head, ...out];
}

/** The parts of `bytes` that are the picture, or nothing where this is no file of a kind that is known here. */
export function bare(bytes: Uint8Array): Uint8Array[] | null {
  if (bytes.length < 16) return null; if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpeg(bytes); if (text(bytes, 1, 3) === 'PNG') return png(bytes); if (text(bytes, 0, 4) === 'RIFF' && text(bytes, 8, 4) === 'WEBP') return webp(bytes); return null;
}
