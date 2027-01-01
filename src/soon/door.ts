/**
 * The layers of the world, on the page where somebody is alone in it. There the
 * ground is all there is: whoever opens the garden or the land is led to where
 * this browser is connected to the app. What they wanted goes along in the
 * address, and the app carries it back: once it is connected the same world is
 * there, with that layer open, and wherever they were looking for.
 */
import en from '../garden/l10n/en/soon.json';
import tr from '../garden/l10n/tr-TR/soon.json';
import { saysPlays, type Wish } from '../garden/plays.ts';
import { cells, layersRow } from '../own/cells.ts';
import { readSought } from './lots.ts';
import { Panel, type Says } from './panel.ts';

/** Where the button stands: on the left, in the middle, where the garden has it as well; a phone has it above. */
export function stands(one: HTMLElement) { const { cell, row, rows } = cells(innerWidth, innerHeight); one.style.setProperty('--c', `${cell}px`); one.style.setProperty('--r', `${row}px`); one.style.setProperty('--y', `${layersRow(rows)}`); }

export function door(place: HTMLElement, over: (one: HTMLElement, dark?: () => HTMLElement | null) => void, language = navigator.language) {
  const turkish = /^tr\b/i.test(language); const words = turkish ? tr : en; const leads = (wish: Wish): Says => ({ text: words.connect, href: `../garden/#invite=${saysPlays(wish)}` });
  const panel = new Panel({
    asks: (layer, open) => (open ? leads({ layer }) : null), picks: () => undefined,
    // Alone on the ground there is nobody to be found by a name. A coordinate and an address are of the land.
    seeks: async (text) => { const to = readSought(text); if (!to) return { text: words.noPlace }; return 'name' in to ? { text: words.noAddress } : leads({ layer: 'net', to: 'spot' in to ? to.spot : to.address }); },
  }, words); panel.root.lang = turkish ? 'tr' : 'en'; panel.tell({ net: false, garden: false }); place.append(panel.root); over(panel.root, panel.dark); stands(panel.root); addEventListener('resize', () => stands(panel.root)); return panel;
}
