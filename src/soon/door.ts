/**
 * The way from the world alone into the garden of one's friends: the book of
 * the Garden, where it stands there as well. Opened it says what is behind it,
 * and leads to the page that connects this browser to the app. What one wants
 * there goes along in the address, and the app carries it back: once it is
 * connected the page asks for the group, and goes into its game.
 */
import en from '../garden/l10n/en/soon.json';
import tr from '../garden/l10n/tr-TR/soon.json';
import { PLAYS } from '../garden/plays.ts';
import { bookRow, cells } from '../own/cells.ts';
import { duo } from './menu.ts';

export function door(place: HTMLElement, world: HTMLElement, language = navigator.language) {
  const turkish = /^tr\b/i.test(language); const words = turkish ? tr : en; const made = document.createElement('div'); made.className = 'door'; made.lang = turkish ? 'tr' : 'en';
  const book = document.createElement('button'); book.type = 'button'; book.className = 'door-book'; book.setAttribute('aria-label', words.book); book.title = words.book; book.setAttribute('aria-expanded', 'false'); book.setAttribute('aria-controls', 'door'); book.append(duo('book'));
  const inside = document.createElement('div'); inside.id = 'door'; inside.className = 'door-inside'; inside.inert = true; const says = document.createElement('p'); says.textContent = words.chat; const leads = document.createElement('a'); leads.href = `../garden/#invite=${PLAYS}`; leads.textContent = words.connect; inside.append(says, leads);
  const show = (open: boolean) => { made.classList.toggle('is-open', open); book.setAttribute('aria-expanded', `${open}`); inside.inert = !open; };
  book.addEventListener('click', (event) => { show(book.getAttribute('aria-expanded') !== 'true'); if (event.detail > 0) book.blur(); }); addEventListener('keydown', (event) => { if (event.key === 'Escape' && !inside.inert && !event.defaultPrevented) { show(false); if (inside.contains(document.activeElement)) book.focus(); } });
  made.append(book, inside); place.append(made);
  // Where it stands in the game of a group: on the left, in the middle.
  const lies = () => { const { cell, row, rows } = cells(innerWidth, innerHeight); made.style.setProperty('--c', `${cell}px`); made.style.setProperty('--r', `${row}px`); made.style.setProperty('--y', `${bookRow(rows)}`); }; lies(); addEventListener('resize', lies);
  // It is written with what can be seen on the floor it stands over, or on the sky where a phone has it.
  const stands = () => { made.dataset.on = (matchMedia('(max-width: 699px)').matches ? world.dataset.sky : world.dataset.floor) ?? 'dark'; }; stands(); new MutationObserver(stands).observe(world, { attributes: true, attributeFilter: ['data-floor', 'data-sky'] });
}
