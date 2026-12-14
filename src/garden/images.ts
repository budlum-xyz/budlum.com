import { MAX_IMAGE_BYTES } from './content.ts';

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';
import { toBuffer } from './crypto.ts';

export function imageType(bytes: Uint8Array): ImageMime | null {
  if (bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return 'image/png';
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

export async function validateImage(bytes: Uint8Array) {
  const mime = imageType(bytes);
  if (!mime || !bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error('Choose a PNG, JPEG or WebP image smaller than 4 MB.');
  try {
    const bitmap = await createImageBitmap(new Blob([toBuffer(bytes)], { type: mime }));
    const valid = bitmap.width > 0 && bitmap.height > 0 && bitmap.width * bitmap.height <= 32000000;
    bitmap.close();
    if (!valid) throw new Error('Image dimensions are too large.');
  } catch { throw new Error('This image could not be opened. Choose a valid image of up to 32 megapixels.'); }
  return mime;
}
