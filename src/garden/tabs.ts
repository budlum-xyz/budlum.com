/**
 * The tabs. A page of the garden begins bare: there is the ground, one's own
 * flower and five buttons. What a button opens comes in on the right, and
 * what stood there moves to the left; so there are two at most, and nothing
 * says how many wait behind them. The arrow closes one: whatever is on the
 * left goes back to the right, and the one behind it is there again. Each tab
 * belongs to the button it came out of, however far the way led since, and
 * that button closes them all. Which are open is the address of the page, so
 * the way back undoes the last step.
 *
 * Somebody may take a tab by its arrow and put it under another one: then the
 * two stand in one column, and a column may have as many of them as one likes.
 * Nothing comes under a tab by itself. The next one that waits is there again
 * when all of a column is closed.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { bookRow, cells, type Cells } from '../own/cells.ts';

export const KINDS = ['wallet', 'search', 'mix', 'lists', 'list', 'pick', 'words', 'write', 'me', 'edit', 'settings', 'keys', 'restore', 'space', 'blocks', 'chats', 'group', 'about', 'invite', 'begin', 'found', 'join', 'chat', 'person', 'call', 'picture', 'land', 'talks'] as const;
export type Kind = (typeof KINDS)[number];
/** The five buttons: the sparkle, the glass, and B, U and D. */
export const OWNERS = ['s', 'q', 'b', 'u', 'd'] as const;
export type Owner = (typeof OWNERS)[number];
/** `rest` says which one it is where there are several: a group, a chat, somebody, a post. */
export type Tab = { kind: Kind; rest: string; by: Owner; /** It stands in one column with the one before it in the list, under it. */ under?: true };
export type Named = Pick<Tab, 'kind' | 'rest'>;

/** What each button opens, and which button a tab belongs to when nothing else is said. */
export const FIRST: Record<Owner, Kind> = { s: 'wallet', q: 'search', b: 'mix', u: 'me', d: 'chats' };
export const HOME: Record<Kind, Owner> = { wallet: 's', search: 'q', mix: 'b', lists: 'b', list: 'b', pick: 'b', words: 'b', write: 'b', me: 'u', edit: 'u', settings: 'u', keys: 'u', restore: 'u', space: 'u', blocks: 'u', chats: 'd', group: 'd', about: 'd', invite: 'd', begin: 'd', found: 'd', join: 'd', chat: 'd', person: 'd', call: 'd', picture: 'b', land: 'd', talks: 'd' };
/** Of these there is only one. */
const ONLY: readonly Kind[] = ['wallet', 'search', 'mix', 'lists', 'me', 'edit', 'settings', 'keys', 'restore', 'space', 'chats', 'begin', 'found', 'join', 'call', 'talks'];
/** Nobody goes further back than this: the oldest goes. */
const MOST = 12;

export const same = (a: Named, b: Named) => a.kind === b.kind && a.rest === b.rest;
export const nameOf = ({ kind, rest }: Named) => (rest ? `${kind}=${rest}` : kind);
const isKind = (word: string): word is Kind => (KINDS as readonly string[]).includes(word);
const isOwner = (word: string): word is Owner => (OWNERS as readonly string[]).includes(word);
/** Several things in one `rest`: a garden and what is meant in it. */
export const pair = (garden: string, what: string | number) => `${garden}.${what}`;
export const parts = (rest: string): [garden: string, what: string] => { const at = rest.indexOf('.'); return at < 0 ? [rest, ''] : [rest.slice(0, at), rest.slice(at + 1)]; };

