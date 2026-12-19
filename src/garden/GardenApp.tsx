import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { translate, type Key, type Language } from './l10n';
import { call, events, forget, hello, isOffline, LocalError, paired, pairingIntent, takePairing } from './local';
import { loadLanguage, loadTheme, saveLanguage, saveTheme } from './preferences';
import { detect, loadRelease, type DownloadState, type Release } from './release';
import { DEVICE, RAIL, RAIL_ICONS, THEMES, type Screen, type ScreenState, type Theme } from './screens';
import { qrPath } from './qr';
import {
  amount, fromHex, posts as readPosts, short, testnetState, toHex,
  type ChatSession, type Folder, type GardenSummary, type Member, type Post, type Settings, type Status, type Testnet, type Usage, type Wallet,
} from './types';

type T = (key: Key, values?: Record<string, string | number>) => string;
const PARTS = '/garden/parts/';
const SITE = 'https://budlum.com/garden/';
const MAX_PARTIES = 8;
/** One ground cell in CSS pixels: the Figma cell of 60 is drawn at half size. */
const CELL = 30;

/** One request's life: what a screen shows while it runs, fails or returns. */
function useCall<R>(method: string | null, params: Record<string, unknown>, empty: (r: R) => boolean, tick: number) {
  const [state, setState] = useState<ScreenState>('loading');
  const [data, setData] = useState<R | null>(null);
  const [message, setMessage] = useState('');
  const [again, setAgain] = useState(0);
  const key = JSON.stringify(params);
  useEffect(() => {
    if (!method) { setState('empty'); return; }
    let live = true;
    setState((s) => (s === 'ready' ? s : 'loading'));
    call<R>(method, JSON.parse(key) as Record<string, unknown>).then((result) => {
      if (!live) return;
      setData(result);
      setState(empty(result) ? 'empty' : 'ready');
    }, (error: unknown) => {
      if (!live) return;
      setMessage(error instanceof Error ? error.message : '');
      setState(isOffline(error) ? 'offline' : 'error');
    });
    return () => { live = false; };
    // `empty` is a pure reading of the result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, key, again, tick]);
  return { state, data, message, retry: () => setAgain((n) => n + 1) };
}

/**
 * A call Android must confirm first: the app opens its own window and the
 * page asks again until the user has answered, for at most a minute.
 */
async function confirmed<R>(method: string, params: Record<string, unknown>, onWaiting: (waiting: boolean) => void): Promise<R> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      const result = await call<R>(method, params);
      onWaiting(false);
      return result;
    } catch (error) {
      if (!(error instanceof LocalError) || error.code !== 'auth_required' || Date.now() > deadline) { onWaiting(false); throw error; }
      onWaiting(true);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

function useT(language: Language): T {
  return useCallback((key: Key, values?: Record<string, string | number>) => translate(language, key, values), [language]);
}
const failure = (t: T, error: unknown) => (error instanceof Error ? error.message : t('state.error'));
const refusal = (error: unknown) => (error instanceof LocalError ? error.code : 'error');

/* ------------------------------------------------------------- the parts */

/** A panel of the frames: a hairline box with its heading in the Budlum face. */
function Panel({ title, right, children, id, wide }: { title?: string; right?: ReactNode; children?: ReactNode; id?: string; wide?: boolean }) {
  return <div className={`garden-panel${wide ? ' garden-panel--wide' : ''}`}>
    {title && <div className="garden-panel-head"><h1 id={id} className="garden-heading">{title}</h1>{right && <span className="garden-muted garden-small">{right}</span>}</div>}
    {children}
  </div>;
}

/** The four states a screen can be in besides ready, drawn as the frames draw them. */
function StateBlock({ t, screen, state, message, retry, action }: { t: T; screen: Screen; state: ScreenState; message?: string; retry?: () => void; action?: ReactNode }) {
  if (state === 'loading') return <div className="garden-state" role="status"><span className="garden-pulse" aria-hidden="true"><i /><i /><i /></span><span className="garden-muted garden-small">{t('state.loading')}</span></div>;
  if (state === 'error') return <div className="garden-state" role="alert"><p className="garden-warning garden-strong">{t('state.error')}</p>{message && <p className="garden-muted garden-small">{message}</p>}{retry && <button type="button" className="garden-button" onClick={retry}>{t('state.retry')}</button>}</div>;
  if (state === 'offline') return <div className="garden-state" role="alert"><img src={`${PARTS}cube.png`} alt="" className="garden-state-cube" /><p className="garden-strong">{t('state.offline')}</p><p className="garden-muted garden-small">{t('state.offlineNote')}</p>{retry && <button type="button" className="garden-button" onClick={retry}>{t('state.retry')}</button>}</div>;
  return <div className="garden-state"><img src={`${PARTS}cursor.png`} alt="" className="garden-state-cursor" /><p className="garden-muted">{t(`state.empty.${screen}` as Key)}</p>{action}</div>;
}

/**
 * A screen. Screens of this phone are one panel at the right, over the
 * ground; screens of an open garden have a middle column and a side panel.
 */
function Frame({ t, screen, state, message, retry, children, side, right, empty }: {
  t: T; screen: Screen; state: ScreenState; message?: string; retry?: () => void; children?: ReactNode; side?: ReactNode; right?: ReactNode; empty?: ReactNode;
}) {
  const device = DEVICE.some((d) => d.screen === screen) || screen === 'entry' || screen === 'connection';
  const heading = `garden-${screen}-heading`;
  const title = t(`heading.${screen}` as Key);
  const body = state === 'ready' ? children : <StateBlock t={t} screen={screen} state={state} message={message} retry={retry} action={empty} />;
  if (device) return <section className="garden-screen garden-screen--device" data-screen={screen} data-state={state} aria-labelledby={heading}>
    <div className="garden-side"><Panel id={heading} title={title} right={right}>{body}</Panel>{state === 'ready' && side}</div>
  </section>;
  return <section className="garden-screen garden-screen--garden" data-screen={screen} data-state={state} aria-labelledby={heading}>
    <div className="garden-main"><h1 id={heading} className="garden-sr">{title}</h1>{state === 'ready' ? children : <Panel>{body}</Panel>}</div>
    {(state === 'ready' || state === 'empty') && side && <aside className="garden-side">{side}</aside>}
  </section>;
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return <div className="garden-row"><span className="garden-muted garden-small">{label}</span><span>{value}</span></div>;
}
function Qr({ text, label }: { text: string; label: string }) {
  const { size, d } = useMemo(() => qrPath(text), [text]);
  return <svg className="garden-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}><rect width={size} height={size} fill="#fbfcfa" /><path d={d} fill="#060705" /></svg>;
}
function Avatar({ of, large, dim }: { of: string; large?: boolean; dim?: boolean }) {
  return <span className={`garden-avatar${large ? ' garden-avatar--large' : ''}${dim ? ' garden-avatar--dim' : ''}`} aria-hidden="true">{large ? '' : (of.replace(/^0x/, '')[0] ?? '?').toUpperCase()}</span>;
}
function Chips({ items, value, onChange, label }: { items: readonly [string, string][]; value: string; onChange: (v: string) => void; label: string }) {
  return <div className="garden-chips" role="radiogroup" aria-label={label}>
    {items.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={value === v} className="garden-chip" onClick={() => onChange(v)}>{text}</button>)}
  </div>;
}
function Steps({ done, labels }: { done: number; labels: string[] }) {
  return <ol className="garden-steps">{labels.map((l, i) => <li key={l} className={i < done ? 'garden-step--done' : ''} title={l}><span className="garden-sr">{l}</span></li>)}</ol>;
}
function Note({ text }: { text: string }) { return text ? <p className="garden-note" role="status">{text}</p> : null; }
function saveFile(name: string, bytes: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------------------------------------------------- the screens */

function Entry({ t, onConnect, android }: { t: T; onConnect: () => void; android: boolean }) {
  return <Frame t={t} screen="entry" state="ready">
    <p className="garden-muted">{t('entry.lead')}</p>
    <Steps done={0} labels={[t('entry.step1'), t('entry.step2'), t('entry.step3')]} />
    <div className="garden-actions">
      {android ? <a href={pairingIntent()} className="garden-button garden-button--primary" onClick={(e) => { e.preventDefault(); onConnect(); }}>{t('entry.connect')}</a>
        : <span className="garden-muted garden-small">{t('connection.desktop')}</span>}
    </div>
    <hr />
    <div className="garden-qr-row"><Qr text={SITE} label={t('entry.openOnPhone')} /><div><p className="garden-strong">{t('entry.openOnPhone')}</p><p className="garden-muted garden-small">budlum.com/garden</p></div></div>
  </Frame>;
}

type Link = 'unknown' | 'running' | 'absent' | 'refused';
function Connection({ t, link, onOpen, onForget }: { t: T; link: Link; onOpen: () => void; onForget: () => void }) {
  const isPaired = paired();
  const done = (link === 'running' ? 2 : 0) + (isPaired ? 1 : 0);
  return <Frame t={t} screen="connection" state={link === 'unknown' ? 'loading' : 'ready'} right="127.0.0.1">
    <Steps done={done} labels={[t('connection.app'), t('connection.permission'), t('connection.session')]} />
    <Row label={t('connection.app')} value={t(link === 'running' ? 'connection.running' : 'connection.notRunning')} />
    <Row label={t('connection.permission')} value={t(link === 'refused' ? 'connection.refused' : link === 'running' ? 'connection.allowed' : 'connection.asking')} />
    <Row label={t('connection.session')} value={t(isPaired ? 'connection.paired' : 'connection.notPaired')} />
    {link === 'absent' && <p className="garden-muted garden-small">{t('connection.helpApp')}</p>}
    {link === 'refused' && <p className="garden-muted garden-small">{t('connection.helpPermission')}</p>}
    <div className="garden-actions">
      <button type="button" className="garden-button garden-button--primary" onClick={onOpen}>{t('connection.open')}</button>
      {isPaired && <button type="button" className="garden-button" onClick={onForget}>{t('connection.forget')}</button>}
    </div>
  </Frame>;
}

function WalletScreen({ t, tick }: { t: T; tick: number }) {
  const wallet = useCall<Wallet>('wallet', {}, () => false, tick);
  const [open, setOpen] = useState<'none' | 'receive' | 'send' | 'words' | 'restore'>('none');
  const [to, setTo] = useState(''); const [sum, setSum] = useState('');
  const [words, setWords] = useState<string[] | null>(null); const [checked, setChecked] = useState(true);
  const [typed, setTyped] = useState<string[]>(() => Array(24).fill(''));
  const [waiting, setWaiting] = useState(false); const [note, setNote] = useState('');
  const balance = amount(wallet.data?.balance);
  const toggle = (x: typeof open) => { setNote(''); setOpen((o) => (o === x ? 'none' : x)); if (x !== 'words') setWords(null); };
  const send = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try { await confirmed('wallet.send', { to: to.trim(), amount: Number(sum) }, setWaiting); setNote(t('wallet.sent')); setTo(''); setSum(''); } catch (error) { setNote(failure(t, error)); }
  };
  const show = async () => {
    setNote(''); setOpen('words');
    try { const r = await confirmed<{ words: string[]; checked: boolean }>('wallet.words', {}, setWaiting); setWords(r.words); setChecked(r.checked); } catch (error) { setNote(failure(t, error)); }
  };
  const restore = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try { await confirmed('wallet.restore', { words: typed.map((w) => w.trim().toLowerCase()) }, setWaiting); setNote(t('wallet.restored')); setTyped(Array(24).fill('')); setOpen('none'); wallet.retry(); } catch (error) { setNote(failure(t, error)); }
  };
  return <Frame t={t} screen="wallet" state={wallet.state} message={wallet.message} retry={wallet.retry} empty={<span className="garden-muted garden-small">{t('state.offlineNote')}</span>}>
    <div className="garden-identity"><Avatar of="" large /><div>
      <p className="garden-strong garden-big">{t('chats.you')}</p>
      <p title={wallet.data?.address}>{short(wallet.data?.address ?? '')}</p>
      <p className="garden-accent garden-small">{t('wallet.onPhone')}</p>
    </div></div>
    <hr />
    <div className="garden-balance"><img src={`${PARTS}parilti.png`} alt="" /><span className="garden-big garden-strong">{balance === null ? t('wallet.noBalance') : `${balance} BUD`}</span></div>
    <div className="garden-actions">
      <button type="button" className="garden-button" aria-expanded={open === 'receive'} onClick={() => toggle('receive')}>{t('wallet.receive')}</button>
      {balance !== null && <button type="button" className="garden-button" aria-expanded={open === 'send'} onClick={() => toggle('send')}>{t('wallet.send')}</button>}
      {words ? <button type="button" className="garden-button" onClick={() => { setWords(null); setOpen('none'); }}>{t('wallet.hide')}</button>
        : <button type="button" className="garden-button" onClick={() => void show()}>{t('wallet.show')}</button>}
      <button type="button" className="garden-button" aria-expanded={open === 'restore'} onClick={() => toggle('restore')}>{t('wallet.restore')}</button>
    </div>
    {open === 'receive' && wallet.data && <div className="garden-qr-row"><Qr text={wallet.data.address} label={t('wallet.address')} /><code className="garden-code">{wallet.data.address}</code></div>}
    {open === 'send' && <form className="garden-form" onSubmit={send}>
      <input aria-label={t('wallet.to')} placeholder={t('wallet.to')} value={to} onChange={(e) => setTo(e.target.value)} required pattern="(0x)?[0-9a-fA-F]{64}" />
      <input aria-label={t('wallet.amount')} placeholder={t('wallet.amount')} value={sum} onChange={(e) => setSum(e.target.value)} required inputMode="numeric" pattern="[0-9]+" />
      <button type="submit" className="garden-button garden-button--primary">{t('wallet.sendNow')}</button>
    </form>}
    {open === 'words' && words && <>
      {!checked && <p className="garden-warning garden-small" role="alert">{t('wallet.noLock')}</p>}
      <ol className="garden-slots" aria-label={t('wallet.words')}>{words.map((w, i) => <li key={i}><span className="garden-slot-n">{i + 1}</span><span>{w}</span></li>)}</ol>
    </>}
    {open === 'restore' && <form onSubmit={restore} className="garden-form">
      <ol className="garden-slots">{typed.map((w, i) => <li key={i}><span className="garden-slot-n">{i + 1}</span>
        <input aria-label={`${t('wallet.word')} ${i + 1}`} value={w} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setTyped((all) => all.map((x, j) => (j === i ? e.target.value : x)))} /></li>)}</ol>
      <button type="submit" className="garden-button garden-button--primary">{t('wallet.restoreNow')}</button>
    </form>}
    {waiting && <Note text={t('confirm.waiting')} />}
    <Note text={note} />
  </Frame>;
}

