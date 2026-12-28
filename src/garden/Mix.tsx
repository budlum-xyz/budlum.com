/**
 * What was shared: everything of every group one is in, stirred into one. A
 * row of the ground stays between two of them. Who shared something and its
 * sparkle, which fills in four, stand on the two corners above of what it is;
 * between them are its words, and three dots for everything else.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { calm } from '../own/paint';
import { useGoing } from '../own/going.ts';
import { Dots, Duo, Quarters, Sign } from '../own/Sign.tsx';
import { Field, FileLine, Line, Nothing, Row, Shown, Twice, Waits } from './bits';
import { Codes } from './Codes';
import { drop, ready, setDraft, share, take, useDraft } from './draft';
import { call, isRenewed, LocalError, objectPath } from './local';
import { anew, behind } from './older';
import { pictured } from './Picture';
import { called, Face, GroupFace, useContent, useGarden, useMembers, useRunning } from './People';
import { use, useEach, useEvents, useSession } from './session';
import { Bubble, Composer } from './Speak';
import { Cut, Press, Tab, useHere } from './Tab';
import { close, pair, useTabs } from './tabs';
import type { List, Pending, Post as One, Posts, Word } from './types';
import { average, brief, dateOf, moment, useReason, useWords, wholeDate } from './words';

export type Placed = { garden: string; post: One };
const LONG = 420;

/**
 * What is given is a part of four: one of four, two of four, three of four,
 * and four of four, which is one whole point. The next touch gives a nought,
 * which is something given as well, and the one after it takes all of it
 * back: then nothing was given, as before the first touch. Beside it stand
 * the points of everybody together; while one gives, what one gives.
 */
