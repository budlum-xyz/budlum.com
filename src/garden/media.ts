/**
 * Pictures, sounds and files on their way into a garden. What somebody shares
 * stays with them and goes as it is: a photograph with every pixel it has, and
 * a file however large. Only an app from before that, where every member's
 * phone keeps a part of everything, gets a smaller picture.
 */
import { WRITTEN, type Language } from './l10n';
import { bare, bareFilm, pictured } from './bare';
import { isRenewed, LocalError, upload } from './local';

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

/** A picture as it is handed over, or nothing where the file is none. Whatever becomes of it, what its file says of its place stays here. */
async function smaller(file: Blob): Promise<{ blob: Blob; width: number; height: number } | null> {
  const shown = still(file.type); if (!shown && !pictured(new Uint8Array(await file.slice(0, 16).arrayBuffer()))) return null;
  const whole = isRenewed(); const parts = bare(new Uint8Array(await file.arrayBuffer())); const own = parts && { blob: new Blob(parts as BlobPart[], { type: file.type }), width: 0, height: 0 };
  // One without a name for what it is stays the file it is, without its place.
  const picture = shown ? await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null) : null;
  if (picture) try {
    if (whole && own && KEPT.test(file.type)) return { ...own, width: picture.width, height: picture.height };
    const scale = Math.min(1, (whole ? 16_383 : SIDE) / Math.max(picture.width, picture.height));
    const width = Math.max(1, Math.round(picture.width * scale)); const height = Math.max(1, Math.round(picture.height * scale));
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d')?.drawImage(picture, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', whole ? 0.96 : QUALITY));
    // A picture that is small already stays the file it is.
    if (blob && (whole || !own || blob.size < own.blob.size || scale < 1)) return { blob, width, height };
  } catch { /* It is too large to be drawn here. */ } finally { picture.close(); }
  // One this browser cannot show goes as it is, and one that nobody can read does not go.
  if (own || file.type === 'image/bmp') return own; throw new LocalError('coding', 'a picture that cannot be read');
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
  const blob = small?.blob ?? (file.type.startsWith('video/') ? await bareFilm(file) : file);
  const { width, height } = small?.width ? small : await measure(blob);
  const { upload: name, bytes } = await upload(blob);
  const title = 'name' in file ? file.name : '';
  return { upload: name, type: (blob.type || 'application/octet-stream').split(';')[0], width, height, name: title, bytes };
}

/** A voice message, recorded until `stop`. However often that is asked for, there is one of it. */
export async function recorder(): Promise<{ stop: () => Promise<Blob>; cancel: () => void }> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { sampleRate: 48_000, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
  const quiet = () => stream.getTracks().forEach((track) => track.stop()); const parts: Blob[] = []; let machine: MediaRecorder;
  try {
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
    machine = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: isRenewed() ? 128_000 : 64_000 } : undefined);
    machine.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
    machine.start();
  } catch (reason) { quiet(); throw reason; }
  let taken: Promise<Blob> | null = null;
  return {
    // A microphone that was pulled out has ended by itself: what it heard until then is there.
    stop: () => taken ??= new Promise((resolve) => { const over = () => { quiet(); resolve(new Blob(parts, { type: machine.mimeType })); }; if (machine.state === 'inactive') { over(); return; } machine.onstop = over; machine.stop(); }),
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
