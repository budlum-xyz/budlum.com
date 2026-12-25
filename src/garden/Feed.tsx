/** What a garden is and what it shares: its layers and flowers on top, then its posts, newest first. And what is found and gathered of them. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Meadow } from '../own/Meadow';
import { Sign } from '../own/Sign';
import { call, objectPath } from './local';
import { Add, called, Empty, Field1, Gear, Panel, Person, Press, Reason, Shown, Thinking, Title, Top, Trouble, Twice, useDoing, Waiting, type Choice } from './bits';
import { useHere } from './Nest';
import { forgetAnswers, refreshStatus, use, useSession } from './session';
import { average, Quarters, Sparkle } from './Sparkle';
import type { GrowingList, List, Member, Pending, Post, Posts } from './types';
import { moment, useReason, useWords } from './words';

/** The posts this page has shown, for a tab that is opened over one of them. */
const known = new Map<number, Post>();
export const knownPost = (id: number) => known.get(id) ?? null;

/** The garden that is open: who is in it stands on its layers, and under them is what they share. It stands on the grid itself. */
export function Garden() {
  const { t } = useWords(); const here = useHere(); const { status, live } = useSession(); const ready = status?.garden?.state === 'open'; const { data } = use<{ members: Member[] }>(ready ? 'members' : null, {}, (event) => event.type === 'members' || event.type === 'posts');
  const garden = status?.gardens.find((one) => one.chain_id === status.current); const people = (data?.members ?? []).map((member) => ({ id: member.address, here: member.here && live && !status?.paused }));
  if (!garden) return <div className="open is-bare" data-bare=""><Meadow people={NOBODY} grows className="scene-garden" /></div>;
  const pick = (id: string) => { const who = data?.members.find((member) => member.address === id); if (who?.you) here.open('me'); else here.open('member', id); };
  return <><div className="open" data-bare="">
    <Top plot={1} title={garden.name} onTitle={ready ? () => here.open('people') : undefined}>{ready && <><Press icon="take" label={t('invite')} onClick={() => here.open('invite')} /><Yard name={garden.name} /></>}</Top>
    <Meadow people={ready ? people : NOBODY} grows looks onPick={pick} label={t('garden.people', { garden: garden.name, count: people.length })} className="scene-garden" />
    {!ready ? <p className="entering"><Thinking label={t(status?.garden?.state === 'joining' ? 'enter.joining' : 'enter.starting')} /><span className="quiet">{t(status?.garden?.state !== 'joining' ? 'enter.starting' : status.garden.here ? 'enter.reading' : 'enter.looking')}</span></p> : <Stream method="feed" empty={null} />}
  </div>{ready && <New />}</>;
}
const NOBODY: { id: string; here: boolean }[] = [];
/** What can be done with a garden: its lists, its blocks, and to leave it. */
function Yard({ name }: { name: string }) {
  const { t } = useWords(); const here = useHere(); const { run } = useDoing(); const [leaving, setLeaving] = useState(false);
  const leave = () => void run(async () => { await call('garden.leave'); forgetAnswers(); setLeaving(false); await refreshStatus(); });
  return leaving ? <Twice label={t('gardens.leave')} sure={t('sure')} note={t('gardens.leaveSure')} onYes={leave} /> : <Gear label={t('garden.more', { garden: name })} choices={[{ icon: 'pin', label: t('tab.lists'), on: () => here.open('lists') }, { icon: 'clock', label: t('tab.node'), on: () => here.open('node') }, { icon: 'cross', label: t('gardens.leave'), danger: true, on: () => setLeaving(true) }]} />;
}

/** What the full sparkle makes: words, a picture, a file. */
export function useNew(): Choice[] {
  const { t } = useWords(); const here = useHere();
  return [{ icon: 'pencil', label: t('write.post'), on: () => here.open('write') }, { icon: 'eye', label: t('write.album'), on: () => here.open('write', 'album') }, { icon: 'page', label: t('write.file'), on: () => here.open('write', 'file') }];
}
export function New() { const { t } = useWords(); return <Add label={t('write.new')} choices={useNew()} />; }

