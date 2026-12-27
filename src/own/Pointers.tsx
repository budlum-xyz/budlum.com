/**
 * The page's own pointer. It takes the colours of the ground it is on, and it
 * is a drawing of the page and not a picture the system moves: so it gives
 * way when it presses, as in the films of the design file, and every browser
 * shows it. It lies over everything, a dialog as well. A finger has none, and
 * where the page cannot draw it the system's own pointer wears the drawing.
 */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { colourOf } from './colour.ts';
import { cursor, LINE, ROUND, WORD, type Kind } from './pointer.ts';

/** How long it needs to give way, in milliseconds: a press that is shorter is seen as well. */
const GIVES = 80;
/** Held for longer than this it breathes, with the ground under it. */
const HOLDS = 340;
const PRESS = 'a[href], button, summary, label, select, [role="slider"], [role="radio"], [role="switch"], .meadow.is-over, input[type="range"], input[type="checkbox"], input[type="radio"]';
const TEXT = 'textarea, input:not([type="range"], [type="checkbox"], [type="radio"], [type="file"])';
/** What the pointer is over a thing: whatever is nearer to it counts. */
export function kindOver(target: EventTarget | null): Kind {
  if (!(target instanceof Element)) return 'point'; const found = target.closest(`${PRESS}, ${TEXT}`); if (!found) return 'point';
  return found.matches(TEXT) ? 'text' : found.matches(':disabled, [aria-disabled="true"]') ? 'point' : 'press';
}

export function Pointers() {
  const { ground, ink, hue } = useLook(); const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!window.matchMedia('(any-pointer: fine)').matches) return; const root = document.documentElement; const solve = (name: string) => { const [r, g, b] = colourOf(name).match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`; };
    const [body, rim, press, write, under] = ['pointer', 'pointer-line', 'press-2', 'ink', 'ground'].map(solve);
    root.style.setProperty('--cursor-point', cursor('point', body, rim, press, 'default')); root.style.setProperty('--cursor-press', cursor('press', body, rim, press, 'pointer')); root.style.setProperty('--cursor-text', cursor('text', write, under, press, 'text'));
    return () => { for (const kind of ['point', 'press', 'text']) root.style.removeProperty(`--cursor-${kind}`); };
  }, [ground, ink, hue]);
  useEffect(() => {
    const one = place.current; if (!one || !window.matchMedia('(any-pointer: fine)').matches || window.matchMedia('(forced-colors: active)').matches) return;
    const root = document.documentElement; const over = typeof one.showPopover === 'function'; let shown = false; let above: Element | null = null; let since = 0; let wait = 0; let held = 0;
    /** Whatever was opened last lies on top: the pointer goes over it again. */
    const top = () => { above = [...document.querySelectorAll('dialog[open]')].at(-1) ?? null; if (!over) return; if (one.matches(':popover-open')) one.hidePopover(); one.showPopover(); };
    const show = () => { if (shown) return; shown = true; one.hidden = false; top(); root.classList.add('has-pointer'); };
    const hide = () => { if (!shown) return; shown = false; root.classList.remove('has-pointer'); window.clearTimeout(held); one.classList.remove('is-down', 'is-held'); if (over && one.matches(':popover-open')) one.hidePopover(); one.hidden = true; };
    const wear = (target: EventTarget | null) => { const kind = kindOver(target); if (one.dataset.kind !== kind) one.dataset.kind = kind; };
    const move = (event: PointerEvent) => { if (event.pointerType === 'touch') { hide(); return; } if (document.fullscreenElement) { hide(); return; } one.style.translate = `${event.clientX}px ${event.clientY}px`; show(); wear(event.target); };
    const enter = (event: PointerEvent) => { if (shown && event.pointerType !== 'touch') wear(event.target); };
    const down = (event: PointerEvent) => { if (event.pointerType === 'touch') { hide(); return; } move(event); window.clearTimeout(wait); since = performance.now(); one.classList.add('is-down'); window.clearTimeout(held); held = window.setTimeout(() => one.classList.add('is-held'), HOLDS); };
    const up = () => { window.clearTimeout(held); one.classList.remove('is-held'); window.clearTimeout(wait); wait = window.setTimeout(() => one.classList.remove('is-down'), Math.max(0, GIVES - (performance.now() - since))); };
    const out = (event: PointerEvent) => { if (!event.relatedTarget) hide(); };
    const opened = new MutationObserver(() => { if (shown && ([...document.querySelectorAll('dialog[open]')].at(-1) ?? null) !== above) top(); }); opened.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    const heard: [keyof WindowEventMap, (event: never) => void][] = [['pointermove', move], ['pointerover', enter], ['pointerdown', down], ['pointerup', up], ['pointercancel', up], ['pointerout', out], ['blur', hide], ['dragstart', hide]];
    for (const [name, on] of heard) window.addEventListener(name, on as EventListener, { passive: true, capture: true }); document.addEventListener('fullscreenchange', hide);
    return () => { hide(); window.clearTimeout(wait); opened.disconnect(); for (const [name, on] of heard) window.removeEventListener(name, on as EventListener, { capture: true }); document.removeEventListener('fullscreenchange', hide); };
  }, []);
  return <div ref={place} className="pointer" popover="manual" hidden aria-hidden="true" data-kind="point"><svg viewBox="-16 -14 100 100" width="32" height="32"><path className="pointer-body" d={WORD + ROUND} fillRule="evenodd" /><path className="pointer-round" d={ROUND} /></svg><svg className="pointer-text" viewBox="0 0 30 32" width="30" height="32"><path d={LINE} /><path d={LINE} /></svg></div>;
}
