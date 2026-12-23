/** What the garden shares: the garden itself on top, then its posts, newest first. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { call, LocalError } from './local';
import { Avatar, called, Empty, go, objectOf, Reason, Sheet, Shown, Trouble, Up, useDoing, Waiting } from './bits';
import { Drawing } from './Drawing';
import { Icon } from './Icon';
import { plant, MAX_BYTES, type Seed } from './media';
import { use, useSession } from './session';
import type { GrowingList, List, Member, Pending, Post, Posts } from './types';
import { moment, useReason, useWords } from './words';

/** The garden as it is now: a flower for each member, open while their phone is here. */
export function Island({ small = false }: { small?: boolean }) {
  const { t } = useWords(); const { status, live } = useSession();
  const { data } = use<{ members: Member[] }>('members', {}, (event) => event.type === 'members' || event.type === 'posts');
  const garden = status?.gardens.find((one) => one.chain_id === status.current);
  const members = data?.members ?? []; const here = members.filter((member) => member.here).length;
  return <header className={`island${small ? ' is-small' : ''}`}>
    <a href="#/members" aria-label={t('island.members', { count: members.length })}><Drawing flowers={members.slice(0, 16).map((member) => ({ open: member.here && live, bud: true, label: called(member) }))} /></a>
    <h1>{garden?.name ?? 'Garden'}</h1>
    <p>{status?.paused ? t('island.paused') : !live ? t('island.away') : members.length < 2 ? t('island.alone') : here === members.length ? t('island.all') : t('island.here', { here, away: members.length - here })}</p>
    {!small && live && <a className="button" href="#/invite">{t('invite')}</a>}
  </header>;
}

export function Feed() {
  const { t } = useWords();
  return <div className="column"><Island /><Composer /><Stream method="feed" empty={<Empty text={t('feed.empty')} />} /></div>;
}

/** Posts of one question to the app, older ones as they are wanted. */
export function Stream({ method, params = {}, empty, head }: { method: string; params?: Record<string, unknown>; empty: React.ReactNode; head?: (answer: Posts) => React.ReactNode }) {
  const { t } = useWords();
  const { data, error, loading, again } = use<Posts>(method, params, (event) => event.type === 'posts' || event.type === 'lists' || (event.type === 'members' && method !== 'feed'));
  const [older, setOlder] = useState<Post[]>([]); const [more, setMore] = useState<boolean | null>(null);
  const end = useRef<HTMLDivElement>(null); const busy = useRef(false);
  const key = JSON.stringify(params);
  useEffect(() => { setOlder([]); setMore(null); }, [method, key]);
  const first = data?.posts ?? []; const known = new Set(first.map((post) => post.id));
  const posts = [...first, ...older.filter((post) => !known.has(post.id))];
  const last = posts.at(-1)?.id; const left = more ?? data?.more ?? false;
  const fetchOlder = useCallback(async () => {
    if (busy.current || last === undefined) return;
    busy.current = true;
    try { const answer = await call<Posts>(method, { ...JSON.parse(key) as object, after: last }); setOlder((before) => [...before, ...answer.posts]); setMore(answer.more); } catch { /* Asked again on the next scroll. */ } finally { busy.current = false; }
  }, [method, key, last]);
  useEffect(() => {
    if (!left || !end.current) return;
    const watcher = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) void fetchOlder(); }, { rootMargin: '600px' });
    watcher.observe(end.current); return () => watcher.disconnect();
  }, [left, fetchOlder]);
  if (!data) return error ? <Trouble code={error} onAgain={() => void again()} /> : loading ? <Waiting label={t('feed.reading')} /> : null;
  const pending = data.pending ?? [];
  return <>
    {head?.(data)}
    {posts.length + pending.length === 0 ? empty : <ol className="posts">
      {pending.map((one) => <li key={one.pending}><Growing post={one} /></li>)}
      {posts.map((post) => <li key={post.id}><Card post={post} /></li>)}
    </ol>}
    {data.unread > 0 && <p className="quiet">{t('feed.unread', { count: data.unread })}</p>}
    <div ref={end} />
  </>;
}

function Text({ text }: { text: string }) {
  const { t } = useWords(); const [whole, setWhole] = useState(false);
  const long = text.length > 640;
  return <div className="card-text"><p>{long && !whole ? `${text.slice(0, 560).trimEnd()}\u2026` : text}</p>{long && !whole && <button type="button" className="link" onClick={() => setWhole(true)}>{t('post.whole')}</button>}</div>;
}

