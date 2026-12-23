/** Chats: what is said is on the phones of the members it is said to, and nowhere else. The sixth button, with the ones that matter kept on top. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { call, messagePath } from './local';
import { Add, Avatar, called, clock, Empty, Menu, Press, Reason, Shell, Shown, Trouble, useDoing, Waiting, type Choice, type Standing } from './bits';
import { Bar } from './Bar';
import { ring } from './Call';
import { close, open } from './columns';
import { Film } from './Film';
import { Icon } from './Icon';
import { plant, recorder } from './media';
import { Nick } from './People';
import { changed, use } from './session';
import type { Chat, Conversation, Member, Message, Person } from './types';
import { day, moment, useWords } from './words';

export const names = (people: Person[]) => people.map(called).join(', ');
const muted = (chat: Pick<Chat, 'muted_until'>) => chat.muted_until * 1000 > Date.now();
/** Muted until it is unmuted: as far as the app counts. */
const ALWAYS = 4_102_444_800;
/** How long a finger rests on something to choose it. */
const REST_MS = 450;

/** Hold something, or press it with the other button, to choose it. */
function useHeld(on: () => void) {
  const timer = useRef(0); const held = useRef(false);
  const stop = () => window.clearTimeout(timer.current);
  return {
    onPointerDown: () => { held.current = false; stop(); timer.current = window.setTimeout(() => { held.current = true; on(); }, REST_MS); }, onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onContextMenu: (event: { preventDefault: () => void }) => { event.preventDefault(); stop(); if (!held.current) { held.current = true; on(); } },
    /** Whether the press that ends now was a hold, and so is no press. */
    wasHeld: () => { const was = held.current; held.current = false; return was; },
  };
}

function Line({ chat }: { chat: Chat }) {
  const { t } = useWords(); const last = chat.last;
  return <>{!last ? t('chat.new') : last.kind === 'text' ? last.text : t(`chat.${last.kind}`)}</>;
}

function Row({ chat, chosen, choosing, onChoose }: { chat: Chat; chosen: boolean; choosing: boolean; onChoose: () => void }) {
  const { t, language } = useWords(); const { wasHeld, ...hold } = useHeld(onChoose); const news = chat.unread > 0 || chat.marked;
  return <button type="button" className={`row${chosen ? ' is-on' : ''}${news ? ' has-news' : ''}`} aria-pressed={choosing ? chosen : undefined} {...hold} onClick={() => { if (wasHeld()) return; if (choosing) onChoose(); else open('chat', chat.session); }}
    onKeyDown={(event) => { if (event.key === ' ' || event.key === 'ContextMenu') { event.preventDefault(); onChoose(); } }}>
    {chat.with[0] && <Avatar who={chat.with[0]} />}<span className="row-words"><strong>{names(chat.with)}</strong><span><Line chat={chat} /></span></span>
    <span className="row-end">{chat.last && <time>{moment(chat.last.at, language)}</time>}{news ? <b className="news" aria-label={t('chat.unread', { count: Math.max(1, chat.unread) })}>{chat.unread || ''}</b> : muted(chat) && <Icon name="bell-short" />}</span></button>;
}

