/** The world at /soon/, a page of its own, with the page's own pointer over it. */
import '@fontsource/bricolage-grotesque/400.css';
import '@fontsource/bricolage-grotesque/500.css';
import './soon.css';
import { point, POINTER } from '../own/pointing.ts';
import { door } from './door.ts';
import { world } from './world.ts';

const root = document.getElementById('soon') as HTMLElement; world(root); door(document.body);
const pointer = document.createElement('div'); pointer.className = 'pointer'; pointer.hidden = true; pointer.setAttribute('aria-hidden', 'true'); if ('popover' in pointer) pointer.setAttribute('popover', 'manual'); pointer.innerHTML = POINTER; document.body.append(pointer); point(pointer);
