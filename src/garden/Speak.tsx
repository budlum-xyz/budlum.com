/**
 * What is said, and where one says it. In a chat of two, in a group and under
 * a post it is the same: words in bubbles, one's own on the right, and under
 * them one place to write in, whose sparkle has the way into the game and the
 * files.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useGoing } from '../own/going.ts';
import { Duo, Sign, Thinks } from '../own/Sign.tsx';
import { clock, Wave } from './bits';
import { keepDraft, useDraftOf, wentOn, writesIn } from './drafts';
import { useHeld, useHeldAround } from './held';
import { recorder } from './media';
import { Press } from './Tab';
import { useWords } from './words';

type Bubble = { own: boolean; /** Whose it is, where there are several; it stands under the last of what they said. */ face?: ReactNode; /** Whether there are others at all. */ among?: boolean; children: ReactNode; /** What it answers to. */ quote?: { name: string; text: string } | null; kind?: 'text' | 'voice' | 'picture' | 'file' | 'codes'; acts?: ReactNode; note?: ReactNode; onTouch?: () => void; /** It was held. */ onHold?: () => void; label?: string; id?: string; close?: boolean; /** Whether it was said while one looks on. */ fresh?: boolean };
/**
 * One thing somebody said. What can be done with it comes out from behind it:
 * of words with a touch, and of everything when it is held. A picture opens
 * with a touch, a file is fetched and a voice is heard: those are held.
 */
export function Bubble({ own, face, among = false, children, quote, kind = 'text', acts, note, onTouch, onHold, label, id, close = false, fresh = false }: Bubble) {
  const going = useGoing(Boolean(acts), 360); const were = useRef(acts); if (acts) were.current = acts; const words = useHeld(onTouch, onHold ?? onTouch); const around = useHeldAround(onHold ?? onTouch);
  const inside = <>{quote && <span className="quote"><strong>{quote.name}</strong><span>{quote.text}</span></span>}{children}</>; const bare = kind === 'picture' || kind === 'codes';
  return <li className={`said${own ? ' is-own' : ''}${among ? ' is-among' : ''}${close ? ' is-close' : ''}${fresh ? ' is-fresh' : ''}`} data-said={id}><span className="said-line">{among && !own && <span className="said-face">{face}</span>}{onTouch && !bare && kind !== 'voice' && kind !== 'file' ? <button type="button" className={`bubble is-${kind}`} aria-expanded={acts !== undefined && acts !== null} aria-label={label} {...words}>{inside}</button> : <span className={`${bare ? 'shown' : 'bubble'} is-${kind}`} {...around} onClick={(event) => { if (onTouch && !(event.target instanceof Element && event.target.closest('button, a, input, video'))) onTouch(); }}>{inside}</span>}{going && <span className={`acts${going === 'goes' ? ' is-going' : ''}`} inert={going === 'goes'}>{acts || were.current}</span>}</span>{note && <span className="said-note">{note}</span>}</li>;
}
/** Somebody is writing: their bubble is there already, and in it Bud's four petals open and close. */
export const Writing = ({ face, among = false, label }: { face?: ReactNode; among?: boolean; label: string }) => <li className={`said is-fresh is-writing${among ? ' is-among' : ''}`}><span className="said-line">{among && <span className="said-face">{face}</span>}<span className="bubble" role="status" aria-label={label}><Thinks size={18} /></span></span></li>;
export const DayLine = ({ children }: { children: ReactNode }) => <li className="day">{children}</li>;

