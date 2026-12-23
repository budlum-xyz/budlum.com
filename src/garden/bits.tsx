import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { call, content, LocalError, objectPath } from './local';
import { fold, open, type Column } from './columns';
import { Drawing } from './Drawing';
import { Icon, type IconName } from './Icon';
import { size } from './media';
import { useEvents } from './session';
import type { Media, Party, Person } from './types';
import { short, useReason, useWords } from './words';

/** What somebody is called here: this user's own name for them before the one they gave. */
export const called = (who: Party) => who.nick || who.name || short(who.address);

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
  // What was away is there when its member is back; what was taken back is not shown any longer.
  useEvents((event) => {
    if (!event.object || path !== objectPath(event.object)) return;
    if (event.type === 'object' && found.error) setTurn((n) => n + 1);
    if (event.type === 'gone') setFound({ path, url: null, error: 'gone' });
  });
  return found.path === path ? found : { url: null, error: null };
}

export function Avatar({ who, size: side = 'row' }: { who: Party; size?: 'small' | 'row' | 'big' }) {
  const { url } = useContent(who.avatar ? objectPath(who.avatar.object) : null); const letter = (who.nick || who.name || '').trim().slice(0, 1).toUpperCase();
  return <span className={`avatar is-${side}`} aria-hidden="true">{url ? <img src={url} alt="" /> : letter ? <span>{letter}</span> : <Icon name="sparkle" full />}</span>;
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** A voice: one button, and a line that fills while it is heard. */
function Sound({ url }: { url: string }) {
  const { t } = useWords(); const sound = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false); const [at, setAt] = useState(0); const [long, setLong] = useState(0);
  const look = () => { const now = sound.current; if (!now) return; setAt(now.currentTime); if (Number.isFinite(now.duration)) setLong(now.duration); };
  return <span className={`sound${on ? ' is-on' : ''}`}>
    <audio ref={sound} src={url} preload="metadata" onLoadedMetadata={look} onTimeUpdate={look} onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { if (sound.current) sound.current.currentTime = 0; }} />
    <button type="button" className="press" aria-label={t(on ? 'sound.pause' : 'sound.play')} onClick={() => { const now = sound.current; if (now?.paused) void now.play().catch(() => undefined); else now?.pause(); }}><Icon name="fold" className={on ? 'is-down' : 'is-right'} /></button>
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
  const wait = (other: string) => <span className={`shown-wait${error ? '' : ' is-coming'}`} style={{ aspectRatio: ratio ?? other }}>{error ? t(error === 'gone' ? 'media.gone' : 'media.away') : ''}</span>;
  if (kind === 'image' && !/svg/.test(media.type)) {
    const picture = url ? <img src={url} alt={media.name || t('media.picture')} style={{ aspectRatio: ratio }} /> : wait('4 / 3');
    return onOpen && url ? <button type="button" className="shown" onClick={onOpen}>{picture}</button> : <span className="shown">{picture}</span>;
  }
  if (kind === 'video') return url ? <video className="shown" src={url} controls playsInline style={{ aspectRatio: ratio }} /> : <span className="shown">{wait('16 / 9')}</span>;
  if (kind === 'audio') return url ? <Sound url={url} /> : <span className="sound is-away">{error ? t(error === 'gone' ? 'media.gone' : 'media.away') : ''}</span>;
  return <a className="shown-file" href={url ?? undefined} download={media.name || 'file'} aria-disabled={!url}><Icon name="page" /><span><strong>{media.name || t('media.file')}</strong><span>{error ? t(error === 'gone' ? 'media.gone' : 'media.away') : size(media.bytes, language)}</span></span></a>;
}

/** One line of a menu. `on` may answer with the lines that take its place. */
export type Choice = { label: string; on: () => void; danger?: boolean; checked?: boolean };

/** The panel of the design's menus: short lines in the middle, a hair between them. */
export function Menu({ label, choices, onClose, over = false }: { label: string; choices: Choice[]; onClose: () => void; over?: boolean }) {
  const box = useRef<HTMLDivElement>(null); const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; });
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null; const lines = () => [...(box.current?.querySelectorAll('button') ?? [])];
    lines()[0]?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); latest.current(); before?.focus({ preventScroll: true }); return; }
      const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (step) { event.preventDefault(); const all = lines(); const at = all.indexOf(document.activeElement as HTMLButtonElement); all.at((at + step) % all.length)?.focus(); }
    };
    // The button that opened it closes it by itself.
    const press = (event: PointerEvent) => { const inside = box.current?.parentElement ?? box.current; if (!inside?.contains(event.target as Node)) latest.current(); };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', press);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', press); };
  }, []);
  return <div ref={box} className={`menu${over ? ' is-over' : ''}`} role="group" aria-label={label}>
    {choices.map((one) => <button key={one.label} type="button" className={one.danger ? 'is-danger' : undefined} aria-pressed={one.checked} onClick={one.on}>{one.label}</button>)}
  </div>;
}

