/** The phone behind the garden: its wallet, its place in the testnet, its node, its gardens and how it behaves. */
import { useState, type CSSProperties } from 'react';
import { call } from './local';
import { Avatar, called, confirmed, Press, Reason, Shell, Trouble, useDoing, Waiting, type Standing } from './bits';
import { open } from './columns';
import { Drawing } from './Drawing';
import { Icon, type IconName } from './Icon';
import { size } from './media';
import { Code } from './Outside';
import { forgetAnswers, leaveApp, refreshStatus, use, useSession } from './session';
import { LANGUAGES, type Language } from './l10n';
import { THEMES, type Theme } from './screens';
import type { NodeView, Settings as Choices } from './types';
import { moment, short, useWords, type Words } from './words';

/** One BUD in the units the chain counts in. */
const UNIT = 1_000_000;
const bud = (units: number, language: string) => new Intl.NumberFormat(language, { maximumFractionDigits: 6 }).format(units / UNIT);
/** What is typed as an amount, in units; null when it is none. */
export function unitsOf(typed: string): number | null {
  const found = /^(\d{1,9})(?:[.,](\d{1,6}))?$/.exec(typed.trim());
  if (!found) return null;
  const units = Number(found[1]) * UNIT + Number((found[2] ?? '').padEnd(6, '0'));
  return units > 0 ? units : null;
}

/** The testnet as this phone stands in it, in one line. */
export function useTestnet(): { name: string; line: string } {
  const { t, language } = useWords(); const seen = useSession().status?.testnet; const state = seen?.state ?? 'looking';
  const month = seen?.month ? new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }).format(new Date(`${seen.month}-15T12:00:00Z`)) : '';
  const line = seen?.members ? t('testnet.seen', { month, here: seen.here ?? 1, members: seen.members, height: seen.height ?? 0 }) : t(`testnet.${state}.text` as 'testnet.looking.text');
  return { name: t(`testnet.${state}` as 'testnet.looking'), line };
}