type Given = 0 | 1 | 2 | 3 | 4 | null;
export const after = (now: Given): Given => (now === null ? 1 : now === 0 ? null : now === 4 ? 0 : ((now + 1) as Given));
const givenOf = ({ mine, given }: One['marks']): Given => (mine > 0 ? (Math.min(4, mine) as Given) : given ? 0 : null);
/** An app from before knows no nought: there it is nothing at all. */
const TURN = 'cubic-bezier(.32, .72, 0, 1)';
export function Spark({ garden, post }: { garden: string; post: One }) {
  const { t, language } = useWords(); const mine = givenOf(post.marks); const [step, setStep] = useState<Given>(mine); const [beat, setBeat] = useState(0); const [says, setSays] = useState(false); const sent = useRef<Given>(mine); const timer = useRef(0); const quiet = useRef(0); const now = useRef(step); now.current = step; const drawn = useRef<HTMLSpanElement>(null); const last = useRef(step);
  useEffect(() => { if (!timer.current) { setStep(mine); sent.current = mine; } }, [mine]); useEffect(() => () => window.clearTimeout(quiet.current), []);
  // It gives way under each touch. Emptied it lies down as a cross, which is the nought; taken back it stands up again.
  useEffect(() => {
    const before = last.current; last.current = step; const one = drawn.current; if (!beat || !one || calm()) return; const back = 'cubic-bezier(.3, 1.9, .5, 1)';
    const runs = [one.animate([{ transform: 'none', easing: 'cubic-bezier(.65, 0, .35, 1)' }, { transform: 'scale(.86)', offset: 0.18, easing: back }, { transform: 'none' }], 440)]; const inner = one.firstElementChild;
    if (inner && step === 0) runs.push(inner.animate([{ rotate: '0deg', easing: TURN }, { rotate: '-45deg' }], 360)); if (inner && step === null && before === 0) runs.push(inner.animate([{ rotate: '-45deg', easing: TURN }, { rotate: '0deg' }], 360));
    if (step === 4 && inner) runs.push(inner.animate([{ rotate: '0deg', easing: 'cubic-bezier(.3, 1.5, .5, 1)' }, { rotate: '90deg' }], 560));
    return () => { for (const run of runs) run.cancel(); };
  }, [beat]);
  const go = (next: Given) => {
    setStep(next); now.current = next; setBeat((n) => n + 1); setSays(true); window.clearTimeout(quiet.current); quiet.current = window.setTimeout(() => setSays(false), 1700); window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { timer.current = 0; if (now.current === sent.current) return; const before = sent.current; const gives = now.current; sent.current = gives; void call('mark', { garden, post: post.id, step: gives ?? 0, ...(isRenewed() ? { given: gives !== null } : {}) }).catch(() => { sent.current = before; setStep(before); }); }, 620);
  };
  const { sum, count } = post.marks; const gave = count - Number(mine !== null) + Number(step !== null); const points = gave > 0 ? average((sum - post.marks.mine + (step ?? 0)) / 4, language) : ''; const own = step === null ? '' : `${step}/4`; const shown = says ? own : points;
  return <button type="button" className={`mark is-spark${says ? ' is-giving' : ''}`} aria-label={`${step === null ? t('spark.none') : t('spark.give', { step })}${points && `, ${t('spark.points', { points })}`}`} title={t('spark.title')} onClick={() => go(after(now.current))}><span key={`${says} ${shown}`} className={beat ? 'rolls' : undefined}>{shown}</span><span ref={drawn} className={`spark${step === 0 ? ' is-nought' : ''}`}><Quarters step={step ?? 0} size={30} /></span></button>;
}
/** Who shared something, in which group, and on which day, or how far it is. */
function By({ garden, author, at, note }: { garden: string; author: One['author']; at: number; note?: ReactNode }) {
  const { language } = useWords(); const here = useHere(); const line = useGarden(garden); const members = useMembers(garden); const who = members.get(author.address) ?? author;
  return <button type="button" className="by" onClick={() => here.open('person', pair(garden, author.address))}><Face who={who} size={30} /><strong>{called(who)}</strong><small>{line && <><span>{line.name}</span>{' \u00b7 '}</>}{note ?? <time dateTime={new Date(at).toISOString()} title={wholeDate(at, language)}>{dateOf(at)}</time>}</small></button>;
}
/** What was written, as far as one reads at once. */
function Written({ title, text, whole = false }: { title: string; text: string; whole?: boolean }) { const { t } = useWords(); const [all, setAll] = useState(whole); const cut = !all && text.length > LONG + 60; return <>{title && <p className="post-title">{title}</p>}{text && <p className="post-text">{cut ? `${text.slice(0, LONG).trimEnd()}\u2026 ` : text}{cut && <button type="button" className="link" onClick={() => setAll(true)}>{t('post.whole')}</button>}</p>}</>; }
export function Post({ garden, post, whole = false }: Placed & { whole?: boolean }) {
  const { t, language } = useWords(); const here = useHere(); const reason = useReason(); const at = pair(garden, post.id); const tabs = useTabs(); useEffect(() => { met.set(at, post); }, [at, post]); const among = (kind: 'words' | 'pick') => tabs.some((tab) => tab.kind === kind && tab.rest === at); const says = among('words'); const picks = among('pick');
  const [asked, setAsked] = useState(false); const [codes, setCodes] = useState(false); const [wrong, setWrong] = useState<string | null>(null); const signs = useRef<HTMLDivElement>(null);
  // What the dots brought out stays as long as the lists it leads to are open; otherwise a touch anywhere else takes it away.
  const open = asked || picks; const going = useGoing(open, 320); const more = (on: boolean) => { setAsked(on); if (!on && picks) close({ kind: 'pick', rest: at }); };
  useEffect(() => { if (!asked) return; const away = (event: PointerEvent) => { if (!signs.current?.contains(event.target as Node)) setAsked(false); }; const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); setAsked(false); } }; document.addEventListener('pointerdown', away); document.addEventListener('keydown', key, true); return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key, true); }; }, [asked]);
  const seen = post.media.filter((one) => /^(image|video)\//.test(one.type)); const rest = post.media.filter((one) => !seen.includes(one)); const back = () => { setWrong(null); void call('post.remove', { garden, id: post.id }).then(() => { if (says) close({ kind: 'words', rest: at }); }).catch((failed) => setWrong(failed instanceof LocalError ? failed.code : 'error')); };
  const words = <><Written title={post.title} text={post.text} whole={whole} />{rest.map((one) => <Shown key={one.object} media={one} />)}</>;
  return <article className={`post${open ? ' is-open' : ''}${seen.length && !codes ? ' has-picture' : ''}`} data-post={post.id}>
    <div className="post-top"><By garden={garden} author={post.author} at={post.at} /><div ref={signs} className="post-signs">
      {going && <Doings post={post} goes={going === 'goes'} codes={codes} onCodes={() => setCodes(!codes)} onList={() => here.open('pick', at)} onDone={() => more(false)} onBack={back} />}
      <button type="button" className="press is-more" aria-label={t('post.more')} title={t('post.more')} aria-expanded={open} onClick={() => more(!open)}><Dots on={open} /></button>
      <button type="button" className="mark is-words" aria-label={t('post.words', { count: post.words })} title={t('tab.words')} aria-pressed={says} onClick={() => (says ? close({ kind: 'words', rest: at }) : here.open('words', at))}><span>{post.words > 0 && brief(post.words, language)}</span><Duo name="word" on={says} size={30} /></button>
      <Spark garden={garden} post={post} /></div></div>
    {codes ? <div className="post-well is-codes"><Codes of={{ object: post.media[0]?.object ?? post.object }} size={here.plan.phone ? 173 : 220} /></div> : seen.length ? <><div className={`post-media${seen.length > 1 ? ' is-many' : ''}`}>{seen.map((one) => <Shown key={one.object} media={one} onOpen={() => here.open('picture', pictured(garden, { post: post.id }, seen.filter((each) => each.type.startsWith('image/')).map((each) => ({ name: each.object.replace(/^0x/, ''), title: each.name, ratio: each.width && each.height ? each.width / each.height : undefined })), one.object.replace(/^0x/, '')))} />)}</div>{(post.title || post.text || rest.length > 0) && <div className="post-under">{words}</div>}</> : <div className="post-well">{words}</div>}
    {wrong && <p className="wrong" role="alert">{reason(wrong)}</p>}</article>;
}
/** What can be done with a post: it comes out of the three dots, one sign beside the other, and goes back into them. */
function Doings({ post, goes, codes, onCodes, onList, onDone, onBack }: { post: One; goes: boolean; codes: boolean; onCodes: () => void; onList: () => void; onDone: () => void; onBack: () => void }) {
  const { t } = useWords(); const [copied, setCopied] = useState(false); const [sure, setSure] = useState(false); const text = [post.title, post.text].filter(Boolean).join('\n'); const done = useRef(onDone); done.current = onDone;
  useEffect(() => { if (!copied) return; const timer = window.setTimeout(() => done.current(), 900); return () => window.clearTimeout(timer); }, [copied]);
  if (sure) return <div className={`post-doings${goes ? ' is-going' : ''}`}><button type="button" className="link is-warning" onClick={onBack}>{t('takeBack')}</button></div>;
  return <div className={`post-doings${goes ? ' is-going' : ''}`}><button type="button" className="press" aria-label={t('post.toList')} title={t('post.toList')} aria-pressed={post.lists.length > 0} onClick={onList}><Duo name="pin" on={post.lists.length > 0} size={19} /></button>
    <Press sign={<Duo name="take" on={codes} size={19} />} label={t(codes ? 'film.hide' : 'film.show')} on={codes} onClick={onCodes} />{text && <Press sign={<Duo name="copy" on={copied} size={19} />} label={t(copied ? 'copied' : 'copy')} onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined); }} />}
    {post.mine && <Press sign="cross" label={t('post.takeBack')} size={19} onClick={() => setSure(true)} />}</div>;
}
/** Something of one's own on its way to the others: the sparkle fills as it goes. */
function Growing({ garden, one }: { garden: string; one: Pending }) {
  const { t } = useWords(); const reason = useReason(); const step = one.failed ? 0 : Math.min(4, Math.round((one.step / Math.max(1, one.steps)) * 4)); const go = (method: 'post.again' | 'post.drop') => void call(method, { garden, pending: one.pending }).catch(() => undefined);
  return <article className="post is-growing"><div className="post-top"><By garden={garden} author={one.author} at={one.at} note={<span role="status">{t(one.failed ? 'post.stays' : 'post.growing')}</span>} /><div className="post-signs"><Press sign="cross" label={t('post.drop')} size={19} onClick={() => go('post.drop')} /><span className="mark is-spark"><Quarters step={step} size={30} /></span></div></div>
    <div className="post-well"><Written title={one.title} text={one.text} />{(one.media ?? []).map((file) => <FileLine key={file.object} name={file.name || t(file.type.startsWith('image/') ? 'media.picture' : 'media.file')} bytes={file.bytes} url={null} />)}</div>{one.failed && <p className="post-wrong" role="alert"><span>{reason(one.failed)}</span><button type="button" className="link" onClick={() => go('post.again')}>{t('again')}</button></p>}</article>;
}

