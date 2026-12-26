/**
 * A tab is a place where the cubes of the ground are missing: no box, no line
 * and nothing under it. It is as high as what is in it, in whole cubes. Its
 * name stands above on the left, the arrow that closes it in the middle, and
 * what can be done with all of it on the right.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { writeHoles, type Hole } from '../own/ground.ts';
import { Sign } from '../own/Sign.tsx';
import type { SignName } from '../own/signs.ts';
import * as tabs from './tabs.ts';
import type { Named, Plan } from './tabs.ts';
import { useWords } from './words.tsx';

/** Where a tab stands: on the left, on the right, alone in the middle, or behind the others. */
export type Slot = 'l' | 'r' | 'm' | 'off';
export const placeOf = (slot: Slot, plan: Plan): readonly [column: number, row: number] => (slot === 'l' ? [plan.left, plan.top] : slot === 'm' ? [plan.middle, plan.high] : [plan.right, plan.top]);
type Here = { tab: Named; slot: Slot; plan: Plan; /** Open another one out of this. */ open: (kind: tabs.Kind, rest?: string) => void; close: () => void; /** Whether the page moves under the finger. */ onMove: () => void; moves: boolean; writes: boolean };
const Place = createContext<Here | null>(null);
export const TabPlace = Place.Provider;
export function useHere(): Here { const here = useContext(Place); if (!here) throw new Error('not in a tab'); return here; }

/** What can be done with a whole tab: a sign alone, its name is said when one asks for it. */
export function Press({ sign, label, on = false, off = false, disabled = false, size = 22, className = '', onClick }: { sign: SignName | ReactNode; label: string; on?: boolean; off?: boolean; disabled?: boolean; size?: number; className?: string; onClick?: () => void }) {
  return <button type="button" className={`press ${className}`} aria-label={label} title={label} aria-pressed={on || undefined} disabled={disabled} onClick={onClick}>{typeof sign === 'string' ? <Sign name={sign as SignName} size={size} off={off} /> : sign}</button>;
}
/** One row of the ground that stays between two parts of a tab. It is moved to where the next cubes begin, and so is whatever has `on-rows`. */
export const Cut = () => <i className="cut" aria-hidden="true" />;

type Props = {
  /** What it is called, for the arrow and for whoever cannot see it. */ name: string; /** Whether the name is written over it. */ title?: ReactNode; sub?: ReactNode; face?: ReactNode; onTitle?: () => void; signs?: ReactNode; /** Without an arrow: what it asks has to be answered. */ asks?: boolean;
  /** What stays under everything else. */ foot?: ReactNode; /** What is in it moves between its name and its foot, and not with them. */ fixed?: boolean; /** Where a list begins at its end. */ scroller?: RefObject<HTMLDivElement | null>; onScroll?: () => void; className?: string; children?: ReactNode;
};
export function Tab({ name, title = name, sub, face, onTitle, signs, asks = false, foot, fixed = false, scroller, onScroll, className = '', children }: Props) {
  const { t } = useWords(); const { tab, slot, plan, close, onMove, moves, writes } = useHere(); const [rows, setRows] = useState(0); const box = useRef<HTMLElement>(null); const own = useRef<HTMLDivElement>(null); const body = scroller ?? own; const flows = plan.phone && !fixed; const [column, high] = placeOf(slot, plan); const top = plan.phone && writes ? 1 : high; const tall = plan.phone && writes ? plan.rows - 1 : plan.tall - (high - plan.top);
  const measure = () => {
    const place = box.current; const inner = body.current?.firstElementChild as HTMLElement | null; if (!place || !inner || slot === 'off') return; const cuts = [...inner.querySelectorAll<HTMLElement>('.cut, .on-rows')]; const above = flows ? 0 : (place.querySelector<HTMLElement>(':scope > .bar')?.offsetHeight ?? 0);
    // Every row that stays has to lie on the rows of the ground: what is missing until then goes over it.
    if (cuts.length) { const start = inner.getBoundingClientRect().top; const had = cuts.map((one) => Number.parseFloat(one.style.marginTop) || 0); const at = cuts.map((one) => one.getBoundingClientRect().top - start); let moved = 0; let before = 0; cuts.forEach((one, i) => { before += had[i]; const y = at[i] - before + moved + above; const room = Math.ceil(y / plan.row - 0.02) * plan.row - y; const next = Math.round(room * 100) / 100; if (Math.abs(next - had[i]) > 0.3) one.style.marginTop = `${next}px`; moved += next; }); }
    const under = place.querySelector<HTMLElement>(':scope > .foot')?.offsetHeight ?? 0; const next = Math.min(tall, Math.max(2, Math.ceil((above + inner.offsetHeight + under) / plan.row - 0.03))); setRows((n) => (n === next ? n : next));
  };
  const latest = useRef(measure); latest.current = measure;
  useLayoutEffect(() => { latest.current(); });
  useEffect(() => { const place = box.current; if (!place) return; const watched = new ResizeObserver(() => latest.current()); const inner = body.current?.firstElementChild; if (inner) watched.observe(inner); const under = place.querySelector(':scope > .foot'); if (under) watched.observe(under); return () => watched.disconnect(); }, [body, foot !== undefined]);
  const hole: Hole = flows && moves ? [column, 0, plan.wide, plan.rows] : [column, top, plan.wide, rows]; const [scrolled, setScrolled] = useState(false);
  const moved = () => { const place = body.current; if (!place) return; setScrolled(place.scrollTop > 2); if (flows) onMove(); onScroll?.(); };
  const style = { '--x': column, '--y': top, '--w': plan.wide, '--h': rows } as CSSProperties;
  const bar = <header className="bar"><div className="bar-name">{face}{title !== null && (onTitle ? <button type="button" className="bar-words is-link" onClick={onTitle}><strong>{title}</strong>{sub && <span>{sub}</span>}</button> : <span className="bar-words"><strong>{title}</strong>{sub && <span>{sub}</span>}</span>)}</div>{!asks && <button type="button" className="press bar-fold" aria-label={t('tab.close', { name })} title={t('close')} onClick={close}><Sign name="fold" size={21} /></button>}<div className="bar-signs">{signs}</div></header>;
  return <section ref={box} className={`tab is-${tab.kind}${flows ? ' is-flowing' : ''}${flows && moves ? ' is-moving' : ''} ${className}`} data-slot={slot} data-hole={slot === 'off' || !rows ? undefined : writeHoles([hole])} style={style} aria-label={name}>
    {!flows && bar}<div ref={body} className={`body${scrolled ? ' is-scrolled' : ''}`} onScroll={moved}><div className="inner">{flows && bar}{children}{flows && foot && <div className="foot">{foot}</div>}</div></div>{!flows && foot && <div className="foot">{foot}</div>}</section>;
}
