/**
 * A call between members. Sound and picture are coded here, on the phone, and
 * the app makes QR symbols of them: those go to the other members' phones as
 * frames of a party session, and no server carries, mixes or sees them. What
 * the symbols of one push say is this module's own:
 *
 *   kind (1 byte), time in ms (4), length (4), then the coded bytes
 *
 * Several of them travel in one push, so a call asks the node ten times a
 * second and not fifty. The last symbols that were sent, and the last
 * ones of each other member, are drawn as they go by, in one picture.
 */
import { call, symbolsOf, type Symbol } from './local';
import { merge, show, TOGETHER } from './scene';

const SOUND = 0; const KEY_PICTURE = 1; const PICTURE = 2; const KEY_SCREEN = 3; const SCREEN = 4;
/** What the others say of what came: how far they are, in this phone's own time, and whose they mean. */
const SEEN = 5;
const PUSH_MS = 60; const PULL_MS = 50;
/** How long sound waits before it plays, so a late frame is still in time. */
const PATIENCE = 0.14;
/** The most one push carries: the app takes no longer piece. */
const PIECE = 240_000;
const RATE = 48_000;
/**
 * How a picture goes, from the one every way carries to the best one there
 * is: its shorter side, how many of them in a second, and how many bits. It
 * begins low, goes up while everything arrives in time, and down at once when
 * it does not.
 */
type Step = readonly [side: number, often: number, bits: number];
const FACE: readonly Step[] = [[270, 15, 220_000], [360, 20, 480_000], [540, 24, 1_100_000], [720, 30, 2_200_000], [1080, 30, 4_500_000]];
/** A screen is shown less often than a face, and sharper. */
const SCREEN_STEPS: readonly Step[] = [[540, 6, 300_000], [720, 8, 700_000], [1080, 12, 1_800_000], [1440, 15, 3_500_000], [2160, 15, 7_000_000]];
/** Where it begins. */
const BEGINS = 1;
/** So much later than the quickest is still in time, and so much is not; and how long all has to go well before it is tried better, in milliseconds. */
const EVEN = 160; const LATE = 520; const WELL = 2600;
/** A word is as clear as opus has it, and so it stays: a voice needs little. */
const VOICE = 64_000;

type Track = MediaStreamTrack;
declare class MediaStreamTrackProcessor<T> { constructor(init: { track: Track }); readable: ReadableStream<T>; }
type Frame = { from: string; media?: string; scene?: string; word?: 'ring' | 'here' | 'no' | 'mute' | 'unmute' | 'bye' };

/** Whether this browser can code sound by itself. */
export const canTalk = () => typeof window !== 'undefined' && 'AudioEncoder' in window && 'MediaStreamTrackProcessor' in window && !!navigator.mediaDevices;

const toBase64url = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromBase64url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Whether this browser can show its screen by itself. On a phone the app does it. */
export const canShare = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices;

/** The symbols the app made or read, as many as one picture holds: with each that comes the oldest goes. */
class Stream {
  readonly canvas = document.createElement('canvas'); private readonly last: Symbol[] = [];
  add(scene: string | undefined) {
    const [symbol] = scene ? symbolsOf(fromBase64url(scene)) : []; if (!symbol) return;
    if (this.last[0] && this.last[0].side !== symbol.side) this.last.length = 0;
    this.last.push(symbol); if (this.last.length > TOGETHER) this.last.shift();
    const picture = merge(this.last); if (picture) show(this.canvas, picture, 2);
  }
}
/** How loud a piece of sound is, from nothing to one, as an ear would say it. */
const loud = (samples: Float32Array) => { let sum = 0; for (let i = 0; i < samples.length; i += 4) sum += samples[i] * samples[i]; return Math.min(1, Math.max(0, 1 + Math.log10(Math.sqrt((sum * 4) / Math.max(1, samples.length)) * 3 + 0.001) / 1.6)); };
/** What was loud a moment ago is not at once quiet. */
const fading = (level: number, at: number) => level * Math.exp(-(performance.now() - at) / 180);

