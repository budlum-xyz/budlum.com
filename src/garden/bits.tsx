import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { call, content, LocalError, messagePath, objectPath } from './local';
import { Drawing } from './Drawing';
import { Icon } from './Icon';
import { size } from './media';
import { useEvents } from './session';
import type { Media, Person } from './types';
import { short, useReason, useWords } from './words';

/** Where the page is: the part of the address after `#/`. */
export function useRoute(): [string, string] {
  const read = () => { const [screen = '', rest = ''] = (window.location.hash.startsWith('#/') ? window.location.hash.slice(2) : '').split('/'); return [screen || 'feed', rest] as [string, string]; };
  const [route, setRoute] = useState<[string, string]>(read);
  useEffect(() => { const on = () => setRoute(read()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  return route;
}
export const go = (path: string) => { window.location.hash = `/${path}`; };

export const called = (who: Person) => who.name ?? short(who.address);

/** The address of something that is read from the app, or why it cannot be. */
export function useContent(path: string | null): { url: string | null; error: string | null } {
  const [found, setFound] = useState<{ path: string | null; url: string | null; error: string | null }>({ path: null, url: null, error: null });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!path) return;
    let here = true;
    content(path).then((url) => { if (here) setFound({ path, url, error: null }); }, (error) => { if (here) setFound({ path, url: null, error: error instanceof LocalError ? error.code : 'away' }); });
    return () => { here = false; };
  }, [path, turn]);
  // What was away is there when its member is back.
  useEvents((event) => { if (event.type === 'object' && path === objectPath(event.object ?? '') && found.error) setTurn((n) => n + 1); });
  return found.path === path ? found : { url: null, error: null };
}

export function Avatar({ who, big = false }: { who: Person; big?: boolean }) {
  const { url } = useContent(who.avatar ? objectPath(who.avatar.object) : null);
  return <span className={`avatar${big ? ' is-big' : ''}`} aria-hidden="true">{url ? <img src={url} alt="" /> : <span>{(who.name ?? who.address.slice(2)).trim().slice(0, 1).toUpperCase()}</span>}</span>;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** A voice: one button, and a line that fills while it is heard. */
function Sound({ url }: { url: string }) {
  const { t } = useWords(); const sound = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false); const [at, setAt] = useState(0); const [long, setLong] = useState(0);
  const look = () => { const now = sound.current; if (!now) return; setAt(now.currentTime); if (Number.isFinite(now.duration)) setLong(now.duration); };
  return <span className={`sound${on ? ' is-on' : ''}`}>
    <audio ref={sound} src={url} preload="metadata" onLoadedMetadata={look} onTimeUpdate={look} onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { if (sound.current) sound.current.currentTime = 0; }} />
    <button type="button" className="round" aria-label={t(on ? 'sound.pause' : 'sound.play')} onClick={() => { const now = sound.current; if (now?.paused) void now.play().catch(() => undefined); else now?.pause(); }}>{on ? <span className="sound-pause" /> : <Icon name="up" />}</button>
    <input type="range" min={0} max={long || 1} step={0.01} value={Math.min(at, long || 1)} aria-label={t('sound.place')} aria-valuetext={clock(at)} style={{ '--part': `${long ? (at / long) * 100 : 0}%` } as CSSProperties} onChange={(event) => { if (sound.current) sound.current.currentTime = Number(event.target.value); setAt(Number(event.target.value)); }} />
    <span className="sound-clock">{clock(on || at ? at : long)}</span>
  </span>;
}