/** Of each garden the first page something was asked after, and what came after it. */
type Older = { key: string; of: Map<string, { first: One[]; posts: One[]; more: boolean }> };
/** Posts of several gardens as one stream, the newest first, and older ones as one comes near its end. */
export function useStream(method: 'feed' | 'list', gardens: readonly string[], params: Record<string, unknown> = {}) {
  const { data, error, loading, again } = useEach<Posts>(gardens.length ? method : null, gardens, params, (event) => ['posts', 'words', 'marks', 'lists', 'members'].includes(event.type)); const key = `${method} ${gardens.join(' ')} ${JSON.stringify(params)}`; const [older, setOlder] = useState<Older>({ key, of: new Map() }); const busy = useRef(false); const now = useRef({ key, data }); now.current = { key, data }; const old: Older['of'] = older.key === key ? older.of : new Map();
  // The answers themselves say whether something changed, not the map around them.
  const seen = useRef<{ said: unknown[]; turn: number }>({ said: [], turn: 0 }); const said = [key, ...data.keys(), ...data.values()]; if (said.length !== seen.current.said.length || said.some((one, i) => one !== seen.current.said[i])) seen.current = { said, turn: seen.current.turn + 1 }; const { turn } = seen.current;
  // What the first page has no more room for goes on under it.
  const under = (garden: string, first: One[]) => { const had = old.get(garden); return had ? behind(first, had.first, had.posts) : []; };
  const posts = useMemo(() => { const out: Placed[] = []; for (const [garden, answer] of data) for (const post of answer.more ? [...answer.posts, ...under(garden, answer.posts)] : answer.posts) out.push({ garden, post }); return out.sort((a, b) => b.post.at - a.post.at); }, [turn, older]);
  const pending = [...data].flatMap(([garden, answer]) => (answer.pending ?? []).map((one) => ({ garden, one }))).sort((a, b) => b.one.at - a.one.at); const unread = [...data.values()].reduce((sum, answer) => sum + (answer.unread ?? 0), 0); const left = [...data].filter(([garden, answer]) => answer.more && (old.get(garden)?.more ?? true)).map(([garden]) => garden);
  const ask = (garden: string) => (last: number) => call<Posts>(method, { garden, ...params, after: last }); const put = (garden: string, how: (had: { first: One[]; posts: One[]; more: boolean } | undefined) => { first: One[]; posts: One[]; more: boolean }) => { if (now.current.key === key) setOlder((before) => { const of = new Map(before.key === key ? before.of : []); return { key, of: of.set(garden, how(of.get(garden))) }; }); };
  const more = async () => {
    if (busy.current || !left.length) return; busy.current = true;
    try { await Promise.all(left.map(async (garden) => { const first = data.get(garden)?.posts ?? []; const last = under(garden, first).at(-1) ?? first.at(-1); if (!last) return; const next = await ask(garden)(last.id); put(garden, (had) => ({ first: had?.first ?? first, posts: [...(had?.posts ?? []), ...next.posts], more: next.more && next.posts.length > 0 })); })); } catch { /* Asked again with the next answer, or when one comes near again. */ } finally { busy.current = false; }
  };
  // What changed in the first page may have changed in those under it as well: a mark, a word, or one that was taken back.
  useEffect(() => { for (const [garden, answer] of data) { const had = old.get(garden); if (!had || had.first === answer.posts) continue; const end = answer.posts.at(-1); void (end && answer.more ? anew(end, under(garden, answer.posts).length, ask(garden)) : Promise.resolve({ posts: [], more: false })).then((next) => { if (now.current.data.get(garden)?.posts === answer.posts) put(garden, () => ({ first: answer.posts, ...next })); }, () => undefined); } }, [turn]);
  return { posts, pending, unread, more: left.length > 0 ? more : null, error, loading, again };
}
/** The end of a list asks for what comes after it. */
function End({ onNear, turn }: { onNear: () => void; /** What stands over it: when that has changed it is looked anew whether the end is near. */ turn: unknown }) { const place = useRef<HTMLDivElement>(null); const near = useRef(onNear); near.current = onNear; useEffect(() => { const box = place.current; if (!box) return; const watched = new IntersectionObserver((looks) => { if (looks.some((one) => one.isIntersecting)) near.current(); }, { rootMargin: '600px' }); watched.observe(box); return () => watched.disconnect(); }, [turn]); return <div ref={place} className="end"><Waits /></div>; }
export function Stream({ posts, more }: { posts: readonly Placed[]; more: (() => void) | null }) { return <>{posts.map(({ garden, post }, i) => <div key={pair(garden, post.id)}>{i > 0 && <Cut />}<Post garden={garden} post={post} /></div>)}{more && <End onNear={more} turn={posts} />}</>; }

