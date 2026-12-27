/**
 * The only thing on the page beside the world: a sparkle in the corner. It
 * turns into a cross, and then the four stand to its left, above it is from
 * where one sees, and off its corner lie three cubes for the colours. Nothing
 * has a paper behind it. The signs, how they are pressed, the cubes and the
 * ring are those of the garden.
 */
import { hueAt, degreesOf, STEP, snap, type Look } from './look.ts';
import { BLOOM, CUBE, HEART, PETALS, SIGNS, THOUGHT, type SignName } from './shapes.ts';
import { VIEWS, type View } from './eyes.ts';

const NS = 'http://www.w3.org/2000/svg';
type Kids = (Node | string)[];
function tag<K extends keyof HTMLElementTagNameMap>(name: K, more: Record<string, string>, ...kids: Kids): HTMLElementTagNameMap[K] { const made = document.createElement(name); for (const [key, value] of Object.entries(more)) made.setAttribute(key, value); made.append(...kids); return made; }
function draw(name: string, more: Record<string, string>, ...kids: Kids): SVGElement { const made = document.createElementNS(NS, name); for (const [key, value] of Object.entries(more)) made.setAttribute(key, value); made.append(...kids); return made; }

/** What a pressed sign is lit with. Every sign refers to it. */
export function light(): SVGElement {
  const [c, s] = [Math.cos((62 * Math.PI) / 180) / 2, Math.sin((62 * Math.PI) / 180) / 2]; const cast = (from: string, dx: number, dy: number, wide: number, flood: string, out: string, cut: boolean) => [draw('feGaussianBlur', { in: 'SourceAlpha', stdDeviation: `${wide}` }), draw('feOffset', { dx: `${dx}`, dy: `${dy}`, result: `${from}1` }), ...(cut ? [draw('feComposite', { in: 'SourceAlpha', in2: `${from}1`, operator: 'out', result: `${from}2` })] : []), draw('feFlood', { class: flood }), draw('feComposite', { in2: cut ? `${from}2` : `${from}1`, operator: 'in', result: out })];
  const soft = (id: string, [ax, ay, a]: number[], [bx, by, b]: number[]) => draw('filter', { id, filterUnits: 'userSpaceOnUse', x: '-20', y: '-20', width: '140', height: '150', 'color-interpolation-filters': 'sRGB' }, ...cast('a', ax, ay, a, 'light-white', 'lit', true), ...cast('b', bx, by, b, 'light-deep', 'dim', true), ...cast('c', 0, 4, 4, 'light-shade', 'under', false), draw('feMerge', {}, ...['under', 'SourceGraphic', 'lit', 'dim'].map((one) => draw('feMergeNode', { in: one }))));
  return draw('svg', { class: 'light', width: '0', height: '0', 'aria-hidden': 'true' }, draw('defs', {}, draw('linearGradient', { id: 'light-body', x1: `${0.5 - c}`, y1: `${0.5 - s}`, x2: `${0.5 + c}`, y2: `${0.5 + s}` }, ...[1, 2, 3].map((i) => draw('stop', { offset: `${(i - 1) / 2}`, class: `light-${i}` }))), soft('light-soft', [3, 3.4, 3.5], [-3, -4, 4]), soft('light-fine', [1.6, 2, 2], [-1.8, -2.4, 2.5])));
}
/** A sign as it is at rest, and the same as it is pressed; one goes over into the other. */
function duo(name: SignName, as: SignName = name): HTMLElement {
  const parts = (one: SignName) => SIGNS[one] as { body?: readonly string[]; full?: string; rest?: string }; const [a, b] = [parts(name), parts(as)];
  const rest = draw('svg', { class: 'sign duo-rest', viewBox: '0 0 100 100' }, ...(a.body ?? []).map((d) => draw('path', { class: `sign-body${a.rest ? ' is-bare' : ''}`, d })), ...[a.rest, a.full].flatMap((d) => (d ? [draw('path', { class: 'sign-full', d, 'fill-rule': 'evenodd' })] : [])));
  const on = draw('svg', { class: 'sign duo-on', viewBox: '0 0 100 100' }, ...(b.body ?? []).map((d) => draw('path', { d, fill: 'url(#light-body)', filter: 'url(#light-soft)' })), ...(b.full ? [draw('path', { d: b.full, fill: 'url(#light-body)', 'fill-rule': 'evenodd', filter: 'url(#light-fine)' })] : [])); return tag('span', { class: `duo${as !== name ? ' is-turning' : ''}`, 'aria-hidden': 'true' }, rest, on);
}
/** The petals one walks with, where there are no keys: the four of a cube, turned a little, and the heart of a flower between them. */
export function pad(): { pad: HTMLElement; knob: HTMLElement } {
  const outline = `M${HEART.map(([x, y], i) => `${i === 1 ? 'C' : ''}${x.toFixed(2)} ${(-y).toFixed(2)}`).join(' ')}Z`; const knob = tag('span', { class: 'pad-knob' }, draw('svg', { viewBox: '-100 -100 200 200' }, draw('path', { d: outline })));
  return { pad: tag('div', { class: 'pad', 'aria-hidden': 'true' }, draw('svg', { class: 'pad-petals', viewBox: `0 0 ${CUBE} ${CUBE}` }, draw('path', { d: PETALS })), knob), knob };
}

