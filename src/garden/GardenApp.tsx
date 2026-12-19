import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { pageHref } from '../metadata';
import { LANGUAGES, translate, type Key, type Language } from './l10n';
import { call, events, forget, hello, isOffline, paired, pairingIntent, takePairing } from './local';
import { loadLanguage, loadTheme, saveLanguage, saveTheme } from './preferences';
import { detect, loadRelease, type DownloadState, type Release } from './release';
import { DEVICE, RAIL, THEMES, type Screen, type ScreenState, type Theme } from './screens';
import { ScreenIcon } from './icons';
import {
  testnetState, type Chat, type DataUse, type List, type Member, type Message, type NodeView,
  type Post, type Profile, type Settings, type Status,
} from './types';

type T = (key: Key, values?: Record<string, string | number>) => string;

/** One request's life: what a screen shows while it runs, fails or returns. */
function useCall<R>(method: string | null, params: Record<string, unknown>, empty: (r: R) => boolean, tick: number) {
  const [state, setState] = useState<ScreenState>('loading');
  const [data, setData] = useState<R | null>(null);
  const [message, setMessage] = useState('');
  const [again, setAgain] = useState(0);
  const key = JSON.stringify(params);
  useEffect(() => {
    if (!method) return;
    let live = true;
    setState('loading');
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

/** A screen's frame: its heading in the Budlum face, its lead, and its state. */
function Frame({ t, screen, state, message, retry, emptyKey, children }: {
  t: T; screen: Screen; state: ScreenState; message?: string; retry?: () => void; emptyKey?: Key; children?: ReactNode;
}) {
  return <section className="garden-screen" data-screen={screen} data-state={state} aria-labelledby={`garden-${screen}-heading`}>
    <h1 id={`garden-${screen}-heading`} className="garden-heading">{t(`heading.${screen}` as Key)}</h1>
    {state === 'loading' && <p className="garden-state" role="status"><span className="garden-spinner" aria-hidden="true" />{t('state.loading')}</p>}
    {state === 'empty' && <p className="garden-state garden-state--empty">{t(emptyKey ?? 'state.empty.default')}</p>}
    {state === 'error' && <div className="garden-state garden-state--error" role="alert">
      <h2 className="garden-subheading">{t('state.error')}</h2>
      {message && <p>{message}</p>}
      {retry && <button type="button" className="garden-button" onClick={retry}>{t('state.retry')}</button>}
    </div>}
    {state === 'offline' && <div className="garden-state garden-state--offline" role="alert">
      <h2 className="garden-subheading">{t('state.offline')}</h2>
      <p>{t('state.offlineNote')}</p>
      {retry && <button type="button" className="garden-button" onClick={retry}>{t('state.retry')}</button>}
    </div>}
    {(state === 'ready' || state === 'empty') && children}
  </section>;
}

function Lead({ text }: { text: string }) { return <p className="garden-lead">{text}</p>; }

function PostCard({ t, post, actions }: { t: T; post: Post; actions?: ReactNode }) {
  return <article className="garden-card garden-post" data-availability={post.availability}>
    <header className="garden-post-head">
      <span className="garden-avatar" aria-hidden="true">{(post.author_name ?? post.author).slice(0, 1)}</span>
      <span>{t('feed.by', { name: post.author_name ?? short(post.author) })}</span>
      <time dateTime={new Date(post.time * 1000).toISOString()}>{new Date(post.time * 1000).toLocaleString()}</time>
    </header>
    {post.availability === 'readable' && post.text && <p className="garden-post-text">{post.text}</p>}
    {post.availability === 'readable' && post.file && <p className="garden-file">{post.file.name} · {bytes(post.file.size)}</p>}
    {post.availability !== 'readable' && <p className="garden-availability">{t(post.availability === 'lost' ? 'data.lost' : 'data.unreachable')}</p>}
    {actions && <footer className="garden-post-actions">{actions}</footer>}
  </article>;
}

const short = (address: string) => address.length > 14 ? `${address.slice(0, 8)}…${address.slice(-4)}` : address;
function bytes(value: number) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let n = value; let unit = 0;
  while (n >= 1024 && unit < units.length - 1) { n /= 1024; unit++; }
  return `${n.toFixed(unit ? 1 : 0)} ${units[unit]}`;
}

function TestnetScreen({ t, status, refresh }: { t: T; status: Status; refresh: () => void }) {
  const state = testnetState(status.testnet.state);
  const [busy, setBusy] = useState(false);
  const act = async (method: string) => { setBusy(true); try { await call(method); } finally { setBusy(false); refresh(); } };
  return <Frame t={t} screen="testnet" state="ready">
    <Lead text={t('testnet.lead')} />
    <p className="garden-badge" data-testnet={state}>{t(`testnet.state.${state}` as Key)}</p>
    {state === 'waiting_faucet' && status.testnet.retry_at && <p className="garden-note">{t('testnet.retryAt', { time: new Date(status.testnet.retry_at * 1000).toLocaleTimeString() })}</p>}
    {state !== 'exited' && state !== 'exiting' && state !== 'not_open' && <>
      <button type="button" className="garden-button garden-button--quiet" disabled={busy} onClick={() => act('testnet.exit')}>{t('testnet.exit')}</button>
      <p className="garden-note">{t('testnet.exitNote')}</p>
    </>}
    {state === 'exited' && <button type="button" className="garden-button" disabled={busy} onClick={() => act('testnet.rejoin')}>{t('testnet.rejoin')}</button>}
  </Frame>;
}

function GardensScreen({ t, status, open, refresh }: { t: T; status: Status; open: (chain: string) => void; refresh: () => void }) {
  const [name, setName] = useState('');
  const [record, setRecord] = useState('');
  const [error, setError] = useState('');
  const submit = (method: string, params: Record<string, unknown>) => async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try { const result = await call<{ chain_id: string }>(method, params); refresh(); open(result.chain_id); }
    catch (cause) { setError(cause instanceof Error ? cause.message : ''); }
  };
  return <Frame t={t} screen="gardens" state={status.gardens.length ? 'ready' : 'empty'} emptyKey="state.empty.gardens">
    <Lead text={t('gardens.lead')} />
    <ul className="garden-list">
      {status.gardens.map((garden) => <li key={garden.chain_id} className="garden-card garden-row">
        <span className="garden-row-title">{garden.name}</span>
        <span className="garden-muted">{t('gardens.members', { count: garden.members })}</span>
        <button type="button" className="garden-button" onClick={() => open(garden.chain_id)}>{t('gardens.open')}</button>
      </li>)}
    </ul>
    <form className="garden-form" onSubmit={submit('garden.found', { name })}>
      <label>{t('gardens.name')}<input value={name} maxLength={64} required onChange={(e) => setName(e.target.value)} /></label>
      <button type="submit" className="garden-button">{t('gardens.found')}</button>
    </form>
    <form className="garden-form" onSubmit={submit('garden.join', { record: record.trim() })}>
      <label>{t('gardens.invite')}<textarea value={record} maxLength={4096} required rows={3} onChange={(e) => setRecord(e.target.value)} /></label>
      <button type="submit" className="garden-button">{t('gardens.join')}</button>
    </form>
    {error && <p className="garden-error" role="alert">{error}</p>}
  </Frame>;
}

function WalletScreen({ t, tick }: { t: T; tick: number }) {
  const wallet = useCall<{ address: string }>('wallet', {}, () => false, tick);
  const [words, setWords] = useState<string[] | null>(null);
  useEffect(() => () => setWords(null), []);
  return <Frame t={t} screen="wallet" {...wallet}>
    <Lead text={t('wallet.lead')} />
    <dl className="garden-facts"><dt>{t('wallet.address')}</dt><dd className="garden-mono">{wallet.data?.address}</dd></dl>
    {!words && <button type="button" className="garden-button garden-button--quiet" onClick={async () => setWords((await call<{ words: string[] }>('wallet.words')).words)}>{t('wallet.words')}</button>}
    {words && <>
      <ol className="garden-words">{words.map((word, index) => <li key={index}>{word}</li>)}</ol>
      <p className="garden-note">{t('wallet.wordsNote')}</p>
      <button type="button" className="garden-button" onClick={() => setWords(null)}>{t('wallet.hide')}</button>
    </>}
  </Frame>;
}

function NodeScreen({ t, tick }: { t: T; tick: number }) {
  const node = useCall<NodeView>('node', {}, () => false, tick);
  return <Frame t={t} screen="node" {...node}>
    <Lead text={t('node.lead')} />
    {node.data && <dl className="garden-facts">
      <dt>{t('node.chain')}</dt><dd className="garden-mono">{node.data.chain}</dd>
      <dt>{t('node.height')}</dt><dd>{node.data.height}</dd>
      <dt>{t('node.peers')}</dt><dd>{node.data.peers}</dd>
      <dt>{t('node.relay')}</dt><dd>{t(node.data.relay ? 'node.relay.on' : 'node.relay.off')}</dd>
    </dl>}
  </Frame>;
}

function SettingsScreen({ t, theme, setTheme, language, setLanguage, tick }: {
  t: T; theme: Theme; setTheme: (theme: Theme) => void; language: Language; setLanguage: (language: Language) => void; tick: number;
}) {
  const settings = useCall<Settings>('settings', {}, () => false, tick);
  const [draft, setDraft] = useState<Settings | null>(null);
  useEffect(() => { if (settings.data) setDraft(settings.data); }, [settings.data]);
  return <section className="garden-screen" data-screen="settings" data-state={settings.state} aria-labelledby="garden-settings-heading">
    <h1 id="garden-settings-heading" className="garden-heading">{t('heading.settings')}</h1>
    <Lead text={t('settings.lead')} />
    <fieldset className="garden-choice"><legend>{t('settings.theme')}</legend>
      {THEMES.map((value) => <label key={value}><input type="radio" name="theme" checked={theme === value} onChange={() => setTheme(value)} />{t(`settings.theme.${value}` as Key)}</label>)}
    </fieldset>
    <fieldset className="garden-choice"><legend>{t('settings.language')}</legend>
      {LANGUAGES.map((value) => <label key={value}><input type="radio" name="language" checked={language === value} onChange={() => setLanguage(value)} />{value === 'en' ? 'English' : 'Türkçe'}</label>)}
    </fieldset>
    {draft && <form className="garden-form" onSubmit={async (event) => { event.preventDefault(); await call('settings.set', draft); settings.retry(); }}>
      <label className="garden-check"><input type="checkbox" checked={draft.start_on_boot} onChange={(e) => setDraft({ ...draft, start_on_boot: e.target.checked })} />{t('settings.boot')}</label>
      <label className="garden-check"><input type="checkbox" checked={draft.testnet} onChange={(e) => setDraft({ ...draft, testnet: e.target.checked })} />{t('settings.testnet')}</label>
      <button type="submit" className="garden-button">{t('settings.save')}</button>
    </form>}
  </section>;
}

function FeedScreen({ t, chain, tick, lists }: { t: T; chain: string; tick: number; lists: List[] }) {
  const feed = useCall<Post[]>('feed', { chain_id: chain }, (posts) => posts.length === 0, tick);
  const pin = (post: string) => call('pin', { chain_id: chain, post }).then(feed.retry);
  const add = (folder: string, post: string) => call('list.add', { chain_id: chain, folder, post }).then(feed.retry);
  return <Frame t={t} screen="feed" emptyKey="state.empty.feed" {...feed}>
    <Lead text={t('feed.lead')} />
    {feed.data?.map((post) => <PostCard key={post.id} t={t} post={post} actions={<>
      <button type="button" className="garden-button garden-button--quiet" onClick={() => pin(post.id)}>{t('pinned.pin')}</button>
      {lists.length > 0 && <label className="garden-inline">{t('lists.add')}
        <select defaultValue="" onChange={(e) => { if (e.target.value) add(e.target.value, post.id); }}>
          <option value="" disabled> </option>
          {lists.map((list) => <option key={list.folder} value={list.folder}>{list.name}</option>)}
        </select>
      </label>}
    </>} />)}
  </Frame>;
}

function ShareScreen({ t, chain, done }: { t: T; chain: string; done: () => void }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<ScreenState>('ready');
  const [message, setMessage] = useState('');
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setState('loading');
    try {
      // The file goes straight to the phone; nothing of it stays in the page.
      const content = file ? Array.from(new Uint8Array(await file.arrayBuffer())) : undefined;
      await call('post', { chain_id: chain, text, file: file && content ? { name: file.name, bytes: content } : undefined });
      setText(''); setFile(null); setState('ready'); done();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : ''); setState(isOffline(cause) ? 'offline' : 'error'); }
  };
  return <Frame t={t} screen="share" state={state === 'loading' ? 'ready' : state} message={message} retry={() => setState('ready')}>
    <Lead text={t('share.lead')} />
    <form className="garden-form" onSubmit={submit} aria-busy={state === 'loading'}>
      <label>{t('share.text')}<textarea value={text} rows={5} maxLength={4000} onChange={(e) => setText(e.target.value)} /></label>
      <label className="garden-file-input">{t('share.file')}<input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
      <button type="submit" className="garden-button" disabled={state === 'loading' || (!text.trim() && !file)}>{t('share.send')}</button>
    </form>
  </Frame>;
}

