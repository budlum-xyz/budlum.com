/**
 * What a member shares, before it becomes a B.U.D. object.
 *
 * Messages and posts are a small JSON document. An image is the `GIMG`
 * magic, a length-prefixed JSON head (type, caption, reply) and the image
 * bytes. Everything a person wrote, the caption included, is inside the
 * sealed object; the chain sees only the content id and the object size.
 */
import { z } from 'zod';
import { concat, equal, Reader, u16, utf8 } from './bud/bytes.ts';
import type { ContentKind } from './chain.ts';

export const MAX_TEXT_BYTES = 16 * 1024;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_CAPTION_BYTES = 128;
const IMAGE_MAGIC = utf8('GIMG');
const hex64 = z.string().regex(/^[a-f0-9]{64}$/);
const textSchema = z.object({ v: z.literal(1), kind: z.enum(['message', 'post']), text: z.string().min(1), replyTo: hex64.nullable() }).strict();
const imageHeadSchema = z.object({ v: z.literal(1), mime: z.enum(['image/png', 'image/jpeg', 'image/webp']), caption: z.string(), replyTo: hex64.nullable() }).strict();

export type Content =
  | { kind: 'message' | 'post'; text: string; replyTo: string | null }
  | { kind: 'image'; mime: 'image/png' | 'image/jpeg' | 'image/webp'; caption: string; replyTo: string | null; image: Uint8Array };

// eslint-disable-next-line no-control-regex
const control = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;

export function encodeContent(content: Content): Uint8Array {
  if (content.kind === 'image') {
    if (utf8(content.caption).length > MAX_CAPTION_BYTES || /[\u0000-\u001f\u007f-\u009f]/.test(content.caption)) throw new Error('Use a caption of up to 128 bytes on one line.');
    if (!content.image.length || content.image.length > MAX_IMAGE_BYTES) throw new Error('Choose an image smaller than 4 MB.');
    const head = utf8(JSON.stringify({ v: 1, mime: content.mime, caption: content.caption, replyTo: content.replyTo }));
    return concat(IMAGE_MAGIC, u16(head.length), head, content.image);
  }
  const text = content.text.trim();
  if (!text) throw new Error('Write something first.');
  if (utf8(text).length > MAX_TEXT_BYTES) throw new Error('This message is too long.');
  if (control.test(text)) throw new Error('This message contains control characters.');
  return utf8(JSON.stringify({ v: 1, kind: content.kind, text, replyTo: content.replyTo }));
}

/** Read shared content back. `kind` is what the chain recorded; the content must agree with it. */
export function decodeContent(bytes: Uint8Array, kind: ContentKind): Content {
  if (kind === 'image') {
    const reader = new Reader(bytes);
    if (!equal(reader.take(4), IMAGE_MAGIC)) throw new Error('this is not an image');
    const head = imageHeadSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(reader.take(reader.u16()))));
    if (utf8(head.caption).length > MAX_CAPTION_BYTES) throw new Error('caption too long');
    const image = reader.take(reader.remaining).slice();
    if (!image.length || image.length > MAX_IMAGE_BYTES) throw new Error('image size out of range');
    return { kind: 'image', mime: head.mime, caption: head.caption, replyTo: head.replyTo, image };
  }
  const value = textSchema.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
  if (value.kind !== kind || utf8(value.text).length > MAX_TEXT_BYTES || control.test(value.text)) throw new Error('the content does not match its record');
  return { kind: value.kind, text: value.text, replyTo: value.replyTo };
}
