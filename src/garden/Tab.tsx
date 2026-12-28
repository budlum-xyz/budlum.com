/**
 * A tab is a place where the cubes of the ground are missing: no box, no line
 * and nothing under it. It is as high as what is in it, in whole cubes. Its
 * name stands above on the left, the arrow that closes it in the middle, and
 * what can be done with all of it on the right.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as Pressed, type ReactNode, type RefObject } from 'react';
import { stage } from '../own/Ground.tsx';
import { writeHoles, type Hole } from '../own/ground.ts';
import { calm } from '../own/paint.ts';
import { Sign } from '../own/Sign.tsx';
import type { SignName } from '../own/signs.ts';
import * as tabs from './tabs.ts';
import type { Plan } from './tabs.ts';
import { useWords } from './words.tsx';

/** Where a tab stands: on the left, on the right, alone in the middle, or behind the others. */
export type Slot = 'l' | 'r' | 'm' | 'off';
/** The edges one can take hold of. */
export type Edge = 'l' | 'r' | 'low';
/** The cubes it has: its first column and row on the page, how wide it is and how high at most; how high somebody drew it, if they did; and which of its edges give way. */
export type Box = { column: number; row: number; wide: number; tall: number; set: number | null; edges: Record<Edge, boolean> };
type Here = {
  tab: tabs.Tab; slot: Slot; plan: Plan; box: Box; /** Open another one out of this. */ open: (kind: tabs.Kind, rest?: string) => void; close: () => void; /** Whether the ground moves along with what is read. */ onMove: (on: boolean) => void; moves: boolean; writes: boolean;
  /** Over the game there is no ground to take cubes from: there it is a pane of its own. */ floats?: boolean; /** How high it is now. */ onRows?: (name: string, rows: number) => void; /** It is taken up by its arrow. */ take?: (event: Pressed<HTMLElement>, tab: tabs.Tab) => void; /** One of its edges is drawn, or let go to where it was. */ pull?: (event: Pressed<HTMLElement>, tab: tabs.Tab, edge: Edge) => void; free?: (tab: tabs.Tab, edge: Edge) => void; shift?: (tab: tabs.Tab, by: 1 | -1) => void; /** So many cubes wider and rows higher, with the keys. */ size?: (tab: tabs.Tab, wider: number, higher: number) => void;
};
const Place = createContext<Here | null>(null);
export const TabPlace = Place.Provider;
export function useHere(): Here { const here = useContext(Place); if (!here) throw new Error('not in a tab'); return here; }

/** What can be done with a whole tab: a sign alone, its name is said when one asks for it. */
export function Press({ sign, label, on = false, off = false, disabled = false, size = 22, className = '', onClick }: { sign: SignName | ReactNode; label: string; on?: boolean; off?: boolean; disabled?: boolean; size?: number; className?: string; onClick?: () => void }) {
  return <button type="button" className={`press ${className}`} aria-label={label} title={label} aria-pressed={on || undefined} disabled={disabled} onClick={onClick}>{typeof sign === 'string' ? <Sign name={sign as SignName} size={size} off={off} /> : sign}</button>;
}
/** One row of the ground that stays between two parts of a tab. It is moved to where the next cubes begin, and so is whatever has `on-rows`. */
export const Cut = () => <i className="cut" aria-hidden="true" />;

/**
 * What is read moves the whole ground with it, and when it comes to rest
 * every cube lies in its row again: whatever it is in then, a post stands
 * between whole cubes. `over` is told when it lies still.
 */
