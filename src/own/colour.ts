/** The colours of look.css as they are right now, for what is painted: a canvas cannot read a variable. */
import type { Colours } from './flower.ts';

let probe: HTMLSpanElement | null = null;
/** The variable `name` where `place` stands. */
export function colourOf(name: string, place: Element = document.body): string {
  if (!probe) { probe = document.createElement('span'); probe.hidden = true; probe.setAttribute('aria-hidden', 'true'); }
  if (probe.parentElement !== place) place.append(probe); probe.style.color = `var(--${name})`; return getComputedStyle(probe).color;
}
const TINTS = ['white', 'green', 'purple', 'deep'] as const; const PARTS = ['petal', 'foot', 'line'] as const;
export function flowerColours(place?: Element): Colours { return Object.fromEntries([...TINTS.flatMap((tint) => PARTS.map((part) => [`${tint}-${part}`, colourOf(`${tint}-${part}`, place)])), ['shine', colourOf('shine', place)]]) as Colours; }