const TESTNET_STEPS = ['wallet', 'light', 'faucet', 'register', 'duties'] as const;
const STEP_OF: Record<string, number> = { not_open: 0, unreachable: 1, waiting_faucet: 2, registering: 3, validator: 5, suspended: 5, exiting: 5, exited: 1 };

function TestnetScreen({ t, tick }: { t: T; tick: number }) {
  const testnet = useCall<Testnet>('testnet', {}, () => false, tick);
  const [waiting, setWaiting] = useState(false); const [note, setNote] = useState('');
  const state = testnetState(testnet.data?.state);
  const leave = async () => { try { await confirmed('testnet.exit', {}, setWaiting); testnet.retry(); } catch (error) { setNote(failure(t, error)); } };
  const rejoin = async () => { try { await call('testnet.set', { serve: true }); testnet.retry(); } catch (error) { setNote(failure(t, error)); } };
  const retryAt = testnet.data?.retry_at;
  return <Frame t={t} screen="testnet" state={testnet.state} message={testnet.message} retry={testnet.retry} right={testnet.data?.chain_id ? String(testnet.data.chain_id) : undefined}>
    <Steps done={STEP_OF[state] ?? 0} labels={TESTNET_STEPS.map((s) => t(`testnet.step.${s}` as Key))} />
    <p className="garden-accent garden-strong" data-testnet-state={state}>{t(`testnet.state.${state}` as Key)}</p>
    {state === 'waiting_faucet' && retryAt && <p className="garden-muted garden-small">{t('testnet.retryAt', { time: new Date(retryAt * 1000).toLocaleTimeString() })}</p>}
    <hr />
    <Row label={t('testnet.class')} value={state === 'validator' || state === 'suspended' ? t('testnet.mobile') : '-'} />
    <Row label={t('testnet.balance')} value={amount(testnet.data?.balance) ? `${amount(testnet.data?.balance)} BUD` : '-'} />
    <div className="garden-actions">
      {testnet.data?.serve
        ? <button type="button" className="garden-button garden-button--danger" onClick={() => void leave()}>{t('testnet.exit')}</button>
        : <button type="button" className="garden-button" onClick={() => void rejoin()}>{t('testnet.rejoin')}</button>}
    </div>
    {waiting && <Note text={t('confirm.waiting')} />}
    <Note text={note} />
  </Frame>;
}

