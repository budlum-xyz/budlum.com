/**
 * The five buttons, each in its own cubes of the ground. One sees into them
 * while they rest, and pressed they are the same drawing as a soft body. What
 * a button is called stands in the cubes beside it as soon as one comes near.
 */
import { useEffect, useState } from 'react';
import { writeHoles } from '../own/ground.ts';
import { Duo } from '../own/Sign.tsx';
import type { SignName } from '../own/signs.ts';
import { OWNERS, press, type Owner, type Plan, type Tab } from './tabs';
import { useWords } from './words';

const SIGN: Record<Owner, SignName> = { s: 'sparkle', q: 'lens', b: 'blender', u: 'usb', d: 'book' };
/** The buttons leave while the ground moves, and are back in their cubes when it lies still; on a phone they leave while something is written as well. */
export function useMoving(phone: boolean): { moves: boolean; writes: boolean; onMove: (on: boolean) => void } {
  const [moves, setMoves] = useState(false); const [writes, setWrites] = useState(false);
  useEffect(() => {
    if (!phone) { setWrites(false); return; }
    // A field has the keyboard at once. When it lets go the page waits for the finger: what it is about to press must not move away under it.
    const field = () => { const now = document.activeElement; return now instanceof HTMLElement && now.matches('textarea, input:not([type=range]):not([type=checkbox]):not([type=radio])'); }; let down = false; let wait = 0;
    const later = () => { window.clearTimeout(wait); wait = window.setTimeout(() => { if (!down) setWrites(field()); }, 160); }; const focus = () => { if (field()) { window.clearTimeout(wait); setWrites(true); } else later(); }; const press = () => { down = true; }; const lift = () => { down = false; later(); };
    const heard: [string, () => void][] = [['focusin', focus], ['focusout', later], ['pointerdown', press], ['pointerup', lift], ['pointercancel', lift]]; for (const [name, on] of heard) document.addEventListener(name, on, { passive: true });
    return () => { window.clearTimeout(wait); for (const [name, on] of heard) document.removeEventListener(name, on); };
  }, [phone]);
  return { moves, writes, onMove: setMoves };
}
export function Rail({ tabs, plan, news, away, named }: { tabs: readonly Tab[]; plan: Plan; /** In how many places something new was said. */ news: number; /** They have left. */ away: boolean; /** Whether each says its name: before one knows them. */ named: boolean }) {
  const { t } = useWords(); const [near, setNear] = useState<Owner | null>(null); const names: Record<Owner, string> = { s: t('tab.wallet'), q: t('tab.search'), b: t('tab.mix'), u: t('tab.me'), d: t('tab.chats') };
  return <nav className={`rail${away ? ' is-away' : ''}${named ? ' is-named' : ''}`} aria-label={t('rail')} data-hole={named && plan.phone && !away ? writeHoles([[plan.columns / 2 - 5, plan.rows - 1, 10, 1], [1, 3, 2, 1], [plan.columns - 3, 3, 2, 1]]) : undefined}>
    {OWNERS.map((by, i) => {
      const [column, row] = plan.keys[by]; const on = tabs.some((tab) => tab.by === by); const says = !plan.phone && (named || near === by); const told = by === 'd' && news > 0; const above = row < plan.rows / 2;
      return <button key={by} type="button" className={`key is-${by}${says ? ' is-near' : ''}`} data-figma="key" data-hole={away ? undefined : writeHoles([says ? [column, row, 6, 2] : [column, row, 2, 2]])} style={{ '--x': column, '--y': row, '--i': i, '--far': above ? -1 : 1 } as React.CSSProperties} aria-label={told ? `${names[by]}, ${t('chat.unread', { count: news })}` : names[by]} aria-expanded={on} onPointerEnter={(event) => { if (event.pointerType === 'mouse') setNear(by); }} onPointerLeave={() => setNear((one) => (one === by ? null : one))} onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) setNear(by); }} onBlur={() => setNear((one) => (one === by ? null : one))} onClick={() => press(by)}>
        <span className="key-sign"><Duo name={SIGN[by]} as={by === 's' ? 'cross' : undefined} on={on} size={plan.phone ? 24 : 26} />{told && <svg className="ribbon" viewBox="0 0 16 34" aria-hidden="true"><path d="M0 0H16V34L8 26.6L0 34Z" /></svg>}</span><span className="key-name" aria-hidden="true">{names[by]}</span></button>;
    })}</nav>;
}