/** An icon that is pressed, and what it says to who does not see it. */
export function Press({ icon, label, onClick, full = false, on, className = '', disabled = false, type = 'button', children }: { icon: IconName; label: string; onClick?: () => void; full?: boolean; on?: boolean; className?: string; disabled?: boolean; type?: 'button' | 'submit'; children?: ReactNode }) {
  return <button type={type} className={`press ${className}`} aria-label={label} title={label} aria-expanded={on} disabled={disabled} onClick={onClick}><Icon name={icon} full={full} />{children}</button>;
}

/** The green sparkle in the corner of a column: something new. It turns to an X while its menu is open. */
export function Add({ label, choices, onClick }: { label: string; choices?: Choice[]; onClick?: () => void }) {
  const [shown, setShown] = useState(false);
  const lines = choices?.map((one) => ({ ...one, on: () => { setShown(false); one.on(); } }));
  return <div className={`add${shown ? ' is-open' : ''}`}>
    {shown && lines && <Menu over label={label} choices={lines} onClose={() => setShown(false)} />}
    <button type="button" className="press add-sparkle" aria-label={label} title={label} aria-expanded={choices ? shown : undefined} onClick={() => (choices ? setShown(!shown) : onClick?.())}><Icon name="sparkle" full /></button>
  </div>;
}

/** The gear of a column, and the menu under it. */
export function Gear({ label, choices, icon = 'gear' }: { label: string; choices: Choice[]; icon?: IconName }) {
  const [shown, setShown] = useState(false);
  return <span className={`gear${shown ? ' is-open' : ''}`}><Press icon={icon} label={label} on={shown} onClick={() => setShown(!shown)} />
    {shown && <Menu label={label} choices={choices.map((one) => ({ ...one, on: () => { setShown(false); one.on(); } }))} onClose={() => setShown(false)} />}</span>;
}

/** What a column needs to know to stand among the others. */
export type Standing = { column: Column; one: boolean };

/** One column: its arrow, what is in it, a bar below when something is said there, and the sparkle for something new. */
export function Shell({ column, one, label, children, bar, add, paper = false, className = '' }: Standing & { label: string; children: ReactNode; bar?: ReactNode; add?: ReactNode; paper?: boolean; className?: string }) {
  const { t } = useWords(); const place = useRef<HTMLElement>(null);
  // Whoever opened it stands in it: the first thing a keyboard reaches next is its own.
  useEffect(() => { const seat = place.current; if (seat && !document.activeElement?.closest('input, textarea') && window.location.hash.startsWith('#/')) seat.focus({ preventScroll: true }); }, []);
  return <section ref={place} tabIndex={-1} className={`column is-${column.kind}${paper ? ' is-paper' : ''} ${className}`} aria-label={label} style={{ viewTransitionName: nameOf(column) } as CSSProperties}>
    {!one && <Press className="fold" icon="fold" label={t('column.fold', { name: label })} onClick={() => fold(column)} />}
    <div className="column-body">{children}</div>
    {bar}{add}
  </section>;
}

const nameOf = (column: Column) => `column-${column.kind}${column.rest ? `-${column.rest.replace(/[^a-z0-9]/gi, '').slice(-16)}` : ''}`;

/** A folded column: its arrow, pointing down. */
export function Folded({ column }: { column: Column }) {
  const { t } = useWords(); const name = t(`column.${column.kind}`);
  return <button type="button" className="folded" style={{ viewTransitionName: nameOf(column) } as CSSProperties} aria-label={t('column.open', { name })} title={name} onClick={() => open(column.kind, column.rest)}><Icon name="fold" className="is-down" /><span aria-hidden="true">{name}</span></button>;
}

/** Nothing here yet: the bare ground, and what to do with it. */
export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return <div className="empty"><Drawing grass={false} /><p>{text}</p>{children}</div>;
}
export function Waiting({ label }: { label: string }) {
  return <div className="empty is-waiting" role="status"><Drawing flowers={[]} /><p>{label}</p></div>;
}
export function Trouble({ code, onAgain }: { code: string; onAgain?: () => void }) {
  const { t } = useWords(); const reason = useReason();
  return <div className="empty" role="alert"><Drawing grass={false} /><p>{reason(code)}</p>{onAgain && <button type="button" className="button" onClick={onAgain}>{t('again')}</button>}</div>;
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

/** Somebody in a row of a column. */
export function Someone({ who, line, end, onClick, on }: { who: Person | Party; line?: ReactNode; end?: ReactNode; onClick?: () => void; on?: boolean }) {
  return <button type="button" className={`row${on ? ' is-on' : ''}`} aria-pressed={on} onClick={onClick}><Avatar who={who} /><span className="row-words"><strong>{called(who)}</strong>{line !== undefined && <span>{line}</span>}</span>{end}</button>;
}