const laid = ({ under: _, ...tab }: Tab, under: boolean): Tab => (under ? { ...tab, under: true } : tab);
/** The columns they stand in, the newest last. `apart` gives each a column of its own: a phone has room for one. */
export function columnsOf(tabs: readonly Tab[], apart = false): Tab[][] { const out: Tab[][] = []; for (const tab of tabs) { const last = out.at(-1); if (tab.under && !apart && last) last.push(tab); else out.push([tab]); } return out; }
/** The same as a list. The first of a column stands under nobody, and whoever waited longest goes when there are too many; the two that are seen stay whole. */
function listed(columns: readonly (readonly Tab[])[]): Tab[] { const all = columns.filter((one) => one.length); while (all.length > 2 && all.reduce((n, one) => n + one.length, 0) > MOST) all.shift(); return all.flatMap((one) => one.map((tab, i) => laid(tab, i > 0))); }
const without = (columns: readonly (readonly Tab[])[], ...gone: Named[]) => columns.map((one) => one.filter((tab) => !gone.some((other) => same(tab, other))));

/**
 * Open one. Out of another tab it comes beside that one, and what was opened
 * out of it before makes room; out of nowhere, or a button, it comes last. A
 * column somebody made is not taken apart for it: it waits behind.
 */
export function opened(tabs: readonly Tab[], next: Named & { by?: Owner }, from: Named | null = null): Tab[] {
  const source = from ? tabs.find((tab) => same(tab, from)) : undefined; const by = next.by ?? source?.by ?? HOME[next.kind]; const tab: Tab = { kind: next.kind, rest: next.rest, by }; const all = columnsOf(tabs);
  if (!source) return listed([...without(all, next), [tab]]);
  const at = all.findIndex((one) => one.includes(source)); const own = all[at]; if (!same(source, next) && own.some((one) => same(one, next))) return [...tabs];
  const chain = (one: readonly Tab[], i: number) => i < at && one.every((other) => other.by === source.by); const goes = (one: readonly Tab[], i: number) => i > at && one.length === 1 && one[0].by === source.by;
  return listed([...without(all.filter((one, i) => i !== at && !chain(one, i) && !goes(one, i)), next), ...without(all.filter(chain), next), ...without([own], next), [tab]]);
}
/** What the arrow does. */
export const closed = (tabs: readonly Tab[], ...gone: Named[]): Tab[] => listed(without(columnsOf(tabs), ...gone));
/** What a button does: open its first tab, or close all that came out of it, seen or not. */
export const pressed = (tabs: readonly Tab[], by: Owner): Tab[] => (tabs.some((tab) => tab.by === by) ? listed(columnsOf(tabs).map((one) => one.filter((tab) => tab.by !== by))) : opened(tabs, { kind: FIRST[by], rest: '', by }));
/** The column on the left stays there when the one beside it is gone, where somebody made it: the one that waited comes in on the right. */
export function stays(before: readonly Tab[], after: readonly Tab[]): Tab[] {
  const [was, now] = [columnsOf(before), columnsOf(after)]; const [left, right] = [was.at(-2), was.at(-1)]; if (!left || !right || now.length < 2) return [...after];
  const last = now[now.length - 1]; if (last.length < 2 || !last.some((tab) => left.some((one) => same(one, tab))) || last.some((tab) => right.some((one) => same(one, tab)))) return [...after]; return listed([...now.slice(0, -2), last, now[now.length - 2]]);
}
/** Somebody puts a tab down in the column of another: `at` says how many of that column's others stay over it. */
export function put(tabs: readonly Tab[], moved: Named, onto: Named, at: number): Tab[] {
  const tab = tabs.find((one) => same(one, moved)); const all = columnsOf(tabs); const to = all.findIndex((one) => one.some((other) => same(other, onto))); if (!tab || to < 0 || (same(moved, onto) && all[to].length === 1)) return [...tabs];
  const wasLeft = to === all.length - 2; const next = without(all, moved); next[to].splice(Math.max(0, Math.min(at, next[to].length)), 0, tab); const left = next.filter((one) => one.length);
  // What it was put into stays on its side: when nothing is left beside it, the next that waits comes there.
  if (wasLeft && left.length < all.length && left.length > 1 && left.at(-1) === next[to]) return listed([...left.slice(0, -2), next[to], left[left.length - 2]]); return listed(left);
}
/** Somebody takes a tab out of its column, and it has one of its own beside it. */
export function apart(tabs: readonly Tab[], moved: Named, side: 'l' | 'r'): Tab[] { const tab = tabs.find((one) => same(one, moved)); const all = columnsOf(tabs); const last = all.at(-1); if (!tab || !last || last.length < 2 || !last.includes(tab)) return [...tabs]; const rest = last.filter((one) => one !== tab); return listed([...all.slice(0, -1), ...(side === 'l' ? [[tab], rest] : [rest, [tab]])]); }

