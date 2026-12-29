/**
 * A call between members. Sound and picture are coded here, on the phone, and
 * the app makes QR symbols of them: those go to the other members' phones as
 * frames of a party session, and no server carries, mixes or sees them. What
 * the symbols of one push say is this module's own:
 *
 *   kind (1 byte), time in ms (4), length (4), then the coded bytes
 *
 * They go to the app as they are made, and come from it as they arrive, on the
 * way for what is worth something only now ({@link sayNow}). With an app from
 * before that, several of them travel in one push and what came is asked for
 * twenty times a second. The last symbols that were sent, and the last ones of
 * each other member, are drawn in one picture while somebody looks at them.
 */
import { call, isLively, symbolsOf, type Symbol } from './local';
import { bytesOf, CALL, hearNow, hexOf, holdNow, LOOKS, MISSED, sayNow, SYMBOL, waitsNow, WHOLE } from './now.ts';
import { merge, show, TOGETHER } from './scene';

const SOUND = 0; const KEY_PICTURE = 1; const PICTURE = 2; const KEY_SCREEN = 3; const SCREEN = 4;
/** What the others say of what came: how far they are, in this phone's own time, and whose they mean. */
const SEEN = 5;
/** Nothing is shown any more; a picture of somebody cannot be seen until the next whole one, and whose; and a word, as it is said in the call. */
const NONE = 6; const LOST = 7; const WORD = 8;
/** How often what was made is pushed and what came is asked for where the app is from before, how often on the new way, and how often it is still asked for there: words come that way too, and everything of somebody whose app is from before. */
const PUSH_MS = 60; const PULL_MS = 50; const FLUSH_MS = 20; const ASK_MS = 400;
/** How long sound waits before it plays, so a late frame is still in time: at first, at least and at most, and what is added each time it was not enough. */
const PATIENCE = 0.08; const HASTE = 0.05; const MOST_PATIENCE = 0.3; const MORE_PATIENCE = 0.04;
/** A picture that stands still is sent again after so long, and gets sharper; one that nothing was heard of for so long is no longer shown. */
const STILL_MS = 900; const GONE_MS = 7000;
/** Whether this device has a lens and a battery of a phone: more than so many steps it does not do well. */
const small = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches; const PHONE_STEPS = 4;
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
export type Frame = { from: string; media?: string; scene?: string; word?: 'ring' | 'here' | 'no' | 'mute' | 'unmute' | 'bye' };

/** Whether this browser can code sound by itself. */
export const canTalk = () => typeof window !== 'undefined' && 'AudioEncoder' in window && 'MediaStreamTrackProcessor' in window && !!navigator.mediaDevices;

const toBase64url = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromBase64url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Whether this browser can show its screen by itself. On a phone the app does it. */
export const canShare = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices && 'getDisplayMedia' in navigator.mediaDevices;

