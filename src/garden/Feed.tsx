/** What the garden shares: the living garden on top, then its posts, newest first. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { call, objectPath } from './local';
import { Add, called, Empty, Gear, Press, Reason, Shell, Shown, Someone, Trouble, useDoing, Waiting, type Choice, type Standing } from './bits';
import { close, open, read } from './columns';
import { Drawing } from './Drawing';
import { Icon } from './Icon';
import { use, useSession } from './session';
import { average, Quarters, Sparkle } from './Sparkle';
import type { GrowingList, List, Member, Pending, Post, Posts } from './types';
import { moment, useReason, useWords } from './words';

/** The posts this page has shown, for a column that is opened over one of them. */
const known = new Map<number, Post>();
export const knownPost = (id: number) => known.get(id) ?? null;

/** The garden as it is now: a flower for each member, open while their phone is here. */
export function Island({ whole = false }: { whole?: boolean }) {
  const { t } = useWords(); const { status, live } = useSession();
  const { data } = use<{ members: Member[] }>('members', {}, (event) => event.type === 'members' || event.type === 'posts');
  const garden = status?.gardens.find((one) => one.chain_id === status.current);
  const members = data?.members ?? []; const here = members.filter((member) => member.here).length;
  return <button type="button" className={`island${whole ? ' is-whole' : ''}`} onClick={() => open('people')}>
    <Drawing flowers={members.slice(0, 16).map((member) => ({ open: member.here && live, bud: true, label: called(member) }))} />
    <span><strong>{garden?.name ?? 'Garden'}</strong><span>{status?.paused ? t('island.paused') : !live ? t('island.away') : members.length < 2 ? t('island.alone') : here === members.length ? t('island.all', { count: here }) : t('island.here', { here, count: members.length })}</span></span>
  </button>;
}

export function Feed({ column, one }: Standing) {
  const { t } = useWords(); const list = useChoosing(); const choices = useNew();
  return <Shell {...{ column, one }} label={t('column.feed')} add={list === null ? <Add label={t('write.new')} choices={choices} /> : undefined}>
    {list !== null && <Choosing id={list} />}<Island />
    <Stream method="feed" empty={<Empty text={t('feed.empty')} />} />
  </Shell>;
}

/** While posts are chosen for a list: which one it is, and the way back to it. */
function Choosing({ id }: { id: number }) {
  const { t } = useWords(); const { data } = use<{ lists: List[] }>('lists', {}, (event) => event.type === 'lists'); const list = data?.lists.find((one) => one.id === id);
  return <div className="choosing" role="status"><strong>{list?.name}</strong><span>{t('lists.count', { count: list?.count ?? 0 })}</span><button type="button" className="button" onClick={() => { setChoosing(null); open('list', String(id)); }}>{t('list.chosen')}</button></div>;
}

/** What the green sparkle makes: the menu of the design's own-page screens. */
export function useNew(): Choice[] {
  const { t } = useWords();
  return [{ label: t('write.post'), on: () => open('write') }, { label: t('write.album'), on: () => open('write', 'album') }, { label: t('write.file'), on: () => open('write', 'file') }];
}

/** Posts of one question to the app, older ones as they are wanted. */
export function Stream({ method, params = {}, empty, head }: { method: string; params?: Record<string, unknown>; empty: ReactNode; head?: (answer: Posts) => ReactNode }) {
  const { t } = useWords();
  const { data, error, loading, again } = use<Posts>(method, params, (event) => ['posts', 'marks', 'words', 'lists'].includes(event.type) || (event.type === 'members' && method !== 'feed'));
  const [older, setOlder] = useState<Post[]>([]); const [more, setMore] = useState<boolean | null>(null);
  const end = useRef<HTMLDivElement>(null); const busy = useRef(false);
  const key = JSON.stringify(params);
  useEffect(() => { setOlder([]); setMore(null); }, [method, key]);
  const first = data?.posts ?? []; const ids = new Set(first.map((post) => post.id));
  const posts = [...first, ...older.filter((post) => !ids.has(post.id))];
  posts.forEach((post) => known.set(post.id, post));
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
  return <p className="post-text">{long && !whole ? `${text.slice(0, 560).trimEnd()}\u2026 ` : text}{long && !whole && <button type="button" className="link" onClick={() => setWhole(true)}>{t('post.whole')}</button>}</p>;
}

/**
 * The list whose posts are being chosen: every post then has a corner to
 * touch. It lasts while the list is among the page's columns, also folded, as
 * it is on a phone while the garden's own column is open.
 */
let choosing: number | null = null;
const choosers = new Set<() => void>();
const setChoosing = (list: number | null) => { choosing = list; choosers.forEach((watch) => watch()); };
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { if (choosing !== null && !read(window.location.hash).some((one) => one.kind === 'list' && one.rest === String(choosing))) setChoosing(null); });
const useChoosing = () => useSyncExternalStore((watch) => { choosers.add(watch); return () => choosers.delete(watch); }, () => choosing, () => choosing);

