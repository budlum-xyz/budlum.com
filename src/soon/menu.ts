/**
 * The only thing on the page beside the world: the sparkle in the corner. It
 * turns into a cross, and then the four stand to its left, after them those who
 * were made here and a plus for one more, above it is from where one sees, and
 * off its corner lie three cubes for the colours. Nothing
 * has a paper behind it: it only becomes a little darker there. A small sparkle
 * lies under whoever walks, and hops over when another one does. The signs, how
 * they are pressed, the cubes and the ring are those of the garden.
 */
import { hueAt, degreesOf, STEP, snap, type Look } from './look.ts';
import type { Says } from './panel.ts';
import { BLOOM, CUBE, HEART, PETALS, SIGNS, type SignName } from './shapes.ts';
import { OWN } from './state.ts';
import { VIEWS, type View } from './eyes.ts';

const NS = 'http://www.w3.org/2000/svg';
type Kids = (Node | string)[];
export function tag<K extends keyof HTMLElementTagNameMap>(name: K, more: Record<string, string>, ...kids: Kids): HTMLElementTagNameMap[K] { const made = document.createElement(name); for (const [key, value] of Object.entries(more)) made.setAttribute(key, value); made.append(...kids); return made; }
export function draw(name: string, more: Record<string, string>, ...kids: Kids): SVGElement { const made = document.createElementNS(NS, name); for (const [key, value] of Object.entries(more)) made.setAttribute(key, value); made.append(...kids); return made; }