function Tile({ icon, label, on, onClick, disabled }: { icon: IconName; label: string; on?: boolean; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className={`tile${on ? ' is-on' : ''}`} aria-expanded={on} disabled={disabled} onClick={onClick}><Icon name={icon} /><span>{label}</span></button>;
}

/** The first button: what this phone holds of the testnet, and what it does for it. */
export function Wallet({ column, one }: Standing) {
  const { t, language } = useWords(); const { status } = useSession(); const { data, again } = use<{ address: string; balance: number | null }>('wallet', {}, (event) => event.type === 'testnet' || event.type === 'status'); const { doing, error, run } = useDoing();
  const [part, setPart] = useState<'receive' | 'send' | null>(null); const [copied, setCopied] = useState(false); const [to, setTo] = useState(''); const [amount, setAmount] = useState(''); const [sent, setSent] = useState(false);
  const me = status?.garden?.me ?? { address: status?.address ?? '', name: null, about: '', avatar: null }; const testnet = useTestnet(); const units = unitsOf(amount); const balance = data?.balance ?? null; const turn = (next: 'receive' | 'send') => { setSent(false); setPart(part === next ? null : next); };
  return <Shell {...{ column, one }} label={t('column.wallet')}>
    <header className="person"><Press icon="gear" label={t('column.settings')} onClick={() => open('settings')} /><Avatar who={me} size="big" /><Press icon="pencil" label={t('me.edit')} onClick={() => open('me')} /></header>
    <p className="person-name"><strong>{called(me)}</strong><span>{short(me.address)}</span></p>
    <p className="figure">{balance === null ? '\u2026' : bud(balance, language)}<span> BUD</span></p><p className="quiet is-middle">{t('wallet.test')}</p>
    <div className="tiles"><Tile icon="receive" label={t('wallet.receive')} on={part === 'receive'} onClick={() => turn('receive')} /><Tile icon="clock" label={t('column.node')} onClick={() => open('node')} /><Tile icon="give" label={t('wallet.send')} on={part === 'send'} disabled={balance === null} onClick={() => turn('send')} /></div>
    {part === 'receive' && data && <div className="invite"><Code text={data.address} label={t('wallet.address')} /><p className="address"><code>{data.address}</code></p><p className="actions is-middle"><button type="button" className="button" onClick={() => void navigator.clipboard?.writeText(data.address).then(() => setCopied(true))}>{t(copied ? 'copied' : 'copy')}</button></p></div>}
    {part === 'send' && <form className="edit" onSubmit={(event) => { event.preventDefault(); if (units && !doing) void run(async () => { await confirmed('wallet.send', { to: to.trim(), amount: units }); setTo(''); setAmount(''); setSent(true); await again(); }); }}><label className="paper-field"><span>{t('wallet.to')}</span><input value={to} spellCheck={false} autoCapitalize="none" autoFocus onChange={(event) => { setTo(event.target.value); setSent(false); }} /></label><label className="paper-field"><span>{t('wallet.amount')}</span><input value={amount} inputMode="decimal" onChange={(event) => setAmount(event.target.value)} /></label><p className="actions is-middle"><button className="button is-main" disabled={doing || !/^0x[0-9a-f]{64}$/i.test(to.trim()) || !units}>{t(doing ? 'wallet.confirm' : 'wallet.send')}</button></p>{sent && <p className="quiet is-middle" role="status">{t('wallet.sent')}</p>}</form>}
    <Reason code={error} />
    <div className="tokens">
      <div className="token"><span className="token-face"><Icon name="sparkle" full /></span><span className="row-words"><strong>Budlum</strong><span>{t('wallet.token')}</span></span><span className="token-end"><strong>{balance === null ? '' : bud(balance, language)}</strong></span></div>
      <button type="button" className="token is-second" onClick={() => open('settings')}><span className="token-face"><Icon name="cross" full /></span><span className="row-words"><strong>{testnet.name}</strong><span>{testnet.line}</span></span></button>
    </div>
  </Shell>;
}

export function NodeColumn({ column, one }: Standing) {
  const { t, language } = useWords(); const { status } = useSession(); const { data, error, again } = use<NodeView>('node', {}, (event) => event.type === 'posts' || event.type === 'status' || event.type === 'members');
  const wide = status?.wide; const far = !wide ? t('wide.off') : wide.reachable ? t('wide.open') : wide.relays > 0 ? t('wide.relays', { count: wide.relays }) : t('wide.looking');
  return <Shell {...{ column, one }} label={t('column.node')}>{!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : <>
    <p className="figure">{data.height ?? 0}<span> {t('node.block')}</span></p><p className="quiet is-middle">{t('node.records', { records: data.records, here: data.here })}</p><p className="quiet is-middle">{far}</p>
    {data.blocks.length === 0 ? <p className="quiet is-middle">{t('node.empty')}</p> : <ol className="rows">{data.blocks.map((block) => <li className="row" key={block.number}>{block.producer && <Avatar who={block.producer} />}<span className="row-words"><strong>{block.number}</strong><span>{t('node.made', { name: block.producer ? called(block.producer) : '', count: block.transactions })}</span></span>{block.at && <span className="row-end"><time>{moment(block.at, language)}</time></span>}</li>)}</ol>}
    <p className="quiet is-middle">{t('node.note')}</p></>}</Shell>;
}

/** A garden of one's own: a name is all it takes. Or somebody's invite. */
export function Found({ first = false }: { first?: boolean }) {
  const { t } = useWords(); const { doing, error, run } = useDoing(); const [name, setName] = useState(''); const [link, setLink] = useState('');
  const after = async () => { forgetAnswers(); await refreshStatus(); };
  const found = () => void run(async () => { await call('garden.found', { name: name.trim() }); await after(); });
  const join = () => void run(async () => { const invite = link.includes('#invite=') ? link.split('#invite=')[1] : link; await call('garden.join', { invite: invite.trim() }); await after(); });
  return <div className="found">
    {first && <><Drawing grass={false} /><h2>{t('found.title')}</h2></>}
    <form className="ask" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !doing) found(); }}><div className="bar"><input value={name} maxLength={48} onChange={(event) => setName(event.target.value)} placeholder={t('found.name')} aria-label={t('found.name')} /><Press type="submit" icon="send" className="bar-send" label={t('found.found')} disabled={!name.trim() || doing} /></div></form>
    <p className="quiet is-middle" role="status">{t(doing && name ? 'found.founding' : 'found.note')}</p>
    <form className="ask" onSubmit={(event) => { event.preventDefault(); if (link.trim() && !doing) join(); }}><div className="bar"><input value={link} onChange={(event) => setLink(event.target.value)} placeholder={t('found.link')} aria-label={t('found.link')} /><Press type="submit" icon="send" className="bar-send" label={t('join.join')} disabled={!link.trim() || doing} /></div></form>
    <Reason code={error} />
  </div>;
}

