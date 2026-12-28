/**
 * What the blender is there for: the mixes one makes oneself. They stand before
 * everything that was shared, each with who is in it, and a plus for the next.
 * A post is held, and taken up: what goes along with the hand is the face of
 * whoever shared it, as if they were taken by the hand themselves. The mixes
 * come to meet it, it falls into one, and that one is stirred.
 */
import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as Pressed, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { stage } from '../own/Ground.tsx';
import { calm } from '../own/paint.ts';
import { Sign } from '../own/Sign.tsx';
import { call, LocalError } from './local';
import { called, Face, useKnown } from './People';
import { pair } from './tabs';
import type { List, Person, Post } from './types';
import { useReason, useWords } from './words';

/** A post somebody holds, and whose it is. */
type Held = { garden: string; post: Post };
let held: Held | null = null; let stirred: { key: string; n: number } | null = null; /** What did not get into a list, and why: it can be tried again. */ let missed: { garden: string; list: number; post: Post; key: string; code: string } | null = null; const watchers = new Set<() => void>(); const tell = () => watchers.forEach((watch) => watch()); const watch = (on: () => void) => { watchers.add(on); return () => { watchers.delete(on); }; };
export const useHeldPost = () => useSyncExternalStore(watch, () => held, () => null); const useStirred = () => useSyncExternalStore(watch, () => stirred, () => null); const useMissed = () => useSyncExternalStore(watch, () => missed, () => null);
/** What a post falls into when it is let go over the plus. */
const asks = new Set<(one: Held) => void>();
const HOLDS = 300; const MOVES = 8; /** How large the face is that goes along, and how far over a finger, which would hide it. */ const SIDE = 46; const OVER = 34;
const ghost = () => document.querySelector<HTMLElement>('.held-face'); const under = (x: number, y: number) => document.elementsFromPoint(x, y).map((one) => one.closest<HTMLElement>('[data-into]')).find(Boolean) ?? null;
const into = async (garden: string, list: number, post: Post, key: string) => { missed = null; try { await call('list.add', { garden, list, post: post.id }); stirred = { key, n: (stirred?.n ?? 0) + 1 }; } catch (wrong) { missed = { garden, list, post, key, code: wrong instanceof LocalError ? wrong.code : 'error' }; } tell(); };

