/** Chats: what is said is on the phones of the members it is said to, and nowhere else. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { call, messagePath } from './local';
import { called, clock, Empty, Menu, Panel, Person, Press, Reason, Shown, Title, Top, Trouble, Twice, useDoing, useMembers, Waiting, type Choice } from './bits';
import { calm } from '../own/paint';
import { Sign } from '../own/Sign';
import { Bar } from './Bar';
import { ring } from './Call';
import { Film, Passing } from './Film';
import { plant, recorder } from './media';
import { WRITTEN } from './l10n';
import { useHere } from './Nest';
import { Nick } from './People';
import { changed, use } from './session';
import type { Chat, Conversation, Message, Person as Somebody } from './types';
import { day, moment, useWords } from './words';

export const names = (people: Somebody[]) => people.map(called).join(', ');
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

function Row({ chat, chosen, choosing, onChoose }: { chat: Chat; chosen: boolean; choosing: boolean; onChoose: () => void }) {
  const { t, language } = useWords(); const here = useHere(); const { wasHeld, ...hold } = useHeld(onChoose); const news = chat.unread > 0 || chat.marked; const last = chat.last;
  return <li className={`row${chosen ? ' is-on' : ''}${news ? ' has-news' : ''}`}><button type="button" className="row-main" aria-pressed={choosing ? chosen : undefined} {...hold} onClick={() => { if (wasHeld()) return; if (choosing) onChoose(); else here.open('chat', chat.session); }}
    onKeyDown={(event) => { if (event.key === ' ' || event.key === 'ContextMenu') { event.preventDefault(); onChoose(); } }}>
    {chat.with[0] && <Person who={chat.with[0]} />}<span className="row-words"><strong>{names(chat.with)}</strong>{last && <span>{last.kind === 'text' ? last.text : t(`chat.${last.kind}`)}</span>}</span>
    <span className="row-end">{last && <time>{moment(last.at, language)}</time>}{news && <span className="garden-sr">{t('chat.unread', { count: Math.max(1, chat.unread) })}</span>}</span></button></li>;
}

export function Chats() {
  const { t } = useWords(); const here = useHere(); const { data, error, again } = use<{ chats: Chat[] }>('chats', {}, (event) => event.type === 'chats' || event.type === 'chat' || event.type === 'members');
  const [chosen, setChosen] = useState<string[]>([]); const { doing, error: refused, run } = useDoing();
  const all = data?.chats ?? []; const top = all.filter((chat) => chat.pinned); const rest = all.filter((chat) => !chat.pinned); const some = all.filter((chat) => chosen.includes(chat.session));
  const choose = (session: string) => { setChosen((now) => (now.includes(session) ? now.filter((other) => other !== session) : [...now, session])); };
  const each = (work: (chat: Chat) => Promise<unknown>) => void run(async () => { for (const chat of some) await work(chat); setChosen([]); await again(); });
  const row = (chat: Chat) => <Row key={chat.session} chat={chat} chosen={chosen.includes(chat.session)} choosing={some.length > 0} onChoose={() => choose(chat.session)} />;
  const pinned = some.length > 0 && some.every((chat) => chat.pinned); const quiet = some.length > 0 && some.every(muted); const start = () => here.open('people', 'chat');
  return <Panel top={some.length > 0 ? <header className="title" role="toolbar" aria-label={t('chats.chosen', { count: some.length })}><Press icon="cross" size={1} label={t('cancel')} onClick={() => setChosen([])} /><h2>{some.length}</h2><span className="top-signs">
      <Press icon="pin" label={t(pinned ? 'chat.unpin' : 'chat.pin')} lit={pinned} disabled={doing} onClick={() => each((chat) => call('chat.prefs', { session: chat.session, pinned: !pinned }))} />
      <Press icon="bell" label={t(quiet ? 'chat.unmute' : 'chat.mute')} lit={quiet} disabled={doing} onClick={() => each((chat) => call('chat.prefs', { session: chat.session, muted_until: quiet ? 0 : ALWAYS }))} />
      <Twice label={t('chat.delete')} sure={t('sure')} disabled={doing} onYes={() => each((chat) => call('chat.delete', { session: chat.session }))} /></span></header>
      : <Title title={t('tab.chats')}><Press icon="sparkle" label={t('chats.start')} onClick={start} /></Title>}>
    <Reason code={refused} />
    {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting /> : all.length === 0 ? <Empty text={t('chats.empty')}><button type="button" className="button" onClick={start}>{t('chats.start')}</button></Empty>
      : <>{top.length > 0 && <ul className="rows" aria-label={t('chats.pinned')}>{top.map(row)}</ul>}{top.length > 0 && rest.length > 0 && <span className="between" aria-hidden="true"><Sign name="cross" size={0.9} /></span>}<ul className="rows">{rest.map(row)}</ul></>}
  </Panel>;
}

/** How a message comes in: at once, or first as the symbols it travelled as. */
type Coming = { late: number; far: boolean } | null;
/** The ones a chat is entered with, at most, and how far they are apart. */
const ENTERED = 9; const APART = 70;

