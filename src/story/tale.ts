/**
 * What belongs to what while one scrolls. The stage says where it is; from
 * here every sentence, and everything else that stands over the picture, hears
 * how much of it is there. All of it follows from the place on the page: so it
 * goes back the way it came, and wherever one stops it is a picture.
 */
import { curve } from '../own/time.ts';
import { cells, type Cells } from '../own/cells.ts';
import { upright } from '../own/place.ts';
import type { Hole } from '../own/ground.ts';
import { stage as floor } from '../own/Ground.tsx';
import { clamp, mix } from '../soon/math.ts';
import { wearsItself } from '../look/look.ts';
import { Above } from './above3.ts';
import { courseOf } from './course.ts';
import { Last } from './last.ts';
import { Stage3, type Shown } from './stage3.ts';
import { LONG, piece, REACH, slid, TIMES, type Span } from './times.ts';
import { ring } from './ring.ts';
import { Seam } from './seam.ts';
import { Words, type Said, type Seen } from './words3.ts';

/** When each sentence comes and when it goes. */
const SAYS: Readonly<Record<string, { comes: Span; goes: Span }>> = {
  hands1: { comes: [0.34, 0.48], goes: [0.9, 0.97] }, hands2: { comes: [1.03, 1.11], goes: [1.2, 1.26] }, hands3: { comes: [1.26, 1.36], goes: [1.43, 1.51] },
};
/** What is written on the first picture gives its place up: the line over it before it comes to the first row, and what stands in the middle to the sentences. */ const CLOSES = { '.say': [0.02, 0.13], '.grow': [0.14, 0.3] } as const satisfies Record<string, Span>;
/** So long a press has to last until the ground breathes, and so far its breaths are from one another, in milliseconds. */ const HOLDS = 340; const BREATH = 170; /** What ends the way back up. */ const STOPS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
/** Letters come one after the other: each needs this much of the whole. */ const EACH = 0.42;
const one = (u: number, at: number) => clamp((u * (1 + EACH) - at) / EACH);

/** The middle of what both arms leave free, under the land, in points of the picture. */ const ROOM = { wide: 1578, phone: 1684 } as const;