/** A post: the words and pictures in the card, its author at the foot, the sparkle on the seam. */
export function Card({ post }: { post: Post }) {
  const { t, language } = useWords(); const [open, setOpen] = useState(false); const [large, setLarge] = useState<number | null>(null);
  const pictures = post.media.filter((media) => /^(?:image|video)\//.test(media.type)); const files = post.media.filter((media) => !pictures.includes(media));
  return <article className="post" aria-label={t('post.by', { name: called(post.author) })}>
    <div className={`card${pictures.length ? ' has-pictures' : ''}`}>
      {pictures.length > 0 && <div className={`pictures is-${Math.min(pictures.length, 4)}`}>{pictures.map((media, i) => <Shown key={media.object} media={media} path={objectOf(media)} onOpen={() => setLarge(i)} />)}</div>}
      {post.text && <Text text={post.text} />}
      {files.map((media) => <Shown key={media.object} media={media} path={objectOf(media)} />)}
      <a className="card-author" href={`#/profile/${post.author.address}`}>{called(post.author)}</a>
    </div>
    <footer><time dateTime={new Date(post.at).toISOString()}>{moment(post.at, language)}</time>
      <button type="button" className="seam" aria-label={t('post.more')} aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="feed" /></button>
      {post.lists.length > 0 && <span>{t('post.inLists', { count: post.lists.length })}</span>}</footer>
    {open && <Actions post={post} onClose={() => setOpen(false)} />}
    {large !== null && <Sheet wide title={called(post.author)} onClose={() => setLarge(null)}><Shown media={pictures[large]} path={objectOf(pictures[large])} />
      {pictures.length > 1 && <nav className="sheet-steps"><button type="button" className="button" disabled={large === 0} onClick={() => setLarge(large - 1)}>{t('before')}</button><button type="button" className="button" disabled={large === pictures.length - 1} onClick={() => setLarge(large + 1)}>{t('next')}</button></nav>}</Sheet>}
  </article>;
}

/** What can be done with a post, and who keeps it. */
function Actions({ post, onClose }: { post: Post; onClose: () => void }) {
  const { t } = useWords(); const { doing, error, run } = useDoing();
  const kept = use<{ have: number; of: number }>('post.holders', { object: post.object });
  const lists = use<{ lists: List[] }>('lists', {}, (event) => event.type === 'lists');
  const [name, setName] = useState(''); const [sure, setSure] = useState(false);
  return <Sheet title={t('post.title')} onClose={onClose}>
    <p className="kept">{kept.data ? kept.data.of > 1 ? t('post.kept', { have: kept.data.have, of: kept.data.of }) : t('post.keptAlone') : t('post.keptAsking')}</p>
    <section><h3>{t('lists')}</h3>
      {lists.data?.lists.map((list) => { const inside = list.posts.includes(post.id);
        return <label className="row" key={list.id}><span>{list.name}</span><input type="checkbox" checked={inside} disabled={doing} onChange={() => void run(async () => { await call(inside ? 'list.remove' : 'list.add', { post: post.id, list: list.id }); await lists.again(); })} /></label>; })}
      <form className="line" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void run(async () => { await call('list.create', { name: name.trim() }); setName(''); }); }}>
        <input value={name} maxLength={48} onChange={(event) => setName(event.target.value)} placeholder={t('lists.new')} aria-label={t('lists.new')} /><button className="button" disabled={doing || !name.trim()}>{t('lists.make')}</button></form>
    </section>
    {post.mine && <section>{sure ? <><p>{t('post.removeSure')}</p><button type="button" className="button is-danger" disabled={doing} onClick={() => void run(async () => { await call('post.remove', { id: post.id }); onClose(); })}>{t(doing ? 'working' : 'post.remove')}</button></> : <button type="button" className="link is-danger" onClick={() => setSure(true)}>{t('post.remove')}</button>}</section>}
    <Reason code={error} />
  </Sheet>;
}

