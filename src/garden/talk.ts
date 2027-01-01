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
 *
 * Not everybody of a call has a way to everybody else. Each says whom they hear
 * themselves, and who hears two that do not hear each other passes on what they
 * say and show (passing.ts). The app holds no more than eight in one session:
 * whoever calls more than that holds several, and passes on between them who
 * speaks and who shows something. What one shows goes to each of the others,
 * so its size is that of a call of two shared among all of them (codes.ts),
 * and everybody says every second what they show: whoever does not see it asks
 * for it, until it is there. In a group whoever else calls it, or comes
 * later, does not begin a second call: their session is one more of this one.
 */
import { call, isLively, symbolsOf, type Symbol } from './local';
import { bytesOf, CALL, hearNow, hexOf, holdNow, LOOKS, MISSED, sayNow, SYMBOL, waitsNow, WHOLE } from './now.ts';
import { merge, show, TOGETHER } from './scene';
import { carriesTo, covers, HEARD, Shown, type Link } from './passing.ts';
import { BEST, bitsFor, codeOf, most, NEW, OLD, readsNew, type Code } from './codes.ts';
import { canTake, picturesOf, soundOf } from './take.ts';

const SOUND = 0; const KEY_PICTURE = 1; const PICTURE = 2; const KEY_SCREEN = 3; const SCREEN = 4;
/** What the others say of what came: how far they are, in this phone's own time, and whose they mean. */
const SEEN = 5;
/** Nothing is shown any more; a picture of somebody cannot be seen until the next whole one, and whose; and a word, as it is said in the call. */
const NONE = 6; const LOST = 7; const WORD = 8;
/** Something of somebody else: whose (32), its kind (1), when it was said there (4), and what it is. And whom one hears oneself, eight bytes each. A page from before knows neither and leaves them. */
/** So long after the first one the same piece may come once more, and so long somebody who came again is there whatever is heard of before, in milliseconds. */ const TWICE = 4000; const LATE_BYE = 8000;
const PASSED = 9; const HEARS = 10;
/** What somebody shows right now, and whether their device reads the newer code of pictures: said every second. A page from before leaves it. */
const SHOWS = 11; const SAYS = ['none', 'face', 'screen'] as const;
/** What was said of what somebody shows is true for so long; so often at most whoever asks for a whole picture gets one, and less often while they are asked for again and again, since each is as large as many others; and so many who ask for one in so long mean that it is too much for somebody. */
const TRUE_MS = 4000; const WHOLE_MS = 400; const MOST_WHOLE_MS = 3000; const OFTEN = 4; const ASKED_MS = 4000;
/** How often what was made is pushed and what came is asked for where the app is from before, how often on the new way, and how often it is still asked for there: words come that way too, and everything of somebody whose app is from before. */
const PUSH_MS = 60; const PULL_MS = 50; const FLUSH_MS = 20; const ASK_MS = 400;
/** How long sound waits before it plays, so a late frame is still in time: at first, at least and at most, and what is added each time it was not enough. */
const PATIENCE = 0.08; const HASTE = 0.05; const MOST_PATIENCE = 0.3; const MORE_PATIENCE = 0.04;
/** A picture that stands still is sent again after so long, and gets sharper; one that nothing was heard of for so long is no longer shown. */
const STILL_MS = 900; const GONE_MS = 7000;
/** Somebody of whom nothing at all is heard for so long is not in the call any more. */
const SILENT_MS = 25_000;
/** So long it rings. */
export const RINGS = 45_000;
/** Whoever answers says so to the others, and waits so long at most before the call begins here. */
const TOLD_MS = 1500;
/** More than so many are in no call. */
const MOST_HEARD = 40;
/** Whether this device has a lens and a battery of a phone: more than so many steps it does not do well. */
const small = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches; const PHONE_STEPS = 5;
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
const FACE: readonly Step[] = [[180, 12, 100_000], [270, 15, 220_000], [360, 20, 480_000], [540, 24, 1_100_000], [720, 30, 2_200_000], [1080, 30, 4_500_000]];
/** A screen is shown less often than a face, and sharper. */
const SCREEN_STEPS: readonly Step[] = [[360, 4, 140_000], [540, 6, 300_000], [720, 8, 700_000], [1080, 12, 1_800_000], [1440, 15, 3_500_000], [2160, 15, 7_000_000]];
/** Where it begins: between two, and among more. */
const BEGINS = 2; const AMONG = 1;
/** So much later than the quickest is still in time, and so much is not; and how long all has to go well before it is tried better, in milliseconds. */
const EVEN = 160; const LATE = 520; const WELL = 2600;
/** A word is as clear as opus has it, and so it stays: a voice needs little. Where it goes to many it needs less, and is as clear. */
const VOICE = 64_000; const VOICE_AMONG = 40_000;

export type Frame = { from: string; media?: string; scene?: string; word?: 'ring' | 'here' | 'no' | 'mute' | 'unmute' | 'bye' };