function ChatsScreen({ t, chain, tick, members }: { t: T; chain: string; tick: number; members: Member[] }) {
  const chats = useCall<Chat[]>('chats', { chain_id: chain }, (list) => list.length === 0, tick);
  const [open, setOpen] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [peer, setPeer] = useState('');
  useEffect(() => {
    if (!open) return;
    let live = true;
    call<Message[]>('chat.next', { chain_id: chain, session: open.session }).then((list) => { if (live) setMessages(list); }, () => {});
    return () => { live = false; };
  }, [open, chain, tick]);
  return <Frame t={t} screen="chats" emptyKey="state.empty.chats" {...chats}>
    <Lead text={t('chats.lead')} />
    <ul className="garden-list">
      {chats.data?.map((chat) => <li key={chat.session}>
        <button type="button" className="garden-card garden-row" aria-pressed={open?.session === chat.session} onClick={() => setOpen(chat)}>
          <span className="garden-avatar" aria-hidden="true">{(chat.names[0] ?? chat.with[0] ?? '?').slice(0, 1)}</span>
          <span className="garden-row-title">{chat.names.join(', ') || chat.with.map(short).join(', ')}</span>
          {chat.waiting && <span className="garden-muted">{t('chats.waiting', { name: chat.names[0] ?? short(chat.with[0] ?? '') })}</span>}
        </button>
      </li>)}
    </ul>
    <form className="garden-form garden-form--row" onSubmit={async (event) => {
      event.preventDefault();
      const chat = await call<Chat>('chat.open', { chain_id: chain, with: [peer] });
      setOpen(chat); chats.retry();
    }}>
      <label>{t('chats.with')}<select value={peer} required onChange={(e) => setPeer(e.target.value)}>
        <option value="" disabled> </option>
        {members.filter((m) => !m.you && !m.blocked).map((m) => <option key={m.address} value={m.address}>{m.name ?? short(m.address)}</option>)}
      </select></label>
      <button type="submit" className="garden-button">{t('chats.open')}</button>
    </form>
    {open && <div className="garden-thread" aria-live="polite">
      {messages.map((m) => <p key={`${m.from}-${m.seq}`} className={`garden-bubble${m.mine ? ' garden-bubble--mine' : ''}`}>{m.text}</p>)}
      <form className="garden-form garden-form--row" onSubmit={async (event) => {
        event.preventDefault(); if (!draft.trim()) return;
        await call('chat.send', { chain_id: chain, session: open.session, text: draft });
        setDraft('');
        setMessages(await call<Message[]>('chat.next', { chain_id: chain, session: open.session }));
      }}>
        <label className="garden-grow">{t('chats.message')}<input value={draft} maxLength={4000} onChange={(e) => setDraft(e.target.value)} /></label>
        <button type="submit" className="garden-button">{t('chats.send')}</button>
      </form>
    </div>}
  </Frame>;
}