/** The game of a group stands before the page, and what is opened in it comes after it in the list: what the page had open waits until one is back. */
export function halves(tabs: readonly Tab[]): { page: Tab[]; land: Tab | null; inside: Tab[] } { const at = tabs.findIndex((tab) => tab.kind === 'land'); return at < 0 ? { page: [...tabs], land: null, inside: [] } : { page: tabs.slice(0, at), land: tabs[at], inside: tabs.slice(at + 1) }; }
/** What is done to the tabs is done to those that are seen now: in the game to its own. */
const inFront = (tabs: readonly Tab[], change: (some: readonly Tab[]) => readonly Tab[]): Tab[] => { const { page, land, inside } = halves(tabs); return land ? [...page, land, ...change(inside)] : [...change(page)]; };

/** The tabs an address names, the last one opened last. Without a button it says whose they are by themselves. */
export function read(hash: string): Tab[] {
  if (!hash.startsWith('#/')) return []; const found: Tab[] = [];
  for (const part of hash.slice(2).split('/')) {
    const [, under, by, word, value] = /^(\+)?(?:([a-z])\.)?([a-z]+)(?:=(.*))?$/.exec(part) ?? []; if (!word || !isKind(word) || (by !== undefined && !isOwner(by))) continue;
    let rest = ''; try { rest = decodeURIComponent(value ?? ''); } catch { continue; }
    const next = { kind: word, rest: ONLY.includes(word) ? '' : rest }; const { land, inside, page } = halves(found); if (word === 'land' && land) continue;
    if (!(land ? inside : page).some((tab) => same(tab, next))) found.push(laid({ ...next, by: (by as Owner | undefined) ?? HOME[word] }, under !== undefined && (land ? inside : page).length > 0));
  }
  const { page, land, inside } = halves(found); return land ? [...listed(columnsOf(page)), land, ...listed(columnsOf(inside))] : listed(columnsOf(page));
}
export const write = (tabs: readonly Tab[]) => `#/${tabs.map(({ kind, rest, by, under }) => `${under ? '+' : ''}${by}.${kind}${rest ? `=${encodeURIComponent(rest)}` : ''}`).join('/')}`;

