/**
 * Where the tabs stand. A new one comes in on the right and what was there
 * goes over to the left; when one closes, the other comes back. Those behind
 * are kept as they were left, and nothing shows that they are there.
 *
 * Somebody can take a tab by its arrow, hold it, and put it down under another
 * one: a column has as many of them as one likes, and the page is as long as
 * its longest column. Then the whole page moves, cube by cube, and never one
 * tab alone. The line round a tab is taken hold of as well: it goes to the
 * next cube, and the next, as far as the hand does.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Pressed, type ReactNode } from 'react';
import { stage } from '../own/Ground.tsx';
import { writeHoles } from '../own/ground.ts';
import { calm } from '../own/paint.ts';
import { Sign } from '../own/Sign.tsx';
import { drawOut, frames, highTo, keepDrawn, keepHigh, letBe, MOST_WIDE, useDrawn, type Side } from './columns.ts';
import { useRoll } from './roll.ts';
import { Everything } from './Trouble';
import { TabPlace, type Box, type Edge, type Slot } from './Tab';
import { useLooked } from './session';
import { close, columnsOf, formerOf, nameOf, open, parts, putDown, same, takeOut, type Kind, type Plan, type Tab } from './tabs';

/** So many wait as they are; those before them begin anew. */
const KEPT = 5;
/** What asks before there is anything else stands in the middle. */
const ALONE: ReadonlySet<Kind> = new Set<Kind>(['begin']);
/** How high one is taken to be until it says so itself, and the row of the ground that stays between two in a column. */
const GUESS = 9; const BETWEEN = 1;
/** Held for so long, or moved so far, a tab is taken up and not closed. */
const HOLDS = 260; const MOVES = 7;
const SLIDE = 'cubic-bezier(.32, .72, 0, 1)'; const OUT = 'cubic-bezier(.23, 1, .32, 1)';
type Stands = { slot: Slot; box: Box };
/** Where one that is carried would be put down: into the column of `onto`, under so many of its others; or beside it, in a column of its own. */
type Drop = { onto: Tab; at: number } | { side: Side };
type Props = { tabs: readonly Tab[]; plan: Plan; moves: boolean; writes: boolean; onMove: (on: boolean) => void; show: (tab: Tab) => ReactNode };
export function Nest({ tabs, plan, moves, writes, onMove, show }: Props) {
  const nest = useRef<HTMLDivElement>(null); const before = useRef(new Map<string, Stands>()); const order = useRef<string[]>([]); const [gone, setGone] = useState<Tab[]>([]); const [last, setLast] = useState(tabs); const { drawn, high } = useDrawn(); const [rows, setRows] = useState<ReadonlyMap<string, number>>(new Map()); const [carried, setCarried] = useState<{ tab: Tab; name: string; column: number; row: number } | null>(null);
  const columns = columnsOf(tabs, plan.phone); const right = columns.at(-1) ?? []; const left = plan.one ? null : columns.at(-2) ?? null; const stood = frames(plan, left, right, drawn);
  // Where each of them stands, one under the other, and how long the page is with them.
  const stands = new Map<string, Stands>(); let end = 0; const middle = !plan.one && columns.length === 1 && right.length === 1 && ALONE.has(right[0].kind);
  for (const [some, side] of [[left, 'l'], [right, 'r']] as const) {
    const frame = middle ? { column: plan.middle, wide: plan.wide } : stood[side]; if (!some || !frame) continue; let row = middle ? plan.high : plan.top; const wider = !plan.phone && !middle && some.length <= MOST_WIDE;
    for (const tab of some) { const name = nameOf(tab); const set = plan.phone ? null : high.get(name) ?? null; stands.set(name, { slot: middle ? 'm' : side, box: { column: frame.column, row, wide: frame.wide, tall: set ?? plan.tall - (middle ? plan.high - plan.top : 0), set, edges: { l: wider, r: wider, low: !plan.phone && !middle } } }); row += (rows.get(name) ?? rows.get(formerOf(name)) ?? GUESS) + BETWEEN; } end = Math.max(end, row - BETWEEN);
  }
  const roll = useRoll(nest, plan.phone ? 0 : Math.max(0, end + 1 - plan.rows), plan, onMove); const seen = tabs.filter((tab) => stands.has(nameOf(tab)));
  // Whatever closes stays for a moment, to leave.
  if (last !== tabs) { const names = new Set(tabs.map(nameOf)); const leaves = last.filter((tab) => !names.has(nameOf(tab)) && (before.current.get(nameOf(tab))?.slot ?? 'off') !== 'off'); setLast(tabs); if (leaves.length || gone.length) setGone([...gone.filter((tab) => !names.has(nameOf(tab))), ...leaves]); }
  useEffect(() => { if (!gone.length) return; const timer = window.setTimeout(() => setGone([]), 320); return () => window.clearTimeout(timer); }, [gone]);
  const key = columns.map((some, i) => some.map((tab) => `${nameOf(tab)} ${stands.get(nameOf(tab))?.slot ?? 'off'} ${i}`).join('+')).join('|');
  // One of them is looked at: the new one, or whichever was touched since.
  const [touched, setTouched] = useState<string | null>(null); useEffect(() => setTouched(null), [key]); const looked = seen.find((tab) => nameOf(tab) === touched) ?? seen.at(-1); useLooked(looked ? parts(looked.rest)[0] : '');
  useLayoutEffect(() => {
    const place = nest.current; if (!place) return; const was = before.current; const quiet = calm(); const others = [...was.values()].some(({ slot }) => slot !== 'off'); const known = new Set(tabs.map(nameOf)); const renamed = new Set(tabs.map((tab) => formerOf(nameOf(tab))));
    for (const one of place.querySelectorAll<HTMLElement>(':scope > [data-tab]')) {
      const name = one.dataset.tab ?? ''; const to = known.has(name) ? stands.get(name)?.slot ?? 'off' : undefined; /* One that has another name now stands where it stood. */ const had = was.get(name) ?? was.get(formerOf(name)); const from = had?.slot; const panel = one.firstElementChild as HTMLElement | null; if (!panel) continue; const play = (steps: Keyframe[], duration: number, easing: string, delay = 0, over?: () => void) => { if (quiet) { over?.(); return; } const run = panel.animate(steps, { duration, easing, delay, fill: 'both' }); run.onfinish = () => { run.cancel(); over?.(); }; };
      if (to === undefined) { if (renamed.has(name)) { one.dataset.leaves = ''; one.hidden = true; } else if (one.dataset.leaves === undefined) { one.dataset.leaves = ''; play([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: from === 'l' ? 'translateX(-28px)' : 'translateX(30px)' }], 200, OUT, 0, () => { if (one.dataset.leaves !== undefined) one.hidden = true; }); } continue; }
      if (one.dataset.leaves !== undefined) delete one.dataset.leaves;
      if (to === 'off') { if (from === 'off') continue; if (from) play([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(-34px)' }], 180, OUT, 0, () => { if ((before.current.get(name)?.slot ?? 'off') === 'off') one.hidden = true; }); else one.hidden = true; continue; }
      one.hidden = false; const now = stands.get(name)?.box; if (!now) continue;
      if (from === undefined || from === 'off') { if (to === 'l') play([{ opacity: 0, transform: 'translateX(-22px)' }, { opacity: 1, transform: 'none' }], 300, OUT, 300); else if (others) play([{ opacity: 0, transform: 'translateX(38px)' }, { opacity: 1, offset: 0.6 }, { opacity: 1, transform: 'none' }], 440, SLIDE, 200); else play([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], 340, OUT, 200); }
      else { const [dx, dy] = [((had?.box.column ?? now.column) - now.column) * plan.cell, ((had?.box.row ?? now.row) - now.row) * plan.row]; if (dx || dy) play([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], 500, SLIDE); }
    }
    // Which tab stands where is all that counts here.
  }, [key]);
  // What it was a moment ago is known when something changes.
  useLayoutEffect(() => { const now = new Map<string, Stands>(); for (const tab of tabs) { const name = nameOf(tab); const one = stands.get(name) ?? { slot: 'off' as const, box: before.current.get(name)?.box ?? lying(plan) }; now.set(name, one); } for (const tab of gone) { const name = nameOf(tab); const had = before.current.get(name); if (had && !now.has(name)) now.set(name, { ...had, slot: 'off' }); } before.current = now; });
  // One that has just come, or was put somewhere, is there to be seen.
  const shifted = useRef<string | null>(null); const newest = useRef(new Set<string>()); useEffect(() => { const had = newest.current; newest.current = new Set(seen.map(nameOf)); const one = seen.find((tab) => nameOf(tab) === shifted.current) ?? seen.filter((tab) => !had.has(nameOf(tab))).at(-1); shifted.current = null; const box = one && stands.get(nameOf(one))?.box; if (box) roll.show(box.row, box.row + 6); }, [key]);

  /** Everything that a hand on a tab needs to know, as it is now. */
  const now = useRef({ plan, left, right, stood, stands, rows, two: columns.length > 1 && !plan.one }); now.current = { plan, left, right, stood, stands, rows, two: columns.length > 1 && !plan.one };
  const onRows = useCallback((name: string, high_: number) => setRows((all) => (all.get(name) === high_ ? all : new Map(all).set(name, high_))), []);
  const take = useCallback((event: Pressed<HTMLElement>, tab: Tab) => {
    const { plan: page } = now.current; if (page.phone || event.button !== 0) return; const button = event.currentTarget; const { pointerId, clientX: x0, clientY: y0 } = event; const name = button.closest('.tab')?.getAttribute('aria-label') ?? ''; let on = false; let drop: Drop | null = null; let at = [x0, y0]; let near = 0; let moved = false;
    /** Between which of a column's others it would lie now, and the row of the ground that says so. */
    const find = (x: number, y: number): { drop: Drop; column: number; row: number; wide: number } | null => {
      const { left: l, right: r, stood: frames_, stands: all, rows: known, two, plan: { cell, row, top, one } } = now.current; const [c, high_] = [Math.floor(x / cell), y / row + roll.at()];
      for (const [some, side] of [[l, 'l'], [r, 'r']] as const) {
        const frame = frames_[side]; if (!some || !frame || c < frame.column - 1 || c > frame.column + frame.wide) continue; const others = some.filter((other) => !same(other, tab)); if (!others.length) return null; const box = (other: Tab) => { const { row: from = top } = all.get(nameOf(other))?.box ?? {}; return [from, from + (known.get(nameOf(other)) ?? GUESS)]; };
        const under = others.filter((other) => { const [from, to] = box(other); return (from + to) / 2 < high_; }).length; if (some.findIndex((other) => same(other, tab)) === under) return null; return { drop: { onto: others[0], at: under }, column: frame.column, row: under ? box(others[under - 1])[1] : top - 1, wide: frame.wide };
      }
      const frame = frames_.r; if (one || two || !frame || !r || r.length < 2 || !r.some((other) => same(other, tab))) return null; const side = c < frame.column ? 'l' : 'r'; const wide = Math.min(page.wide, side === 'l' ? frame.column - 8 : page.columns - frame.column - frame.wide - 2); return wide < 4 ? null : { drop: { side }, column: side === 'l' ? frame.column - 1 - wide : frame.column + frame.wide + 1, row: top, wide };
    };
    const place = () => { const [x, y] = at; const found = find(x, y); drop = found?.drop ?? null; stage.rest(found ? Array.from({ length: found.wide }, (_, i) => [found.column + i, found.row - Math.round(roll.at()), 1] as const) : []); setCarried({ tab, name, column: Math.floor(x / page.cell) - 1, row: Math.floor(y / page.row) }); };
    const begin = () => { if (on || now.current.stands.size < 2) return; on = true; window.clearTimeout(hold); button.setPointerCapture(pointerId); document.documentElement.dataset.holds = 'press'; near = window.setInterval(() => { const by = at[1] > window.innerHeight - 56 ? 1 : at[1] < 40 ? -1 : 0; if (by) roll.by(by); /* While the page goes on, another place comes under the hand. */ const moves_ = by !== 0 || roll.moves(); if (moves_ || moved) place(); moved = moves_; }, 130); place(); };
    const hold = window.setTimeout(begin, HOLDS); const move = (one: PointerEvent) => { if (one.pointerId !== pointerId) return; at = [one.clientX, one.clientY]; if (!on && Math.hypot(one.clientX - x0, one.clientY - y0) > MOVES) begin(); if (on) place(); };
    const over = (one: PointerEvent | KeyboardEvent) => {
      if (one instanceof KeyboardEvent ? one.key !== 'Escape' || !on : one.pointerId !== pointerId) return; const down = one.type === 'pointerup' ? drop : null; if (one instanceof KeyboardEvent) one.preventDefault(); window.clearTimeout(hold); window.clearInterval(near); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', over); window.removeEventListener('pointercancel', over); window.removeEventListener('keydown', over, true); if (!on) return;
      // It was carried: that is no press, and closes nothing.
      const press = (click: Event) => { click.stopPropagation(); click.preventDefault(); }; button.addEventListener('click', press, { capture: true, once: true }); const freed = () => window.setTimeout(() => button.removeEventListener('click', press, { capture: true }), 0); /* Broken off with a key, the hand is still down: its click comes later. */ if (one instanceof KeyboardEvent) window.addEventListener('pointerup', freed, { once: true }); else freed(); delete document.documentElement.dataset.holds; stage.rest([]); setCarried(null); if (!down) return; if ('side' in down) takeOut(tab, down.side); else putDown(tab, down.onto, down.at);
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', over); window.addEventListener('pointercancel', over); window.addEventListener('keydown', over, true);
  }, [roll]);
  /** The edge of a tab goes along with the hand, from cube to cube. */
  const pull = useCallback((event: Pressed<HTMLElement>, tab: Tab, edge: Edge) => {
    if (event.button !== 0) return; event.preventDefault(); const { plan: page, stands: all, stood: from, left: l, right: r, two } = now.current; const one = all.get(nameOf(tab)); if (!one || one.slot === 'off' || one.slot === 'm') return; const side = one.slot; const grip = event.currentTarget; const { pointerId } = event; grip.setPointerCapture(pointerId); document.documentElement.dataset.holds = edge === 'low' ? 'tall' : 'wide'; grip.dataset.held = ''; let was: number | null = null;
    const move = (at: PointerEvent) => {
      const to = edge === 'low' ? Math.round(at.clientY / page.row + roll.at()) : Math.round(at.clientX / page.cell); if (to === was) return; was = to; if (edge === 'low') { keepHigh(tab, highTo(page, one.box.row, to)); return; }
      const { frames: next, over } = drawOut(page, from, side, edge, to, two); keepDrawn(page, next, side, over, { l: l ?? [], r });
    };
    const over = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', over); grip.removeEventListener('pointercancel', over); delete document.documentElement.dataset.holds; delete grip.dataset.held; }; grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', over); grip.addEventListener('pointercancel', over);
  }, [roll]);
  /** The same with the keys: so many cubes wider, and so many rows higher. */
  const size = useCallback((tab: Tab, wider: number, higher: number) => {
    const { plan: page, stands: all, stood: from, rows: known, left: l, right: r, two } = now.current; const one = all.get(nameOf(tab)); if (!one || one.slot === 'off' || one.slot === 'm') return; const { box, slot: side } = one;
    if (higher && box.edges.low) keepHigh(tab, highTo(page, box.row, box.row + (box.set ?? known.get(nameOf(tab)) ?? GUESS) + higher)); if (wider && box.edges.r) { const { frames: next, over } = drawOut(page, from, side, 'r', box.column + box.wide + wider, two); keepDrawn(page, next, side, over, { l: l ?? [], r }); }
  }, []);
  /** Pressed twice, an edge is again where the page has it by itself. */
  const free = useCallback((tab: Tab, edge: Edge) => { if (edge === 'low') keepHigh(tab, null); else letBe([...(now.current.left ?? []), ...now.current.right]); }, []);
  /** The same without a mouse: under the one beside it, or up in its column. */
  const shift = useCallback((tab: Tab, by: 1 | -1) => { const { left: l, right: r } = now.current; const own = [l, r].find((some) => some?.some((other) => same(other, tab))); const other = own === r ? l : r; if (!own) return; shifted.current = nameOf(tab); const at = own.findIndex((one) => same(one, tab)); if (own.length > 1 && at + by >= 0 && at + by < own.length) putDown(tab, own.find((one) => !same(one, tab)) as Tab, at + by); else if (by > 0 && other?.length) putDown(tab, other[0], other.length); }, []);

  // They stay where they are in the document wherever they go on the page: moved there, one would forget how far it was read.
  const waiting = tabs.filter((tab) => !stands.has(nameOf(tab))).slice(-KEPT); const all = new Map([...tabs.filter((tab) => stands.has(nameOf(tab)) || waiting.includes(tab)), ...gone].map((tab) => [nameOf(tab), tab])); order.current = [...order.current.filter((name) => all.has(name)), ...[...all.keys()].filter((name) => !order.current.includes(name))];
  const context = useMemo(() => ({ plan, moves, writes, onMove, onRows, take, pull, free, shift, size }), [plan, moves, writes, onMove, onRows, take, pull, free, shift, size]);
  return <><div ref={nest} className="nest">{order.current.map((name) => { const tab = all.get(name) as Tab; const { slot, box } = gone.includes(tab) ? { slot: 'off' as const, box: before.current.get(name)?.box ?? lying(plan) } : stands.get(name) ?? { slot: 'off' as const, box: before.current.get(name)?.box ?? lying(plan) }; return <div key={name} data-tab={name} className={`place${carried && same(carried.tab, tab) ? ' is-carried' : ''}`} inert={slot === 'off'} onPointerDownCapture={() => setTouched(name)}><TabPlace value={{ ...context, tab, slot, box, open: (kind, rest = '') => open(kind, rest, tab), close: () => close(tab) }}><Everything name={name}>{show(tab)}</Everything></TabPlace></div>; })}</div>
    {carried && <div className="carried" aria-hidden="true" data-hole={writeHoles([[carried.column, carried.row - 1, 7, 2]])} style={{ left: `calc(var(--c) * ${carried.column})`, top: `calc(var(--r) * ${carried.row - 1})` }}><Sign name="fold" size={21} /><strong>{carried.name}</strong></div>}</>;
}
const lying = (plan: Plan): Box => ({ column: plan.right, row: plan.top, wide: plan.wide, tall: plan.tall, set: null, edges: { l: false, r: false, low: false } });