function pack(parts: { kind: number; at: number; bytes: Uint8Array }[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, part) => n + 9 + part.bytes.length, 0));
  const view = new DataView(out.buffer); let at = 0;
  for (const part of parts) { out[at] = part.kind; view.setUint32(at + 1, part.at); view.setUint32(at + 5, part.bytes.length); out.set(part.bytes, at + 9); at += 9 + part.bytes.length; }
  return out;
}
function* unpack(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let at = 0;
  while (at + 9 <= bytes.length) {
    const length = view.getUint32(at + 5);
    if (at + 9 + length > bytes.length) return;
    yield { kind: bytes[at], at: view.getUint32(at + 1), bytes: bytes.subarray(at + 9, at + 9 + length) };
    at += 9 + length;
  }
}

/** One other member in the call: what they say, and their picture when they show one. */
class Other {
  private decoder: AudioDecoder | null = null; private pictures: VideoDecoder | null = null; private next = 0; private ready = false;
  readonly canvas = document.createElement('canvas'); readonly scene = new Stream(); private heard = 0; private heardAt = 0;
  private readonly room: AudioContext; private readonly onPicture: () => void; constructor(room: AudioContext, onPicture: () => void) { this.room = room; this.onPicture = onPicture; }
  /** How loud they are right now. */
  get level() { return fading(this.heard, this.heardAt); }
  /** One that failed is closed, and the next piece begins another. */
  hear(at: number, bytes: Uint8Array) {
    if (!this.decoder || this.decoder.state === 'closed') {
      this.decoder = new AudioDecoder({ output: (data) => this.play(data), error: () => undefined });
      this.decoder.configure({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1 });
    }
    this.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: at * 1000, data: bytes }));
  }
  private play(data: AudioData) {
    const buffer = this.room.createBuffer(1, data.numberOfFrames, data.sampleRate);
    data.copyTo(buffer.getChannelData(0), { planeIndex: 0, format: 'f32-planar' }); data.close(); this.heard = Math.max(this.level, loud(buffer.getChannelData(0))); this.heardAt = performance.now();
    const now = this.room.currentTime;
    // Behind, after a silence, or too far ahead: begin again a little later than now.
    if (this.next < now || this.next > now + 1) this.next = now + PATIENCE;
    const source = this.room.createBufferSource(); source.buffer = buffer; source.connect(this.room.destination); source.start(this.next);
    this.next += buffer.duration;
  }
  see(kind: number, at: number, bytes: Uint8Array) {
    if (!('VideoDecoder' in window)) return;
    if (!this.pictures || this.pictures.state === 'closed') {
      this.pictures = new VideoDecoder({ output: (frame) => this.draw(frame), error: () => undefined });
      this.pictures.configure({ codec: 'vp8' }); this.ready = false;
    }
    const first = kind === KEY_PICTURE || kind === KEY_SCREEN; const screen = kind === KEY_SCREEN || kind === SCREEN; if (first) this.ready = true;
    this.seen = performance.now(); if (this.screen !== screen) { this.screen = screen; this.onPicture(); }
    if (this.ready) this.pictures.decode(new EncodedVideoChunk({ type: first ? 'key' : 'delta', timestamp: at * 1000, data: bytes }));
  }
  /** Whether they show a picture, and whether it is their screen. */
  pictured = false; screen = false; private seen = 0;
  /** A picture that stopped coming is no longer shown. */
  still() { if (this.pictured && performance.now() - this.seen > 3000) { this.pictured = false; this.canvas.width = 0; this.onPicture(); } }
  private draw(frame: VideoFrame) {
    if (this.canvas.width !== frame.displayWidth || this.canvas.height !== frame.displayHeight) { this.canvas.width = frame.displayWidth; this.canvas.height = frame.displayHeight; this.pictured = true; this.onPicture(); }
    this.canvas.getContext('2d')?.drawImage(frame, 0, 0); frame.close();
  }
  end() { for (const one of [this.decoder, this.pictures]) if (one && one.state !== 'closed') one.close(); }
}

