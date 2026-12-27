/**
 * The tabs. A page of the garden begins bare: there is the ground, one's own
 * flower and five buttons. What a button opens comes in on the right, and
 * what stood there moves to the left; so there are two at most, and nothing
 * says how many wait behind them. The arrow closes one: whatever is on the
 * left goes back to the right, and the one behind it is there again. Each tab
 * belongs to the button it came out of, however far the way led since, and
 * that button closes them all. Which are open is the address of the page, so
 * the way back undoes the last step.
 */
import { useEffect, useMemo, useState } from 'react';
import { cells, type Cells } from '../own/cells.ts';

export const KINDS = ['wallet', 'search', 'mix', 'lists', 'list', 'pick', 'words', 'write', 'me', 'edit', 'settings', 'keys', 'restore', 'space', 'blocks', 'chats', 'group', 'about', 'invite', 'begin', 'found', 'join', 'chat', 'person', 'call', 'picture'] as const;
export type Kind = (typeof KINDS)[number];
/** The five buttons: the sparkle, the glass, and B, U and D. */
export const OWNERS = ['s', 'q', 'b', 'u', 'd'] as const;
export type Owner = (typeof OWNERS)[number];
/** `rest` says which one it is where there are several: a group, a chat, somebody, a post. */
export type Tab = { kind: Kind; rest: string; by: Owner };
export type Named = Pick<Tab, 'kind' | 'rest'>;

/** What each button opens, and which button a tab belongs to when nothing else is said. */
export const FIRST: Record<Owner, Kind> = { s: 'wallet', q: 'search', b: 'mix', u: 'me', d: 'chats' };
export const HOME: Record<Kind, Owner> = { wallet: 's', search: 'q', mix: 'b', lists: 'b', list: 'b', pick: 'b', words: 'b', write: 'b', me: 'u', edit: 'u', settings: 'u', keys: 'u', restore: 'u', space: 'u', blocks: 'u', chats: 'd', group: 'd', about: 'd', invite: 'd', begin: 'd', found: 'd', join: 'd', chat: 'd', person: 'd', call: 'd', picture: 'b' };
/** Of these there is only one. */
const ONLY: readonly Kind[] = ['wallet', 'search', 'mix', 'lists', 'me', 'edit', 'settings', 'keys', 'restore', 'space', 'chats', 'begin', 'found', 'join', 'call'];
/** Nobody goes further back than this: the oldest goes. */
const MOST = 12;

export const same = (a: Named, b: Named) => a.kind === b.kind && a.rest === b.rest;
export const nameOf = ({ kind, rest }: Named) => (rest ? `${kind}=${rest}` : kind);
const isKind = (word: string): word is Kind => (KINDS as readonly string[]).includes(word);
const isOwner = (word: string): word is Owner => (OWNERS as readonly string[]).includes(word);
/** Several things in one `rest`: a garden and what is meant in it. */
export const pair = (garden: string, what: string | number) => `${garden}.${what}`;
export const parts = (rest: string): [garden: string, what: string] => { const at = rest.indexOf('.'); return at < 0 ? [rest, ''] : [rest.slice(0, at), rest.slice(at + 1)]; };

/**
 * Open one. Out of another tab it comes beside that one, and what was opened
 * out of it before makes room; out of nowhere, or a button, it comes last.
 */
export function opened(tabs: readonly Tab[], next: Named & { by?: Owner }, from: Named | null = null): Tab[] {
  const source = from ? tabs.find((tab) => same(tab, from)) : undefined; const by = next.by ?? source?.by ?? HOME[next.kind]; const tab: Tab = { kind: next.kind, rest: next.rest, by };
  if (!source) return [...tabs.filter((one) => !same(one, next)), tab].slice(-MOST);
  const at = tabs.indexOf(source); const chain = tabs.filter((one, i) => one.by === source.by && i <= at && !same(one, next)); return [...tabs.filter((one) => one.by !== source.by && !same(one, next)), ...chain, tab].slice(-MOST);
}
/** What the arrow does. */
export const closed = (tabs: readonly Tab[], ...gone: Named[]): Tab[] => tabs.filter((tab) => !gone.some((one) => same(tab, one)));
/** What a button does: open its first tab, or close all that came out of it, seen or not. */
export const pressed = (tabs: readonly Tab[], by: Owner): Tab[] => (tabs.some((tab) => tab.by === by) ? tabs.filter((tab) => tab.by !== by) : opened(tabs, { kind: FIRST[by], rest: '', by }));

/** The tabs an address names, the last one opened last. Without a button it says whose they are by themselves. */
export function read(hash: string): Tab[] {
  if (!hash.startsWith('#/')) return []; const found: Tab[] = [];
  for (const part of hash.slice(2).split('/')) {
    const [, by, word, value] = /^(?:([a-z])\.)?([a-z]+)(?:=(.*))?$/.exec(part) ?? []; if (!word || !isKind(word) || (by !== undefined && !isOwner(by))) continue;
    let rest = ''; try { rest = decodeURIComponent(value ?? ''); } catch { continue; }
    const next = { kind: word, rest: ONLY.includes(word) ? '' : rest }; if (!found.some((tab) => same(tab, next))) found.push({ ...next, by: (by as Owner | undefined) ?? HOME[word] });
  }
  return found.slice(-MOST);
}
export const write = (tabs: readonly Tab[]) => `#/${tabs.map(({ kind, rest, by }) => `${by}.${kind}${rest ? `=${encodeURIComponent(rest)}` : ''}`).join('/')}`;