/** A picture, a video, a sound or a file, wherever it stands. */
export function Shown({ media, path, onOpen }: { media: Pick<Media, 'type' | 'width' | 'height' | 'name' | 'bytes'>; path: string; onOpen?: () => void }) {
  const { t, language } = useWords();
  const { url, error } = useContent(path);
  const kind = media.type.split('/')[0];
  const ratio = media.width && media.height ? `${media.width} / ${media.height}` : undefined;
  if (kind === 'image' && !/svg/.test(media.type)) {
    const picture = url ? <img src={url} alt={media.name || t('media.picture')} style={{ aspectRatio: ratio }} /> : <span className="shown-wait" style={{ aspectRatio: ratio ?? '4 / 3' }}>{error ? t(error === 'gone' ? 'media.gone' : 'media.away') : ''}</span>;
    return onOpen && url ? <button type="button" className="shown" onClick={onOpen}>{picture}</button> : <span className="shown">{picture}</span>;
  }
  if (kind === 'video') return url ? <video className="shown" src={url} controls playsInline style={{ aspectRatio: ratio }} /> : <span className="shown"><span className="shown-wait" style={{ aspectRatio: ratio ?? '16 / 9' }}>{error ? t('media.away') : ''}</span></span>;
  if (kind === 'audio') return url ? <Sound url={url} /> : <span className="sound is-away">{error ? t('media.away') : ''}</span>;
  return <a className="shown-file" href={url ?? undefined} download={media.name || 'file'} aria-disabled={!url}><strong>{media.name || t('media.file')}</strong><span>{error ? t('media.away') : size(media.bytes, language)}</span></a>;
}
export const objectOf = (media: Media) => objectPath(media.object);
export const messageOf = messagePath;

/** A sheet over the page: from below on a phone, in the middle on a wide screen. */
export function Sheet({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const { t } = useWords(); const id = useId(); const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const box = dialog.current; if (box && !box.open) box.showModal(); return () => box?.close(); }, []);
  return <dialog ref={dialog} className={`sheet${wide ? ' is-wide' : ''}`} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
    <div className="sheet-body"><header><h2 id={id}>{title}</h2><button type="button" className="link" onClick={onClose}>{t('close')}</button></header>{children}</div>
  </dialog>;
}

/** Nothing here yet: the bare ground, and what to do with it. */
export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return <div className="empty"><Drawing soil={false} grass={false} /><p>{text}</p>{children}</div>;
}
export function Waiting({ label }: { label: string }) {
  return <div className="empty is-waiting" role="status"><Drawing flowers={[]} /><p>{label}</p></div>;
}
export function Trouble({ code, onAgain }: { code: string; onAgain?: () => void }) {
  const { t } = useWords(); const reason = useReason();
  return <div className="empty" role="alert"><Drawing grass={false} /><p>{reason(code)}</p>{onAgain && <button type="button" className="button" onClick={onAgain}>{t('again')}</button>}</div>;
}

/** The way back up to the garden, where the file's screens have their triangle. */
export function Up({ to = 'feed', label }: { to?: string; label?: string }) {
  const { t } = useWords();
  return <a className="up" href={`#/${to}`} aria-label={label ?? t('up')}><Icon name="up" /></a>;
}

/** Do something with the app, say when it is under way and why it did not work. */
export function useDoing(): { doing: boolean; error: string | null; run: (work: () => Promise<unknown>) => Promise<boolean>; clear: () => void } {
  const [doing, setDoing] = useState(false); const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    setDoing(true); setError(null);
    try { await work(); return true; } catch (reason) { setError(reason instanceof LocalError ? reason.code : 'error'); return false; } finally { setDoing(false); }
  };
  return { doing, error, run, clear: () => setError(null) };
}

/**
 * A call that Android asks the user to confirm first: the phone shows its own
 * window, and the call is made again until the user has answered there.
 */
export async function confirmed<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const until = Date.now() + 60_000;
  for (;;) {
    try { return await call<T>(method, params); } catch (reason) {
      if (!(reason instanceof LocalError) || reason.code !== 'auth_required' || Date.now() > until) throw reason;
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
    }
  }
}

export function Reason({ code }: { code: string | null }) {
  const reason = useReason();
  return code ? <p className="reason" role="alert">{reason(code)}</p> : null;
}