/** Posts of one question to the app, older ones as they are wanted. */
export function Stream({ method, params = {}, empty, head, small }: { method: string; params?: Record<string, unknown>; empty: ReactNode; head?: (answer: Posts) => ReactNode; /** Each in a line of its own, and what stands at its end. */ small?: (post: Post) => { end?: ReactNode; onClick?: () => void } }) {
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
  if (!data) return error ? <Trouble code={error} onAgain={() => void again()} /> : loading ? <Waiting /> : null;
  const pending = small ? [] : data.pending ?? [];
  return <>
    {head?.(data)}
    {posts.length + pending.length === 0 ? empty : <ol className={small ? 'smalls' : 'posts'}>
      {pending.map((one) => <li key={one.pending}><Growing post={one} /></li>)}
      {posts.map((post) => <li key={post.id}>{small ? <Small post={post} {...small(post)} /> : <Card post={post} />}</li>)}
    </ol>}
    {data.unread > 0 && !small && <Asleep count={data.unread} />}
    <div ref={end} />
  </>;
}
/** How many there are that nobody here can open now. */
function Asleep({ count }: { count: number }) { const { t } = useWords(); return <p className="asleep" title={t('feed.unread', { count })}><Sign name="shut" /><span aria-hidden="true">{count}</span><span className="garden-sr">{t('feed.unread', { count })}</span></p>; }

function Text({ text }: { text: string }) {
  const { t } = useWords(); const [whole, setWhole] = useState(false);
  const long = text.length > 640;
  return <p className="post-text">{long && !whole ? `${text.slice(0, 560).trimEnd()}\u2026 ` : text}{long && !whole && <button type="button" className="link" onClick={() => setWhole(true)}>{t('post.whole')}</button>}</p>;
}

/** A post: what it says, the sparkle on its seam, who said it and what the others think of it. */
export function Card({ post }: { post: Post }) {
  const { t, language } = useWords(); const here = useHere(); const [large, setLarge] = useState<number | null>(null);
  const pictures = post.media.filter((media) => /^(?:image|video)\//.test(media.type)); const files = post.media.filter((media) => !pictures.includes(media)); const words = post.title || post.text || files.length > 0 || pictures.length === 0;
  return <article className="post" aria-label={t('post.by', { name: called(post.author) })}>
    <div className="post-paper">
      {pictures.length > 0 && <div className={`pictures is-${Math.min(pictures.length, 4)}`}>{pictures.map((media, i) => <Shown key={media.object} media={media} path={objectPath(media.object)} onOpen={() => setLarge(i)} />)}</div>}
      {words && <div className="post-words">{post.title && <h3>{post.title}</h3>}{post.text && <Text text={post.text} />}{files.map((media) => <Shown key={media.object} media={media} path={objectPath(media.object)} />)}</div>}</div>
    <Sparkle post={post} />
    <footer><button type="button" className="post-by" onClick={() => (post.mine ? here.open('me') : here.open('member', post.author.address))}>{called(post.author)}</button><time dateTime={new Date(post.at).toISOString()}>{moment(post.at, language)}</time>
      <button type="button" className="post-said" aria-label={t('post.words', { count: post.words })} onClick={() => here.open('words', String(post.id))}>{post.marks.count > 0 && <span className="post-marks" title={t('spark.average')}>{average(post.marks, language)}</span>}{post.words > 0 && <span>({post.words})</span>}<Sign name="word" size={1.5} /></button></footer>
    {large !== null && <Large onClose={() => setLarge(null)} onStep={pictures.length > 1 ? (step) => setLarge((large + step + pictures.length) % pictures.length) : undefined}><Shown media={pictures[large]} path={objectPath(pictures[large].object)} /></Large>}
  </article>;
}
/** A post in one line: where many are looked through. */
function Small({ post, end, onClick }: { post: Post; end?: ReactNode; onClick?: () => void }) {
  const { t } = useWords(); const here = useHere(); const picture = post.media.find((media) => /^(?:image|video)\//.test(media.type)); const title = post.title || post.text || post.media[0]?.name || t('media.file');
  return <div className="small"><button type="button" className="small-main" onClick={onClick ?? (() => here.open('words', String(post.id)))}>{picture && <Shown media={picture} path={objectPath(picture.object)} />}<span className="small-words"><strong>{title}</strong>{post.title && post.text ? <span>{post.text}</span> : <span>{called(post.author)}</span>}</span></button>{end}</div>;
}

/** A picture alone on the ground. */
export function Large({ onClose, onStep, children }: { onClose: () => void; onStep?: (step: number) => void; children: ReactNode }) {
  const { t } = useWords(); const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const box = dialog.current; if (box && !box.open) box.showModal(); return () => box?.close(); }, []);
  return <dialog ref={dialog} className="large" aria-label={t('media.picture')} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === dialog.current) onClose(); }}
    onKeyDown={(event) => { if (event.key === 'ArrowRight') onStep?.(1); if (event.key === 'ArrowLeft') onStep?.(-1); }}>
    <Press icon="cross" label={t('close')} onClick={onClose} className="large-close" />{children}
    {onStep && <><Press icon="next" label={t('before')} className="large-step is-before" onClick={() => onStep(-1)} /><Press icon="next" label={t('next')} className="large-step is-next" onClick={() => onStep(1)} /></>}
  </dialog>;
}