function MembersScreen({ t, chain, tick, leave }: { t: T; chain: string; tick: number; leave: () => void }) {
  const members = useCall<Member[]>('garden.members', { chain_id: chain }, (list) => list.length <= 1, tick);
  const [uses, setUses] = useState(1);
  const [hours, setHours] = useState(24);
  const [record, setRecord] = useState('');
  return <Frame t={t} screen="members" emptyKey="state.empty.members" {...members}>
    <Lead text={t('members.lead')} />
    <ul className="garden-list">
      {members.data?.map((member) => <li key={member.address} className="garden-card garden-row">
        <span className="garden-avatar" aria-hidden="true">{(member.name ?? member.address).slice(0, 1)}</span>
        <span className="garden-row-title">{member.name ?? short(member.address)}{member.you ? ` (${t('members.you')})` : ''}</span>
        {!member.you && <button type="button" className="garden-button garden-button--quiet" onClick={() => call(member.blocked ? 'unblock' : 'block', { address: member.address }).then(members.retry)}>{t(member.blocked ? 'members.unblock' : 'members.block')}</button>}
      </li>)}
    </ul>
    <p className="garden-note">{t('members.blockNote')}</p>
    <form className="garden-form garden-form--row" onSubmit={async (event) => {
      event.preventDefault();
      setRecord((await call<{ record: string }>('garden.invite', { chain_id: chain, uses, hours })).record);
    }}>
      <label>{t('members.uses')}<input type="number" min={1} max={64} value={uses} onChange={(e) => setUses(Number(e.target.value))} /></label>
      <label>{t('members.hours')}<input type="number" min={1} max={720} value={hours} onChange={(e) => setHours(Number(e.target.value))} /></label>
      <button type="submit" className="garden-button">{t('members.invite')}</button>
    </form>
    {record && <div className="garden-card garden-invite">
      <code className="garden-mono">{record}</code>
      <button type="button" className="garden-button" onClick={() => navigator.clipboard?.writeText(record)}>{t('members.copy')}</button>
    </div>}
    <button type="button" className="garden-button garden-button--quiet" onClick={async () => { await call('garden.leave', { chain_id: chain }); leave(); }}>{t('members.leave')}</button>
    <p className="garden-note">{t('members.leaveNote')}</p>
  </Frame>;
}

