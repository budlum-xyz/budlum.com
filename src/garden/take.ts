/**
 * What a microphone and a camera give, piece by piece. Chrome hands it over by
 * itself. Where a browser does not, as Firefox, sound is taken from the way it
 * goes through the page's own mixer and pictures from an element that shows
 * them, and whoever reads it knows no difference.
 */
declare class MediaStreamTrackProcessor<T> { constructor(init: { track: MediaStreamTrack }); readable: ReadableStream<T>; }
export type Pieces<T> = { read: () => Promise<{ value?: T; done: boolean }>; end: () => void };
const whole = () => 'MediaStreamTrackProcessor' in window;

/** Whether this browser gives what a call needs of a microphone. */
export const canTake = () => whole() || ('ScriptProcessorNode' in window && 'AudioData' in window);

/** What is made waits until it is read. More than a few of them are the past, and the oldest goes. */
function line<T extends { close: () => void }>(track: MediaStreamTrack, most: number, stops: () => void) {
  const waits: T[] = []; let reads: ((next: { value?: T; done: boolean }) => void) | null = null; let over = false;
  const end = () => { if (over) return; over = true; stops(); for (const one of waits.splice(0)) one.close(); reads?.({ done: true }); reads = null; }; track.addEventListener('ended', end);
  // A track that is stopped by the page says nothing of it.
  const looks = window.setInterval(() => { if (track.readyState === 'ended') end(); if (over) window.clearInterval(looks); }, 300);
  return { give(one: T) { if (over) { one.close(); return; } if (reads) { const to = reads; reads = null; to({ value: one, done: false }); return; } waits.push(one); if (waits.length > most) waits.shift()?.close(); }, pieces: { end, read: () => new Promise((done) => { const value = waits.shift(); if (value) done({ value, done: false }); else if (over) done({ done: true }); else reads = done; }) } satisfies Pieces<T> as Pieces<T> };
}
const direct = <T>(track: MediaStreamTrack): Pieces<T> => { const reader = new MediaStreamTrackProcessor<T>({ track }).readable.getReader(); return { read: () => reader.read() as Promise<{ value?: T; done: boolean }>, end: () => { void reader.cancel().catch(() => undefined); } }; };

export function soundOf(track: MediaStreamTrack): Pieces<AudioData> {
  if (whole()) return direct<AudioData>(track);
  const room = new AudioContext({ latencyHint: 'interactive' }); void room.resume(); const comes = room.createMediaStreamSource(new MediaStream([track])); const takes = room.createScriptProcessor(1024, 1, 1); let at = 0;
  const { give, pieces } = line<AudioData>(track, 12, () => { takes.onaudioprocess = null; comes.disconnect(); takes.disconnect(); void room.close().catch(() => undefined); });
  takes.onaudioprocess = ({ inputBuffer }) => { const data = new Float32Array(inputBuffer.length); inputBuffer.copyFromChannel(data, 0); give(new AudioData({ format: 'f32-planar', sampleRate: inputBuffer.sampleRate, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round((at / inputBuffer.sampleRate) * 1e6), data })); at += data.length; };
  // It gives nothing out, and is only asked for something while it leads somewhere.
  comes.connect(takes); takes.connect(room.destination); return pieces;
}

export function picturesOf(track: MediaStreamTrack): Pieces<VideoFrame> {
  if (whole()) return direct<VideoFrame>(track);
  const shows = document.createElement('video'); shows.muted = true; shows.playsInline = true; shows.srcObject = new MediaStream([track]); void shows.play().catch(() => undefined);
  const timer = window.setInterval(() => { if (shows.readyState >= 2 && shows.videoWidth) { try { give(new VideoFrame(shows, { timestamp: Math.round(performance.now() * 1000) })); } catch { /* It has no picture yet. */ } } }, 33);
  const { give, pieces } = line<VideoFrame>(track, 1, () => { window.clearInterval(timer); shows.srcObject = null; }); return pieces;
}