/** A post on its way into the garden: its sparkle fills as the steps are done. */
function Growing({ post }: { post: Pending }) {
  const { t } = useWords(); const reason = useReason(); const { run, doing } = useDoing(); const garden = useSession().status?.garden;
  // The members keep a post together: with none of them here it waits on this phone.
  const alone = garden != null && garden.members > 1 && garden.here === 0; const state = post.failed ? reason(post.failed) : t(alone ? 'post.waiting' : 'post.growing');
  return <article className={`post is-growing${post.failed ? ' has-failed' : ''}`} aria-label={t('post.growing')}>
    <div className="post-paper"><div className="post-words">{post.title && <h3>{post.title}</h3>}{post.text && <Text text={post.text} />}{post.media.length > 0 && <p className="quiet">{t('post.files', { count: post.media.length })}</p>}</div></div>
    <span className="seam"><Quarters part={post.failed ? 0 : Math.max(1, Math.round((post.step / post.steps) * 4))} /></span>
    <footer><span className="post-state" role="status">{state}</span><span className="post-said">{post.failed && <button type="button" className="link" disabled={doing} onClick={() => void run(() => call('post.again', { pending: post.pending }))}>{t('again')}</button>}{(post.failed || alone) && <button type="button" className="link is-danger" disabled={doing} onClick={() => void run(() => call('post.drop', { pending: post.pending }))}>{t('post.drop')}</button>}</span></footer>
  </article>;
}

const PARTS = ['all', 'picture', 'video', 'words'] as const;
/** The lens: what is looked for, and which kind of thing. */
export function Search() {
  const { t } = useWords(); const here = useHere(); const [q, setQ] = useState(''); const [asked, setAsked] = useState(''); const [part, setPart] = useState<(typeof PARTS)[number]>('all');
  useEffect(() => { const wait = window.setTimeout(() => setAsked(q.trim()), 220); return () => window.clearTimeout(wait); }, [q]);
  return <Panel top={<><form className="look" role="search" onSubmit={(event) => { event.preventDefault(); setAsked(q.trim()); }}><Sign name="lens" size={1.1} /><input type="search" value={q} autoFocus={!here.plan.phone} enterKeyHint="search" onChange={(event) => setQ(event.target.value)} placeholder={t('search.placeholder')} aria-label={t('search.placeholder')} />{q && <Press icon="cross" size={0.9} label={t('search.clear')} onClick={() => setQ('')} />}</form>
    <div className="chips" role="group" aria-label={t('search.kind')}>{PARTS.map((one) => <button key={one} type="button" className={`button${one === part ? ' is-lit' : ''}`} aria-pressed={one === part} onClick={() => setPart(one)}>{t(`search.${one}`)}</button>)}</div></>}>
    {!asked && part === 'all' ? <Stream key="new" method="feed" empty={null} small={() => ({})} /> : <Stream key="found" method="search" params={{ q: asked, ...(part === 'all' ? {} : { kind: part }) }} empty={<p className="quiet is-middle">{t('search.none')}</p>} small={() => ({})} head={(answer) => <><p className="garden-sr" role="status">{t('search.found', { count: `${answer.posts.length}${answer.more ? '+' : ''}` })}</p>
      {(answer.members?.length ?? 0) > 0 && <ul className="rows">{answer.members?.map((member) => <li key={member.address} className="row"><button type="button" className="row-main" onClick={() => here.open('member', member.address)}><Person who={member} /><span className="row-words"><strong>{called(member)}</strong>{member.about && <span>{member.about}</span>}</span></button></li>)}</ul>}</>} />}
  </Panel>;
}