const now = () => read(window.location.hash);
/** Another address for where the page is, and no step on the way back. A browser hears that only so often: where it is refused the tabs stay as they are. */
const says = (tabs: readonly Tab[]) => { try { window.history.replaceState(window.history.state, '', write(tabs)); } catch { return; } window.dispatchEvent(new HashChangeEvent('hashchange')); };
const go = (tabs: readonly Tab[]) => { const hash = write(tabs); if (hash !== (window.location.hash || '#/')) window.location.hash = hash; };
/** Whether the page has room for two columns now. */
const two = () => !plan(document.documentElement.clientWidth || window.innerWidth, window.innerHeight).one;
export const open = (kind: Kind, rest = '', from: Named | null = null, by?: Owner) => go(inFront(now(), (tabs) => opened(tabs, { kind, rest, by }, from)));
export const close = (...gone: Named[]) => go(inFront(now(), (tabs) => { const left = closed(tabs, ...gone); return two() ? stays(tabs, left) : left; }));
/** The former names of those that have another one now. */
const former = new Map<string, string>(); export const formerOf = (name: string): string => former.get(name) ?? '';
/** It is the same tab under another name: a chat has one of its own from its first word on. Nobody sees anything of it, and as nobody went anywhere the way back does not lead through it. */
export function renamed(tab: Named, rest: string) { former.set(nameOf({ kind: tab.kind, rest }), nameOf(tab)); says(inFront(now(), became(tab, tab.kind, rest))); }
/** One takes the place of another: whom to write to is chosen, a group is founded. */
export const instead = (gone: Named, kind: Kind, rest = '') => go(inFront(now(), became(gone, kind, rest)));
const became = (gone: Named, kind: Kind, rest: string) => (tabs: readonly Tab[]): Tab[] => { const old = tabs.find((tab) => same(tab, gone)); return old ? listed(columnsOf(tabs).map((one) => one.filter((tab) => tab === old || !same(tab, { kind, rest })).map((tab) => (tab === old ? { ...tab, kind, rest } : tab)))) : tabs.some((tab) => same(tab, { kind, rest })) ? [...tabs] : opened(tabs, { kind, rest }); };
export const press = (by: Owner) => go(inFront(now(), (tabs) => { const next = pressed(tabs, by); return two() && tabs.some((tab) => tab.by === by) ? stays(tabs, next) : next; }));
export const putDown = (moved: Named, onto: Named, at: number) => go(inFront(now(), (tabs) => put(tabs, moved, onto, at)));
export const takeOut = (moved: Named, side: 'l' | 'r') => go(inFront(now(), (tabs) => apart(tabs, moved, side)));
/**
 * What lies over the ground in the game: the lots of a group, and the land all
 * wallets share. Which group it is stays known while its layer is shut. The
 * address says all of it, so a page that is opened again is where it was.
 */
export type Layers = { group: string; garden: boolean; net: boolean };
export const layersOf = (rest: string): Layers => { const [group, word] = parts(rest); return { group, garden: group !== '' && (word === '' || word === 'n'), net: word === 'n' || word === 'o' }; };
export const restOf = ({ group, garden, net }: Layers): string => { const word = garden && group ? (net ? 'n' : '') : net ? 'o' : 'z'; return word ? pair(group, word) : group; };
/** Into the game, and back to the page as it was left. */
export const enterLand = (layers: Layers) => { const { page } = halves(now()); go([...page, { kind: 'land', rest: restOf(layers), by: 'd' }]); };
/** A layer opens or shuts, or another group is chosen. That is no step on the way back: nobody went anywhere. */
export const layLand = (layers: Layers) => { const { page, land, inside } = halves(now()); if (land) says([...page, { ...land, rest: restOf(layers) }, ...inside]); };
export const leaveLand = () => go(halves(now()).page);
/** The address names the game of a group this user is not in: what is seen is the page, and so is what the address says. */
export const forgetLand = () => says(halves(now()).page);
/** One comes by itself: somebody calls. It is no step of this user's, so the way back does not lead through it. */
export function forward(kind: Kind, rest = '') { const tabs = now(); if (tabs.at(-1)?.kind !== kind) says(inFront(tabs, (some) => opened(some, { kind, rest }))); }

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
  const top = rows < 28 ? 2 : 3; const tall = rows - top - 1; const low = Math.max(12, rows - Math.round(rows * 0.39) - 8); const keys = { s: [2, 2], q: [2, 5], b: [2, Math.min(rows - 9, low)], u: [2, Math.min(rows - 6, low + 3)], d: [2, bookRow(rows)] } as const;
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
const sized = (heard: () => void) => { window.addEventListener('resize', heard); return () => window.removeEventListener('resize', heard); };
/** While a page that was written before wakes up it has the size it was written for: what is there is taken over as it is, and laid out for this window right after. */
export function usePlan(): Plan {
  const size = useSyncExternalStore(sized, () => `${document.documentElement.clientWidth || window.innerWidth} ${window.innerHeight}`, () => '1920 1080');
  return useMemo(() => { const [width, height] = size.split(' ').map(Number); return plan(width, height); }, [size]);
}