/** The symbols the app made or read, as many as one picture holds: with each that comes the oldest goes. */
class Stream {
  readonly canvas = document.createElement('canvas'); private readonly last: Symbol[] = [];
  add(scene: Uint8Array | undefined) {
    const [symbol] = scene?.length ? symbolsOf(scene) : []; if (!symbol) return;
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
  private decoder: AudioDecoder | null = null; private pictures: VideoDecoder | null = null; private next = 0; private ready = false; private patience = PATIENCE;
  readonly canvas = document.createElement('canvas'); readonly scene = new Stream(); private heard = 0; private heardAt = 0;
  private readonly room: AudioContext; private readonly onPicture: () => void; private readonly onLost: () => void;
  constructor(room: AudioContext, onPicture: () => void, onLost: () => void) { this.room = room; this.onPicture = onPicture; this.onLost = onLost; }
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
    // It did not come in time, or there was a silence: it begins again a little later than now, and waits a little longer from then on.
    if (this.next < now) { if (now - this.next < 0.5) this.patience = Math.min(MOST_PATIENCE, this.patience + MORE_PATIENCE); this.next = now + this.patience; }
    // Much came at once: what is left out is not heard, and nobody runs behind for the rest of the call.
    else if (this.next > now + this.patience + 0.22) return;
    else this.patience = Math.max(HASTE, this.patience - 0.00004);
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
    // More than this device can draw: it goes on with the next whole one.
    if (!first && this.pictures.decodeQueueSize > 10) this.ready = false;
    if (this.ready) this.pictures.decode(new EncodedVideoChunk({ type: first ? 'key' : 'delta', timestamp: at * 1000, data: bytes })); else this.onLost();
  }
  /** Something of it is missing. */
  lost() { if (!this.ready) return; this.ready = false; this.onLost(); }
  /** They show nothing any more. */
  none() { this.ready = false; /* What is still being read was shown before they stopped. */ try { this.pictures?.close(); } catch { /* Closed by its error. */ } this.pictures = null; if (!this.pictured) return; this.pictured = false; this.canvas.width = 0; this.onPicture(); }
  /** Whether they show a picture, and whether it is their screen. */
  pictured = false; screen = false; private seen = 0;
  /** A picture that stopped coming is no longer shown. */
  still() { if (performance.now() - this.seen > GONE_MS) this.none(); }
  private draw(frame: VideoFrame) {
    if (!this.pictured || this.canvas.width !== frame.displayWidth || this.canvas.height !== frame.displayHeight) { this.canvas.width = frame.displayWidth; this.canvas.height = frame.displayHeight; this.pictured = true; this.onPicture(); }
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
  private began = performance.now(); private timers: number[] = []; private waits = 0; private pulling = false; private over = false;
  /** The way for what is worth something only now, when the app has it; what lets go of it; whether somebody looks at the codes; and whose pictures were asked for anew. */
  private readonly lively = isLively(); private lets: (() => void)[] = []; private looks = false; private asked = new Map<string, number>(); private awake: { release: () => Promise<void> } | null = null;

  readonly garden: string; readonly session: string; readonly mine: boolean; readonly video: boolean;
  private readonly me: string; constructor(garden: string, session: string, mine: boolean, video: boolean, me: string) { this.me = me; this.garden = garden; this.session = session; this.mine = mine; this.video = video; }
  /** The call as the app knows it. */
  private get which() { return { garden: this.garden, session: this.session }; }
  watch = (on: () => void) => { this.watchers.add(on); return () => { this.watchers.delete(on); }; };
  private set(change: Partial<TalkState>) { this.state = { ...this.state, ...change }; this.watchers.forEach((on) => on()); }
  private clock = () => Math.round(performance.now() - this.began);

  /** Who opened the call waits; who was called answers by beginning. */
  async begin(): Promise<void> { try { await this.starts(); } catch (wrong) { this.over = true; this.release(); throw wrong; } }
  private async starts(): Promise<void> {
    this.room = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
    void this.room.resume();
    if (this.lively) this.open();
    if (!this.mine) { await call('call.say', { ...this.which, word: 'here' }); if (this.over) return; void this.talk(); this.word('here'); }
    this.timers.push(window.setInterval(() => this.push(), this.lively ? FLUSH_MS : PUSH_MS), window.setInterval(() => { this.tell(); this.others.forEach((other) => other.still()); }, 500)); void this.ask();
    if (this.mine) this.timers.push(window.setTimeout(() => { if (this.state.state === 'ringing') void this.end('silence'); }, 45_000));
  }

  private open() {
    const session = bytesOf(this.session, 32); const ours = (body: Uint8Array, garden: string) => garden === this.garden && session.every((byte, i) => body[i] === byte);
    this.lets = [
      holdNow(() => { sayNow(LOOKS, this.garden, session, Uint8Array.of(Number(this.looks))); this.again = true; }),
      hearNow(CALL, (body, garden) => { if (body.length < 68 || !ours(body, garden)) return; const long = new DataView(body.buffer, body.byteOffset).getUint32(64); this.came(hexOf(body.subarray(32, 64)), body.subarray(68, 68 + long), body.subarray(68 + long)); }),
      hearNow(SYMBOL, (body, garden) => { if (ours(body, garden)) this.scene.add(body.subarray(32)); }),
      // Somebody could not be told all of it: they get a whole picture, and a smaller one.
      hearNow(WHOLE, (body, garden) => { if (ours(body, garden)) { this.again = true; this.worse(); } }),
      hearNow(MISSED, () => this.others.forEach((other) => other.lost())),
    ];
  }
  /** Somebody looks at the codes, or does no longer: nobody draws what nobody sees. */
  look(on: boolean) { this.looks = on; if (this.lively) sayNow(LOOKS, this.garden, bytesOf(this.session, 32), Uint8Array.of(Number(on))); }
  /** Say a word of the call on the quick way as well. */
  private word(word: NonNullable<Frame['word']>) { if (!this.lively) return; this.queue.push({ kind: WORD, at: this.clock(), bytes: new TextEncoder().encode(word) }); this.push(true); }

  private async talk() {
    if (this.state.state !== 'ringing') return;
    this.set({ state: 'talking', since: Date.now() });
    // A screen that goes dark takes the call with it.
    const wake = (navigator as { wakeLock?: { request: (kind: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock; void wake?.request('screen').then((lock) => { if (this.over) void lock.release(); else this.awake = lock; }).catch(() => undefined);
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
    if (!what) { this.set({ picture: null }); this.queue.push({ kind: NONE, at: this.clock(), bytes: new Uint8Array() }); return; }
    if (!('VideoEncoder' in window)) return;
    let stream: MediaStream; const all = what === 'face' ? FACE : SCREEN_STEPS; const steps = small() ? all.slice(0, PHONE_STEPS) : all; this.step = BEGINS; this.well = performance.now();
    try {
      stream = what === 'face' ? await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } })
        : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 15 } }, audio: false });
    } catch { if (turn !== this.shows) return; if (this.state.picture !== null) this.queue.push({ kind: NONE, at: this.clock(), bytes: new Uint8Array() }); this.set({ picture: null }); return; }
    // While the browser asked it may have been taken back, or something else be wanted.
    if (this.over || turn !== this.shows) { stream.getTracks().forEach((track) => track.stop()); return; }
    this.streams.push(stream); this.set({ picture: what });
    const track = stream.getVideoTracks()[0]; let last = 0; let count = 0; const [key, more] = what === 'face' ? [KEY_PICTURE, PICTURE] : [KEY_SCREEN, SCREEN];
    const encoder = new VideoEncoder({
      output: (chunk) => { const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); this.queue.push({ kind: chunk.type === 'key' ? key : more, at: this.clock(), bytes }); },
      error: () => track.stop(),
    });
    if (what === 'screen') track.contentHint = 'detail';
    const reader = new MediaStreamTrackProcessor<VideoFrame>({ track }).readable.getReader(); const paper = document.createElement('canvas'); const brush = paper.getContext('2d', { alpha: false }); let set = ''; let drew = 0; let left = 0; let made = 0; let stamp = 0;
    /* On the new way a whole picture is asked for when one is missing; before it one came every four seconds, in case. */ const whole = this.lively ? 12 : 4;
    const encode = (often: number) => { if (encoder.state !== 'configured') return; stamp = Math.max(stamp + 1, Math.round(performance.now() * 1000)); const frame = new VideoFrame(paper, { timestamp: stamp }); if (this.again) { this.again = false; count = 0; } encoder.encode(frame, { keyFrame: count++ % (often * whole) === 0 }); frame.close(); drew = performance.now(); };
    // Nothing comes from a screen on which nothing moves: what is there is sent again, for whoever came later and to become sharp.
    const stands = window.setInterval(() => { if (track.readyState === 'live' && !track.muted && drew && performance.now() - drew > (this.again ? 120 : STILL_MS) && encoder.encodeQueueSize < 2) encode(1); }, 150);
    while (!this.over && track.readyState === 'live') {
      const { value, done } = await reader.read(); if (done || !value) break;
      const now = performance.now(); const [side, often, bits] = steps[Math.min(this.step, steps.length - 1)];
      if (now - last >= 1000 / often - 4 && brush) {
        // What the app has not taken yet is not made longer: the next picture is a newer one. And what this device cannot make in time is made smaller.
        const full = encoder.encodeQueueSize >= 2; made += 1; if (full) left += 1; if (made >= often * 2) { if (left > made / 3) this.worse(); made = 0; left = 0; }
        if (full || this.flying >= 6 || waitsNow() > 400_000) { value.close(); continue; }
        last = now; const scale = Math.min(1, side / Math.min(value.displayWidth, value.displayHeight)); const w = Math.max(2, 2 * Math.round((value.displayWidth * scale) / 2)); const h = Math.max(2, 2 * Math.round((value.displayHeight * scale) / 2));
        if (this.own.width !== w || this.own.height !== h) { this.own.width = w; this.own.height = h; }
        const wants = `${w} ${h} ${bits}`; if (set !== wants && encoder.state !== 'closed') { set = wants; count = 0; paper.width = w; paper.height = h; encoder.configure({ codec: 'vp8', width: w, height: h, bitrate: bits, framerate: often, latencyMode: 'realtime' }); }
        brush.drawImage(value, 0, 0, w, h); this.own.getContext('2d')?.drawImage(paper, 0, 0); encode(often);
      }
      value.close();
    }
    window.clearInterval(stands);
    if (encoder.state !== 'closed') encoder.close();
    // Whoever stops it in the browser's own bar stops it here as well.
    if (this.state.picture === what && !this.streams.some((one) => one !== stream && one.getVideoTracks().some((other) => other.readyState === 'live'))) { this.set({ picture: null }); this.queue.push({ kind: NONE, at: this.clock(), bytes: new Uint8Array() }); }
  }

  mute(muted: boolean) { this.set({ muted }); this.word(muted ? 'mute' : 'unmute'); void call('call.say', { ...this.which, word: muted ? 'mute' : 'unmute' }).catch(() => undefined); }

  private push(anyway = false) {
    if (!this.queue.length || (this.state.state !== 'talking' && !anyway)) return;
    // A voice goes first, whatever else waits.
    const all = this.queue.sort((a, b) => Number(a.kind !== SOUND) - Number(b.kind !== SOUND)); this.queue = []; let some: typeof all = []; let long = 0;
    const go = () => { const piece = pack(some); some = []; long = 0; if (this.lively && sayNow(CALL, this.garden, bytesOf(this.session, 32), piece)) return; const media = toBase64url(piece); this.flying += 1; void call<{ scene?: string }>('call.push', { ...this.which, media }).then(({ scene }) => { if (scene && this.looks) this.scene.add(fromBase64url(scene)); }).catch(() => { this.again = true; this.worse(); }).finally(() => { this.flying -= 1; }); };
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
    this.least += 2; const over = late - this.least; this.late.clear(); if (over > LATE) this.worse(); else if (over > EVEN) this.well = now; else if (now - this.well > WELL * (this.fell ? Math.min(6, 1 + this.fell) : 1)) { this.step = Math.min(this.step + 1, small() ? PHONE_STEPS - 1 : FACE.length - 1); this.well = now; }
  }
  private worse() { const now = performance.now(); if (now - this.well < 700) return; this.step = Math.max(0, this.step - 1); this.fell += 1; this.well = now; }

  /** Ask for what came in the call's own session, as often as something comes there. */
  private async ask() {
    while (!this.over) { const much = await this.pull(); const often = !this.lively || much ? PULL_MS : ASK_MS; await new Promise((wait) => { this.waits = window.setTimeout(wait, often); }); }
  }
  /** Somebody of the call said something of it. */
  hears(from: string, word: NonNullable<Frame['word']>) {
    if (word === 'here') { this.again = true; void this.talk(); }
    else if (word === 'no') { if (this.state.state === 'ringing') void this.end('no'); }
    else if (word === 'bye') { this.others.get(from)?.end(); this.others.delete(from); if (this.others.size === 0) void this.end('bye'); else this.set({}); }
    else if (word === 'mute' || word === 'unmute') this.set({ quiet: word === 'mute' ? [...new Set([...this.state.quiet, from])] : this.state.quiet.filter((who) => who !== from) });
  }
  /** A piece of somebody: what they say, what they show, and what they say of what came. */
  private came(from: string, media: Uint8Array | null, scene?: Uint8Array) {
    if (!this.room || this.over) return;
    let other = this.others.get(from);
    const parts = media ? [...unpack(media)] : [];
    if (!other) { if (parts.length && parts.every((part) => part.kind === WORD)) { for (const part of parts) this.hears(from, new TextDecoder().decode(part.bytes) as NonNullable<Frame['word']>); return; } other = new Other(this.room, () => this.set({}), () => this.anew(from)); this.others.set(from, other); this.again = true; this.set({}); }
    if (this.looks) other.scene.add(scene);
    for (const part of parts) {
      if (part.kind === SEEN) { if (new TextDecoder().decode(part.bytes) === this.me) this.late.set(from, Math.max(0, this.clock() - part.at)); continue; }
      if (part.kind === LOST) { if (new TextDecoder().decode(part.bytes) === this.me) this.again = true; continue; }
      if (part.kind === WORD) { this.hears(from, new TextDecoder().decode(part.bytes) as NonNullable<Frame['word']>); continue; }
      if (part.at >= (this.heard.get(from)?.at ?? 0)) this.heard.set(from, { at: part.at, came: performance.now() });
      if (part.kind === SOUND) other.hear(part.at, part.bytes); else if (part.kind === NONE) other.none(); else if (part.kind <= SCREEN) other.see(part.kind, part.at, part.bytes);
    }
  }
  /** Ask somebody for a whole picture, now and then. */
  private anew(from: string) { const now = performance.now(); if (now - (this.asked.get(from) ?? -1000) < 600) return; this.asked.set(from, now); this.queue.push({ kind: LOST, at: this.clock(), bytes: new TextEncoder().encode(from) }); }

  /** Whether something of the call itself came. */
  private async pull(): Promise<boolean> {
    if (this.pulling || this.over) return false;
    this.pulling = true; let much = false;
    try {
      const { frames } = await call<{ frames: Frame[] }>('call.next', this.which);
      for (const frame of frames) {
        if (frame.word) this.hears(frame.from, frame.word);
        else if (frame.media || frame.scene) { much = true; this.came(frame.from, frame.media ? fromBase64url(frame.media) : null, frame.scene ? fromBase64url(frame.scene) : undefined); }
      }
    } catch { /* The app is away for a moment; the call goes on when it answers. */ } finally { this.pulling = false; }
    return much;
  }

  async end(why: TalkState['why'] = null) {
    if (this.over) return;
    this.word(this.state.state === 'ringing' && !this.mine ? 'no' : 'bye'); this.over = true; this.release();
    this.set({ state: 'over', why });
    await call('call.end', this.which).catch(() => undefined);
  }
  /** Nothing of it is held any more. */
  private release() {
    this.lets.forEach((let_) => let_()); this.lets = []; window.clearTimeout(this.waits); void this.awake?.release().catch(() => undefined);
    this.timers.forEach((timer) => { window.clearInterval(timer); window.clearTimeout(timer); });
    this.streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    this.others.forEach((other) => other.end());
    void this.room?.close().catch(() => undefined);
  }
}
