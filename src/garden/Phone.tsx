/** The phone behind the gardens: its wallet, how it looks and behaves, and the words its key is made of. */
import { useState } from 'react';
import { Choose } from '../look/Choose';
import { useLook, type Look } from '../look/look';
import { call } from './local';
import { called, Copy, Line, Panel, Person, Press, Reason, Switch, Title, Trouble, Twice, useDoing, useMembers, Waiting } from './bits';
import { LANGUAGES, WRITTEN, type Language } from './l10n';
import { size } from './media';
import { useHere } from './Nest';
import { Code } from './Outside';
import { forgetAnswers, leaveApp, refreshStatus, use, useSession } from './session';
import type { NodeView, Settings as Choices } from './types';
import { moment, short, useWords } from './words';
import { Asking, useConfirmed } from './Yes';
import { Sign } from '../own/Sign';

/** One BUD in the units the chain counts in. */
const UNIT = 1_000_000;
const bud = (units: number, language: string) => new Intl.NumberFormat(WRITTEN[language as Language], { maximumFractionDigits: 6 }).format(units / UNIT);
/** What is typed as an amount, in units; null when it is none. */
export function unitsOf(typed: string): number | null {
  const found = /^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(typed.trim());
  if (!found) return null;
  const units = Number(found[1]) * UNIT + Number((found[2] ?? '').padEnd(6, '0'));
  return units > 0 ? units : null;
}

/**
 * The sparkle: what this phone holds. It is given the way a message is sent:
 * whom, how much, and half a sparkle that sends it, in one line under the
 * number. The app asks before anything leaves.
 */
export function Wallet() {
  const { t, language } = useWords(); const { data, again } = use<{ address: string; balance: number | null }>('wallet', {}, (event) => event.type === 'testnet' || event.type === 'status'); const { doing, error, run } = useDoing(); const { asking, confirmed, stop } = useConfirmed(); const members = useMembers(); const here = useHere();
  const [part, setPart] = useState<'receive' | 'send' | null>(null); const [to, setTo] = useState(''); const [amount, setAmount] = useState(''); const [sent, setSent] = useState(false); const [typed, setTyped] = useState(false);
  const units = unitsOf(amount); const balance = data?.balance ?? null; const figure = balance === null ? '\u2026' : bud(balance, language); const turn = (next: 'receive' | 'send') => { setSent(false); setPart(part === next ? null : next); }; const others = [...members.values()].filter((member) => !member.you); const whole = /^0x[0-9a-f]{64}$/i.test(to.trim()); const whom = members.get(to);
  const send = () => void run(async () => { if (!units) return; await confirmed('wallet.send', { to: to.trim(), amount: units }, t('yes.send', { amount: bud(units, language), name: whom ? called(whom) : short(to.trim()) })); setTo(''); setAmount(''); setSent(true); setPart(null); setTyped(false); await again(); });
  // However much it is, all of it is there to be read.
  const room = Math.min(1.75, (here.plan.wide - 5) / (figure.length * 0.62));
  return <Panel className="is-wallet">
    <p className="figure"><strong style={{ fontSize: `calc(var(--c) * ${room.toFixed(2)})` }}>{figure}</strong><span>{t('wallet.unit')}</span></p>
    <div className="keys-row"><button type="button" className={`key-cell${part === 'receive' ? ' is-lit' : ''}`} aria-expanded={part === 'receive'} onClick={() => turn('receive')}><span><Sign name="take" size={1.1} /></span>{t('wallet.receive')}</button><button type="button" className={`key-cell${part === 'send' ? ' is-lit' : ''}`} aria-expanded={part === 'send'} disabled={balance === null} onClick={() => turn('send')}><span><Sign name="send" size={1.1} /></span>{t('wallet.send')}</button></div>
    <Reason code={error} />{sent && <p className="quiet is-middle" role="status">{t('wallet.sent')}</p>}
    {part === 'receive' && data && <div className="invite"><Code text={data.address} label={t('wallet.address')} /><Copy text={data.address} shown={short(data.address)} label={t('wallet.address')} /></div>}
    {part === 'send' && <form className="give" onSubmit={(event) => { event.preventDefault(); if (units && whole && !doing) send(); }}>
      <div className="give-whom" role="radiogroup" aria-label={t('wallet.to')}>{others.map((who) => <button key={who.address} type="button" role="radio" aria-checked={to === who.address} aria-label={called(who)} title={called(who)} className={to === who.address ? 'is-on' : undefined} onClick={() => { setTyped(false); setTo(to === who.address ? '' : who.address); }}><Person who={who} size={1.6} /></button>)}<Press icon="pencil" size={1} label={t('wallet.to')} on={typed} onClick={() => { setTyped(!typed); setTo(''); }} /></div>
      {typed && <div className="field-line"><input value={to} spellCheck={false} autoCapitalize="none" autoComplete="off" placeholder={t('wallet.to')} aria-label={t('wallet.to')} autoFocus onChange={(event) => setTo(event.target.value)} /></div>}
      <div className="field-line is-amount"><span className="give-to">{whom ? called(whom) : whole ? short(to.trim()) : t('wallet.whom')}</span><input value={amount} inputMode="decimal" autoComplete="off" placeholder="0" aria-label={t('wallet.amount')} onChange={(event) => setAmount(event.target.value)} /><span>{t('wallet.unit')}</span><Press type="submit" icon="next" size={0.9} className={units && whole ? 'is-full' : ''} label={t('send')} disabled={doing || !whole || !units} /></div></form>}
    {asking && <Asking what={asking} onStop={stop} />}
  </Panel>;
}