/** Whether this browser can code sound by itself. */
export const canTalk = () => typeof window !== 'undefined' && 'AudioEncoder' in window && canTake() && !!navigator.mediaDevices;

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

/** A voice, one's own or one that is passed on. */
const voice = (part: { kind: number; bytes: Uint8Array }) => part.kind === SOUND || (part.kind === PASSED && part.bytes[32] === SOUND);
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
  private decoder: AudioDecoder | null = null; private pictures: VideoDecoder | null = null; private next = 0; private ready = false; private patience = PATIENCE; /** How the last whole picture was coded, and whether this device reads it without its own machine for that: of those machines there may be one or two, and a call has many pictures. */ private code: Code = OLD; private soft = true;
  /** What they say that they show, and when; and how far what came of it is, in their time. */ private says: (typeof SAYS)[number] | null = null; private saysAt = -1e9; private shownAt = 0; /** Whether their device reads the newer code. */ reads = false;
  readonly canvas = document.createElement('canvas'); readonly scene = new Stream(); private heard = 0; private heardAt = 0; /** When they last said something loud enough to be a word. */ spoke = -1e9; /** When anything of them came, and over whom, when it was not from themselves. */ came = performance.now(); via: string | null = null;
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
    data.copyTo(buffer.getChannelData(0), { planeIndex: 0, format: 'f32-planar' }); data.close(); this.heard = Math.max(this.level, loud(buffer.getChannelData(0))); this.heardAt = performance.now(); if (this.heard > 0.2) this.spoke = this.heardAt;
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
    const first = kind === KEY_PICTURE || kind === KEY_SCREEN; const screen = kind === KEY_SCREEN || kind === SCREEN; const code = first ? codeOf(bytes) : this.code; this.shownAt = Math.max(this.shownAt, at);
    if (!this.pictures || this.pictures.state === 'closed' || code !== this.code) {
      if (this.pictures && this.pictures.state !== 'closed') this.pictures.close(); this.code = code;
      // What could not read it gives way to the other one, with the next whole picture.
      const mine: VideoDecoder = new VideoDecoder({ output: (frame) => this.draw(frame), error: () => { if (this.pictures !== mine) return; this.soft = !this.soft; this.ready = false; this.onLost(); } }); this.pictures = mine;
      this.pictures.configure({ codec: code, optimizeForLatency: true, hardwareAcceleration: this.soft ? 'prefer-software' : 'no-preference' }); this.ready = false;
    }
    if (first) this.ready = true; this.seen = performance.now(); if (this.screen !== screen) { this.screen = screen; this.onPicture(); }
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
  /** A picture that stopped coming is no longer shown, unless they say that they show it: then it is asked for. */
  still() { const now = performance.now(); const shows = now - this.saysAt < TRUE_MS && this.says !== null && this.says !== 'none'; if (shows) { if (!this.pictured || now - this.seen > GONE_MS / 2) this.onLost(); } else if (now - this.seen > GONE_MS) this.none(); }
  /** What they say that they show. Something of it that is on its way here is newer than that. */
  tells(at: number, bytes: Uint8Array) { this.says = SAYS[bytes[0]] ?? null; this.saysAt = performance.now(); this.reads = bytes[1] === 1; if (this.says === 'none' && at >= this.shownAt && this.pictured) this.none(); }
  private draw(frame: VideoFrame) {
    if (!this.pictured || this.canvas.width !== frame.displayWidth || this.canvas.height !== frame.displayHeight) { this.canvas.width = frame.displayWidth; this.canvas.height = frame.displayHeight; this.pictured = true; this.onPicture(); }
    this.canvas.getContext('2d')?.drawImage(frame, 0, 0); frame.close();
  }
  end() { for (const one of [this.decoder, this.pictures]) if (one && one.state !== 'closed') one.close(); }
}

type Part = { kind: number; at: number; bytes: Uint8Array; /** The one session it is for. */ to?: string };
export type TalkState = { state: 'ringing' | 'talking' | 'over'; why: 'no' | 'bye' | 'silence' | 'microphone' | null; muted: boolean; /** What this phone shows of itself. */ picture: 'face' | 'screen' | null; quiet: string[]; since: number };

/** One call, from the first ring to the end. */
export class Talk {
  state: TalkState = { state: 'ringing', why: null, muted: false, picture: null, quiet: [], since: 0 };
  readonly others = new Map<string, Other>();
  readonly own = document.createElement('canvas'); readonly scene = new Stream(); private said = 0; private saidAt = 0;
  get level() { return this.state.muted ? 0 : fading(this.said, this.saidAt); }
  private watchers = new Set<() => void>();
  private room: AudioContext | null = null; private streams: MediaStream[] = [];
  private queue: Part[] = [];
  /** Which step the picture goes at, since when all goes well, the quickest there was, and what the app has not taken yet. */
  private step = BEGINS; private well = 0; private least = Infinity; private flying = 0; private fell = 0; private again = false;
  /** How far each of the others is, to be told to them. */
  private heard = new Map<string, { at: number; came: number }>(); private late = new Map<string, number>();
  /** How often something was to be shown, or no longer. */ private shows = 0; /** This device is too slow for the newer code, or has none. */ private plain = !BEST; /** When each who asks for a whole picture did, and whose pictures were passed on lately. */ private asks_: number[] = []; private readonly carried = new Map<string, number>();
  private began = performance.now(); private timers: number[] = []; private waits = 0; private pulling = false; private over = false;
  /** The way for what is worth something only now, when the app has it; what lets go of it; whether somebody looks at the codes; and whose pictures were asked for anew. */
  private readonly lively = isLively(); private lets: (() => void)[] = []; private looks = false; private asked = new Map<string, number>(); /** Which pieces of each came lately, and who came into which session of the call later. */ private readonly pieces = new Map<string, Map<string, number>>(); private readonly joined = new Map<string, { session: string; at: number }>(); private awake: { release: () => Promise<void> } | null = null;