function useSlide(body: RefObject<HTMLDivElement | null>, on: boolean, row: number, onMove: (on: boolean) => void): { slides: boolean; scrolled: () => void } {
  const [slides, setSlides] = useState(false); const now = useRef({ row, onMove, last: 0, touched: 0, held: false, timer: 0, frame: 0, on: false }); Object.assign(now.current, { row, onMove });
  useEffect(() => {
    const place = body.current; const state = now.current; if (!place || !on) return; state.last = place.scrollTop; const by = () => { state.touched = performance.now(); window.cancelAnimationFrame(state.frame); state.frame = 0; }; const hold = () => { by(); state.held = true; }; const lift = () => { state.held = false; if (state.on) wait(); };
    const heard: [string, () => void][] = [['wheel', by], ['touchstart', hold], ['touchmove', by], ['touchend', lift], ['touchcancel', lift], ['keydown', by]]; for (const [name, what] of heard) place.addEventListener(name, what, { passive: true });
    return () => { window.clearTimeout(state.timer); window.cancelAnimationFrame(state.frame); state.frame = 0; for (const [name, what] of heard) place.removeEventListener(name, what); if (state.on) { state.on = false; stage.settle(); state.onMove(false); setSlides(false); } };
  }, [on]);
  const over = () => { const state = now.current; state.on = false; stage.settle(); setSlides(false); state.onMove(false); };
  /** The last part of the way, to where the next row begins. */
  const settle = () => {
    const state = now.current; const place = body.current; if (!place) return; const from = place.scrollTop; const to = Math.min(Math.round(from / state.row) * state.row, place.scrollHeight - place.clientHeight); if (calm() || Math.abs(to - from) < 0.6) { place.scrollTop = to; move(); over(); return; } const began = performance.now(); const long = 120 + 90 * Math.min(1, Math.abs(to - from) / state.row) * 2;
    const step = () => { const u = Math.min(1, (performance.now() - began) / long); place.scrollTop = from + (to - from) * (1 - (1 - u) ** 3); move(); if (u < 1) state.frame = window.requestAnimationFrame(step); else { state.frame = 0; over(); } }; state.frame = window.requestAnimationFrame(step);
  };
  const wait = () => { const state = now.current; window.clearTimeout(state.timer); state.timer = window.setTimeout(() => { if (!state.held) settle(); }, 130); };
  const move = () => { const state = now.current; const place = body.current; if (!place) return; const by = place.scrollTop - state.last; state.last = place.scrollTop; if (state.on && by) stage.slide(by); };
  const scrolled = () => {
    const state = now.current; const place = body.current; if (!place || !on) return;
    // Only what the user moves counts: what a tab does by itself leaves the ground where it is.
    if (!state.on) { if (performance.now() - state.touched > 900 || place.scrollTop === state.last) { state.last = place.scrollTop; return; } state.on = true; setSlides(true); state.onMove(true); }
    if (state.frame) return; move(); wait();
  };
  return { slides, scrolled };
}

