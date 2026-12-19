import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { LANGUAGES, translate, type Key, type Language } from './l10n';
import { call, events, forget, hello, isOffline, LocalError, paired, pairingIntent, takePairing } from './local';
import { loadLanguage, loadTheme, saveLanguage, saveTheme } from './preferences';
import { detect, loadRelease, type DownloadState, type Release } from './release';
import { DEVICE, RAIL_ICONS, RAIL_WORDS, THEMES, type Screen, type ScreenState, type Theme } from './screens';
import { qrPath } from './qr';
import {
  amount, fromHex, posts as readPosts, short, testnetState, toHex,
  type ChatSession, type Folder, type Member, type Post, type Settings, type Status, type Testnet, type Usage, type Wallet,
} from './types';

type T = (key: Key, values?: Record<string, string | number>) => string;
const PARTS = '/garden/parts/';
const SITE = 'https://budlum.com/garden/';
const MAX_PARTIES = 8;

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

/** A screen's frame: its heading in the Budlum face, its columns and its state. */
function Frame({ t, screen, state, message, retry, children, side }: {
  t: T; screen: Screen; state: ScreenState; message?: string; retry?: () => void; children?: ReactNode; side?: ReactNode;
}) {
  return <section className="garden-screen" data-screen={screen} data-state={state} aria-labelledby={`garden-${screen}-heading`}>
    <div className="garden-main">
      <h1 id={`garden-${screen}-heading`} className="garden-heading">{t(`heading.${screen}` as Key)}</h1>
      {state === 'loading' && <div className="garden-card garden-state" role="status"><img src={`${PARTS}parilti.png`} alt="" className="garden-spin" />{t('state.loading')}</div>}
      {state === 'empty' && <div className="garden-card garden-state"><p className="garden-muted">{t(`state.empty.${screen}` as Key)}</p></div>}
      {state === 'error' && <div className="garden-card garden-state" role="alert">
        <p className="garden-strong">{t('state.error')}</p>
        <p className="garden-muted">{message || t('state.errorNote')}</p>
        {retry && <button type="button" className="garden-button" onClick={retry}>{t('state.retry')}</button>}
      </div>}
      {state === 'offline' && <div className="garden-card garden-state" role="alert">
        <p className="garden-strong">{t('state.offline')}</p>
        <p className="garden-muted">{t('state.offlineNote')}</p>
        {retry && <button type="button" className="garden-button" onClick={retry}>{t('state.retry')}</button>}
      </div>}
      {state === 'ready' && children}
    </div>
    {(state === 'ready' || state === 'empty') && side && <aside className="garden-side">{side}</aside>}
  </section>;
}