/** Bud thinks, as he does in the garden while something is on its way. Who does not wait never sees him. */
export function thinks(): { waits: HTMLElement; think: () => void } {
  const petals = [0, 1, 2, 3].map(() => draw('path', { d: THOUGHT })); const bud = draw('g', { class: 'bud' }, ...petals.map((petal, i) => draw('g', { transform: `rotate(${i * 90} 92 92)` }, petal)));
  const over = (one: Element, long: number, of: string, ...steps: [at: number, to: string, bend?: string][]) => { one.animate(steps.map(([at, to, easing = 'linear']) => ({ [of]: to, offset: at / long, easing })), { duration: long * 1000, iterations: Infinity }); };
  // The petals open one after another, he turns a quarter, and they close again.
  const think = () => { const [turn, open, close] = ['cubic-bezier(.32, .72, 0, 1)', 'cubic-bezier(.34, 1.45, .5, 1)', 'cubic-bezier(.65, 0, .35, 1)']; over(bud, 3.6, 'transform', [0, 'rotate(0deg)'], [0.72, 'rotate(0deg)', turn], [1.32, 'rotate(90deg)'], [2.52, 'rotate(90deg)', turn], [3.12, 'rotate(180deg)'], [3.6, 'rotate(180deg)']); petals.forEach((petal, i) => { const [a, z] = [0.14 * i, 1.1 + 0.1 * i]; over(petal, 1.8, 'transform', [0, 'scale(.34)'], [a, 'scale(.34)', open], [a + 0.42, 'scale(1)'], [z, 'scale(1)', close], [z + 0.32, 'scale(.34)'], [1.8, 'scale(.34)']); over(petal, 1.8, 'opacity', [0, '.3'], [a, '.3'], [a + 0.2, '1'], [z + 0.1, '1'], [z + 0.32, '.3'], [1.8, '.3']); }); };
  return { waits: tag('div', { class: 'thinks', 'aria-hidden': 'true' }, draw('svg', { viewBox: '0 0 184 184' }, bud)), think };
}

