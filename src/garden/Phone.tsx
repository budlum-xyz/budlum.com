/** The phone behind the garden: its gardens, its wallet, its node, what it keeps and how it behaves. */
import { useState, type ReactNode } from 'react';
import { call } from './local';
import { called, confirmed, Empty, go, Reason, Trouble, Up, useDoing, Waiting } from './bits';
import { Drawing } from './Drawing';
import { size } from './media';
import { forgetAnswers, leaveApp, refreshStatus, use, useSession } from './session';
import { LANGUAGES, type Language } from './l10n';
import { THEMES, type Theme } from './screens';
import type { Node, Settings as Choices, Wallet as Purse } from './types';
import { moment, short, useWords } from './words';

function Screen({ name, up = 'settings', children }: { name: string; up?: string; children: ReactNode }) {
  return <div className="column"><Up to={up} /><h1 className="screen-name">{name}</h1>{children}</div>;
}

/** A garden of one's own: a name is all it takes. */
export function Found({ first = false }: { first?: boolean }) {
  const { t } = useWords(); const { doing, error, run } = useDoing(); const [name, setName] = useState(''); const [link, setLink] = useState('');
  const found = () => void run(async () => { await call('garden.found', { name: name.trim() }); forgetAnswers(); await refreshStatus(); go('feed'); });
  const join = () => void run(async () => { const invite = link.includes('#invite=') ? link.split('#invite=')[1] : link; await call('garden.join', { invite: invite.trim() }); forgetAnswers(); await refreshStatus(); go('feed'); });
  return <div className={first ? 'column found' : 'found'}>
    {first && <><Drawing grass={false} /><h1 className="screen-name">{t('found.title')}</h1></>}
    <form className="searching card" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !doing) found(); }}><input value={name} maxLength={48} onChange={(event) => setName(event.target.value)} placeholder={t('found.name')} aria-label={t('found.name')} /><button className="button is-main" disabled={!name.trim() || doing}>{t(doing && name ? 'found.founding' : 'found.found')}</button></form>
    <p className="quiet">{t('found.note')}</p>
    <form className="searching card" onSubmit={(event) => { event.preventDefault(); if (link.trim() && !doing) join(); }}><input value={link} onChange={(event) => setLink(event.target.value)} placeholder={t('found.link')} aria-label={t('found.link')} /><button className="button" disabled={!link.trim() || doing}>{t('join.join')}</button></form>
    <Reason code={error} />
  </div>;
}

export function Gardens() {
  const { t } = useWords(); const { status } = useSession(); const { doing, error, run } = useDoing(); const [sure, setSure] = useState(false);
  const open = (id: string) => void run(async () => { await call('garden.open', { chain_id: id }); forgetAnswers(); await refreshStatus(); go('feed'); });
  const leave = () => void run(async () => { await call('garden.leave'); forgetAnswers(); setSure(false); await refreshStatus(); });
  return <Screen name={t('gardens')}>
    <ul className="rows">{status?.gardens.map((garden) => { const here = garden.chain_id === status.current; return <li key={garden.chain_id}><button type="button" className={`row card${here ? ' is-open' : ''}`} disabled={doing} aria-current={here ? 'true' : undefined} onClick={() => here ? go('feed') : open(garden.chain_id)}><span><strong>{garden.name}</strong><span>{here ? t('gardens.open') : garden.chain_id}</span></span></button></li>; })}</ul>
    <Reason code={error} /><h2>{t('gardens.new')}</h2><Found />
    {status?.current && <section className="danger"><h2>{t('gardens.leave')}</h2><p className="quiet">{t('gardens.leaveSure')}</p>{sure ? <p className="actions"><button type="button" className="button is-danger" disabled={doing} onClick={leave}>{t(doing ? 'working' : 'gardens.leave')}</button><button type="button" className="button is-quiet" onClick={() => setSure(false)}>{t('cancel')}</button></p> : <button type="button" className="button is-quiet" onClick={() => setSure(true)}>{t('gardens.leave')}</button>}</section>}
  </Screen>;
}