function Gardens({ t, tick, current, invite, onOpen }: { t: T; tick: number; current?: string | null; invite: string; onOpen: (id: string) => void }) {
  const gardens = useCall<{ gardens: GardenSummary[] }>('gardens', {}, (r) => r.gardens.length === 0, tick);
  const [mode, setMode] = useState<'none' | 'found' | 'join'>(invite ? 'join' : 'none');
  const [name, setName] = useState(''); const [link, setLink] = useState(invite); const [note, setNote] = useState('');
  useEffect(() => { if (invite) { setLink(invite); setMode('join'); } }, [invite]);
  const found = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try { const r = await call<{ chain_id: string }>('garden.found', { name: name.trim() }); setName(''); onOpen(r.chain_id); } catch (error) { setNote(failure(t, error)); }
  };
  const join = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try { const r = await call<{ chain_id: string }>('garden.join', { invite: inviteRecord(link) }); setNote(t('gardens.joining')); setLink(''); onOpen(r.chain_id); } catch (error) {
      const code = refusal(error).replace(/^invite\./, '');
      setNote(['expired', 'used_up', 'not_a_member', 'malformed', 'genesis_mismatch'].includes(code) ? t(`invite.${code}` as Key) : failure(t, error));
    }
  };
  const list = gardens.data?.gardens ?? [];
  const actions = <div className="garden-actions">
    <button type="button" className="garden-button garden-button--primary" aria-expanded={mode === 'found'} onClick={() => setMode((m) => (m === 'found' ? 'none' : 'found'))}>{t('gardens.found')}</button>
    <button type="button" className="garden-button" aria-expanded={mode === 'join'} onClick={() => setMode((m) => (m === 'join' ? 'none' : 'join'))}>{t('gardens.join')}</button>
  </div>;
  const forms = <>
    {mode === 'found' && <form className="garden-form" onSubmit={found}>
      <input aria-label={t('gardens.name')} placeholder={t('gardens.name')} value={name} onChange={(e) => setName(e.target.value)} required maxLength={64} />
      <button type="submit" className="garden-button garden-button--primary">{t('gardens.start')}</button>
    </form>}
    {mode === 'join' && <form className="garden-form" onSubmit={join}>
      <input aria-label={t('gardens.invite')} placeholder={t('gardens.invite')} value={link} onChange={(e) => setLink(e.target.value)} required />
      <button type="submit" className="garden-button">{t('gardens.joinNow')}</button>
    </form>}
    <Note text={note} />
  </>;
  return <Frame t={t} screen="gardens" state={gardens.state} message={gardens.message} retry={gardens.retry} right={list.length ? String(list.length) : undefined} empty={<>{actions}{forms}</>}>
    {list.map((g) => <button key={g.chain_id} type="button" className="garden-item" aria-current={g.chain_id === current ? 'true' : undefined} onClick={() => onOpen(g.chain_id)}>
      <img src={`${PARTS}tile.png`} alt="" className="garden-item-tile" />
      <span><span className="garden-strong">{g.name}</span><span className="garden-muted garden-small">{g.chain_id === current ? t('gardens.current') : short(g.chain_id)}</span></span>
    </button>)}
    <hr />
    {actions}{forms}
  </Frame>;
}

/** The record inside an invite link, or the text as given. */
function inviteRecord(link: string): string {
  const at = link.indexOf('#join=');
  const raw = at >= 0 ? link.slice(at + 6) : link.trim();
  if (raw.startsWith('{')) return raw;
  try {
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    return new TextDecoder().decode(Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0)));
  } catch { return raw; }
}
function inviteLink(record: string): string {
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(record))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${SITE}#join=${b64}`;
}