export function Mix() {
  const { t } = useWords(); const here = useHere(); const reason = useReason(); const running = useRunning(); const { posts, pending, unread, more, error, loading, again } = useStream('feed', running); const [asked, setAsked] = useState(false); const files = useRef<HTMLInputElement>(null); const { status } = useSession();
  // What the sparkle brought out stays while something is written beside it, and its cross takes both away.
  const writes = useTabs().some((tab) => tab.kind === 'write'); const adds = asked || writes; const setAdds = (on: boolean) => { setAsked(on); if (!on && writes) close({ kind: 'write', rest: '' }); };
  const signs = adds ? <><Press sign="page" label={t('write.file')} onClick={() => files.current?.click()} /><Press sign="pencil" label={t('write.post')} onClick={() => { setAsked(false); here.open('write'); }} /><Press sign="cross" label={t('close')} onClick={() => setAdds(false)} /></> : <><Press sign="pin" label={t('tab.lists')} onClick={() => here.open('lists')} /><Press sign="sparkle" label={t('write.new')} onClick={() => setAdds(true)} /></>;
  return <Tab name={t('tab.mix')} signs={signs} className={adds ? 'is-adding' : ''}><input ref={files} type="file" multiple hidden onChange={(event) => { if (event.target.files?.length) { take(event.target.files); setAsked(false); here.open('write'); } event.target.value = ''; }} />
    <div className="stream">{pending.map(({ garden, one }, i) => <div key={one.pending}>{i > 0 && <Cut />}<Growing garden={garden} one={one} /></div>)}{pending.length > 0 && posts.length > 0 && <Cut />}
      {!posts.length && !pending.length ? (loading || (!running.length && (status?.gardens.length ?? 0) > 0) ? <Waits /> : error ? <Nothing again={t('again')} onAgain={() => again()}>{reason(error)}</Nothing> : <div className="nothing"><Sign name="sparkle" size={33} /><p>{t('feed.empty')}</p><button type="button" className="button" onClick={() => here.open('write')}>{t('member.write')}</button></div>) : <Stream posts={posts} more={more ? () => void more() : null} />}
      {unread > 0 && <p className="quiet is-middle">{t('feed.unread', { count: unread })}</p>}</div></Tab>;
}