/** The blocks of the garden, the newest on top. */
export function Blocks() {
  const { t, language } = useWords(); const { data, error, again } = use<NodeView>('node', {}, (event) => event.type === 'posts' || event.type === 'status' || event.type === 'members');
  return <Panel top={<Title title={t('tab.node')} />}>{!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting /> : <ol className="chain">{data.blocks.map((block) => <li key={block.number}><strong>{block.number}</strong>{block.producer && <span className="chain-who"><Person who={block.producer} size={1} />{called(block.producer)}</span>}{block.at && <time>{moment(block.at, language)}</time>}</li>)}</ol>}</Panel>;
}

export type Looks = { putOn: (look: Partial<Look>) => void; language: Language; setLanguage: (language: Language) => void };
export function Settings({ putOn, language, setLanguage }: Looks) {
  const { t } = useWords(); const here = useHere(); const look = useLook(); const { status } = useSession(); const { data, again } = use<Choices>('settings'); const { doing, error, run } = useDoing();
  const change = (what: Partial<Choices>) => void run(async () => { await call('settings.set', what); await again(); });
  return <Panel top={<Title title={t('tab.settings')} />} className="is-settings">
    <Line label={t('settings.hue')}><Choose look={look} onLook={putOn} open names={{ ground: t('settings.ground'), ink: t('settings.ink'), ring: t('settings.ring'), hue: t('settings.hue') }} /></Line>
    <Line label={t('settings.language')}><span className="chips" role="radiogroup" aria-label={t('settings.language')}>{LANGUAGES.map((other) => <button key={other} type="button" role="radio" aria-checked={language === other} lang={other} className={`button${language === other ? ' is-lit' : ''}`} onClick={() => setLanguage(other)}>{t(`language.${other}`)}</button>)}</span></Line>
    <Line label={t('settings.boot')}><Switch on={data?.start_on_boot ?? false} label={t('settings.boot')} disabled={!data || doing} onTurn={() => change({ start_on_boot: !data?.start_on_boot })} /></Line>
    <Line label={t('settings.wifi')}><Switch on={data?.wifi_only ?? false} label={t('settings.wifi')} disabled={!data || doing} onTurn={() => change({ wifi_only: !data?.wifi_only })} /></Line>
    <Room />
    <Line label={t('tab.keys')} onClick={() => here.open('keys')} />
    <Reason code={error} />
    <p className="foot"><span className="quiet">{status?.version}</span><Twice label={t('way.forget')} sure={t('sure')} onYes={leaveApp} /></p>
  </Panel>;
}