function NodeScreen({ t, tick, gardenName, paused }: { t: T; tick: number; gardenName: string; paused?: string | null }) {
  type NodeView = { garden?: Record<string, unknown> | null; blocks?: { number: number; producer?: string | null }[]; peers?: unknown };
  const node = useCall<NodeView>('node', {}, (r) => !r.garden, tick);
  const g = node.data?.garden ?? {};
  return <Frame t={t} screen="node" state={node.state} message={node.message} retry={node.retry} right={gardenName}>
    <table className="garden-table">
      <thead><tr><th>{t('node.block')}</th><th>{t('node.signer')}</th></tr></thead>
      <tbody>{(node.data?.blocks ?? []).map((b) => <tr key={b.number}><td>#{b.number}</td><td className="garden-accent">{short(b.producer ?? '')}</td></tr>)}</tbody>
    </table>
    <hr />
    <Row label={t('node.height')} value={String(g.blockNumber ?? '-')} />
    <Row label={t('node.peers')} value={amount(node.data?.peers) ?? '-'} />
    <Row label={t('node.chain')} value={short(String(g.chainId ?? ''))} />
    {paused && <Row label={t('node.paused')} value={t(`state.paused.${paused}` as Key)} />}
  </Frame>;
}

function SettingsScreen({ t, tick, theme, setTheme, language, setLanguage, hasGarden, onLeft }: {
  t: T; tick: number; theme: Theme; setTheme: (t: Theme) => void; language: Language; setLanguage: (l: Language) => void; hasGarden: boolean; onLeft: () => void;
}) {
  const settings = useCall<Settings>('settings', {}, () => false, tick);
  const usage = useCall<Usage>('data', {}, () => false, tick);
  const [mb, setMb] = useState(''); const [wifi, setWifi] = useState(true); const [boot, setBoot] = useState(true);
  const [waiting, setWaiting] = useState(false); const [note, setNote] = useState('');
  useEffect(() => { if (settings.data) { setMb(String(Math.round(settings.data.quota_bytes / 2 ** 20))); setWifi(settings.data.wifi_only); setBoot(settings.data.start_on_boot); } }, [settings.data]);
  const save = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try { await call('data.quota', { bytes: Number(mb) * 2 ** 20 }); await call('settings.set', { wifi_only: wifi, start_on_boot: boot }); settings.retry(); usage.retry(); setNote(t('settings.saved')); } catch (error) { setNote(failure(t, error)); }
  };
  const leaveGarden = async () => { try { await call('garden.leave', {}); onLeft(); } catch (error) { setNote(failure(t, error)); } };
  const leaveTestnet = async () => { try { await confirmed('testnet.exit', {}, setWaiting); } catch (error) { setNote(failure(t, error)); } };
  const used = usage.data && usage.data.quota_bytes > 0 ? Math.min(100, Math.round((usage.data.used_bytes / usage.data.quota_bytes) * 100)) : 0;
  return <Frame t={t} screen="settings" state={settings.state} message={settings.message} retry={settings.retry}>
    <form className="garden-form" onSubmit={save}>
      <Row label={t('settings.used')} value={usage.data ? t('settings.quotaMb', { mb: Math.round(usage.data.used_bytes / 2 ** 20) }) : '-'} />
      <div className="garden-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} aria-label={t('settings.used')}><i style={{ width: `${used}%` }} /></div>
      <label className="garden-field"><span className="garden-muted garden-small">{t('settings.quota')}</span>
        <input value={mb} onChange={(e) => setMb(e.target.value)} inputMode="numeric" pattern="[0-9]+" required /></label>
      <label className="garden-check"><input type="checkbox" checked={wifi} onChange={(e) => setWifi(e.target.checked)} />{t('settings.wifiOnly')}</label>
      <label className="garden-check"><input type="checkbox" checked={boot} onChange={(e) => setBoot(e.target.checked)} />{t('settings.boot')}</label>
      <Chips label={t('theme.label')} value={theme} onChange={(v) => setTheme(v as Theme)} items={THEMES.map((x) => [x, t(`theme.${x}` as Key)] as [string, string])} />
      <Chips label={t('language.label')} value={language} onChange={(v) => setLanguage(v as Language)} items={[['en', 'English'], ['tr-TR', 'T\u00fcrk\u00e7e']]} />
      <button type="submit" className="garden-button garden-button--primary">{t('settings.save')}</button>
    </form>
    <hr />
    <div className="garden-actions">
      {hasGarden && <button type="button" className="garden-button garden-button--danger" onClick={() => void leaveGarden()}>{t('settings.leaveGarden')}</button>}
      <button type="button" className="garden-button garden-button--danger" onClick={() => void leaveTestnet()}>{t('testnet.exit')}</button>
    </div>
    {waiting && <Note text={t('confirm.waiting')} />}
    <Note text={note} />
  </Frame>;
}

function kind(p: Post): 'text' | 'image' | 'video' {
  const m = p.media_type ?? 'text/plain';
  return m.startsWith('image/') ? 'image' : m.startsWith('video/') ? 'video' : 'text';
}
const KINDS = (t: T): [string, string][] => [['all', t('feed.all')], ['text', t('feed.text')], ['image', t('feed.image')], ['video', t('feed.video')]];

function PostCard({ t, post, selected, onSelect }: { t: T; post: Post; selected?: boolean; onSelect?: () => void }) {
  const k = kind(post);
  return <article className={`garden-post${selected ? ' garden-post--selected' : ''}`} data-available={post.available === false ? 'no' : 'yes'}>
    <header className="garden-post-head"><Avatar of={post.author_name ?? post.author} /><span className="garden-strong">{post.author_name ?? short(post.author)}</span></header>
    {k !== 'text' && post.available !== false && <div className={`garden-media garden-media--${k}`} aria-hidden="true"><img src={`${PARTS}flower.png`} alt="" /></div>}
    {post.title && <p className="garden-strong">{post.title}</p>}
    {post.available === false ? <p className="garden-muted">{t('feed.unreachable')}</p> : post.text && <p>{post.text}</p>}
    <footer className="garden-post-foot">
      <span className="garden-accent garden-small">{(post.tags ?? []).map((tag) => `#${tag.replace(/^#/, '')}`).join(' ')}</span>
      {onSelect ? <button type="button" className="garden-link" onClick={onSelect} aria-pressed={selected}>{t('feed.post')}</button> : <span className="garden-muted garden-small">NFT #{post.id}</span>}
    </footer>
  </article>;
}

function GardenCard({ t, name, chain, go }: { t: T; name: string; chain: string; go: (s: Screen) => void }) {
  return <Panel title={name} right={short(chain)}>
    <div className="garden-actions">
      <button type="button" className="garden-button garden-button--primary" onClick={() => go('members')}>{t('members.invite')}</button>
      <button type="button" className="garden-button" onClick={() => go('members')}>{t('rail.members')}</button>
      <button type="button" className="garden-button" onClick={() => go('profile')}>{t('rail.profile')}</button>
    </div>
  </Panel>;
}

function Feed({ t, tick, garden, go, onData, onProfile }: { t: T; tick: number; garden: GardenSummary | null; go: (s: Screen) => void; onData: (object: string) => void; onProfile: (a: string) => void }) {
  const feed = useCall<{ posts: unknown }>('feed', {}, (r) => readPosts(r.posts).length === 0, tick);
  const lists = useCall<{ folders: Folder[] }>('lists', {}, () => false, tick);
  const [filter, setFilter] = useState('all'); const [chosen, setChosen] = useState<Post | null>(null); const [note, setNote] = useState('');
  const shown = readPosts(feed.data?.posts).filter((p) => filter === 'all' || kind(p) === filter);
  const act = async (method: string, params: Record<string, unknown>) => { setNote(''); try { await call(method, params); setNote(t('done')); } catch (error) { setNote(failure(t, error)); } };
  const side = <>
    {garden && <GardenCard t={t} name={garden.name} chain={garden.chain_id} go={go} />}
    {chosen && <Panel title={t('feed.post')} right={`NFT #${chosen.id}`}>
      <Row label={t('feed.object')} value={short(chosen.object ?? '')} />
      <div className="garden-actions">
        {(lists.data?.folders ?? []).map((f) => <button key={f.folder} type="button" className="garden-button" onClick={() => void act('list.add', { folder: f.folder, post: chosen.id })}>+ {f.name ?? `#${f.folder}`}</button>)}
        <button type="button" className="garden-button" onClick={() => void act('pin', { address: chosen.author })}>{t('feed.pinAuthor')}</button>
        <button type="button" className="garden-button" onClick={() => onProfile(chosen.author)}>{t('rail.profile')}</button>
        {chosen.object && <button type="button" className="garden-button" onClick={() => onData(chosen.object as string)}>{t('rail.data')}</button>}
      </div>
      <Note text={note} />
    </Panel>}
  </>;
  return <Frame t={t} screen="feed" state={feed.state} message={feed.message} retry={feed.retry} side={side} empty={<button type="button" className="garden-button garden-button--primary" onClick={() => go('share')}>{t('rail.share')}</button>}>
    <Chips label={t('heading.feed')} value={filter} onChange={setFilter} items={KINDS(t)} />
    {shown.map((p) => <PostCard key={p.id} t={t} post={p} selected={chosen?.id === p.id} onSelect={() => setChosen(p)} />)}
  </Frame>;
}

function Share({ t }: { t: T }) {
  const [mode, setMode] = useState('text'); const [text, setText] = useState(''); const [tags, setTags] = useState('');
  const [file, setFile] = useState<File | null>(null); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setNote(''); setBusy(true);
    try {
      const params: Record<string, unknown> = { tags: tags.split(/\s+/).map((x) => x.replace(/^#/, '')).filter(Boolean).slice(0, 16) };
      if (mode !== 'text' && file) { params.file_hex = toHex(new Uint8Array(await file.arrayBuffer())); params.media_type = file.type || 'application/octet-stream'; }
      else params.text = text;
      await call('post', params); setNote(t('share.sent')); setText(''); setTags(''); setFile(null);
    } catch (error) { setNote(refusal(error) === 'quota' ? t('share.tooBig') : failure(t, error)); }
    finally { setBusy(false); }
  };
  return <Frame t={t} screen="share" state="ready">
    <Panel title={t('heading.share')}>
      <form className="garden-form" onSubmit={submit}>
        {mode === 'text'
          ? <textarea aria-label={t('share.title')} placeholder={t('share.title')} value={text} onChange={(e) => setText(e.target.value)} rows={6} required />
          : <label className="garden-drop"><img src={`${PARTS}tile.png`} alt="" /><span className="garden-muted garden-small">{file?.name ?? t('share.choose')}</span>
            <input type="file" accept={mode === 'photo' ? 'image/*' : undefined} onChange={(e) => setFile(e.target.files?.[0] ?? null)} required /></label>}
        <Chips label={t('heading.share')} value={mode} onChange={setMode} items={[['text', t('share.text')], ['photo', t('share.photo')], ['file', t('share.file')]]} />
        <input aria-label={t('share.tags')} placeholder={t('share.tags')} value={tags} onChange={(e) => setTags(e.target.value)} />
        <div className="garden-actions garden-actions--inline"><button type="submit" className="garden-button garden-button--primary" disabled={busy}>{t('share.send')}</button><span className="garden-muted garden-small">{t('share.lead')}</span></div>
      </form>
      <Note text={note} />
    </Panel>
  </Frame>;
}

type Line = { from: string; text?: string; voice?: string; mine: boolean; key: string };
const VOICE = toHex(new TextEncoder().encode('voice:'));

function Chats({ t, tick, me, startWith }: { t: T; tick: number; me: string; startWith: string | null }) {
  const chats = useCall<{ chats: { sessions?: ChatSession[] } }>('chats', {}, () => false, tick);
  const members = useCall<{ members: Member[] }>('members', {}, () => false, tick);
  const [open, setOpen] = useState<string | null>(null); const [lines, setLines] = useState<Record<string, Line[]>>({});
  const [draft, setDraft] = useState(''); const [withText, setWithText] = useState(startWith ?? ''); const [note, setNote] = useState('');
  const [starting, setStarting] = useState(!!startWith); const [menu, setMenu] = useState(false);
  const [recording, setRecording] = useState<MediaRecorder | null>(null); const [inCall, setInCall] = useState<string | null>(null);
  const sessions = chats.data?.chats?.sessions ?? [];
  const current = sessions.find((s) => s.session === open);
  const same = (a: string, b: string) => a.replace(/^0x/, '') === b.replace(/^0x/, '');
  const others = (current?.parties ?? []).filter((p) => !same(p, me));
  const nameOf = (a: string) => members.data?.members.find((m) => same(m.address, a))?.name ?? short(a);
  // Messages of the open session, as the node delivers them.
  useEffect(() => {
    if (!open) return;
    let live = true;
    const pull = async () => {
      for (;;) {
        const next = await call<{ sender: string; content_hex: string; first_seq: number } | null>('chat.next', { session: open }).catch(() => null);
        if (!live || !next) return;
        const voice = next.content_hex.startsWith(VOICE) ? next.content_hex.slice(VOICE.length) : undefined;
        const line: Line = { from: next.sender, mine: same(next.sender, me), key: `${next.first_seq}`, voice, text: voice ? undefined : new TextDecoder().decode(fromHex(next.content_hex)) };
        setLines((all) => ({ ...all, [open]: [...(all[open] ?? []), line] }));
      }
    };
    void pull(); const timer = setInterval(() => void pull(), 2000);
    return () => { live = false; clearInterval(timer); };
  }, [open, me]);
  const act = async (method: string, params: Record<string, unknown>, after?: () => void) => { setNote(''); try { await call(method, params); after?.(); } catch (error) { setNote(failure(t, error)); } };
  const start = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    const parties = withText.split(/\s+/).filter(Boolean).slice(0, MAX_PARTIES - 1);
    try { const r = await call<{ session: string }>('chat.open', { with: parties }); setOpen(r.session); setWithText(''); setStarting(false); chats.retry(); } catch (error) { setNote(failure(t, error)); }
  };
  const send = async (e: FormEvent) => { e.preventDefault(); if (!open || !draft.trim()) return; await act('chat.send', { session: open, text: draft }, () => setDraft('')); };
  const voice = async () => {
    if (recording) { recording.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream); const parts: Blob[] = [];
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop()); setRecording(null);
        const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
        if (open) await act('chat.voice', { session: open, audio_hex: toHex(bytes) });
      };
      recorder.start(); setRecording(recorder);
    } catch (error) { setNote(failure(t, error)); }
  };
  // A call: a session of the node's call kind; each second of sound is one
  // segment pushed to it, and the other side's segments are played in turn.
  const callRef = useRef<{ stop: () => void } | null>(null);
  const toggleCall = async () => {
    if (callRef.current) { callRef.current.stop(); callRef.current = null; setInCall(null); return; }
    try {
      const r = await call<{ session: string }>('chat.open', { with: others, kind: 'call' });
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      let live = true;
      const second = () => {
        if (!live) return;
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => { void e.data.arrayBuffer().then((b) => call('call.push', { session: r.session, segment_hex: toHex(new Uint8Array(b)) })).catch(() => undefined); };
        recorder.start(); setTimeout(() => { recorder.stop(); second(); }, 1000);
      };
      second();
      const play = setInterval(() => {
        void call<{ segments?: { sender: string; content_hex: string }[] }>('call.next', { session: r.session }).then((n) => {
          for (const seg of n?.segments ?? []) {
            if (same(seg.sender, me)) continue;
            void new Audio(URL.createObjectURL(new Blob([fromHex(seg.content_hex)]))).play().catch(() => undefined);
          }
        }).catch(() => undefined);
      }, 1000);
      callRef.current = { stop: () => { live = false; clearInterval(play); stream.getTracks().forEach((track) => track.stop()); } };
      setInCall(r.session);
    } catch (error) { setNote(failure(t, error)); }
  };
  useEffect(() => () => callRef.current?.stop(), []);
  const mute = (until: number) => void act('chat.prefs', { session: open, muted_until: until });
  const now = () => Math.floor(Date.now() / 1000);
  const side = current ? <Panel>
    <div className="garden-post-head">{others.slice(0, 3).map((o) => <Avatar key={o} of={o} />)}<span className="garden-strong garden-big">{others.map(nameOf).join(', ')}</span>
      <button type="button" className="garden-link garden-push" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>{t('chats.more')}</button></div>
    {menu && <div className="garden-chips" aria-label={t('heading.chats')}>
      <button type="button" className="garden-chip" onClick={() => void act('chat.prefs', { session: current.session, unread: true })}>{t('chats.markUnread')}</button>
      <button type="button" className="garden-chip" onClick={() => mute(now() + 3600)}>{t('chats.muteHour')}</button>
      <button type="button" className="garden-chip" onClick={() => mute(now() + 8 * 3600)}>{t('chats.mute8')}</button>
      <button type="button" className="garden-chip" onClick={() => mute(now() + 86400)}>{t('chats.muteDay')}</button>
      <button type="button" className="garden-chip" onClick={() => mute(Number.MAX_SAFE_INTEGER)}>{t('chats.muteAlways')}</button>
      <button type="button" className="garden-chip" onClick={() => mute(0)}>{t('chats.unmute')}</button>
      {others.map((o) => <button key={o} type="button" className="garden-chip" onClick={() => void act('block', { address: o }, members.retry)}>{t('chats.block')} {nameOf(o)}</button>)}
      <button type="button" className="garden-chip garden-chip--danger" onClick={() => void act('chat.delete', { session: current.session }, () => { setOpen(null); chats.retry(); })}>{t('chats.delete')}</button>
    </div>}
    <hr />
    <ol className="garden-messages" aria-live="polite">
      {(lines[current.session] ?? []).map((l) => <li key={l.key} className={l.mine ? 'garden-mine' : ''}>
        {l.voice ? <audio controls src={URL.createObjectURL(new Blob([fromHex(l.voice)]))} aria-label={t('chats.voiceMessage')} /> : <p>{l.text}</p>}
      </li>)}
    </ol>
    <form className="garden-form" onSubmit={send}>
      <input aria-label={t('chats.message')} placeholder={t('chats.message')} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <div className="garden-actions">
        <button type="submit" className="garden-button garden-button--primary">{t('chats.send')}</button>
        <button type="button" className="garden-button" aria-pressed={!!recording} onClick={() => void voice()}>{recording ? t('chats.stop') : t('chats.voice')}</button>
        <button type="button" className="garden-button" aria-pressed={!!inCall} onClick={() => void toggleCall()}>{inCall ? t('chats.hangUp') : t('chats.call')}</button>
      </div>
    </form>
    <Note text={note} />
  </Panel> : undefined;
  const newChat = <>
    {!starting && <button type="button" className="garden-button" onClick={() => setStarting(true)}>{t('chats.new')}</button>}
    {starting && <form className="garden-form" onSubmit={start}>
      <input aria-label={t('chats.with', { max: MAX_PARTIES - 1 })} placeholder={t('chats.with', { max: MAX_PARTIES - 1 })} value={withText} onChange={(e) => setWithText(e.target.value)} required />
      <button type="submit" className="garden-button garden-button--primary">{t('chats.open')}</button>
    </form>}
  </>;
  return <Frame t={t} screen="chats" state={chats.state} message={chats.message} retry={chats.retry} side={side}>
    <Panel title={t('heading.chats')}>
      {sessions.length === 0 && <p className="garden-muted">{t('state.empty.chats')}</p>}
      {sessions.map((s) => {
        const them = s.parties.filter((p) => !same(p, me));
        return <button key={s.session} type="button" className="garden-item" aria-pressed={open === s.session} onClick={() => setOpen(s.session)}>
          <Avatar of={them[0] ?? s.session} dim={open !== s.session} /><span className="garden-strong">{them.map(nameOf).join(', ') || short(s.session)}</span>
        </button>;
      })}
      {newChat}
      {!current && <Note text={note} />}
    </Panel>
  </Frame>;
}