export function Gardens({ column, one }: Standing) {
  const { t } = useWords(); const { status } = useSession(); const { doing, error, run } = useDoing(); const [sure, setSure] = useState(false);
  const enter = (id: string) => void run(async () => { await call('garden.open', { chain_id: id }); forgetAnswers(); await refreshStatus(); open('feed'); });
  const leave = () => void run(async () => { await call('garden.leave'); forgetAnswers(); setSure(false); await refreshStatus(); });
  return <Shell {...{ column, one }} label={t('column.gardens')}>
    <div className="rows">{status?.gardens.map((garden) => { const here = garden.chain_id === status.current; return <button key={garden.chain_id} type="button" className={`row${here ? ' is-on' : ''}`} disabled={doing} aria-current={here ? 'true' : undefined} onClick={() => (here ? open('feed') : enter(garden.chain_id))}><span className="cover"><Drawing flowers={here ? [{ open: true }] : [{ open: false, bud: true }]} /></span><span className="row-words"><strong>{garden.name}</strong><span>{here ? t('gardens.open') : t('gardens.go')}</span></span></button>; })}</div>
    <Reason code={error} /><h3 className="part">{t('gardens.new')}</h3><Found />
    {status?.current && <><h3 className="part">{t('gardens.leave')}</h3><p className="quiet is-middle">{t('gardens.leaveSure')}</p><p className="actions is-middle">{sure ? <><button type="button" className="button is-danger" disabled={doing} onClick={leave}>{t(doing ? 'working' : 'gardens.leave')}</button><button type="button" className="button" onClick={() => setSure(false)}>{t('cancel')}</button></> : <button type="button" className="button" onClick={() => setSure(true)}>{t('gardens.leave')}</button>}</p></>}
  </Shell>;
}

export type Looks = { theme: Theme; setTheme: (theme: Theme) => void; language: Language; setLanguage: (language: Language) => void };

export function Settings({ column, one, theme, setTheme, language, setLanguage }: Standing & Looks) {
  const words = useWords(); const { t } = words; const { status } = useSession(); const { data, error, again } = use<Choices>('settings'); const { doing, error: refused, run } = useDoing(); const testnet = useTestnet();
  const change = (what: Partial<Choices>) => void run(async () => { await call('settings.set', what); await again(); });
  const serve = (on: boolean) => void run(async () => { if (on) await call('testnet.set', { serve: true }); else await confirmed('testnet.exit'); await refreshStatus(); });
  return <Shell {...{ column, one }} label={t('column.settings')}>
    <div className="cubes" role="radiogroup" aria-label={t('settings.theme')}>{THEMES.map((other) => <button key={other} type="button" role="radio" aria-checked={theme === other} aria-label={t(`theme.${other}`)} title={t(`theme.${other}`)} className={`cube is-${other}`} onClick={() => setTheme(other)}><Icon name="sparkle" full /></button>)}</div>
    <div className="parts is-alone" role="radiogroup" aria-label={t('settings.language')}>{LANGUAGES.map((other) => <button key={other} type="button" role="radio" aria-checked={language === other} lang={other} onClick={() => setLanguage(other)}>{t(`language.${other}`)}</button>)}</div>
    {data ? <div className="rows is-plain"><Switch label={t('settings.boot')} on={data.start_on_boot} disabled={doing} onChange={(on) => change({ start_on_boot: on })} /><Switch label={t('settings.wifi')} on={data.wifi_only} disabled={doing} onChange={(on) => change({ wifi_only: on })} />
      <Switch label={testnet.name} line={testnet.line} on={status?.testnet.serve ?? true} disabled={doing} onChange={serve} /></div> : error ? <Trouble code={error} onAgain={() => void again()} /> : null}
    <Reason code={refused} />
    <div className="rows is-plain">
      <button type="button" className="row" onClick={() => open('gardens')}><span className="row-words"><strong>{t('column.gardens')}</strong><span>{status?.gardens.find((other) => other.chain_id === status.current)?.name ?? ''}</span></span></button>
      <button type="button" className="row" onClick={() => open('node')}><span className="row-words"><strong>{t('column.node')}</strong><span>{status?.garden?.height != null ? t('node.height', { height: status.garden.height }) : ''}</span></span></button></div>
    <Room words={words} /><Keys words={words} />
    <p className="actions is-middle"><button type="button" className="link" onClick={() => leaveApp()}>{t('settings.leave')}</button></p><p className="quiet is-middle">{t('settings.version', { version: status?.version ?? '' })}</p>
  </Shell>;
}