/** The posts that were seen since the page is open: one that is further down than the first page is known from there. */
const met = new Map<string, One>();
/** One post with what the others said to it. */
export function Words({ garden, id }: { garden: string; id: number }) {
  const { t, language } = useWords(); const reason = useReason(); const members = useMembers(garden); const { data, error, again } = use<{ words: Word[]; /** The post itself. An app from before does not say it. */ post?: One | null }>('words', { garden, post: id }, (event) => event.type === 'words' || event.type === 'posts' || event.type === 'lists' || (event.type === 'marks' && event.post === id)); const { posts } = useStream('feed', data?.post ? [] : [garden]); const found = data?.post ?? posts.find((one) => one.post.id === id)?.post ?? met.get(pair(garden, id)); const kept = useRef<One | null>(null); if (found) kept.current = found; const post = found ?? kept.current; const [to, setTo] = useState<Word | null>(null); const [touched, setTouched] = useState<number | null>(null); const [wrong, setWrong] = useState<string | null>(null); const scroller = useRef<HTMLDivElement>(null); const words = data?.words ?? [];
  const say = (text: string) => { setWrong(null); const answers = to?.id; setTo(null); void call('word', { garden, post: id, text, ...(answers !== undefined ? { to: answers } : {}) }).then(again).then(() => { const place = scroller.current; if (place) place.scrollTo({ top: place.scrollHeight, behavior: 'smooth' }); }).catch((failed) => setWrong(failed instanceof LocalError ? failed.code : 'error')); };
  const nameOf = (word: Word) => (word.mine ? t('member.you') : called(members.get(word.author.address) ?? word.author));
  return <Tab name={t('tab.words')} fixed scroller={scroller} foot={<>{wrong && <p className="wrong" role="alert">{reason(wrong)}</p>}<Composer draft={`words ${garden} ${id}`} placeholder={t('words.say')} onSay={say} to={to ? { name: nameOf(to), onStop: () => setTo(null) } : null} /></>}>
    <div className="talk">{post ? <Post garden={garden} post={post} whole /> : data && <Waits />}{error && !data && <Nothing again={t('again')} onAgain={() => void again()}>{reason(error)}</Nothing>}
      <ol className="talk-list">{words.map((word) => { const answered = word.to !== null ? words.find((one) => one.id === word.to) : undefined; const open = touched === word.id && word.id !== undefined; return <Bubble key={word.id ?? word.pending} own={word.mine} among face={<Face who={members.get(word.author.address) ?? word.author} size={23} />} quote={answered ? { name: nameOf(answered), text: answered.text } : null} label={`${nameOf(word)}, ${moment(word.at, language, t)}: ${word.text}`} onTouch={word.id === undefined ? undefined : () => setTouched(open ? null : word.id ?? null)} note={word.failed ? <span className="is-warning">{reason(word.failed)}</span> : undefined}
        acts={open ? <><Press sign="word" label={t('words.answer')} size={19} onClick={() => { setTo(word); setTouched(null); }} /><Press sign="copy" label={t('copy')} size={19} onClick={() => { void navigator.clipboard?.writeText(word.text); setTouched(null); }} />{word.mine && <Press sign="cross" label={t('takeBack')} size={19} onClick={() => { setTouched(null); void call('post.remove', { garden, id: word.id }).then(again).catch(() => undefined); }} />}</> : null}>{word.text}</Bubble>; })}</ol></div></Tab>;
}