export type Whom = { key: string; label: string };
export type Asked = { who: (index: number) => void; view: (view: View) => void; floor: () => void; sky: () => void; hue: (hue: number) => void; open: (open: boolean) => void };
const SEES: Record<View, { sign: SignName; label: string }> = { eyes: { sign: 'eye', label: 'See with their own eyes' }, behind: { sign: 'person', label: 'See them from behind' }, front: { sign: 'camera', label: 'See them from the front' } };
export class Menu {
  readonly root: HTMLElement; private readonly button: HTMLButtonElement; readonly people: HTMLButtonElement[]; private readonly views: Record<View, HTMLButtonElement>; private readonly cubes: Record<'floor' | 'sky' | 'ring', HTMLButtonElement>; private readonly ring: HTMLElement; private readonly groups: HTMLElement[]; open = false; private ringed = false; private hue = 0; private readonly asked: Asked;
  constructor(people: readonly Whom[], asked: Asked) {
    this.asked = asked; const press = (more: Record<string, string>, act: () => void, ...kids: Kids) => { const one = tag('button', { type: 'button', ...more }, ...kids); one.addEventListener('click', (event) => { act(); if (event.detail > 0) one.blur(); }); return one; };
    this.button = press({ class: 'open', 'aria-label': 'Choose', 'aria-expanded': 'false', 'aria-controls': 'choices' }, () => this.show(!this.open), duo('sparkle', 'cross'));
    this.people = people.map(({ key, label }, i) => press({ class: 'person', 'data-who': key, 'aria-label': label, title: label, 'aria-pressed': 'false' }, () => asked.who(i)));
    this.views = Object.fromEntries(VIEWS.map((view) => [view, press({ class: 'view', 'data-view': view, 'aria-label': SEES[view].label, title: SEES[view].label, 'aria-pressed': 'false' }, () => asked.view(view), duo(SEES[view].sign))])) as Record<View, HTMLButtonElement>;
    const cube = (of: string, label: string, act: () => void, ...kids: Kids) => press({ class: 'cube', 'data-of': of, 'aria-label': label, title: label }, act, ...kids);
    this.cubes = { floor: cube('floor', 'Another floor', () => asked.floor(), draw('svg', { viewBox: `0 0 ${CUBE} ${CUBE}`, 'aria-hidden': 'true' }, draw('path', { d: PETALS }))), sky: cube('sky', 'Another sky', () => asked.sky(), draw('svg', { viewBox: '-60 -60 220 220', 'aria-hidden': 'true' }, draw('path', { d: SIGNS.sparkle.body[0] }))), ring: cube('ring', 'The ring of colours', () => this.circle(!this.ringed)) }; this.cubes.ring.setAttribute('aria-expanded', 'false');
    this.ring = this.makeRing(); const group = (name: string, label: string, ...kids: Kids) => tag('div', { class: name, role: 'group', 'aria-label': label }, ...kids);
    this.groups = [group('people', 'Who walks', ...this.people), group('views', 'From where you see', ...VIEWS.map((view) => this.views[view]).reverse()), group('colours', 'Colours', tag('span', { class: 'cubes' }, this.cubes.floor, this.cubes.sky, this.cubes.ring), this.ring)];
    const choices = tag('div', { id: 'choices', class: 'choices' }, ...this.groups); choices.inert = true; this.root = tag('div', { class: 'menu' }, this.button, choices); addEventListener('keydown', (event) => { if (event.key === 'Escape' && this.open) { this.show(false); if (choices.contains(document.activeElement)) this.button.focus(); } });
  }
  private makeRing(): HTMLElement {
    const bloom = draw('svg', { class: 'bloom', viewBox: '-3 -3 106 106' }, ...BLOOM.map((d) => draw('path', { d }))); const ring = tag('div', { class: 'ring', role: 'slider', tabindex: '0', 'aria-label': 'Colour of the world', 'aria-valuemin': '0', 'aria-valuemax': `${360 - STEP}` }, tag('span', { class: 'ring-colours' }), tag('span', { class: 'ring-way' }, bloom)); ring.hidden = true; let held = false;
    const take = (event: PointerEvent) => { const box = ring.getBoundingClientRect(); const next = hueAt((Math.atan2(event.clientX - box.left - box.width / 2, box.top + box.height / 2 - event.clientY) * 180) / Math.PI); if (next !== this.hue) this.asked.hue(next); };
    ring.addEventListener('pointerdown', (event) => { held = true; ring.setPointerCapture(event.pointerId); take(event); }); ring.addEventListener('pointermove', (event) => { if (held) take(event); }); for (const over of ['pointerup', 'pointercancel'] as const) ring.addEventListener(over, () => { held = false; });
    ring.addEventListener('keydown', (event) => { const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? STEP : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -STEP : 0; if (step) { event.preventDefault(); this.asked.hue(snap(this.hue + step)); } }); return ring;
  }
  /** Everything of it that can be seen now. */
  signs(): Element[] { return this.open ? [this.button, ...this.people, ...Object.values(this.views), ...Object.values(this.cubes), ...(this.ringed ? [this.ring] : [])] : [this.button]; }
  private circle(open: boolean) { this.ringed = open; this.ring.hidden = !open; this.cubes.ring.setAttribute('aria-expanded', `${open}`); }
  show(open: boolean) { if (open === this.open) return; this.open = open; this.root.classList.toggle('is-open', open); this.button.setAttribute('aria-expanded', `${open}`); this.button.setAttribute('aria-label', open ? 'Close' : 'Choose'); (this.root.lastElementChild as HTMLElement).inert = !open; if (!open) this.circle(false); this.asked.open(open); }
  /** What is chosen now. */
  tell(who: number, view: View, look: Look) {
    this.people.forEach((one, i) => one.setAttribute('aria-pressed', `${i === who}`)); for (const one of VIEWS) this.views[one].setAttribute('aria-pressed', `${one === view}`); this.cubes.floor.dataset.now = look.floor; this.cubes.sky.dataset.now = look.sky; this.hue = look.hue;
    const { ring } = this; ring.setAttribute('aria-valuenow', `${look.hue}`); ring.style.setProperty('--turn', `${degreesOf(look.hue)}deg`);
  }
  /** Everything that stands over the world, to be written with what can be seen there. */
  get over(): HTMLElement[] { return [this.button, ...VIEWS.map((view) => this.views[view]), this.cubes.floor.parentElement as HTMLElement]; }
}
