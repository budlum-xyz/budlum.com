/**
 * A conversation: of two, or of everybody in a group. What is sent is seen on
 * its way: it becomes twenty-four codes, the machine makes one picture of them, and
 * when it has gone it stands there as words again.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { calm } from '../own/paint.ts';
import { aim, type Rig } from '../own/living.ts';
import { HEAD, Meadow } from '../own/Meadow.tsx';
import { Duo, Sign } from '../own/Sign.tsx';
import { Film, Nothing, TakenLine, Voice, Waits } from './bits';
import { startCall } from './Call';
import { Codes, Gather } from './Codes';
import { isGame, play, usePlaying } from './game';
import { useHeld } from './held';
import { messagePath, call, LocalError } from './local';
import { plant, tooLarge } from './media';
import { pictured } from './Picture';
import { called, Face, flowerOf, useContent, useGarden, useKnown, useMe, useMembers } from './People';
import { use, useEvents } from './session';
import { Bubble, Composer, DayLine, Writing } from './Speak';
import { Press, Tab, useHere } from './Tab';
import { instead, pair } from './tabs';
import { canTalk } from './talk';
import type { Conversation, Message, Person } from './types';
import { clockOf, dayOf, sameDay, useReason, useWords, wholeDate } from './words';
import { useWriting, writes, wrote } from './writes';

/** Something this page has just sent, until it is there. */
type Flying = { key: number; kind: Message['kind']; text: string; url: string | null; before: ReadonlySet<string>; joined: boolean; sent: boolean; failed: string | null; to: string | null; file: File | Blob | null };
let numbered = 0;
/** How long a word is still a word before it becomes its codes, in seconds. */
const FLIES = 0.5;
const LINK = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;
/** Words, and the addresses in them as links. */
const said = (text: string): ReactNode => { const parts = text.split(LINK); return parts.length === 1 ? text : parts.map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part.replace(/^https?:\/\//, '')}</a> : part)); };

/** The picture, the voice or the file of a message. */
function Carried({ message, session, onOpen }: { message: Message; session: string; onOpen: (ratio?: number) => void }) {
  const { t } = useWords(); const path = messagePath(session, message.id); const film = message.type.startsWith('video/'); const { url, error } = useContent(message.kind === 'file' || film ? null : path);
  if (message.kind === 'image' && film) return <Film path={path} object={message.object} bytes={message.bytes} away={message.away} className="shown-picture" />;
  if (message.kind === 'file') return <TakenLine path={path} object={message.object} name={message.text || t('chat.file')} bytes={message.bytes} />;
  if (message.kind === 'voice') return url ? <Voice url={url} of={message.id} /> : <span className="quiet">{error ? t('media.away') : t('waiting')}</span>;
  if (message.kind === 'image') return url ? <button type="button" className="shown-picture" aria-label={t('media.open')} onClick={(event) => { const one = event.currentTarget.querySelector('img'); onOpen(one?.naturalHeight ? one.naturalWidth / one.naturalHeight : undefined); }}><img src={url} alt={message.text} /></button> : <span className="shown-picture is-empty">{error && t('media.away')}</span>;
  return null;
}

/** A chat in which nobody has said anything. */
const BEGINS: Conversation = { with: [], messages: [] };
type Props = { garden: string; /** The session of two; a group has one for whoever is there now. */ session: string | null; group: boolean; /** What stands over it. */ over?: ReactNode; title: ReactNode; sub?: ReactNode; name: string; face?: ReactNode; signs: ReactNode; onTitle?: () => void; onSaid?: (message: Message) => void; draft: string; /** Nothing was said yet: with whom it begins, and what happens once it has. */ begins?: { with: string; /** How many first words are on their way. */ flies: RefObject<number>; on: (session: string) => void } };
function Conversing({ garden, session, group, over, title, sub, name, face, signs, onTitle, onSaid, draft, begins }: Props) {
  const starts = begins !== undefined; const { t, language } = useWords(); const reason = useReason(); const here = useHere(); const known = useKnown(); const members = useMembers(garden); const me = useMe(); const { here: writers, alone } = useWriting(garden, session, !begins); const playing = usePlaying(garden, alone); const scroller = useRef<HTMLDivElement>(null); const [flying, setFlying] = useState<Flying[]>([]); const [touched, setTouched] = useState<string | null>(null); const [codes, setCodes] = useState<string | null>(null); const [answers, setAnswers] = useState<Message | null>(null);
  const { data: had, error, loading, again } = use<Conversation>(begins ? null : group ? 'talk' : 'chat.messages', group ? { garden } : { garden, session }, (event) => (event.type === 'chat' || event.type === 'talk') && (group ? !event.garden || event.garden === garden : event.session === session)); const data = begins ? BEGINS : had; const messages = data?.messages ?? []; const people = new Map((data?.with ?? []).map((one) => [one.address, one])); const who = (address: string): Person => members.get(address) ?? people.get(address) ?? known.get(address) ?? { address, name: null, about: '', avatar: null };
  // What was there when one came is not new.
  const old = useRef<Set<string> | null>(null); if (data && !old.current) old.current = new Set(data.messages.map((message) => message.id));
  const at = (message: Message) => message.session;
  // What flies is there already when the app has it: it is shown once.
  const hidden = useMemo(() => { const out = new Set<string>(); for (const one of flying) { const found = messages.find((message) => message.mine && !one.before.has(message.id) && !out.has(message.id) && message.kind === one.kind && (one.kind !== 'text' || message.text === one.text)); if (found) out.add(found.id); } return out; }, [flying, messages]);
  const shown = messages.filter((message) => !hidden.has(message.id)); const change = useCallback((key: number, more: Partial<Flying>) => setFlying((all) => all.flatMap((one) => { if (one.key !== key) return [one]; /* What began a chat stays in sight until the chat is there. */ const next = { ...one, ...more }; if (next.sent && next.joined && !starts) { if (next.url) URL.revokeObjectURL(next.url); return []; } return [next]; })), [starts]);
  // What still flies when the tab goes is sent all the same; its pictures are not held for it.
  const last_ = useRef(flying); last_.current = flying; const stands = useRef(true); useEffect(() => { stands.current = true; return () => { stands.current = false; for (const one of last_.current) if (one.url) URL.revokeObjectURL(one.url); }; }, []);
  const send = async (one: Flying) => {
    try {
      const answered = one.to ? { to: one.to } : {}; const opened = begins ? (await call<{ session: string }>('chat.open', { garden, with: [begins.with] })).session : session; const where = group ? { garden, group: true } : { garden, session: opened };
      if (one.file) { const seed = await plant(one.file); await call('chat.attach', { ...where, upload: seed.upload, kind: one.kind, type: seed.type, name: one.kind === 'voice' ? '' : one.text, ...answered }); } else await call('chat.send', { ...where, text: one.text, ...answered });
      if (begins && opened) { /* The chat is there, once everything that was said before it is in it; and whoever closed the tab meanwhile is not led back. */ begins.flies.current -= 1; change(one.key, { sent: true }); if (!begins.flies.current && stands.current) begins.on(opened); return; } await again(); change(one.key, { sent: true });
    } catch (wrong) { change(one.key, { failed: wrong instanceof LocalError ? wrong.code : 'error', joined: true }); }
  };
  const fly = (kind: Message['kind'], text: string, file: File | Blob | null) => {
    const large = file && tooLarge(file); const one: Flying = { key: ++numbered, kind, text, url: file && kind === 'image' ? URL.createObjectURL(file) : null, before: new Set(messages.map((message) => message.id)), joined: false, sent: false, failed: large ? 'too_large' : null, to: answers?.id ?? null, file }; setFlying((all) => [...all, one]); setAnswers(null); setTouched(null); if (large) return; if (begins) begins.flies.current += 1; void send(one);
  };
  const files = (list: FileList) => { for (const file of [...list].slice(0, 10)) fly(/^(?:image|video)\//.test(file.type) ? 'image' : 'file', file.name, file); };
  // It begins at its end, and stays there as long as one does not look further up.
  const close = useRef(true); useLayoutEffect(() => { const place = scroller.current; if (place && close.current) place.scrollTop = place.scrollHeight; }, [shown.length, flying, touched, codes, data !== null, writers.length]);
  const looked = () => { const place = scroller.current; if (place) close.current = place.scrollHeight - place.scrollTop - place.clientHeight < 70; };
  useEffect(() => { const place = scroller.current; if (!place) return; const watched = new ResizeObserver(() => { if (close.current) place.scrollTop = place.scrollHeight; }); watched.observe(place); if (place.firstElementChild) watched.observe(place.firstElementChild); return () => watched.disconnect(); }, []);
  // Somebody said something while one looks on: whoever it was speaks.
  const last = messages.at(-1); const heard = useRef<string | null>(null); useEffect(() => { if (!last) return; if (!last.mine) wrote(garden, last.sender); if (heard.current !== null && heard.current !== last.id) onSaid?.(last); heard.current = last.id; }, [last?.id]); useEffect(() => { if (data && heard.current === null) heard.current = ''; }, [data]);
  /* Whoever closes the chat writes in it no more. */ useEffect(() => () => writes(garden, session, false), [garden, session]);
  const acts = (message: Message) => <>
    <Press sign="word" label={t('words.answer')} size={19} onClick={() => { setAnswers(message); setTouched(null); }} /><Press sign={<Duo name="take" on={codes === message.id} size={19} />} label={t('film.show')} onClick={() => { setCodes(message.id); setTouched(null); }} />
    {message.kind === 'text' && isGame(message.text) && !here.floats && <Press sign="game" label={t('chat.join')} size={19} onClick={() => { setTouched(null); enter(); }} />}{message.kind === 'text' && !isGame(message.text) && <Press sign="copy" label={t('copy')} size={19} onClick={() => { void navigator.clipboard?.writeText(message.text); setTouched(null); }} />}{message.mine && <Press sign="cross" label={t('chat.unsay')} size={19} onClick={() => { setTouched(null); void call('chat.unsay', { garden, session: at(message), id: message.id }).then(again).catch(() => undefined); }} />}</>;
  const quoteOf = (message: Message) => { const to = message.to ? messages.find((one) => one.id === message.to) : undefined; return message.to ? { name: to ? (to.mine ? t('member.you') : called(who(to.sender))) : t('chat.goneOne'), text: to ? (to.kind === 'text' ? to.text : t(`chat.${to.kind}`)) : '' } : null; };
  const waits = shown.filter((message) => message.mine && message.waiting).at(-1); const other = data?.with.filter((one) => !members.get(one.address)?.here)[0] ?? data?.with[0]; const pictures = shown.filter((message) => message.kind === 'image' && !message.type.startsWith('video/'));
  /** Whether whoever said that they are in the game still is. */ const plays = (message: Message) => (message.mine ? here.floats === true : playing.has(message.sender));
  const own = me ? members.get(me) : undefined; const enter = () => play(garden, t('chat.plays', { name: own?.name ?? (own ? called(own) : t('member.you')) }), group ? null : session);
  const foot = <Composer draft={draft} placeholder={t('chat.placeholder')} onSay={(text) => fly('text', text, null)} onFile={files} onVoice={(sound) => fly('voice', '', sound)} onGame={here.floats || begins ? undefined : enter} onType={begins ? undefined : (some) => writes(garden, session, some)} to={answers ? { name: answers.mine ? t('member.you') : called(who(answers.sender)), onStop: () => setAnswers(null) } : null} disabled={!data} />;
  return <Tab name={name} title={title} sub={sub} face={face} signs={signs} onTitle={onTitle} fixed foot={data || !error ? foot : undefined} scroller={scroller} onScroll={looked} className="is-talk">
    <div className="talk">{over}{!data && loading && !over && <Waits />}{!data && error && <Nothing again={t('again')} onAgain={() => void again()}>{reason(error)}</Nothing>}{data && !messages.length && !flying.length && !over && <p className="quiet talk-empty">{t('chat.begin')}</p>}
      <ol className="talk-list" aria-live="polite" onKeyDown={(event) => { if (event.key === 'Escape' && (touched || codes)) { event.preventDefault(); setTouched(null); setCodes(null); } }}>{shown.map((message, i) => {
        const before = shown[i - 1]; const next = shown[i + 1]; const first = !before || !sameDay(before.at, message.at); const goesOn = next && next.sender === message.sender && sameDay(next.at, message.at) && next.at - message.at < 600_000; const from = who(message.sender); const open = touched === message.id;
        return <FragmentOf key={message.id} day={first && !(over && i === 0 && sameDay(message.at, Date.now())) ? dayOf(message.at, language, t) : null}><Bubble id={message.id} fresh={!old.current?.has(message.id)} own={message.mine} among={group} close={goesOn} face={goesOn ? null : <Whose who={from} size={23} garden={garden} />} quote={quoteOf(message)} kind={codes === message.id ? 'codes' : message.kind === 'image' ? 'picture' : message.kind} label={`${message.mine ? t('member.you') : called(from)}, ${clockOf(message.at, language)}: ${message.kind === 'text' ? message.text : t(`chat.${message.kind}`)}`} acts={open ? acts(message) : null} onTouch={() => { if (codes === message.id) setCodes(null); else setTouched(open ? null : message.id); }}
          note={open ? <time dateTime={new Date(message.at).toISOString()}>{wholeDate(message.at, language)}</time> : waits?.id === message.id && other ? <><Sign name="clock" size={15} />{t('chat.waits', { name: called(other) })}</> : undefined}>
          {codes === message.id ? <Codes of={{ session: at(message), message: message.id }} onTouch={() => setCodes(null)} /> : message.kind === 'text' ? (isGame(message.text) ? <span className="plays"><Duo name="game" on={plays(message)} size={19} />{t(plays(message) ? 'chat.plays' : 'chat.played', { name: called(from) })}</span> : said(message.text)) : <Carried message={message} session={at(message)} onOpen={(ratio) => here.open('picture', pictured(garden, { session: at(message) }, pictures.filter((one) => at(one) === at(message)).map((one) => ({ name: one.id, title: one.text, ...(one.id === message.id && ratio ? { ratio } : {}) })), message.id))} />}</Bubble></FragmentOf>;
      })}{flying.map((one) => <Bubble key={one.key} own kind={one.failed || (one.sent && one.joined) ? (one.kind === 'text' ? 'text' : 'file') : 'codes'} note={one.failed ? <button type="button" className="link is-warning" onClick={() => { const next = { ...one, failed: null, joined: false }; setFlying((all) => all.map((other_) => (other_.key === one.key ? next : other_))); void send(next); }}>{reason(one.failed)}</button> : undefined}>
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
  const { t } = useWords(); const here = useHere(); const members = useMembers(garden); const known = members.get(address); const name = known ? called(known) : t('tab.chat'); const { data } = use<{ chats: { session: string; with: { address: string }[] }[] }>('chats', { garden }, (event) => event.type === 'chats'); const had = data?.chats.find((one) => one.with.length === 1 && one.with[0].address === address)?.session; const flies = useRef(0); useEffect(() => { if (had && !flies.current) instead(here.tab, 'chat', pair(garden, had)); }, [had]);
  return <Conversing garden={garden} session={null} group={false} draft={`@${address}`} begins={{ with: address, flies, on: (session) => instead(here.tab, 'chat', pair(garden, session)) }} name={name} title={name} sub={known?.here === false ? t('member.away') : undefined} face={known && <Whose who={known} size={30} garden={garden} />} onTitle={() => here.open('person', pair(garden, address))} signs={<Calling garden={garden} address={address} />} />;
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
  // A call has eight ends at most, and one of them is here.
  const there = [...members.values()].filter((one) => !one.you && one.here).map((one) => one.address).slice(0, 7);
  const over = <div className="land" style={{ height: Math.round(wide * (HEAD + 860 / 1080)) }}><Meadow people={opens ? people.map((one) => ({ ...one, here: one.id === line?.people?.[0]?.address && one.here })) : people} grows={grows} small={Math.min(22, 7 + (line?.posts ?? 4))} label={line ? t('garden.people', { garden: name, count: all.length }) : undefined} onPick={(id) => here.open('person', pair(garden, id))} act={voice ? (find, at) => speaks(voice.who)(find, at, ids) : undefined} cue={voice?.n} />{opens && line && <Waits>{line.state === 'joining' ? t('enter.joining') : t('enter.looking')}</Waits>}</div>;
  return <Conversing garden={garden} session={null} group draft={garden} name={name} title={name} onTitle={() => here.open('about', garden)} over={here.floats ? undefined : over} onSaid={(message) => setVoice((one) => ({ who: message.sender, n: (one?.n ?? 0) + 1 }))}
    signs={<>{canTalk() && members.size > 1 && <Press sign="phone" label={t('call.sound')} disabled={!there.length} onClick={() => void startCall({ garden, with: there, video: false, group: true }).then(() => here.open('call'))} />}<Press sign="gear" label={t('garden.more', { garden: name })} onClick={() => here.open('about', garden)} /></>} />;
}
/** The land of a group comes up once, when it is seen for the first time. */
const seen = new Set<string>();
