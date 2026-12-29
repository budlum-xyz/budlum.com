/**
 * Pictures on their way to the card. A browser can open one beside everything
 * else, and nobody stands still meanwhile. But not every browser leaves the
 * numbers in it as they are when it does: so a single point is sent ahead, and
 * where it does not come out right every picture is opened as a page opens its.
 */
import { picture, type GL } from './gl.ts';

/** A point of 200, 100 and 50 that is half there. */
const POINT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mM4kWLUAAAFNQHfrDzxywAAAABJRU5ErkJggg==';
/** What has to come out of it, as it is and made as strong as it can be seen. */
const RIGHT = [[false, [200, 100, 50, 128]], [true, [100, 50, 25, 128]]] as const;
/** `thin` says that every point is to be as strong as it can be seen: then its smaller copies are right at the edges. */
const beside = (from: Blob, thin: boolean) => createImageBitmap(from, { premultiplyAlpha: thin ? 'premultiply' : 'none', colorSpaceConversion: 'none' });

const asked = new WeakMap<GL, Promise<boolean>>();
/** Whether this browser leaves the numbers in a picture as they are. It is asked once. */
function exact(gl: GL): Promise<boolean> {
  const had = asked.get(gl); if (had) return had;
  const made = (async () => {
    try {
      const from = new Blob([Uint8Array.from(atob(POINT), (c) => c.charCodeAt(0))], { type: 'image/png' }); const points = await Promise.all(RIGHT.map(([thin]) => beside(from, thin))); const frame = gl.createFramebuffer(); const out = new Uint8Array(4); let right = true;
      points.forEach((point, i) => { const [thin, want] = RIGHT[i]; const sheet = picture(gl, point, { thin, small: false }); point.close(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sheet, 0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteTexture(sheet); right &&= want.every((v, k) => Math.abs(v - out[k]) <= 1); });
      gl.deleteFramebuffer(frame); return right;
    } catch { return false; }
  })(); asked.set(gl, made); return made;
}

export async function sent(url: string): Promise<Blob> { const answer = await fetch(url); if (!answer.ok) throw new Error(`${url}: ${answer.status}`); return answer.blob(); }
/** The picture as the card takes it. */
export async function opened(gl: GL, from: Blob, thin = false): Promise<TexImageSource> {
  if (await exact(gl)) return beside(from, thin); const at = URL.createObjectURL(from);
  try { const one = new Image(); one.decoding = 'async'; one.src = at; await one.decode(); return one; } finally { URL.revokeObjectURL(at); }
}
/** The card has it: nobody needs it any more. */
export const closed = (one: TexImageSource) => { if (typeof ImageBitmap !== 'undefined' && one instanceof ImageBitmap) one.close(); };