type Props = {
  /** What it is called, for the arrow and for whoever cannot see it. */ name: string; /** Whether the name is written over it. */ title?: ReactNode; sub?: ReactNode; face?: ReactNode; onTitle?: () => void; signs?: ReactNode; /** Without an arrow: what it asks has to be answered. */ asks?: boolean;
  /** What stays under everything else. */ foot?: ReactNode; /** What is in it moves between its name and its foot, and not with them. */ fixed?: boolean; /** Where a list begins at its end. */ scroller?: RefObject<HTMLDivElement | null>; onScroll?: () => void; className?: string; children?: ReactNode;
};
export function Tab({ name, title = name, sub, face, onTitle, signs, asks = false, foot, fixed = false, scroller, onScroll, className = '', children }: Props) {
  const { t } = useWords(); const { tab, slot, plan, box: { column, row: high, wide, tall: most, set, edges }, close, onMove, writes, floats = false, onRows, take, pull, free, shift, size } = useHere(); const [rows, setRows] = useState(0); const box = useRef<HTMLElement>(null); const own = useRef<HTMLDivElement>(null); const body = scroller ?? own; const flows = plan.phone && !fixed && !floats; const top = plan.phone && writes ? 1 : high; const tall = plan.phone && writes ? plan.rows - 1 : most; const { slides, scrolled: slid } = useSlide(body, !fixed && slot !== 'off' && !floats, plan.row, onMove); const [parts, setParts] = useState<string>('');
  const measure = () => {
    const place = box.current; const inner = body.current?.firstElementChild as HTMLElement | null; if (!place || !inner || slot === 'off' || floats) return; const cuts = [...inner.querySelectorAll<HTMLElement>('.cut, .on-rows')]; const above = flows ? 0 : (place.querySelector<HTMLElement>(':scope > .bar')?.offsetHeight ?? 0);
    // Every row that stays has to lie on the rows of the ground: what is missing until then goes over it.
    if (cuts.length) { const start = inner.getBoundingClientRect().top; const had = cuts.map((one) => Number.parseFloat(one.style.marginTop) || 0); const at = cuts.map((one) => one.getBoundingClientRect().top - start); let moved = 0; let before = 0; cuts.forEach((one, i) => { before += had[i]; const y = at[i] - before + moved + above; const room = Math.ceil(y / plan.row - 0.02) * plan.row - y; const next = Math.round(room * 100) / 100; if (Math.abs(next - had[i]) > 0.3) one.style.marginTop = `${next}px`; moved += next; }); }
    const under = place.querySelector<HTMLElement>(':scope > .foot')?.offsetHeight ?? 0; const next = set ?? Math.min(tall, Math.max(2, Math.ceil((above + inner.offsetHeight + under) / plan.row - 0.03))); setRows((n) => (n === next ? n : next));
    // What is longer than its place ends with a whole row too, so that its end lies as its beginning does.
    if (!fixed) { const had = Number.parseFloat(inner.style.getPropertyValue('--even')) || 0; const all = above + inner.offsetHeight - had + under; const even = all > tall * plan.row + 1 ? Math.ceil(all / plan.row - 0.02) * plan.row - all : 0; if (Math.abs(even - had) > 0.4) inner.style.setProperty('--even', `${Math.max(0, even)}px`); }
    // At rest every part of it has a place of its own, and the rows between are the ground itself.
    const from = place.getBoundingClientRect().top + (flows ? high * plan.row : 0); const rowsOf = cuts.filter((one) => one.classList.contains('cut')).map((one) => (one.getBoundingClientRect().top - from) / plan.row); const first = flows ? 0 : 2; const even = !fixed && rowsOf.every((at) => Math.abs(at - Math.round(at)) < 0.1);
    const ends = even ? rowsOf.map(Math.round).filter((at) => at >= first && at < next).sort((a, b) => a - b) : []; const out: Hole[] = []; let start = 0; for (const at of [...ends, next]) { if (at > start) out.push([column, top + start, wide, at - start]); start = at + 1; } setParts(ends.length ? writeHoles(out) : '');
  };
  const own_ = tabs.nameOf(tab); useLayoutEffect(() => { if (rows && slot !== 'off') onRows?.(own_, rows); }, [rows, own_, slot, onRows]);
  const latest = useRef(measure); latest.current = measure;
  useLayoutEffect(() => { latest.current(); });
  useEffect(() => { const place = box.current; if (!place) return; const watched = new ResizeObserver(() => latest.current()); const inner = body.current?.firstElementChild; if (inner) watched.observe(inner); const under = place.querySelector(':scope > .foot'); if (under) watched.observe(under); return () => watched.disconnect(); }, [body, foot !== undefined]);
  const hole: Hole = flows && slides ? [column, 0, wide, plan.rows] : [column, top, wide, rows]; const lies = !slides && parts !== ''; const [scrolled, setScrolled] = useState(false);
  const moved = () => { const place = body.current; if (!place) return; setScrolled(place.scrollTop > 2); slid(); onScroll?.(); };
  const style = { '--x': column, '--y': top, '--w': wide, '--h': rows } as CSSProperties;
  const bar = <header className="bar"><div className="bar-name">{face}{title !== null && (onTitle ? <button type="button" className="bar-words is-link" onClick={onTitle}><strong>{title}</strong>{sub && <span>{sub}</span>}</button> : <span className="bar-words"><strong>{title}</strong>{sub && <span>{sub}</span>}</span>)}</div>{!asks && <button type="button" className="press bar-fold" aria-label={t('tab.close', { name })} title={t('close')} aria-keyshortcuts={take && !plan.phone ? 'Shift+ArrowDown Shift+ArrowUp Control+Shift+ArrowLeft Control+Shift+ArrowRight Control+Shift+ArrowUp Control+Shift+ArrowDown' : undefined} onPointerDown={take && ((event) => take(event, tab))} onKeyDown={shift && ((event) => { if (!event.shiftKey) return; const down = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0; const right = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0; if (event.ctrlKey && (down || right)) { event.preventDefault(); size?.(tab, right, down); } else if (down) { event.preventDefault(); shift(tab, down); } })} onClick={close}><Sign name="fold" size={21} /></button>}<div className="bar-signs">{signs}</div></header>;
  if (floats) return <section ref={box} className={`tab is-afloat is-${tab.kind} ${className}`} data-slot={slot} style={{ '--w': wide } as CSSProperties} aria-label={name}>{bar}<div ref={body} className={`body${scrolled ? ' is-scrolled' : ''}`} onScroll={moved}><div className="inner">{children}</div></div>{foot && <div className="foot">{foot}</div>}</section>;
  const grips = slot === 'off' || !rows || !pull ? null : (['l', 'r', 'low'] as const).map((edge) => edges[edge] && <i key={edge} className={`grip is-${edge}`} aria-hidden="true" data-cursor={edge === 'low' ? 'tall' : 'wide'} onPointerDown={(event) => pull(event, tab, edge)} onDoubleClick={() => free?.(tab, edge)} />);
  return <section ref={box} className={`tab is-${tab.kind}${flows ? ' is-flowing' : ''}${slides ? ' is-moving' : ''}${lies ? ' is-laid' : ''} ${className}`} data-slot={slot} data-hole={slot === 'off' || !rows ? undefined : lies ? parts : writeHoles([hole])} data-box={slot === 'off' || !rows ? undefined : writeHoles([[column, top, wide, rows]])} style={style} aria-label={name}>
    {!flows && bar}<div ref={body} className={`body${scrolled ? ' is-scrolled' : ''}`} onScroll={moved}><div className="inner">{flows && bar}{children}{flows && foot && <div className="foot">{foot}</div>}</div></div>{!flows && foot && <div className="foot">{foot}</div>}{grips}</section>;
}
