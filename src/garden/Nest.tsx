/**
 * Where the tabs stand. Each is a piece cut out of the grid, and over its
 * middle, on the grid itself, stands the arrow that closes it. Closed, it is
 * gone, and the one it lay on is there again; nothing shows how many lie
 * behind it.
 */
import { Activity, createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { calm } from '../own/paint';
import { Sign } from '../own/Sign';
import { close, instead, open, same, seen, type Kind, type Plan, type Tab } from './tabs';
import { useWords } from './words';

/** What stands in a tab opens beside it. */
export type Here = { tab: Tab; plan: Plan; open: (kind: Kind, rest?: string) => void; close: () => void; instead: (kind: Kind, rest?: string) => void };
const Context = createContext<Here | null>(null);
export function useHere(): Here { const here = useContext(Context); if (!here) throw new Error('Nothing stands here.'); return here; }
function Place({ tab, plan, children }: { tab: Tab; plan: Plan; children: ReactNode }) {
  const { kind, rest } = tab; const own = useMemo(() => ({ kind, rest }), [kind, rest]);
  const here = useMemo((): Here => ({ tab, plan, open: (next, which = '') => open(next, which, own), close: () => close(own), instead: (next, which = '') => instead(own, next, which) }), [tab, plan, own]);
  return <Context.Provider value={here}>{children}</Context.Provider>;
}

type Standing = 'top' | 'under' | 'gone';
function Frame({ tab, standing, alone, plan, order, children }: { tab: Tab; standing: Standing; /** Nothing stands beside it: it goes to the middle. */ alone: boolean; plan: Plan; order: number; children: ReactNode }) {
  const { t } = useWords(); const place = useRef<HTMLElement>(null); const [fresh, setFresh] = useState(true); const name = t(`tab.${tab.kind}`);
  // Whoever opened it stands in it: the first thing a keyboard reaches next is its own.
  useEffect(() => { const seat = place.current; if (seat && !document.activeElement?.closest('input, textarea')) seat.focus({ preventScroll: true }); }, []);
  const column = alone ? plan.middle : tab.side === 'l' ? plan.left : plan.right;
  return <section ref={place} tabIndex={-1} aria-label={name} className={`tab is-${tab.kind} is-${standing}${fresh ? ' is-fresh' : ''}`} inert={standing !== 'top'} style={{ '--at': column, zIndex: order } as CSSProperties} onAnimationEnd={(event) => { if (event.target === place.current) setFresh(false); }}>
    <button type="button" className="fold" aria-label={t('tab.close', { name })} title={t('tab.close', { name })} onClick={() => close(tab)}><Sign name="fold" size={0.95} /></button>
    <Place tab={tab} plan={plan}>{children}</Place>
  </section>;
}

const nameOf = (tab: Tab) => `${tab.kind} ${tab.rest}`;
/** How long one that was closed is still seen on its way out. */
const LEAVING = 200;
type Held = { tabs: Tab[]; one: boolean; order: string[]; gone: Tab[] };

export function Nest({ tabs, plan, show }: { tabs: Tab[]; plan: Plan; show: (tab: Tab) => ReactNode }) {
  // Each stays where it is among the others in the document while it is open: what is moved there would lose its place.
  const [held, setHeld] = useState<Held>(() => ({ tabs, one: plan.one, order: tabs.map(nameOf), gone: [] }));
  if (held.tabs !== tabs || held.one !== plan.one) {
    const { l, r, last } = seen(held.tabs); const were = (held.one ? [last] : [l, r]).filter((tab) => tab !== null); const names = tabs.map(nameOf);
    const gone = held.tabs === tabs || typeof window === 'undefined' || calm() ? [] : were.filter((tab) => !tabs.some((other) => same(other, tab)));
    const kept = [...names, ...gone.map(nameOf)]; setHeld({ tabs, one: plan.one, gone, order: [...held.order.filter((name) => kept.includes(name)), ...names.filter((name) => !held.order.includes(name))] });
  }
  useEffect(() => { if (!held.gone.length) return; const wait = window.setTimeout(() => setHeld((now) => (now === held ? { ...now, gone: [], order: now.order.filter((name) => now.tabs.some((tab) => nameOf(tab) === name)) } : now)), LEAVING); return () => window.clearTimeout(wait); }, [held]);
  const stack = (tab: Tab) => (plan.one ? held.tabs : held.tabs.filter((other) => other.side === tab.side)); const { l, r } = seen(held.tabs); const alone = plan.one || !(l && r);
  return <>{held.order.map((name) => {
    const gone = held.gone.find((tab) => nameOf(tab) === name); const tab = gone ?? held.tabs.find((one) => nameOf(one) === name); if (!tab) return null;
    const own = stack(tab); const level = gone ? 0 : own.length - 1 - own.indexOf(tab);
    return <Activity key={name} mode={level < 2 ? 'visible' : 'hidden'}><Frame tab={tab} plan={plan} alone={alone && !(gone && held.tabs.length > 0 && !plan.one)} standing={gone ? 'gone' : level === 0 ? 'top' : 'under'} order={gone ? 60 : 10 + held.tabs.indexOf(tab)}>{show(tab)}</Frame></Activity>;
  })}</>;
}
