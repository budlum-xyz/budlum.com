/** The small things the tabs are made of. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { chance, numberOf } from '../own/shapes.ts';
import { Bloom, Sign, Thinks } from '../own/Sign.tsx';
import type { SignName } from '../own/signs.ts';
import { useComing, useFilm, useTaking, waitsFor } from './Coming';
import { objectPath } from './local';
import { size } from './media';
import { useContent } from './People';
import { qr } from './qr';
import type { Media } from './types';
import { useWords } from './words';

/** A large number in his own letters, and what it counts beside it. One that is very long is smaller, so that it stands on one line. */
export const Figure = ({ children, unit }: { children: string; unit?: string }) => <><strong key={children} style={{ '--n': Math.max(4, children.length), '--beside': unit ? '44px' : '0px' } as CSSProperties}>{children}</strong>{unit && <span>{unit}</span>}</>;
/** How long something is: `0:42`, and a call `04:12`. */
export const clock = (seconds: number, minutes = 1) => `${String(Math.floor(seconds / 60)).padStart(minutes, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Somebody or something in a list: a face, a name, a line under it, and the time. */
export function Row({ face, title, line, time, news = 0, newsLabel, chosen = false, end, file, onClick }: { face: ReactNode; title: string; line?: ReactNode; time?: string; news?: number; newsLabel?: string; chosen?: boolean; end?: ReactNode; /** What it fetches, where it is that and leads nowhere. */ file?: string; onClick?: () => void }) {
  const inside = <>{face}<span className="row-words"><strong>{title}</strong>{line !== undefined && <span>{line}</span>}</span><span className="row-end">{time && <time>{time}</time>}{news > 0 && <svg className="ribbon" viewBox="0 0 16 34" role="img" aria-label={newsLabel}><path d="M0 0H16V34L8 26.6L0 34Z" /></svg>}</span></>;
  return <li className={`row${news > 0 ? ' is-new' : ''}${chosen ? ' is-chosen' : ''}`}>{file ? <a className="row-main" href={file} download>{inside}</a> : onClick ? <button type="button" className="row-main" aria-current={chosen || undefined} onClick={onClick}>{inside}</button> : <span className="row-main">{inside}</span>}{end}</li>;
}
/** One thing that can be set, or where it is set. */
export function Line({ sign, face, label, value, on, go = false, warns = false, disabled = false, end, onClick }: { sign?: SignName; face?: ReactNode; label: string; value?: ReactNode; /** On or off, where it is one of the two. */ on?: boolean; go?: boolean; warns?: boolean; disabled?: boolean; end?: ReactNode; onClick?: () => void }) {
  const inside = <>{sign && <Sign name={sign} size={21} />}{face}<span className="line-label">{label}</span>{value !== undefined && <span className="line-value">{value}</span>}{on !== undefined && <Bloom on={on} size={28} />}{go && <Sign name="tip" size={17} />}</>;
  return <div className={`line${warns ? ' is-warning' : ''}`}>{onClick ? <button type="button" className="line-main" {...(on === undefined ? {} : { role: 'switch', 'aria-checked': on })} disabled={disabled} onClick={onClick}>{inside}</button> : <span className="line-main">{inside}</span>}{end}</div>;
}
/** Something that cannot be undone is pressed twice: the second time its own name asks for it. */
export function Twice({ label, sure, note, sign, onYes }: { label: string; sure: string; note?: string; sign?: SignName; /** Until this is over it cannot be pressed again. */ onYes: () => unknown }) {
  const [asked, setAsked] = useState(false); const [goes, setGoes] = useState(false); const here = useRef(true); useEffect(() => { here.current = true; return () => { here.current = false; }; }, []); useEffect(() => { if (!asked || goes) return; const timer = window.setTimeout(() => setAsked(false), 6000); return () => window.clearTimeout(timer); }, [asked, goes]);
  const yes = async () => { setGoes(true); try { await onYes(); } finally { if (here.current) setGoes(false); } };
  return <div className="line is-warning"><button type="button" className="line-main" aria-busy={goes || undefined} onClick={() => { if (goes) return; if (asked) void yes(); else setAsked(true); }}>{sign && <Sign name={sign} size={21} />}<span className="line-label">{asked ? sure : label}</span>{goes && <Thinks size={17} />}</button>{asked && note && <p className="note" role="status">{note}</p>}</div>;
}
/** A place to write in. */
export function Field({ label, value, onChange, sign, type = 'text', placeholder, max, focus = false, mode, end, onEnter, className = '' }: { label: string; value: string; onChange: (value: string) => void; sign?: SignName; type?: string; placeholder?: string; max?: number; focus?: boolean; mode?: 'decimal' | 'search' | 'url'; end?: ReactNode; onEnter?: () => void; className?: string }) {
  const place = useRef<HTMLInputElement>(null); useEffect(() => { if (focus && window.matchMedia('(hover: hover)').matches) place.current?.focus({ preventScroll: true }); }, [focus]);
  return <label className={`field ${className}`}>{sign && <Sign name={sign} size={21} />}<input ref={place} type={type} aria-label={label} placeholder={placeholder} value={value} maxLength={max} inputMode={mode} enterKeyHint={mode === 'search' ? 'search' : undefined} autoComplete="off" autoCapitalize={type === 'url' ? 'none' : undefined} spellCheck={false} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing && onEnter) { event.preventDefault(); onEnter(); } }} />{end}</label>;
}
/** Something to wait for. */
export const Waits = ({ children }: { children?: ReactNode }) => <span className="waits" role="status"><Thinks size={17} />{children && <span>{children}</span>}</span>;
/** Nothing is there, or it did not work. */
export function Nothing({ children, sign, again, onAgain }: { children: ReactNode; sign?: SignName; again?: string; onAgain?: () => void }) { return <div className="nothing">{sign && <Sign name={sign} size={33} />}<p role="status">{children}</p>{again && onAgain && <button type="button" className="button is-line" onClick={onAgain}>{again}</button>}</div>; }
/** What can be taken along: a touch copies it, and the sign says that it did. */
export function Copy({ text, shown, label, className = '' }: { text: string; shown: ReactNode; label: string; className?: string }) {
  const { t } = useWords(); const [done, setDone] = useState(false); useEffect(() => { if (!done) return; const timer = window.setTimeout(() => setDone(false), 1800); return () => window.clearTimeout(timer); }, [done]);
  return <button type="button" className={`copy ${className}`} aria-label={`${label}: ${done ? t('copied') : t('copy')}`} title={done ? t('copied') : t('copy')} onClick={() => { void navigator.clipboard?.writeText(text).then(() => setDone(true), () => undefined); }}><span>{shown}</span><span className={`duo${done ? ' is-on' : ''}`} style={{ width: 17, height: 17 }}><Sign name="copy" size={17} className="duo-rest" /><Bloom on={done} size={17} className="duo-on" /></span></button>;
}

/** A code that a camera reads. Nothing lies behind it: it is made of the cubes themselves. */
export function Code({ text, size: side, label }: { text: string; size: number; label: string }) {
  const { d, n } = useMemo(() => {
    const modules = qr(text); const n = modules.length; const eye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c > n - 8) || (r > n - 8 && c < 7); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (!modules[r][c] || eye(r, c)) continue; let end = c; while (end + 1 < n && modules[r][end + 1] && !eye(r, end + 1)) end += 1; d += `M${c} ${r}H${end + 1}V${r + 1}H${c}Z`; c = end; } return { d, n };
  }, [text]);
  return <svg className="code" viewBox={`0 0 ${n} ${n}`} width={side} height={side} role="img" aria-label={label}><path d={d} shapeRendering="crispEdges" />{[[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y]) => <g key={`${x} ${y}`}><rect className="code-eye" x={x + 0.5} y={y + 0.5} width="6" height="6" rx="1.3" /><rect x={x + 2} y={y + 2} width="3" height="3" rx="0.8" /></g>)}</svg>;
}

/** His petal standing up: a voice is made of them. */
const PETAL = 'M0-1C.6-.62 .6.62 0 1C-.6.62-.6-.62 0-1Z';
/** How loud a voice is from its beginning to its end. */
async function peaks(url: string, count: number): Promise<number[]> {
  const room = new OfflineAudioContext(1, 1, 22_050); const sound = await room.decodeAudioData(await (await fetch(url)).arrayBuffer()); const all = sound.getChannelData(0); const each = Math.max(1, Math.floor(all.length / count)); const out = Array.from({ length: count }, (_, i) => { let sum = 0; for (let k = i * each; k < (i + 1) * each; k += 8) sum += all[k] * all[k]; return Math.sqrt((sum * 8) / each); });
  const most = Math.max(...out, 0.0001); return out.map((one) => one / most);
}
export function Wave({ count = 22, part = 1, levels, of = '', height = 20 }: { count?: number; /** How much of it was heard. */ part?: number; levels?: readonly number[] | null; of?: string; height?: number }) {
  const guess = useMemo(() => { const next = chance(numberOf(of) || 9); return Array.from({ length: count }, (_, i) => Math.abs(Math.sin(i * 0.62 + next() * 1.4)) * (0.55 + 0.45 * next())); }, [count, of]); const all = levels ?? guess;
  return <svg className="wave" viewBox={`0 0 ${count * 7} ${height}`} height={height} preserveAspectRatio="none" aria-hidden="true">{all.slice(0, count).map((level, i) => <path key={i} className={i / count < part ? undefined : 'is-left'} d={PETAL} transform={`translate(${i * 7 + 3.5} ${height / 2}) scale(5.2 ${(height / 2) * (0.24 + 0.76 * Math.min(1, level))})`} />)}</svg>;
}
/** Something that was spoken: one touch, and its petals fill while it is heard. */
export function Voice({ url, of, plays = false }: { url: string; of: string; /** It was asked for, and is heard as soon as it is there. */ plays?: boolean }) {
  const { t } = useWords(); const sound = useRef<HTMLAudioElement>(null); const [on, setOn] = useState(false); const [at, setAt] = useState(0); const [long, setLong] = useState(0); const [levels, setLevels] = useState<number[] | null>(null);
  const look = () => { const now = sound.current; if (!now) return; setAt(now.currentTime); if (Number.isFinite(now.duration)) setLong(now.duration); };
  useEffect(() => { let here = true; peaks(url, 22).then((all) => { if (here) setLevels(all); }, () => undefined); return () => { here = false; }; }, [url]);
  // A recording says how long it is only once its end was seen.
  const loaded = () => { const now = sound.current; if (!now) return; if (Number.isFinite(now.duration)) { look(); return; } const back = () => { now.removeEventListener('durationchange', back); now.currentTime = 0; look(); }; now.addEventListener('durationchange', back); now.currentTime = 1e6; };
  return <span className="voice"><audio ref={sound} src={url} preload="metadata" autoPlay={plays} onLoadedMetadata={loaded} onTimeUpdate={look} onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); }} />
    <button type="button" className={`voice-play${on ? ' is-on' : ''}`} aria-label={on ? t('sound.pause') : t('sound.play')} onClick={() => { const now = sound.current; if (now) void (now.paused ? now.play().catch(() => undefined) : now.pause()); }}>{on ? <svg viewBox="0 0 100 100" width="17" height="17" aria-hidden="true"><path className="sign-line" d="M34 18V82M66 18V82" strokeWidth="9" /></svg> : <Sign name="tip" size={17} />}</button>
    <span className="voice-line"><Wave part={long && (on || at) ? at / long : on ? 0 : 1} levels={levels} of={of} /><input type="range" min="0" max={long || 1} step="0.1" value={at} aria-label={t('sound.place')} onChange={(event) => { const now = sound.current; if (now) { now.currentTime = Number(event.target.value); look(); } }} /></span><time>{clock(on || at ? at : long)}</time></span>;
}

/** What is still with somebody out on the land, and comes with one touch: a voice, or a picture. */
export function Rests({ of, voice, bytes, onWant }: { of: string; voice: boolean; bytes: number; onWant: () => void }) {
  const { t, language } = useWords(); const long = size(bytes, language); if (voice) return <button type="button" className="voice" aria-label={`${t('sound.play')}, ${long}`} onClick={onWant}><span className="voice-play"><Sign name="tip" size={17} /></span><span className="voice-line"><Wave of={of} /></span><small>{long}</small></button>;
  return <span className="shown-picture is-film"><button type="button" className="film-says" aria-label={`${t('media.open')}, ${long}`} onClick={onWant}><Sign name="down" size={24} /><span>{long}</span></button></span>;
}

/** A file: what it is called, how large it is, and it can be taken out. */
export function FileLine({ name, bytes, url, error }: { name: string; bytes: number; url: string | null; error?: string | null }) {
  const { t, language } = useWords(); const inside = <><Sign name="page" size={22} /><span className="file-words"><span>{name}</span><small>{error ? t(error === 'gone' ? 'media.gone' : 'media.away') : size(bytes, language)}</small></span>{url && <Sign name="down" size={20} />}</>;
  return url ? <a className="file" href={url} download={name || 'file'}>{inside}</a> : <span className="file">{inside}</span>;
}
/** A file that comes when it is touched, and goes to this device's own files. */
export function TakenLine({ path, object, name, bytes }: { path: string; object?: string | null; name: string; bytes: number }) {
  const { t, language } = useWords(); const { state, code, take } = useTaking(path, name); const part = useComing(object);
  return <button type="button" className={`file is-taken${state === 'comes' ? ' is-coming' : ''}`} aria-label={`${name}, ${t('media.take')}`} aria-busy={state === 'comes'} onClick={take} style={{ '--part': part ?? 0 } as CSSProperties}><Sign name="page" size={22} /><span className="file-words"><span>{name}</span><small role="status">{state === 'failed' ? t(code === 'gone' ? 'media.gone' : code === 'later' ? 'error.later' : 'media.away') : state === 'comes' && part !== null ? `${size(part * bytes, language)} / ${size(bytes, language)}` : size(bytes, language)}</small></span>{state === 'comes' ? <Thinks size={20} /> : <Sign name="down" size={20} />}</button>;
}
/** A film. A large one that is still with its author waits for a touch; the others are there at once. */
export function Film({ path, object, name = '', bytes, away, out, className = '', style }: { /** From somebody out on the land. */ out?: boolean; path: string; object?: string | null; /** What its file is called, for one that cannot be played here. */ name?: string; bytes: number; away?: boolean; className?: string; style?: CSSProperties }) {
  const { t, language } = useWords(); const [wanted, setWanted] = useState(false); const waits = waitsFor(bytes, away, out) && !wanted; const { url, error, fail } = useFilm(path, !waits, object); const part = useComing(object); const [there, setThere] = useState(false);
  // This browser does not know how it was made: it can be taken to the device, where something else plays it.
  if (error === 'shut') return <TakenLine path={path} object={object} name={name || t('media.file')} bytes={bytes} />;
  return <span className={`${className} is-film`} style={style}>{url && <video src={`${url}#t=0.001`} crossOrigin={url.startsWith('blob:') ? undefined : 'anonymous'} controls playsInline preload="metadata" autoPlay={wanted} onLoadedMetadata={() => setThere(true)} onError={fail} />}
    {!there && (error ? <span className="film-says">{t(error === 'gone' ? 'media.gone' : error === 'later' ? 'error.later' : 'media.away')}</span> : waits ? <button type="button" className="film-says" aria-label={`${t('sound.play')}, ${size(bytes, language)}`} onClick={() => setWanted(true)}><Sign name="tip" size={30} /><span>{size(bytes, language)}</span></button> : <span className="film-says" role="status"><Thinks size={22} />{part !== null && <span>{size(part * bytes, language)} / {size(bytes, language)}</span>}</span>)}</span>;
}
/** A picture, a film, a voice or a file of a post. Its place is there before it is. */
export function Shown({ media, onOpen }: { media: Media; onOpen?: () => void }) {
  const { t } = useWords(); const picture = media.type.startsWith('image/'); const video = media.type.startsWith('video/'); const sound = media.type.startsWith('audio/'); const { url, error } = useContent(picture || sound ? objectPath(media.object) : null); const ratio = media.width && media.height ? Math.min(2.6, Math.max(0.72, media.width / media.height)) : 1.6;
  if (sound) return url ? <span className="bubble is-voice"><Voice url={url} of={media.object} /></span> : <FileLine name={t('chat.voice')} bytes={media.bytes} url={null} error={error} />;
  if (!picture && !video) return <TakenLine path={objectPath(media.object)} object={media.object} name={media.name || t('media.file')} bytes={media.bytes} />;
  const style = { '--ratio': ratio } as CSSProperties; if (video) return <Film path={objectPath(media.object)} object={media.object} name={media.name} bytes={media.bytes} away={media.away} className="picture" style={style} />; if (!url) return <span className="picture is-empty" style={style}>{error && <span>{t(error === 'gone' ? 'media.gone' : 'media.away')}</span>}</span>;
  return <button type="button" className="picture" style={style} aria-label={t('media.open')} onClick={onOpen}><img src={url} alt={media.name ?? ''} /></button>;
}
