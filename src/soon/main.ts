/** The world at /soon/, a page of its own, with the page's own pointer over it. */
import './soon.css';
import { point, POINTER } from '../own/pointing.ts';
import { world } from './world.ts';

world(document.getElementById('soon') as HTMLElement);
const pointer = document.createElement('div'); pointer.className = 'pointer'; pointer.hidden = true; pointer.setAttribute('aria-hidden', 'true'); if ('popover' in pointer) pointer.setAttribute('popover', 'manual'); pointer.innerHTML = POINTER; document.body.append(pointer); point(pointer);