export type Parts = { page: HTMLElement; stage: HTMLElement; slides: HTMLElement; canvas: HTMLCanvasElement };
export class Tale {
  readonly stage: Stage3; readonly words: Words; private readonly seam: Seam; private readonly parts: Parts; private stopped = false; private readonly off: (() => void)[] = []; private readonly above: Above; private readonly last: Last; private opened: Hole[] = []; private closes: Record<string, number> = {}; private upperHoles: (size: Cells) => readonly Hole[] = () => [];
  /** `ends` is told when nothing can be painted any more: the card gives up, or what is painted does not come. */
  constructor(parts: Parts, ends: () => void) {
    this.parts = parts; const { page, stage, canvas } = parts; this.stage = new Stage3(canvas, stage, () => this.measures(), this.wants(), (shown) => this.hears(shown)); this.words = new Words(this.stage.card); this.seam = new Seam(this.stage.card); this.above = new Above(this.stage.card); this.last = new Last(this.stage, stage);
    const lost = () => { if (!this.stopped) ends(); }; const whole = () => this.stage.ready(); void whole().then(() => this.above.comes(whole)).then(() => { if (this.stopped) return; this.stage.go(); requestAnimationFrame(() => requestAnimationFrame(() => { if (this.stopped) return; const light = document.getAnimations().find((one) => one instanceof CSSAnimation && one.animationName === 'light-rises'); if (typeof light?.currentTime === 'number') this.stage.dawns = (performance.now() - light.currentTime) / 1000 + 0.2; page.dataset.painted = ''; wearsItself(true); })); return this.above.follows(whole); })
      // What does not come, or cannot be opened here, is told without moving.
      .catch((error: unknown) => { console.error(error); lost(); });
    this.stage.acts.push({ behind: true, paint: (shown, on) => this.says(shown, on) }, { behind: true, wears: (shown) => this.above.there(shown), paint: (shown, on) => this.above.paint(shown, on) }, { before: (shown) => this.last.steps(shown), paint: (shown) => this.last.paint(shown) });
    canvas.addEventListener('webglcontextlost', lost); this.off.push(() => canvas.removeEventListener('webglcontextlost', lost));
    const scroll = () => this.stage.to(this.at()); const move = (event: PointerEvent) => { const box = stage.getBoundingClientRect(); const at = { x: event.clientX - box.left, y: event.clientY - box.top }; const felt = event.pointerType === 'mouse' || event.pressure > 0; this.above.pointer = felt ? at : null; this.last.points(felt ? at : null); this.stage.points(at.x, at.y, felt); if (!event.buttons) this.lets(); else if (this.held) this.held = { ...this.held, ...at }; };
    const presses = (event: PointerEvent) => { const box = stage.getBoundingClientRect(); this.pressed = { x: event.clientX - box.left, y: event.clientY - box.top, at: performance.now() }; }; window.addEventListener('pointerdown', presses, { passive: true, capture: true }); this.off.push(() => window.removeEventListener('pointerdown', presses, { capture: true }));
    const press = (event: PointerEvent) => { if (event.target instanceof Element && event.target.closest('a, button, [role="slider"], [data-press]')) return; const box = stage.getBoundingClientRect(); const at = { x: event.clientX - box.left, y: event.clientY - box.top }; this.stage.pressed(at.x, at.y); this.lets(); if (event.pointerType === 'mouse' && event.button !== 0) return; this.held = { ...at, n: 0, timer: window.setTimeout(this.breathes, HOLDS) }; };
    const gone = () => { this.above.pointer = null; this.last.points(null); this.stage.points(0, 0, false); }; const lift = (event: PointerEvent) => { this.lets(); if (event.pointerType !== 'mouse') gone(); }; const out = (event: PointerEvent) => { if (!event.relatedTarget) gone(); };
    // A finger that moves the page is not heard as one that points, but it is there all the same.
    const finger = (event: TouchEvent) => { const [one] = event.touches; if (!one) return; const box = stage.getBoundingClientRect(); const at = { x: one.clientX - box.left, y: one.clientY - box.top }; this.above.pointer = at; this.last.points(at); this.stage.points(at.x, at.y, true); }; const lifted = (event: TouchEvent) => { if (!event.touches.length) { this.lets(); gone(); } };
    // Whoever goes by the keys comes to what they are at: the story goes there, and at once.
    const reached = ({ target }: FocusEvent) => { if (!(target instanceof Element) || !target.matches(':focus-visible')) return; const place = target.closest('.low') ? LONG : target.closest('.world') ? (TIMES.world[0] + TIMES.world[1]) / 2 : target.closest('.slides') ? 0 : null; if (place !== null && Math.abs(this.at() - place) > 0.2) window.scrollTo({ top: place * (stage.clientHeight || 1), behavior: 'instant' }); };
    const on = <K extends keyof WindowEventMap>(name: K, act: (event: WindowEventMap[K]) => void) => { window.addEventListener(name, act, { passive: true }); this.off.push(() => window.removeEventListener(name, act)); }; on('scroll', scroll); on('pointermove', move); on('pointerdown', press); on('pointerup', lift); on('pointercancel', lift); on('pointerout', out as (event: Event) => void as never); on('touchstart', finger); on('touchmove', finger); on('touchend', lifted); on('touchcancel', lifted); on('focusin', reached);
    const sized = new ResizeObserver(() => this.sized()); sized.observe(stage); const root = document.documentElement; const grid = () => ['--c', '--r', '--columns', '--rows'].map((name) => root.style.getPropertyValue(name)).join(); let was = grid(); const laid = new MutationObserver(() => { const now = grid(); if (now !== was) { was = now; this.sized(); } }); laid.observe(root, { attributes: true, attributeFilter: ['style'] }); this.off.push(() => { sized.disconnect(); laid.disconnect(); }); void document.fonts.ready.then(() => { if (!this.stopped) this.sized(); }); this.lies(); this.stage.to(this.at(), true);
  }
  /** The page as it was laid out when it came: on a phone that was while its bars were there, and so it stays when they go. */
  private laid(): Cells { const { stage } = this.parts; const had = floor.size(); return cells(stage.clientWidth, had?.phone && had.width === stage.clientWidth ? had.height : stage.clientHeight); }
  /** The screen of the story is as high as it can be, and has as many more cubes. */
  private measures(): Cells { const page = this.laid(); const height = this.parts.stage.clientHeight; return height - page.height < 1 ? page : { ...page, height, rows: Math.ceil(height / page.row - 0.05) }; }
  /** How far one has scrolled, in screens. */
  private at() { const { page, stage } = this.parts; const high = stage.clientHeight || 1; return clamp(-page.getBoundingClientRect().top / high, 0, LONG); }
  /** The picture of the first page is laid out by the browser, and what is painted lies exactly where it does. */
  private lies() { const hero = this.parts.slides.querySelector<HTMLElement>('.hero'); if (!hero) return; const place = { left: hero.offsetLeft, top: hero.offsetTop, unit: hero.offsetWidth / 4096 }; this.above.lies(place); this.page = this.laid(); const { size } = this.stage; const first = slid(size, place); this.stage.puts(place, first); this.reach = [place.top + REACH[0] * place.unit, place.top + REACH[1] * place.unit];
    // What is said of the hands stands in the middle of the ring that they close.
    this.parts.stage.style.setProperty('--said', String(Math.round((place.top + ROOM[size.phone ? 'phone' : 'wide'] * place.unit) / size.row) - first)); } /** From where to where his stones reach on the page. */ private reach: readonly [number, number] = [0, 0]; private page: Cells = cells(0, 0);
  private sized() { this.stage.sized(); this.lies(); this.words.read(this.parts.stage, this.stage.point); this.stage.to(this.at(), true); }
  reads() { this.words.read(this.parts.stage, this.stage.point); this.stage.go(); }
  bare(holes: (size: Cells) => readonly Hole[]) { this.upperHoles = holes; this.stage.asks(this.wants()); }
  /** Other colours: they come from the place on which one has just pressed. */
  dress(goes: boolean) { const { pressed } = this; this.stage.dress(goes && pressed && performance.now() - pressed.at < 900 ? pressed : null); this.last.dress(); } private pressed: { x: number; y: number; at: number } | null = null;
  /** At which column it is gone, as far as it has closed. */
  private gone(name: string, closes: number) { const { columns, phone } = this.page; const from = columns * (phone ? 0.1 : name === '.say' ? 0.24 : 0.32); return from + (columns - 2 * from) * closes; }
  /** The cubes under what is written on the first picture come back from the left on, as it goes. */
  private upper(size: Cells): readonly Hole[] {
    return Object.entries(this.closes).reduce<readonly Hole[]>((all, [name, closes]) => {
      const one = closes ? this.parts.slides.querySelector<HTMLElement>(name) : null; if (!one) return all; const { row } = this.page; const top = one.offsetTop / row - 3.5; const low = (one.offsetTop + one.offsetHeight) / row + 2.5; const from = this.gone(name, 0); const to = this.gone(name, 1); const gone = this.gone(name, closes);
      return all.flatMap(([c, r, w, h]): Hole[] => { if (r < top || r + h > low || c < from - 2 || c + w > to + 2) return [[c, r, w, h]]; const a = Math.max(c, Math.round(gone)); return a < c + w ? [[a, r, c + w - a, h]] : []; });
    }, this.upperHoles(size));
  }
  private wants() { return { upper: () => this.upper(this.page), lower: (size: Cells) => this.feet(size), standing: (size: Cells) => [...this.tops(size), ...this.opened], clear: (size: Cells) => this.tops(size) }; }
  /** What stands in the top row and in the lowest one takes its cubes from the ground, wherever that is just now. */
  private tops({ cell, row }: Cells): Hole[] {
    const own = this.parts.stage.getBoundingClientRect(); const near = (v: number) => Math.round(v * 20) / 20; const out: Hole[] = []; for (const item of this.parts.stage.querySelectorAll<HTMLElement>('[data-hole]')) { if (this.parts.slides.contains(item) || item.closest('.low, .tale')) continue; const at = item.getBoundingClientRect(); if (!at.width || !at.height || item.closest('[data-away]')) continue; const [a, b, c, d] = [(at.left - own.left) / cell, (at.top - own.top) / row, (at.right - own.left) / cell, (at.bottom - own.top) / row].map(near); out.push([Math.floor(a), Math.floor(b), Math.ceil(c) - Math.floor(a), Math.ceil(d) - Math.floor(b)]); } return out;
  }
  /** The last row lies on the lower ground, wherever that is just now. */
  private feet({ cell, row }: Cells): Hole[] { const low = this.parts.stage.querySelector<HTMLElement>('.low'); if (!low) return []; const top = Math.round(low.offsetTop / row); return [...low.querySelectorAll<HTMLElement>('[data-hole]')].map((item): Hole => { let [x, y] = [item.offsetLeft, item.offsetTop]; for (let up = item.offsetParent; up instanceof HTMLElement && up !== low; up = up.offsetParent) { x += up.offsetLeft; y += up.offsetTop; } return [Math.round(x / cell), top + Math.round(y / row), Math.round(item.offsetWidth / cell), Math.max(1, Math.round(item.offsetHeight / row))]; }); }
  stop() { this.stopped = true; wearsItself(false); this.lets(); window.cancelAnimationFrame(this.rewinds); delete this.parts.page.dataset.painted; this.off.forEach((off) => off()); this.last.stop(); this.stage.stop(); }
  /** Held down, the ground breathes under the hand: ring after ring goes out from it, and one large one when it is let go. */
  private held: { x: number; y: number; n: number; timer: number } | null = null;
  private readonly breathes = () => { const { held } = this; if (!held) return; this.stage.ring(held.x, held.y, held.n); held.n += 1; held.timer = window.setTimeout(this.breathes, held.n % 4 ? BREATH : BREATH * 2); };
  private lets() { const { held } = this; if (!held) return; window.clearTimeout(held.timer); this.held = null; if (held.n > 1) this.stage.pressed(held.x, held.y, Math.min(11, 5 + held.n * 0.4)); }
  /** The way back: the whole story goes by once more, from its end to its beginning. Whoever touches the page has it again at once. */
  up() {
    window.cancelAnimationFrame(this.rewinds); const from = window.scrollY; const began = performance.now(); const long = 900 + 420 * (from / (this.parts.stage.clientHeight || 1)); let set = from; if (this.stage.still || from < 2) { window.scrollTo(0, 0); return; }
    const stops = () => { window.cancelAnimationFrame(this.rewinds); for (const name of STOPS) window.removeEventListener(name, stops); }; for (const name of STOPS) window.addEventListener(name, stops, { passive: true });
    const step = (now: number) => { if (Math.abs(window.scrollY - set) > 3) { stops(); return; } const u = clamp((now - began) / long); set = Math.round(from * (1 - curve('io', u))); window.scrollTo({ top: set, behavior: 'instant' }); if (u < 1) this.rewinds = window.requestAnimationFrame(step); else stops(); }; this.rewinds = window.requestAnimationFrame(step);
  } private rewinds = 0;