function Members({ t, tick, onLeft, onMessage, onProfile }: { t: T; tick: number; onLeft: () => void; onMessage: (a: string) => void; onProfile: (a: string) => void }) {
  const members = useCall<{ members: Member[] }>('members', {}, (r) => r.members.length <= 1, tick);
  const [invite, setInvite] = useState<{ link: string; uses: number; expires_at: number } | null>(null); const [note, setNote] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const make = async () => { setNote(''); try { const r = await call<{ invite: string; uses: number; expires_at: number }>('garden.invite', {}); setInvite({ link: inviteLink(r.invite), uses: r.uses, expires_at: r.expires_at }); } catch (error) { setNote(failure(t, error)); } };
  const act = async (method: string, params: Record<string, unknown>) => { setNote(''); try { await call(method, params); members.retry(); } catch (error) { setNote(failure(t, error)); } };
  const list = members.data?.members ?? [];
  const side = <Panel title={t('members.invite')}>
    {invite ? <>
      <Qr text={invite.link} label={t('members.invite')} />
      <input readOnly value={invite.link} aria-label={t('members.invite')} onFocus={(e) => e.target.select()} />
      <div className="garden-actions garden-actions--inline">
        <button type="button" className="garden-button garden-button--primary" onClick={() => { void navigator.clipboard?.writeText(invite.link); setNote(t('members.copied')); }}>{t('members.copy')}</button>
        <span className="garden-muted garden-small">{t('members.uses', { uses: invite.uses, time: new Date(invite.expires_at * 1000).toLocaleString() })}</span>
      </div>
    </> : <button type="button" className="garden-button garden-button--primary" onClick={() => void make()}>{t('members.make')}</button>}
    <hr />
    <button type="button" className="garden-button garden-button--danger" onClick={() => void call('garden.leave', {}).then(onLeft, (error: unknown) => setNote(failure(t, error)))}>{t('members.leave')}</button>
    <Note text={note} />
  </Panel>;
  return <Frame t={t} screen="members" state={members.state === 'empty' ? 'ready' : members.state} message={members.message} retry={members.retry} side={side}>
    <Panel title={t('heading.members')} right={String(list.length)}>
      {list.map((m) => <div key={m.address} className="garden-member">
        <button type="button" className="garden-item" aria-expanded={chosen === m.address} onClick={() => setChosen((c) => (c === m.address ? null : m.address))}>
          <Avatar of={m.name ?? m.address} dim={m.blocked} />
          <span><span className="garden-strong">{m.you ? t('members.you') : (m.name ?? short(m.address))}</span><span className="garden-muted garden-small">{short(m.address)}</span></span>
          {m.blocked && <span className="garden-warning garden-small garden-push">{t('members.blocked')}</span>}
        </button>
        {!m.you && chosen === m.address && <div className="garden-actions">
          <button type="button" className="garden-button" onClick={() => onMessage(m.address)}>{t('members.message')}</button>
          <button type="button" className="garden-button" onClick={() => onProfile(m.address)}>{t('rail.profile')}</button>
          <button type="button" className="garden-button" onClick={() => void act('pin', { address: m.address })}>{t('members.pin')}</button>
          <button type="button" className="garden-button" onClick={() => void act(m.blocked ? 'unblock' : 'block', { address: m.address })}>{t(m.blocked ? 'members.unblock' : 'members.block')}</button>
        </div>}
      </div>)}
    </Panel>
  </Frame>;
}

