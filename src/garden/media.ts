/**
 * Pictures, sounds and files on their way into a garden. What somebody shares
 * stays with them and goes as it is: a photograph with every pixel it has, and
 * a file however large. Only an app from before that, where every member's
 * phone keeps a part of everything, gets a smaller picture.
 */
import { WRITTEN, type Language } from './l10n';
import { bare } from './bare';
import { isRenewed, upload } from './local';

/** One file a post or a message carries, as the app takes it. */
export type Seed = { upload: string; type: string; width: number; height: number; name: string; bytes: number };
/** The longer side of a picture for an app from before, and the quality it is written in. */
const SIDE = 2560;
const QUALITY = 0.9;
/** What a browser of any kind shows is not written anew. */
const KEPT = /^image\/(?:jpeg|png|webp)$/;
/** The largest file an app from before takes. There is no such size any more. */
const MOST = 256 * 1024 * 1024;
export const tooLarge = (file: Blob) => !isRenewed() && file.size > MOST;

const still = (type: string) => /^image\/(?:jpeg|png|webp|avif|heic|heif|bmp)$/.test(type);

async function smaller(file: Blob): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (!still(file.type)) return null;
  const whole = isRenewed(); let own: Blob | null = null;
  try {
    if (whole && KEPT.test(file.type)) { const parts = bare(new Uint8Array(await file.arrayBuffer())); if (parts) own = new Blob(parts as BlobPart[], { type: file.type }); }
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    if (own) { const { width, height } = picture; picture.close(); return { blob: own, width, height }; }
    const scale = Math.min(1, (whole ? 16_383 : SIDE) / Math.max(picture.width, picture.height));
    const width = Math.max(1, Math.round(picture.width * scale)); const height = Math.max(1, Math.round(picture.height * scale));
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d')?.drawImage(picture, 0, 0, width, height);
    picture.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', whole ? 0.96 : QUALITY));
    if (!blob) return null;
    // A picture that is small already stays the file it is.
    return whole || blob.size < file.size || scale < 1 ? { blob, width, height } : { blob: file, width, height };
    // One too large to be drawn here still leaves behind what it says of its place.
  } catch { return own && { blob: own, width: 0, height: 0 }; }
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
  const { width, height } = small?.width ? small : await measure(blob);
  const { upload: name, bytes } = await upload(blob);
  const title = 'name' in file ? file.name : '';
  return { upload: name, type: (blob.type || 'application/octet-stream').split(';')[0], width, height, name: title, bytes };
}

/** A voice message, recorded until `stop`. */
export async function recorder(): Promise<{ stop: () => Promise<Blob>; cancel: () => void }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { sampleRate: 48_000, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
  const machine = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: isRenewed() ? 128_000 : 64_000 } : undefined);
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
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes; let unit = 0;
  while (value >= 1000 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${new Intl.NumberFormat(WRITTEN[language as Language], { maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0 }).format(value)} ${units[unit]}`;
}