/** Pictures, a title over a hair, the words, and any files: what a post is made of wherever it stands. */
export function Post({ title, text, pictures, files, children }: { title: string; text: string; pictures: ReactNode[]; files: ReactNode[]; children?: ReactNode }) {
  return <>
    {pictures.length > 0 && <div className={`pictures is-${Math.min(pictures.length, 4)}`}>{pictures}</div>}
    {(title || text || files.length > 0 || pictures.length === 0) && <div className="post-words">{title && <h3>{title}</h3>}{text && <Text text={text} />}{files}{children}</div>}
  </>;
}

/** A post: what it says, the sparkle on its seam, who said it and what the others think of it. */
export function Card({ post }: { post: Post }) {
  const { t, language } = useWords(); const [large, setLarge] = useState<number | null>(null); const list = useChoosing(); const { doing, run } = useDoing();
  const pictures = post.media.filter((media) => /^(?:image|video)\//.test(media.type)); const files = post.media.filter((media) => !pictures.includes(media));
  const chosen = list !== null && post.lists.includes(list);
  return <article className={`post${pictures.length ? ' has-pictures' : ''}`} aria-label={t('post.by', { name: called(post.author) })}>
    <Post title={post.title} text={post.text} pictures={pictures.map((media, i) => <Shown key={media.object} media={media} path={objectPath(media.object)} onOpen={() => setLarge(i)} />)} files={files.map((media) => <Shown key={media.object} media={media} path={objectPath(media.object)} />)} />
    {list !== null && <button type="button" className="post-choose" aria-pressed={chosen} aria-label={t(chosen ? 'list.takeOut' : 'list.putIn')} disabled={doing} onClick={() => void run(() => call(chosen ? 'list.remove' : 'list.add', { post: post.id, list }))}><Icon name="sparkle" full={chosen} /></button>}
    <footer><span className="post-by"><button type="button" onClick={() => (post.mine ? open('me') : open('member', post.author.address))}>{called(post.author)}</button><time dateTime={new Date(post.at).toISOString()}>{moment(post.at, language)}</time></span>
      <Sparkle post={post} />
      <button type="button" className="post-said" aria-label={t('post.words', { count: post.words })} onClick={() => open('words', String(post.id))}>{post.marks.count > 0 && <span title={t('spark.average')}>{average(post.marks, language)} ({post.marks.count})</span>}<span>{post.words || ''}<Icon name="word" /></span></button></footer>
    {large !== null && <Large onClose={() => setLarge(null)} onStep={pictures.length > 1 ? (step) => setLarge((large + step + pictures.length) % pictures.length) : undefined}><Shown media={pictures[large]} path={objectPath(pictures[large].object)} /></Large>}
  </article>;
}

/** A picture alone on the ground. */
export function Large({ onClose, onStep, children }: { onClose: () => void; onStep?: (step: number) => void; children: ReactNode }) {
  const { t } = useWords(); const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const box = dialog.current; if (box && !box.open) box.showModal(); return () => box?.close(); }, []);
  return <dialog ref={dialog} className="large" aria-label={t('media.picture')} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === dialog.current) onClose(); }}
    onKeyDown={(event) => { if (event.key === 'ArrowRight') onStep?.(1); if (event.key === 'ArrowLeft') onStep?.(-1); }}>
    <Press icon="cross" label={t('close')} onClick={onClose} className="large-close" />{children}
    {onStep && <><Press icon="fold" label={t('before')} className="large-step is-before" onClick={() => onStep(-1)} /><Press icon="fold" label={t('next')} className="large-step is-next" onClick={() => onStep(1)} /></>}
  </dialog>;
}

/** A post on its way into the garden: its sparkle fills as the steps are done. */
function Growing({ post }: { post: Pending }) {
  const { t } = useWords(); const reason = useReason(); const { run, doing } = useDoing(); const garden = useSession().status?.garden;
  // The members keep a post together: with none of them here it waits on this phone.
  const alone = garden != null && garden.members > 1 && garden.here === 0;
  return <article className={`post is-growing${post.failed ? ' has-failed' : ''}`} aria-label={t('post.growing')}>
    <Post title={post.title} text={post.text} pictures={[]} files={post.media.length ? [<p key="files" className="quiet">{t('post.files', { count: post.media.length })}</p>] : []} />
    <footer><span className="post-by" role="status">{post.failed ? reason(post.failed) : t(alone ? 'post.waiting' : 'post.growing')}</span>
      <span className="seam"><Quarters part={post.failed ? 0 : Math.max(1, Math.round((post.step / post.steps) * 4))} /></span>
      <span className="post-said">{post.failed && <button type="button" className="link" disabled={doing} onClick={() => void run(() => call('post.again', { pending: post.pending }))}>{t('again')}</button>}{(post.failed || alone) && <button type="button" className="link is-danger" disabled={doing} onClick={() => void run(() => call('post.drop', { pending: post.pending }))}>{t('post.drop')}</button>}</span></footer>
  </article>;
}

