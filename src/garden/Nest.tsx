/**
 * Where the tabs stand. A new one comes in on the right and what was there
 * goes over to the left; when one closes, the other comes back. Those behind
 * are kept as they were left, and nothing shows that they are there.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { calm } from '../own/paint.ts';
import { Everything } from './Trouble';
import { placeOf, TabPlace, type Slot } from './Tab';
import { useLooked } from './session';
import { close, nameOf, open, parts, type Kind, type Plan, type Tab } from './tabs';

/** So many wait as they are; those before them begin anew. */
const KEPT = 5;
/** What asks before there is anything else stands in the middle. */
const ALONE: ReadonlySet<Kind> = new Set<Kind>(['begin']);
const SLIDE = 'cubic-bezier(.32, .72, 0, 1)'; const OUT = 'cubic-bezier(.23, 1, .32, 1)';
type Props = { tabs: readonly Tab[]; plan: Plan; moves: boolean; writes: boolean; onMove: (on: boolean) => void; show: (tab: Tab) => ReactNode };
export function Nest({ tabs, plan, moves, writes, onMove, show }: Props) {
  const nest = useRef<HTMLDivElement>(null); const before = useRef(new Map<string, Slot>()); const [gone, setGone] = useState<Tab[]>([]); const [last, setLast] = useState(tabs);
  const seen = tabs.slice(plan.one ? -1 : -2); const slotOf = (tab: Tab): Slot => { const at = seen.indexOf(tab); return at < 0 ? 'off' : at < seen.length - 1 ? 'l' : ALONE.has(tab.kind) && seen.length === 1 && !plan.one ? 'm' : 'r'; };
  // Whatever closes stays for a moment, to leave.
  if (last !== tabs) { const names = new Set(tabs.map(nameOf)); const left = last.filter((tab) => !names.has(nameOf(tab)) && (before.current.get(nameOf(tab)) ?? 'off') !== 'off'); setLast(tabs); if (left.length || gone.length) setGone([...gone.filter((tab) => !names.has(nameOf(tab))), ...left]); }
  useEffect(() => { if (!gone.length) return; const timer = window.setTimeout(() => setGone([]), 320); return () => window.clearTimeout(timer); }, [gone]);
  const key = tabs.map((tab) => `${nameOf(tab)} ${slotOf(tab)}`).join('|');
  // One of the two is looked at: the new one, or whichever was touched since.
  const [touched, setTouched] = useState<string | null>(null); useEffect(() => setTouched(null), [key]); const looked = seen.find((tab) => nameOf(tab) === touched) ?? seen.at(-1); useLooked(looked ? parts(looked.rest)[0] : '');
  useLayoutEffect(() => {
    const place = nest.current; if (!place) return; const was = before.current; const now = new Map(tabs.map((tab) => [nameOf(tab), slotOf(tab)])); before.current = now; const quiet = calm(); const others = [...was.values()].some((slot) => slot !== 'off');
    for (const one of place.querySelectorAll<HTMLElement>(':scope > [data-tab]')) {
      const name = one.dataset.tab ?? ''; const to = now.get(name); const from = was.get(name); const panel = one.firstElementChild as HTMLElement | null; if (!panel) continue; const play = (frames: Keyframe[], duration: number, easing: string, delay = 0, over?: () => void) => { if (quiet) { over?.(); return; } const run = panel.animate(frames, { duration, easing, delay, fill: 'both' }); run.onfinish = () => { run.cancel(); over?.(); }; };
      if (to === undefined) { if (one.dataset.leaves === undefined) { one.dataset.leaves = ''; play([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: from === 'l' ? 'translateX(-28px)' : 'translateX(30px)' }], 200, OUT, 0, () => { if (one.dataset.leaves !== undefined) one.hidden = true; }); } continue; }
      if (one.dataset.leaves !== undefined) delete one.dataset.leaves; if (to === from) continue;
      if (to === 'off') { if (from) play([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-34px)' }], 180, OUT, 0, () => { if (before.current.get(name) === 'off') one.hidden = true; }); else one.hidden = true; continue; }
      one.hidden = false; if (from === undefined || from === 'off') { if (to === 'l') play([{ opacity: 0, transform: 'translateX(-22px)' }, { opacity: 1, transform: 'none' }], 300, OUT, 300); else if (others) play([{ opacity: 0, transform: 'translateX(38px)' }, { opacity: 1, offset: 0.6 }, { opacity: 1, transform: 'none' }], 440, SLIDE, 200); else play([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], 340, OUT, 200); }
      else { const [[x, y], [column, row]] = [placeOf(from, plan), placeOf(to, plan)]; play([{ transform: `translate(${(x - column) * plan.cell}px, ${(y - row) * plan.row}px)` }, { transform: 'none' }], 500, SLIDE); }
    }
    // Which tab stands where is all that counts here.
  }, [key]);
  const all = [...tabs.slice(-KEPT), ...gone]; const context = useMemo(() => ({ plan, moves, writes, onMove }), [plan, moves, writes]);
  return <div ref={nest} className="nest">{all.map((tab) => { const name = nameOf(tab); const slot = gone.includes(tab) ? 'off' : slotOf(tab); return <div key={name} data-tab={name} className="place" inert={slot === 'off'} onPointerDownCapture={() => setTouched(name)}><TabPlace value={{ ...context, tab, slot, open: (kind, rest = '') => open(kind, rest, tab), close: () => close(tab) }}><Everything name={name}>{show(tab)}</Everything></TabPlace></div>; })}</div>;
}
