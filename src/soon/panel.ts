/**
 * The layers of the world, on the left where the book stood: a button, and out
 * of it what lies over the ground, the highest first, each with an eye that is
 * open or shut. Above them one goes somewhere at once, by its coordinate or by
 * whose it is. Nothing has a paper behind it, as in the menu on the right.
 *
 * It is the same on the page of the world and in the game of a group. What an
 * eye does is up to the page: one that is connected to nobody leads to where it
 * can be.
 */
import type { Layer } from '../garden/plays.ts';
import { duo, sign, tag } from './menu.ts';

/** What is written on it, in the language of whoever reads it. */
export type Words = { layers: string; net: string; garden: string; ground: string; seek: string; seekGroup: string; go: string; connect: string; groups: string };
/** What the page makes of it. */
export type Host = {
  /** Somebody wants a layer open, or shut. What comes back is said under it: where to connect first, or why it cannot be. */ asks: (layer: Layer, open: boolean) => Says;
  /** Somebody goes to another of their groups. */ picks: (group: string) => void;
  /** Somebody looks for a place, an address or a name. Nothing when they are there, and otherwise what to say. */ seeks: (text: string) => Promise<Says>;
  /** It opens, or closes: whatever lies beside the button makes room. */ shows?: (open: boolean) => void;
};
/** A word, or a way to go: to another page, or to something that is done on this one. */
export type Says = { text: string; href?: string; does?: () => void } | null;
export type Shown = { net: boolean; garden: boolean; groups?: readonly { id: string; name: string }[]; group?: string | null };

/** An eye that opens and shuts. */
const eye = () => tag('span', { class: 'lid', 'aria-hidden': 'true' }, sign('eye', 'lid-open'), sign('shut', 'lid-shut'));