  readonly garden: string; readonly sessions: string[]; readonly mine: boolean; readonly video: boolean; private readonly many: number;
  /** Who is there, who said no, and in each session who is heard and whom they hear; and who is shown to the other sessions. */
  private readonly there = new Set<string>(); private readonly noes = new Set<string>(); private readonly cameAt = new Map<string, number>(); private readonly links: Map<string, Map<string, Link>>; private readonly shown = new Shown(); private listed = 0; private mic: MediaStream | null = null; private asks = false;
  /** The session whose codes are shown. */ private lead: string;
  /** Whether somebody is a member of the garden: word that is passed on of anybody else is left. */ private readonly knows: (id: string) => boolean;
  /** `many` are called, in as many sessions as that takes. */
  private readonly me: string; constructor(garden: string, sessions: readonly string[], mine: boolean, video: boolean, me: string, many = 1, knows: (id: string) => boolean = () => true) { this.knows = knows; this.me = me; this.garden = garden; this.sessions = [...sessions]; this.lead = sessions[0]; this.mine = mine; this.video = video; this.many = many; this.links = new Map(sessions.map((one) => [one, new Map<string, Link>()])); }
  /** Something of the call, to the app: once for each session. */
  private async each(method: string, more: Record<string, unknown> = {}) { const all = await Promise.allSettled(this.sessions.map((session) => call(method, { garden: this.garden, session, ...more }))); const wrong = all.find((one) => one.status === 'rejected'); if (wrong && all.every((one) => one.status === 'rejected')) throw wrong.reason; }
  watch = (on: () => void) => { this.watchers.add(on); return () => { this.watchers.delete(on); }; };
  private set(change: Partial<TalkState>) { this.state = { ...this.state, ...change }; this.watchers.forEach((on) => on()); }
  private clock = () => Math.round(performance.now() - this.began);

  /** Who opened the call waits; who was called answers by beginning. */
  async begin(): Promise<void> { try { await this.starts(); } catch (wrong) { this.over = true; this.release(); throw wrong; } }
  private async starts(): Promise<void> {
    this.room = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
    void this.room.resume(); /* Something else on the phone took the sound: it goes on as soon as it may. */ this.room.onstatechange = () => { if (!this.over && this.room?.state !== 'running' && this.room?.state !== 'closed') void this.room?.resume().catch(() => undefined); };
    if (this.lively) this.open();
    if (!this.mine) {
      // One who cannot be told at this moment, or slowly, does not keep the others waiting. Where it goes to nobody the call is not there any more.
      let waits = true; const told = this.each('call.say', { word: 'here' }); told.catch(() => { if (!waits && !this.others.size && !this.there.size) void this.end('bye'); });
      await Promise.race([told, new Promise((wait) => { window.setTimeout(wait, TOLD_MS); })]); waits = false; if (this.over) return; void this.talk(); this.word('here');
    }
    this.timers.push(window.setInterval(() => this.push(), this.lively ? FLUSH_MS : PUSH_MS), window.setInterval(() => { this.tell(); this.others.forEach((other) => other.still()); this.misses(); }, 500)); void this.ask();
    if (this.mine) this.timers.push(window.setTimeout(() => { if (this.state.state === 'ringing') void this.end('silence'); else if (!this.others.size && !this.there.size) void this.end('bye'); }, RINGS));
  }

