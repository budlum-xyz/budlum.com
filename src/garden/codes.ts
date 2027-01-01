/**
 * How the pictures of a call are coded, and how large they go. There are two
 * codes: the one every browser with calls has, and a newer one that says the
 * same picture in about two thirds of the bytes. It is used while everybody
 * of a call reads it, and no whole picture says of itself which of the two it
 * is in but by how it begins.
 *
 * Nobody carries or mixes a call: what somebody shows goes to each of the
 * others by itself. So the more there are, the smaller each picture is, and
 * all of them together are what one picture of a call of two is.
 */
export const OLD = 'vp8'; export const NEW = 'vp09.00.51.08';
export type Code = typeof OLD | typeof NEW;
/** So much of what the old code needs the new one needs for the same picture. */
const LESS = 0.68;
export const bitsFor = (code: Code, bits: number) => Math.round(bits * (code === NEW ? LESS : 1));

/** The code a whole picture is in: each begins with a mark of its own. */
export const codeOf = (bytes: Uint8Array): Code => (bytes.length > 3 && bytes[0] >> 6 === 2 && bytes[1] === 0x49 && bytes[2] === 0x83 && bytes[3] === 0x42 ? NEW : OLD);

/** What goes out of one device for its picture at most, in bits a second: of a face, and of a screen, which is mostly still. */
const FACES = 4_500_000; const SCREENS = 9_000_000;
/** The best of these steps that goes to `others` at once. The first one always does. */
export function most(steps: readonly (readonly [side: number, often: number, bits: number])[], screen: boolean, others: number): number {
  const share = (screen ? SCREENS : FACES) / Math.max(1, others); let best = 0; steps.forEach(([, , bits], i) => { if (bits <= share) best = i; }); return best;
}

let reads = false; const SIZE = { width: 640, height: 360 };
/** Whether this device reads the newer code, as far as its browser has said by now. */
export const readsNew = () => reads;
/** Whether it writes it. */
export let BEST = false;
if (typeof window !== 'undefined' && 'VideoDecoder' in window && 'VideoEncoder' in window) {
  void VideoDecoder.isConfigSupported({ codec: NEW, codedWidth: SIZE.width, codedHeight: SIZE.height }).then(({ supported }) => { reads = supported === true; }, () => undefined);
  void VideoEncoder.isConfigSupported({ codec: NEW, ...SIZE, bitrate: 500_000, framerate: 24, latencyMode: 'realtime' }).then(({ supported }) => { BEST = supported === true; }, () => undefined);
}