export function Chats({ column, one }: Standing) {
  const { t } = useWords(); const { data, error, again } = use<{ chats: Chat[] }>('chats', {}, (event) => event.type === 'chats' || event.type === 'chat' || event.type === 'members');
  const [chosen, setChosen] = useState<string[]>([]); const [sure, setSure] = useState(false); const { doing, error: refused, run } = useDoing();
  const all = data?.chats ?? []; const top = all.filter((chat) => chat.pinned); const rest = all.filter((chat) => !chat.pinned); const some = all.filter((chat) => chosen.includes(chat.session));
  const choose = (session: string) => { setSure(false); setChosen((now) => (now.includes(session) ? now.filter((other) => other !== session) : [...now, session])); };
  const each = (work: (chat: Chat) => Promise<unknown>) => void run(async () => { for (const chat of some) await work(chat); setChosen([]); setSure(false); await again(); });
  const row = (chat: Chat) => <Row key={chat.session} chat={chat} chosen={chosen.includes(chat.session)} choosing={some.length > 0} onChoose={() => choose(chat.session)} />;
  const pinned = some.length > 0 && some.every((chat) => chat.pinned); const quiet = some.length > 0 && some.every(muted);
  return <Shell {...{ column, one }} label={t('column.chats')} add={<Add label={t('chats.start')} onClick={() => open('people', 'chat')} />}>
    {some.length > 0 && <div className="tools" role="toolbar" aria-label={t('chats.chosen', { count: some.length })}>
      <Press icon="pin" label={t(pinned ? 'chat.unpin' : 'chat.pin')} disabled={doing} onClick={() => each((chat) => call('chat.prefs', { session: chat.session, pinned: !pinned }))} />
      <Press icon="bell" label={t(quiet ? 'chat.unmute' : 'chat.mute')} disabled={doing} onClick={() => each((chat) => call('chat.prefs', { session: chat.session, muted_until: quiet ? 0 : ALWAYS }))} />
      <Press icon="cross" label={t('cancel')} onClick={() => setChosen([])} />
      <Press icon="shovel" label={t('chat.delete')} disabled={doing} onClick={() => setSure(true)} /></div>}
    {sure && <div className="sure"><p>{t('chat.deleteSure')}</p><p className="actions is-middle"><button type="button" className="button is-danger" disabled={doing} onClick={() => each((chat) => call('chat.delete', { session: chat.session }))}>{t(doing ? 'working' : 'chat.delete')}</button><button type="button" className="button" onClick={() => setSure(false)}>{t('cancel')}</button></p></div>}
    <Reason code={refused} />
    {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : all.length === 0 ? <Empty text={t('chats.empty')}><button type="button" className="button" onClick={() => open('people', 'chat')}>{t('chats.start')}</button></Empty>
      : <>{top.length > 0 && <><div className="rows" role="group" aria-label={t('chats.pinned')}>{top.map(row)}</div>{rest.length > 0 && <div className="between"><Icon name="cross" /></div>}</>}<div className="rows">{rest.map(row)}</div></>}
  </Shell>;
}

type Page = 'menu' | 'mute' | 'block' | null;