function SearchScreen({ t, chain }: { t: T; chain: string }) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<ScreenState>('ready');
  const [found, setFound] = useState<Post[]>([]);
  const [message, setMessage] = useState('');
  return <Frame t={t} screen="search" state={state} message={message} retry={() => setState('ready')} emptyKey="state.empty.search">
    <Lead text={t('search.lead')} />
    <form role="search" className="garden-form garden-form--row" onSubmit={async (event) => {
      event.preventDefault(); setState('loading');
      try { const result = await call<Post[]>('search', { chain_id: chain, query }); setFound(result); setState(result.length ? 'ready' : 'empty'); }
      catch (cause) { setMessage(cause instanceof Error ? cause.message : ''); setState(isOffline(cause) ? 'offline' : 'error'); }
    }}>
      <label className="garden-grow">{t('search.query')}<input type="search" value={query} maxLength={200} onChange={(e) => setQuery(e.target.value)} /></label>
      <button type="submit" className="garden-button garden-icon-button" aria-label={t('heading.search')}><ScreenIcon screen="search" /></button>
    </form>
    {found.map((post) => <PostCard key={post.id} t={t} post={post} />)}
  </Frame>;
}

function ListsScreen({ t, chain, lists, refresh }: { t: T; chain: string; lists: { state: ScreenState; data: List[] | null; message: string; retry: () => void }; refresh: () => void }) {
  const [name, setName] = useState('');
  return <Frame t={t} screen="lists" emptyKey="state.empty.lists" {...lists}>
    <Lead text={t('lists.lead')} />
    {lists.data?.map((list) => <section key={list.folder} className="garden-card">
      <h2 className="garden-subheading">{list.name}</h2>
      <ul className="garden-plain">{list.posts.map((post) => <li key={post}>
        <span className="garden-mono">{short(post)}</span>
        <button type="button" className="garden-button garden-button--quiet" onClick={() => call('list.remove', { chain_id: chain, folder: list.folder, post }).then(refresh)}>{t('lists.remove')}</button>
      </li>)}</ul>
    </section>)}
    <form className="garden-form garden-form--row" onSubmit={async (event) => { event.preventDefault(); await call('list.create', { chain_id: chain, name }); setName(''); refresh(); }}>
      <label className="garden-grow">{t('lists.name')}<input value={name} maxLength={64} required onChange={(e) => setName(e.target.value)} /></label>
      <button type="submit" className="garden-button">{t('lists.create')}</button>
    </form>
  </Frame>;
}