export function OneChat({ session }: { session: string }) {
  const here = useHere(); const { t, language } = useWords(); const { doing, error, run } = useDoing(); const members = useMembers();
  const chats = use<{ chats: Chat[] }>('chats', {}, (event) => event.type === 'chats' || event.type === 'chat'); const chat = chats.data?.chats.find((other) => other.session === session);
  const { data, error: gone, again } = use<Conversation>('chat.messages', { session }, (event) => (event.type === 'chat' && event.session === session) || event.type === 'members');
  const [page, setPage] = useState<'menu' | 'mute' | null>(null); const [naming, setNaming] = useState(false); const [to, setTo] = useState<Message | null>(null); const [picked, setPicked] = useState<string | null>(null); const [film, setFilm] = useState<string | null>(null);
  const [voice, setVoice] = useState<Awaited<ReturnType<typeof recorder>> | null>(null); const [since, setSince] = useState(0);
  const pictures = useRef<HTMLInputElement>(null); const files = useRef<HTMLInputElement>(null); const end = useRef<HTMLDivElement>(null);
  const messages = data?.messages; const last = messages?.at(-1)?.id;
  // Which messages this tab has shown already: whatever is not among them comes through the symbols.
  const known = useRef<Map<string, Coming> | null>(null);
  if (messages && typeof window !== 'undefined') {
    const quiet = calm(); const first = known.current === null; const all = (known.current ??= new Map<string, Coming>()); const from = messages.length - ENTERED;
    messages.forEach((message, i) => { if (!all.has(message.id)) all.set(message.id, quiet || (first && i < from) ? null : first ? { late: Math.max(0, i - Math.max(0, from)) * APART, far: false } : { late: 0, far: message.mine }); });
  }
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [last]);
  useEffect(() => () => voice?.cancel(), [voice]);
  useEffect(() => { if (!voice) return; const began = Date.now(); setSince(0); const tick = window.setInterval(() => setSince((Date.now() - began) / 1000), 500); return () => window.clearInterval(tick); }, [voice]);
  const days = useMemo(() => { const all: { day: string; messages: Message[] }[] = []; for (const message of messages ?? []) { const name = day(message.at, language); if (all.at(-1)?.day !== name) all.push({ day: name, messages: [] }); all.at(-1)?.messages.push(message); } return all; }, [messages, language]);
  const people = data?.with ?? chat?.with ?? []; const byId = new Map((messages ?? []).map((message) => [message.id, message])); const one = people.length === 1 ? people[0] : null; const theirs = one ? members.get(one.address) : undefined;
  const said = (message: Message) => (message.kind === 'text' ? message.text : t(`chat.${message.kind}`));
  const whose = (message: Message) => (message.mine ? t('member.you') : called(people.find((who) => who.address === message.sender) ?? { address: message.sender }));
  const answer = to ? { to: to.id } : {};
  const attach = (file: Blob, kind: 'voice' | 'image' | 'file', name = '') => void run(async () => { const seed = await plant(file); await call('chat.attach', { session, upload: seed.upload, kind, type: seed.type, name, ...answer }); setTo(null); await again(); });
  const chose = (list: FileList | null) => { for (const file of list ?? []) attach(file, file.type.startsWith('image/') ? 'image' : 'file', file.name); };
  const prefs = (more: Record<string, unknown>) => void run(async () => { await call('chat.prefs', { session, ...more }); await chats.again(); setPage(null); });
  const block = () => void run(async () => { if (!one) return; await call('block', { address: one.address }); setPage(null); changed('members'); changed('chats'); });
  const later = (seconds: number) => () => prefs({ muted_until: Math.floor(Date.now() / 1000) + seconds }); const all = people.map((who) => who.address);
  const pages: Record<'menu' | 'mute', Choice[]> = {
    menu: [
      ...(one ? [{ icon: 'pencil', label: t('chat.nick'), on: () => { setPage(null); setNaming(true); } } satisfies Choice] : []),
      { icon: 'bell', label: t(chat && muted(chat) ? 'chat.unmute' : 'chat.mute'), on: () => (chat && muted(chat) ? prefs({ muted_until: 0 }) : setPage('mute')) },
      { icon: 'word', label: t('chat.mark'), on: () => { prefs({ unread: true }); here.close(); } },
      { icon: 'pin', label: t(chat?.pinned ? 'chat.unpin' : 'chat.pin'), on: () => prefs({ pinned: !chat?.pinned }) },
      one ? { icon: 'shut', label: t('chat.block'), danger: true, on: block } : { icon: 'shovel', label: t('chat.delete'), danger: true, on: () => void run(async () => { await call('chat.delete', { session }); here.close(); }) },
    ],
    mute: [{ icon: 'clock', label: t('chat.hour'), on: later(3600) }, { icon: 'clock', label: t('chat.hours'), on: later(8 * 3600) }, { icon: 'clock', label: t('chat.day'), on: later(24 * 3600) }, { icon: 'bell', label: t('chat.always'), on: () => prefs({ muted_until: ALWAYS }) }],
  };
  const about = (message: Message): Choice[] => [
    { icon: 'word', label: t('words.answer'), on: () => { setTo(message); setPicked(null); } },
    ...(message.kind === 'text' ? [{ icon: 'copy', label: t('copy'), on: () => { void navigator.clipboard?.writeText(message.text); setPicked(null); } } satisfies Choice] : []),
    { icon: 'take', label: t(film === message.id ? 'film.hide' : 'film.show'), on: () => { setFilm(film === message.id ? null : message.id); setPicked(null); } },
    ...(message.mine ? [{ icon: 'shovel', label: t('chat.unsay'), danger: true, on: () => { setPicked(null); void run(async () => { await call('chat.unsay', { session, id: message.id }); await again(); }); } } satisfies Choice] : []),
  ];
  const unblock = () => void run(async () => { if (!theirs) return; await call('unblock', { address: theirs.address }); changed('members'); changed('chats'); });
  if (gone === 'no_chat') return <Panel top={<Title title={t('tab.chat')} />}><Trouble code="no_chat" /></Panel>;
  const top = naming && one ? <header className="top"><Nick who={one} onDone={() => { setNaming(false); void again(); void chats.again(); }} /></header> : <Top who={one ?? people[0]} title={names(people)} onTitle={one ? () => here.open('member', one.address) : undefined}>
    {!theirs?.blocked && <><Press icon="bell" label={t('call.sound')} onClick={() => ring(all, false, here.tab)} /><Press icon="eye" label={t('call.picture')} onClick={() => ring(all, true, here.tab)} />
      <span className="gear"><Press icon="gear" label={t('chat.more')} on={page !== null} onClick={() => setPage(page ? null : 'menu')} />{page && <Menu key={page} label={t('chat.more')} choices={pages[page]} onClose={() => setPage(null)} />}</span></>}</Top>;
  const low = theirs?.blocked ? <p className="actions"><button type="button" className="button" disabled={doing} onClick={unblock}>{t('chat.unblock')}</button></p> : <Bar placeholder={t('chat.placeholder')} doing={doing} answering={to ? { name: whose(to), text: said(to), onClear: () => setTo(null) } : null}
    choices={[{ icon: 'eye', label: t('chat.media'), on: () => pictures.current?.click() }, { icon: 'page', label: t('chat.files'), on: () => files.current?.click() }, { icon: 'bell', label: t('chat.voice'), on: () => void run(async () => setVoice(await recorder())) }]}
    onSend={(text) => run(async () => { await call('chat.send', { session, text, ...answer }); setTo(null); await again(); })}
    instead={voice ? <p className="recording" role="status"><span>{clock(since)}</span><button type="button" className="link" onClick={() => { voice.cancel(); setVoice(null); }}>{t('cancel')}</button></p> : undefined}
    onInstead={() => void run(async () => { const sound = await voice?.stop(); setVoice(null); if (sound) attach(sound, 'voice'); })} />;
  return <Panel className="is-full is-talk" top={top} low={low}>
    <div className="said" role="log" aria-live="polite">{!data && <Waiting />}
      {days.map((one_) => <section key={one_.day} aria-label={one_.day}><h3>{one_.day}</h3>{one_.messages.map((message) => <Bubble key={message.id} message={message} session={session} coming={known.current?.get(message.id) ?? null} words={said(message)} who={people.length > 1 && !message.mine ? whose(message) : null} to={message.to ? byId.get(message.to) : undefined} toLine={message.to ? (byId.has(message.to) ? `${whose(byId.get(message.to)!)}: ${said(byId.get(message.to)!)}` : t('chat.goneOne')) : null}
        onPick={() => setPicked(picked === message.id ? null : message.id)} menu={picked === message.id ? <Menu label={t('chat.message')} choices={about(message)} onClose={() => setPicked(null)} /> : null}>
        {message.kind === 'text' ? message.text : <Shown media={{ type: message.kind === 'voice' ? 'audio/webm' : message.type, width: 0, height: 0, name: message.text, bytes: message.bytes }} path={messagePath(session, message.id)} />}
        {film === message.id && <Film of={{ session, message: message.id }} />}</Bubble>)}</section>)}
      <Reason code={error} /><div ref={end} /></div>
    <input ref={pictures} type="file" accept="image/*,video/*" multiple hidden onChange={(event) => { chose(event.target.files); event.target.value = ''; }} /><input ref={files} type="file" multiple hidden onChange={(event) => { chose(event.target.files); event.target.value = ''; }} />
  </Panel>;
}

