/**
 * All colours there are, in a small box: how strong and how light one is, and
 * under that which one of the ring of all it is. Pure white lies in one corner
 * and black along the lower edge, and whoever goes over the edge has them.
 */
import { hexOf, inkOf } from './dye.ts';
import { clamp } from './math.ts';
import { tag } from './menu.ts';

/** A colour as the box has it: where on the ring, how strong, how light. */
export function shadeOf([r, g, b]: readonly number[], had = 96): [hue: number, strong: number, light: number] { const high = Math.max(r, g, b); const low = Math.min(r, g, b); const k = high - low; /* What has no colour keeps the one it had. */ const hue = k < 0.5 ? had : (high === r ? ((g - b) / k + 6) % 6 : high === g ? (b - r) / k + 2 : (r - g) / k + 4) * 60; return [hue, high ? k / high : 0, high / 255]; }
export function shadeIn(hue: number, strong: number, light: number): [number, number, number] { const part = (n: number) => { const k = (n + hue / 60) % 6; return light * (1 - strong * Math.max(0, Math.min(k, 4 - k, 1))) * 255; }; return [part(5), part(3), part(1)]; }

export class Shades {
  readonly root: HTMLElement; private readonly field: HTMLElement; private readonly strip: HTMLElement; private at: [number, number, number] = [96, 0, 1]; private ink = '#ffffff'; private readonly asked: (ink: string) => void; private readonly words: (word: string) => string;
  constructor(words: (word: string) => string, asked: (ink: string) => void) {
    this.asked = asked; this.words = words; const one = (name: string, label: string) => tag('div', { class: name, role: 'slider', tabindex: '0', 'aria-label': words(label) }, tag('i', {})); this.field = one('shades-field', 'How strong and how light'); this.strip = one('shades-strip', 'Which colour'); this.root = tag('div', { class: 'shades', role: 'group', 'aria-label': words('All colours') }, this.field, this.strip);
    const held = (place: HTMLElement, takes: (x: number, y: number) => void) => { let id: number | null = null; const take = (event: PointerEvent) => { const box = place.getBoundingClientRect(); takes(clamp((event.clientX - box.left) / box.width), clamp((event.clientY - box.top) / box.height)); }; place.addEventListener('pointerdown', (event) => { if (event.button !== 0) return; id = event.pointerId; place.setPointerCapture(event.pointerId); take(event); }); place.addEventListener('pointermove', (event) => { if (id !== event.pointerId) return; if (event.buttons & 1) take(event); else id = null; }); for (const over of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) place.addEventListener(over, (event) => { if (id === event.pointerId) id = null; }); };
    /* Near an edge one is on it: white is white, and black is black. */ const edge = (v: number) => clamp((v - 0.5) * 1.05 + 0.5); held(this.field, (x, y) => this.goes([this.at[0], edge(x), 1 - edge(y)])); held(this.strip, (x) => this.goes([Math.min(359.9, x * 360), this.at[1], this.at[2]]));
    const keys = (place: HTMLElement, moves: (dx: number, dy: number) => void) => place.addEventListener('keydown', (event) => { const step = event.shiftKey ? 5 : 1; const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, [number, number]>)[event.key]; if (!way) return; event.preventDefault(); event.stopPropagation(); moves(way[0] * step, way[1] * step); });
    keys(this.field, (dx, dy) => this.goes([this.at[0], clamp(this.at[1] + dx * 0.02), clamp(this.at[2] + dy * 0.02)])); keys(this.strip, (dx, dy) => this.goes([(this.at[0] + (dx + dy) * 3 + 360) % 360, this.at[1], this.at[2]])); this.shows();
  }
  private goes(at: [number, number, number]) { this.at = at; this.ink = inkOf(shadeIn(...at)); this.shows(); this.asked(this.ink); }
  /** The colour is this one, whoever chose it. */
  tell(ink: string) { if (ink === this.ink) return; this.ink = ink; this.at = shadeOf(hexOf(ink), this.at[0]); this.shows(); }
  private shows() { const [hue, strong, light] = this.at; const { root, field, strip, ink } = this; root.style.setProperty('--pure', inkOf(shadeIn(hue, 1, 1))); root.style.setProperty('--ink', ink); field.style.setProperty('--x', `${(strong * 100).toFixed(1)}%`); field.style.setProperty('--y', `${((1 - light) * 100).toFixed(1)}%`); strip.style.setProperty('--x', `${((hue / 360) * 100).toFixed(1)}%`); field.setAttribute('aria-valuenow', `${Math.round(light * 100)}`); field.setAttribute('aria-valuetext', `${this.words('Strong')} ${Math.round(strong * 100)}%, ${this.words('Light')} ${Math.round(light * 100)}%, ${ink}`); strip.setAttribute('aria-valuemin', '0'); strip.setAttribute('aria-valuemax', '360'); strip.setAttribute('aria-valuenow', `${Math.round(hue)}`); }
}