function PinnedScreen({ t, chain, tick }: { t: T; chain: string; tick: number }) {
  const pinned = useCall<Post[]>('pinned', { chain_id: chain }, (posts) => posts.length === 0, tick);
  return <Frame t={t} screen="pinned" emptyKey="state.empty.pinned" {...pinned}>
    <Lead text={t('pinned.lead')} />
    {pinned.data?.map((post) => <PostCard key={post.id} t={t} post={post} actions={
      <button type="button" className="garden-button garden-button--quiet" onClick={() => call('unpin', { chain_id: chain, post: post.id }).then(pinned.retry)}>{t('pinned.unpin')}</button>
    } />)}
  </Frame>;
}

function ProfileScreen({ t, chain, tick }: { t: T; chain: string; tick: number }) {
  const profile = useCall<Profile>('profile', { chain_id: chain }, () => false, tick);
  return <Frame t={t} screen="profile" {...profile}>
    <Lead text={t('profile.lead')} />
    {profile.data && <>
      <dl className="garden-facts">
        <dt>{t('profile.name')}</dt><dd>{profile.data.name ?? t('profile.noName')}</dd>
        <dt>{t('wallet.address')}</dt><dd className="garden-mono">{profile.data.address}</dd>
      </dl>
      <h2 className="garden-subheading">{t('profile.posts')}</h2>
      {profile.data.posts.map((post) => <PostCard key={post.id} t={t} post={post} />)}
    </>}
  </Frame>;
}