const PARTS = ['all', 'video', 'picture', 'words'] as const;
/** The search of the design: what kind of thing on the left, the others under it. */
export function Search({ column, one }: Standing) {
  const { t } = useWords(); const [q, setQ] = useState(''); const [asked, setAsked] = useState(''); const [part, setPart] = useState<(typeof PARTS)[number]>('all');
  useEffect(() => { const wait = window.setTimeout(() => setAsked(q.trim()), 250); return () => window.clearTimeout(wait); }, [q]);
  return <Shell {...{ column, one }} label={t('column.search')}>
    <form className="ask" role="search" onSubmit={(event) => { event.preventDefault(); setAsked(q.trim()); }}>
      <div className="bar"><button type="button" className="chip" onClick={() => setPart('all')}>{t(`search.${part}`)}</button><input type="search" value={q} autoFocus={!one} onChange={(event) => setQ(event.target.value)} placeholder={t('search.placeholder')} aria-label={t('search.placeholder')} /><Press type="submit" icon="send" className="bar-send" label={t('column.search')} /></div>
      <div className="parts" role="group" aria-label={t('search.kind')}>{PARTS.filter((other) => other !== part).map((other) => <button key={other} type="button" onClick={() => setPart(other)}>{t(`search.${other}`)}</button>)}</div>
    </form>
    {asked || part !== 'all' ? <Stream method="search" params={{ q: asked, ...(part === 'all' ? {} : { kind: part }) }} empty={<Empty text={asked ? t('search.none', { q: asked }) : t('search.noneOf')} />} head={(answer) => <>
      <p className="found-count" role="status">{t('search.found', { count: `${answer.posts.length}${answer.more ? '+' : ''}` })}</p>
      {(answer.members?.length ?? 0) > 0 && <div className="rows">{answer.members?.map((member) => <Someone key={member.address} who={member} line={member.about || t(member.here ? 'member.here' : 'member.away')} onClick={() => open('member', member.address)} />)}</div>}</>} /> : <p className="quiet is-middle">{t('search.start')}</p>}
  </Shell>;
}

/** The lists of this user, and a name for a new one. */
export function Lists({ column, one }: Standing) {
  const { t } = useWords(); const reason = useReason(); const { data, error, again } = use<{ lists: List[]; growing: GrowingList[] }>('lists', {}, (event) => event.type === 'lists' || event.type === 'posts');
  const { doing, error: refused, run } = useDoing(); const [name, setName] = useState('');
  return <Shell {...{ column, one }} label={t('column.lists')}>
    <form className="ask" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !doing) void run(async () => { await call('list.create', { name: name.trim() }); setName(''); }); }}><div className="bar"><input value={name} maxLength={48} onChange={(event) => setName(event.target.value)} placeholder={t('lists.new')} aria-label={t('lists.new')} /><Press type="submit" icon="send" className="bar-send" disabled={doing || !name.trim()} label={t('lists.make')} /></div></form>
    <Reason code={refused} />
    {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : data.lists.length + data.growing.length === 0 ? <p className="quiet is-middle">{t('lists.empty')}</p>
      : <div className="rows">
        {data.growing.map((list) => <div key={list.pending} className="row is-growing"><span className="cover"><Icon name="lists" /></span><span className="row-words"><strong>{list.name}</strong><span role="status">{list.failed ? reason(list.failed) : t('post.growing')}</span></span>{list.failed && <button type="button" className="link is-danger" disabled={doing} onClick={() => void run(() => call('post.drop', { pending: list.pending }))}>{t('post.drop')}</button>}</div>)}
        {data.lists.map((list) => <button key={list.id} type="button" className="row" onClick={() => open('list', String(list.id), 'list')}><span className="cover">{list.cover ? <Shown media={list.cover} path={objectPath(list.cover.object)} /> : <Icon name="lists" />}</span><span className="row-words"><strong>{list.name}</strong><span>{t('lists.count', { count: list.count })}</span></span></button>)}
      </div>}
  </Shell>;
}

/** One list, and the way to fill it: with it open, the posts of the garden have a corner to touch. */
export function OneList({ column, one }: Standing) {
  const { t } = useWords(); const id = Number(column.rest); const list = useChoosing(); const { data } = use<{ lists: List[] }>('lists', {}, (event) => event.type === 'lists'); const { doing, error, run } = useDoing();
  const mine = data?.lists.find((other) => other.id === id); const on = list === id;
  return <Shell {...{ column, one }} label={mine?.name ?? t('column.list')}>
    <header className="head"><strong>{mine?.name}</strong><Gear label={t('list.more')} choices={[{ label: t('list.remove'), danger: true, on: () => void run(async () => { await call('post.remove', { id }); close('list', column.rest); }) }]} /></header>
    <p className="actions is-middle"><button type="button" className="button" aria-pressed={on} disabled={doing} onClick={() => { setChoosing(on ? null : id); if (!on) open('feed'); }}>{t(on ? 'list.chosen' : 'list.choose')}</button></p>
    <Reason code={error} />
    <Stream method="list" params={{ id }} empty={<p className="quiet is-middle">{t('list.empty')}</p>} />
  </Shell>;
}
