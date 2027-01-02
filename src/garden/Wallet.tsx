/**
 * The wallet. What is in it, large; and two things one can do. A payment is
 * written in one line, and it is confirmed on the phone and not here: the
 * flower turns until that is done, and then it opens.
 */
import { useEffect, useMemo, useState } from 'react';
import { Bloom, Duo } from '../own/Sign.tsx';
import type { SignName } from '../own/signs.ts';
import { Code, Copy, Figure, Nothing, Waits } from './bits';
import { WRITTEN, type Language } from './l10n';
import { LocalError } from './local';
import { called, Face, useFriends, useKnown, useMe } from './People';
import { use } from './session';
import { Tab, useHere } from './Tab';
import { short, useReason, useWords } from './words';
import { Asks, useConfirmed } from './Yes';

/** To whom one was about to send when the wallet was opened. */
let meant: string | null = null; const asked = new Set<() => void>();
export function payee(address: string) { meant = address; asked.forEach((tell) => tell()); }
const ADDRESS = /^0x[0-9a-f]{64}$/i;
/** Whoever wants to know what was given to whom, once it is on its way: in the game it is seen. */
const given = new Set<(to: string, bud: number) => void>();
export function onGiven(on: (to: string, bud: number) => void): () => void { given.add(on); return () => { given.delete(on); }; }
/** One BUD in the units the chain counts in. */
const UNIT = 1_000_000;
const bud = (units: number, language: Language) => new Intl.NumberFormat(WRITTEN[language], { maximumFractionDigits: 6 }).format(units / UNIT);
/** What is typed as an amount, in units; null when it is none. */
export function unitsOf(typed: string): number | null { const found = /^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(typed.trim()); if (!found) return null; const units = Number(found[1]) * UNIT + Number((found[2] ?? '').padEnd(6, '0')); return units > 0 ? units : null; }

export function Wallet() {
  const { t, language } = useWords(); const reason = useReason(); const { plan } = useHere(); const me = useMe(); const known = useKnown(); /* By their name one finds friends. Somebody out on the land may be called the same: they are given something beside them, or by their address. */ const friends = useFriends(); const { data, error, again } = use<{ address: string; balance: number | null }>('wallet', {}, (event) => event.type === 'testnet' || event.type === 'status'); const [shows, setShows] = useState<'none' | 'take' | 'send'>('send'); const [to, setTo] = useState<string | null>(meant); const [text, setText] = useState(''); const [sum, setSum] = useState(''); const [stands, setStands] = useState<'writes' | 'asks' | 'refused' | 'sent'>('writes'); const [wrong, setWrong] = useState<string | null>(null); const { confirmed, stop } = useConfirmed();
  useEffect(() => { const tell = () => { if (meant) { setTo(meant); setShows('send'); setStands('writes'); meant = null; } }; asked.add(tell); tell(); return () => { asked.delete(tell); }; }, []);
  const amount = unitsOf(sum); const person = to ? known.get(to) : undefined; const people = useMemo(() => [...friends.values()].filter((one) => one.address !== me), [friends, me]); const words = text.trim().toLowerCase(); const found = !to && words && !ADDRESS.test(text.trim()) ? people.filter((one) => called(one).toLowerCase().includes(words)).slice(0, 4) : []; const enough = data?.balance === null || data?.balance === undefined || amount === null || amount <= data.balance; const can = to !== null && amount !== null && enough && stands !== 'asks';
  const send = async () => { if (!can || !to || amount === null) return; setStands('asks'); setWrong(null); try { await confirmed('wallet.send', { to, amount }, t('yes.send', { amount: bud(amount, language), name: person ? called(person) : short(to) })); setStands('sent'); given.forEach((tell) => tell(to, amount / UNIT)); void again(); } catch (failed) { const code = failed instanceof LocalError ? failed.code : 'error'; setStands(code === 'cancelled' || code === 'auth_required' ? 'refused' : 'writes'); if (code !== 'cancelled' && code !== 'auth_required') setWrong(code); } };
  const turn = (next: 'take' | 'send') => { setShows(shows === next ? 'none' : next); setStands('writes'); setWrong(null); }; const act = (sign: SignName, which: 'take' | 'send', label: string) => <button type="button" className="do" aria-pressed={shows === which} aria-expanded={shows === which} onClick={() => turn(which)}><Duo name={sign} on={shows === which} size={25} /><span>{label}</span></button>;
  return <Tab name={t('tab.wallet')}><div className="wallet"><p className="figure" aria-live="polite">{data ? <Figure unit={t('wallet.unit')}>{data.balance === null ? '\u2026' : bud(data.balance, language)}</Figure> : error ? <Nothing again={t('again')} onAgain={() => void again()}>{reason(error)}</Nothing> : <Waits />}</p>
    <div className="doings is-left">{act('take', 'take', t('wallet.receive'))}{act('send', 'send', t('wallet.send'))}</div>
    {shows === 'take' && data && <div className="invite"><Code text={data.address} size={plan.phone ? 168 : 200} label={t('wallet.address')} /><Copy text={data.address} shown={short(data.address)} label={t('wallet.address')} /></div>}
    {shows === 'send' && <div className="pay"><div className="field pay-line">{to ? <button type="button" className="pay-who" aria-label={`${t('wallet.to')}: ${person ? called(person) : short(to)}`} disabled={stands === 'asks'} onClick={() => { setTo(null); setText(''); setStands('writes'); }}>{person ? <Face who={person} size={26} /> : null}<span>{person ? called(person) : short(to)}</span></button> : <input aria-label={t('wallet.whom')} placeholder={t('wallet.whom')} value={text} autoComplete="off" spellCheck={false} autoFocus={window.matchMedia('(hover: hover)').matches} onChange={(event) => { const next = event.target.value; if (ADDRESS.test(next.trim())) { setTo(next.trim()); setText(''); } else setText(next); }} />}
      {to && <label className="pay-sum"><input aria-label={t('wallet.amount')} inputMode="decimal" placeholder="0" value={sum} disabled={stands === 'asks'} size={Math.max(1, sum.length)} autoFocus onChange={(event) => { setSum(event.target.value); setStands('writes'); setWrong(null); }} onKeyDown={(event) => { if (event.key === 'Enter') void send(); }} /><span>{t('wallet.unit')}</span></label>}<button type="button" className="press" aria-label={t('send')} title={t('send')} disabled={!can} onClick={() => void send()}><Duo name="send" on={can || stands === 'asks'} size={21} /></button></div>
      {!to && (found.length > 0 || !words) && people.length > 0 && <ul className="pay-people">{(words ? found : people.slice(0, 6)).map((one) => <li key={one.address}><button type="button" onClick={() => { setTo(one.address); setText(''); }}><Face who={one} size={28} /><span>{called(one)}</span></button></li>)}</ul>}
      {!enough && stands === 'writes' && <p className="wrong" role="alert">{t('wallet.less')}</p>}{wrong && <p className="wrong" role="alert">{reason(wrong)}</p>}
      {stands === 'asks' ? <Asks onStop={() => { stop(); setStands('writes'); }} /> : stands !== 'writes' && <p className={`pay-state is-${stands}`} role="status"><Bloom on={stands === 'sent'} size={28} /><span>{t(stands === 'sent' ? 'wallet.sent' : 'yes.refused')}</span>{stands === 'refused' && <button type="button" className="link" onClick={() => void send()}>{t('again')}</button>}</p>}</div>}</div></Tab>;
}