export class Panel {
  readonly root: HTMLElement; private readonly button: HTMLButtonElement; private readonly inside: HTMLElement; private readonly field: HTMLInputElement; private readonly rows: Record<Layer, HTMLButtonElement>; private readonly groups: HTMLElement; private readonly says: Record<Layer | 'seek', HTMLElement>; private readonly words: Words; private readonly host: Host; private seeking = 0; open = false; private shown: Shown = { net: false, garden: false };
  constructor(host: Host, words: Words, signal?: AbortSignal) {
    this.host = host; this.words = words; const row = (layer: Layer) => { const one = tag('button', { type: 'button', class: 'layer', role: 'switch', 'aria-checked': 'false', 'data-layer': layer }, eye(), tag('span', {}, words[layer])); one.addEventListener('click', (event) => { this.say(layer, host.asks(layer, one.getAttribute('aria-checked') !== 'true')); if (event.detail > 0) one.blur(); }); return one; };
    this.button = tag('button', { type: 'button', class: 'layers-key', 'aria-label': words.layers, title: words.layers, 'aria-expanded': 'false', 'aria-controls': 'layers' }, duo('copy')); this.button.addEventListener('click', (event) => { this.show(!this.open); if (event.detail > 0) this.button.blur(); });
    this.rows = { net: row('net'), garden: row('garden') }; this.says = { net: tag('div', { class: 'layer-says', role: 'status' }), garden: tag('div', { class: 'layer-says', role: 'status' }), seek: tag('div', { class: 'layer-says', role: 'status' }) };
    this.field = tag('input', { type: 'text', name: 'seek', autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', maxlength: '120', placeholder: words.seek, 'aria-label': words.seek }); const go = tag('button', { type: 'submit', class: 'seek-go', 'aria-label': words.go, title: words.go }, tag('span', { class: 'duo', 'aria-hidden': 'true' }, sign('lens'))); const form = tag('form', { class: 'seek', role: 'search', novalidate: '' }, go, this.field);
    form.addEventListener('submit', (event) => { event.preventDefault(); void this.seeks(); }); this.field.addEventListener('input', () => { this.say('seek', null); });
    this.groups = tag('div', { class: 'layer-groups', role: 'group', 'aria-label': words.groups }); const ground = tag('div', { class: 'layer is-ground' }, eye(), tag('span', {}, words.ground)); ground.dataset.open = 'true';
    this.inside = tag('div', { id: 'layers', class: 'layers-inside' }, form, this.says.seek, this.rows.net, this.says.net, this.rows.garden, this.says.garden, this.groups, ground); this.inside.inert = true; this.root = tag('div', { class: 'layers', role: 'group', 'aria-label': words.layers }, this.button, this.inside);
    /* It closes by itself before anything under it does. */ addEventListener('keydown', (event) => { if (event.key !== 'Escape' || !this.open || event.defaultPrevented) return; event.preventDefault(); const within = this.inside.contains((this.root.getRootNode() as Document | ShadowRoot).activeElement); this.show(false); if (within) this.button.focus(); }, { signal, capture: true });
  }
  private async seeks() {
    const text = this.field.value.trim(); if (!text) { this.field.focus(); return; } const nth = ++this.seeking; this.inside.setAttribute('aria-busy', 'true'); const says = await this.host.seeks(text).catch((): Says => null); if (nth !== this.seeking) return; this.inside.removeAttribute('aria-busy'); this.say('seek', says); if (says) { this.field.focus(); this.field.select(); return; }
    /* They are there: what they typed is over, and the keys are for walking again. */ this.field.value = ''; this.field.blur(); this.show(false);
  }
  private say(where: Layer | 'seek', says: Says) { for (const [key, one] of Object.entries(this.says)) if (key !== where) one.replaceChildren(); const place = this.says[where]; if (!says) { place.replaceChildren(); return; } const { text, href, does } = says; if (!href && !does) { place.replaceChildren(tag('p', {}, text)); return; } const way = href ? tag('a', { href, class: 'layer-goes' }, text) : tag('button', { type: 'button', class: 'layer-goes' }, text); if (does) way.addEventListener('click', does); place.replaceChildren(way); }
  /** Which eyes are open now, and which groups there are. */
  tell(shown: Shown) {
    this.shown = shown; for (const layer of ['net', 'garden'] as const) { const on = shown[layer]; this.rows[layer].setAttribute('aria-checked', `${on}`); this.rows[layer].dataset.open = `${on}`; if (on) this.says[layer].replaceChildren(); } const seek = shown.garden && !shown.net ? this.words.seekGroup : this.words.seek; if (this.field.placeholder !== seek) { this.field.placeholder = seek; this.field.setAttribute('aria-label', seek); }
    const all = shown.garden ? shown.groups ?? [] : []; const had = [...this.groups.children] as HTMLElement[]; if (all.length !== had.length || all.some((one, i) => had[i].dataset.group !== one.id || had[i].textContent !== one.name)) this.groups.replaceChildren(...all.map(({ id, name }) => { const one = tag('button', { type: 'button', class: 'layer-group', 'data-group': id }, name); one.addEventListener('click', (event) => { this.host.picks(id); if (event.detail > 0) one.blur(); }); return one; }));
    for (const one of this.groups.children) one.setAttribute('aria-pressed', `${(one as HTMLElement).dataset.group === shown.group}`); if (all.length !== had.length) this.near();
  }
  /** Of many groups the one that is open is seen first. */
  private near() { const all = [...this.groups.children] as HTMLElement[]; const n = all.findIndex((one) => one.getAttribute('aria-pressed') === 'true'); if (n >= 0) this.groups.scrollTop = (n + 0.5) * all[n].offsetHeight - this.groups.clientHeight / 2; }
  show(open: boolean) { if (open === this.open) return; this.open = open; this.root.classList.toggle('is-open', open); this.button.setAttribute('aria-expanded', `${open}`); this.inside.inert = !open; if (open) this.near(); this.host.shows?.(open); if (!open) { this.say('seek', null); if (this.inside.contains((this.root.getRootNode() as Document | ShadowRoot).activeElement)) this.field.blur(); } }
  get layers(): Shown { return this.shown; }
  /** What the world falls back behind, while it is open. */ readonly dark = () => (this.open ? this.inside : null);
}