/** A hand on a post. Held for a moment it takes it up; with a mouse on the face it is enough to pull. */
export function takeUp(event: Pressed<HTMLElement>, one: Held) {
  if (event.button !== 0 || held || !(event.target instanceof Element)) return; const box = event.currentTarget; const { target, pointerId, pointerType, clientX: x0, clientY: y0 } = event; if (target.closest('input, textarea, video, .post-signs, .post-doings, a')) return; const face = target.closest('.by, .picture') !== null; const touch = pointerType === 'touch'; let on = false; let at = [x0, y0]; let over: HTMLElement | null = null; let roll = 0;
  const show = () => { const one_ = ghost(); if (one_) one_.style.translate = `${at[0] - SIDE / 2}px ${at[1] - SIDE / 2 - (touch ? OVER : 0)}px`; const next = under(at[0], at[1] - (touch ? OVER : 0)); if (next === over) return; over?.classList.remove('is-over'); over = next?.dataset.garden === one.garden || next?.dataset.into === 'new' ? next : null; over?.classList.add('is-over'); if (over) navigator.vibrate?.(5); };
  const begin = () => { if (on) return; on = true; window.clearTimeout(hold); window.getSelection()?.removeAllRanges(); held = one; tell(); document.documentElement.dataset.holds = 'press'; navigator.vibrate?.(10); requestAnimationFrame(show); const shelf = document.querySelector<HTMLElement>('.shelf-row'); roll = window.setInterval(() => { const own = shelf?.getBoundingClientRect(); if (!shelf || !own || at[1] < own.top - 20 || at[1] > own.bottom + 40) return; const by = at[0] > own.right - 34 ? 9 : at[0] < own.left + 34 ? -9 : 0; if (by) { shelf.scrollLeft += by; show(); } }, 16); };
  const hold = window.setTimeout(begin, HOLDS); const move = (now: PointerEvent) => { if (now.pointerId !== pointerId) return; at = [now.clientX, now.clientY]; if (!on && Math.hypot(at[0] - x0, at[1] - y0) > MOVES) { if (face && !touch) begin(); else { window.clearTimeout(hold); end(); return; } } if (on) show(); };
  // A finger that has taken something up moves that, and not the page.
  const still = (now: TouchEvent) => { if (on && now.cancelable) now.preventDefault(); }; const no = (now: Event) => now.preventDefault();
  const end = () => { window.clearTimeout(hold); window.clearInterval(roll); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', lift); window.removeEventListener('pointercancel', lift); window.removeEventListener('keydown', lift, true); document.removeEventListener('touchmove', still); box.removeEventListener('dragstart', no); box.removeEventListener('contextmenu', no); };
  const lift = (now: PointerEvent | KeyboardEvent) => {
    if (now instanceof KeyboardEvent ? now.key !== 'Escape' || !on : now.pointerId !== pointerId) return; if (now instanceof KeyboardEvent) now.preventDefault(); end(); if (!on) return; delete document.documentElement.dataset.holds; const press = (click: Event) => { click.stopPropagation(); click.preventDefault(); }; window.addEventListener('click', press, { capture: true, once: true }); const freed = () => window.setTimeout(() => window.removeEventListener('click', press, { capture: true }), 0); /* Broken off with a key, the hand is still down: its click comes later. */ if (now instanceof KeyboardEvent) window.addEventListener('pointerup', freed, { once: true }); else freed();
    const place = now.type === 'pointerup' ? over : null; over?.classList.remove('is-over'); const own = ghost(); const gone = () => { held = null; tell(); }; if (!place) { if (own && !calm()) own.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.6 }], { duration: 180, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'both' }).onfinish = gone; else gone(); return; }
    // It falls into the mix, and the ground feels it.
    const to = (place.querySelector('.mix-cover') ?? place).getBoundingClientRect(); const fall = () => { gone(); const size = stage.size(); if (size) stage.wave(to.left / size.cell + to.width / size.cell / 2, to.top / size.row + to.height / size.row / 2); }; if (place.dataset.into === 'new') { gone(); asks.forEach((ask) => ask(one)); return; }
    void into(one.garden, Number(place.dataset.into), one.post, pair(one.garden, place.dataset.into ?? '')); if (!own || calm()) { fall(); return; } const from = own.getBoundingClientRect(); own.animate([{ transform: 'none' }, { transform: `translate(${(to.left + to.width / 2 - from.left - SIDE / 2) * 0.6}px, ${to.top - from.top - SIDE * 0.9}px) rotate(-16deg)`, offset: 0.5, easing: 'cubic-bezier(.6, 0, .85, .45)' }, { transform: `translate(${to.left + to.width / 2 - from.left - SIDE / 2}px, ${to.top + to.height / 2 - from.top - SIDE / 2}px) scale(.36) rotate(20deg)`, opacity: 0.9 }], { duration: 380, easing: 'cubic-bezier(.23, 1, .32, 1)', fill: 'both' }).onfinish = fall;
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', lift); window.addEventListener('pointercancel', lift); window.addEventListener('keydown', lift, true); document.addEventListener('touchmove', still, { passive: false }); box.addEventListener('dragstart', no); box.addEventListener('contextmenu', no);
}

