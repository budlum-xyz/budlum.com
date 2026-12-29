/**
 * What somebody makes of the columns. The page gives each its place; whoever
 * takes hold of the line between a tab and the cubes round it draws it wider,
 * narrower, longer or shorter, a cube at a time. One that needs the room of
 * the other pushes that one together, and past what can still be read it has
 * the page for itself: the other waits until there is room again. All of it is
 * kept as long as the page is open, and only for as many cubes as it has then.
 */
import { useSyncExternalStore } from 'react';
import { nameOf, type Named, type Plan } from './tabs.ts';

export type Side = 'l' | 'r';
/** The first cube of a column, and how many it is wide. */
export type Frame = { column: number; wide: number };
export type Frames = { l: Frame | null; r: Frame | null };
/** How somebody drew the column a tab stood in: the newest counts. */
export type Drawn = Frame & { side: Side; /** How many cubes the page had. */ columns: number; n: number; /** It has the page for itself. */ over: boolean };
/** What is written is at least so wide, in the measure of the page. */
const LEAST = 356; /** The buttons stand before this cube. */ const FIRST = 7;
/** A column with more tabs than this keeps its width: everything in all of them would have to be laid out again at every cube. */
export const MOST_WIDE = 2;
/** The least and the most a tab is high, in rows: what goes beyond the page is reached by moving the page. */
export const LEAST_HIGH = 4; const PAGES = 3;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
export const leastOf = ({ cell }: Pick<Plan, 'cell'>) => Math.ceil(LEAST / cell);
const newest = (some: readonly Named[], drawn: ReadonlyMap<string, Drawn>, columns: number) => some.map((tab) => drawn.get(nameOf(tab))).filter((one) => one?.columns === columns).sort((a, b) => (b?.n ?? 0) - (a?.n ?? 0))[0];

/** Where the columns that are seen stand. Without one on the left the other has the page. */
export function frames(plan: Plan, left: readonly Named[] | null, right: readonly Named[], drawn: ReadonlyMap<string, Drawn>): Frames {
  const own: Frames = { l: left && { column: plan.left, wide: plan.beside }, r: { column: plan.right, wide: plan.large } }; if (plan.phone) return own;
  const end = plan.columns - 1; const least = leastOf(plan); const [a, b] = [left ? newest(left, drawn, plan.columns) : undefined, newest(right, drawn, plan.columns)];
  if (!left) { if (!b) return own; const wide = Math.min(b.wide, end - FIRST); return { l: null, r: { column: clamp(b.side === 'r' ? b.column : plan.right, FIRST, end - wide), wide } }; }
  if (!a && !b) return own; const most = end - FIRST - 2 - least;
  if (b && (!a || b.n > a.n)) {
    if (b.side === 'r' && b.over) return { l: null, r: { column: b.column, wide: b.wide } };
    const wide = Math.min(b.wide, most); const column = clamp(b.side === 'r' ? b.column : end - 1 - wide, FIRST + least + 2, end - wide); const room = column - 2 - FIRST; const other = Math.min(a?.wide ?? plan.wide, room);
    return { l: { column: a?.side === 'l' && a.column + other <= column - 2 ? Math.max(FIRST, a.column) : column - 2 - other, wide: other }, r: { column, wide } };
  }
  const lead = a as Drawn; if (lead.side === 'l' && lead.over) return { l: { column: lead.column, wide: lead.wide }, r: null };
  const wide = Math.min(lead.wide, most); const column = clamp(lead.side === 'l' ? lead.column : FIRST, FIRST, end - least - 2 - wide); const from = column + wide + 2; const room = end - from; const other = Math.min(b?.wide ?? plan.wide, room);
  return { l: { column, wide }, r: { column: b?.side === 'r' && b.column >= from && b.column + other <= end ? b.column : from, wide: other } };
}

/** One edge of a column goes to the line before the cube `to`. The other column, where there is one, gives way. */
export function drawOut(plan: Plan, now: Frames, side: Side, edge: Side, to: number, other: boolean): { frames: Frames; over: boolean } {
  const own = now[side]; if (!own) return { frames: now, over: false }; const end = plan.columns - 1; const least = leastOf(plan); let { column, wide } = own;
  if (edge === 'r') wide = clamp(to - column, least, end - column); else { const last = column + wide; column = clamp(to, FIRST, last - least); wide = last - column; }
  const frame = { column, wide }; if (!other) return { frames: { ...now, [side]: frame }, over: false };
  if (side === 'r') { const room = column - 2 - FIRST; if (room < least) return { frames: { l: null, r: frame }, over: true }; const had = now.l ?? { column: FIRST, wide: least }; const beside = Math.min(had.wide, room); return { frames: { l: { column: Math.min(had.column, column - 2 - beside), wide: beside }, r: frame }, over: false }; }
  const from = column + wide + 2; const room = end - from; if (room < least) return { frames: { l: frame, r: null }, over: true }; const had = now.r ?? { column: from, wide: least }; const beside = Math.min(had.wide, room); return { frames: { l: frame, r: { column: clamp(had.column, from, end - beside), wide: beside } }, over: false };
}
/** How high a tab becomes when its lower edge is drawn to the row `to`. */
export const highTo = (plan: Plan, row: number, to: number) => clamp(to - row, LEAST_HIGH, PAGES * plan.rows);

type Kept = { drawn: ReadonlyMap<string, Drawn>; high: ReadonlyMap<string, number> };
let kept: Kept = { drawn: new Map(), high: new Map() }; let turn = 0; const watchers = new Set<() => void>();
const keep = (next: Partial<Kept>) => { kept = { ...kept, ...next }; watchers.forEach((watch) => watch()); };
export const useDrawn = () => useSyncExternalStore((watch) => { watchers.add(watch); return () => { watchers.delete(watch); }; }, () => kept, () => kept);
/** Every tab of a column keeps how it was drawn: whichever of them stays has it. */
export function keepDrawn(plan: Plan, frames_: Frames, side: Side, over: boolean, of: Record<Side, readonly Named[]>) {
  const drawn = new Map(kept.drawn); const other: Side = side === 'l' ? 'r' : 'l';
  for (const one of [other, side]) { const frame = frames_[one]; if (!frame) continue; turn += 1; for (const tab of of[one]) drawn.set(nameOf(tab), { ...frame, side: one, columns: plan.columns, n: turn, over: over && one === side }); } keep({ drawn });
}
export function keepHigh(tab: Named, rows: number | null) { const high = new Map(kept.high); if (rows === null) high.delete(nameOf(tab)); else high.set(nameOf(tab), rows); keep({ high }); }
/** One that has another name now is as large as somebody made it. */
export function goesBy(was: Named, now: Named) { const [from, to] = [nameOf(was), nameOf(now)]; const [drawn, high] = [new Map(kept.drawn), new Map(kept.high)]; const [wide, tall] = [drawn.get(from), high.get(from)]; if (!wide && tall === undefined) return; if (wide) { drawn.delete(from); drawn.set(to, wide); } if (tall !== undefined) { high.delete(from); high.set(to, tall); } keep({ drawn, high }); }
/** As the page has them by itself. */
export function letBe(tabs: readonly Named[]) { const drawn = new Map(kept.drawn); for (const tab of tabs) drawn.delete(nameOf(tab)); keep({ drawn }); }
