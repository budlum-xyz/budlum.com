/** The five buttons. They have no ground of their own; one sees into them while they rest, and pressed each is the same drawing in its planes. */
import { useEffect, useRef, useState } from 'react';
import type { Pressed } from '../own/pressed';
import { Key } from '../own/Sign';
import { FIRST, press, type Owner, type Tab } from './tabs';
import { useWords } from './words';

type Button = { by: Owner; name: Pressed };
const ABOVE: Button[] = [{ by: 's', name: 'sparkle' }, { by: 'q', name: 'lens' }]; const BELOW: Button[] = [{ by: 'b', name: 'blender' }, { by: 'u', name: 'usb' }, { by: 'd', name: 'book' }];
/** How long the page rests before the buttons are back. */
const REST = 420;

/** On a phone the buttons leave while a finger moves the page, and while something is written. They come back when all of it rests, so that nothing moves away under a finger. */
export function useMoving(phone: boolean): { moving: boolean; writing: boolean } {
  const [moving, setMoving] = useState(false); const [writes, setWrites] = useState(false); const timer = useRef(0);
  useEffect(() => {
    if (!phone) { setMoving(false); setWrites(false); return; }
    let touched = 0; let writing = false; const by = () => { touched = performance.now(); };
    const rest = () => { window.clearTimeout(timer.current); if (!writing) timer.current = window.setTimeout(() => { setMoving(false); setWrites(false); }, REST); };
    const scrolled = () => { if (performance.now() - touched > 1400) return; setMoving(true); rest(); };
    const focus = () => { const now = document.activeElement; const next = now instanceof HTMLElement && now.matches('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])'); if (next === writing) return; writing = next; if (writing) { window.clearTimeout(timer.current); setMoving(true); setWrites(true); } else rest(); };
    const later = () => window.setTimeout(focus, 0);
    document.addEventListener('touchmove', by, { passive: true }); document.addEventListener('wheel', by, { passive: true }); document.addEventListener('scroll', scrolled, { passive: true, capture: true }); document.addEventListener('focusin', focus); document.addEventListener('focusout', later);
    return () => { window.clearTimeout(timer.current); document.removeEventListener('touchmove', by); document.removeEventListener('wheel', by); document.removeEventListener('scroll', scrolled, { capture: true }); document.removeEventListener('focusin', focus); document.removeEventListener('focusout', later); };
  }, [phone]);
  return { moving, writing: writes };
}

export function Rail({ tabs, waiting }: { tabs: Tab[]; waiting: number }) {
  const { t } = useWords();
  const key = ({ by, name }: Button) => {
    const on = tabs.some((tab) => tab.by === by); const said = t(`tab.${FIRST[by]}`); const news = by === 'd' && waiting > 0;
    // Pressed, the sparkle stands as the cross that closes what it opened.
    return <button key={by} type="button" className={`rail-key is-${name}`} data-figma="key" aria-label={news ? `${said}, ${t('chat.unread', { count: waiting })}` : said} title={said} aria-expanded={on} onClick={() => press(by)}><Key name={name} on={on} news={news} /></button>;
  };
  return <nav className="rail" aria-label={t('rail')}><div className="rail-above">{ABOVE.map(key)}</div><div className="rail-below">{BELOW.map(key)}</div></nav>;
}
