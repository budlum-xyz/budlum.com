/**
 * The page's own pointer. It takes the colours of the ground it is on, and it
 * is the system's own pointer that wears the drawing: so it is there wherever
 * that is, and where a browser asks something over the page nobody is left
 * without one. It gives way when it presses, as in the films of the design
 * file: it wears a few drawings one after another then. A finger has none.
 */
import { coloursOf } from './colour.ts';
import { drawn, pointer, restOf, type Gives, type Kind } from './pointer.ts';

/** How long it needs to give way, in milliseconds: a press that is shorter is seen as well. */
const GIVES = 80;
/** Held for longer than this it breathes, with the ground under it. */
const HOLDS = 340;
/** What it goes through when it comes over something that can be pressed, when it is pressed there or elsewhere, and while it is held. */
const FILLS: readonly Gives[] = [{ size: 1, round: 0.62, there: 0.4 }, { size: 1, round: 0.9, there: 0.8 }, { size: 1, round: 1.1, there: 1 }]; const DOWN = [0.93, 0.87, 0.82] as const; const BREATHES: readonly Gives[] = [0.74, 0.84, 0.98, 1.13, 1.25, 1.32].map((round) => ({ size: 0.88, round, there: 1 }));
/** How long each of them is seen: on the way, and in a breath. */
const STEP = 32; const BREATH = 200;
const OTHERS: Record<Kind, string> = { point: 'default', press: 'pointer', text: 'text', tall: 'ns-resize', wide: 'ew-resize' };
const PRESS = 'a[href], button, summary, label, select, [role="slider"], [role="radio"], [role="switch"], .meadow.is-over, [data-press], input[type="range"], input[type="checkbox"], input[type="radio"]';
const TEXT = 'textarea, input:not([type="range"], [type="checkbox"], [type="radio"], [type="file"])';
const isKind = (word: string | undefined): word is Kind => word !== undefined && ['point', 'press', 'text', 'tall', 'wide'].includes(word);
/** What the pointer is over a thing: whatever is nearer to it counts. What is held keeps it as it was, wherever the hand goes. */
export function kindOver(target: EventTarget | null): Kind {
  const { holds } = document.documentElement.dataset; if (isKind(holds)) return holds;
  if (!(target instanceof Element)) return 'point'; const found = target.closest<HTMLElement>(`${PRESS}, ${TEXT}, [data-cursor]`); if (!found) { const place = target.getRootNode(); return place instanceof ShadowRoot ? kindOver(place.host) : 'point'; } if (isKind(found.dataset.cursor)) return found.dataset.cursor;
  return found.matches(TEXT) ? 'text' : found.matches(':disabled, [aria-disabled="true"]') ? 'point' : 'press';
}
/**
 * Puts the pointer on for the whole page. `one` is an empty place that has its
 * colours; every drawing lies ready there, so that none has to be waited for.
 * `wear` takes the colours that are on now, and `end` takes all of it off.
 */