export function Settings({ theme, setTheme, language, setLanguage }: { theme: Theme; setTheme: (theme: Theme) => void; language: Language; setLanguage: (language: Language) => void }) {
  const { t } = useWords(); const { status } = useSession(); const { data, error, again } = use<Choices>('settings'); const { doing, error: refused, run } = useDoing();
  const change = (what: Partial<Choices>) => void run(async () => { await call('settings.set', what); await again(); });
  const rooms = [['gardens', status?.gardens.find((one) => one.chain_id === status.current)?.name ?? ''], ['data', data ? size(data.quota_bytes, language) : ''], ['node', status?.garden?.height != null ? t('node.height', { height: status.garden.height }) : ''], ['wallet', status ? short(status.address) : ''], ['testnet', t(`testnet.${status?.testnet.state ?? 'not_open'}` as 'testnet.not_open')]] as const;
  return <Screen name={t('settings')} up="profile">
    <section><div className="row"><span>{t('settings.theme')}</span><span className="choices" role="radiogroup" aria-label={t('settings.theme')}>{THEMES.map((one) => <button key={one} type="button" role="radio" aria-checked={theme === one} className={`choice is-${one}`} onClick={() => setTheme(one)}>{t(`theme.${one}`)}</button>)}</span></div>
      <div className="row"><span>{t('settings.language')}</span><span className="choices" role="radiogroup" aria-label={t('settings.language')}>{LANGUAGES.map((one) => <button key={one} type="button" role="radio" aria-checked={language === one} className="choice" onClick={() => setLanguage(one)}>{t(`language.${one}`)}</button>)}</span></div></section>
    {data ? <section><label className="row"><span>{t('settings.boot')}</span><input type="checkbox" className="toggle" checked={data.start_on_boot} disabled={doing} onChange={(event) => change({ start_on_boot: event.target.checked })} /></label>
      <label className="row"><span>{t('settings.wifi')}</span><input type="checkbox" className="toggle" checked={data.wifi_only} disabled={doing} onChange={(event) => change({ wifi_only: event.target.checked })} /></label></section> : error ? <Trouble code={error} onAgain={() => void again()} /> : null}
    <Reason code={refused} />
    <nav className="rooms" aria-label={t('settings.phone')}>{rooms.map(([room, value]) => <a key={room} className="row" href={`#/${room}`}><span>{t(room)}</span><span className="quiet">{value}</span></a>)}</nav>
    {data && data.browsers.length > 0 && <section><h2>{t('settings.browsers')}</h2>{data.browsers.map((browser) => <div className="row" key={browser.id}><span>{browser.name}<span className="quiet"> {moment(browser.since * 1000, language)}</span></span><button type="button" className="link is-danger" disabled={doing} onClick={() => void run(async () => { await call('browser.forget', { id: browser.id }); await again(); })}>{t('settings.forget')}</button></div>)}<p className="quiet">{t('settings.browsersNote')}</p></section>}
    <p className="actions"><button type="button" className="link is-danger" onClick={() => void leaveApp()}>{t('settings.disconnect')}</button></p>
    <p className="quiet">{t('settings.version', { version: status?.version ?? '' })}</p>
  </Screen>;
}

export function Data() {
  const { t, language } = useWords(); const { data, error, again } = use<{ quota_bytes: number; used_bytes: number }>('data'); const { doing, error: refused, run } = useDoing();
  const steps = [512, 1024, 2048, 4096, 8192, 16384, 32768].map((mb) => mb * 1024 * 1024);
  return <Screen name={t('data')}>{!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : <>
    <p className="figure">{size(data.used_bytes, language)}</p><div className="progress"><span style={{ width: `${Math.min(100, (data.used_bytes / data.quota_bytes) * 100)}%` }} /></div><p className="quiet">{t('data.used', { of: size(data.quota_bytes, language) })}</p>
    <div className="row"><span>{t('data.quota')}</span><select value={steps.includes(data.quota_bytes) ? data.quota_bytes : ''} disabled={doing} aria-label={t('data.quota')} onChange={(event) => void run(async () => { await call('data.quota', { bytes: Number(event.target.value) }); await again(); })}>{!steps.includes(data.quota_bytes) && <option value="">{size(data.quota_bytes, language)}</option>}{steps.map((bytes) => <option key={bytes} value={bytes}>{size(bytes, language)}</option>)}</select></div>
    <Reason code={refused} /><p className="quiet">{t('data.note')}</p></>}</Screen>;
}

export function NodeScreen() {
  const { t, language } = useWords(); const { data, error, again } = use<Node>('node', {}, (event) => event.type === 'posts' || event.type === 'status' || event.type === 'members');
  return <Screen name={t('node')}>{!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : <>
    <p className="figure">{data.height}</p><p className="quiet">{t('node.blocks', { records: data.records, here: data.here })}</p>
    {data.blocks.length === 0 ? <Empty text={t('node.empty')} /> : <ol className="rows">{data.blocks.map((block) => <li className="row" key={block.number}><span><strong>{block.number}</strong><span>{t('node.made', { name: block.producer ? called(block.producer) : '' })}</span></span><span className="row-end">{block.at ? <time>{moment(block.at, language)}</time> : null}</span></li>)}</ol>}
    <p className="quiet">{t('node.note')}</p></>}</Screen>;
}