/** A post on its way into the garden: a flower opens as its steps are done. */
function Growing({ post }: { post: Pending }) {
  const { t } = useWords(); const reason = useReason(); const { run, doing } = useDoing(); const garden = useSession().status?.garden;
  // The members keep a post together: with none of them here it waits on this phone.
  const alone = garden != null && garden.members > 1 && garden.here === 0;
  const part = Math.min(1, (post.step + 0.4) / post.steps);
  return <article className={`post is-growing${post.failed ? ' has-failed' : ''}`} aria-label={t('post.growing')}>
    <div className="card">{post.text && <Text text={post.text} />}{post.media.length > 0 && <p className="quiet">{t('post.files', { count: post.media.length })}</p>}<span className="card-author">{called(post.author)}</span></div>
    <footer><span role="status">{post.failed ? reason(post.failed) : t(alone ? 'post.waiting' : 'post.growing')}</span>
      {post.failed || alone ? <span className="line">{post.failed && <button type="button" className="link" disabled={doing} onClick={() => void run(() => call('post.again', { pending: post.pending }))}>{t('again')}</button>}<button type="button" className="link is-danger" disabled={doing} onClick={() => void run(() => call('post.drop', { pending: post.pending }))}>{t('post.drop')}</button></span>
        : <span className="progress"><span style={{ width: `${Math.round(part * 100)}%` }} /></span>}</footer>
  </article>;
}

type Chosen = { id: number; file: File; url: string | null; seed: Seed | null; failed: string | null };
let numbered = 0;

