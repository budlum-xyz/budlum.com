/**
 * The page's own pointer. It takes the colours of the ground it is on, and it
 * is a drawing of the page and not a picture the system moves: so it gives
 * way when it presses, as in the films of the design file, and every browser
 * shows it. It lies over everything, a dialog as well. A finger has none, and
 * where the page cannot draw it the system's own pointer wears the drawing.
 */
import { coloursOf } from './colour.ts';
import { cursor, LINE, ROUND, TALL, WIDE, WORD, type Kind } from './pointer.ts';

/** How long it needs to give way, in milliseconds: a press that is shorter is seen as well. */
const GIVES = 80;
/** Held for longer than this it breathes, with the ground under it. */
const HOLDS = 340;
const PRESS = 'a[href], button, summary, label, select, [role="slider"], [role="radio"], [role="switch"], .meadow.is-over, [data-press], input[type="range"], input[type="checkbox"], input[type="radio"]';
const TEXT = 'textarea, input:not([type="range"], [type="checkbox"], [type="radio"], [type="file"])';
const isKind = (word: string | undefined): word is Kind => word !== undefined && ['point', 'press', 'text', 'tall', 'wide'].includes(word);
/** What the pointer is over a thing: whatever is nearer to it counts. What is held keeps it as it was, wherever the hand goes. */
export function kindOver(target: EventTarget | null): Kind {
  const { holds } = document.documentElement.dataset; if (isKind(holds)) return holds;
  if (!(target instanceof Element)) return 'point'; const found = target.closest<HTMLElement>(`${PRESS}, ${TEXT}, [data-cursor]`); if (!found) { const place = target.getRootNode(); return place instanceof ShadowRoot ? kindOver(place.host) : 'point'; } if (isKind(found.dataset.cursor)) return found.dataset.cursor;
  return found.matches(TEXT) ? 'text' : found.matches(':disabled, [aria-disabled="true"]') ? 'point' : 'press';
}
/** The system's own pointer wears the drawing, in the colours that are on now. */
export function wearCursors(root: HTMLElement = document.documentElement): void {
  const solve = (colour: string) => { const [r, g, b] = colour.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`; }; const [body, rim, press, write, under] = coloursOf(['pointer', 'pointer-line', 'press-2', 'ink', 'ground']).map(solve);
  const all: [Kind, string, string, string][] = [['point', body, rim, 'default'], ['press', body, rim, 'pointer'], ['text', write, under, 'text'], ['tall', write, under, 'ns-resize'], ['wide', write, under, 'ew-resize']];
  for (const [kind, ink, line, other] of all) { const [name, is] = [`--cursor-${kind}`, cursor(kind, ink, line, press, other)]; /* What is said on the root is reckoned for the whole page. */ if (root.style.getPropertyValue(name) !== is) root.style.setProperty(name, is); }
}
/** And it is the system's own again. */
export function dropCursors(root: HTMLElement = document.documentElement): void { for (const kind of ['point', 'press', 'text', 'tall', 'wide'] satisfies Kind[]) root.style.removeProperty(`--cursor-${kind}`); }
/** What it is made of: the sign, turned over, and the lines for what is written and what is drawn. */
export const POINTER = `<svg viewBox="-16 -14 100 100" width="32" height="32"><path class="pointer-body" d="${WORD}${ROUND}" fill-rule="evenodd"/><path class="pointer-round" d="${ROUND}"/></svg>${([['text', LINE], ['tall', TALL], ['wide', WIDE]] as const).map(([kind, d]) => `<svg class="pointer-line is-${kind}" viewBox="0 0 30 32" width="30" height="32"><path d="${d}"/><path d="${d}"/></svg>`).join('')}`;

/** The pointer goes about in `one`, an empty place of the page. Returns what lets it go. */
export function point(one: HTMLElement): () => void {
  if (!window.matchMedia('(any-pointer: fine)').matches || window.matchMedia('(forced-colors: active)').matches) return () => undefined;
  const root = document.documentElement; const over = typeof one.showPopover === 'function'; let shown = false; let above: Element | null = null; let since = 0; let wait = 0; let held = 0;
  /** Whatever was opened last lies on top: the pointer goes over it again. */
  const top = () => { above = [...document.querySelectorAll('dialog[open]')].at(-1) ?? null; if (!over) return; if (one.matches(':popover-open')) one.hidePopover(); one.showPopover(); };
  const show = () => { if (shown) return; shown = true; one.hidden = false; top(); root.classList.add('has-pointer'); };
  const hide = () => { if (!shown) return; shown = false; root.classList.remove('has-pointer'); window.clearTimeout(held); one.classList.remove('is-down', 'is-held'); if (over && one.matches(':popover-open')) one.hidePopover(); one.hidden = true; };
  /* What lies in a shadow of the page is seen as well. */ const wear = (event: PointerEvent) => { const kind = kindOver(event.composedPath()[0] ?? event.target); if (one.dataset.kind !== kind) one.dataset.kind = kind; };
  const move = (event: PointerEvent) => { if (event.pointerType === 'touch') { hide(); return; } if (document.fullscreenElement) { hide(); return; } one.style.translate = `${event.clientX}px ${event.clientY}px`; show(); wear(event); };
  const enter = (event: PointerEvent) => { if (shown && event.pointerType !== 'touch') wear(event); };
  const down = (event: PointerEvent) => { if (event.pointerType === 'touch') { hide(); return; } move(event); window.clearTimeout(wait); since = performance.now(); if (one.classList.contains('is-down')) { one.classList.remove('is-down'); void one.offsetWidth; } one.classList.add('is-down'); window.clearTimeout(held); held = window.setTimeout(() => one.classList.add('is-held'), HOLDS); };
  const up = () => { window.clearTimeout(held); one.classList.remove('is-held'); window.clearTimeout(wait); wait = window.setTimeout(() => one.classList.remove('is-down'), Math.max(0, GIVES - (performance.now() - since))); };
  const out = (event: PointerEvent) => { if (!event.relatedTarget) hide(); };
  const opened = new MutationObserver(() => { if (shown && ([...document.querySelectorAll('dialog[open]')].at(-1) ?? null) !== above) top(); }); opened.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  const heard: [keyof WindowEventMap, (event: never) => void][] = [['pointermove', move], ['pointerover', enter], ['pointerdown', down], ['pointerup', up], ['pointercancel', up], ['pointerout', out], ['blur', hide], ['dragstart', hide]];
  for (const [name, on] of heard) window.addEventListener(name, on as EventListener, { passive: true, capture: true }); document.addEventListener('fullscreenchange', hide);
  return () => { hide(); window.clearTimeout(wait); opened.disconnect(); for (const [name, on] of heard) window.removeEventListener(name, on as EventListener, { capture: true }); document.removeEventListener('fullscreenchange', hide); };
}
