/**
 * What one has to know of the game and does not see in the world: the life of
 * this user, ten cubes below in the middle, each with its four petals, so that
 * a petal goes dark for every quarter; everybody's in numbers above on the
 * left, beside their names; while something holds this user, how often they
 * have pulled at it; and round whoever they look at the four petals of a cube,
 * which close the more the longer they do. Whoever has no keys has buttons. The
 * cubes, the petals and the signs are the brand's.
 */
import { duo } from './menu.ts';
import { SIGNS } from './shapes.ts';

const NS = 'http://www.w3.org/2000/svg';
function draw(name: string, more: Record<string, string>, ...kids: Node[]): SVGElement { const made = document.createElementNS(NS, name); for (const [key, value] of Object.entries(more)) made.setAttribute(key, value); made.append(...kids); return made; }
/** One of the four petals of a cube, on a paper of 184. */
const PETAL = 'M92 92L92 88C96.42 88 100 84.42 100 80C100 35.82 135.82 0 180 0L184 0L184 4C184 48.18 148.18 84 104 84C99.58 84 96 87.58 96 92Z';
/** A cube whose petals go out one after another: from above on the left, and round. */
function cube(): { all: SVGElement; petals: SVGElement[] } { const petals = [270, 0, 90, 180].map((turn) => draw('g', { transform: `rotate(${turn} 92 92)`, class: 'life-petal' }, draw('path', { class: 'life-paper', d: 'M92 0H184V92H92Z' }), draw('path', { class: 'life-leaf', d: PETAL }))); return { all: draw('svg', { viewBox: '-4 -4 192 192', class: 'life-cube' }, ...petals, draw('rect', { class: 'life-edge', x: '0', y: '0', width: '184', height: '184' })), petals }; }
/** A mouse of six cubes, as it lies on the floor: the button that is meant, the right one, is in flower. */
function mouse(): SVGElement { return draw('svg', { viewBox: '-8 -8 384 568', class: 'mouse' }, ...[270, 0, 90, 180].map((turn) => draw('path', { d: PETAL, transform: `translate(184 0) rotate(${turn} 92 92)`, class: 'mouse-petal' })), draw('path', { d: 'M0 0H184V184H0ZM184 0H368V184H184ZM0 184H368V552H0Z', class: 'mouse-edge' })); }
/** Round whom, in points of the screen: their middle, how high they are, and how much. */
export type Focus = { x: number; y: number; high: number; much: number };
export type Line = { id: string; name: string; /** Nothing where they do not play, and nothing at all where the line is nobody. */ life: number | null | undefined; own: boolean };
export class Hud {
  readonly root: HTMLElement; private readonly bar: HTMLElement; private readonly cubes: { all: SVGElement; petals: SVGElement[] }[]; private readonly list: HTMLElement; private readonly tugs: HTMLElement; private life = -1; private said = ''; private tried = ''; /** The keys of whoever has none: the cards, to roll, and to speak with whoever is beside them. */ readonly key: HTMLButtonElement; readonly roll: HTMLButtonElement; readonly talk: HTMLButtonElement; private readonly round: SVGElement; private much = 0; private readonly count: (n: number) => string;
  constructor(touch: boolean, words: (word: string) => string, count: (n: number) => string) {
    this.count = count; this.cubes = Array.from({ length: 10 }, cube); this.bar = document.createElement('div'); this.bar.className = 'life'; this.bar.setAttribute('role', 'meter'); this.bar.setAttribute('aria-label', words('Life')); this.bar.setAttribute('aria-valuemin', '0'); this.bar.setAttribute('aria-valuemax', '10'); this.bar.append(...this.cubes.map((one) => one.all));
    this.list = document.createElement('ul'); this.list.className = 'lives'; this.list.hidden = true; this.tugs = document.createElement('div'); this.tugs.className = 'tugs'; this.tugs.hidden = true; const e = document.createElement('b'); if (touch) e.textContent = words('TAP'); else e.append(mouse()); this.tugs.append(e, ...Array.from({ length: 5 }, () => draw('svg', { viewBox: '0 0 100 100' }, draw('path', { d: SIGNS.sparkle.body[0] }))));
    const press = (name: string, says: string, sign: Element) => { const made = document.createElement('button'); made.type = 'button'; made.className = `duel-key ${name}`; made.setAttribute('aria-label', words(says)); made.append(sign); return made; }; this.key = press('card-key', 'Hold a card', cube().all); this.roll = press('roll-key', 'Roll', duo('book')); this.talk = press('talk-key', 'Speak with whoever is beside you', duo('word')); this.talk.hidden = true;
    this.round = draw('svg', { class: 'focus', viewBox: '-100 -100 200 200' }, ...[270, 0, 90, 180].map((turn) => draw('g', { transform: `rotate(${turn})` }, draw('g', { class: 'focus-petal' }, draw('path', { d: PETAL, transform: 'translate(-92 -92)' }))))); this.root = document.createElement('div'); this.root.className = 'duel'; this.root.append(this.round, this.list, this.tugs, this.bar, ...(touch ? [this.key, this.roll, this.talk] : []));
  }
  /** The book on its button rolls once. */
  rolls() { this.roll.firstElementChild?.animate([{ rotate: '32deg' }, { rotate: '392deg' }], { duration: 440, easing: 'cubic-bezier(.32, .72, 0, 1)' }); }
  /** Somebody is beside them, or nobody is. */
  beside(on: boolean) { if (this.talk.hidden === on) this.talk.hidden = !on; }
  /** The petals round whom they look at. */
  looks(at: Focus | null, on: string) {
    const much = at?.much ?? 0; if (!at || much < 0.05) { if (this.much) { this.much = 0; this.round.style.opacity = '0'; } return; } this.much = much; const { round } = this; if (round.dataset.on !== on) round.dataset.on = on; const k = 1 - (1 - much) ** 2; const size = Math.max(9, Math.min(30, at.high * 0.17)); const out = Math.max(at.high * 0.5, 16) * (1.5 - 0.7 * k);
    round.style.opacity = `${Math.min(1, much * 3).toFixed(2)}`; round.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) rotate(${(90 * (1 - k)).toFixed(1)}deg)`; round.style.setProperty('--out', `${out.toFixed(1)}px`); round.style.setProperty('--size', `${(size / 92).toFixed(3)}`); round.style.setProperty('--full', k.toFixed(2)); round.classList.toggle('is-full', much >= 1);
  }
  show(life: number, tries: number | null, lines: readonly Line[]) {
    if (life !== this.life) { const less = this.life > life; this.life = life; this.cubes.forEach(({ all, petals }, i) => { const left = Math.max(0, Math.min(4, life - i * 4)); petals.forEach((one, k) => one.classList.toggle('is-gone', k >= left)); all.classList.toggle('is-hit', less && left < 4 && life >= i * 4 - 4); }); this.bar.setAttribute('aria-valuenow', `${life / 4}`); this.bar.setAttribute('aria-valuetext', this.count(life / 4)); if (less) { this.bar.classList.remove('is-shaken'); void this.bar.offsetWidth; this.bar.classList.add('is-shaken'); } }
    const tried = `${tries}`; if (tried !== this.tried) { this.tried = tried; this.tugs.hidden = tries === null; [...this.tugs.querySelectorAll('svg')].forEach((one, i) => one.classList.toggle('is-done', i < (tries ?? 0))); this.key.classList.toggle('is-wanted', tries !== null); }
    const said = lines.length > 1 ? lines.map((one) => `${one.id} ${one.name} ${one.life}`).join('|') : ''; if (said === this.said) return; this.said = said; this.list.hidden = !said; this.list.replaceChildren(...lines.map(({ id, name, life: left, own }) => { const row = document.createElement('li'); row.dataset.id = id; row.classList.toggle('is-own', own); row.classList.toggle('is-lost', left === 0); const b = document.createElement('b'); b.textContent = name; const n = document.createElement('span'); n.textContent = left === undefined ? '' : left === null ? '\u2013' : this.count(left / 4); row.append(b, n); return row; }));
  }
}