function Search({ t, tick }: { t: T; tick: number }) {
  const [q, setQ] = useState(''); const [asked, setAsked] = useState(''); const [filter, setFilter] = useState('all');
  const result = useCall<{ posts: unknown }>(asked ? 'search' : null, { q: asked }, (r) => readPosts(r.posts).length === 0, tick);
  const shown = readPosts(result.data?.posts).filter((p) => filter === 'all' || kind(p) === filter);
  return <section className="garden-screen garden-screen--garden" data-screen="search" data-state={asked ? result.state : 'ready'} aria-labelledby="garden-search-heading">
    <div className="garden-main">
      <h1 id="garden-search-heading" className="garden-sr">{t('heading.search')}</h1>
      <form className="garden-form" role="search" onSubmit={(e) => { e.preventDefault(); setAsked(q.trim().toLowerCase()); }}>
        <input type="search" aria-label={t('search.query')} placeholder={t('search.query')} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <Chips label={t('heading.search')} value={filter} onChange={setFilter} items={KINDS(t)} />
      {asked && result.state !== 'ready' ? <Panel><StateBlock t={t} screen="search" state={result.state} message={result.message} retry={result.retry} /></Panel>
        : asked && <p className="garden-muted garden-small">{t('search.found', { count: shown.length })}</p>}
      {shown.map((p) => <PostCard key={p.id} t={t} post={p} />)}
    </div>
  </section>;
}

function Lists({ t, tick }: { t: T; tick: number }) {
  const lists = useCall<{ folders: Folder[] }>('lists', {}, (r) => (r.folders ?? []).length === 0, tick);
  const [name, setName] = useState(''); const [note, setNote] = useState(''); const [chosen, setChosen] = useState<number | null>(null);
  const create = async (e: FormEvent) => { e.preventDefault(); setNote(''); try { await call('list.create', { name: name.trim() }); setName(''); lists.retry(); } catch (error) { setNote(failure(t, error)); } };
  const folders = lists.data?.folders ?? [];
  const open = folders.find((f) => f.folder === chosen);
  const side = open ? <Panel title={open.name ?? `#${open.folder}`} right={t('lists.posts', { count: open.members?.length ?? 0 })}>
    {(open.members ?? []).map((post) => <Row key={post} label={`NFT #${post}`} value={<button type="button" className="garden-link" onClick={() => void call('list.remove', { folder: open.folder, post }).then(lists.retry)}>{t('lists.remove')}</button>} />)}
  </Panel> : undefined;
  return <Frame t={t} screen="lists" state={lists.state === 'empty' ? 'ready' : lists.state} message={lists.message} retry={lists.retry} side={side}>
    <Panel title={t('heading.lists')}>
      {folders.length === 0 && <p className="garden-muted">{t('state.empty.lists')}</p>}
      <div className="garden-folders">{folders.map((f) => <button key={f.folder} type="button" className="garden-folder" aria-pressed={chosen === f.folder} onClick={() => setChosen((c) => (c === f.folder ? null : f.folder))}>
        <span className="garden-folder-box"><img src={`${PARTS}tile.png`} alt="" /></span>
        <span className="garden-strong">{f.name ?? `#${f.folder}`}</span><span className="garden-muted garden-small">{t('lists.posts', { count: f.members?.length ?? 0 })}</span>
      </button>)}</div>
      <form className="garden-form garden-form--inline" onSubmit={create}>
        <input aria-label={t('lists.name')} placeholder={t('lists.name')} value={name} onChange={(e) => setName(e.target.value)} required maxLength={64} />
        <button type="submit" className="garden-button garden-button--primary">{t('lists.create')}</button>
      </form>
      <Note text={note} />
    </Panel>
  </Frame>;
}

function Pinned({ t, tick }: { t: T; tick: number }) {
  const pinned = useCall<{ members: string[]; posts: unknown }>('pinned', {}, (r) => r.members.length === 0, tick);
  return <Frame t={t} screen="pinned" state={pinned.state} message={pinned.message} retry={pinned.retry}>
    <div className="garden-strip">{(pinned.data?.members ?? []).map((m) => <span key={m} className="garden-pin"><Avatar of={m} /><span className="garden-small">{short(m)}</span>
      <button type="button" className="garden-link" aria-label={t('pinned.unpin', { name: short(m) })} onClick={() => void call('unpin', { address: m }).then(pinned.retry)}>×</button></span>)}</div>
    {readPosts(pinned.data?.posts).map((p) => <PostCard key={p.id} t={t} post={p} />)}
  </Frame>;
}