export function Wallet() {
  const { t } = useWords(); const { data, error, again } = use<Purse>('wallet'); const { doing, error: refused, run } = useDoing();
  const [words, setWords] = useState<{ words: string[]; checked: boolean } | null>(null); const [restoring, setRestoring] = useState(false); const [phrase, setPhrase] = useState(''); const [copied, setCopied] = useState(false); const [to, setTo] = useState(''); const [amount, setAmount] = useState('');
  return <Screen name={t('wallet')}>{!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : <>
    <p className="figure">{data.balance === null ? t('wallet.none') : t('wallet.balance', { amount: String(data.balance) })}</p>{data.balance === null && <p className="quiet">{t('wallet.closed')}</p>}
    <div className="digest"><span>{t('wallet.address')}</span><code>{data.address}</code><button type="button" className="link" onClick={() => void navigator.clipboard?.writeText(data.address).then(() => setCopied(true))}>{t(copied ? 'copied' : 'copy')}</button></div>
    {data.balance !== null && <form className="card fields" onSubmit={(event) => { event.preventDefault(); void run(async () => { await confirmed('wallet.send', { to: to.trim(), amount: Number(amount) }); setTo(''); setAmount(''); await again(); }); }}><label className="field"><span>{t('wallet.to')}</span><input value={to} spellCheck={false} onChange={(event) => setTo(event.target.value)} /></label><label className="field"><span>{t('wallet.amount')}</span><input value={amount} inputMode="numeric" pattern="[0-9]*" onChange={(event) => setAmount(event.target.value)} /></label><button className="button is-main" disabled={doing || !to.trim() || !/^[1-9]\d*$/.test(amount)}>{t(doing ? 'wallet.confirm' : 'wallet.send')}</button></form>}
    <section><h2>{t('wallet.words')}</h2>{words ? <><ol className="words">{words.words.map((word, i) => <li key={i}>{word}</li>)}</ol>{!words.checked && <p className="quiet">{t('wallet.noLock')}</p>}<button type="button" className="button" onClick={() => setWords(null)}>{t('wallet.hide')}</button></>
      : <><p className="quiet">{t('wallet.wordsNote')}</p><button type="button" className="button" disabled={doing} onClick={() => void run(async () => setWords(await confirmed('wallet.words')))}>{t(doing ? 'wallet.confirm' : 'wallet.show')}</button></>}</section>
    <section><h2>{t('wallet.restore')}</h2>{restoring ? <form onSubmit={(event) => { event.preventDefault(); void run(async () => { await confirmed('wallet.restore', { words: phrase.trim().toLowerCase().split(/\s+/) }); setPhrase(''); setRestoring(false); forgetAnswers(); await refreshStatus(); await again(); }); }}><label className="field"><span>{t('wallet.restoreWords')}</span><textarea rows={4} value={phrase} autoCapitalize="none" spellCheck={false} onChange={(event) => setPhrase(event.target.value)} /></label><p className="quiet">{t('wallet.restoreNote')}</p><button className="button is-main" disabled={doing || phrase.trim().split(/\s+/).length !== 24}>{t(doing ? 'wallet.confirm' : 'wallet.restore')}</button></form> : <><p className="quiet">{t('wallet.restoreNote')}</p><button type="button" className="button" onClick={() => setRestoring(true)}>{t('wallet.restoreOpen')}</button></>}</section>
    <Reason code={refused} /></>}</Screen>;
}

export function Testnet() {
  const { t, language } = useWords(); const { status } = useSession(); const { data, again } = use<{ state: string; serve: boolean; retry_at: number | null }>('testnet', {}, (event) => event.type === 'status'); const { doing, error, run } = useDoing();
  const state = status?.testnet.state ?? 'not_open';
  return <Screen name={t('testnet')}><p className="figure">{t(`testnet.${state}` as 'testnet.not_open')}</p><p className="quiet">{t(`testnet.${state}.text` as 'testnet.not_open.text')}{data?.retry_at ? ` ${moment(data.retry_at * 1000, language)}` : ''}</p>
    {data && <label className="row"><span>{t('testnet.serve')}</span><input type="checkbox" className="toggle" checked={data.serve} disabled={doing} onChange={(event) => { const serve = event.target.checked; void run(async () => { if (serve) await call('testnet.set', { serve }); else await confirmed('testnet.exit'); await again(); }); }} /></label>}
    <Reason code={error} /><p className="quiet">{t('testnet.note')}</p></Screen>;
}