function DataScreen({ t, chain, tick }: { t: T; chain: string; tick: number }) {
  const data = useCall<DataUse>('data', { chain_id: chain }, () => false, tick);
  const [quota, setQuota] = useState(0);
  useEffect(() => { if (data.data) setQuota(Math.round(data.data.quota_bytes / (1 << 20))); }, [data.data]);
  return <Frame t={t} screen="data" {...data}>
    <Lead text={t('data.lead')} />
    {data.data && <>
      <dl className="garden-facts">
        <dt>{t('data.used')}</dt><dd>{bytes(data.data.used_bytes)}</dd>
        <dt>{t('data.readable')}</dt><dd>{data.data.readable}</dd>
        <dt>{t('data.unreachable')}</dt><dd>{data.data.unreachable}</dd>
        <dt>{t('data.lost')}</dt><dd>{data.data.lost}</dd>
      </dl>
      <form className="garden-form garden-form--row" onSubmit={async (event) => { event.preventDefault(); await call('data.quota', { bytes: quota * (1 << 20) }); data.retry(); }}>
        <label>{t('data.quota')} (MB)<input type="number" min={0} max={1 << 20} value={quota} onChange={(e) => setQuota(Number(e.target.value))} /></label>
        <button type="submit" className="garden-button">{t('settings.save')}</button>
      </form>
      <p className="garden-note">{t('data.policy')}</p>
    </>}
  </Frame>;
}

/** The fixed button in a bottom corner: download, not yet published, installed or update. */
export function DownloadButton({ t, state, release }: { t: T; state: DownloadState; release: Release }) {
  const label = t(`download.${state === 'unpublished' ? 'unpublished' : state}` as Key);
  if (state === 'download' || state === 'update') {
    return <a className="garden-download" data-download={state} href={pageHref('garden/budlum-garden.apk')} download="budlum-garden.apk"
      type="application/vnd.android.package-archive" data-sha256={release.sha256}>{label}</a>;
  }
  return <span className="garden-download" data-download={state} aria-disabled="true">{label}</span>;
}