function Switch({ label, line, on, disabled, onChange }: { label: string; line?: string; on: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return <label className="row"><span className="row-words"><strong>{label}</strong>{line && <span>{line}</span>}</span><input type="checkbox" className="toggle" checked={on} disabled={disabled} onChange={(event) => onChange(event.target.checked)} /></label>;
}

/** The space the gardens may take on this phone. */
function Room({ words: { t, language } }: { words: Words }) {
  const { data, again } = use<{ quota_bytes: number; used_bytes: number }>('data'); const { doing, error, run } = useDoing();
  const steps = [512, 1024, 2048, 4096, 8192, 16384, 32768].map((mb) => mb * 1024 * 1024); const at = data ? Math.max(0, steps.findIndex((bytes) => bytes >= data.quota_bytes)) : 0; const [step, setStep] = useState<number | null>(null);
  if (!data) return null;
  return <div className="paper-field is-room"><span>{t('data.quota')}</span><strong>{t('data.used', { used: size(data.used_bytes, language), of: size(steps[step ?? at], language) })}</strong>
    <input type="range" min={0} max={steps.length - 1} step={1} value={step ?? at} disabled={doing} aria-label={t('data.quota')} aria-valuetext={size(steps[step ?? at], language)} style={{ '--part': `${((step ?? at) / (steps.length - 1)) * 100}%` } as CSSProperties} onChange={(event) => setStep(Number(event.target.value))} onPointerUp={() => save()} onKeyUp={() => save()} onBlur={() => save()} />
    <span>{t('data.note')}</span><Reason code={error} /></div>;
  function save() { if (step !== null && step !== at) void run(async () => { await call('data.quota', { bytes: steps[step] }); await again(); setStep(null); }); }
}

/** The words this user's identity is made of. */
function Keys({ words: { t } }: { words: Words }) {
  const { doing, error, run } = useDoing(); const [shown, setShown] = useState<{ words: string[]; checked: boolean } | null>(null); const [restoring, setRestoring] = useState(false); const [phrase, setPhrase] = useState('');
  return <><h3 className="part">{t('wallet.words')}</h3>
    {shown ? <><ol className="key-words">{shown.words.map((word, i) => <li key={i}>{word}</li>)}</ol>{!shown.checked && <p className="quiet is-middle">{t('wallet.noLock')}</p>}<p className="actions is-middle"><button type="button" className="button" onClick={() => setShown(null)}>{t('wallet.hide')}</button></p></>
      : restoring ? <form className="edit" onSubmit={(event) => { event.preventDefault(); void run(async () => { await confirmed('wallet.restore', { words: phrase.trim().toLowerCase().split(/\s+/) }); setPhrase(''); setRestoring(false); forgetAnswers(); await refreshStatus(); }); }}><label className="paper-field"><span>{t('wallet.restoreWords')}</span><textarea rows={4} value={phrase} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(event) => setPhrase(event.target.value)} /></label><p className="quiet is-middle">{t('wallet.restoreNote')}</p><p className="actions is-middle"><button className="button is-main" disabled={doing || phrase.trim().split(/\s+/).length !== 24}>{t(doing ? 'wallet.confirm' : 'wallet.restore')}</button><button type="button" className="button" onClick={() => { setPhrase(''); setRestoring(false); }}>{t('cancel')}</button></p></form>
        : <><p className="quiet is-middle">{t('wallet.wordsNote')}</p><p className="actions is-middle"><button type="button" className="button" disabled={doing} onClick={() => void run(async () => setShown(await confirmed('wallet.words')))}>{t(doing ? 'wallet.confirm' : 'wallet.show')}</button><button type="button" className="button" onClick={() => setRestoring(true)}>{t('wallet.restore')}</button></p></>}
    <Reason code={error} /></>;
}