export function point(one: HTMLElement): { wear: () => void; end: () => void } {
  if (!window.matchMedia('(any-pointer: fine)').matches || window.matchMedia('(forced-colors: active)').matches) return { wear: () => undefined, end: () => undefined };
  const root = document.documentElement; const calm = window.matchMedia('(prefers-reduced-motion: reduce)'); let kind: Kind = 'point'; let down = false; let since = 0; let wait = 0; let held = 0; let timer = 0; let colours: Record<'body' | 'rim' | 'press' | 'write' | 'under', string>; let worn = ''; const made = new Map<string, string>(); /* Safari draws none of these as a pointer, and takes a picture of them. */ const pictured = /Safari\//.test(navigator.userAgent) && !/Chrom(?:e|ium)\//.test(navigator.userAgent);
  const image = (of: Kind, gives: Gives = restOf(of)) => { const name = `${of} ${gives.size} ${gives.round} ${gives.there}`; const had = made.get(name); if (had) return had; const lines = of !== 'point' && of !== 'press'; const next = drawn(of, lines ? colours.write : colours.body, lines ? colours.under : colours.rim, colours.press, gives); made.set(name, next); return next; };
  /* Under the one that is worn lies how it rests: whatever is not there in time is never the system's own. */ const put = (of: Kind, gives?: Gives) => { const next = `${gives ? `${image(of, gives)}, ` : ''}${image(of)}, ${OTHERS[of]}`; if (next === worn) return; worn = next; root.style.setProperty('--cursor', next); };
  const play = (of: Kind, all: readonly Gives[], end: Gives | undefined) => { window.clearTimeout(timer); const next = (i: number) => { if (i >= all.length || calm.matches) { put(of, end); return; } put(of, all[i]); timer = window.setTimeout(() => next(i + 1), STEP); }; next(0); };
  const smaller = (size: number): Gives => ({ ...restOf(kind), size }); const breathe = (i: number) => { const n = BREATHES.length * 2 - 2; const k = i % n; put(kind, BREATHES[k < BREATHES.length ? k : n - k]); if (!calm.matches) timer = window.setTimeout(() => breathe(i + 1), BREATH); };
  const show = () => { if (root.classList.contains('has-pointer')) return; root.classList.add('has-pointer'); one.dataset.kind = kind; put(kind); };
  /* What lies in a shadow of the page is seen as well. */ const over = (event: PointerEvent) => { if (event.pointerType === 'touch') { root.classList.remove('has-pointer'); return; } show(); const next = kindOver(event.composedPath()[0] ?? event.target); if (next === kind) return; const was = kind; kind = next; one.dataset.kind = next; if (down) return; if (next === 'press' && was === 'point') play('press', FILLS, undefined); else if (next === 'point' && was === 'press') play('point', [FILLS[1], FILLS[0]], undefined); else { window.clearTimeout(timer); put(next); } };
  const press = (event: PointerEvent) => { over(event); if (event.pointerType === 'touch') return; window.clearTimeout(wait); since = performance.now(); down = true; one.classList.add('is-down'); if (kind !== 'point' && kind !== 'press') return; play(kind, DOWN.slice(0, -1).map(smaller), smaller(DOWN[2])); window.clearTimeout(held); held = window.setTimeout(() => { one.classList.add('is-held'); window.clearTimeout(timer); if (!calm.matches) breathe(0); }, HOLDS); };
  const lift = () => { down = false; one.classList.remove('is-down'); if (kind === 'point' || kind === 'press') play(kind, [smaller(DOWN[1]), smaller(DOWN[0])], undefined); else { window.clearTimeout(timer); put(kind); } }; const up = () => { window.clearTimeout(held); one.classList.remove('is-held'); if (!down) return; window.clearTimeout(wait); wait = window.setTimeout(lift, Math.max(0, GIVES - (performance.now() - since))); };
  const wear = () => {
    const solve = (colour: string) => { const [r, g, b] = colour.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]; return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`; }; const [body, rim, main, write, under] = coloursOf(['pointer', 'pointer-line', 'press-2', 'ink', 'ground'], one).map(solve); colours = { body, rim, press: main, write, under }; made.clear(); worn = '';
    const all: [Kind, Gives | undefined][] = [['point', undefined], ['press', undefined], ['text', undefined], ['tall', undefined], ['wide', undefined], ...FILLS.map((gives): [Kind, Gives] => ['press', gives]), ...DOWN.flatMap((size): [Kind, Gives][] => [['point', { ...restOf('point'), size }], ['press', { ...restOf('press'), size }]]), ...BREATHES.flatMap((gives): [Kind, Gives][] => [['point', gives], ['press', gives]])];
    one.querySelectorAll('i').forEach((old) => { old.remove(); }); one.append(...all.map(([of, gives]) => { const ready = document.createElement('i'); ready.style.cursor = `${image(of, gives)}, auto`; return ready; })); if (root.classList.contains('has-pointer')) put(kind); if (pictured) for (const [of, gives] of all) void taken(of, gives);
  };
  /** The same as a picture, twice as fine as it is large. */
  const taken = async (of: Kind, gives: Gives = restOf(of)) => { const mine = colours; const lines = of !== 'point' && of !== 'press'; const { svg, x, y } = pointer(of, lines ? mine.write : mine.body, lines ? mine.under : mine.rim, mine.press, gives); const from = new Image(); from.src = `data:image/svg+xml,${encodeURIComponent(svg.replace(/width="(\d+)" height="(\d+)"/, (_, w: string, h: string) => `width="${Number(w) * 2}" height="${Number(h) * 2}"${lines ? ` viewBox="0 0 ${w} ${h}"` : ''}`))}`; try { await from.decode(); const paper = document.createElement('canvas'); paper.width = from.width; paper.height = from.height; paper.getContext('2d')?.drawImage(from, 0, 0); if (mine !== colours) return; made.set(`${of} ${gives.size} ${gives.round} ${gives.there}`, `-webkit-image-set(url("${paper.toDataURL()}") 2x) ${x} ${y}`); if (of === kind && !down) { worn = ''; put(kind); } } catch { /* The system's own is there. */ } };
  wear(); const heard: [keyof WindowEventMap, (event: never) => void][] = [['pointermove', over], ['pointerover', over], ['pointerdown', press], ['pointerup', up], ['pointercancel', up], ['blur', up]]; for (const [name, on] of heard) window.addEventListener(name, on as EventListener, { passive: true, capture: true });
  return { wear, end: () => { for (const timer_ of [wait, held, timer]) window.clearTimeout(timer_); for (const [name, on] of heard) window.removeEventListener(name, on as EventListener, { capture: true }); root.classList.remove('has-pointer'); root.style.removeProperty('--cursor'); one.replaceChildren(); } };
}