export type TalkState = { state: 'ringing' | 'talking' | 'over'; why: 'no' | 'bye' | 'silence' | 'microphone' | null; muted: boolean; /** What this phone shows of itself. */ picture: 'face' | 'screen' | null; quiet: string[]; since: number };

/** One call, from the first ring to the end. */
export class Talk {
  state: TalkState = { state: 'ringing', why: null, muted: false, picture: null, quiet: [], since: 0 };
  readonly others = new Map<string, Other>();
  readonly own = document.createElement('canvas'); readonly scene = new Stream(); private said = 0; private saidAt = 0;
  get level() { return this.state.muted ? 0 : fading(this.said, this.saidAt); }
  private watchers = new Set<() => void>();
  private room: AudioContext | null = null; private streams: MediaStream[] = [];
  private queue: { kind: number; at: number; bytes: Uint8Array }[] = [];
  /** Which step the picture goes at, since when all goes well, the quickest there was, and what the app has not taken yet. */
  private step = BEGINS; private well = 0; private least = Infinity; private flying = 0; private fell = 0; private again = false;
  /** How far each of the others is, to be told to them. */
  private heard = new Map<string, { at: number; came: number }>(); private late = new Map<string, number>();
  /** How often something was to be shown, or no longer. */ private shows = 0;
  private began = performance.now(); private timers: number[] = []; private pulling = false; private over = false;

  readonly garden: string; readonly session: string; readonly mine: boolean; readonly video: boolean;
  private readonly me: string; constructor(garden: string, session: string, mine: boolean, video: boolean, me: string) { this.me = me; this.garden = garden; this.session = session; this.mine = mine; this.video = video; }
  /** The call as the app knows it. */
  private get which() { return { garden: this.garden, session: this.session }; }
  watch = (on: () => void) => { this.watchers.add(on); return () => { this.watchers.delete(on); }; };
  private set(change: Partial<TalkState>) { this.state = { ...this.state, ...change }; this.watchers.forEach((on) => on()); }
  private clock = () => Math.round(performance.now() - this.began);

  /** Who opened the call waits; who was called answers by beginning. */
  async begin(): Promise<void> {
    this.room = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
    void this.room.resume();
    if (!this.mine) { await call('call.say', { ...this.which, word: 'here' }); if (this.over) return; void this.talk(); }
    this.timers.push(window.setInterval(() => void this.pull(), PULL_MS), window.setInterval(() => this.push(), PUSH_MS), window.setInterval(() => this.tell(), 500));
    if (this.mine) this.timers.push(window.setTimeout(() => { if (this.state.state === 'ringing') void this.end('silence'); }, 45_000));
  }

