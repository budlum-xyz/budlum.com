/** The colours of look.css as they are right now, for what is painted: a canvas cannot read a variable. */
import type { Colours } from './flower.ts';

const asked = new WeakMap<Element, Map<string, HTMLSpanElement>>();
/** The variables where `place` stands. They are asked for together, so that the page is reckoned once for all of them: the first that was ever asked for there holds the others. */
export function coloursOf(names: readonly string[], place: Element = document.body): string[] {
  let all = asked.get(place); if (!all) asked.set(place, all = new Map()); let [box] = all.values(); const those = names.map((name) => { const had = all.get(name); if (had) return had; const one = document.createElement('span'); one.hidden = true; one.style.color = `var(--${name})`; if (box) box.append(one); else box = one; all.set(name, one); return one; });
  if (box && box.parentElement !== place) place.append(box); return those.map((one) => getComputedStyle(one).color);
}
const TINTS = ['white', 'green', 'purple', 'deep'] as const; const PARTS = ['petal', 'foot', 'line'] as const; const OF_A_FLOWER = [...TINTS.flatMap((tint) => PARTS.map((part) => `${tint}-${part}` as const)), 'shine'] as const;
export function flowerColours(place?: Element): Colours { const all = coloursOf(OF_A_FLOWER, place); return Object.fromEntries(OF_A_FLOWER.map((name, i) => [name, all[i]])) as Colours; }
