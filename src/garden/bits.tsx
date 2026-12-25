/** What the tabs are made of. Every measure is a number of cells of the grid behind them. */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CELL, FLOWER } from '../own/ground';
import { Sign } from '../own/Sign';
import type { SignName } from '../own/signs';
import { content, LocalError, objectPath } from './local';
import { size } from './media';
import { useHere } from './Nest';
import { use, useEvents } from './session';
import type { Media, Member, Party } from './types';
import { short, useReason, useWords } from './words';

/** What somebody is called here: this user's own name for them before the one they gave. */
export const called = (who: Party) => who.nick || who.name || short(who.address);

const Members = createContext<Map<string, Member>>(new Map());
/** Everybody in the garden, asked for once and known to every tab. */
export function Everybody({ children }: { children: ReactNode }) {
  const { data } = use<{ members: Member[] }>('members', {}, (event) => event.type === 'members' || event.type === 'posts' || event.type === 'status');
  const all = useMemo(() => new Map((data?.members ?? []).map((member) => [member.address, member])), [data]);
  return <Members.Provider value={all}>{children}</Members.Provider>;
}
export const useMembers = () => useContext(Members);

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

/** Somebody: their picture, or the first letter of their name on one of the five colours of the page. */
export function Person({ who, size: side = 2, className = '' }: { who: Party; size?: number; className?: string }) {
  const known = useMembers().get(who.address); const here = known?.here ?? true; const picture = who.avatar ?? known?.avatar; const { url } = useContent(picture ? objectPath(picture.object) : null);
  const tone = Number.parseInt(who.address.slice(7, 13), 16) || 0;
  return <span className={`person is-tone-${tone % 5}${here ? '' : ' is-away'} ${className}`} data-figma="person" style={{ '--size': side } as CSSProperties} aria-hidden="true">{url ? <img src={url} alt="" /> : <span>{[...called({ ...known, ...who }).replace(/^0x/, '')][0]?.toLocaleUpperCase()}</span>}</span>;
}
/** One cube of the grid with his four petals in it: filled where it belongs to somebody or something is on, and only its lines where not. */
export function Cube({ on, className = '' }: { on: boolean; className?: string }) {
  return <span className={`cube${on ? ' is-on' : ''} ${className}`} data-figma="cube" aria-hidden="true"><svg viewBox={`0 0 ${CELL} ${CELL}`}><path d={FLOWER} /></svg></span>;
}
/** A garden is a place on the grid: four cubes, and as many of them are lit as members are there. */
export function Plot({ lit }: { lit: number }) { return <span className="plot" aria-hidden="true">{[0, 1, 2, 3].map((i) => <Cube key={i} on={i < lit} />)}</span>; }
/** On or off: a cube that is pressed. */
export function Switch({ on, label, disabled = false, onTurn }: { on: boolean; label: string; disabled?: boolean; onTurn: () => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} className="switch" disabled={disabled} onClick={onTurn}><Cube on={on} /></button>;
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** A voice: one button, and a line that fills while it is heard. */
function Sound({ url }: { url: string }) {
  const { t } = useWords(); const sound = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false); const [at, setAt] = useState(0); const [long, setLong] = useState(0);
  const look = () => { const now = sound.current; if (!now) return; setAt(now.currentTime); if (Number.isFinite(now.duration)) setLong(now.duration); };
  return <span className={`sound${on ? ' is-on' : ''}`}>
    <audio ref={sound} src={url} preload="metadata" onLoadedMetadata={look} onTimeUpdate={look} onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { if (sound.current) sound.current.currentTime = 0; }} />
    <button type="button" className="press" aria-label={t(on ? 'sound.pause' : 'sound.play')} onClick={() => { const now = sound.current; if (now?.paused) void now.play().catch(() => undefined); else now?.pause(); }}><Sign name="next" size={0.9} className={on ? 'is-lit' : ''} /></button>
    <input type="range" min={0} max={long || 1} step={0.01} value={Math.min(at, long || 1)} aria-label={t('sound.place')} aria-valuetext={clock(at)} style={{ '--part': `${long ? (at / long) * 100 : 0}%` } as CSSProperties} onChange={(event) => { if (sound.current) sound.current.currentTime = Number(event.target.value); setAt(Number(event.target.value)); }} />
    <span className="sound-clock">{clock(on || at ? at : long)}</span>
  </span>;
}

