/**
 * A picture in a tab of its own, beside what it was opened from. One that lies
 * down gets a wider tab and one that stands up the width every tab has: how
 * wide, tabs.ts says from what is known of it here. Those of the same post, or
 * of the same conversation, follow one after the other.
 */
import { useEffect, useSyncExternalStore, type CSSProperties } from 'react';
import { Waits } from './bits';
import { save } from './Coming';
import { messagePath, objectPath } from './local';
import { called, Face, useContent, usePerson } from './People';
import { Press, Tab, useHere } from './Tab';
import { instead, pair, parts, type Named } from './tabs';
import { useWords } from './words';

export type Pictured = { name: string; ratio?: number; title?: string };
/** Which others there are, and how wide each is for its height: for as long as the page is open. */
const among = new Map<string, readonly Pictured[]>(); const ratios = new Map<string, number>(); let turn = 0; const watchers = new Set<() => void>();
const learn = (name: string, ratio: number | undefined) => { if (!ratio || !Number.isFinite(ratio) || Math.abs((ratios.get(name) ?? 0) - ratio) < 0.005) return; ratios.set(name, ratio); turn += 1; watchers.forEach((one) => one()); };
/** Of a post by its number, or of a conversation by its session. */
export type From = { post: number } | { session: string } | { /** Somebody's own picture. */ face: string };
const cut = (what: string) => { const at = what.lastIndexOf('.'); return [what.slice(0, at), what.slice(at + 1)] as const; };
/** The address of a picture's tab. */
export function pictured(garden: string, from: From, all: readonly Pictured[], name: string): string {
  const of = 'post' in from ? `p${from.post}` : 'face' in from ? 'f' : `s${from.session}`; among.set(`${garden}.${of}`, all); for (const one of all) learn(one.name, one.ratio); return pair(garden, `${of}.${name}`);
}
/** How wide the picture of a tab is for its height, as far as it is known. */
export function useRatio(tab: Named | undefined): number | null {
  useSyncExternalStore((watch) => { watchers.add(watch); return () => { watchers.delete(watch); }; }, () => turn, () => 0); return tab?.kind === 'picture' ? ratios.get(cut(parts(tab.rest)[1])[1]) ?? 1 : null;
}

export function Picture({ rest }: { rest: string }) {
  const { t } = useWords(); const { tab, slot, plan, box } = useHere(); const [garden, what] = parts(rest); const [of, name] = cut(what); const known = usePerson(of === 'f' ? name : undefined); /* Whoever has left the group is still in what was said there, and has the face of their address. */ const who = known ?? (of === 'f' ? { address: name, name: null, about: '', avatar: null } : undefined); const path = of === 'f' ? (who?.avatar ? objectPath(who.avatar.object) : null) : of.startsWith('s') ? messagePath(of.slice(1), name) : objectPath(name); const { url, error } = useContent(path); const ratio = useRatio(tab) ?? 1;
  const all = among.get(`${garden}.${of}`) ?? []; const at = all.findIndex((one) => one.name === name); const before = at > 0 ? all[at - 1] : undefined; const next = at >= 0 ? all[at + 1] : undefined; const title = all[at]?.title; const go = (one: Pictured | undefined) => { if (one) instead(tab, 'picture', pair(garden, `${of}.${one.name}`)); }; const seen = slot === 'r';
  useEffect(() => { if (!seen) return; const key = (event: KeyboardEvent) => { if (event.defaultPrevented || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return; if (event.target instanceof Element && event.target.closest('input, textarea, [role="slider"]')) return; if (event.key === 'ArrowLeft') go(before); if (event.key === 'ArrowRight') go(next); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [seen, before?.name, next?.name]);
  // As large as the tab is wide and the page is high, whichever comes first.
  const pad = plan.phone ? (ratio > 1.05 ? 0 : 14) : plan.cell; const most = (box.tall - 3) * plan.row; const wide = Math.min(box.wide * plan.cell - 2 * pad, most * ratio); const style = { width: wide, height: wide / ratio } as CSSProperties;
  return <Tab name={of === 'f' && who ? called(who) : t('media.picture')} fixed className={plan.phone && ratio > 1.05 ? 'is-wide' : ''} signs={<>{all.length > 1 && <><span className="turned"><Press sign="tip" label={t('before')} disabled={!before} onClick={() => go(before)} /></span><Press sign="tip" label={t('next')} disabled={!next} onClick={() => go(next)} /></>}{url && <Press sign="down" label={t('media.take')} onClick={() => save(url, title ?? '')} />}</>}>
    <div className="view" style={style}>{url ? <img key={url} src={url} alt={title ?? ''} onLoad={(event) => { const { naturalWidth: w, naturalHeight: h } = event.currentTarget; if (w && h) learn(name, w / h); }} /> : of === 'f' && !path && who ? <Face who={who} size={wide} className="is-large" /> : error ? <span className="quiet">{t(error === 'gone' ? 'media.gone' : 'media.away')}</span> : <Waits />}</div></Tab>;
}