/** Which group something goes to. */
export function Groups({ chosen, onChoose, label }: { chosen: string | null; onChoose: (garden: string) => void; label: string }) { const { status } = useSession(); const running = useRunning(); const lines = (status?.gardens ?? []).filter((line) => running.includes(line.chain_id)); return <div className="groups" role="radiogroup" aria-label={label}>{lines.map((line) => <button key={line.chain_id} type="button" role="radio" aria-checked={line.chain_id === chosen} className="group" onClick={() => onChoose(line.chain_id)}><GroupFace garden={line} size={28} /><span>{line.name}</span></button>)}</div>; }
export function Write() {
  const { t } = useWords(); const here = useHere(); const reason = useReason(); const running = useRunning(); const draft = useDraft(); const garden = draft.garden && running.includes(draft.garden) ? draft.garden : running[0] ?? null; const [busy, setBusy] = useState(false); const [wrong, setWrong] = useState<string | null>(null); const files = useRef<HTMLInputElement>(null); const place = useRef<HTMLTextAreaElement>(null); const can = ready(draft) && garden !== null && !busy;
  useEffect(() => { if (window.matchMedia('(hover: hover)').matches) place.current?.focus({ preventScroll: true }); }, []); useEffect(() => { const field = place.current; if (field) { field.style.height = '0'; field.style.height = `${Math.max(78, field.scrollHeight)}px`; } }, [draft.text]);
  const send = async () => { if (!can || !garden) return; setBusy(true); setWrong(null); try { await share(garden); here.close(); } catch (error) { setWrong(error instanceof LocalError ? error.code : 'error'); setBusy(false); } };
  return <Tab name={t('tab.write')} signs={<><Press sign="page" label={t('write.file')} onClick={() => files.current?.click()} /><button type="button" className="press" aria-label={t('write.share')} title={t('write.share')} disabled={!can} onClick={() => void send()}><Duo name="send" on={can} /></button></>}>
    <div className="write"><Groups chosen={garden} onChoose={(next) => setDraft({ garden: next })} label={t('write.where')} /><textarea ref={place} value={draft.text} maxLength={5000} aria-label={t('write.text')} placeholder={t('write.text')} onChange={(event) => setDraft({ text: event.target.value })} />
      <input ref={files} type="file" multiple hidden onChange={(event) => { if (event.target.files?.length) take(event.target.files); event.target.value = ''; }} />
      {draft.chosen.length > 0 && <ul className="chosen">{draft.chosen.map((one) => <li key={one.id} className={one.url ? 'has-picture' : ''}>{one.url ? (one.file.type.startsWith('video/') ? <video src={one.url} muted /> : <img src={one.url} alt={one.file.name} />) : <span className="file"><Sign name="page" size={22} /><span className="file-words"><span>{one.file.name}</span></span></span>}{one.failed ? <small className="is-warning">{reason(one.failed)}</small> : !one.seed && <Waits />}<Press sign="cross" label={t('write.drop', { name: one.file.name })} size={18} onClick={() => drop(one.id)} /></li>)}</ul>}{wrong && <p className="wrong" role="alert">{reason(wrong)}</p>}</div></Tab>;
}

