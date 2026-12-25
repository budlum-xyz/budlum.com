/**
 * The tabs. There is no first page: a garden is a group, and what one sees of
 * it stands in a tab like everything else. There are two places beside each
 * other, and in each the tabs lie on one another: the last one is seen, and
 * when its arrow closes it the one behind it is there again. Each knows the
 * button it came out of, however far the way led since, and that button
 * closes them all. Which are open is the address of the page, so the way back
 * undoes the last step.
 */
import { useEffect, useMemo, useState } from 'react';

export const KINDS = ['wallet', 'search', 'gardens', 'garden', 'people', 'member', 'invite', 'lists', 'list', 'words', 'write', 'node', 'me', 'settings', 'keys', 'chats', 'chat', 'call'] as const;
export type Kind = (typeof KINDS)[number];
/** The five buttons: the sparkle, the glass, and B, U and D. */
export const OWNERS = ['s', 'q', 'b', 'u', 'd'] as const;
export type Owner = (typeof OWNERS)[number];
export type Side = 'l' | 'r';
/** `rest` says which one it is where there are several: a chat, a member, a post. */
export type Tab = { kind: Kind; rest: string; by: Owner; side: Side };
type Named = Pick<Tab, 'kind' | 'rest'>;

/** What each button opens first, and which button a tab belongs to when nothing else is said. */
export const FIRST: Record<Owner, Kind> = { s: 'wallet', q: 'search', b: 'gardens', u: 'me', d: 'chats' };
export const HOME: Record<Kind, Owner> = { wallet: 's', search: 'q', gardens: 'b', garden: 'b', people: 'b', member: 'b', invite: 'b', lists: 'b', list: 'b', words: 'b', write: 'b', node: 'b', me: 'u', settings: 'u', keys: 'u', chats: 'd', chat: 'd', call: 'd' };
/** Of these there is more than one, or one says more: whose, which, for whom. */
const SEVERAL: readonly Kind[] = ['list', 'people', 'member', 'chat', 'words', 'write'];
/** More than these lie behind each other for nobody: the oldest goes. */
const MOST = 12;

export const same = (a: Named, b: Named) => a.kind === b.kind && a.rest === b.rest;
export const other = (side: Side): Side => (side === 'l' ? 'r' : 'l');
const isKind = (word: string): word is Kind => (KINDS as readonly string[]).includes(word);
const isOwner = (word: string): word is Owner => (OWNERS as readonly string[]).includes(word);

/** The one that is seen in each place, and the last that was opened: a phone shows that one. */
export type Seen = { l: Tab | null; r: Tab | null; last: Tab | null };
export function seen(tabs: readonly Tab[]): Seen {
  const top = (side: Side) => tabs.filter((tab) => tab.side === side).at(-1) ?? null;
  return { l: top('l'), r: top('r'), last: tabs.at(-1) ?? null };
}
/** Two tabs are seen as soon as there are two: where a place is bare, the newest of those behind comes there. */
function settle(tabs: Tab[]): Tab[] {
  const { l, r } = seen(tabs); if (tabs.length < 2 || (l && r)) return tabs;
  const side: Side = l ? 'l' : 'r'; const behind = tabs.filter((tab) => tab.side === side).at(-2);
  return tabs.map((tab) => (tab === behind ? { ...tab, side: other(side) } : tab));
}
/** Where a button puts what it opens: in the bare place, the left one first, or over the one that is there longer. */
function room(tabs: readonly Tab[]): Side {
  const { l, r } = seen(tabs);
  return !l ? 'l' : !r ? 'r' : tabs.indexOf(l) < tabs.indexOf(r) ? 'l' : 'r';
}
/**
 * Open one, or bring it forward. `from` is the tab it is opened in: the new
 * one comes beside that, and belongs to the same button.
 */
export function opened(tabs: readonly Tab[], next: Named & { by?: Owner }, from: Named | null = null): Tab[] {
  const rest = tabs.filter((tab) => !same(tab, next)); const source = from ? tabs.find((tab) => same(tab, from)) : undefined;
  const side = source ? other(source.side) : room(rest);
  return settle([...rest, { kind: next.kind, rest: next.rest, by: next.by ?? source?.by ?? HOME[next.kind], side }]).slice(-MOST);
}
/** What the arrow does. */
export const closed = (tabs: readonly Tab[], ...gone: Named[]): Tab[] => settle(tabs.filter((tab) => !gone.some((one) => same(tab, one))));
/** What a button does: open its first tab, or close all that came out of it, seen or not. */
export function pressed(tabs: readonly Tab[], by: Owner): Tab[] {
  return tabs.some((tab) => tab.by === by) ? settle(tabs.filter((tab) => tab.by !== by)) : opened(tabs, { kind: FIRST[by], rest: '', by });
}