/** Where something new is written. Files go to the app while the user is still writing. */
export function Composer({ whole = false }: { whole?: boolean }) {
  const { t } = useWords(); const { status } = useSession(); const { doing, error, run, clear } = useDoing();
  const [text, setText] = useState(''); const [chosen, setChosen] = useState<Chosen[]>([]); const [open, setOpen] = useState(whole);
  const field = useRef<HTMLTextAreaElement>(null); const picker = useRef<HTMLInputElement>(null);
  const change = (id: number, more: Partial<Chosen>) => setChosen((all) => all.map((one) => one.id === id ? { ...one, ...more } : one));
  const take = (files: Iterable<File>) => {
    clear(); setOpen(true);
    for (const file of [...files].slice(0, 10 - chosen.length)) {
      const id = ++numbered; const picture = /^(?:image|video)\//.test(file.type);
      setChosen((all) => [...all, { id, file, url: picture ? URL.createObjectURL(file) : null, seed: null, failed: file.size > MAX_BYTES ? 'too_large' : null }]);
      if (file.size <= MAX_BYTES) plant(file).then((seed) => change(id, { seed }), (reason) => change(id, { failed: reason instanceof LocalError ? reason.code : 'error' }));
    }
  };
  useEffect(() => { const box = field.current; if (box) { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 420)}px`; } }, [text, open]);
  const ready = chosen.every((one) => one.seed) && (text.trim() !== '' || chosen.length > 0);
  const send = () => void run(async () => {
    await call('post', { text: text.trim(), media: chosen.map((one) => one.seed) });
    chosen.forEach((one) => one.url && URL.revokeObjectURL(one.url)); setText(''); setChosen([]); setOpen(whole); if (whole) go('feed');
  });
  return <form className={`composer card${open ? ' is-open' : ''}`} onSubmit={(event) => { event.preventDefault(); if (ready && !doing) send(); }}
    onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.files); }}>
    <div className="composer-line">{status?.garden && <Avatar who={status.garden.me} />}
      <textarea ref={field} rows={1} value={text} placeholder={t('compose.placeholder')} aria-label={t('compose.placeholder')} onFocus={() => setOpen(true)} onChange={(event) => setText(event.target.value)}
        onPaste={(event) => { if (event.clipboardData.files.length) { event.preventDefault(); take(event.clipboardData.files); } }} onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && ready && !doing) send(); }} /></div>
    {chosen.length > 0 && <ul className="chosen">{chosen.map((one) => <li key={one.id} className={one.seed ? '' : 'is-waiting'}>
      {one.url ? one.file.type.startsWith('video/') ? <video src={one.url} muted /> : <img src={one.url} alt={one.file.name} /> : <span>{one.file.name}</span>}
      {one.failed && <Reason code={one.failed} />}<button type="button" className="link" onClick={() => setChosen((all) => all.filter((other) => other.id !== one.id))}>{t('remove')}</button></li>)}</ul>}
    {open && <div className="composer-foot"><button type="button" className="button is-quiet" onClick={() => picker.current?.click()}>{t('compose.add')}</button><input ref={picker} type="file" multiple hidden onChange={(event) => { if (event.target.files) take(event.target.files); event.target.value = ''; }} />
      <button className="button is-main" disabled={!ready || doing}>{t('compose.share')}</button></div>}
    <Reason code={error} />
  </form>;
}

export function Share() {
  const { t } = useWords();
  return <div className="column"><Up /><h1 className="garden-sr">{t('rail.share')}</h1><Composer whole /><p className="quiet">{t('compose.note')}</p></div>;
}

export function Search() {
  const { t } = useWords(); const [q, setQ] = useState(''); const [asked, setAsked] = useState('');
  useEffect(() => { const wait = window.setTimeout(() => setAsked(q.trim()), 250); return () => window.clearTimeout(wait); }, [q]);
  return <div className="column"><Up /><h1 className="garden-sr">{t('rail.search')}</h1>
    <form className="searching card" role="search" onSubmit={(event) => { event.preventDefault(); setAsked(q.trim()); }}><input type="search" value={q} autoFocus onChange={(event) => setQ(event.target.value)} placeholder={t('search.placeholder')} aria-label={t('search.placeholder')} /><button className="round" aria-label={t('rail.search')}><Icon name="send" /></button></form>
    {asked ? <Stream method="search" params={{ q: asked }} empty={<Empty text={t('search.none', { q: asked })} />} head={(answer) => <>
      <p className="quiet">{t('search.found', { count: `${answer.posts.length}${answer.more ? '+' : ''}` })}</p>
      {(answer.members?.length ?? 0) > 0 && <ul className="rows">{answer.members?.map((member) => <Someone key={member.address} member={member} />)}</ul>}</>} /> : <Empty text={t('search.start')} />}
  </div>;
}

/** A member in a list. */
export function Someone({ member }: { member: Member }) {
  const { t } = useWords();
  return <li><a className="row is-person" href={`#/profile/${member.address}`}><Avatar who={member} /><span><strong>{called(member)}</strong><span>{member.you ? t('member.you') : member.here ? t('member.here') : t('member.away')}</span></span></a></li>;
}

export function Pinned() {
  const { t } = useWords();
  return <div className="column"><Up /><h1 className="garden-sr">{t('rail.pinned')}</h1><Stream method="pinned" empty={<Empty text={t('pinned.empty')}><a className="button" href="#/members">{t('members')}</a></Empty>}
    head={(answer) => (answer.members?.length ?? 0) > 0 && <ul className="faces">{answer.members?.map((member) => <li key={member.address}><a href={`#/profile/${member.address}`}><Avatar who={member} /><span>{called(member)}</span></a></li>)}</ul>} /></div>;
}

export function Lists({ id }: { id: string }) {
  const { t } = useWords(); const reason = useReason(); const { data, error, again } = use<{ lists: List[]; growing: GrowingList[] }>('lists', {}, (event) => event.type === 'lists' || event.type === 'posts');
  const { doing, error: refused, run } = useDoing(); const [name, setName] = useState('');
  const open = data?.lists.find((list) => String(list.id) === id);
  if (id) return <div className="column"><Up to="lists" /><h1 className="screen-name">{open?.name ?? ''}</h1><Stream method="list" params={{ id: Number(id) }} empty={<Empty text={t('list.empty')} />} /></div>;
  return <div className="column"><Up /><h1 className="garden-sr">{t('rail.lists')}</h1>
    <form className="searching card" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void run(async () => { await call('list.create', { name: name.trim() }); setName(''); }); }}><input value={name} maxLength={48} onChange={(event) => setName(event.target.value)} placeholder={t('lists.new')} aria-label={t('lists.new')} /><button className="round" disabled={doing || !name.trim()} aria-label={t('lists.make')}><Icon name="send" /></button></form>
    <Reason code={refused} />
    {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : data.lists.length + data.growing.length === 0 ? <Empty text={t('lists.empty')} />
      : <ul className="boxes">{data.growing.map((list) => <li key={list.pending}><div className="card"><Drawing grass={false} /><strong>{list.name}</strong><span role="status">{list.failed ? reason(list.failed) : t('post.growing')}</span>{list.failed && <button type="button" className="link is-danger" disabled={doing} onClick={() => void run(() => call('post.drop', { pending: list.pending }))}>{t('post.drop')}</button>}</div></li>)}{data.lists.map((list) => <li key={list.id}><a className="card" href={`#/lists/${list.id}`}>{list.cover ? <Shown media={list.cover} path={objectOf(list.cover)} /> : <Drawing flowers={list.posts.slice(0, 9).map(() => ({ open: true }))} />}<strong>{list.name}</strong><span>{t('lists.count', { count: list.count })}</span></a></li>)}</ul>}
  </div>;
}