function EntryScreen({ t }: { t: T }) {
  return <section className="garden-screen" data-screen="entry" data-state="ready" aria-labelledby="garden-entry-heading">
    <h1 id="garden-entry-heading" className="garden-heading garden-heading--hero">{t('heading.entry')}</h1>
    <Lead text={t('entry.lead')} />
    <ol className="garden-steps">
      <li>{t('entry.step1')}</li><li>{t('entry.step2')}</li><li>{t('entry.step3')}</li>
    </ol>
    <a className="garden-button garden-button--primary" href={pairingIntent()}>{t('entry.connect')}</a>
    <p className="garden-note">{t('entry.storesNothing')}</p>
  </section>;
}

function ConnectionScreen({ t, state, onForget }: { t: T; state: ScreenState; onForget: () => void }) {
  const android = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  return <Frame t={t} screen="connection" state={state === 'ready' ? 'ready' : state} retry={() => location.reload()}>
    <Lead text={t('connection.lead')} />
    {!android && <p className="garden-note">{t('connection.desktop')}</p>}
    <p className="garden-badge">{t(paired() ? 'connection.paired' : 'connection.waiting')}</p>
    {paired() ? <button type="button" className="garden-button garden-button--quiet" onClick={onForget}>{t('connection.forget')}</button>
      : <a className="garden-button" href={pairingIntent()}>{t('connection.open')}</a>}
  </Frame>;
}