  private open() {
    const ours = (body: Uint8Array, garden: string) => { if (garden !== this.garden || body.length < 32) return undefined; const session = hexOf(body.subarray(0, 32)); return this.sessions.find((one) => one === session); };
    this.lets = [
      holdNow(() => { this.look(this.looks); this.again = true; }),
      hearNow(CALL, (body, garden) => { const session = body.length < 68 ? undefined : ours(body, garden); if (!session) return; const long = new DataView(body.buffer, body.byteOffset).getUint32(64); this.came(session, hexOf(body.subarray(32, 64)), body.subarray(68, 68 + long), body.subarray(68 + long)); }),
      hearNow(SYMBOL, (body, garden) => { if (ours(body, garden) === this.lead) this.scene.add(body.subarray(32)); }),
      // Somebody could not be told all of it: they get a whole picture, and a smaller one.
      hearNow(WHOLE, (body, garden) => { if (!ours(body, garden)) return; this.again = true; this.worse(); /* What was passed on is missing there as well. */ const now = performance.now(); for (const [from, at] of this.carried) if (now - at < HEARD) this.anew(from); else this.carried.delete(from); }),
      hearNow(MISSED, () => this.others.forEach((other) => other.lost())),
    ];
  }
  /** Somebody looks at the codes, or does no longer: nobody draws what nobody sees. */
  look(on: boolean) { this.looks = on; if (this.lively) for (const session of this.sessions) sayNow(LOOKS, this.garden, bytesOf(session, 32), Uint8Array.of(Number(on))); }
  /** Say a word of the call on the quick way as well, in all of its sessions or in one. */
  private word(word: NonNullable<Frame['word']>, to?: string) { if (!this.lively) return; this.queue.push({ kind: WORD, at: this.clock(), bytes: new TextEncoder().encode(word), ...(to && { to }) }); this.push(true); }
  /** Somebody else called the same group at the same time, or comes only now: what they opened is one more session of this call, and they are in it. */
  joins(session: string, from: string) {
    this.joined.set(from, { session, at: performance.now() });
    if (this.over || this.links.has(session)) return; this.sessions.push(session); this.links.set(session, new Map()); if (this.lively) sayNow(LOOKS, this.garden, bytesOf(session, 32), Uint8Array.of(Number(this.looks)));
    void call('call.say', { garden: this.garden, session, word: 'here' }).catch(() => undefined); this.word('here', session); this.hears(from, 'here'); if (this.state.muted) this.word('mute', session);
  }