/** The lists of this user, each with what lies on top of it, and a line for a new one. */
export function Lists() {
  const { t } = useWords(); const here = useHere(); const reason = useReason(); const { data, error, again } = use<{ lists: List[]; growing: GrowingList[] }>('lists', {}, (event) => event.type === 'lists' || event.type === 'posts');
  const { doing, error: refused, run } = useDoing(); const [name, setName] = useState('');
  const make = () => void run(async () => { await call('list.create', { name: name.trim() }); setName(''); await again(); });
  return <Panel top={<Title title={t('tab.lists')} />} low={data && <Field1 value={name} onChange={setName} most={48} label={t('lists.new')} go={t('lists.make')} doing={doing} onGo={make} />}>
    <Reason code={refused} />
    {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting /> : data.lists.length + data.growing.length === 0 ? <p className="quiet is-middle">{t('lists.empty')}</p> : <ul className="rows">
      {data.lists.map((list) => <li key={list.id} className="row"><button type="button" className="row-main" onClick={() => here.open('list', String(list.id))}><span className="cover">{list.cover ? <Shown media={list.cover} path={objectPath(list.cover.object)} /> : null}</span><span className="row-words"><strong>{list.name}</strong><span>{t('lists.count', { count: list.count })}</span></span></button></li>)}
      {data.growing.map((list) => <li key={list.pending} className="row is-growing"><span className="row-main"><span className="cover" /><span className="row-words"><strong>{list.name}</strong><span role="status">{list.failed ? reason(list.failed) : t('post.growing')}</span></span></span>{list.failed && <button type="button" className="link is-danger" disabled={doing} onClick={() => void run(() => call('post.drop', { pending: list.pending }))}>{t('post.drop')}</button>}</li>)}</ul>}
  </Panel>;
}

/** One list. Its sparkle shows everything the garden has, and a touch puts it in or takes it out. */
export function OneList({ id }: { id: number }) {
  const { t } = useWords(); const here = useHere(); const { data } = use<{ lists: List[] }>('lists', {}, (event) => event.type === 'lists'); const { doing, error, run } = useDoing(); const [choosing, setChoosing] = useState(false);
  const mine = data?.lists.find((other) => other.id === id);
  const pick = (post: Post) => { const inside = post.lists.includes(id); const turn = () => void run(() => call(inside ? 'list.remove' : 'list.add', { post: post.id, list: id })); return { onClick: turn, end: <button type="button" className="small-end" aria-pressed={inside} aria-label={t(inside ? 'list.takeOut' : 'list.putIn')} disabled={doing} onClick={turn}><Quarters part={inside ? 4 : 0} /></button> }; };
  return <Panel top={<Title title={mine?.name ?? t('tab.list')}>{choosing ? <button type="button" className="button is-lit" onClick={() => setChoosing(false)}>{t('list.chosen')}</button> : <><Press icon="sparkle" label={t('list.choose')} onClick={() => setChoosing(true)} /><Gear label={t('list.more')} choices={[{ icon: 'shovel', label: t('list.remove'), danger: true, on: () => void run(async () => { await call('post.remove', { id }); here.close(); }) }]} /></>}</Title>}><Reason code={error} />
    {choosing ? <Stream key="all" method="feed" small={pick} empty={null} /> : <Stream key="own" method="list" params={{ id }} small={() => ({})} empty={<Empty text={t('list.empty')}><button type="button" className="button" onClick={() => setChoosing(true)}>{t('list.choose')}</button></Empty>} />}</Panel>;
}
