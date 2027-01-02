/**
 * A conversation: of two, or of everybody in a group. What is sent is seen on
 * its way: it becomes twenty-four codes, the machine makes one picture of them, and
 * when it has gone it stands there as words again.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { calm } from '../own/paint.ts';
import { aim, type Rig } from '../own/living.ts';
import { HEAD, Meadow } from '../own/Meadow.tsx';
import { Duo, Sign } from '../own/Sign.tsx';
import { Film, Nothing, Rests, TakenLine, Voice, Waits } from './bits';
import { startCall, useCallOf, useInAnyCall } from './Call';
import { Codes, Gather } from './Codes';
import { waitsFor as staysThere } from './Coming';
import { goesBy } from './columns';
import { goOn } from './drafts';
import { arrived, asks, became, change, flies, fly, flyingIn, goAlong, letGoOf, compared, onWay, standing as placeOf, unseen, useFlying, type Flying } from './flying';
import { isGame, play, usePlaying } from './game';
import { useHeld } from './held';
import { messagePath, call, isOffline, LocalError } from './local';
import { plant, tooLarge } from './media';
import { pictured } from './Picture';
import { called, Face, flowerOf, useContent, useGarden, useKnown, useMe, useMembers } from './People';
import { foresee, hear, settled, use, useEvents, useSession } from './session';
import { Bubble, Composer, DayLine, Writing } from './Speak';
import { Press, Tab, useHere } from './Tab';
import { pair, renamed } from './tabs';
import { canTalk } from './talk';
import type { Conversation, Message, Person } from './types';
import { clockOf, dayOf, sameDay, useReason, useWords, wholeDate } from './words';
import { useUpdate } from './update';
import { useInCall, useWriting, writes, wrote } from './writes';

/** How long a word is still a word before it becomes its codes, in seconds. */
const FLIES = 0.5;
/** How large the codes of a message are: a few words need less room than a picture, a film or a file. */
const FEW = 150; const LARGE = 240;
/** So often it is looked whether what was sent is there already, where nothing tells of it, and how long after its way was cut off, in milliseconds. So often it is sent anew by itself. */
const LOOKS = 3000; const CUT = [500, 1000, 1500]; const TURNS = 2;
/** What still waits after so long is said to be on its way. */
const LASTS = 5000;
const pause = (long: number) => new Promise((done) => { window.setTimeout(done, long); });
const LINK = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;
/** Words, and the addresses in them as links. */
const said = (text: string): ReactNode => { const parts = text.split(LINK); return parts.length === 1 ? text : parts.map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part.replace(/^https?:\/\//, '')}</a> : part)); };

/** Whether this app cannot open it: a later one wrote it. An app from before says of what a message only names that it is empty. */
const shut = (message: Message) => message.kind === 'later' || (message.kind !== 'text' && !message.bytes && !message.object && !message.empty);
/** What stands in its place, and the way to the app that opens it. */
function Shut() { const { t } = useWords(); const update = useUpdate(); return <span className="is-shut"><span>{t(update ? 'chat.shut' : 'chat.broken')}</span>{update && <a href={update.file} download>{t('chats.get', { version: update.version })}</a>}</span>; }

/** The picture, the voice or the file of a message. What somebody out on the land sends stays with them until it is asked for. */
function Carried({ message, session, out, onOpen }: { message: Message; session: string; out: boolean; onOpen: (ratio?: number) => void }) {
  const { t } = useWords(); const [wanted, setWanted] = useState(false); const path = messagePath(session, message.id); const film = message.type.startsWith('video/'); const rests = out && staysThere(message.bytes, message.away, out) && !wanted; const { url, error } = useContent(message.kind === 'file' || film || rests ? null : path, message.object);
  if (message.kind === 'image' && film) return <Film path={path} object={message.object} name={message.text} bytes={message.bytes} away={message.away} out={out} className="shown-picture" />;
  if (rests && (message.kind === 'image' || message.kind === 'voice')) return <Rests of={message.id} voice={message.kind === 'voice'} bytes={message.bytes} onWant={() => setWanted(true)} />;
  if (message.kind === 'file') return <TakenLine path={path} object={message.object} name={message.text || t('chat.file')} bytes={message.bytes} />;
  if (message.kind === 'voice') return url ? <Voice url={url} of={message.id} plays={wanted} /> : <span className="quiet">{error ? t('media.away') : t('waiting')}</span>;
  if (message.kind === 'image') return url ? <button type="button" className="shown-picture" aria-label={t('media.open')} onClick={(event) => { const one = event.currentTarget.querySelector('img'); onOpen(one?.naturalHeight ? one.naturalWidth / one.naturalHeight : undefined); }}><img src={url} alt={message.text} /></button> : <span className="shown-picture is-empty">{error && t('media.away')}</span>;
  return null;
}

const opening = new Map<string, Promise<string>>();
/**
 * The chat with somebody, which comes to be with the first word: once, however
 * much is said at the same time. The app has it before the other phone has
 * answered, and tells of it: for that one, which may be away or on a slow way,
 * nobody waits here.
 */
function chatWith(garden: string, address: string): Promise<string> {
  const name = pair(garden, address); const before = opening.get(name); if (before) return before;
  const now = new Promise<string>((done, no) => {
    const deaf = hear((event) => { const { session } = event; if (event.type !== 'chat' || !session || (event.garden && event.garden !== garden)) return; call<Conversation>('chat.messages', { garden, session }).then((all) => { if (all.with.length === 1 && all.with[0].address === address) done(session); }, () => undefined); });
    call<{ session: string }>('chat.open', { garden, with: [address] }).then(({ session }) => done(session), no).finally(deaf);
  });
  const over = () => { opening.delete(name); }; opening.set(name, now); now.then(over, over); return now;
}
/** Whether something has been the same for so long. */
function useLasting(what: string | null, long: number): boolean { const [lasts, setLasts] = useState<string | null>(null); useEffect(() => { if (what === null) return; const timer = window.setTimeout(() => setLasts(what), long); return () => window.clearTimeout(timer); }, [what, long]); return what !== null && lasts === what; }

/** A chat in which nobody has said anything. */
const BEGINS: Conversation = { with: [], messages: [] };
type Props = { garden: string; /** The session of two; a group has one for whoever is there now. */ session: string | null; group: boolean; /** What stands over it. */ over?: ReactNode; /** What stands over the place to write in: something one can do now. */ now?: ReactNode; title: ReactNode; sub?: ReactNode; name: string; face?: ReactNode; signs: ReactNode; onTitle?: () => void; onSaid?: (message: Message) => void; draft: string; /** Nothing was said yet: with whom it begins, and who is told what it is called then. */ begins?: { with: string; /** The chat, once the app has it. */ there: string | null; on: (session: string) => void } };
function Conversing({ garden, session, group, over, now, title, sub, name, face, signs, onTitle, onSaid, draft, begins }: Props) {
  const { t, language } = useWords(); const reason = useReason(); const here = useHere(); const known = useKnown(); const members = useMembers(garden); const me = useMe(); const scroller = useRef<HTMLDivElement>(null); const flying = useFlying(draft); const [touched, setTouched] = useState<string | null>(null); const [codes, setCodes] = useState<string | null>(null); const [answers, setAnswers] = useState<Message | null>(null); const { live, status } = useSession(); const out = status?.land?.chain_id === garden; const place = session ?? begins?.there ?? null;
  const { data: had, error, loading, again } = use<Conversation>(group ? 'talk' : place ? 'chat.messages' : null, group ? { garden } : { garden, session: place }, (event) => (event.type === 'chat' || event.type === 'talk') && (group ? !event.garden || event.garden === garden : event.session === place)); const data = begins ? BEGINS : had; /* The name both phones know the chat by, which may be another one than it was opened with. */ const named = group ? null : had?.session ?? session; const { here: writers, alone } = useWriting(garden, named, !begins); const playing = usePlaying(garden, alone); const messages = data?.messages ?? BEGINS.messages; const people = new Map((data?.with ?? []).map((one) => [one.address, one])); const who = (address: string): Person => members.get(address) ?? people.get(address) ?? known.get(address) ?? { address, name: null, about: '', avatar: null };
  // What was there when one came is not new.
  const old = useRef<Set<string> | null>(null); if (data && !old.current) old.current = new Set(data.messages.map((message) => message.id));
  const at = (message: Message) => message.session;
  // What flies is there already when the app has it: it is shown once. From then on it is said, whatever comes of the question it was sent with: that one is answered only after everybody was tried, and somebody may be away.
  const come = useMemo(() => became(flying, had?.messages ?? BEGINS.messages), [flying, had]); useEffect(() => { for (const [key, { id, sure }] of come) if (sure) arrived(key, id); }, [come]); const hidden = new Set(flying.filter((one) => !one.failed || come.get(one.key)?.sure).map((one) => come.get(one.key)?.id));
  const shown = messages.filter((message) => !hidden.has(placeOf(message)));
  // What still flies when the tab goes is sent all the same.
  useEffect(() => () => unseen(draft), [draft]);
  /** What the app has now. Whatever of it was still flying has arrived. */
  const look = async (at: string | null) => { const all = group || session ? await again() : at ? await foresee<Conversation>('chat.messages', { garden, session: at }) : null; if (all) for (const [key, { id, sure }] of became(flyingIn(draft), all.messages)) if (sure) arrived(key, id); return all !== null; };
  const send = async (one: Flying, turn = 1): Promise<void> => {
    let at = session; const looks = window.setInterval(() => { if (group || at) void look(at); }, LOOKS); let wrong: unknown = null;
    try {
      await settled(garden); if (begins) { at = await chatWith(garden, begins.with); begins.on(at); } const where = { ...(group ? { garden, group: true } : { garden, session: at }), ...(one.to ? { to: one.to, ...(one.of ? { of: one.of } : {}) } : {}) };
      // Where a chat only begins here, it may be there all the same: its list is not here yet. What was said in it is not what is said now.
      if (!compared(one.key)) { const was = await call<Conversation>('chat.messages', { garden, session: at }).catch((reason: unknown) => { if (isOffline(reason)) throw reason; return BEGINS; }); change(one.key, { before: new Set(was.messages.map(placeOf)) }); }
      if (one.file) { const seed = await plant(one.file); await call('chat.attach', { ...where, upload: seed.upload, kind: one.kind, type: seed.type, name: one.kind === 'voice' ? '' : one.text }, asks(one.key)); } else await call('chat.send', { ...where, text: one.text }, asks(one.key));
      await look(at); change(one.key, { sent: true });
    } catch (reason) { wrong = reason; } finally { window.clearInterval(looks); }
    if (!wrong || !flies(one.key)) return;
    // It may be there all the same: the app keeps it first and brings it to the others then, and only its answer may have come to nothing.
    let hears = await look(at); const cut = isOffline(wrong); if (cut) for (const long of CUT) { if (!flies(one.key)) return; await pause(long); hears = await look(at); }
    if (!flies(one.key)) return;
    // Another network cuts off what is under way, the way to the app on the same device as well. The app is there and does not have it: it goes once more.
    if (cut && hears && turn < TURNS) return send(one, turn + 1);
    change(one.key, { failed: wrong instanceof LocalError ? wrong.code : 'error', joined: true });
  };
  const anew = (one: Flying) => { change(one.key, { failed: null, joined: false }); void send(one); };
  // What did not go because the app was not there goes when it is again.
  useEffect(() => { if (!live) return; const some = flyingIn(draft).filter((one) => one.failed === 'offline'); if (some.length) void look(place).then(() => { /* By now somebody may have sent one of them again. */ for (const one of flyingIn(draft)) if (one.failed === 'offline') anew(one); }); }, [live, draft]);
  const say = (kind: Message['kind'], text: string, file: File | Blob | null) => {
    const large = file && tooLarge(file); const one = fly(draft, { kind, text, before: begins ? null : new Set(messages.map(placeOf)), failed: large ? 'too_large' : null, to: answers?.id ?? null, of: answers?.session ?? null, file }); setAnswers(null); setTouched(null); if (!large) void send(one);
  };
  const files = (list: FileList) => { for (const file of [...list].slice(0, 10)) say(/^(?:image|video)\//.test(file.type) ? 'image' : 'file', file.name, file); };
  // It begins at its end, and stays there as long as one does not look further up.
  const close = useRef(true); useLayoutEffect(() => { const place = scroller.current; if (place && close.current) place.scrollTop = place.scrollHeight; }, [shown.length, flying, touched, codes, data !== null, writers.length]);
  const looked = () => { const place = scroller.current; if (place) close.current = place.scrollHeight - place.scrollTop - place.clientHeight < 70; };
  useEffect(() => { const place = scroller.current; if (!place) return; const watched = new ResizeObserver(() => { if (close.current) place.scrollTop = place.scrollHeight; }); watched.observe(place); if (place.firstElementChild) watched.observe(place.firstElementChild); return () => watched.disconnect(); }, []);
  // Somebody said something while one looks on: whoever it was speaks.
  const last = messages.at(-1); const heard = useRef<string | null>(null); useEffect(() => { if (!last) return; if (!last.mine) wrote(garden, last.sender); if (heard.current !== null && heard.current !== last.id) onSaid?.(last); heard.current = last.id; }, [last?.id]); useEffect(() => { if (data && heard.current === null) heard.current = ''; }, [data]);
  /* Whoever closes the chat writes in it no more. */ useEffect(() => () => writes(garden, named, false), [garden, named]);
  const acts = (message: Message) => <>
    <Press sign="word" label={t('words.answer')} size={19} onClick={() => { setAnswers(message); setTouched(null); }} /><Press sign={<Duo name="take" on={codes === message.id} size={19} />} label={t(codes === message.id ? 'film.hide' : 'film.show')} on={codes === message.id} onClick={() => { setCodes(codes === message.id ? null : message.id); setTouched(null); }} />
    {message.kind === 'text' && isGame(message.text) && !here.floats && <Press sign="game" label={t('chat.join')} size={19} onClick={() => { setTouched(null); enter(); }} />}{message.kind === 'text' && !isGame(message.text) && <Press sign="copy" label={t('copy')} size={19} onClick={() => { void navigator.clipboard?.writeText(message.text); setTouched(null); }} />}{message.mine && <Press sign="cross" label={t('chat.unsay')} size={19} onClick={() => { setTouched(null); void call('chat.unsay', { garden, session: at(message), id: message.id }).then(again).catch(() => undefined); }} />}</>;
  const quoteOf = (message: Message) => { const to = message.to ? messages.find((one) => one.id === message.to) : undefined; return message.to ? { name: to ? (to.mine ? t('member.you') : called(who(to.sender))) : t('chat.goneOne'), text: to ? (to.kind === 'text' ? to.text : t(`chat.${to.kind}`)) : '' } : null; };
  const waits = shown.filter((message) => message.mine && message.waiting).at(-1); const lasts = useLasting(waits?.id ?? null, LASTS); const away = (data?.with ?? []).filter((one) => !(members.get(one.address)?.here ?? one.here)); /* Who is there gets it in a moment. In a group some have it already, and only who is away does not. */ const waitsFor = !waits ? null : away.length ? (group ? t('chat.waitsOthers') : t('chat.waits', { name: called(who(away[0].address)) })) : lasts && !group ? t('chat.waiting') : null; const pictures = shown.filter((message) => message.kind === 'image' && !shut(message) && !message.type.startsWith('video/'));
  /** Whether whoever said that they are in the game still is. */ const plays = (message: Message) => (message.mine ? here.floats === true : playing.has(message.sender));
  const own = me ? members.get(me) : undefined; const enter = () => play(garden, t('chat.plays', { name: own?.name ?? (own ? called(own) : t('member.you')) }), group ? null : session, out);
  const foot = <>{now}<Composer draft={draft} placeholder={t('chat.placeholder')} onSay={(text) => say('text', text, null)} onFile={files} onVoice={(sound) => say('voice', '', sound)} onGame={here.floats || begins ? undefined : enter} onType={begins ? undefined : (some) => writes(garden, named, some)} to={answers ? { name: answers.mine ? t('member.you') : called(who(answers.sender)), onStop: () => setAnswers(null) } : null} disabled={!data} /></>;
  return <Tab name={name} title={title} sub={sub} face={face} signs={signs} onTitle={onTitle} fixed foot={data || !error ? foot : undefined} scroller={scroller} onScroll={looked} className="is-talk">
    <div className="talk">{over}{!data && loading && !over && <Waits />}{!data && error && <Nothing again={t('again')} onAgain={() => void again()}>{reason(error)}</Nothing>}{data && !messages.length && !flying.length && !over && <p className="quiet talk-empty">{t('chat.begin')}</p>}
      <ol className="talk-list" aria-live="polite" onKeyDown={(event) => { if (event.key === 'Escape' && (touched || codes)) { event.preventDefault(); setTouched(null); setCodes(null); } }}>{shown.map((message, i) => {
        const before = shown[i - 1]; const next = shown[i + 1]; const first = !before || !sameDay(before.at, message.at); const goesOn = next && next.sender === message.sender && sameDay(next.at, message.at) && next.at - message.at < 600_000; const from = who(message.sender); const open = touched === message.id;
        return <FragmentOf key={message.id} day={first && !(over && i === 0 && sameDay(message.at, Date.now())) ? dayOf(message.at, language, t) : null}><Bubble id={message.id} fresh={!old.current?.has(message.id)} own={message.mine} among={group} close={goesOn} face={goesOn ? null : <Whose who={from} size={23} garden={garden} />} quote={quoteOf(message)} kind={codes === message.id ? 'codes' : shut(message) ? 'file' : message.kind === 'image' ? 'picture' : message.kind === 'later' ? 'file' : message.kind} label={`${message.mine ? t('member.you') : called(from)}, ${clockOf(message.at, language)}: ${message.kind === 'text' ? message.text : t(`chat.${message.kind}`)}`} acts={open ? acts(message) : null} onTouch={() => { if (codes === message.id) setCodes(null); else setTouched(open ? null : message.id); }} onHold={() => setTouched(open ? null : message.id)}
          note={open ? <time dateTime={new Date(message.at).toISOString()}>{wholeDate(message.at, language)}</time> : waits?.id === message.id && waitsFor ? <><Sign name="clock" size={15} />{waitsFor}</> : undefined}>
          {codes === message.id ? <Codes of={{ session: at(message), message: message.id }} size={message.kind === 'text' ? FEW : LARGE} onTouch={() => setCodes(null)} /> : shut(message) ? <Shut /> : message.kind === 'text' ? (isGame(message.text) ? <span className="plays"><Duo name="game" on={plays(message)} size={19} />{t(plays(message) ? 'chat.plays' : 'chat.played', { name: called(from) })}</span> : said(message.text)) : <Carried message={message} session={at(message)} out={out} onOpen={(ratio) => here.open('picture', pictured(garden, { session: at(message) }, pictures.filter((one) => at(one) === at(message)).map((one) => ({ name: one.id, title: one.text, ...(one.id === message.id && ratio ? { ratio } : {}) })), message.id))} />}</Bubble></FragmentOf>;
      })}{flying.map((one) => <Bubble key={one.key} own kind={one.failed ? 'text' : one.sent && one.joined ? (one.kind === 'text' ? 'text' : 'file') : 'codes'} note={one.failed ? <button type="button" className="link is-warning" title={t('again')} onClick={() => { setTouched(null); anew(one); }}>{reason(one.failed)}</button> : undefined}
        onTouch={one.failed ? () => setTouched(touched === `${one.key}` ? null : `${one.key}`) : undefined} onHold={one.failed ? () => setTouched(touched === `${one.key}` ? null : `${one.key}`) : undefined} acts={one.failed && touched === `${one.key}` ? <Press sign="cross" label={t('post.drop')} size={19} onClick={() => { setTouched(null); letGoOf(one.key); }} /> : null}>
        {one.failed || (one.sent && one.joined) ? one.text || t(`chat.${one.kind}`) : <span className="flies"><Gather words={one.text || one.kind} label={t('chat.waiting')} wait={one.kind === 'text' ? FLIES : 0} onJoined={() => window.setTimeout(() => change(one.key, { joined: true }), 380)} />{one.kind === 'text' && !calm() && <span className="bubble" aria-hidden="true">{one.text}</span>}</span>}</Bubble>)}{writers.filter((address) => address !== me && !members.get(address)?.blocked).slice(0, 4).map((address) => <Writing key={`writes ${address}`} among={group} face={<Whose who={who(address)} size={23} garden={garden} />} label={t('chat.writes', { name: called(who(address)) })} />)}</ol></div>
  </Tab>;
}
/** Somebody's face: a touch leads to them, and held it is seen large beside the chat. */
export function Whose({ who, size, garden }: { who: Person; size: number; garden: string }) {
  const { t } = useWords(); const here = useHere(); const known = useKnown().get(who.address); const picture = who.avatar ?? known?.avatar ?? null; const name = called({ ...known, ...who }); const hold = useHeld(() => here.open('person', pair(garden, who.address)), () => here.open('picture', pictured(garden, { face: who.address }, [{ name: who.address, title: name, ratio: picture?.width && picture.height ? picture.width / picture.height : 1 }], who.address)));
  return <button type="button" className="whose" aria-label={name} title={t('media.face', { name })} {...hold}><Face who={who} size={size} /></button>;
}
const FragmentOf = ({ day, children }: { day: string | null; children: ReactNode }) => <>{day && <DayLine>{day}</DayLine>}{children}</>;

/** Two who speak with each other. */
export function OneChat({ garden, session }: { garden: string; session: string }) { return session.startsWith('@') ? <NoChat garden={garden} address={session.slice(1)} /> : <TwoChat garden={garden} session={session} />; }
/** The chat with somebody one has not written to: it is there with the first word, and nobody hears of it before. */
function NoChat({ garden, address }: { garden: string; address: string }) {
  const { t } = useWords(); const here = useHere(); const members = useMembers(garden); const { status } = useSession(); const met = members.get(address); /* Nobody has spoken with a stranger out on the land yet: they are called there as their character is, or as their address begins. */ const { data: found } = use<{ lot: readonly unknown[] | null }>(!met && garden === status?.land?.chain_id ? 'land.find' : null, { address }); const known = met ?? { address, name: (found?.lot?.[4] as string | null | undefined) ?? null, about: '', avatar: null }; const name = called(known); const { data } = use<{ chats: { session: string; with: { address: string }[] }[] }>('chats', { garden }, (event) => event.type === 'chats' || event.type === 'chat'); const had = data?.chats.find((one) => one.with.length === 1 && one.with[0].address === address)?.session; const draft = `@${pair(garden, address)}`; useFlying(draft); const waits = onWay(draft) > 0;
  // The chat is there once everything that was said before it is in it. What was begun here, and what did not go, goes on there; and whoever closed the tab meanwhile is not led back.
  const [opened, setOpened] = useState<string | null>(null); const there = had ?? opened; useEffect(() => { if (!there || waits) return; const rest = pair(garden, there); goOn(draft, there); goAlong(draft, there); goesBy(here.tab, { kind: 'chat', rest }); renamed(here.tab, rest); }, [there, waits]);
  return <Conversing garden={garden} session={null} group={false} draft={draft} begins={{ with: address, there, on: setOpened }} name={name} title={name} sub={met?.here === false ? t('member.away') : undefined} face={<Whose who={known} size={30} garden={garden} />} onTitle={() => here.open('person', pair(garden, address))} signs={<Calling garden={garden} address={address} />} />;
}
/** Call somebody, and show them one's face as well. */
function Calling({ garden, address }: { garden: string; address: string }) { const { t } = useWords(); const here = useHere(); if (!canTalk()) return null; const to = (video: boolean) => void startCall({ garden, with: [address], video, group: false }).then(() => here.open('call')); return <><Press sign="phone" label={t('call.sound')} onClick={() => to(false)} /><Press sign="camera" label={t('call.picture')} onClick={() => to(true)} /></>; }
function TwoChat({ garden, session }: { garden: string; session: string }) {
  const { t } = useWords(); const here = useHere(); const { data } = use<Conversation>('chat.messages', { garden, session }); const members = useMembers(garden); const other = data?.with[0]; const known = other ? members.get(other.address) ?? other : null; const name = known ? called(known) : t('tab.chat');
  return <Conversing garden={garden} session={session} group={false} draft={session} name={name} title={name} sub={known && members.get(known.address)?.here === false ? t('member.away') : undefined} face={known && <Whose who={known} size={30} garden={garden} />} onTitle={known ? () => here.open('person', pair(garden, known.address)) : undefined}
    signs={known ? <Calling garden={garden} address={known.address} /> : null} />;
}

/** Everybody of a group turns to whoever speaks. */
const speaks = (address: string) => (find: (id: string) => Rig | undefined, t: number, all: readonly string[]) => { const one = find(address); if (!one) return; one.talk(t + 0.1, t + 1.7, Math.round(t * 1000)); for (const id of all) { if (id === address) continue; const other = find(id); if (!other || other.amount < 0.5) continue; const [rx, ry] = aim(one.x.end - other.x.end, (one.y.end - other.y.end) * 0.7, other.s.end); const [bx, by] = [other.rx.end, other.ry.end]; other.look(t + 0.16, 0.4, Math.max(-14, Math.min(34, rx)), Math.max(-42, Math.min(42, ry)), 'b'); other.nod(t + 1.3, 1, 11); other.look(t + 2.4, 0.5, bx, by, 's'); } };

/** Who stands on the land, in the order of its places: whoever looks at it stands in front, nearest to themself. */
function standing<T extends { address: string }>(all: readonly T[], me: string | null): T[] { const some = all.slice(0, 24); const own = all.find((one) => one.address === me); if (!own) return some; const others = some.filter((one) => one !== own).slice(0, 23); return others.length < 6 ? [...others, own] : [own, ...others]; }
/** A group: its land with a flower for everybody, and what they say to each other. */
export function Group({ garden }: { garden: string }) {
  const { t } = useWords(); const here = useHere(); const { plan } = here; const me = useMe(); const line = useGarden(garden); const members = useMembers(garden); const [voice, setVoice] = useState<{ who: string; n: number } | null>(null); const grown = useRef(false); const [grows] = useState(() => !seen.has(garden)); useEffect(() => { seen.add(garden); grown.current = true; }, [garden]);
  const all = members.size ? [...members.values()] : (line?.people ?? []).map((one) => ({ ...one, name: null, about: '', avatar: null, you: false })); const people = standing(all, me).map((one) => flowerOf(one)); const ids = people.map((one) => one.id); const room = plan.tall * plan.row; const wide = plan.phone ? Math.round(Math.min(195, room * 0.29)) : Math.round(Math.max(180, Math.min(310, (room - 130) * 0.38)));
  useEvents((event) => { if (event.type === 'posts' && event.garden === garden) setBloom((n) => n + 1); }); const [, setBloom] = useState(0); const opens = line?.state !== 'open'; const name = line?.name ?? t('tab.group');
  const there = [...members.values()].filter((one) => !one.you && one.here).map((one) => one.address);
  const over = <div className="land" style={{ height: Math.round(wide * (HEAD + 860 / 1080)) }}><Meadow people={opens ? people.map((one) => ({ ...one, here: one.id === line?.people?.[0]?.address && one.here })) : people} grows={grows} small={Math.min(22, 7 + (line?.posts ?? 4))} label={line ? t('garden.people', { garden: name, count: all.length }) : undefined} onPick={(id) => here.open('person', pair(garden, id))} act={voice ? (find, at) => speaks(voice.who)(find, at, ids) : undefined} cue={voice?.n} />{opens && line && <Waits>{line.state === 'joining' ? t('enter.joining') : t('enter.looking')}</Waits>}</div>;
  const update = useUpdate(); const inCall = useInCall(garden).filter((id) => members.has(id)); const own = useCallOf(garden); const busy = useInAnyCall(); const joins = canTalk() && !busy && inCall.length > 0; const calls = (whom: string[]) => void startCall({ garden, with: whom, video: false, group: true }).then(() => here.open('call'));
  const now = joins ? <p className="now"><Sign name="phone" size={18} /><span>{t('call.goesOn', { count: inCall.length })}</span><button type="button" className="button" onClick={() => calls(inCall)}>{t('call.join')}</button></p> : update ? <p className="now"><span>{t('chat.older')}</span><a className="link" href={update.file} download>{t('chats.get', { version: update.version })}</a></p> : null;
  return <Conversing garden={garden} session={null} group draft={garden} now={now} name={name} title={name} onTitle={() => here.open('about', garden)} over={here.floats ? undefined : over} onSaid={(message) => setVoice((one) => ({ who: message.sender, n: (one?.n ?? 0) + 1 }))}
    signs={<>{canTalk() && members.size > 1 && <Press sign="phone" label={t('call.sound')} disabled={!there.length && !inCall.length && !own} onClick={() => (own ? here.open('call') : calls(inCall.length ? inCall : there))} />}<Press sign="gear" label={t('garden.more', { garden: name })} onClick={() => here.open('about', garden)} /></>} />;
}
/** The land of a group comes up once, when it is seen for the first time. */
const seen = new Set<string>();
