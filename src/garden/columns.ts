/**
 * The columns of the garden: the page "bud" of the design file. Several stand
 * side by side, each under its own arrow. The arrow folds one away and stays
 * in its place, pointing down, to open it again. Which are open, and which
 * folded, is the address of the page, so the way back undoes the last step.
 */
import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';

/** From left to right, as the design has them beside each other. */
export const KINDS = [
  'wallet', 'node', 'member', 'words', 'chat', 'draft', 'feed', 'search', 'lists', 'list', 'chats', 'me', 'people', 'invite', 'gardens', 'settings', 'write',
] as const;
export type Kind = (typeof KINDS)[number];
/** `rest` says which one it is where there are several: a chat, a member, a post. */
export type Column = { kind: Kind; rest: string; folded: boolean };

/** More than these are more than anybody looks at: the oldest goes. */
const MOST = 7;
const BASE: Column = { kind: 'feed', rest: '', folded: false };

export const same = (a: Pick<Column, 'kind' | 'rest'>, b: Pick<Column, 'kind' | 'rest'>) => a.kind === b.kind && a.rest === b.rest;
const isKind = (word: string): word is Kind => (KINDS as readonly string[]).includes(word);

/** The columns a page's address names, the newest last. */
export function read(hash: string): Column[] {
  if (!hash.startsWith('#/')) return [BASE];
  const found: Column[] = [];
  for (const part of hash.slice(2).split('/')) {
    const folded = part.startsWith('-'); const word = folded ? part.slice(1) : part; const at = word.indexOf('=');
    const kind = at < 0 ? word : word.slice(0, at);
    let rest = '';
    try { rest = at < 0 ? '' : decodeURIComponent(word.slice(at + 1)); } catch { continue; }
    if (isKind(kind) && !found.some((one) => same(one, { kind, rest }))) found.push({ kind, rest, folded });
  }
  return found.slice(-MOST);
}
export const write = (columns: readonly Column[]) => `#/${columns.map((one) => `${one.folded ? '-' : ''}${one.kind}${one.rest ? `=${encodeURIComponent(one.rest)}` : ''}`).join('/')}`;

const now = () => read(window.location.hash);
const go = (columns: readonly Column[]) => { const hash = write(columns.slice(-MOST)); if (hash !== window.location.hash) window.location.hash = hash; };

/** Open a column, or bring it forward. `instead` closes the one it takes the place of. */
export function open(kind: Kind, rest = '', instead?: Kind) {
  const next = { kind, rest, folded: false };
  go([...now().filter((one) => !same(one, next) && one.kind !== instead), next]);
}
/** What the arrow does: fold a column where it stands. */
export function fold(column: Pick<Column, 'kind' | 'rest'>) { go(now().map((one) => (same(one, column) ? { ...one, folded: true } : one))); }
/** Close one, and its arrow with it. */
export function close(kind: Kind, rest?: string) { go(now().filter((one) => !(one.kind === kind && (rest === undefined || one.rest === rest)))); }
/** What an icon of the rail does: open its column, or close it when the user looks at it. */
export function toggle(kind: Kind, seen: Seen) { if (seen.columns.some((one) => one.kind === kind && !one.folded)) close(kind); else open(kind); }
/** Only the garden's own column. */
export const home = () => go([BASE]);

/** What a column takes up: its width and the gap beside it, and the rail. */
const ROOM = 390;
const RAIL = 96;
/** Under this width it is a phone's page: one column, and the arrows of all beside each other above it. */
const PHONE = 760;
/** On a large screen everything is larger, as it is in the design, whose page is 3820 wide. */
export const scale = (width: number) => (width >= 2300 ? 1.25 : width >= 1700 ? 1.1 : 1);
export const fits = (width: number) => (width < PHONE ? 1 : Math.max(1, Math.min(4, Math.floor((width / scale(width) - RAIL) / ROOM))));

/** What the page shows, from left to right, and whether that is a phone's page. */
export type Seen = { columns: Column[]; one: boolean; newest: Column | null };

/** The newest columns there is room for stand open; those behind them are folded for now. */
export function arrange(columns: readonly Column[], room: number, one = room === 1): Seen {
  const standing = columns.filter((one) => !one.folded).slice(-room);
  const order = (one: Column) => KINDS.indexOf(one.kind);
  const shown = columns.map((one) => ({ ...one, folded: !standing.includes(one) })).sort((a, b) => order(a) - order(b));
  return { columns: shown, one, newest: standing.at(-1) ?? null };
}

/** Let the columns move to their new places, where the browser can. */
function moving(change: () => void) {
  if (!('startViewTransition' in document) || document.visibilityState === 'hidden' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  const move = document.startViewTransition(() => flushSync(change));
  // The next step comes before this one has ended: it is skipped, and that is no fault.
  for (const end of [move.ready, move.finished]) end.catch(() => undefined);
}

/** The width of the page, as it changes. */
export function useWidth(): number {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 0 : window.innerWidth));
  useEffect(() => { const sized = () => setWidth(window.innerWidth); window.addEventListener('resize', sized); return () => window.removeEventListener('resize', sized); }, []);
  return width;
}

export function useColumns(): Seen {
  const [columns, setColumns] = useState<Column[]>(() => (typeof window === 'undefined' ? [BASE] : now()));
  const width = useWidth();
  useEffect(() => {
    const moved = () => moving(() => setColumns(now()));
    window.addEventListener('hashchange', moved); return () => window.removeEventListener('hashchange', moved);
  }, []);
  const room = fits(width); const phone = width < PHONE;
  return useMemo(() => arrange(columns, room, phone), [columns, room, phone]);
}