/** What stands there when the page is opened: the gardens, and the one that was open last. */
export const BEGIN: readonly Tab[] = [{ kind: 'gardens', rest: '', by: 'b', side: 'l' }, { kind: 'garden', rest: '', by: 'b', side: 'r' }];
/** The tabs an address names, the last one opened last. Without a place and a button it says where they go by themselves. */
export function read(hash: string): Tab[] {
  if (!hash.startsWith('#/')) return [...BEGIN];
  let found: Tab[] = [];
  for (const part of hash.slice(2).split('/')) {
    const [, side, by, word, value] = /^(?:([lr])\.([a-z])\.)?([a-z]+)(?:=(.*))?$/.exec(part) ?? [];
    if (!word || !isKind(word) || (by !== undefined && !isOwner(by))) continue;
    let rest = ''; try { rest = decodeURIComponent(value ?? ''); } catch { continue; }
    const next = { kind: word, rest: SEVERAL.includes(word) ? rest : '' }; if (found.some((tab) => same(tab, next))) continue;
    found = side ? [...found, { ...next, side: side as Side, by: by as Owner }] : opened(found, next);
  }
  return settle(found).slice(-MOST);
}
export const write = (tabs: readonly Tab[]) => `#/${tabs.map(({ kind, rest, by, side }) => `${side}.${by}.${kind}${rest ? `=${encodeURIComponent(rest)}` : ''}`).join('/')}`;

const now = () => read(window.location.hash);
const go = (tabs: readonly Tab[]) => { const hash = write(tabs); if (hash !== window.location.hash) window.location.hash = hash; };
export const open = (kind: Kind, rest = '', from: Named | null = null) => go(opened(now(), { kind, rest }, from));
export const close = (...gone: Named[]) => go(closed(now(), ...gone));
/** One takes the place of another: what was written is shared, whom to write to is chosen. */
export function instead(gone: Named, kind: Kind, rest = '') { const tabs = now(); const old = tabs.find((tab) => same(tab, gone)); const left = tabs.filter((tab) => !same(tab, gone) && !same(tab, { kind, rest })); go(old ? settle([...left, { kind, rest, by: old.by, side: old.side }]) : opened(left, { kind, rest })); }
export const press = (by: Owner) => go(pressed(now(), by));
/** Another garden is open now: what stood there of the one before is gone. */
export const begin = () => go(BEGIN);
/** One comes over the others by itself. It is no step of this user's, so the way back does not lead through it. */
export function forward(kind: Kind) { const tabs = now(); if (seen(tabs).last?.kind === kind) return; window.history.replaceState(window.history.state, '', write(opened(tabs, { kind, rest: '' }))); window.dispatchEvent(new HashChangeEvent('hashchange')); }

export function useTabs(): Tab[] {
  const [tabs, setTabs] = useState<Tab[]>(() => (typeof window === 'undefined' ? [...BEGIN] : now()));
  useEffect(() => { const moved = () => setTabs(now()); window.addEventListener('hashchange', moved); return () => window.removeEventListener('hashchange', moved); }, []);
  return tabs;
}

/**
 * Where everything stands. The grid is that of the brand's own pages, sixty-
 * four cells wide; its cells are drawn out by less than a hundredth or so, so
 * that none is cut at an edge. Every edge of a tab lies on a line of it: a
 * tab is twenty cells wide, and there are two between the tabs.
 */
export type Plan = {
  width: number; height: number; /** The cell: how wide, and how high. */ cell: number; row: number; columns: number; rows: number; phone: boolean;
  /** One place, or two. */ one: boolean;
  /** In cells: how wide a tab is, the first column of each place and of a tab that stands alone, its first row, and how high it gets at most. */ wide: number; left: number; right: number; middle: number; top: number; tall: number;
};
export function plan(width: number, height: number): Plan {
  const phone = width < 700; const wish = phone ? 24 : Math.min(30, Math.max(21.3, width / 64)); const columns = 2 * Math.max(6, Math.round(width / wish / 2)); const cell = width / columns; const rows = Math.max(10, Math.round(height / cell)); const row = height / rows;
  const common = { width, height, cell, row, columns, rows, phone };
  if (phone) return { ...common, one: true, wide: columns, left: 0, right: 0, middle: 0, top: 2, tall: rows - 2 };
  const top = rows < 24 ? 2 : 3; const tall = rows - top - (rows < 24 ? 1 : 2);
  // The buttons take four cells on the left; where two tabs do not fit beside them, one stands alone.
  const wide = columns >= 50 ? 20 : 2 * Math.floor((columns - 8) / 4); if (wide < 16) { const one = Math.min(22, columns - 8); return { ...common, one: true, wide: one, left: (columns - one) / 2, right: (columns - one) / 2, middle: (columns - one) / 2, top, tall }; }
  const gap = columns >= 46 ? 2 : 1; const left = Math.max(4, Math.floor((columns - 2 * wide - gap) / 2));
  return { ...common, one: false, wide, left, right: left + wide + gap, middle: (columns - wide) / 2, top, tall };
}
/** `written` where the page came with its first look already in it: the size is then asked for once the page is taken over. */
export function usePlan(written = false): Plan {
  const [size, setSize] = useState(() => (written || typeof window === 'undefined' ? [1440, 900] : [window.innerWidth, window.innerHeight]));
  useEffect(() => { const sized = () => setSize([window.innerWidth, window.innerHeight]); sized(); window.addEventListener('resize', sized); return () => window.removeEventListener('resize', sized); }, []);
  return useMemo(() => plan(size[0], size[1]), [size]);
}