/** What is not there: its phones are away, or it was taken back. */
function Missing({ error, ratio }: { error: string | null; ratio: string }) {
  const { t } = useWords();
  return <span className={`missing${error ? '' : ' is-coming'}`} style={{ aspectRatio: ratio }}>{error && <><Sign name={error === 'gone' ? 'cross' : 'shut'} size={1.6} /><span>{t(error === 'gone' ? 'media.gone' : 'media.away')}</span></>}</span>;
}
/** A picture, a video, a sound or a file, wherever it stands. */
export function Shown({ media, path, onOpen }: { media: Pick<Media, 'type' | 'width' | 'height' | 'name' | 'bytes'>; path: string; onOpen?: () => void }) {
  const { t, language } = useWords(); const { url, error } = useContent(path); const kind = media.type.split('/')[0];
  // As high as so many whole cells of the grid, the nearest to how it was taken.
  const { plan } = useHere(); const across = plan.wide * plan.cell; const ratio = media.width && media.height ? `${across} / ${Math.max(3, Math.round((across * media.height) / media.width / plan.row)) * plan.row}` : undefined;
  if (kind === 'image' && !/svg/.test(media.type)) {
    const picture = url ? <img src={url} alt={media.name || t('media.picture')} style={{ aspectRatio: ratio }} /> : <Missing error={error} ratio={ratio ?? '4 / 3'} />;
    return onOpen && url ? <button type="button" className="shown" onClick={onOpen}>{picture}</button> : <span className="shown">{picture}</span>;
  }
  if (kind === 'video') return url ? <video className="shown" src={url} controls playsInline style={{ aspectRatio: ratio }} /> : <span className="shown"><Missing error={error} ratio={ratio ?? '16 / 9'} /></span>;
  if (kind === 'audio') return url ? <Sound url={url} /> : <span className="sound is-away">{error ? t(error === 'gone' ? 'media.gone' : 'media.away') : ''}</span>;
  return <a className="shown-file" href={url ?? undefined} download={media.name || 'file'} aria-disabled={!url}><Sign name="page" size={1.1} /><span><strong>{media.name || t('media.file')}</strong><span>{error ? t(error === 'gone' ? 'media.gone' : 'media.away') : size(media.bytes, language)}</span></span></a>;
}

/** One thing that can be done. */
export type Choice = { icon: SignName; label: string; on: () => void; danger?: boolean; checked?: boolean };
/** The first of a group has the keyboard; arrows go through it, Escape and a press elsewhere close it. */
/** Whether the last thing that was touched was a key: only then the focus goes along to what has opened. */
let keyed = false;
if (typeof document !== 'undefined') { document.addEventListener('keydown', () => { keyed = true; }, true); document.addEventListener('pointerdown', () => { keyed = false; }, true); }
function useGroup(onClose: () => void) {
  const box = useRef<HTMLDivElement>(null); const latest = useRef(onClose); useEffect(() => { latest.current = onClose; });
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null; const lines = () => [...(box.current?.querySelectorAll('button') ?? [])]; if (keyed) lines()[0]?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); latest.current(); before?.focus({ preventScroll: true }); return; }
      const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
      if (step) { event.preventDefault(); const all = lines(); const at = all.indexOf(document.activeElement as HTMLButtonElement); all.at((at + step) % all.length)?.focus(); }
    };
    // The button that opened it closes it by itself.
    const press = (event: PointerEvent) => { const inside = box.current?.parentElement ?? box.current; if (!inside?.contains(event.target as Node)) latest.current(); };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', press);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', press); };
  }, []);
  return box;
}
/** Lines of words, for what has no sign that says it alone. */
export function Menu({ label, choices, onClose }: { label: string; choices: Choice[]; onClose: () => void }) {
  const box = useGroup(onClose);
  return <div ref={box} className="menu" role="group" aria-label={label}>{choices.map((one) => <button key={one.label} type="button" className={one.danger ? 'is-danger' : undefined} aria-pressed={one.checked} onClick={one.on}><Sign name={one.icon} size={0.9} /><span>{one.label}</span></button>)}</div>;
}
/** Three small signs beside each other: what a sparkle opens. */
export function Signs({ label, choices, onClose }: { label: string; choices: Choice[]; onClose: () => void }) {
  const box = useGroup(onClose);
  return <div ref={box} className="signs" role="group" aria-label={label}>{choices.map((one) => <button key={one.label} type="button" className="press" aria-label={one.label} title={one.label} onMouseDown={(event) => event.preventDefault()} onClick={one.on}><Sign name={one.icon} /></button>)}</div>;
}

