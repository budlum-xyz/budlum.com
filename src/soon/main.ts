/** The world at /soon/, a page of its own, with the page's own pointer over it. */
import '@fontsource/bricolage-grotesque/400.css';
import './soon.css';
import { point } from '../own/pointing.ts';
import { door, makes, says } from './door.ts';
import { world } from './world.ts';

const root = document.getElementById('soon') as HTMLElement; const made = world(root, null, (word) => says(word), () => makes()); door(root, made.over);
const pointer = document.createElement('div'); pointer.className = 'pointer'; pointer.setAttribute('aria-hidden', 'true'); document.body.append(pointer); const { wear } = point(pointer);
// Its line goes with the colour of the world.
let turns = 0; new MutationObserver(() => { window.clearTimeout(turns); turns = window.setTimeout(wear, 120); }).observe(root, { attributes: true, attributeFilter: ['data-hue'] });