type Listed = { garden: string; list: List };
/** The cover of a list: the first picture in it, or its letter. */
function Cover({ list, garden }: Listed) { const { url } = useContent(list.cover ? objectPath(list.cover.object) : null); return url ? <span className="face is-cover" style={{ width: 36, height: 36 } as CSSProperties} aria-hidden="true"><img src={url} alt="" /></span> : <GroupFace garden={{ chain_id: `${garden} ${list.name}`, name: list.name }} className="is-cover" />; }
function useLists(gardens: readonly string[]) { const { data, error, loading, again } = useEach<{ lists: List[]; growing: { pending: string; name: string; failed: string | null }[] }>('lists', gardens, {}, (event) => event.type === 'lists' || event.type === 'posts'); return { lists: [...data].flatMap(([garden, answer]) => answer.lists.map((list) => ({ garden, list }))), growing: [...data].flatMap(([garden, answer]) => (answer.growing ?? []).map((one) => ({ garden, ...one }))), error, loading, again }; }
/** A new list: its name, and the group it belongs to where there are several. */
function NewList({ garden, onDone }: { garden: string | null; onDone: () => void }) { const { t } = useWords(); const running = useRunning(); const [name, setName] = useState(''); const [where, setWhere] = useState(garden ?? running[0] ?? null); const make = () => { if (name.trim() && where) void call('list.create', { garden: where, name: name.trim() }).then(onDone).catch(() => undefined); }; return <div className="new-list">{!garden && running.length > 1 && <Groups chosen={where} onChoose={setWhere} label={t('write.where')} />}<Field label={t('lists.new')} placeholder={t('lists.new')} value={name} onChange={setName} max={48} focus onEnter={make} end={<button type="button" className="press" aria-label={t('lists.make')} disabled={!name.trim()} onClick={make}><Duo name="send" on={name.trim() !== ''} size={20} /></button>} /></div>; }
export function Lists() {
  const { t } = useWords(); const here = useHere(); const { status } = useSession(); const running = useRunning(); const { lists, growing, loading } = useLists(running); const [makes, setMakes] = useState(false); const several = (status?.gardens.length ?? 0) > 1; const nameOf = (garden: string) => status?.gardens.find((line) => line.chain_id === garden)?.name ?? '';
  return <Tab name={t('tab.lists')} signs={<Press sign={<span className={`turning${makes ? ' is-on' : ''}`}><Sign name="plus" /><Sign name="cross" /></span>} label={t('lists.new')} onClick={() => setMakes(!makes)} />}>{makes && <NewList garden={null} onDone={() => setMakes(false)} />}
    {lists.length + growing.length === 0 ? loading ? <Waits /> : !makes && <Nothing sign="pin">{t('lists.empty')}</Nothing> : <ul className="rows">{lists.map((one) => <Row key={pair(one.garden, one.list.id)} face={<Cover {...one} />} title={one.list.name} line={`${t('lists.count', { count: one.list.count })}${several ? ` \u00b7 ${nameOf(one.garden)}` : ''}`} end={<Sign name="tip" size={17} />} onClick={() => here.open('list', pair(one.garden, one.list.id))} />)}{growing.map((one) => <Row key={one.pending} face={<GroupFace garden={{ chain_id: one.name, name: one.name }} className="is-cover" />} title={one.name} line={one.failed ? t('error.error') : t('post.growing')} />)}</ul>}</Tab>;
}
export function OneList({ garden, id }: { garden: string; id: number }) {
  const { t } = useWords(); const here = useHere(); const reason = useReason(); const { lists } = useLists([garden]); const list = lists.find((one) => one.list.id === id)?.list; const { posts, more: next, error, loading, again } = useStream('list', [garden], { id }); const [more, setMore] = useState(false); useEvents((event) => { if (event.type === 'gone') again(event.garden); });
  return <Tab name={list?.name ?? t('tab.list')} signs={<Press sign="gear" label={t('list.more')} on={more} onClick={() => setMore(!more)} />}>{more && <div className="lines"><Twice label={t('list.remove')} sure={t('sure')} onYes={() => void call('post.remove', { garden, id }).then(() => here.close()).catch(() => undefined)} /></div>}
    <div className="stream">{posts.length ? <Stream posts={posts} more={next ? () => void next() : null} /> : error ? <Nothing again={t('again')} onAgain={() => again()}>{reason(error)}</Nothing> : loading ? <Waits /> : <Nothing sign="pin">{t('list.empty')}</Nothing>}</div></Tab>;
}
/** Into which lists something is put: each is a flower that opens. */
export function Pick({ garden, id }: { garden: string; id: number }) {
  const { t } = useWords(); const { lists, loading, again } = useLists([garden]); const [makes, setMakes] = useState(false); const [turned, setTurned] = useState<Record<number, boolean>>({}); useEffect(() => { setTurned({}); }, [lists.map((one) => one.list.posts.length).join()]);
  const turn = (list: List) => { const on = turned[list.id] ?? list.posts.includes(id); setTurned((all) => ({ ...all, [list.id]: !on })); void call(on ? 'list.remove' : 'list.add', { garden, list: list.id, post: id }).then(() => again()).catch(() => setTurned((all) => ({ ...all, [list.id]: on }))); };
  return <Tab name={t('post.toList')} signs={<Press sign={<span className={`turning${makes ? ' is-on' : ''}`}><Sign name="plus" /><Sign name="cross" /></span>} label={t('lists.new')} onClick={() => setMakes(!makes)} />}>{makes && <NewList garden={garden} onDone={() => setMakes(false)} />}
    {!lists.length ? loading ? <Waits /> : !makes && <Nothing sign="pin">{t('lists.empty')}</Nothing> : <div className="lines is-tall">{lists.map((one) => <Line key={one.list.id} face={<Cover {...one} />} label={one.list.name} on={turned[one.list.id] ?? one.list.posts.includes(id)} onClick={() => turn(one.list)} />)}</div>}</Tab>;
}