function Profile({ t, tick, address, me, name, onMessage }: { t: T; tick: number; address: string; me: string; name?: string | null; onMessage: (a: string) => void }) {
  const profile = useCall<{ posts: unknown }>('profile', { address }, () => false, tick);
  const mine = address.replace(/^0x/, '') === me.replace(/^0x/, '');
  const list = readPosts(profile.data?.posts);
  const side = <Panel>
    <div className="garden-identity"><Avatar of={address} large /><div>
      <p className="garden-strong garden-big">{mine ? t('chats.you') : short(address)}</p>
      <p className="garden-muted">{short(address)}</p>
      {mine && name && <p className="garden-accent garden-small">{name}.bud</p>}
    </div></div>
    <hr />
    <Row label={t('profile.posts')} value={String(list.length)} />
    {!mine && <div className="garden-actions">
      <button type="button" className="garden-button garden-button--primary" onClick={() => onMessage(address)}>{t('profile.message')}</button>
      <button type="button" className="garden-button" onClick={() => void call('pin', { address })}>{t('profile.pin')}</button>
    </div>}
  </Panel>;
  return <Frame t={t} screen="profile" state={profile.state} message={profile.message} retry={profile.retry} side={side}>
    {list.length === 0 && <Panel><StateBlock t={t} screen="profile" state="empty" /></Panel>}
    {list.map((p) => <PostCard key={p.id} t={t} post={p} />)}
  </Frame>;
}

function Data({ t, tick, object }: { t: T; tick: number; object: string | null }) {
  type ObjectView = { record?: Record<string, unknown>; placement?: { holders?: unknown[] } | unknown[] | null; may_view?: unknown };
  const held = useCall<ObjectView>(object ? 'object' : null, { object }, () => false, tick);
  const [note, setNote] = useState('');
  const holders = Array.isArray(held.data?.placement) ? held.data?.placement : ((held.data?.placement as { holders?: unknown[] } | null)?.holders ?? []);
  const readable = held.data?.may_view === true || (typeof held.data?.may_view === 'object' && !!(held.data?.may_view as { allowed?: boolean } | null)?.allowed);
  const asText = async () => { setNote(''); try { const r = await call<{ text?: string } | string>('object.text', { object }); saveFile(`${object}.bud.txt`, typeof r === 'string' ? r : (r.text ?? JSON.stringify(r)), 'text/plain'); } catch (error) { setNote(failure(t, error)); } };
  const side = <Panel title={t('data.object')} right={short(object ?? '')}>
    {held.state === 'ready' ? <>
      <Row label={t('data.holders')} value={String(holders?.length ?? 0)} />
      <div className="garden-holders" aria-hidden="true">{(holders ?? []).slice(0, 12).map((_, i) => <img key={i} src={`${PARTS}cube-selected.png`} alt="" />)}</div>
      <Row label={t('data.readable')} value={t(readable ? 'data.yes' : 'data.no')} />
      <hr />
      <div className="garden-actions"><button type="button" className="garden-button" onClick={() => void asText()}>{t('data.asText')}</button></div>
      <Note text={note} />
    </> : <StateBlock t={t} screen="data" state={object ? held.state : 'empty'} message={held.message} retry={held.retry} />}
  </Panel>;
  return <section className="garden-screen garden-screen--garden" data-screen="data" data-state={object ? held.state : 'empty'} aria-labelledby="garden-data-heading">
    <div className="garden-main"><h1 id="garden-data-heading" className="garden-sr">{t('heading.data')}</h1></div>
    <aside className="garden-side">{side}</aside>
  </section>;
}

/* ------------------------------------------------------------- the shell */

type Spot = { x: number; y: number };
/** A cell for the n-th tile, away from the panels, the same on every visit. */
function home(id: string, n: number): Spot {
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { x: 6 + ((h % 7) * 5 + n * 9) % 34, y: 8 + ((h >> 3) % 5) * 4 + (n % 3) * 3 };
}

/**
 * The ground of the frames: a grid of cells. Every garden of this phone is a
 * tile on a cell and this phone is the selected cube. A tile can be dragged
 * to another cell; it stays there for this tab only. A double click on an
 * empty cell opens the wallet card at that cell.
 */
function Ground({ t, gardens, current, onOpen, onPhone, onWallet }: {
  t: T; gardens: GardenSummary[]; current?: string | null; onOpen: (id: string) => void; onPhone: () => void; onWallet: () => void;
}) {
  const [spots, setSpots] = useState<Record<string, Spot>>({});
  const [cursor, setCursor] = useState<Spot | null>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const spot = (id: string, n: number) => spots[id] ?? (id === 'phone' ? { x: 60, y: 30 } : home(id, n));
  const down = (id: string, n: number) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    const s = spot(id, n);
    drag.current = { id, dx: e.clientX - s.x * CELL, dy: e.clientY - s.y * CELL, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current; if (!d) return;
    const x = Math.max(0, Math.round((e.clientX - d.dx) / CELL)); const y = Math.max(0, Math.round((e.clientY - d.dy) / CELL));
    setSpots((all) => { const was = all[d.id]; if (was && was.x === x && was.y === y) return all; d.moved = true; return { ...all, [d.id]: { x, y } }; });
  };
  const up = (action: () => void) => () => { const d = drag.current; drag.current = null; if (d && !d.moved) action(); };
  const place = (s: Spot) => ({ left: s.x * CELL, top: s.y * CELL });
  return <div className="garden-ground" onDoubleClick={(e) => {
    if (e.target !== e.currentTarget) return;
    const box = e.currentTarget.getBoundingClientRect();
    setCursor({ x: Math.floor((e.clientX - box.left) / CELL), y: Math.floor((e.clientY - box.top) / CELL) }); onWallet();
  }}>
    {cursor && <span className="garden-cursor" style={place(cursor)} aria-hidden="true" />}
    <button type="button" className="garden-cell garden-cell--phone" style={place(spot('phone', 0))} aria-label={t('ground.phone')}
      onPointerDown={down('phone', 0)} onPointerMove={move} onPointerUp={up(onPhone)} onKeyDown={(e) => { if (e.key === 'Enter') onPhone(); }}>
      <img src={`${PARTS}cube-selected.png`} alt="" draggable={false} />
    </button>
    {gardens.map((g, n) => <button key={g.chain_id} type="button" className="garden-cell garden-cell--garden" style={place(spot(g.chain_id, n))}
      aria-label={t('ground.garden', { name: g.name })} aria-current={g.chain_id === current ? 'true' : undefined}
      onPointerDown={down(g.chain_id, n)} onPointerMove={move} onPointerUp={up(() => onOpen(g.chain_id))} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(g.chain_id); }}>
      <img src={`${PARTS}tile.png`} alt="" draggable={false} /><span>{g.name}</span>
    </button>)}
  </div>;
}

function DownloadCorner({ t, state, release }: { t: T; state: DownloadState; release: Release }) {
  const label = t(`download.${state}` as Key);
  const inner = <><img src={`${PARTS}parilti.png`} alt="" /><span>{label}</span></>;
  if (state === 'unpublished' || !release.published) return <span className="garden-download" data-download={state} aria-disabled="true" role="link" aria-label={label}>{inner}</span>;
  return <a className="garden-download" data-download={state} href="/garden/budlum-garden.apk" download="budlum-garden.apk" type="application/vnd.android.package-archive" aria-label={t('download.label')}>{inner}</a>;
}

function ThemeSwitch({ t, theme, setTheme }: { t: T; theme: Theme; setTheme: (t: Theme) => void }) {
  return <div className="garden-switch" role="radiogroup" aria-label={t('theme.label')}>
    {THEMES.map((x) => <button key={x} type="button" role="radio" aria-checked={theme === x} aria-label={t(`theme.${x}` as Key)} className={`garden-switch-cell garden-switch-cell--${x}`} onClick={() => setTheme(x)} />)}
  </div>;
}