  private async talk() {
    if (this.state.state !== 'ringing') return;
    this.set({ state: 'talking', since: Date.now() });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      // Whoever hung up while the browser still asked is not listened to.
      if (this.over) { stream.getTracks().forEach((track) => track.stop()); return; } this.streams.push(stream); void this.speak(stream.getAudioTracks()[0]);
      // Showing lasts as long as the picture does: nothing here waits for it.
      if (this.video) void this.show('face');
    } catch { void this.end('microphone'); }
  }

  private async speak(track: Track) {
    const encoder = new AudioEncoder({
      output: (chunk) => { const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); this.queue.push({ kind: SOUND, at: this.clock(), bytes }); },
      error: () => void this.end('microphone'),
    });
    const reader = new MediaStreamTrackProcessor<AudioData>({ track }).readable.getReader();
    while (!this.over) {
      const { value, done } = await reader.read(); if (done || !value) break;
      if (encoder.state === 'unconfigured') encoder.configure({ codec: 'opus', sampleRate: value.sampleRate, numberOfChannels: value.numberOfChannels, bitrate: VOICE });
      if (!this.state.muted && encoder.state === 'configured') { encoder.encode(value); const part = new Float32Array(value.numberOfFrames); value.copyTo(part, { planeIndex: 0, format: 'f32-planar' }); this.said = Math.max(this.level, loud(part)); this.saidAt = performance.now(); }
      value.close();
    }
    if (encoder.state !== 'closed') encoder.close();
  }

  /** Show this phone's own face, its screen, or neither. One takes the place of the other. */
  async show(what: 'face' | 'screen' | null) {
    const turn = ++this.shows; for (const stream of this.streams) for (const track of stream.getVideoTracks()) track.stop();
    if (!what) { this.set({ picture: null }); return; }
    if (!('VideoEncoder' in window)) return;
    let stream: MediaStream; const steps = what === 'face' ? FACE : SCREEN_STEPS; this.step = BEGINS; this.well = performance.now();
    try {
      stream = what === 'face' ? await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } })
        : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 15 } }, audio: false });
    } catch { if (turn === this.shows) this.set({ picture: null }); return; }
    // While the browser asked it may have been taken back, or something else be wanted.
    if (this.over || turn !== this.shows) { stream.getTracks().forEach((track) => track.stop()); return; }
    this.streams.push(stream); this.set({ picture: what });
    const track = stream.getVideoTracks()[0]; let last = 0; let count = 0; const [key, more] = what === 'face' ? [KEY_PICTURE, PICTURE] : [KEY_SCREEN, SCREEN];
    const encoder = new VideoEncoder({
      output: (chunk) => { const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); this.queue.push({ kind: chunk.type === 'key' ? key : more, at: this.clock(), bytes }); },
      error: () => track.stop(),
    });
    if (what === 'screen') track.contentHint = 'detail';
    const reader = new MediaStreamTrackProcessor<VideoFrame>({ track }).readable.getReader(); const paper = document.createElement('canvas'); const brush = paper.getContext('2d', { alpha: false }); let set = '';
    while (!this.over && track.readyState === 'live') {
      const { value, done } = await reader.read(); if (done || !value) break;
      const now = performance.now(); const [side, often, bits] = steps[Math.min(this.step, steps.length - 1)];
      // What the app has not taken yet is not made longer: the next picture is a newer one.
      if (now - last >= 1000 / often - 4 && encoder.encodeQueueSize < 2 && this.flying < 6 && brush) {
        last = now; const scale = Math.min(1, side / Math.min(value.displayWidth, value.displayHeight)); const w = Math.max(2, 2 * Math.round((value.displayWidth * scale) / 2)); const h = Math.max(2, 2 * Math.round((value.displayHeight * scale) / 2));
        if (this.own.width !== value.displayWidth || this.own.height !== value.displayHeight) { this.own.width = value.displayWidth; this.own.height = value.displayHeight; }
        this.own.getContext('2d')?.drawImage(value, 0, 0);
        const wants = `${w} ${h} ${bits}`; if (set !== wants && encoder.state !== 'closed') { set = wants; count = 0; paper.width = w; paper.height = h; encoder.configure({ codec: 'vp8', width: w, height: h, bitrate: bits, framerate: often, latencyMode: 'realtime' }); }
        if (encoder.state === 'configured') { brush.drawImage(value, 0, 0, w, h); const frame = new VideoFrame(paper, { timestamp: value.timestamp ?? Math.round(now * 1000) }); if (this.again) { this.again = false; count = 0; } encoder.encode(frame, { keyFrame: count++ % (often * 4) === 0 }); frame.close(); }
      }
      value.close();
    }
    if (encoder.state !== 'closed') encoder.close();
    // Whoever stops it in the browser's own bar stops it here as well.
    if (this.state.picture === what && !this.streams.some((one) => one !== stream && one.getVideoTracks().some((other) => other.readyState === 'live'))) this.set({ picture: null });
  }

  mute(muted: boolean) { this.set({ muted }); void call('call.say', { ...this.which, word: muted ? 'mute' : 'unmute' }).catch(() => undefined); }

  private push() {
    if (!this.queue.length || this.state.state !== 'talking') return;
    // A voice goes first, whatever else waits.
    const all = this.queue.sort((a, b) => Number(a.kind !== SOUND) - Number(b.kind !== SOUND)); this.queue = []; let some: typeof all = []; let long = 0;
    const go = () => { const media = toBase64url(pack(some)); some = []; long = 0; this.flying += 1; void call<{ scene?: string }>('call.push', { ...this.which, media }).then(({ scene }) => this.scene.add(scene)).catch(() => { this.again = true; this.worse(); }).finally(() => { this.flying -= 1; }); };
    for (const part of all) { if (some.length && long + part.bytes.length > PIECE) go(); some.push(part); long += part.bytes.length + 9; } if (some.length) go();
    if (this.flying > 8) this.worse();
  }

  /** Every now and then the others hear how far this phone is with what they send. */
  private tell() {
    if (this.state.state !== 'talking') return;
    for (const [from, { at, came }] of this.heard) this.queue.push({ kind: SEEN, at: Math.round(at + performance.now() - came), bytes: new TextEncoder().encode(from) }); this.heard.clear();
    // Whoever says nothing of it is on a page from before: it stays as it began.
    if (!this.state.picture || !this.late.size) return; const now = performance.now(); const late = Math.max(...this.late.values()); if (late < this.least) this.least = late;
    // The quickest way there was is forgotten slowly: the two may have moved apart.
    this.least += 2; const over = late - this.least; this.late.clear(); if (over > LATE) this.worse(); else if (over > EVEN) this.well = now; else if (now - this.well > WELL * (this.fell ? Math.min(6, 1 + this.fell) : 1)) { this.step = Math.min(this.step + 1, (this.state.picture === 'screen' ? SCREEN_STEPS : FACE).length - 1); this.well = now; }
  }
  private worse() { const now = performance.now(); if (now - this.well < 700) return; this.step = Math.max(0, this.step - 1); this.fell += 1; this.well = now; }

  private async pull() {
    if (this.pulling || this.over) return;
    this.pulling = true;
    try {
      const { frames } = await call<{ frames: Frame[] }>('call.next', this.which);
      for (const frame of frames) {
        if (frame.word === 'here') void this.talk();
        else if (frame.word === 'no') { if (this.state.state === 'ringing') void this.end('no'); }
        else if (frame.word === 'bye') { this.others.get(frame.from)?.end(); this.others.delete(frame.from); if (this.others.size === 0) void this.end('bye'); else this.set({}); }
        else if (frame.word === 'mute' || frame.word === 'unmute') this.set({ quiet: frame.word === 'mute' ? [...new Set([...this.state.quiet, frame.from])] : this.state.quiet.filter((who) => who !== frame.from) });
        else if (frame.scene && this.room) {
          let other = this.others.get(frame.from);
          if (!other) { other = new Other(this.room, () => this.set({})); this.others.set(frame.from, other); this.set({}); }
          other.scene.add(frame.scene);
          // What did not fit in one symbol is there with its last.
          for (const part of frame.media ? unpack(fromBase64url(frame.media)) : []) { if (part.kind === SEEN) { if (new TextDecoder().decode(part.bytes) === this.me) this.late.set(frame.from, Math.max(0, this.clock() - part.at)); continue; } if (part.at >= (this.heard.get(frame.from)?.at ?? 0)) this.heard.set(frame.from, { at: part.at, came: performance.now() }); if (part.kind === SOUND) other.hear(part.at, part.bytes); else if (part.kind <= SCREEN) other.see(part.kind, part.at, part.bytes); }
        }
      }
      this.others.forEach((other) => other.still());
    } catch { /* The app is away for a moment; the call goes on when it answers. */ } finally { this.pulling = false; }
  }

  async end(why: TalkState['why'] = null) {
    if (this.over) return;
    this.over = true;
    this.timers.forEach((timer) => { window.clearInterval(timer); window.clearTimeout(timer); });
    this.streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    this.others.forEach((other) => other.end());
    void this.room?.close().catch(() => undefined);
    this.set({ state: 'over', why });
    await call('call.end', this.which).catch(() => undefined);
  }
}