export function GardenApp() {
  const [theme, setThemeState] = useState<Theme>('dark');
  const [language, setLanguageState] = useState<Language>('en');
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [statusState, setStatusState] = useState<ScreenState>('loading');
  const [screen, setScreen] = useState<Screen>('entry');
  const [chain, setChain] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [release, setRelease] = useState<Release>({ published: false });
  const [download, setDownload] = useState<DownloadState>('unpublished');
  const main = useRef<HTMLElement>(null);
  const t: T = useCallback((key, values) => translate(language, key, values), [language]);

  useEffect(() => {
    setThemeState(loadTheme()); setLanguageState(loadLanguage());
    if (takePairing(window.location, window.history)) { setConnected(true); setScreen('connection'); }
    void loadRelease(pageHref()).then(async (value) => { setRelease(value); setDownload(await detect(value)); });
  }, []);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    if (!connected) return;
    let live = true;
    call<Status>('status').then((value) => {
      if (!live) return;
      setStatus(value); setStatusState('ready');
      setChain((current) => current ?? value.current ?? value.gardens[0]?.chain_id ?? null);
      setScreen((current) => current === 'connection' ? (value.gardens.length ? 'feed' : 'gardens') : current);
    }, (error: unknown) => { if (live) setStatusState(isOffline(error) ? 'offline' : 'error'); });
    return () => { live = false; };
  }, [connected, tick]);
  useEffect(() => connected ? events(() => refresh()) : undefined, [connected, refresh]);
  useEffect(() => { document.documentElement.lang = language === 'tr-TR' ? 'tr' : 'en'; }, [language]);

  const setTheme = (value: Theme) => { setThemeState(value); saveTheme(value); };
  const setLanguage = (value: Language) => { setLanguageState(value); saveLanguage(value); };
  const go = (next: Screen) => { setScreen(next); requestAnimationFrame(() => main.current?.focus()); };
  const disconnect = () => { forget(); setConnected(false); setStatus(null); setScreen('entry'); };

  const gardenScreens = new Set<Screen>(RAIL);
  const members = useCallMembers(connected && chain ? chain : null, tick);
  const lists = useCall<List[]>(connected && chain && (screen === 'lists' || screen === 'feed') ? 'lists' : null, { chain_id: chain }, (l) => l.length === 0, tick);

  let body: ReactNode;
  if (!connected) body = <EntryScreen t={t} />;
  else if (screen === 'connection' || !status) body = <ConnectionScreen t={t} state={status ? 'ready' : statusState} onForget={disconnect} />;
  else if (gardenScreens.has(screen) && !chain) body = <GardensScreen t={t} status={status} open={(c) => { setChain(c); go('feed'); }} refresh={refresh} />;
  else switch (screen) {
    case 'gardens': body = <GardensScreen t={t} status={status} open={(c) => { setChain(c); go('feed'); }} refresh={refresh} />; break;
    case 'wallet': body = <WalletScreen t={t} tick={tick} />; break;
    case 'testnet': body = <TestnetScreen t={t} status={status} refresh={refresh} />; break;
    case 'node': body = <NodeScreen t={t} tick={tick} />; break;
    case 'settings': body = <SettingsScreen t={t} theme={theme} setTheme={setTheme} language={language} setLanguage={setLanguage} tick={tick} />; break;
    case 'feed': body = <FeedScreen t={t} chain={chain ?? ''} tick={tick} lists={lists.data ?? []} />; break;
    case 'share': body = <ShareScreen t={t} chain={chain ?? ''} done={() => { refresh(); go('feed'); }} />; break;
    case 'chats': body = <ChatsScreen t={t} chain={chain ?? ''} tick={tick} members={members} />; break;
    case 'members': body = <MembersScreen t={t} chain={chain ?? ''} tick={tick} leave={() => { setChain(null); refresh(); go('gardens'); }} />; break;
    case 'search': body = <SearchScreen t={t} chain={chain ?? ''} />; break;
    case 'lists': body = <ListsScreen t={t} chain={chain ?? ''} lists={lists} refresh={lists.retry} />; break;
    case 'pinned': body = <PinnedScreen t={t} chain={chain ?? ''} tick={tick} />; break;
    case 'profile': body = <ProfileScreen t={t} chain={chain ?? ''} tick={tick} />; break;
    case 'data': body = <DataScreen t={t} chain={chain ?? ''} tick={tick} />; break;
    default: body = <EntryScreen t={t} />;
  }

  const current = status?.gardens.find((g) => g.chain_id === chain);
  return <div className="garden" data-theme={theme}>
    <a href="#garden-main" className="skip-link">{t('skip')}</a>
    <header className="garden-bar">
      <a className="garden-wordmark" href={pageHref()} aria-label="Budlum">budlum</a>
      {current && <span className="garden-current">{current.name}</span>}
      {connected && status && <nav className="garden-device" aria-label={t('heading.settings')}>
        {DEVICE.map((item) => <button key={item} type="button" className="garden-icon-button" aria-label={t(`heading.${item}` as Key)}
          aria-current={screen === item ? 'page' : undefined} onClick={() => go(item)}><ScreenIcon screen={item} /></button>)}
      </nav>}
      <div className="garden-theme" role="group" aria-label={t('settings.theme')}>
        {THEMES.map((value) => <button key={value} type="button" className={`garden-swatch garden-swatch--${value}`} aria-pressed={theme === value}
          aria-label={t(`settings.theme.${value}` as Key)} onClick={() => setTheme(value)} />)}
      </div>
    </header>
    {connected && status && chain && <nav className="garden-rail" aria-label={t('rail.label')}>
      {RAIL.map((item) => <button key={item} type="button" className="garden-rail-item" aria-label={t(`heading.${item}` as Key)}
        aria-current={screen === item ? 'page' : undefined} onClick={() => go(item)}><ScreenIcon screen={item} /></button>)}
    </nav>}
    <main id="garden-main" ref={main} tabIndex={-1} className="garden-main">{body}</main>
    <DownloadButton t={t} state={download} release={release} />
  </div>;
}

/** The members of the open garden, for the chat picker. */
function useCallMembers(chain: string | null, tick: number): Member[] {
  const [list, setList] = useState<Member[]>([]);
  useEffect(() => {
    if (!chain) { setList([]); return; }
    let live = true;
    call<Member[]>('garden.members', { chain_id: chain }).then((value) => { if (live) setList(value); }, () => {});
    return () => { live = false; };
  }, [chain, tick]);
  return list;
}

/** Whether the app answers on this device, before any pairing. */
export const appAnswers = () => hello(AbortSignal.timeout(1500)).then(Boolean);