/** What a pressed sign is lit with. Every sign refers to it. */
export function light(): SVGElement {
  const [c, s] = [Math.cos((62 * Math.PI) / 180) / 2, Math.sin((62 * Math.PI) / 180) / 2]; const cast = (from: string, dx: number, dy: number, wide: number, flood: string, out: string, cut: boolean) => [draw('feGaussianBlur', { in: 'SourceAlpha', stdDeviation: `${wide}` }), draw('feOffset', { dx: `${dx}`, dy: `${dy}`, result: `${from}1` }), ...(cut ? [draw('feComposite', { in: 'SourceAlpha', in2: `${from}1`, operator: 'out', result: `${from}2` })] : []), draw('feFlood', { class: flood }), draw('feComposite', { in2: cut ? `${from}2` : `${from}1`, operator: 'in', result: out })];
  const soft = (id: string, [ax, ay, a]: number[], [bx, by, b]: number[]) => draw('filter', { id, filterUnits: 'userSpaceOnUse', x: '-20', y: '-20', width: '140', height: '150', 'color-interpolation-filters': 'sRGB' }, ...cast('a', ax, ay, a, 'light-white', 'lit', true), ...cast('b', bx, by, b, 'light-deep', 'dim', true), ...cast('c', 0, 4, 4, 'light-shade', 'under', false), draw('feMerge', {}, ...['under', 'SourceGraphic', 'lit', 'dim'].map((one) => draw('feMergeNode', { in: one }))));
  return draw('svg', { class: 'light', width: '0', height: '0', 'aria-hidden': 'true' }, draw('defs', {}, draw('linearGradient', { id: 'light-body', x1: `${0.5 - c}`, y1: `${0.5 - s}`, x2: `${0.5 + c}`, y2: `${0.5 + s}` }, ...[1, 2, 3].map((i) => draw('stop', { offset: `${(i - 1) / 2}`, class: `light-${i}` }))), soft('light-soft', [3, 3.4, 3.5], [-3, -4, 4]), soft('light-fine', [1.6, 2, 2], [-1.8, -2.4, 2.5])));
}
/** A sign as it is at rest: its edges. */
export function sign(name: SignName, how = ''): SVGElement { const { body = [], line = [], full, rest, wide = 4 } = SIGNS[name] as { body?: readonly string[]; line?: readonly string[]; full?: string; rest?: string; wide?: number }; return draw('svg', { class: `sign ${how}`.trim(), viewBox: '0 0 100 100' }, ...body.map((d) => draw('path', { class: `sign-body${rest ? ' is-bare' : ''}`, d })), ...line.map((d) => draw('path', { class: 'sign-line', d, 'stroke-width': `${wide}` })), ...[rest, full].flatMap((d) => (d ? [draw('path', { class: 'sign-full', d, 'fill-rule': 'evenodd' })] : []))); }
/** A sign as it is at rest, and the same as it is pressed; one goes over into the other. */
export function duo(name: SignName, as: SignName = name): HTMLElement {
  const { body = [], line = [], full, wide = 4 } = SIGNS[as] as { body?: readonly string[]; line?: readonly string[]; full?: string; wide?: number };
  const on = draw('svg', { class: 'sign duo-on', viewBox: '0 0 100 100' }, ...line.map((d) => draw('path', { d, fill: 'none', stroke: 'url(#light-body)', 'stroke-width': `${wide * 1.9}`, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', filter: 'url(#light-fine)' })), ...body.map((d) => draw('path', { d, fill: 'url(#light-body)', filter: 'url(#light-soft)' })), ...(full ? [draw('path', { d: full, fill: 'url(#light-body)', 'fill-rule': 'evenodd', filter: 'url(#light-fine)' })] : [])); return tag('span', { class: `duo${as !== name ? ' is-turning' : ''}`, 'aria-hidden': 'true' }, sign(name, 'duo-rest'), on);
}
/** The petals one walks with, where there are no keys: the four of a cube, turned a little, and the heart of a flower between them. */
export function pad(): { pad: HTMLElement; knob: HTMLElement } {
  const outline = `M${HEART.map(([x, y], i) => `${i === 1 ? 'C' : ''}${x.toFixed(2)} ${(-y).toFixed(2)}`).join(' ')}Z`; const knob = tag('span', { class: 'pad-knob' }, draw('svg', { viewBox: '-100 -100 200 200' }, draw('path', { d: outline })));
  return { pad: tag('div', { class: 'pad', 'aria-hidden': 'true' }, draw('svg', { class: 'pad-petals', viewBox: `0 0 ${CUBE} ${CUBE}` }, draw('path', { d: PETALS })), knob), knob };
}

/** A soft body that turns into another: the sparkle in the corner and its cross. Neither is ever only an edge. */
function turns(name: SignName, as: SignName): HTMLElement {
  const body = (of: SignName, how: string) => draw('svg', { class: `sign ${how}`, viewBox: '0 0 100 100' }, ...((SIGNS[of] as { body?: readonly string[] }).body ?? []).map((d) => draw('path', { d, fill: 'url(#light-body)', filter: 'url(#light-soft)' }))); return tag('span', { class: 'turns', 'aria-hidden': 'true' }, body(name, 'turns-from'), body(as, 'turns-to'));
}

/** How high the sparkle is full after each of the four steps, as the design file has them: from above, in parts of its paper. */
const LEVELS = [100, 75, 50, 28.3, 0] as const;
/** While the world is on its way the sparkle fills, in four steps: an edge above, a soft body below. It stands where the large one stands in the sky, and is as large: that one takes its place. */
export function fills(): { waits: HTMLElement; fill: (step: 0 | 1 | 2 | 3 | 4) => void } {
  const [d] = SIGNS.sparkle.body; const [empty, full] = [draw('rect', { x: '-20', y: '-140', width: '140', height: '140' }), draw('rect', { x: '-20', y: '0', width: '140', height: '140' })]; const lines = [draw('clipPath', { id: 'fills-empty' }, empty), draw('clipPath', { id: 'fills-full' }, full)];
  const waits = tag('div', { class: 'fills', 'aria-hidden': 'true' }, draw('svg', { viewBox: '0 0 100 100' }, draw('defs', {}, ...lines), draw('g', { 'clip-path': 'url(#fills-empty)' }, draw('path', { class: 'fills-edge', d })), draw('g', { 'clip-path': 'url(#fills-full)' }, draw('path', { d, fill: 'url(#light-body)', filter: 'url(#light-soft)' })))); const fill = (step: 0 | 1 | 2 | 3 | 4) => { for (const one of [empty, full]) one.style.transform = `translateY(${LEVELS[step]}px)`; waits.dataset.step = `${step}`; }; fill(0); return { waits, fill };
}

/** The brand's ring, with a flower where its colour is taken from. Whoever turns it gets the hue they turned it to. */
export function circle(label: string, hue: () => number, asked: (hue: number) => void): HTMLElement {
  const bloom = draw('svg', { class: 'bloom', viewBox: '-3 -3 106 106' }, ...BLOOM.map((d) => draw('path', { d }))); const ring = tag('div', { class: 'ring', role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': `${360 - STEP}` }, tag('span', { class: 'ring-colours' }), tag('span', { class: 'ring-way' }, bloom)); ring.hidden = true; /** Which pointer has it. A release that is heard nowhere, over a menu of the browser, is seen by its buttons. */ let held: number | null = null;
  const take = (event: PointerEvent, first = false) => { const box = ring.getBoundingClientRect(); const next = hueAt((Math.atan2(event.clientX - box.left - box.width / 2, box.top + box.height / 2 - event.clientY) * 180) / Math.PI); if (first || next !== hue()) asked(next); };
  ring.addEventListener('pointerdown', (event) => { if (event.button !== 0) return; held = event.pointerId; ring.setPointerCapture(event.pointerId); take(event, true); }); ring.addEventListener('pointermove', (event) => { if (held !== event.pointerId) return; if (event.buttons & 1) take(event); else held = null; }); for (const over of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) ring.addEventListener(over, (event) => { if (held === event.pointerId) held = null; });
  ring.addEventListener('keydown', (event) => { const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? STEP : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -STEP : 0; if (step) { event.preventDefault(); asked(snap(hue() + step)); } }); return ring;
}
/** Where on it that hue is. */
export function turned(ring: HTMLElement, hue: number) { ring.setAttribute('aria-valuenow', `${hue}`); ring.style.setProperty('--turn', `${degreesOf(hue)}deg`); }

export type Whom = { key: string; label: string };
/** One of those this user made: their number, and the name they have. */
export type Mine = { readonly i: number; readonly name: string };
export type Asked = { who: (index: number) => void; /** One more is to be made. What comes back is said beside the plus: where to connect first. */ makes: () => Says; view: (view: View) => void; floor: () => void; sky: () => void; hue: (hue: number) => void; open: (open: boolean) => void };
const SEES: Record<View, { sign: SignName; label: string }> = { eyes: { sign: 'eye', label: 'See with their own eyes' }, behind: { sign: 'person', label: 'See them from behind' }, front: { sign: 'camera', label: 'See them from the front' } };
export class Menu {
  private readonly words: (word: string) => string; readonly root: HTMLElement; private readonly button: HTMLButtonElement; /** Everybody in the row, by their number. */ readonly people = new Map<number, HTMLButtonElement>(); private readonly row: HTMLElement; private readonly plus: HTMLButtonElement; private readonly says: HTMLElement; private readonly press: (more: Record<string, string>, act: () => void, ...kids: Kids) => HTMLButtonElement; private who = 0; private readonly views: Record<View, HTMLButtonElement>; private readonly cubes: Record<'floor' | 'sky' | 'ring', HTMLButtonElement>; private readonly ring: HTMLElement; private readonly mark: HTMLElement; private readonly groups: HTMLElement[]; open = false; /** What the button does while it is the way out of something else. */ private out: (() => void) | null = null; private ringed = false; private hue = 0; private readonly asked: Asked;
  constructor(people: readonly Whom[], asked: Asked, words: (word: string) => string = (word) => word, signal?: AbortSignal) {
    this.asked = asked; this.words = words; const press = this.press = (more: Record<string, string>, act: () => void, ...kids: Kids) => { const one = tag('button', { type: 'button', ...more }, ...kids); one.addEventListener('click', (event) => { act(); if (event.detail > 0) one.blur(); }); return one; };
    this.button = press({ class: 'open', 'aria-label': words('Choose'), 'aria-expanded': 'false', 'aria-controls': 'choices' }, () => (this.out ? this.out() : this.show(!this.open)), turns('sparkle', 'cross'));
    people.forEach(({ key, label }, i) => this.people.set(i, press({ class: 'person', 'data-who': key, 'aria-label': words(label), title: words(label), 'aria-pressed': 'false' }, () => asked.who(i))));
    /* Two bars, and a round ground behind them. */ this.plus = press({ class: 'person plus', 'aria-label': words('Make your own character'), title: words('Make your own character') }, () => this.say(asked.makes()), tag('span', { class: 'plus-ground', 'aria-hidden': 'true' }, tag('i', {}), tag('i', {}))); this.says = tag('div', { class: 'plus-says', role: 'status' });
    this.views = Object.fromEntries(VIEWS.map((view) => [view, press({ class: 'view', 'data-view': view, 'aria-label': words(SEES[view].label), title: words(SEES[view].label), 'aria-pressed': 'false' }, () => asked.view(view), duo(SEES[view].sign))])) as Record<View, HTMLButtonElement>;
    const cube = (of: string, label: string, act: () => void, ...kids: Kids) => press({ class: 'cube', 'data-of': of, 'aria-label': words(label), title: words(label) }, act, ...kids);
    this.cubes = { floor: cube('floor', 'Another floor', () => asked.floor(), draw('svg', { viewBox: `0 0 ${CUBE} ${CUBE}`, 'aria-hidden': 'true' }, draw('path', { d: PETALS }))), sky: cube('sky', 'Another sky', () => asked.sky(), draw('svg', { viewBox: '-60 -60 220 220', 'aria-hidden': 'true' }, draw('path', { d: SIGNS.sparkle.body[0] }))), ring: cube('ring', 'The ring of colours', () => this.circle(!this.ringed)) }; this.cubes.ring.setAttribute('aria-expanded', 'false');
    this.ring = circle(words('Colour of the world'), () => this.hue, (hue) => asked.hue(hue)); this.mark = tag('span', { class: 'mark', 'aria-hidden': 'true' }, tag('span', { class: 'mark-hop' }, draw('svg', { viewBox: '0 0 100 100' }, draw('path', { d: SIGNS.sparkle.body[0] })))); const group = (name: string, label: string, ...kids: Kids) => tag('div', { class: name, role: 'group', 'aria-label': words(label) }, ...kids);
    this.row = group('people', 'Who walks', ...this.people.values(), this.plus, this.says, this.mark); this.groups = [this.row, group('views', 'From where you see', ...VIEWS.map((view) => this.views[view]).reverse()), group('colours', 'Colours', tag('span', { class: 'cubes' }, this.cubes.floor, this.cubes.sky, this.cubes.ring), this.ring)];
    const choices = tag('div', { id: 'choices', class: 'choices' }, ...this.groups); choices.inert = true; this.root = tag('div', { class: 'menu' }, this.button, choices); addEventListener('keydown', (event) => { if (event.key === 'Escape' && this.open && !event.defaultPrevented) { event.preventDefault(); /* And nothing else closes with it. */ this.show(false); if (choices.contains((choices.getRootNode() as Document | ShadowRoot).activeElement)) this.button.focus(); } }, { signal, capture: true }); addEventListener('resize', () => this.marks(), { signal });
  }
  /** Everything of it that can be seen now. */
  signs(): Element[] { return this.open ? [this.button, ...this.people.values(), this.plus, ...Object.values(this.views), ...Object.values(this.cubes), ...(this.ringed ? [this.ring] : [])] : [this.button]; }
  private circle(open: boolean) { this.ringed = open; this.ring.hidden = !open; this.cubes.ring.setAttribute('aria-expanded', `${open}`); }
  show(open: boolean) { if (open === this.open) return; this.open = open; this.root.classList.toggle('is-open', open); this.button.setAttribute('aria-expanded', `${open}`); this.button.setAttribute('aria-label', this.words(open ? 'Close' : 'Choose')); (this.root.lastElementChild as HTMLElement).inert = !open; if (!open) { this.circle(false); this.say(null); } this.asked.open(open); }
  /** Something else is there instead of it, and the same cross ends that. Nothing when it is over. */
  leads(out: (() => void) | null) { if (out) this.show(false); this.out = out; this.button.setAttribute('aria-expanded', `${out !== null}`); this.button.setAttribute('aria-label', this.words(out ? 'Close' : 'Choose')); }
  /** Whoever works with the keys goes on at the button. */
  focus() { this.button.focus(); }
  /** Those this user made stand after the four, in the order they made them. */
  mine(all: readonly Mine[]) {
    for (const [i, one] of this.people) if (i >= OWN && !all.some((mine) => mine.i === i)) { one.remove(); this.people.delete(i); } for (const { i, name } of all) { const label = name || this.words('Your own character'); const had = this.people.get(i) ?? this.press({ class: 'person is-own', 'data-who': `${i}`, 'aria-pressed': 'false' }, () => this.asked.who(i)); had.setAttribute('aria-label', label); had.title = label; this.people.delete(i); this.people.set(i, had); this.plus.before(had); } this.marks();
  }
  /** A word beside the plus, or a way to go. */
  private say(says: Says) { const way = says && (says.href ? tag('a', { href: says.href, class: 'plus-goes' }, says.text) : tag('p', {}, says.text)); this.says.replaceChildren(...(way ? [way] : [])); }
  /** The small sparkle lies under whoever walks, wherever in the row they stand. */
  private marks() { const [first, one] = [this.people.get(0), this.people.get(this.who) ?? this.people.get(0)]; if (!first || !one) return; this.mark.style.translate = `${one.offsetLeft - first.offsetLeft}px ${one.offsetTop - first.offsetTop}px`; /* What stands over the row stands over all of it. */ this.root.style.setProperty('--rows', `${1 + Math.round((first.offsetTop - this.plus.offsetTop) / (first.offsetHeight || 1))}`); }
  /** What is chosen now. */
  tell(who: number, view: View, look: Look) {
    for (const [i, one] of this.people) one.setAttribute('aria-pressed', `${i === who}`); this.who = who; this.marks(); if (this.mark.dataset.at !== `${who}`) { const hop = this.mark.firstElementChild as HTMLElement; hop.style.animation = 'none'; if (this.mark.dataset.at) { void hop.offsetWidth; hop.style.animation = ''; } this.mark.dataset.at = `${who}`; } for (const one of VIEWS) this.views[one].setAttribute('aria-pressed', `${one === view}`); this.cubes.floor.dataset.now = look.floor; this.cubes.sky.dataset.now = look.sky; this.hue = look.hue;
    turned(this.ring, look.hue);
  }
  /** Everything that stands over the world, to be written with what can be seen there. */
  get over(): HTMLElement[] { return [this.button, ...VIEWS.map((view) => this.views[view]), this.cubes.floor.parentElement as HTMLElement, this.mark, this.plus, this.says]; }
}