type Composer = {
  /** Under which name what was begun is kept. */ draft: string; onSay: (text: string) => void; onFile?: (files: FileList) => void; onVoice?: (sound: Blob, seconds: number) => void; to?: { name: string; onStop: () => void } | null; placeholder: string; disabled?: boolean; /** A letter was written, or nothing is left of what was. */ onType?: (some: boolean) => void; /** Into the game of the group, where it is not open already. */ onGame?: () => void;
};
export function Composer({ draft, onSay, onFile, onVoice, onGame, onType, to, placeholder, disabled = false }: Composer) {
  const { t } = useWords(); const text = useDraftOf(draft); const [open, setOpen] = useState(false); const going = useGoing(open, 300); const [voice, setVoice] = useState<{ stop: () => Promise<Blob>; cancel: () => void } | null>(null); const [since, setSince] = useState(0); const [refused, setRefused] = useState(false); const place = useRef<HTMLTextAreaElement>(null); const files = useRef<HTMLInputElement>(null);
  const change = (next: string) => keepDraft(draft, next); const gone = useRef(false); const asks = useRef(false); useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  // The chat came to be while its second word was written.
  useLayoutEffect(() => { const field = place.current; if (!field || !wentOn(draft)) return; field.focus({ preventScroll: true }); field.setSelectionRange(field.value.length, field.value.length); }, []);
  // It is as high as what stands in it, up to six lines.
  useLayoutEffect(() => { const field = place.current; if (!field) return; field.style.height = '0'; field.style.height = `${Math.min(120, field.scrollHeight)}px`; }, [text, open, voice]);
  useEffect(() => { if (to) place.current?.focus({ preventScroll: true }); }, [to?.name]); useEffect(() => { if (!voice) return; const timer = window.setInterval(() => setSince((n) => n + 1), 1000); return () => { window.clearInterval(timer); voice.cancel(); }; }, [voice]);
  const say = () => { const words = text.trim(); if (!words || disabled) return; change(''); onType?.(false); onSay(words); place.current?.focus({ preventScroll: true }); };
  // The browser may ask the user first, and they may take their time: pressed again it asks no second time, and whoever closed the tab meanwhile is not listened to.
  const speak = async () => { if (asks.current) return; asks.current = true; setRefused(false); try { const next = await recorder(); if (gone.current) next.cancel(); else { setSince(0); setVoice(next); } } catch { setRefused(true); window.setTimeout(() => setRefused(false), 4000); } finally { asks.current = false; } };
  const goes = useRef(false); const spoken = async () => { if (!voice || !onVoice || goes.current) return; goes.current = true; const seconds = since; try { const sound = await voice.stop(); setVoice(null); if (sound.size) onVoice(sound, seconds); } finally { goes.current = false; } };
  if (voice) return <div className="composer is-voice" role="group" aria-label={t('chat.voice')}><Press sign="cross" label={t('cancel')} size={21} onClick={() => { voice.cancel(); setVoice(null); }} /><span className="composer-wave"><Wave count={30} height={22} of={draft} /></span><time role="timer">{clock(since)}</time><button type="button" className="press" aria-label={t('send')} title={t('send')} onClick={() => void spoken()}><Duo name="send" on size={21} /></button></div>;
  return <div className="composer-box">{to && <p className="answers"><span>{t('words.answerTo', { name: to.name })}</span><Press sign="cross" label={t('cancel')} size={16} onClick={to.onStop} /></p>}{refused && <p className="answers" role="alert">{t('call.microphone')}</p>}
    <div className={`composer${open ? ' is-open' : ''}${going === 'goes' ? ' was-open' : ''}${text ? ' is-full' : ''}`}>
      {onFile ? <button type="button" className="press composer-spark" aria-label={t('chat.add')} title={t('chat.add')} aria-expanded={open} onClick={() => setOpen(!open)}><Duo name="sparkle" as="cross" on={open} size={21} /></button> : <span className="composer-spark is-still"><Sign name="sparkle" size={21} /></span>}
      {going && <span className={`composer-signs${going === 'goes' ? ' is-going' : ''}`} inert={going === 'goes'}>{onGame && <Press sign="game" label={t('chat.game')} size={21} onClick={() => { setOpen(false); onGame(); }} />}<Press sign="page" label={t('chat.file')} size={21} onClick={() => { files.current?.click(); setOpen(false); }} /></span>}
      <textarea ref={place} rows={1} value={text} maxLength={5000} aria-label={placeholder} placeholder={placeholder} enterKeyHint="send" hidden={open} onFocus={() => writesIn(draft, true)} onBlur={() => writesIn(draft, false)} onChange={(event) => { change(event.target.value); onType?.(event.target.value.trim() !== ''); }} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia('(any-pointer: fine)').matches) { event.preventDefault(); say(); } }} />
      {onVoice && !text && !open && <Press sign="mic" label={t('chat.voice')} size={21} onClick={() => void speak()} />}
      <button type="button" className="press composer-send" aria-label={t('send')} title={t('send')} disabled={!text.trim() || disabled} onPointerDown={(event) => event.preventDefault()} onClick={say}><Duo name="send" on={text.trim() !== ''} size={21} /></button>
      {onFile && <input ref={files} type="file" multiple hidden onChange={(event) => { if (event.target.files?.length) onFile(event.target.files); event.target.value = ''; }} />}
    </div></div>;
}