/** A small sign that is pressed, with nothing behind it. `quiet` leaves the keyboard where it is: whoever is writing goes on writing. */
export function Press({ icon, label, onClick, on, lit, danger = false, className = '', disabled = false, quiet = false, type = 'button', size: side = 1.2 }: { icon: SignName; label: string; onClick?: () => void; /** Whether what it opens is open. */ on?: boolean; /** Whether it is switched on. */ lit?: boolean; danger?: boolean; className?: string; disabled?: boolean; quiet?: boolean; type?: 'button' | 'submit'; size?: number }) {
  return <button type={type} className={`press${lit ? ' is-lit' : ''}${danger ? ' is-danger' : ''} ${className}`} aria-label={label} title={label} aria-expanded={on} aria-pressed={lit} disabled={disabled} onMouseDown={quiet ? (event) => event.preventDefault() : undefined} onClick={onClick}><Sign name={icon} size={side} /></button>;
}
/** The full sparkle: something new. It turns to a cross while its three signs are out. */
export function Add({ label, choices }: { label: string; choices: Choice[] }) {
  const [shown, setShown] = useState(false);
  return <div className={`add${shown ? ' is-open' : ''}`}>
    {shown && <Signs label={label} choices={choices.map((one) => ({ ...one, on: () => { setShown(false); one.on(); } }))} onClose={() => setShown(false)} />}
    <button type="button" className="add-key" aria-label={label} title={label} aria-expanded={shown} onClick={() => setShown(!shown)}><Spark /></button></div>;
}
/** The brand's own sparkle, full, with the way its colour goes from the green into the purple. */
export function Spark({ size: side = 1.9 }: { size?: number }) {
  return <svg className="spark" viewBox="0 0 100 100" style={{ '--size': side } as CSSProperties} aria-hidden="true"><path d="M50 2C52.2 2 54 3.8 54 6C54 30.3 69.7 46 94 46C96.2 46 98 47.8 98 50C98 52.2 96.2 54 94 54C69.7 54 54 69.7 54 94C54 96.2 52.2 98 50 98C47.8 98 46 96.2 46 94C46 69.7 30.3 54 6 54C3.8 54 2 52.2 2 50C2 47.8 3.8 46 6 46C30.3 46 46 30.3 46 6C46 3.8 47.8 2 50 2Z" fill="url(#spark-wash)" /></svg>;
}
/** The wash of the sparkle, once for the page. */
export const Washes = () => <svg className="garden-sr" width="0" height="0" aria-hidden="true"><defs><linearGradient id="spark-wash" x1="0" y1=".3" x2="1" y2=".7"><stop offset="0" className="wash-1" /><stop offset=".52" className="wash-2" /><stop offset="1" className="wash-3" /></linearGradient></defs></svg>;

/** A gear, and what can be done under it. */
export function Gear({ label, choices, icon = 'gear' }: { label: string; choices: Choice[]; icon?: SignName }) {
  const [shown, setShown] = useState(false);
  return <span className="gear"><Press icon={icon} label={label} on={shown} onClick={() => setShown(!shown)} />{shown && <Menu label={label} choices={choices.map((one) => ({ ...one, on: () => { setShown(false); one.on(); } }))} onClose={() => setShown(false)} />}</span>;
}

/** Over what a tab shows there is no bar: whose it is stands in a small box, and what can be done with it beside that, in small signs. */
export function Top({ who, plot, title, sub, onTitle, over = false, children }: { who?: Party; plot?: number; title: string; sub?: ReactNode; onTitle?: () => void; /** It stands over a picture: the signs are drawn as on black, whatever the ground is. */ over?: boolean; children?: ReactNode }) {
  const name = <>{who ? <Person who={who} size={1} /> : plot !== undefined && <span className="plot-one"><Cube on={plot > 0} /></span>}<strong>{title}</strong>{sub !== undefined && <span className="named-sub" role="status">{sub}</span>}</>;
  return <header className="top">{onTitle ? <button type="button" className="named" onClick={onTitle}>{name}</button> : <span className="named">{name}</span>}{children && <span className={`top-signs${over ? ' is-over' : ''}`} data-ground={over ? 'dark' : undefined}>{children}</span>}</header>;
}
/** The name of a list, and what can be added to it. */
export function Title({ children, title }: { title: string; children?: ReactNode }) { return <header className="title"><h2>{title}</h2>{children && <span className="top-signs">{children}</span>}</header>; }
/** A piece cut out of the grid. What scrolls in it scrolls; `low` stays at its foot. */
export function Panel({ children, top, low, className = '' }: { children: ReactNode; top?: ReactNode; low?: ReactNode; className?: string }) {
  return <div className={`panel ${className}`}>{top}<div className="scroll">{children}</div>{low && <div className="low">{low}</div>}</div>;
}
/** A line of a panel: what it is, and at its end what it is set to or where it leads. */
export function Line({ label, sub, children, onClick }: { label: ReactNode; sub?: ReactNode; children?: ReactNode; onClick?: () => void }) {
  const inside = <><span className="line-words"><span>{label}</span>{sub !== undefined && <span className="line-sub">{sub}</span>}</span>{children}</>;
  return onClick ? <button type="button" className="line" onClick={onClick}>{inside}<Sign name="next" size={0.8} /></button> : <div className="line">{inside}</div>;
}