function Card({ children, selected, label }: { children: ReactNode; selected?: boolean; label?: string }) {
  return <div className={`garden-card${selected ? ' garden-card--selected' : ''}`} aria-label={label}>{children}</div>;
}
function Row({ label, value }: { label: string; value: ReactNode }) {
  return <div className="garden-row"><span className="garden-muted">{label}</span><span className="garden-strong">{value}</span></div>;
}
function Qr({ text, label }: { text: string; label: string }) {
  const { size, d } = useMemo(() => qrPath(text), [text]);
  return <svg className="garden-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}><rect width={size} height={size} fill="#fbfcfa" /><path d={d} fill="#060705" /></svg>;
}
function Avatar({ of }: { of: string }) {
  return <span className="garden-avatar" aria-hidden="true">{(of.replace(/^0x/, '')[0] ?? '?').toUpperCase()}</span>;
}
function Tags({ items, value, onChange, label }: { items: readonly [string, string][]; value: string; onChange: (v: string) => void; label: string }) {
  return <div className="garden-tags" role="radiogroup" aria-label={label}>
    {items.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={value === v} className={`garden-tag${value === v ? ' garden-tag--on' : ''}`} onClick={() => onChange(v)}>{text}</button>)}
  </div>;
}
function download(name: string, bytes: Uint8Array | string, type: string) {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const refusal = (error: unknown) => (error instanceof LocalError ? error.code : 'error');

/* ---------------------------------------------------------------- screens */

function Entry({ t, onConnect, android }: { t: T; onConnect: () => void; android: boolean }) {
  return <Frame t={t} screen="entry" state="ready" side={<Card>
    <p className="garden-strong">{t('entry.openOnPhone')}</p>
    <Qr text={SITE} label={t('entry.openOnPhone')} />
    <p className="garden-muted garden-small">{t('entry.androidOnly')}</p>
  </Card>}>
    <p>{t('entry.lead')}</p>
    <Card><ol className="garden-steps"><li>{t('entry.step1')}</li><li>{t('entry.step2')}</li><li>{t('entry.step3')}</li></ol></Card>
    <div className="garden-actions">
      {android ? <button type="button" className="garden-button garden-button--primary" onClick={onConnect}>{t('entry.connect')}</button>
        : <p className="garden-muted">{t('connection.desktop')}</p>}
    </div>
    <p className="garden-muted garden-small">{t('entry.storesNothing')}</p>
  </Frame>;
}

type Link = 'unknown' | 'running' | 'absent' | 'refused';
function Connection({ t, link, onOpen, onForget }: { t: T; link: Link; onOpen: () => void; onForget: () => void }) {
  const isPaired = paired();
  return <Frame t={t} screen="connection" state={link === 'unknown' ? 'loading' : 'ready'} side={<Card>
    <p className="garden-strong">{t('connection.help')}</p>
    <p className="garden-muted garden-small">{t('connection.helpApp')}</p>
    <p className="garden-muted garden-small">{t('connection.helpSwitch')}</p>
    <p className="garden-muted garden-small">{t('connection.helpPermission')}</p>
  </Card>}>
    <p>{t('connection.lead')}</p>
    <Card>
      <Row label={t('connection.app')} value={t(link === 'running' ? 'connection.running' : 'connection.notRunning')} />
      <Row label={t('connection.permission')} value={t(link === 'refused' ? 'connection.refused' : link === 'running' ? 'connection.allowed' : 'connection.asking')} />
      <Row label={t('connection.session')} value={t(isPaired ? 'connection.paired' : 'connection.notPaired')} />
    </Card>
    <div className="garden-actions">
      <button type="button" className="garden-button garden-button--primary" onClick={onOpen}>{t('connection.open')}</button>
      {isPaired && <button type="button" className="garden-button" onClick={onForget}>{t('connection.forget')}</button>}
    </div>
  </Frame>;
}

function WalletScreen({ t, tick }: { t: T; tick: number }) {
  const wallet = useCall<Wallet>('wallet', {}, () => false, tick);
  const [receive, setReceive] = useState(false);
  const [sending, setSending] = useState(false);
  const [to, setTo] = useState(''); const [sum, setSum] = useState('');
  const [words, setWords] = useState<string[] | null>(null); const [checked, setChecked] = useState(true);
  const [restoring, setRestoring] = useState(false); const [typed, setTyped] = useState<string[]>(() => Array(24).fill(''));
  const [waiting, setWaiting] = useState(false); const [note, setNote] = useState('');
  const balance = amount(wallet.data?.balance);
  const send = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try { await confirmed('wallet.send', { to: to.trim(), amount: Number(sum) }, setWaiting); setNote(t('wallet.sent')); setTo(''); setSum(''); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
  };
  const show = async () => {
    setNote('');
    try { const r = await confirmed<{ words: string[]; checked: boolean }>('wallet.words', {}, setWaiting); setWords(r.words); setChecked(r.checked); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
  };
  const restore = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try { await confirmed('wallet.restore', { words: typed.map((w) => w.trim().toLowerCase()) }, setWaiting); setNote(t('wallet.restored')); setTyped(Array(24).fill('')); setRestoring(false); wallet.retry(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
  };
  return <Frame t={t} screen="wallet" state={wallet.state} message={wallet.message} retry={wallet.retry} side={<Card>
    <p className="garden-strong">{t('wallet.words')}</p>
    <p className="garden-muted garden-small">{t('wallet.wordsNote')}</p>
    {!checked && words && <p className="garden-warning" role="alert">{t('wallet.noLock')}</p>}
    {!restoring && <ol className="garden-slots" aria-label={t('wallet.words')}>
      {(words ?? Array<string>(24).fill('')).map((w, i) => <li key={i}><span className="garden-slot-n">{i + 1}</span><span className={w ? '' : 'garden-muted'}>{w || t('wallet.word')}</span></li>)}
    </ol>}
    {restoring && <form onSubmit={restore} className="garden-form">
      <p className="garden-muted garden-small">{t('wallet.restoreNote')}</p>
      <ol className="garden-slots">{typed.map((w, i) => <li key={i}><span className="garden-slot-n">{i + 1}</span>
        <input aria-label={`${t('wallet.word')} ${i + 1}`} value={w} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setTyped((all) => all.map((x, j) => (j === i ? e.target.value : x)))} /></li>)}</ol>
      <button type="submit" className="garden-button garden-button--primary">{t('wallet.restoreNow')}</button>
    </form>}
    <div className="garden-actions">
      {!restoring && (words
        ? <button type="button" className="garden-button" onClick={() => setWords(null)}>{t('wallet.hide')}</button>
        : <button type="button" className="garden-button garden-button--primary" onClick={() => void show()}>{t('wallet.show')}</button>)}
      <button type="button" className="garden-button" onClick={() => { setRestoring((r) => !r); setWords(null); }}>{t('wallet.restore')}</button>
    </div>
  </Card>}>
    <p>{t('wallet.lead')}</p>
    <Card>
      <Row label={t('wallet.address')} value={<span title={wallet.data?.address}>{short(wallet.data?.address ?? '')}</span>} />
      <Row label={t('wallet.balance')} value={balance ?? t('wallet.noBalance')} />
      <div className="garden-actions">
        <button type="button" className="garden-button" aria-expanded={receive} onClick={() => setReceive((r) => !r)}>{t('wallet.receive')}</button>
        {balance !== null && <button type="button" className="garden-button" aria-expanded={sending} onClick={() => setSending((s) => !s)}>{t('wallet.send')}</button>}
      </div>
      {receive && wallet.data && <div className="garden-receive"><Qr text={wallet.data.address} label={t('wallet.address')} /><code className="garden-code">{wallet.data.address}</code></div>}
      {sending && <form className="garden-form" onSubmit={send}>
        <input aria-label={t('wallet.to')} placeholder={t('wallet.to')} value={to} onChange={(e) => setTo(e.target.value)} required pattern="(0x)?[0-9a-fA-F]{64}" />
        <input aria-label={t('wallet.amount')} placeholder={t('wallet.amount')} value={sum} onChange={(e) => setSum(e.target.value)} required inputMode="numeric" pattern="[0-9]+" />
        <button type="submit" className="garden-button garden-button--primary">{t('wallet.sendNow')}</button>
      </form>}
    </Card>
    {waiting && <p className="garden-note" role="status">{t('confirm.waiting')}</p>}
    {note && <p className="garden-note" role="status">{note}</p>}
  </Frame>;
}

function TestnetScreen({ t, tick }: { t: T; tick: number }) {
  const testnet = useCall<Testnet>('testnet', {}, () => false, tick);
  const [waiting, setWaiting] = useState(false); const [note, setNote] = useState('');
  const state = testnetState(testnet.data?.state);
  const leave = async () => {
    try { await confirmed('testnet.exit', {}, setWaiting); testnet.retry(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
  };
  const rejoin = async () => { try { await call('testnet.set', { serve: true }); testnet.retry(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  const retryAt = testnet.data?.retry_at;
  return <Frame t={t} screen="testnet" state={testnet.state} message={testnet.message} retry={testnet.retry} side={<Card>
    <p className="garden-strong">{t('testnet.serving')}</p>
    <Row label={t('testnet.class')} value={state === 'validator' || state === 'suspended' ? t('testnet.mobile') : '—'} />
    <Row label={t('testnet.balance')} value={amount(testnet.data?.balance) ?? '—'} />
    <p className="garden-muted garden-small">{t(testnet.data?.serve ? 'testnet.serves' : 'testnet.left')}</p>
    <div className="garden-actions">
      {testnet.data?.serve
        ? <button type="button" className="garden-button garden-button--danger" onClick={() => void leave()}>{t('testnet.exit')}</button>
        : <button type="button" className="garden-button" onClick={() => void rejoin()}>{t('testnet.rejoin')}</button>}
    </div>
    <p className="garden-muted garden-small">{t('testnet.exitNote')}</p>
  </Card>}>
    <p>{t('testnet.lead', { chain: testnet.data?.chain_id ?? '' })}</p>
    <Card>
      <p className="garden-strong" data-testnet-state={state}>{t(`testnet.state.${state}` as Key)}</p>
      {state === 'waiting_faucet' && retryAt && <p className="garden-muted">{t('testnet.retryAt', { time: new Date(retryAt * 1000).toLocaleTimeString() })}</p>}
    </Card>
    {waiting && <p className="garden-note" role="status">{t('confirm.waiting')}</p>}
    {note && <p className="garden-note" role="status">{note}</p>}
  </Frame>;
}

function Gardens({ t, tick, current, invite, onOpen }: { t: T; tick: number; current?: string | null; invite: string; onOpen: (id: string) => void }) {
  const gardens = useCall<{ gardens: { chain_id: string; name: string }[] }>('gardens', {}, (r) => r.gardens.length === 0, tick);
  const [name, setName] = useState(''); const [link, setLink] = useState(invite); const [note, setNote] = useState('');
  useEffect(() => { if (invite) setLink(invite); }, [invite]);
  const found = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try { const r = await call<{ chain_id: string }>('garden.found', { name: name.trim() }); setName(''); onOpen(r.chain_id); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
  };
  const join = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    try {
      const record = inviteRecord(link);
      const r = await call<{ chain_id: string }>('garden.join', { invite: record });
      setNote(t('gardens.joining')); setLink(''); onOpen(r.chain_id);
    } catch (error) {
      const code = refusal(error);
      setNote(code.startsWith('invite') || ['expired', 'used_up', 'not_a_member', 'malformed', 'genesis_mismatch'].includes(code) ? t(`invite.${code.replace(/^invite\./, '')}` as Key) : (error instanceof Error ? error.message : t('state.error')));
    }
  };
  const list = gardens.data?.gardens ?? [];
  return <Frame t={t} screen="gardens" state={gardens.state} message={gardens.message} retry={gardens.retry} side={<>
    <Card><form className="garden-form" onSubmit={found}>
      <p className="garden-strong">{t('gardens.found')}</p>
      <input aria-label={t('gardens.name')} placeholder={t('gardens.name')} value={name} onChange={(e) => setName(e.target.value)} required maxLength={64} />
      <button type="submit" className="garden-button garden-button--primary">{t('gardens.start')}</button>
      <p className="garden-muted garden-small">{t('gardens.alone')}</p>
    </form></Card>
    <Card><form className="garden-form" onSubmit={join}>
      <p className="garden-strong">{t('gardens.join')}</p>
      <input aria-label={t('gardens.invite')} placeholder={t('gardens.invite')} value={link} onChange={(e) => setLink(e.target.value)} required />
      <button type="submit" className="garden-button">{t('gardens.joinNow')}</button>
    </form></Card>
  </>}>
    <p>{t('gardens.lead')}</p>
    {list.map((g) => <Card key={g.chain_id} selected={g.chain_id === current}>
      <p className="garden-strong">{g.name}</p>
      <p className="garden-muted garden-small">{t('gardens.chain', { chain: short(g.chain_id) })}</p>
      <button type="button" className="garden-button" onClick={() => onOpen(g.chain_id)}>{g.chain_id === current ? t('gardens.current') : t('gardens.open')}</button>
    </Card>)}
    {note && <p className="garden-note" role="status">{note}</p>}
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
  return <Frame t={t} screen="node" state={node.state} message={node.message} retry={node.retry} side={<Card>
    <p className="garden-strong">{t('node.phone')}</p>
    <Row label={t('node.height')} value={String(g.blockNumber ?? '—')} />
    <Row label={t('node.peers')} value={amount(node.data?.peers) ?? '—'} />
    <Row label={t('node.chain')} value={short(String(g.chainId ?? ''))} />
    {paused && <Row label={t('node.paused')} value={t(`state.paused.${paused}` as Key)} />}
  </Card>}>
    <p>{t('node.lead', { name: gardenName })}</p>
    <Card>
      <p className="garden-strong">{t('node.blocks')}</p>
      {(node.data?.blocks ?? []).map((b) => <Row key={b.number} label={`#${b.number}`} value={short(b.producer ?? '')} />)}
    </Card>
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
    try { await call('data.quota', { bytes: Number(mb) * 2 ** 20 }); await call('settings.set', { wifi_only: wifi, start_on_boot: boot }); settings.retry(); usage.retry(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
  };
  const leaveGarden = async () => { try { await call('garden.leave', {}); onLeft(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  const leaveTestnet = async () => { try { await confirmed('testnet.exit', {}, setWaiting); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  return <Frame t={t} screen="settings" state={settings.state} message={settings.message} retry={settings.retry} side={<Card>
    <p className="garden-strong">{t('settings.leaving')}</p>
    {hasGarden && <><button type="button" className="garden-button garden-button--danger" onClick={() => void leaveGarden()}>{t('settings.leaveGarden')}</button>
      <p className="garden-muted garden-small">{t('settings.leaveNote')}</p></>}
    <button type="button" className="garden-button garden-button--danger" onClick={() => void leaveTestnet()}>{t('testnet.exit')}</button>
  </Card>}>
    <p>{t('settings.lead')}</p>
    <Card><form className="garden-form" onSubmit={save}>
      <Row label={t('settings.used')} value={usage.data ? t('settings.quotaMb', { mb: Math.round(usage.data.used_bytes / 2 ** 20) }) : '—'} />
      <label className="garden-field"><span className="garden-muted">{t('settings.quota')}</span>
        <input value={mb} onChange={(e) => setMb(e.target.value)} inputMode="numeric" pattern="[0-9]+" required /></label>
      <label className="garden-check"><input type="checkbox" checked={wifi} onChange={(e) => setWifi(e.target.checked)} />{t('settings.wifiOnly')}</label>
      <label className="garden-check"><input type="checkbox" checked={boot} onChange={(e) => setBoot(e.target.checked)} />{t('settings.boot')}</label>
      <Tags label={t('theme.label')} value={theme} onChange={(v) => setTheme(v as Theme)} items={THEMES.map((x) => [x, t(`theme.${x}` as Key)] as [string, string])} />
      <Tags label={t('language.label')} value={language} onChange={(v) => setLanguage(v as Language)} items={[['en', 'English'], ['tr-TR', 'T\u00fcrk\u00e7e']]} />
      <button type="submit" className="garden-button garden-button--primary">{t('settings.save')}</button>
    </form></Card>
    {waiting && <p className="garden-note" role="status">{t('confirm.waiting')}</p>}
    {note && <p className="garden-note" role="status">{note}</p>}
  </Frame>;
}

function kind(p: Post): 'text' | 'image' | 'video' {
  const m = p.media_type ?? 'text/plain';
  return m.startsWith('image/') ? 'image' : m.startsWith('video/') ? 'video' : 'text';
}

function PostCard({ t, post, selected, onSelect }: { t: T; post: Post; selected?: boolean; onSelect?: () => void }) {
  return <article className={`garden-card garden-post${selected ? ' garden-card--selected' : ''}`} data-available={post.available === false ? 'no' : 'yes'}>
    <header className="garden-post-head"><Avatar of={post.author_name ?? post.author} /><span className="garden-muted">{t('feed.by', { name: post.author_name ?? short(post.author) })}</span></header>
    {post.title && <p className="garden-strong">{post.title}</p>}
    {post.available === false ? <p className="garden-muted">{t('feed.unreachable')}</p> : post.text && <p>{post.text}</p>}
    {post.tags && post.tags.length > 0 && <div className="garden-tags">{post.tags.map((tag) => <span key={tag} className="garden-tag">{tag}</span>)}</div>}
    {onSelect && <button type="button" className="garden-link" onClick={onSelect} aria-pressed={selected}>{t('feed.post')}</button>}
  </article>;
}

function Feed({ t, tick, onData, onProfile }: { t: T; tick: number; onData: (object: string) => void; onProfile: (a: string) => void }) {
  const feed = useCall<{ posts: unknown }>('feed', {}, (r) => readPosts(r.posts).length === 0, tick);
  const lists = useCall<{ folders: Folder[] }>('lists', {}, () => false, tick);
  const [filter, setFilter] = useState('all'); const [chosen, setChosen] = useState<Post | null>(null); const [note, setNote] = useState('');
  const shown = readPosts(feed.data?.posts).filter((p) => filter === 'all' || kind(p) === filter);
  const act = async (method: string, params: Record<string, unknown>) => { setNote(''); try { await call(method, params); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  return <Frame t={t} screen="feed" state={feed.state} message={feed.message} retry={feed.retry} side={chosen && <Card>
    <p className="garden-strong">{t('feed.post')}</p>
    <Row label={t('feed.object')} value={short(chosen.object ?? '')} />
    <Row label={t('feed.record')} value={`NFT #${chosen.id}`} />
    <div className="garden-actions">
      {(lists.data?.folders ?? []).map((f) => <button key={f.folder} type="button" className="garden-button" onClick={() => void act('list.add', { folder: f.folder, post: chosen.id })}>{t('feed.addToList')}: {f.name ?? `#${f.folder}`}</button>)}
      <button type="button" className="garden-button" onClick={() => void act('pin', { address: chosen.author })}>{t('feed.pinAuthor')}</button>
      <button type="button" className="garden-button" onClick={() => onProfile(chosen.author)}>{t('heading.profile')}</button>
      {chosen.object && <button type="button" className="garden-button" onClick={() => onData(chosen.object as string)}>{t('heading.data')}</button>}
    </div>
    {note && <p className="garden-note" role="status">{note}</p>}
  </Card>}>
    <Tags label={t('heading.feed')} value={filter} onChange={setFilter} items={[['all', t('feed.all')], ['text', t('feed.text')], ['image', t('feed.image')], ['video', t('feed.video')]]} />
    {shown.map((p) => <PostCard key={p.id} t={t} post={p} selected={chosen?.id === p.id} onSelect={() => setChosen(p)} />)}
  </Frame>;
}

function Share({ t }: { t: T }) {
  const [mode, setMode] = useState('text'); const [text, setText] = useState(''); const [tags, setTags] = useState('');
  const [file, setFile] = useState<File | null>(null); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setNote(''); setBusy(true);
    try {
      const list = tags.split(/\s+/).filter(Boolean).slice(0, 16);
      const params: Record<string, unknown> = { tags: list };
      if (mode !== 'text' && file) { params.file_hex = toHex(new Uint8Array(await file.arrayBuffer())); params.media_type = file.type || 'application/octet-stream'; }
      else params.text = text;
      await call('post', params); setNote(t('share.sent')); setText(''); setTags(''); setFile(null);
    } catch (error) { setNote(refusal(error) === 'quota' ? t('share.tooBig') : (error instanceof Error ? error.message : t('state.error'))); }
    finally { setBusy(false); }
  };
  return <Frame t={t} screen="share" state="ready" side={<Card>
    <p className="garden-strong">{t('share.preview')}</p>
    <PostCard t={t} post={{ id: 0, author: t('chats.you'), text: mode === 'text' ? (text || t('share.title')) : file?.name }} />
  </Card>}>
    <Tags label={t('heading.share')} value={mode} onChange={setMode} items={[['text', t('share.text')], ['photo', t('share.photo')], ['file', t('share.file')]]} />
    <Card><form className="garden-form" onSubmit={submit}>
      {mode === 'text'
        ? <textarea aria-label={t('share.title')} placeholder={t('share.title')} value={text} onChange={(e) => setText(e.target.value)} rows={4} required />
        : <label className="garden-field"><span className="garden-muted">{t('share.choose')}</span>
          <input type="file" accept={mode === 'photo' ? 'image/*' : undefined} onChange={(e) => setFile(e.target.files?.[0] ?? null)} required /></label>}
      <input aria-label={t('share.tags')} placeholder={t('share.tags')} value={tags} onChange={(e) => setTags(e.target.value)} />
      <p className="garden-muted garden-small">{t('share.lead')}</p>
      <button type="submit" className="garden-button garden-button--primary" disabled={busy}>{t('share.send')}</button>
    </form></Card>
    {note && <p className="garden-note" role="status">{note}</p>}
  </Frame>;
}

type Line = { from: string; text?: string; voice?: string; mine: boolean; key: string };
const VOICE = toHex(new TextEncoder().encode('voice:'));

function Chats({ t, tick, me, startWith }: { t: T; tick: number; me: string; startWith: string | null }) {
  const chats = useCall<{ chats: { sessions?: ChatSession[] } }>('chats', {}, () => false, tick);
  const members = useCall<{ members: Member[] }>('members', {}, () => false, tick);
  const [open, setOpen] = useState<string | null>(null); const [lines, setLines] = useState<Record<string, Line[]>>({});
  const [draft, setDraft] = useState(''); const [withText, setWithText] = useState(startWith ?? ''); const [note, setNote] = useState('');
  const [recording, setRecording] = useState<MediaRecorder | null>(null); const [inCall, setInCall] = useState<string | null>(null);
  const sessions = chats.data?.chats?.sessions ?? [];
  const current = sessions.find((s) => s.session === open);
  const others = (current?.parties ?? []).filter((p) => p.replace(/^0x/, '') !== me.replace(/^0x/, ''));
  const nameOf = (a: string) => members.data?.members.find((m) => m.address.replace(/^0x/, '') === a.replace(/^0x/, ''))?.name ?? short(a);
  // Messages of the open session, as the node delivers them.
  useEffect(() => {
    if (!open) return;
    let live = true;
    const pull = async () => {
      for (;;) {
        const next = await call<{ sender: string; content_hex: string; first_seq: number } | null>('chat.next', { session: open }).catch(() => null);
        if (!live || !next) return;
        const mine = next.sender.replace(/^0x/, '') === me.replace(/^0x/, '');
        const voice = next.content_hex.startsWith(VOICE) ? next.content_hex.slice(VOICE.length) : undefined;
        const line: Line = { from: next.sender, mine, key: `${next.first_seq}`, voice, text: voice ? undefined : new TextDecoder().decode(fromHex(next.content_hex)) };
        setLines((all) => ({ ...all, [open]: [...(all[open] ?? []), line] }));
      }
    };
    void pull(); const timer = setInterval(() => void pull(), 2000);
    return () => { live = false; clearInterval(timer); };
  }, [open, me]);
  const act = async (method: string, params: Record<string, unknown>, after?: () => void) => { setNote(''); try { await call(method, params); after?.(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  const start = async (e: FormEvent) => {
    e.preventDefault(); setNote('');
    const parties = withText.split(/\s+/).filter(Boolean).slice(0, MAX_PARTIES - 1);
    try { const r = await call<{ session: string }>('chat.open', { with: parties }); setOpen(r.session); setWithText(''); chats.retry(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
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
    } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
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
            if (seg.sender.replace(/^0x/, '') === me.replace(/^0x/, '')) continue;
            const audio = new Audio(URL.createObjectURL(new Blob([fromHex(seg.content_hex)]))); void audio.play().catch(() => undefined);
          }
        }).catch(() => undefined);
      }, 1000);
      callRef.current = { stop: () => { live = false; clearInterval(play); stream.getTracks().forEach((track) => track.stop()); } };
      setInCall(r.session);
    } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); }
  };
  useEffect(() => () => callRef.current?.stop(), []);
  const mute = (until: number) => void act('chat.prefs', { session: open, muted_until: until });
  return <Frame t={t} screen="chats" state={chats.state} message={chats.message} retry={chats.retry} side={current ? <Card>
    <div className="garden-post-head">{others.slice(0, 3).map((o) => <Avatar key={o} of={o} />)}<span className="garden-strong">{others.map(nameOf).join(', ')}</span></div>
    <ol className="garden-messages" aria-live="polite">
      {(lines[current.session] ?? []).map((l) => <li key={l.key} className={l.mine ? 'garden-mine' : ''}>
        <span className="garden-muted garden-small">{l.mine ? t('chats.you') : nameOf(l.from)}</span>
        {l.voice ? <audio controls src={URL.createObjectURL(new Blob([fromHex(l.voice)]))} aria-label={t('chats.voiceMessage')} /> : <p>{l.text}</p>}
      </li>)}
    </ol>
    <p className="garden-muted garden-small">{t('chats.lead')}</p>
    <form className="garden-form" onSubmit={send}>
      <input aria-label={t('chats.message')} placeholder={t('chats.message')} value={draft} onChange={(e) => setDraft(e.target.value)} />
      <div className="garden-actions">
        <button type="submit" className="garden-button garden-button--primary">{t('chats.send')}</button>
        <button type="button" className="garden-button" aria-pressed={!!recording} onClick={() => void voice()}>{recording ? t('chats.stop') : t('chats.voice')}</button>
        <button type="button" className="garden-button" aria-pressed={!!inCall} onClick={() => void toggleCall()}>{inCall ? t('chats.hangUp') : t('chats.call')}</button>
      </div>
    </form>
    <div className="garden-tags" aria-label={t('heading.chats')}>
      <button type="button" className="garden-tag" onClick={() => void act('chat.prefs', { session: current.session, unread: true })}>{t('chats.markUnread')}</button>
      <button type="button" className="garden-tag" onClick={() => mute(Math.floor(Date.now() / 1000) + 3600)}>{t('chats.mute')} {t('chats.muteHour')}</button>
      <button type="button" className="garden-tag" onClick={() => mute(Math.floor(Date.now() / 1000) + 8 * 3600)}>{t('chats.mute8')}</button>
      <button type="button" className="garden-tag" onClick={() => mute(Math.floor(Date.now() / 1000) + 86400)}>{t('chats.muteDay')}</button>
      <button type="button" className="garden-tag" onClick={() => mute(Number.MAX_SAFE_INTEGER)}>{t('chats.muteAlways')}</button>
      <button type="button" className="garden-tag" onClick={() => mute(0)}>{t('chats.unmute')}</button>
      {others.map((o) => <button key={o} type="button" className="garden-tag" onClick={() => void act('block', { address: o }, members.retry)}>{t('chats.block')} {nameOf(o)}</button>)}
      <button type="button" className="garden-tag" onClick={() => void act('chat.delete', { session: current.session }, () => { setOpen(null); chats.retry(); })}>{t('chats.delete')}</button>
    </div>
    <p className="garden-muted garden-small">{t('chats.deleteNote')}</p>
  </Card> : undefined}>
    {sessions.length === 0 && <p className="garden-muted">{t('state.empty.chats')}</p>}
    {sessions.map((s) => {
      const them = s.parties.filter((p) => p.replace(/^0x/, '') !== me.replace(/^0x/, ''));
      return <button key={s.session} type="button" className={`garden-card garden-chat${open === s.session ? ' garden-card--selected' : ''}`} aria-pressed={open === s.session} onClick={() => setOpen(s.session)}>
        <Avatar of={them[0] ?? s.session} /><span className="garden-strong">{them.map(nameOf).join(', ') || short(s.session)}</span>
      </button>;
    })}
    <Card><form className="garden-form" onSubmit={start}>
      <p className="garden-strong">{t('chats.new')}</p>
      <input aria-label={t('chats.with', { max: MAX_PARTIES - 1 })} placeholder={t('chats.with', { max: MAX_PARTIES - 1 })} value={withText} onChange={(e) => setWithText(e.target.value)} required />
      <button type="submit" className="garden-button">{t('chats.open')}</button>
    </form></Card>
    {note && <p className="garden-note" role="status">{note}</p>}
  </Frame>;
}

function Members({ t, tick, onLeft, onMessage, onProfile }: { t: T; tick: number; onLeft: () => void; onMessage: (a: string) => void; onProfile: (a: string) => void }) {
  const members = useCall<{ members: Member[] }>('members', {}, (r) => r.members.length <= 1, tick);
  const [invite, setInvite] = useState<{ link: string; uses: number; expires_at: number } | null>(null); const [note, setNote] = useState('');
  const make = async () => { setNote(''); try { const r = await call<{ invite: string; uses: number; expires_at: number }>('garden.invite', {}); setInvite({ link: inviteLink(r.invite), uses: r.uses, expires_at: r.expires_at }); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  const act = async (method: string, params: Record<string, unknown>) => { setNote(''); try { await call(method, params); members.retry(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  const side = <Card>
    <p className="garden-strong">{t('members.invite')}</p>
    <p className="garden-muted garden-small">{t('members.inviteNote')}</p>
    {invite ? <>
      <Qr text={invite.link} label={t('members.invite')} />
      <input readOnly value={invite.link} aria-label={t('members.invite')} onFocus={(e) => e.target.select()} />
      <p className="garden-muted garden-small">{t('members.uses', { uses: invite.uses, time: new Date(invite.expires_at * 1000).toLocaleString() })}</p>
      <button type="button" className="garden-button garden-button--primary" onClick={() => { void navigator.clipboard?.writeText(invite.link); setNote(t('members.copied')); }}>{t('members.copy')}</button>
    </> : <button type="button" className="garden-button garden-button--primary" onClick={() => void make()}>{t('members.make')}</button>}
    <button type="button" className="garden-button garden-button--danger" onClick={() => void call('garden.leave', {}).then(onLeft, (error: unknown) => setNote(error instanceof Error ? error.message : t('state.error')))}>{t('members.leave')}</button>
  </Card>;
  return <Frame t={t} screen="members" state={members.state === 'empty' ? 'ready' : members.state} message={members.message} retry={members.retry} side={side}>
    <p className="garden-muted garden-small">{t('members.lead')}</p>
    {(members.data?.members ?? []).map((m) => <Card key={m.address}>
      <div className="garden-post-head"><Avatar of={m.name ?? m.address} /><span>{m.you ? t('members.you') : (m.name ?? short(m.address))}</span><span className="garden-muted garden-small">{short(m.address)}</span></div>
      {!m.you && <div className="garden-actions">
        <button type="button" className="garden-button" onClick={() => onMessage(m.address)}>{t('members.message')}</button>
        <button type="button" className="garden-button" onClick={() => onProfile(m.address)}>{t('heading.profile')}</button>
        <button type="button" className="garden-button" onClick={() => void act('pin', { address: m.address })}>{t('members.pin')}</button>
        <button type="button" className="garden-button" onClick={() => void act(m.blocked ? 'unblock' : 'block', { address: m.address })}>{t(m.blocked ? 'members.unblock' : 'members.block')}</button>
      </div>}
    </Card>)}
    <p className="garden-muted garden-small">{t('members.blockNote')}</p>
    {note && <p className="garden-note" role="status">{note}</p>}
  </Frame>;
}

function Search({ t, tick }: { t: T; tick: number }) {
  const [q, setQ] = useState(''); const [asked, setAsked] = useState(''); const [filter, setFilter] = useState('all');
  const result = useCall<{ posts: unknown }>(asked ? 'search' : null, { q: asked }, (r) => readPosts(r.posts).length === 0, tick);
  const shown = readPosts(result.data?.posts).filter((p) => filter === 'all' || kind(p) === filter);
  return <Frame t={t} screen="search" state={asked ? result.state : 'ready'} message={result.message} retry={result.retry}>
    <form className="garden-form" role="search" onSubmit={(e) => { e.preventDefault(); setAsked(q.trim().toLowerCase()); }}>
      <input type="search" aria-label={t('search.query')} placeholder={t('search.query')} value={q} onChange={(e) => setQ(e.target.value)} />
    </form>
    <Tags label={t('heading.search')} value={filter} onChange={setFilter} items={[['all', t('feed.all')], ['text', t('feed.text')], ['image', t('feed.image')], ['video', t('feed.video')]]} />
    <p className="garden-muted garden-small">{t('search.note')}</p>
    {shown.map((p) => <PostCard key={p.id} t={t} post={p} />)}
  </Frame>;
}

function Lists({ t, tick }: { t: T; tick: number }) {
  const lists = useCall<{ folders: Folder[] }>('lists', {}, (r) => (r.folders ?? []).length === 0, tick);
  const [name, setName] = useState(''); const [note, setNote] = useState('');
  const create = async (e: FormEvent) => { e.preventDefault(); setNote(''); try { await call('list.create', { name: name.trim() }); setName(''); lists.retry(); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  const side = <Card><form className="garden-form" onSubmit={create}>
    <p className="garden-strong">{t('lists.new')}</p>
    <input aria-label={t('lists.name')} placeholder={t('lists.name')} value={name} onChange={(e) => setName(e.target.value)} required maxLength={64} />
    <button type="submit" className="garden-button garden-button--primary">{t('lists.create')}</button>
  </form>{note && <p className="garden-note" role="status">{note}</p>}</Card>;
  return <Frame t={t} screen="lists" state={lists.state === 'empty' ? 'ready' : lists.state} message={lists.message} retry={lists.retry} side={side}>
    <p className="garden-muted garden-small">{t('lists.lead')}</p>
    {(lists.data?.folders ?? []).length === 0 && <p className="garden-muted">{t('state.empty.lists')}</p>}
    {(lists.data?.folders ?? []).map((f) => <Card key={f.folder}>
      <p className="garden-strong">{f.name ?? `#${f.folder}`}</p>
      <p className="garden-muted garden-small">{t('lists.posts', { count: f.members?.length ?? 0 })}</p>
      {(f.members ?? []).map((post) => <div key={post} className="garden-row"><span>NFT #{post}</span>
        <button type="button" className="garden-link" onClick={() => void call('list.remove', { folder: f.folder, post }).then(lists.retry)}>{t('lists.remove')}</button></div>)}
    </Card>)}
  </Frame>;
}

function Pinned({ t, tick }: { t: T; tick: number }) {
  const pinned = useCall<{ members: string[]; posts: unknown }>('pinned', {}, (r) => r.members.length === 0, tick);
  return <Frame t={t} screen="pinned" state={pinned.state} message={pinned.message} retry={pinned.retry}>
    <div className="garden-strip">{(pinned.data?.members ?? []).map((m) => <span key={m} className="garden-pin"><Avatar of={m} />{short(m)}
      <button type="button" className="garden-link" aria-label={t('pinned.unpin', { name: short(m) })} onClick={() => void call('unpin', { address: m }).then(pinned.retry)}>×</button></span>)}</div>
    <p className="garden-muted garden-small">{t('pinned.lead')}</p>
    {readPosts(pinned.data?.posts).map((p) => <PostCard key={p.id} t={t} post={p} />)}
  </Frame>;
}

function Profile({ t, tick, address, me, name, onMessage }: { t: T; tick: number; address: string; me: string; name?: string | null; onMessage: (a: string) => void }) {
  const profile = useCall<{ posts: unknown }>('profile', { address }, () => false, tick);
  const mine = address.replace(/^0x/, '') === me.replace(/^0x/, '');
  const list = readPosts(profile.data?.posts);
  return <Frame t={t} screen="profile" state={profile.state} message={profile.message} retry={profile.retry}>
    <Card>
      <div className="garden-post-head"><Avatar of={address} /><span className="garden-strong">{short(address)}</span></div>
      <p className="garden-muted garden-small">{mine && name ? `${name}.bud` : t('profile.noName')}</p>
      {!mine && <div className="garden-actions">
        <button type="button" className="garden-button" onClick={() => onMessage(address)}>{t('profile.message')}</button>
        <button type="button" className="garden-button" onClick={() => void call('pin', { address })}>{t('profile.pin')}</button>
      </div>}
    </Card>
    {list.length === 0 && <p className="garden-muted">{t('state.empty.profile')}</p>}
    {list.map((p) => <PostCard key={p.id} t={t} post={p} />)}
  </Frame>;
}

function Data({ t, tick, object }: { t: T; tick: number; object: string | null }) {
  type ObjectView = { record?: Record<string, unknown>; placement?: { holders?: unknown[] } | unknown[] | null; may_view?: unknown };
  const view = useCall<ObjectView>(object ? 'object' : null, { object }, () => false, tick);
  const [note, setNote] = useState('');
  const holders = Array.isArray(view.data?.placement) ? view.data?.placement : ((view.data?.placement as { holders?: unknown[] } | null)?.holders ?? []);
  const readable = view.data?.may_view === true || (typeof view.data?.may_view === 'object' && !!(view.data?.may_view as { allowed?: boolean } | null)?.allowed);
  const asText = async () => { setNote(''); try { const r = await call<{ text?: string } | string>('object.text', { object }); download(`${object}.bud.txt`, typeof r === 'string' ? r : (r.text ?? JSON.stringify(r)), 'text/plain'); } catch (error) { setNote(error instanceof Error ? error.message : t('state.error')); } };
  return <Frame t={t} screen="data" state={object ? view.state : 'empty'} message={view.message} retry={view.retry} side={<Card>
    <p className="garden-muted garden-small">{t('data.qrNote')}</p>
  </Card>}>
    <p className="garden-muted garden-small">{t('data.lead')}</p>
    <Card>
      <Row label={t('data.object')} value={short(object ?? '')} />
      <Row label={t('data.holders')} value={String(holders?.length ?? 0)} />
      <Row label={t('data.readable')} value={t(readable ? 'data.yes' : 'data.no')} />
      <div className="garden-actions"><button type="button" className="garden-button" onClick={() => void asText()}>{t('data.asText')}</button></div>
    </Card>
    {note && <p className="garden-note" role="status">{note}</p>}
  </Frame>;
}

/* ------------------------------------------------------------------ shell */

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
  const go = (s: Screen) => { setScreen(s); window.scrollTo?.({ top: 0 }); };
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

  const inGarden = isPaired && !!current && (RAIL_ICONS.some((r) => r.screen === screen) || RAIL_WORDS.includes(screen));
  const title = !isPaired ? t(screen === 'connection' ? 'place.unpaired' : 'place.site') : inGarden && current ? current.name : t('place.phone');
  let body: ReactNode;
  // A garden screen without an open garden is the list of gardens.
  const shown: Screen = !current && (RAIL_ICONS.some((r) => r.screen === screen && r.screen !== 'wallet') || RAIL_WORDS.includes(screen)) ? 'gardens' : screen;
  if (!isPaired) body = screen === 'connection' ? <Connection t={t} link={link} onOpen={() => void connect()} onForget={disconnect} /> : <Entry t={t} android={android} onConnect={() => void connect()} />;
  else if (status.state !== 'ready') body = <Frame t={t} screen={screen} state={status.state} message={status.message} retry={status.retry} />;
  else switch (shown) {
    case 'wallet': body = <WalletScreen t={t} tick={tick} />; break;
    case 'testnet': body = <TestnetScreen t={t} tick={tick} />; break;
    case 'node': body = <NodeScreen t={t} tick={tick} gardenName={current?.name ?? ''} paused={status.data?.paused} />; break;
    case 'settings': body = <SettingsScreen t={t} tick={tick} theme={theme} setTheme={setTheme} language={language} setLanguage={setLanguage} hasGarden={!!current} onLeft={() => { setTick((n) => n + 1); go('gardens'); }} />; break;
    case 'feed': body = <Feed t={t} tick={tick} onData={(o) => { setObject(o); go('data'); }} onProfile={(a) => { setProfileOf(a); go('profile'); }} />; break;
    case 'share': body = <Share t={t} />; break;
    case 'chats': body = <Chats t={t} tick={tick} me={me} startWith={chatWith} />; break;
    case 'members': body = <Members t={t} tick={tick} onLeft={() => { setTick((n) => n + 1); go('gardens'); }} onMessage={(a) => { setChatWith(a); go('chats'); }} onProfile={(a) => { setProfileOf(a); go('profile'); }} />; break;
    case 'search': body = <Search t={t} tick={tick} />; break;
    case 'lists': body = <Lists t={t} tick={tick} />; break;
    case 'pinned': body = <Pinned t={t} tick={tick} />; break;
    case 'profile': body = <Profile t={t} tick={tick} address={profileOf ?? me} me={me} name={status.data?.name} onMessage={(a) => { setChatWith(a); go('chats'); }} />; break;
    case 'data': body = <Data t={t} tick={tick} object={object} />; break;
    case 'connection': body = <Connection t={t} link="running" onOpen={() => void connect()} onForget={disconnect} />; break;
    default: body = <Gardens t={t} tick={tick} current={status.data?.current} invite={invite} onOpen={(id) => void openGarden(id)} />;
  }

  return <div className="garden" data-theme={theme} lang={language === 'tr-TR' ? 'tr' : 'en'}>
    <header className="garden-top">
      <a href="/" className="garden-wordmark" aria-label="Budlum"><img src="/assets/wordmark.svg" alt="" /></a>
      <div className="garden-place"><span>{title}</span><img src={`${PARTS}parilti.png`} alt="" /></div>
      <ThemeSwitch t={t} theme={theme} setTheme={setTheme} />
    </header>
    {isPaired && <nav className="garden-device" aria-label={t('nav.device')}>
      {DEVICE.map((s) => <button key={s} type="button" className="garden-device-item" aria-current={screen === s ? 'page' : undefined} onClick={() => go(s)}>{t(`nav.${s}` as Key)}</button>)}
    </nav>}
    {isPaired && current && <nav className="garden-rail" aria-label={t('nav.garden')}>
      <div className="garden-rail-icons">
        {RAIL_ICONS.map((r) => <button key={r.screen} type="button" className="garden-rail-icon" aria-current={screen === r.screen ? 'page' : undefined} aria-label={t(`rail.${r.screen}` as Key)} onClick={() => go(r.screen)}>
          <img src={`${PARTS}${screen === r.screen && r.open ? r.open : r.icon}.png`} alt="" />
        </button>)}
      </div>
      <div className="garden-rail-words">
        {RAIL_WORDS.map((s) => <button key={s} type="button" className="garden-rail-word" aria-current={screen === s ? 'page' : undefined} onClick={() => { if (s === 'profile') setProfileOf(null); go(s); }}>{t(`rail.${s}` as Key)}</button>)}
      </div>
    </nav>}
    <main id="main-content" className="garden-body">
      {status.data?.paused && <p className="garden-note" role="status">{t(`state.paused.${status.data.paused}` as Key)}</p>}
      {body}
    </main>
    <DownloadCorner t={t} state={downloadState} release={release} />
    <img className="garden-sparkle" src={`${PARTS}sparkle.png`} alt="" />
    <div className="garden-languages" role="group" aria-label={t('language.label')}>
      {LANGUAGES.map((l) => <button key={l} type="button" className="garden-link" aria-pressed={language === l} onClick={() => setLanguage(l)}>{l === 'en' ? 'EN' : 'TR'}</button>)}
    </div>
  </div>;
}