  private async talk() {
    if (this.state.state !== 'ringing') return;
    this.set({ state: 'talking', since: Date.now() });
    // A screen that goes dark takes the call with it.
    const wake = (navigator as { wakeLock?: { request: (kind: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock; void wake?.request('screen').then((lock) => { if (this.over) void lock.release(); else this.awake = lock; }).catch(() => undefined);
    const had = await this.listens(); if (this.over) return;
    // The user said no. Where there is only no microphone they hear and see the others all the same.
    if (had === 'no') { void this.end('microphone'); return; } if (had === 'none') { this.set({ muted: true }); this.word('mute'); }
    // Showing lasts as long as the picture does: nothing here waits for it.
    if (this.video) void this.show('face');
  }

  /** Take the microphone. */
  private async listens(): Promise<'yes' | 'no' | 'none'> {
    if (this.asks) return 'none'; this.asks = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      // Whoever hung up while the browser still asked is not listened to.
      if (this.over) { stream.getTracks().forEach((track) => track.stop()); return 'yes'; } this.streams.push(stream); this.mic = stream; void this.speak(stream); return 'yes';
    } catch (wrong) { return ['NotFoundError', 'NotReadableError', 'OverconstrainedError'].includes((wrong as DOMException)?.name) ? 'none' : 'no'; } finally { this.asks = false; }
  }

  private async speak(stream: MediaStream) {
    const [track] = stream.getAudioTracks(); let wrong = 0; let set = '';
    const make = () => new AudioEncoder({ output: (chunk) => { const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); this.queue.push({ kind: SOUND, at: this.clock(), bytes }); }, error: () => { wrong += 1; set = ''; } }); let encoder = make();
    const pieces = soundOf(track);
    while (!this.over && wrong < 5) {
      const { value, done } = await pieces.read(); if (done || !value) break;
      try {
        // Another microphone took its place, as when a headset is put on: it has a pace of its own.
        const bitrate = this.others.size > 2 ? VOICE_AMONG : VOICE; const wants = `${value.sampleRate} ${value.numberOfChannels} ${bitrate}`; if (encoder.state === 'closed') encoder = make(); if (set !== wants) { encoder.configure({ codec: 'opus', sampleRate: value.sampleRate, numberOfChannels: value.numberOfChannels, bitrate }); set = wants; }
        if (!this.state.muted) { encoder.encode(value); const part = new Float32Array(value.numberOfFrames); value.copyTo(part, { planeIndex: 0, format: 'f32-planar' }); this.said = Math.max(this.level, loud(part)); this.saidAt = performance.now(); }
      } catch { wrong += 1; set = ''; }
      value.close();
    }
    pieces.end(); if (encoder.state !== 'closed') encoder.close(); if (this.over || this.mic !== stream) return; track.stop(); this.mic = null;
    // It was pulled out, or something else took it: the next one is taken, and until there is one nobody is spoken for.
    if (wrong >= 5) { void this.end('microphone'); return; } for (let i = 0; i < 3 && !this.over && !this.mic; i++) { if (await this.listens() === 'yes') return; await new Promise((wait) => { window.setTimeout(wait, 700); }); } if (!this.over && !this.mic) { this.set({ muted: true }); this.word('mute'); }
  }

  /** Show this phone's own face, its screen, or neither. One takes the place of the other. */
  async show(what: 'face' | 'screen' | null) {
    const turn = ++this.shows; for (const stream of this.streams) for (const track of stream.getVideoTracks()) track.stop();
    if (!what) { this.set({ picture: null }); this.queue.push({ kind: NONE, at: this.clock(), bytes: new Uint8Array() }); return; }
    if (!('VideoEncoder' in window)) return;
    let stream: MediaStream; const all = what === 'face' ? FACE : SCREEN_STEPS; const steps = small() ? all.slice(0, PHONE_STEPS) : all; const top = () => Math.min(steps.length - 1, most(steps, what === 'screen', this.others.size)); this.step = Math.min(this.others.size > 1 ? AMONG : BEGINS, top()); this.well = performance.now();
    try {
      stream = what === 'face' ? await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } })
        : await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { max: 15 } }, audio: false });
    } catch { if (turn !== this.shows) return; if (this.state.picture !== null) this.queue.push({ kind: NONE, at: this.clock(), bytes: new Uint8Array() }); this.set({ picture: null }); return; }
    // While the browser asked it may have been taken back, or something else be wanted.
    if (this.over || turn !== this.shows) { stream.getTracks().forEach((track) => track.stop()); return; }
    this.streams.push(stream); this.set({ picture: what });
    const track = stream.getVideoTracks()[0]; let last = 0; let count = 0; const [key, more] = what === 'face' ? [KEY_PICTURE, PICTURE] : [KEY_SCREEN, SCREEN];
    /* What this device cannot code at this size it may at a smaller one. */ let wrong = 0; let set = '';
    const make = () => new VideoEncoder({
      // The timer of a page that nobody looks at comes once in a second, as while its user shows another window: there each picture goes by itself.
      output: (chunk) => { const bytes = new Uint8Array(chunk.byteLength); chunk.copyTo(bytes); this.queue.push({ kind: chunk.type === 'key' ? key : more, at: this.clock(), bytes }); if (this.lively && document.visibilityState === 'hidden') this.push(); },
      error: () => { wrong += 1; set = ''; if (!this.plain) { this.plain = true; return; } this.step = Math.max(0, this.step - 1); this.fell += 1; this.well = performance.now(); if (wrong > 4) track.stop(); },
    }); let encoder = make();
    if (what === 'screen') track.contentHint = 'detail';
    const pieces = picturesOf(track); const paper = document.createElement('canvas'); const brush = paper.getContext('2d', { alpha: false }); let drew = 0; let left = 0; let made = 0; let stamp = 0; let keyed = -1e9; let rests = WHOLE_MS;
    /* On the new way a whole picture is asked for when one is missing; before it one came every four seconds, in case. */ const whole = this.lively ? 12 : 4;
    const encode = (often: number) => { if (encoder.state !== 'configured') return; stamp = Math.max(stamp + 1, Math.round(performance.now() * 1000)); const frame = new VideoFrame(paper, { timestamp: stamp }); if (this.again && performance.now() - keyed > rests) { this.again = false; count = 0; rests = performance.now() - keyed < 2 * MOST_WHOLE_MS ? Math.min(MOST_WHOLE_MS, rests * 1.7) : WHOLE_MS; } const first = count++ % (often * whole) === 0; if (first) keyed = performance.now(); encoder.encode(frame, { keyFrame: first }); frame.close(); drew = performance.now(); };
    // Nothing comes from a screen on which nothing moves: what is there is sent again, for whoever came later and to become sharp.
    const stands = window.setInterval(() => { if (track.readyState === 'live' && !track.muted && drew && performance.now() - drew > (this.again ? 120 : STILL_MS) && encoder.encodeQueueSize < 2) encode(1); }, 150);
    while (!this.over && track.readyState === 'live') {
      const { value, done } = await pieces.read(); if (done || !value) break;
      if (encoder.state === 'closed') encoder = make(); const now = performance.now(); const code = this.plain || !this.allRead() ? OLD : NEW; const [side, often, plain] = steps[Math.min(this.step, top())]; const bits = bitsFor(code, plain);
      if (now - last >= 1000 / often - 4 && brush) {
        // What the app has not taken yet is not made longer: the next picture is a newer one. And what this device cannot make in time is made smaller.
        const full = encoder.encodeQueueSize >= 2; made += 1; if (full) left += 1; if (made >= often * 2) { if (left > made / 3) { if (code === NEW) this.plain = true; else this.worse(); } made = 0; left = 0; }
        if (full || this.flying >= 6 || waitsNow() > 400_000) { value.close(); continue; }
        last = now; const scale = Math.min(1, side / Math.min(value.displayWidth, value.displayHeight)); const w = Math.max(2, 2 * Math.round((value.displayWidth * scale) / 2)); const h = Math.max(2, 2 * Math.round((value.displayHeight * scale) / 2));
        if (this.own.width !== w || this.own.height !== h) { this.own.width = w; this.own.height = h; }
        const wants = `${code} ${w} ${h} ${bits}`; if (set !== wants && encoder.state !== 'closed') { set = wants; count = 0; paper.width = w; paper.height = h; encoder.configure({ codec: code, width: w, height: h, bitrate: bits, framerate: often, latencyMode: 'realtime' }); }
        brush.drawImage(value, 0, 0, w, h); this.own.getContext('2d')?.drawImage(paper, 0, 0); encode(often);
      }
      value.close();
    }
    window.clearInterval(stands); pieces.end();
    if (encoder.state !== 'closed') encoder.close();
    // Whoever stops it in the browser's own bar stops it here as well.
    if (this.state.picture === what && !this.streams.some((one) => one !== stream && one.getVideoTracks().some((other) => other.readyState === 'live'))) { this.set({ picture: null }); this.queue.push({ kind: NONE, at: this.clock(), bytes: new Uint8Array() }); }
  }

  /** Whether everybody of the call reads the newer code. */
  private allRead() { return this.others.size > 0 && [...this.others.values()].every((other) => other.reads); }
  /** Whoever had no microphone is asked for one when they want to be heard. */
  mute(muted: boolean) { if (!muted && !this.mic) { void this.listens().then((had) => { if (had === 'yes' && !this.over) this.mutes(false); }); return; } this.mutes(muted); }
  private mutes(muted: boolean) { this.set({ muted }); this.word(muted ? 'mute' : 'unmute'); void this.each('call.say', { word: muted ? 'mute' : 'unmute' }).catch(() => undefined); }

  private push(anyway = false) {
    if (!this.queue.length || (this.state.state !== 'talking' && !anyway)) return;
    // A voice goes first, whatever else waits.
    const all = this.queue.sort((a, b) => Number(voice(b)) - Number(voice(a))); this.queue = []; /* What is for everybody goes once to each of them, and words go everywhere. */ const enough = covers(this.links, performance.now()); this.lead = enough[0] ?? this.lead;
    for (const session of this.sessions) {
      let some: Part[] = []; let long = 0;
      const go = () => { const piece = pack(some); some = []; long = 0; if (this.lively && sayNow(CALL, this.garden, bytesOf(session, 32), piece)) return; const media = toBase64url(piece); this.flying += 1; void call<{ scene?: string }>('call.push', { garden: this.garden, session, media }).then(({ scene }) => { if (scene && this.looks && session === this.lead) this.scene.add(fromBase64url(scene)); }).catch(() => { this.again = true; this.worse(); }).finally(() => { this.flying -= 1; }); };
      for (const part of all) { if (part.to ? part.to !== session : part.kind !== WORD && !enough.includes(session)) continue; if (some.length && long + part.bytes.length > PIECE) go(); some.push(part); long += part.bytes.length + 9; } if (some.length) go();
    }
    if (this.flying > 8) this.worse();
  }

  /** Every now and then the others hear how far this phone is with what they send. */
  private tell() {
    if (this.state.state !== 'talking') return; this.lists();
    for (const [from, { at, came }] of this.heard) this.queue.push({ kind: SEEN, at: Math.round(at + performance.now() - came), bytes: new TextEncoder().encode(from) }); this.heard.clear();
    // Whoever says nothing of it is on a page from before: it stays as it began.
    if (!this.state.picture || !this.late.size) return; const now = performance.now(); const late = Math.max(...this.late.values()); if (late < this.least) this.least = late;
    // The quickest way there was is forgotten slowly: the two may have moved apart.
    this.least += 2; const over = late - this.least; this.late.clear(); if (over > LATE) this.worse(); else if (over > EVEN) this.well = now; else if (now - this.well > WELL * (this.fell ? Math.min(6, 1 + this.fell) : 1)) { const screen = this.state.picture === 'screen'; const steps = screen ? SCREEN_STEPS : FACE; this.step = Math.min(this.step + 1, small() ? PHONE_STEPS - 1 : steps.length - 1, most(steps, screen, this.others.size)); this.well = now; }
  }
  private worse() { const now = performance.now(); if (now - this.well < 700) return; this.step = Math.max(0, this.step - 1); this.fell += 1; this.well = now; }

  /** Ask for what came in the call's own session, as often as something comes there. */
  private async ask() {
    while (!this.over) { const much = await this.pull(); const often = !this.lively || much ? PULL_MS : ASK_MS; await new Promise((wait) => { this.waits = window.setTimeout(wait, often); }); }
  }
  /** Once in a second everybody hears whom this phone hears itself. */
  private lists() {
    const now = performance.now(); if (now - this.listed < 950) return; this.listed = now;
    const heard = new Set([...this.links.values()].flatMap((links) => [...links].filter(([, link]) => now - link.at < HEARD).map(([from]) => from))); const bytes = new Uint8Array(heard.size * 8); [...heard].forEach((from, i) => bytes.set(bytesOf(from, 32).subarray(0, 8), i * 8)); for (const to of this.sessions) { this.queue.push({ kind: HEARS, at: 0, bytes, to }); }
    this.queue.push({ kind: SHOWS, at: this.clock(), bytes: Uint8Array.of(Math.max(0, SAYS.indexOf(this.state.picture ?? 'none')), Number(readsNew())) });
  }
  /** Whoever says every second that they are there, and has not for so long, is not: their phone was switched off, or has no way left. */
  private misses() { const now = performance.now(); /* Nobody was ever heard, or whoever said that they are there did nothing else. */ const never = this.state.state === 'talking' && Date.now() - this.state.since > SILENT_MS && ![...this.links.values()].some((all) => all.size) && ![...this.others.values()].some((other) => other.via);
    if (never && [...this.there].every((from) => now - (this.cameAt.get(from) ?? 0) > SILENT_MS)) { void this.end('bye'); return; } for (const from of new Set([...this.others.keys(), ...this.there])) {
    const other = this.others.get(from); const links = [...this.links.values()].flatMap((all) => all.get(from) ?? []); const last = Math.max(other?.came ?? 0, this.cameAt.get(from) ?? 0, ...links.map((one) => one.at));
    // A page from before may well say nothing for a while, and is not taken for gone.
    if (last && now - last > SILENT_MS && (other?.via || links.some((one) => one.hears))) this.hears(from, 'bye');
  } }
  /** Somebody of the call said something of it. */
  hears(from: string, word: NonNullable<Frame['word']>, session?: string) {
    // Of several sessions they may have left one, and be in the call all the same.
    if (word === 'bye' && session) { this.links.get(session)?.delete(from); const now = performance.now(); /* They hung up there, came again at once, and the first of it is heard only now. */ const again = this.joined.get(from); if (again && again.session !== session && now - again.at < LATE_BYE) return; if ([...this.links.values()].some((links) => now - (links.get(from)?.at ?? -1e9) < HEARD)) return; }
    if (word === 'here') { this.there.add(from); this.noes.delete(from); this.cameAt.set(from, performance.now()); this.again = true; void this.talk(); }
    // One of several who does not come leaves the others ringing.
    else if (word === 'no') { this.noes.add(from); this.there.delete(from); if (this.state.state === 'ringing' && this.noes.size >= this.many) void this.end('no'); }
    else if (word === 'bye') { this.others.get(from)?.end(); this.others.delete(from); this.there.delete(from); for (const links of this.links.values()) links.delete(from); if (this.state.state === 'ringing' && this.many > 1) this.hears(from, 'no'); else if (this.others.size === 0 && this.there.size === 0 && !this.rings(from)) void this.end('bye'); else this.set({}); }
    else if (word === 'mute' || word === 'unmute') this.set({ quiet: word === 'mute' ? [...new Set([...this.state.quiet, from])] : this.state.quiet.filter((who) => who !== from) });
  }
  /** Whether a group is still called: one who came and went does not end it for those who have not answered yet. */
  private rings(gone: string) { this.noes.add(gone); return this.mine && this.many > 1 && this.noes.size < this.many && performance.now() - this.began < RINGS; }
  /** What came from somebody themselves, or over somebody else. */
  private came(session: string, from: string, media: Uint8Array | null, scene?: Uint8Array) {
    if (!this.room || this.over) return; const parts = media ? [...unpack(media)] : []; const links = this.links.get(session); if (!links) return; const now = performance.now(); const link = links.get(from) ?? { at: now, hears: null }; link.at = now; links.set(from, link);
    const own: typeof parts = [];
    for (const part of parts) {
      if (part.kind <= SCREEN && this.twice(from, part.kind, part.at, part.bytes)) continue;
      if (part.kind === HEARS) { const hears = new Set<string>(); for (let i = 0; i + 8 <= part.bytes.length; i += 8) hears.add(hexOf(part.bytes.subarray(i, i + 8)).slice(2)); link.hears = hears; const other = this.others.get(from); if (other) other.came = now; continue; }
      if (part.kind !== PASSED) { own.push(part); this.passes(session, from, part); continue; }
      if (part.bytes.length < 37) continue; const whose = hexOf(part.bytes.subarray(0, 32)); if (whose === this.me || !this.knows(whose) || (!this.others.has(whose) && this.others.size >= MOST_HEARD)) continue;
      // They are heard themselves, or over somebody else already.
      if ([...this.links.values()].some((all) => now - (all.get(whose)?.at ?? -1e9) < HEARD)) continue; const had = this.others.get(whose); if (had?.via && had.via !== from && now - had.came < 600) continue;
      const view = new DataView(part.bytes.buffer, part.bytes.byteOffset); if (part.bytes[32] <= SCREEN && this.twice(whose, part.bytes[32], view.getUint32(33), part.bytes.subarray(37))) continue; this.takes(whose, [{ kind: part.bytes[32], at: view.getUint32(33), bytes: part.bytes.subarray(37) }], from);
    }
    if (own.length || scene?.length || !media) this.takes(from, own, null, scene, session);
  }
  /** Whether this piece of somebody came already: who is in two sessions of a call has it from both. */
  private twice(from: string, kind: number, at: number, bytes: Uint8Array): boolean {
    const now = performance.now(); const had = this.pieces.get(from) ?? new Map<string, number>(); this.pieces.set(from, had); /* Two that were made in one moment are two. */ let sum = bytes.length; for (const byte of bytes.subarray(-96)) sum = (Math.imul(sum, 31) + byte) | 0; const name = `${kind}-${at}-${sum}`; const was = had.get(name); had.set(name, now);
    if (had.size > 900) for (const [one, when] of had) if (now - when > TWICE) had.delete(one); return was !== undefined && now - was < TWICE;
  }
  /** Say on what somebody said, to those who do not hear it. */
  private passes(session: string, from: string, part: { kind: number; at: number; bytes: Uint8Array }) {
    const now = performance.now(); let to = carriesTo(this.me, from, this.links, now); if (part.kind === NONE) this.shown.none(from); if (!to.length) return;
    // Into a session they are not in go only those who speak, and the first who show something.
    const near = (one: string) => one === session || now - (this.links.get(one)?.get(from)?.at ?? -1e9) < HEARD;
    if (!to.every(near)) { const kind = part.kind === SOUND ? 'sound' : part.kind <= SCREEN ? 'picture' : 'word'; if (kind !== 'word' && !this.shown.may(kind, from, this.others.get(from)?.spoke ?? -1e9, now, part.kind >= KEY_SCREEN)) to = to.filter(near); }
    if (!to.length) return; if (part.kind > SOUND && part.kind <= SCREEN) this.carried.set(from, now); const bytes = new Uint8Array(37 + part.bytes.length); bytes.set(bytesOf(from, 32)); bytes[32] = part.kind; new DataView(bytes.buffer).setUint32(33, part.at); bytes.set(part.bytes, 37); for (const one of to) this.queue.push({ kind: PASSED, at: 0, bytes, to: one });
  }
  /** A piece of somebody: what they say, what they show, and what they say of what came. */
  private takes(from: string, parts: readonly { kind: number; at: number; bytes: Uint8Array }[], via: string | null, scene?: Uint8Array, session?: string) {
    if (!this.room || this.over) return; let other = this.others.get(from);
    if (!other) { if (parts.length && parts.every((part) => part.kind === WORD)) { for (const part of parts) this.hears(from, new TextDecoder().decode(part.bytes) as NonNullable<Frame['word']>, session); return; } other = new Other(this.room, () => this.set({}), () => this.anew(from)); this.others.set(from, other); this.there.add(from); this.again = true; this.set({}); }
    // Between two ways something is missing.
    if (other.via !== via) { other.via = via; other.lost(); } other.came = performance.now();
    if (this.looks) other.scene.add(scene);
    for (const part of parts) {
      if (part.kind === SEEN) { if (new TextDecoder().decode(part.bytes) === this.me) this.late.set(from, Math.max(0, this.clock() - part.at)); continue; }
      if (part.kind === LOST) { if (new TextDecoder().decode(part.bytes) === this.me) this.asksAgain(); continue; }
      if (part.kind === SHOWS) { if (part.bytes.length > 1) other.tells(part.at, part.bytes); continue; }
      if (part.kind === WORD) { this.hears(from, new TextDecoder().decode(part.bytes) as NonNullable<Frame['word']>, session); if (this.over) return; continue; }
      if (part.at >= (this.heard.get(from)?.at ?? 0)) this.heard.set(from, { at: part.at, came: performance.now() });
      if (part.kind === SOUND) other.hear(part.at, part.bytes); else if (part.kind === NONE) other.none(); else if (part.kind <= SCREEN) other.see(part.kind, part.at, part.bytes);
    }
  }
  /** Somebody does not have all of what this phone shows. Where that is said again and again it is too much for them, or for the way there. */
  private asksAgain() { const now = performance.now(); this.again = true; this.asks_ = [...this.asks_.filter((at) => now - at < ASKED_MS), now]; if (this.asks_.length > OFTEN) { this.asks_ = []; this.worse(); } }
  /** Ask somebody for a whole picture, now and then. */
  private anew(from: string) { const now = performance.now(); if (now - (this.asked.get(from) ?? -1000) < 600) return; this.asked.set(from, now); this.queue.push({ kind: LOST, at: this.clock(), bytes: new TextEncoder().encode(from) }); }

  /** Whether something of the call itself came. */
  private async pull(): Promise<boolean> {
    if (this.pulling || this.over) return false;
    this.pulling = true; let much = false;
    for (const session of [...this.sessions]) {
      try {
        const { frames } = await call<{ frames: Frame[] }>('call.next', { garden: this.garden, session });
        for (const frame of frames) {
          if (frame.word) this.hears(frame.from, frame.word, session);
          else if (frame.media || frame.scene) { much = true; this.came(session, frame.from, frame.media ? fromBase64url(frame.media) : null, frame.scene ? fromBase64url(frame.scene) : undefined); }
        }
      } catch { /* The app is away for a moment; the call goes on when it answers. */ }
    }
    this.pulling = false;
    return much;
  }

  async end(why: TalkState['why'] = null) {
    if (this.over) return;
    this.word(this.state.state === 'ringing' && !this.mine ? 'no' : 'bye'); this.over = true; this.release();
    this.set({ state: 'over', why });
    await this.each('call.end').catch(() => undefined);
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