/** One message. Its time is there when it is touched, and so is what can be done with it. */
function Bubble({ message, session, coming, words, who, to, toLine, menu, onPick, children }: { message: Message; session: string; coming: Coming; words: string; who: string | null; to?: Message; toLine: string | null; menu: ReactNode; onPick: () => void; children: ReactNode }) {
  const { t, language } = useWords(); const { wasHeld, ...hold } = useHeld(onPick); const [through, setThrough] = useState(coming !== null);
  return <div className={`said-line${message.mine ? ' is-mine' : ''}${message.waiting ? ' is-waiting' : ''} is-${message.kind}${menu ? ' is-picked' : ''}${through ? ` is-coming${coming?.far ? ' is-far' : ''}` : ''}`} id={`m-${message.id.slice(-24)}`} style={through ? { '--late': `${coming?.late ?? 0}ms` } as CSSProperties : undefined} onAnimationEnd={(event) => { if (event.animationName === 'said') setThrough(false); }}>
    {who && <span className="said-who">{who}</span>}
    {toLine && <button type="button" className="said-to" onClick={() => to && document.getElementById(`m-${to.id.slice(-24)}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}>{toLine}</button>}
    <div className="said-body">{through && <Passing text={words} of={message.kind === 'text' ? null : { session, message: message.id }} />}<div className="bubble" {...hold} onClick={(event) => { if (!wasHeld() && !(event.target as HTMLElement).closest('button, a, input, video')) onPick(); }}>{children}</div></div>
    <button type="button" className="said-more" aria-label={t('chat.message')} aria-expanded={menu !== null} onClick={onPick}><time>{message.waiting ? t('chat.waiting') : new Intl.DateTimeFormat(WRITTEN[language], { hour: '2-digit', minute: '2-digit' }).format(new Date(message.at))}</time></button>
    {menu}
  </div>;
}