/** The space the gardens may take on this phone: seven cubes, each twice the one before. */
function Room() {
  const { t, language } = useWords(); const { data, again } = use<{ quota_bytes: number; used_bytes: number }>('data'); const { doing, error, run } = useDoing();
  const steps = [512, 1024, 2048, 4096, 8192, 16384, 32768].map((mb) => mb * 1024 * 1024); const at = data ? Math.max(0, steps.findIndex((bytes) => bytes >= data.quota_bytes)) : 0;
  if (!data) return null;
  return <><Line label={t('data.quota')} sub={`${size(data.used_bytes, language)} / ${size(steps[at], language)}`}><span className="room" role="radiogroup" aria-label={t('data.quota')}>{steps.map((bytes, i) => <button key={bytes} type="button" role="radio" aria-checked={i === at} aria-label={size(bytes, language)} title={size(bytes, language)} className={i <= at ? 'is-lit' : undefined} disabled={doing} onClick={() => void run(async () => { await call('data.quota', { bytes }); await again(); })} />)}</span></Line><Reason code={error} /></>;
}

/** The words this user's key is made of. They are behind the eye: shut until the app has asked. */
export function Keys() {
  const { t } = useWords(); const { doing, error, run } = useDoing(); const { asking, confirmed, stop } = useConfirmed(); const [shown, setShown] = useState<{ words: string[]; checked: boolean } | null>(null); const [restoring, setRestoring] = useState(false); const [phrase, setPhrase] = useState(''); const words = phrase.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const all = shown?.words ?? (restoring ? words : []); const show = () => void run(async () => setShown(await confirmed('wallet.words', {}, t('yes.words'))));
  return <Panel top={<Title title={t('tab.keys')}>{!restoring && <Press icon={shown ? 'eye' : 'shut'} size={1.6} label={t(shown ? 'wallet.hide' : 'wallet.show')} lit={shown !== null} disabled={doing} onClick={() => (shown ? setShown(null) : show())} />}</Title>}>
    <ol className="key-words" aria-hidden={!shown && !restoring ? true : undefined}>{Array.from({ length: 24 }, (_, i) => <li key={i} className={all[i] ? undefined : 'is-free'}>{all[i] ?? ''}</li>)}</ol>
    {shown && !shown.checked && <p className="quiet is-middle">{t('wallet.noLock')}</p>}{!shown && !restoring && <p className="quiet is-middle">{t('wallet.wordsNote')}</p>}
    {restoring ? <form className="restore" onSubmit={(event) => { event.preventDefault(); void run(async () => { await confirmed('wallet.restore', { words }, t('wallet.restore')); setPhrase(''); setRestoring(false); forgetAnswers(); await refreshStatus(); }); }}><textarea rows={3} value={phrase} autoFocus autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder={t('wallet.restoreWords')} aria-label={t('wallet.restoreWords')} onChange={(event) => setPhrase(event.target.value)} /><p className="quiet is-middle">{t('wallet.restoreNote')}</p><p className="actions"><button className="button is-lit" disabled={doing || words.length !== 24}>{t('wallet.restore')}</button><button type="button" className="button" onClick={() => { setPhrase(''); setRestoring(false); }}>{t('cancel')}</button></p></form>
      : <p className="actions"><button type="button" className="button" onClick={() => { setShown(null); setRestoring(true); }}>{t('wallet.restore')}</button></p>}
    <Reason code={error} />{asking && <Asking what={asking} onStop={stop} />}
  </Panel>;
}