  /** The cubes under a sentence, as many of them as have gone for it: from the left on, and they come back the same way. */
  private room(said: Said, comes: number, goes: number, { cell, row }: Cells): Hole | null {
    const from = Math.floor(said.left / cell - 0.45); const to = Math.ceil((said.left + said.wide) / cell + 0.45); const top = Math.floor(said.top / row + 0.12); const low = Math.ceil((said.top + said.high) / row - 0.12); const long = to - from; const a = from + Math.round(long * clamp(goes * 1.35 - 0.35)); const b = from + Math.round(long * clamp(comes * 1.5)); return b > a ? [a, top, b - a, low - top] : null;
  }
  private says(shown: Shown, on: Stage3) {
    const { words } = this; const { s, size } = shown; const fine = on.point; words.begin(!on.dark && !on.light); const opened: Hole[] = [];
    for (const [name, { comes, goes }] of Object.entries(SAYS)) {
      const a = piece(s, ...comes); const b = piece(s, ...goes); const said = words.said.get(name); if (!said || a <= 0 || b >= 1) continue; const hole = this.room(said, a, b, size); if (hole) opened.push(hole); const em = said.letters[0].h / fine; const rate = said.lines > 1 ? 0.82 : 1;
      words.put(name, fine, (letter): Seen => { const f = ((letter.left + letter.wide / 2) / said.wide) * rate + letter.line * 0.18; const u = curve('o', one(a, f)); const v = curve('i', one(b, f)); return { dx: 0, dy: em * 0.34 * (1 - u) - em * 0.3 * v, part: u * (1 - v) }; });
    }
    this.turnsOver(shown, on, opened); this.names(shown, on); words.paint(on.wide, on.colours.ink, on.colours.word, on.colours.stone2); const key = JSON.stringify(opened); if (key !== JSON.stringify(this.opened)) { this.opened = opened; on.asks(this.wants()); }
  }
  private passes: { key: string; at: Map<string, number[]> } = { key: '', at: new Map() };
  /** When the land, on its way to the left, leaves a place on the screen behind it: said as how much of its way it has gone. */
  private behind(x: number, size: Cells, edge: number): number { let [a, b] = [0, 1]; const [from, to] = TIMES.land; const long = to - from; const at = (u: number) => { const { x: middle, large } = courseOf(from + long * (0.13 + 0.74 * u), size); return middle + large * edge; }; if (at(0) < x) return 0; if (at(1) > x) return 1; for (let i = 0; i < 18; i += 1) { const m = (a + b) / 2; if (at(m) > x) a = m; else b = m; } return (a + b) / 2; }
  /** Behind the land one sentence becomes the other. The line between them is always covered by it: on its left the old one still stands, and on its right the letters of the new one come out from behind it, are drawn after it for a little, and come to rest one by one, the last of them when the land does. */
  private turnsOver({ s, size }: Shown, on: Stage3, opened: Hole[]) {
    const { words } = this; const fine = on.point; const old = words.said.get('land1'); const next = words.said.get('land2'); if (!old || !next || s < TIMES.leaves[0] + 0.3 || s > TIMES.empties[1]) return; const key = `${size.width} ${size.height} ${old.left} ${old.wide} ${next.left} ${next.wide}`;
    if (key !== this.passes.key) this.passes = { key, at: new Map([['land1', old.letters.map((letter) => this.behind(old.left + letter.left + letter.wide / 2, size, -0.5))], ['land2', next.letters.map((letter) => this.behind(next.left + letter.left, size, 0.5))]]) };
    const { u } = courseOf(s, size); const comes = piece(s, TIMES.leaves[1] - 0.16, TIMES.leaves[1] + 0.1); const goes = piece(s, TIMES.empties[0] - 0.02, TIMES.empties[0] + 0.16); const { cell } = size; const from1 = this.passes.at.get('land1') ?? []; const from2 = this.passes.at.get('land2') ?? [];
    if (comes > 0 && u < 1) { const hole = this.room(old, comes, 0, size); const line = this.reached(u, size); if (hole) { const right = Math.min(hole[0] + hole[2], Math.round(line / cell)); if (right > hole[0]) opened.push([hole[0], hole[1], right - hole[0], hole[3]]); } const em = old.letters[0].h / fine; words.put('land1', fine, (letter, i): Seen => { const f = (letter.left + letter.wide / 2) / old.wide; const v = curve('o', one(comes, f)); return { dx: 0, dy: em * 0.34 * (1 - v), part: u < (from1[i] ?? 1) ? v : 0 }; }); }
    if (u > 0 && goes < 1) {
      const line = this.reached(u, size); const hole = this.room(next, 1, 0, size); if (hole) { const left = Math.max(hole[0], Math.round(line / cell)); const right = hole[0] + hole[2] - Math.round(hole[2] * clamp(goes * 1.35)); if (right > left) opened.push([left, hole[1], right - left, hole[3]]); }
      // The rightmost is free first. Each needs longer the later it is, so that the last one rests when the land does.
      words.put('land2', fine, (letter, i): Seen => { const a = from2[i] ?? 0; const right = 1 - (letter.left + letter.wide / 2) / next.wide; const b = mix(Math.min(0.9, a + 0.3), 1, right); const v = clamp((u - a) / Math.max(0.06, b - a)); const rest = curve('o', v); const away = curve('i', one(goes, right * 0.9)); return { dx: -size.width * 0.085 * (1 - rest), dy: Math.sin(v * Math.PI) * -cell * (0.16 + 0.1 * ((i * 7) % 5)) * (1 - v), part: clamp(v * 5) * (1 - away) }; });
    }
  }
  /** Where the middle of the land is, as the line between the two sentences. */
  private reached(u: number, size: Cells) { const [from, to] = TIMES.land; return courseOf(from + (to - from) * (0.13 + 0.74 * u), size).x; }
  /** Once the world is closed the line on which both screens met goes out from it to both sides. Where it has been the letters of the name come up out of it, and stand on it: budlum on the left, xyz on the right, and the world is the point between them. */
  private names({ world, size }: Shown, on: Stage3) {
    const { words } = this; if (world.since <= 0) return; /** Held upright the page has no room beside the world: there the name stands over and under it. */ const over = size.phone || upright(size); const fine = on.point; const middle = size.width / 2; const across = world.across * size.cell; const stays = curve('s', clamp(world.stays * 1.25)); const reach = Math.min(curve('o', (world.since - 0.1) / 1.15), stays);
    if (over) {
      for (const name of ['budlum', 'xyz']) {
        const said = words.said.get(name); if (!said) continue; const em = Number.parseFloat(getComputedStyle(said.place).fontSize); const under = name === 'xyz'; const stands = ring(said.letters, em, across, under); const n = stands.length; const late = under ? 0.34 : 0.16;
        // They come out of the world, one by one, and go back into it.
        words.put(name, fine, (letter, i): Seen => { const u = Math.min(curve('o', (world.since - late - i * 0.055) / 0.62), clamp(stays * (n + 3) - i)); const { x, y, turn } = stands[i]; const k = 1 - (0.5 * em * (1 - u)) / Math.hypot(x, y); const up = letter.foot - letter.h / fine / 2; return { dx: middle + x * k + Math.sin(turn) * up - (said.left + letter.left + letter.wide / 2), dy: size.height / 2 + y * k - Math.cos(turn) * up - (letter.y + letter.h / 2) / fine, part: clamp(u), turn }; });
      }
      return;
    }
    this.seam.paint((size.height / 2) * fine, reach, 1, 0.5 * Math.max(0, 1 - world.since / 1.1) * Math.min(1, world.since * 8), on.colours.lit, on.wide, fine);
    for (const name of ['budlum', 'xyz']) {
      const said = words.said.get(name); if (!said) continue; const em = said.letters[0].h / fine; words.put(name, fine, (letter): Seen => {
        const x = said.left + letter.left + letter.wide / 2; const far = Math.abs(x - middle) / middle; const u = Math.min(curve('o', (world.since - 0.16 - Math.max(0, far - across / middle) * 1.1) / 0.62), clamp((reach - far) * 9 + (world.stays >= 1 ? 1 : 0)));
        // What is nearer to the world has more of its light.
        const lit = 1 - 0.26 * clamp((Math.abs(x - middle) - across) / (size.cell * 7)); return { dx: 0, dy: em * 0.3 * (1 - u), part: clamp(u) * lit };
      });
    }
  }
  private foot: HTMLElement | null = null;
  private hears(shown: Shown) {
    const { slides, stage, page } = this.parts; const { where, size, s } = shown; slides.style.transform = `translate3d(0, ${-(where.upper * size.row).toFixed(2)}px, 0)`; slides.style.visibility = where.upper * size.row > size.height * 1.62 ? 'hidden' : '';
    const low = (size.rows / 2 - where.below) * size.row; const foot = this.foot ??= stage.querySelector<HTMLElement>('.low'); if (foot) { foot.style.transform = low > 0 ? `translate3d(0, ${low.toFixed(2)}px, 0)` : ''; const far = low >= size.height; if (foot.hasAttribute('data-far') !== far) { foot.toggleAttribute('data-far', far); this.stage.asks(this.wants()); } }
    const up = where.upper * size.row; /** The first row makes way for the stones when they come there, and for the world. */ const head = size.row * (size.phone ? 4 : 3); const open = Boolean(stage.querySelector('.top.is-open')); const away = !open && ((this.reach[0] - up < head - 4 && this.reach[1] - up > size.row) || (s > TIMES.empties[0] + 0.04 && s < TIMES.opens[1] - 0.3)); if (away !== (stage.dataset.top === 'away')) { stage.dataset.top = away ? 'away' : ''; this.stage.asks(this.wants()); }
    const now = s < TIMES.leaves[0] ? 'hands' : s < TIMES.empties[0] ? 'land' : s < TIMES.opens[0] + 0.2 ? 'world' : 'heart'; if (page.dataset.now !== now) page.dataset.now = now;
    for (const [name, span] of Object.entries(CLOSES)) { const closes = Math.round(piece(s, span[0], span[1]) * 60) / 60; if (closes === (this.closes[name] ?? 0)) continue; this.closes[name] = closes; const one = slides.querySelector<HTMLElement>(name); if (one) { one.style.clipPath = closes ? `inset(-20% -10% -20% ${(this.gone(name, closes) * this.page.cell - one.offsetLeft).toFixed(1)}px)` : ''; one.style.visibility = closes >= 1 ? 'hidden' : ''; } this.stage.asks(this.wants()); }
  }
}
