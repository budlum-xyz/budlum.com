/**
 * What one has to know of the game and does not see in the world: the life of
 * this user, ten cubes below in the middle, each with its four petals, so that
 * a petal goes dark for every quarter; everybody's in numbers above on the
 * left, beside their names; and, while something holds this user, how often
 * they have pulled at it. The cubes, the petals and the sparkle are the brand's.
 */
import { SIGNS } from './shapes.ts';

const NS = 'http://www.w3.org/2000/svg';
function draw(name: string, more: Record<string, string>, ...kids: Node[]): SVGElement { const made = document.createElementNS(NS, name); for (const [key, value] of Object.entries(more)) made.setAttribute(key, value); made.append(...kids); return made; }
/** One of the four petals of a cube, on a paper of 184. */
const PETAL = 'M92 92L92 88C96.42 88 100 84.42 100 80C100 35.82 135.82 0 180 0L184 0L184 4C184 48.18 148.18 84 104 84C99.58 84 96 87.58 96 92Z';
/** A cube whose petals go out one after another: from above on the left, and round. */
function cube(): { all: SVGElement; petals: SVGElement[] } { const petals = [270, 0, 90, 180].map((turn) => draw('g', { transform: `rotate(${turn} 92 92)`, class: 'life-petal' }, draw('path', { class: 'life-paper', d: 'M92 0H184V92H92Z' }), draw('path', { class: 'life-leaf', d: PETAL }))); return { all: draw('svg', { viewBox: '-4 -4 192 192', class: 'life-cube' }, ...petals, draw('rect', { class: 'life-edge', x: '0', y: '0', width: '184', height: '184' })), petals }; }
export type Line = { id: string; name: string; life: number | null; own: boolean };
export class Hud {
  readonly root: HTMLElement; private readonly bar: HTMLElement; private readonly cubes: { all: SVGElement; petals: SVGElement[] }[]; private readonly list: HTMLElement; private readonly tugs: HTMLElement; private life = -1; private said = ''; private tried = ''; /** The key of the cards for whoever has no keys. */ readonly key: HTMLButtonElement; private readonly count: (n: number) => string;
  constructor(touch: boolean, words: (word: string) => string, count: (n: number) => string) {
    this.count = count; this.cubes = Array.from({ length: 10 }, cube); this.bar = document.createElement('div'); this.bar.className = 'life'; this.bar.setAttribute('role', 'meter'); this.bar.setAttribute('aria-label', words('Life')); this.bar.setAttribute('aria-valuemin', '0'); this.bar.setAttribute('aria-valuemax', '10'); this.bar.append(...this.cubes.map((one) => one.all));
    this.list = document.createElement('ul'); this.list.className = 'lives'; this.list.hidden = true; this.tugs = document.createElement('div'); this.tugs.className = 'tugs'; this.tugs.hidden = true; const e = document.createElement('b'); e.textContent = touch ? words('TAP') : 'E'; this.tugs.append(e, ...Array.from({ length: 5 }, () => draw('svg', { viewBox: '0 0 100 100' }, draw('path', { d: SIGNS.sparkle.body[0] }))));
    this.key = document.createElement('button'); this.key.type = 'button'; this.key.className = 'card-key'; this.key.setAttribute('aria-label', words('Hold a card')); this.key.append(cube().all); this.root = document.createElement('div'); this.root.className = 'duel'; this.root.append(this.list, this.tugs, this.bar, ...(touch ? [this.key] : []));
  }
  show(life: number, tries: number | null, lines: readonly Line[]) {
    if (life !== this.life) { const less = this.life > life; this.life = life; this.cubes.forEach(({ all, petals }, i) => { const left = Math.max(0, Math.min(4, life - i * 4)); petals.forEach((one, k) => one.classList.toggle('is-gone', k >= left)); all.classList.toggle('is-hit', less && left < 4 && life >= i * 4 - 4); }); this.bar.setAttribute('aria-valuenow', `${life / 4}`); this.bar.setAttribute('aria-valuetext', this.count(life / 4)); if (less) { this.bar.classList.remove('is-shaken'); void this.bar.offsetWidth; this.bar.classList.add('is-shaken'); } }
    const tried = `${tries}`; if (tried !== this.tried) { this.tried = tried; this.tugs.hidden = tries === null; [...this.tugs.querySelectorAll('svg')].forEach((one, i) => one.classList.toggle('is-done', i < (tries ?? 0))); this.key.classList.toggle('is-wanted', tries !== null); }
    const said = lines.length > 1 ? lines.map((one) => `${one.id} ${one.name} ${one.life}`).join('|') : ''; if (said === this.said) return; this.said = said; this.list.hidden = !said; this.list.replaceChildren(...lines.map(({ id, name, life: left, own }) => { const row = document.createElement('li'); row.dataset.id = id; row.classList.toggle('is-own', own); row.classList.toggle('is-lost', left === 0); const b = document.createElement('b'); b.textContent = name; const n = document.createElement('span'); n.textContent = left === null ? '\u2013' : this.count(left / 4); row.append(b, n); return row; }));
  }
}
