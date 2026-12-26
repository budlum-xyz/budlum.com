/**
 * Pictures, sounds and files on their way into a garden. A photograph is
 * made as small as a screen needs before it leaves the page: every member's
 * phone keeps a part of it.
 */
import { WRITTEN, type Language } from './l10n';
import { upload } from './local';

/** One file a post or a message carries, as the app takes it. */
export type Seed = { upload: string; type: string; width: number; height: number; name: string; bytes: number };
/** The longer side of a picture, and the quality it is written in. */
const SIDE = 1600;
const QUALITY = 0.82;
/** The largest file one object may be. */
export const MAX_BYTES = 256 * 1024 * 1024;

const still = (type: string) => /^image\/(?:jpeg|png|webp|avif|heic|heif|bmp)$/.test(type);

async function smaller(file: Blob): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (!still(file.type)) return null;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, SIDE / Math.max(picture.width, picture.height));
    const width = Math.max(1, Math.round(picture.width * scale)); const height = Math.max(1, Math.round(picture.height * scale));
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d')?.drawImage(picture, 0, 0, width, height);
    picture.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', QUALITY));
    if (!blob) return null;
    // A picture that is small already stays the file it is.
    return blob.size < file.size || scale < 1 ? { blob, width, height } : { blob: file, width, height };
  } catch { return null; }
}

/** The size of a video or of a picture that is kept as it is. */
function measure(file: Blob): Promise<{ width: number; height: number }> {
  const none = { width: 0, height: 0 };
  if (!/^(?:image|video)\//.test(file.type)) return Promise.resolve(none);
  // An address the browser made, and written as one: nothing of the file is read as part of the page.
  const url = encodeURI(URL.createObjectURL(file));
  return new Promise<{ width: number; height: number }>((resolve) => {
    const done = (size: { width: number; height: number }) => { URL.revokeObjectURL(url); resolve(size); };
    if (file.type.startsWith('video/')) {
      const video = document.createElement('video');
      video.preload = 'metadata'; video.onloadedmetadata = () => done({ width: video.videoWidth, height: video.videoHeight }); video.onerror = () => done(none);
      video.src = url;
    } else {
      const image = new Image();
      image.onload = () => done({ width: image.naturalWidth, height: image.naturalHeight }); image.onerror = () => done(none);
      image.src = url;
    }
  });
}

/** Take a file the user chose: make it small if it can be, and hand it to the app. */
export async function plant(file: File | Blob): Promise<Seed> {
  const small = await smaller(file);
  const blob = small?.blob ?? file;
  const { width, height } = small ?? await measure(file);
  const { upload: name, bytes } = await upload(blob);
  const title = 'name' in file ? file.name : '';
  return { upload: name, type: (blob.type || 'application/octet-stream').split(';')[0], width, height, name: title, bytes };
}

/** A voice message, recorded until `stop`. */
export async function recorder(): Promise<{ stop: () => Promise<Blob>; cancel: () => void }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
  const machine = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32_000 } : undefined);
  const parts: Blob[] = [];
  machine.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
  machine.start();
  const quiet = () => stream.getTracks().forEach((track) => track.stop());
  return {
    stop: () => new Promise((resolve) => { machine.onstop = () => { quiet(); resolve(new Blob(parts, { type: machine.mimeType })); }; machine.stop(); }),
    // Also called once a recording was stopped and taken.
    cancel: () => { machine.onstop = null; if (machine.state !== 'inactive') machine.stop(); quiet(); },
  };
}

/** `12.4 MB`, in the user's own numbers. */
export function size(bytes: number, language: string): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes; let unit = 0;
  while (value >= 1000 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${new Intl.NumberFormat(WRITTEN[language as Language], { maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0 }).format(value)} ${units[unit]}`;
}
