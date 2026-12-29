/** What hands do: keys, a mouse, fingers. Nothing here knows what it is for. */
import { clamp } from './math.ts';

const CODES: Record<string, string> = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', ShiftLeft: 'run', ShiftRight: 'run', Space: 'leap', KeyE: 'card', KeyQ: 'talk' };
/** Held still for so long, a finger or a mouse has taken hold of something. */
const GRIPS = 170;
/** How far a finger goes from the middle of the petals to their end, and how far it may go in a touch that is none. */
const REACH = 46; const STILL = 9;
/** A key that is held is let go and pressed again by some systems, at once: that is no press. In milliseconds. */
const AGAIN = 30;
type Touch = { x: number; y: number; from: number; moved: number; kind: string; /** It holds on to what is under it, and does not look round. */ grips: boolean; /** So many pictures have come since it was put down. */ seen: number };
export class Hands {
  /** The keys that are down, by what they do, and each by itself. */ readonly held = new Set<string>(); private readonly downs = new Set<string>(); /** Where the petals are pushed to: to the right and ahead, up to one. */ stick: [number, number] = [0, 0];
  /** Since it was asked last: how far one looked round, and how much nearer one came. */ side = 0; up = 0; near = 1; private leaps = false; private holds = false; /** Something was done at all. */ used = false; walked = false; private readonly fingers = new Map<number, Touch>(); private thumb = -1; private home: [number, number] = [0, 0]; private apart = 0;
  private readonly place: HTMLElement; private readonly pad: HTMLElement; private readonly knob: HTMLElement;
  /** Where something was touched and nothing moved, since it was asked last. */ private taps: [x: number, y: number, finger: boolean][] = []; private rest_ = false; /** When each key was let go of last, and how often the one to speak with was pressed. */ private readonly lets = new Map<string, number>(); private talks = 0;
  /** How often the key of the cards was pressed since it was asked last; where was pressed while it was held, and that throws; and whether this user is one who can take hold of the floor. */ private pulls = 0; private shots: [number, number][] = []; gripping: ((x: number, y: number) => boolean) | null = null; private card_ = false;
  /** The same key as a button, where there are no keys. */
  card(on: boolean) { if (this.rest_ && on) return; if (on && !this.card_) this.pulls += 1; this.card_ = on; }
  /** Somebody has something else in their hands: the keys are not for the world now. */
  rests(on: boolean) { this.rest_ = on; if (on) this.drop(); }
  constructor(place: HTMLElement, pad: HTMLElement, knob: HTMLElement, signal?: AbortSignal) {
    this.place = place; this.pad = pad; this.knob = knob; const free = (event: KeyboardEvent) => !event.ctrlKey && !event.metaKey && !event.altKey && !this.rest_; const till = { signal };
    addEventListener('keydown', (event) => { const what = CODES[event.code]; if (!what || !free(event)) return; const [target] = event.composedPath(); /* Where somebody writes the keys are letters. */ if (target instanceof Element && target.closest('input, textarea, select, [contenteditable], dialog')) return; const at = target instanceof Element ? target.closest('button, a[href], [role="slider"]') : null; if (at && (what === 'leap' || at.getAttribute('role') === 'slider')) return; event.preventDefault(); this.used = true; const fresh = !event.repeat && !this.downs.has(event.code) && event.timeStamp - (this.lets.get(event.code) ?? -1e9) > AGAIN; if (what === 'leap' && fresh) this.leaps = true; if (what === 'card' && fresh) this.pulls += 1; if (what === 'talk' && fresh) this.talks += 1; this.downs.add(event.code); this.held.add(what); }, till);
    /* While a Mac has its command key down it does not say that another key came up: once it is up itself nobody knows of any of them. */ addEventListener('keyup', (event) => { if (event.key === 'Meta') this.downs.clear(); if (this.downs.delete(event.code)) this.lets.set(event.code, event.timeStamp); this.count(); }, till); addEventListener('blur', () => this.drop(), till); document.addEventListener('visibilitychange', () => { if (document.hidden) this.drop(); }, till);
    place.addEventListener('pointerdown', (event) => this.down(event)); pad.addEventListener('pointerdown', (event) => { event.stopPropagation(); this.push(event, true); });
    addEventListener('pointermove', (event) => this.move(event), till); for (const over of ['pointerup', 'pointercancel'] as const) addEventListener(over, (event) => this.over(event, over === 'pointerup'), till);
    place.addEventListener('wheel', (event) => { this.near *= Math.exp(clamp(event.deltaY, -120, 120) * 0.0016); }, { passive: true }); place.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  /** Two keys may do the same: it goes on until both are up. */
  private count() { this.held.clear(); for (const code of this.downs) this.held.add(CODES[code]); }
  /** Nobody is there any more: whatever was begun is let go, and nothing of it waits for them. */
  private drop() { this.downs.clear(); this.held.clear(); this.leaps = false; this.taps = []; this.shots = []; this.pulls = 0; this.talks = 0; this.card_ = false; this.side = 0; this.up = 0; this.near = 1; this.fingers.clear(); this.thumb = -1; this.stick = [0, 0]; this.holds = false; this.rest(); }
  /** The petals come to where the thumb is put down, and go back when it is lifted. */
  private push(event: PointerEvent, there = false) { this.thumb = event.pointerId; this.used = true; const box = this.pad.getBoundingClientRect(); const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]; this.home = there ? [x, y] : [event.clientX, event.clientY]; if (!there) this.pad.style.setProperty('translate', `${event.clientX - x}px ${event.clientY - y}px`); this.pad.classList.add('is-held'); this.steer(event); }
  private rest() { this.pad.style.removeProperty('translate'); this.pad.classList.remove('is-held'); this.knob.style.removeProperty('translate'); }
  private steer(event: PointerEvent) { const [dx, dy] = [event.clientX - this.home[0], event.clientY - this.home[1]]; const far = Math.hypot(dx, dy); const k = far > REACH ? REACH / far : 1; this.knob.style.setProperty('translate', `${dx * k}px ${dy * k}px`); const part = clamp((far - 5) / (REACH - 5)); this.stick = far > 5 ? [(dx / far) * part, (-dy / far) * part] : [0, 0]; if (part > 0.3) this.walked = true; }
  private down(event: PointerEvent) {
    if (event.pointerType === 'mouse' && event.button !== 0) return; if ((this.held.has('card') || this.card_) && !(event.pointerType !== 'mouse' && event.clientX < innerWidth * 0.46 && event.clientY > innerHeight * 0.4)) { this.used = true; this.shots.push([event.clientX, event.clientY]); return; } if (event.pointerType !== 'mouse' && this.thumb < 0 && event.clientX < innerWidth * 0.46 && event.clientY > innerHeight * 0.4 && this.pad.offsetParent !== null && !this.pad.classList.contains('is-away')) { this.push(event); return; }
    this.used = true; this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, from: performance.now(), moved: 0, kind: event.pointerType, grips: false, seen: 0 }); if (this.fingers.size === 1 && event.pointerType !== 'mouse') this.holds = true; this.apart = this.wide(); this.place.setPointerCapture(event.pointerId);
  }
  private wide() { const [a, b] = [...this.fingers.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; }
  private move(event: PointerEvent) {
    if (event.pointerId === this.thumb) { this.steer(event); return; } const one = this.fingers.get(event.pointerId); if (!one) return; const [dx, dy] = [event.clientX - one.x, event.clientY - one.y]; one.x = event.clientX; one.y = event.clientY; one.moved += Math.hypot(dx, dy); if (one.grips) return;
    if (this.fingers.size > 1) { const now = this.wide(); if (this.apart > 20 && now > 20) this.near *= this.apart / now; this.apart = now; return; } if (one.moved < STILL * 0.5) return; const k = (one.kind === 'mouse' ? 2.7 : 4.1) / Math.max(420, Math.min(innerWidth, innerHeight * 1.4)); this.side += dx * k; this.up += dy * k;
  }
  private over(event: PointerEvent, done: boolean) { if (event.pointerId === this.thumb) { this.thumb = -1; this.stick = [0, 0]; this.rest(); return; } const one = this.fingers.get(event.pointerId); if (!one) return; this.fingers.delete(event.pointerId); this.apart = this.wide(); this.holds &&= this.fingers.size > 0; if (done && !one.grips && one.moved < STILL && performance.now() - one.from < 260) { this.taps.push([event.clientX, event.clientY, one.kind !== 'mouse']); /* A finger leaps with it; a mouse has the keys for that. */ if (one.kind !== 'mouse') this.leaps = true; } }
  private grip(): [number, number] | null { if (!this.gripping || this.fingers.size !== 1) return null; const [one] = this.fingers.values(); one.seen += 1; /* A slow picture is no long press, and there is nothing to hold in the sky. */ if (!one.grips && one.seen > 3 && one.moved < STILL && this.gripping(one.x, one.y) && performance.now() - one.from > GRIPS) { one.grips = true; this.holds = false; } return one.grips ? [one.x, one.y] : null; }
  /** What is wanted now: to the right and ahead, up to one; whether to run; and what was pressed since. */
  read(): { right: number; ahead: number; run: boolean; leap: boolean; held: boolean; side: number; up: number; near: number; taps: [x: number, y: number, finger: boolean][]; shots: [number, number][]; pulls: number; /** Somebody wants to speak with whoever is nearest. */ talk: boolean; card: boolean; /** Where something is held on to. */ grip: [number, number] | null } {
    const { held } = this; let right = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0); let ahead = (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0); const far = Math.hypot(right, ahead); if (far > 1) { right /= far; ahead /= far; } if (far) this.walked = true; let run = held.has('run');
    const push = Math.hypot(...this.stick); if (push > 0) { [right, ahead] = this.stick; run = push > 0.86; } const out = { right, ahead, run, leap: this.leaps, held: held.has('leap') || this.holds, side: this.side, up: this.up, near: this.near, taps: this.taps, shots: this.shots, pulls: this.pulls, talk: this.talks > 0, card: held.has('card') || this.card_, grip: this.grip() }; this.shots = []; this.pulls = 0; this.talks = 0; this.taps = []; this.leaps = false; this.side = 0; this.up = 0; this.near = 1; return out;
  }
}