export function OneChat({ column, one }: Standing) {
  const session = column.rest; const { t, language } = useWords(); const { doing, error, run } = useDoing();
  const chats = use<{ chats: Chat[] }>('chats', {}, (event) => event.type === 'chats' || event.type === 'chat'); const chat = chats.data?.chats.find((other) => other.session === session);
  const { data, error: gone, again } = use<Conversation>('chat.messages', { session }, (event) => (event.type === 'chat' && event.session === session) || event.type === 'members');
  const members = use<{ members: Member[] }>('members', {}, (event) => event.type === 'members');
  const [page, setPage] = useState<Page>(null); const [naming, setNaming] = useState(false); const [to, setTo] = useState<Message | null>(null); const [picked, setPicked] = useState<string | null>(null); const [film, setFilm] = useState<string | null>(null);
  const [voice, setVoice] = useState<Awaited<ReturnType<typeof recorder>> | null>(null); const [since, setSince] = useState(0);
  const pictures = useRef<HTMLInputElement>(null); const files = useRef<HTMLInputElement>(null); const end = useRef<HTMLDivElement>(null);
  const messages = data?.messages; const count = messages?.length ?? 0; const last = messages?.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [last]);
  useEffect(() => () => voice?.cancel(), [voice]);
  useEffect(() => { if (!voice) return; const began = Date.now(); setSince(0); const tick = window.setInterval(() => setSince((Date.now() - began) / 1000), 500); return () => window.clearInterval(tick); }, [voice]);
  const days = useMemo(() => { const all: { day: string; messages: Message[] }[] = []; for (const message of messages ?? []) { const name = day(message.at, language); if (all.at(-1)?.day !== name) all.push({ day: name, messages: [] }); all.at(-1)?.messages.push(message); } return all; }, [messages, language]);
  const people = data?.with ?? chat?.with ?? []; const byId = new Map((messages ?? []).map((message) => [message.id, message]));
  const theirs = members.data?.members.find((member) => people.length === 1 && member.address === people[0].address);
  const said = (message: Message) => (message.kind === 'text' ? message.text : t(`chat.${message.kind}`));
  const whose = (message: Message) => (message.mine ? t('member.you') : called(people.find((who) => who.address === message.sender) ?? { address: message.sender }));
  const answer = to ? { to: to.id } : {};
  const attach = (file: Blob, kind: 'voice' | 'image' | 'file', name = '') => void run(async () => { const seed = await plant(file); await call('chat.attach', { session, upload: seed.upload, kind, type: seed.type, name, ...answer }); setTo(null); await again(); });
  const chose = (list: FileList | null) => { for (const file of list ?? []) attach(file, file.type.startsWith('image/') ? 'image' : 'file', file.name); };
  const prefs = (more: Record<string, unknown>) => void run(async () => { await call('chat.prefs', { session, ...more }); await chats.again(); setPage(null); });
  const block = (all: boolean) => void run(async () => { if (all) await call('chat.delete', { session }); await call('block', { address: people[0].address }); setPage(null); changed('members'); changed('chats'); if (all) close('chat', session); });
  const later = (seconds: number) => () => prefs({ muted_until: Math.floor(Date.now() / 1000) + seconds });
  // The menu of the design, and the ones behind two of its lines.
  const pages: Record<Exclude<Page, null>, Choice[]> = {
    menu: [
      ...(people.length === 1 ? [{ label: t('chat.nick'), on: () => { setPage(null); setNaming(true); } }] : []),
      { label: t(chat && muted(chat) ? 'chat.unmute' : 'chat.mute'), on: () => (chat && muted(chat) ? prefs({ muted_until: 0 }) : setPage('mute')) },
      { label: t('chat.mark'), on: () => { prefs({ unread: true }); close('chat', session); } },
      { label: t(chat?.pinned ? 'chat.unpin' : 'chat.pin'), on: () => prefs({ pinned: !chat?.pinned }) },
      { label: t('call.sound'), on: () => { setPage(null); ring(people.map((who) => who.address), false); } }, { label: t('call.picture'), on: () => { setPage(null); ring(people.map((who) => who.address), true); } },
      ...(people.length === 1 ? [{ label: t('chat.block'), danger: true, on: () => setPage('block') }] : [{ label: t('chat.delete'), danger: true, on: () => void run(async () => { await call('chat.delete', { session }); close('chat', session); }) }]),
    ],
    mute: [{ label: t('chat.hour'), on: later(3600) }, { label: t('chat.hours'), on: later(8 * 3600) }, { label: t('chat.day'), on: later(24 * 3600) }, { label: t('chat.always'), on: () => prefs({ muted_until: ALWAYS }) }],
    block: [{ label: t('chat.blockAll'), danger: true, on: () => block(true) }, { label: t('chat.block'), danger: true, on: () => block(false) }],
  };
  const about = (message: Message): Choice[] => [
    { label: t('words.answer'), on: () => { setTo(message); setPicked(null); } },
    ...(message.kind === 'text' ? [{ label: t('copy'), on: () => { void navigator.clipboard?.writeText(message.text); setPicked(null); } }] : []),
    { label: t(film === message.id ? 'film.hide' : 'film.show'), on: () => { setFilm(film === message.id ? null : message.id); setPicked(null); } },
    ...(message.mine ? [{ label: t('chat.unsay'), danger: true, on: () => { setPicked(null); void run(async () => { await call('chat.unsay', { session, id: message.id }); await again(); }); } }] : []),
  ];
  if (gone === 'no_chat') return <Shell {...{ column, one }} paper label={t('column.chat')}><Empty text={t('error.no_chat')} /></Shell>;
  return <Shell {...{ column, one }} paper label={names(people) || t('column.chat')}
    bar={<Bar placeholder={t('chat.placeholder')} doing={doing} disabled={theirs?.blocked ? t('chat.blockedBar') : null} answering={to ? { name: whose(to), text: said(to), onClear: () => setTo(null) } : null}
      choices={[{ label: t('chat.media'), on: () => pictures.current?.click() }, { label: t('chat.files'), on: () => files.current?.click() }, { label: t('chat.voice'), on: () => void run(async () => setVoice(await recorder())) }]}
      onSend={(text) => run(async () => { await call('chat.send', { session, text, ...answer }); setTo(null); await again(); })}
      instead={voice ? <p className="recording" role="status"><span>{t('chat.recording')} {clock(since)}</span><button type="button" className="link" onClick={() => { voice.cancel(); setVoice(null); }}>{t('cancel')}</button></p> : undefined}
      onInstead={() => void run(async () => { const sound = await voice?.stop(); setVoice(null); if (sound) attach(sound, 'voice'); })} />}>
    <header className="head is-stuck">{naming && people[0] ? <Nick who={people[0]} onDone={() => { setNaming(false); void again(); void chats.again(); }} /> : <><button type="button" className="head-who" disabled={people.length !== 1} onClick={() => people[0] && open('member', people[0].address)}>{people[0] && <Avatar who={people[0]} />}<strong>{names(people)}</strong></button>
      <span className={`gear${page ? ' is-open' : ''}`}><Press icon="gear" label={t('chat.more')} on={page !== null} onClick={() => setPage(page ? null : theirs?.blocked ? 'block' : 'menu')} />
        {page && <Menu key={page} label={t('chat.more')} choices={theirs?.blocked ? [{ label: t('chat.unblock'), on: () => void run(async () => { await call('unblock', { address: theirs.address }); setPage(null); changed('members'); changed('chats'); }) }] : pages[page]} onClose={() => setPage(null)} />}</span></>}</header>
    <div className="talk-said" role="log" aria-live="polite">{!data && <Waiting label={t('feed.reading')} />}
      {data && count === 0 && <p className="quiet is-middle">{t('chat.begin')}</p>}
      {days.map((one_) => <section key={one_.day} aria-label={one_.day}><h3>{one_.day}</h3>{one_.messages.map((message) => <Bubble key={message.id} message={message} who={people.length > 1 && !message.mine ? whose(message) : null} to={message.to ? byId.get(message.to) : undefined} toLine={message.to ? (byId.has(message.to) ? `${whose(byId.get(message.to)!)}: ${said(byId.get(message.to)!)}` : t('chat.goneOne')) : null}
        onPick={() => setPicked(picked === message.id ? null : message.id)} menu={picked === message.id ? <Menu label={t('chat.message')} choices={about(message)} onClose={() => setPicked(null)} /> : null}>
        {message.kind === 'text' ? message.text : <Shown media={{ type: message.kind === 'voice' ? 'audio/webm' : message.type, width: 0, height: 0, name: message.text, bytes: message.bytes }} path={messagePath(session, message.id)} />}
        {film === message.id && <Film of={{ session, message: message.id }} />}</Bubble>)}</section>)}
      <Reason code={error} /><div ref={end} /></div>
    <input ref={pictures} type="file" accept="image/*,video/*" multiple hidden onChange={(event) => { chose(event.target.files); event.target.value = ''; }} /><input ref={files} type="file" multiple hidden onChange={(event) => { chose(event.target.files); event.target.value = ''; }} />
  </Shell>;
}

/** One message. Its time is there when it is touched, and so is what can be done with it. */
function Bubble({ message, who, to, toLine, menu, onPick, children }: { message: Message; who: string | null; to?: Message; toLine: string | null; menu: ReactNode; onPick: () => void; children: ReactNode }) {
  const { t, language } = useWords(); const { wasHeld, ...hold } = useHeld(onPick);
  return <div className={`said-line${message.mine ? ' is-mine' : ''}${message.waiting ? ' is-waiting' : ''} is-${message.kind}${menu ? ' is-picked' : ''}`} id={`m-${message.id.slice(-24)}`}>
    {who && <span className="said-who">{who}</span>}
    {toLine && <button type="button" className="said-to" onClick={() => to && document.getElementById(`m-${to.id.slice(-24)}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}>{toLine}</button>}
    <div className="bubble" {...hold} onClick={(event) => { if (!wasHeld() && !(event.target as HTMLElement).closest('button, a, input, video')) onPick(); }}>{children}</div>
    <button type="button" className="said-more" aria-label={t('chat.message')} aria-expanded={menu !== null} onClick={onPick}><time>{message.waiting ? t('chat.waiting') : new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' }).format(new Date(message.at))}</time></button>
    {menu}
  </div>;
}