export function GardenApp() {
  const [language, setLanguageState] = useState<Language>('en');
  const [theme, setThemeState] = useState<Theme>('dark');
  const t = useT(language);
  const [release, setRelease] = useState<Release>({ published: false });
  const [downloadState, setDownloadState] = useState<DownloadState>('unpublished');
  const [isPaired, setPaired] = useState(false);
  const [link, setLink] = useState<Link>('unknown');
  const [screen, setScreen] = useState<Screen>('entry');
  const [tick, setTick] = useState(0);
  const [invite, setInvite] = useState('');
  const [object, setObject] = useState<string | null>(null);
  const [profileOf, setProfileOf] = useState<string | null>(null);
  const [chatWith, setChatWith] = useState<string | null>(null);
  const [android, setAndroid] = useState(true);

  useEffect(() => {
    setLanguageState(loadLanguage()); setThemeState(loadTheme());
    setAndroid(/Android/i.test(navigator.userAgent));
    if (window.location.hash.startsWith('#join=')) {
      setInvite(window.location.href); window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    if (takePairing(window.location, window.history)) { setPaired(true); setLink('running'); setScreen('feed'); }
    void loadRelease(import.meta.env.BASE_URL).then((r) => { setRelease(r); void detect(r).then(setDownloadState); });
  }, []);
  useEffect(() => { document.documentElement.lang = language === 'tr-TR' ? 'tr' : 'en'; }, [language]);
  // The app's events move every screen to its next reading.
  useEffect(() => (isPaired ? events(() => setTick((n) => n + 1)) : undefined), [isPaired]);

  const status = useCall<Status>(isPaired ? 'status' : null, {}, () => false, tick);
  useEffect(() => { if (status.state === 'error' && !paired()) { setPaired(false); setScreen('connection'); } }, [status.state]);
  const current = status.data?.gardens.find((g) => g.chain_id === status.data?.current) ?? null;
  const me = status.data?.address ?? '';

  const setTheme = (x: Theme) => { setThemeState(x); saveTheme(x); };
  const setLanguage = (x: Language) => { setLanguageState(x); saveLanguage(x); };
  const go = (s: Screen) => { if (s === 'profile') setProfileOf(null); setScreen(s); window.scrollTo?.({ top: 0 }); };
  // The first request to the loopback address is made from a button, so the
  // browser's local network permission is asked when the user acts.
  const connect = async () => {
    setScreen('connection'); setLink('unknown');
    const answer = await hello(AbortSignal.timeout(2500));
    if (!answer) { setLink('absent'); return; }
    setLink('running');
    window.location.href = pairingIntent();
  };
  const disconnect = () => { forget(); setPaired(false); setScreen('entry'); };
  const openGarden = async (id: string) => { try { await call('garden.open', { chain_id: id }); setTick((n) => n + 1); go('feed'); } catch { setTick((n) => n + 1); } };

  // A garden screen without an open garden is the list of gardens.
  const shown: Screen = !current && RAIL.includes(screen) ? 'gardens' : screen;
  const inGarden = isPaired && !!current && RAIL.includes(shown);
  const title = !isPaired ? t(screen === 'connection' ? 'place.unpaired' : 'place.site') : inGarden && current ? current.name : t(shown === 'testnet' ? 'place.testnet' : 'place.phone');
  let body: ReactNode;
  if (!isPaired) body = screen === 'connection' ? <Connection t={t} link={link} onOpen={() => void connect()} onForget={disconnect} /> : <Entry t={t} android={android} onConnect={() => void connect()} />;
  else if (status.state !== 'ready') body = <Frame t={t} screen={shown} state={status.state} message={status.message} retry={status.retry} />;
  else switch (shown) {
    case 'wallet': body = <WalletScreen t={t} tick={tick} />; break;
    case 'testnet': body = <TestnetScreen t={t} tick={tick} />; break;
    case 'node': body = <NodeScreen t={t} tick={tick} gardenName={current?.name ?? ''} paused={status.data?.paused} />; break;
    case 'settings': body = <SettingsScreen t={t} tick={tick} theme={theme} setTheme={setTheme} language={language} setLanguage={setLanguage} hasGarden={!!current} onLeft={() => { setTick((n) => n + 1); go('gardens'); }} />; break;
    case 'feed': body = <Feed t={t} tick={tick} garden={current} go={go} onData={(o) => { setObject(o); go('data'); }} onProfile={(a) => { go('profile'); setProfileOf(a); }} />; break;
    case 'share': body = <Share t={t} />; break;
    case 'chats': body = <Chats t={t} tick={tick} me={me} startWith={chatWith} />; break;
    case 'members': body = <Members t={t} tick={tick} onLeft={() => { setTick((n) => n + 1); go('gardens'); }} onMessage={(a) => { setChatWith(a); go('chats'); }} onProfile={(a) => { go('profile'); setProfileOf(a); }} />; break;
    case 'search': body = <Search t={t} tick={tick} />; break;
    case 'lists': body = <Lists t={t} tick={tick} />; break;
    case 'pinned': body = <Pinned t={t} tick={tick} />; break;
    case 'profile': body = <Profile t={t} tick={tick} address={profileOf ?? me} me={me} name={status.data?.name} onMessage={(a) => { setChatWith(a); go('chats'); }} />; break;
    case 'data': body = <Data t={t} tick={tick} object={object} />; break;
    case 'connection': body = <Connection t={t} link="running" onOpen={() => void connect()} onForget={disconnect} />; break;
    default: body = <Gardens t={t} tick={tick} current={status.data?.current} invite={invite} onOpen={(id) => void openGarden(id)} />;
  }

  return <div className="garden" data-theme={theme} data-in-garden={inGarden ? 'yes' : 'no'} lang={language === 'tr-TR' ? 'tr' : 'en'}>
    {!inGarden && <Ground t={t} gardens={isPaired ? status.data?.gardens ?? [] : []} current={status.data?.current}
      onOpen={(id) => void (isPaired ? openGarden(id) : connect())} onPhone={() => go(isPaired ? 'node' : 'entry')} onWallet={() => go(isPaired ? 'wallet' : 'entry')} />}
    <header className="garden-top">
      <a href="/" className="garden-wordmark" aria-label="Budlum"><img src="/assets/wordmark.svg" alt="" /></a>
      <div className="garden-place"><img src={`${PARTS}cap-left.png`} alt="" className="garden-cap" /><span>{title}</span><img src={`${PARTS}cap-right.png`} alt="" className="garden-cap garden-cap--right" /></div>
      <ThemeSwitch t={t} theme={theme} setTheme={setTheme} />
    </header>
    {inGarden && <nav className="garden-rail" aria-label={t('nav.garden')}>
      <button type="button" className="garden-rail-icon garden-rail-home" aria-label={t('nav.gardens')} onClick={() => go('gardens')}><img src={`${PARTS}cube-selected.png`} alt="" /></button>
      {RAIL_ICONS.map((r) => <button key={r.screen} type="button" className="garden-rail-icon" aria-current={shown === r.screen ? 'page' : undefined} aria-label={t(`rail.${r.screen}` as Key)} onClick={() => go(r.screen)}>
        <img src={`${PARTS}${shown === r.screen && r.open ? r.open : r.icon}.png`} alt="" />
      </button>)}
    </nav>}
    <main id="main-content" className="garden-body">
      {status.data?.paused && <Note text={t(`state.paused.${status.data.paused}` as Key)} />}
      {body}
    </main>
    {isPaired && !inGarden && <nav className="garden-dock" aria-label={t('nav.device')}>
      {DEVICE.map((d) => <button key={d.screen} type="button" className="garden-dock-item" aria-current={shown === d.screen ? 'page' : undefined} onClick={() => go(d.screen)}>
        <span className="garden-dock-tile"><img src={`${PARTS}${d.part}.png`} alt="" /></span><span>{t(`nav.${d.screen}` as Key)}</span>
      </button>)}
    </nav>}
    <img className="garden-sparkle" src={`${PARTS}sparkle.png`} alt="" />
    <DownloadCorner t={t} state={downloadState} release={release} />
  </div>;
}