/** Something is under way: the petals of one cube light up one after another. */
const PETALS = [0, 90, 180, 270];
export function Thinking({ label }: { label: string }) {
  return <span className="thinking" role="status" aria-label={label}><svg viewBox="-92 -92 184 184" aria-hidden="true">{PETALS.map((turn) => <path key={turn} d="M-4 -4A80 80 0 0 1 -88 -88A80 80 0 0 1 -4 -4Z" transform={`rotate(${turn})`} />)}</svg></span>;
}
export function Waiting() { const { t } = useWords(); return <div className="waiting"><Thinking label={t('waiting')} /></div>; }
/** Nothing here yet, and the one way to begin. */
export function Empty({ text, children }: { text: string; children?: ReactNode }) { return <div className="empty"><p>{text}</p>{children}</div>; }
export function Trouble({ code, onAgain }: { code: string; onAgain?: () => void }) {
  const { t } = useWords(); const reason = useReason();
  return <div className="empty" role="alert"><p>{reason(code)}</p>{onAgain && <button type="button" className="button" onClick={onAgain}>{t('again')}</button>}</div>;
}
/** What cannot be taken back is pressed twice: the first press asks, and says so on the button itself. */
export function Twice({ label, sure, note, disabled = false, onYes }: { label: string; sure: string; /** What happens then. */ note?: string; disabled?: boolean; onYes: () => void }) {
  const [asked, setAsked] = useState(false); const timer = useRef(0); useEffect(() => () => window.clearTimeout(timer.current), []);
  return <span className="twice"><button type="button" className="button is-danger" disabled={disabled} onBlur={() => setAsked(false)} onClick={() => { window.clearTimeout(timer.current); if (asked) { setAsked(false); onYes(); } else { setAsked(true); timer.current = window.setTimeout(() => setAsked(false), 6000); } }}>{asked ? sure : label}</button>{asked && note && <span className="quiet" role="status">{note}</span>}</span>;
}

/** Do something with the app, say when it is under way and why it did not work. */
export function useDoing(): { doing: boolean; error: string | null; run: (work: () => Promise<unknown>) => Promise<boolean>; clear: () => void } {
  const [doing, setDoing] = useState(false); const [error, setError] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    setDoing(true); setError(null);
    try { await work(); return true; } catch (reason) { const code = reason instanceof LocalError ? reason.code : 'error'; setError(code === 'cancelled' ? null : code); return false; } finally { setDoing(false); }
  };
  return { doing, error, run, clear: () => setError(null) };
}
export function Reason({ code }: { code: string | null }) { const reason = useReason(); return code ? <p className="reason" role="alert">{reason(code)}</p> : null; }

/** Copy something; for a moment it says that it is done. */
export function useCopy(): [copied: boolean, copy: (text: string) => void] {
  const [copied, setCopied] = useState(false); const timer = useRef(0); useEffect(() => () => window.clearTimeout(timer.current), []);
  return [copied, (text) => void navigator.clipboard?.writeText(text).then(() => { setCopied(true); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setCopied(false), 1800); }, () => undefined)];
}
/** Something short to copy. */
export function Copy({ text, shown, label }: { text: string; shown: string; label: string }) {
  const { t } = useWords(); const [copied, copy] = useCopy();
  return <button type="button" className={`copy${copied ? ' is-done' : ''}`} aria-label={`${label}: ${shown}`} title={t(copied ? 'copied' : 'copy')} onClick={() => copy(text)}><span>{shown}</span><Sign name="copy" size={0.9} /><span className="garden-sr" role="status">{copied ? t('copied') : ''}</span></button>;
}
/** One line to write in, with the tip of a sparkle that sends it. */
export function Field1({ value, onChange, label, go, onGo, doing = false, most, autoFocus = false, mode }: { value: string; onChange: (text: string) => void; label: string; go: string; onGo: () => void; doing?: boolean; most?: number; autoFocus?: boolean; mode?: 'decimal' }) {
  return <form className="field-line" onSubmit={(event) => { event.preventDefault(); if (value.trim() && !doing) onGo(); }}><input value={value} maxLength={most} inputMode={mode} autoFocus={autoFocus} spellCheck={false} autoComplete="off" autoCapitalize={most ? undefined : 'none'} placeholder={label} aria-label={label} onChange={(event) => onChange(event.target.value)} /><Press type="submit" icon="next" size={0.9} className={value.trim() ? 'is-full' : ''} label={go} disabled={!value.trim() || doing} /></form>;
}