type Listed = { garden: string; list: List }; type Wanted = Held & { name: string; had: ReadonlySet<string> };
type Props = { lists: readonly Listed[]; /** Everything that is known of what was shared, to say who is in a mix. */ posts: readonly { garden: string; post: Post }[]; cover: (one: Listed) => ReactNode; onOpen: (one: Listed) => void; /** A form for a new one. */ make: (done: (name?: string) => void, garden: string | null) => ReactNode };
/** The mixes, one beside the other. While a post is carried they are over everything in the tab, however far it was read. */
export function Shelf({ lists, posts, cover, onOpen, make }: Props) {
  const { t } = useWords(); const now = useHeldPost(); const known = useKnown(); const turns = useStirred(); const reason = useReason(); const failed = useMissed(); /** The form that is open: for what was let go over the plus, or for nothing yet. */ const [makes, setMakes] = useState<{ n: number; post: Held | null } | null>(null); /** What waits for a list that is on its way: its name, and which lists there were before it. */ const [wanted, setWanted] = useState<readonly Wanted[]>([]); const there = useRef<ReadonlySet<string>>(new Set()); there.current = new Set(lists.map((one) => pair(one.garden, one.list.id)));
  useEffect(() => { const ask = (post: Held) => setMakes((was) => ({ n: (was?.n ?? 0) + 1, post })); asks.add(ask); return () => { asks.delete(ask); }; }, []);
  // What was let go over the plus goes into the new one as soon as that is there.
  useEffect(() => { for (const one of wanted) { const found = lists.find(({ garden, list }) => garden === one.garden && list.name === one.name && !one.had.has(pair(garden, list.id))); if (!found) continue; setWanted((all) => all.filter((other) => other !== one)); void into(found.garden, found.list.id, one.post, pair(found.garden, found.list.id)); return; } }, [wanted, lists]);
  const who = ({ garden, list }: Listed): Person[] => { const out = new Map<string, Person>(); for (const one of posts) if (one.garden === garden && list.posts.includes(one.post.id)) out.set(one.post.author.address, known.get(one.post.author.address) ?? one.post.author); return [...out.values()].slice(0, 3); };
  /** Each form knows what it was opened for: an answer that comes late closes no other one, and takes nothing of it. */
  const form = useMemo(() => { if (!makes) return null; const { post } = makes; const had = there.current; return { garden: post?.garden ?? null, done: (name?: string) => { setMakes((now_) => (now_ === makes ? null : now_)); if (name && post) setWanted((all) => [...all, { ...post, name, had }]); } }; }, [makes]);
  return <div className={`shelf${now ? ' is-met' : ''}${lists.length ? '' : ' is-bare'}`}><ul className="shelf-row" aria-label={t('lists.shelf')}>{lists.map((one) => { const key = pair(one.garden, one.list.id); const has = now !== null && one.garden === now.garden; const inside = now !== null && one.list.posts.includes(now.post.id); return <li key={key}><button type="button" className={`mix-of${now && !has ? ' is-other' : ''}${inside ? ' is-in' : ''}`} data-into={one.list.id} data-garden={one.garden} aria-label={`${one.list.name}, ${t('lists.count', { count: one.list.count })}`} title={now && has ? t('lists.into', { name: one.list.name }) : one.list.name} onClick={() => onOpen(one)}>
      <span key={turns?.key === key ? turns.n : 0} className={`mix-cover${turns?.key === key ? ' is-stirred' : ''}`}>{cover(one)}<span className="mix-who">{who(one).map((person) => <Face key={person.address} who={person} size={19} />)}</span></span><strong>{one.list.name}</strong><small>{one.list.count}</small></button></li>; })}
    <li><button type="button" className="mix-of is-new" data-into="new" aria-expanded={makes !== null} aria-label={t('lists.new')} title={now ? t('lists.intoNew') : t('lists.new')} onClick={() => setMakes(makes ? null : { n: 0, post: null })}><span className="mix-cover"><span className={`turning${makes ? ' is-on' : ''}`}><Sign name="plus" size={24} /><Sign name="cross" size={24} /></span></span><strong>{t('lists.new')}</strong></button></li></ul>{form && <Fragment key={makes?.n}>{make(form.done, form.garden)}</Fragment>}{failed && <p className="wrong" role="alert">{reason(failed.code)} <button type="button" className="link" onClick={() => void into(failed.garden, failed.list, failed.post, failed.key)}>{t('again')}</button></p>}{!lists.length && !makes && <p className="quiet">{t('lists.carry')}</p>}</div>;
}
/** The face that goes along with the hand. */
export function HeldFace() { const now = useHeldPost(); const known = useKnown(); if (!now) return null; const { author } = now.post; const who = known.get(author.address) ?? author; return createPortal(<div className="held-face" role="status" aria-label={called(who)}><Face who={who} size={SIDE} /></div>, document.querySelector('.inside') ?? document.body); }