const now = () => read(window.location.hash);
const go = (tabs: readonly Tab[]) => { const hash = write(tabs); if (hash !== (window.location.hash || '#/')) window.location.hash = hash; };
export const open = (kind: Kind, rest = '', from: Named | null = null) => go(opened(now(), { kind, rest }, from));
export const close = (...gone: Named[]) => go(closed(now(), ...gone));
/** One takes the place of another: whom to write to is chosen, a group is founded. */
export function instead(gone: Named, kind: Kind, rest = '') { const tabs = now(); const old = tabs.find((tab) => same(tab, gone)); go(old ? tabs.filter((tab) => !same(tab, { kind, rest })).map((tab) => (tab === old || same(tab, gone) ? { kind, rest, by: old.by } : tab)) : opened(tabs, { kind, rest })); }
export const press = (by: Owner) => go(pressed(now(), by));
/** One comes by itself: somebody calls. It is no step of this user's, so the way back does not lead through it. */
export function forward(kind: Kind, rest = '') { const tabs = now(); if (tabs.at(-1)?.kind === kind) return; window.history.replaceState(window.history.state, '', write(opened(tabs, { kind, rest }))); window.dispatchEvent(new HashChangeEvent('hashchange')); }

export function useTabs(): Tab[] {
  const [tabs, setTabs] = useState<Tab[]>(() => (typeof window === 'undefined' ? [] : now()));
  useEffect(() => { const moved = () => setTabs(now()); window.addEventListener('hashchange', moved); return () => window.removeEventListener('hashchange', moved); }, []);
  return tabs;
}

/** Where everything stands, in cubes. */
export type Plan = Cells & {
  /** One place, or two. */ one: boolean; /** How wide a tab is, the first column of each place, its first row, and how many rows it has at most. */ wide: number; /** How wide the one on the left is while a picture stands beside it, and the one on the right that has the picture. */ beside: number; large: number; left: number; right: number; top: number; tall: number; /** Where a tab stands that is alone in the middle of the page: its first column and row. */ middle: number; high: number;
  /** The first column and row of each button; it takes two by two. */ keys: Record<Owner, readonly [column: number, row: number]>;
};
/** How wide a tab wants to be, and what it is at least, in the measure of the page. */
const WISH = 540; const LEAST = 356;
export function plan(width: number, height: number): Plan {
  const size = cells(width, height); const { columns, rows, cell, phone } = size;
  if (phone) return { ...size, one: true, wide: columns - 2, beside: columns - 2, large: columns - 2, left: 1, right: 1, top: 4, tall: rows - 8, middle: 1, high: 4, keys: { s: [1, 1], q: [columns - 3, 1], b: [columns / 2 - 4, rows - 3], u: [columns / 2 - 1, rows - 3], d: [columns / 2 + 2, rows - 3] } };
  const top = rows < 28 ? 2 : 3; const tall = rows - top - 1; const low = Math.max(12, rows - Math.round(rows * 0.39) - 8); const keys = { s: [2, 2], q: [2, 5], b: [2, Math.min(rows - 9, low)], u: [2, Math.min(rows - 6, low + 3)], d: [2, Math.min(rows - 3, low + 6)] } as const;
  const wish = Math.round(WISH / cell); const wide = Math.min(wish, Math.floor((columns - 11) / 2)); const two = wide * cell >= LEAST; const high = Math.round(rows * 0.222); if (!two) { const one = Math.min(wish, columns - 9); const middle = Math.max(7, Math.round((columns - one) / 2)); return { ...size, one: true, wide: one, beside: one, large: one, left: middle, right: middle, top, tall, middle, high, keys }; }
  const left = Math.max(7, Math.round((columns - 2 * wide - 2) / 2)); return { ...size, one: false, wide, beside: wide, large: wide, left, right: left + wide + 2, top, tall, middle: Math.round((columns - wide) / 2), high, keys };
}
/**
 * The page with a picture in the tab on the right. One that stands up has the
 * width every tab has; one that lies down has more of it, as much as it needs
 * to be as high as the page lets it, and the tab beside it makes room as far
 * as it can still be read.
 */
export function widened(plan: Plan, ratio: number, alone: boolean): Plan {
  const { columns, cell, row, tall, phone } = plan; if (phone) return ratio > 1.05 ? { ...plan, large: columns, right: 0, left: 0 } : plan;
  const wish = ratio <= 1 ? plan.wide : Math.ceil(((tall - 3) * row * ratio) / cell) + 2; const first = 7; const most = columns - first - 2;
  if (plan.one || alone) { const large = Math.max(plan.wide, Math.min(wish, most)); return { ...plan, large, right: Math.max(first, plan.one ? Math.round((columns - large) / 2) : Math.min(plan.right, columns - 2 - large)) }; }
  const least = most - 2 - plan.wide >= plan.wide * 1.5 ? plan.wide : Math.min(plan.wide, Math.ceil(LEAST / cell)); const large = Math.max(plan.wide, Math.min(wish, most - 2 - least)); const beside = Math.max(least, Math.min(plan.wide, most - 2 - large)); const left = Math.max(first, Math.round((columns - large - beside - 2) / 2)); return { ...plan, large, beside, left, right: left + beside + 2 };
}
export function usePlan(): Plan {
  const [size, setSize] = useState(() => (typeof window === 'undefined' ? [1920, 1080] : [document.documentElement.clientWidth || window.innerWidth, window.innerHeight]));
  useEffect(() => { const sized = () => setSize((before) => { const next = [document.documentElement.clientWidth || window.innerWidth, window.innerHeight]; return next[0] === before[0] && next[1] === before[1] ? before : next; }); sized(); window.addEventListener('resize', sized); return () => window.removeEventListener('resize', sized); }, []);
  return useMemo(() => plan(size[0], size[1]), [size]);
}
