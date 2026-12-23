/** Chats and calls. What is said is on the phones of the members it is said to, and nowhere else. */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { call } from './local';
import { Avatar, called, Empty, go, messageOf, Reason, Shown, Trouble, Up, useDoing, Waiting } from './bits';
import { Icon } from './Icon';
import { plant, recorder } from './media';
import { keepListening, use } from './session';
import { canTalk, Talk } from './talk';
import type { Chat, Conversation, Member, Message, Party, Person } from './types';
import { day, moment, useWords } from './words';

const names = (people: Person[]) => people.map(called).join(', ');

function Last({ chat }: { chat: Chat }) {
  const { t } = useWords(); const last = chat.last;
  return <span>{!last ? t('chat.new') : last.kind === 'text' ? last.text : t(`chat.${last.kind}`)}</span>;
}

export function Chats({ session }: { session: string }) {
  const { t, language } = useWords(); const { data, error, again } = use<{ chats: Chat[] }>('chats', {}, (event) => event.type === 'chats' || event.type === 'chat' || event.type === 'members');
  const [choosing, setChoosing] = useState(false);
  useEffect(() => { if (session) void again(); }, [session, again]);
  return <div className={`chats${session ? ' has-chat' : ''}`}>
    {session && <Talking key={session} session={session} chat={data?.chats.find((one) => one.session === session)} onChange={() => void again()} />}
    <section className="chat-list" aria-label={t('rail.chats')}><Up /><h1 className="garden-sr">{t('rail.chats')}</h1>
      {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} />
        : <>{data.chats.length === 0 && !choosing && <Empty text={t('chats.empty')} />}
          <ul className="rows">{data.chats.map((chat) => <li key={chat.session}><a className={`row is-person card${chat.session === session ? ' is-open' : ''}${chat.unread || chat.marked ? ' is-unread' : ''}`} href={`#/chats/${chat.session}`} aria-current={chat.session === session ? 'page' : undefined}>
            <Avatar who={chat.with[0]} /><span><strong>{names(chat.with)}</strong><Last chat={chat} /></span>
            <span className="row-end">{chat.last && <time>{moment(chat.last.at, language)}</time>}{chat.unread > 0 && <b aria-label={t('chat.unread', { count: chat.unread })}>{chat.unread}</b>}</span></a></li>)}</ul></>}
      {choosing ? <Choose onClose={() => setChoosing(false)} /> : <p className="actions"><button type="button" className="button is-main" onClick={() => setChoosing(true)}>{t('chats.start')}</button></p>}
    </section>
  </div>;
}

/** Whom to write to: one member, or several for a chat of them all. */
function Choose({ onClose }: { onClose: () => void }) {
  const { t } = useWords(); const { data } = use<{ members: Member[] }>('members'); const { doing, error, run } = useDoing(); const [chosen, setChosen] = useState<string[]>([]);
  const others = (data?.members ?? []).filter((member) => !member.you && !member.blocked);
  return <form className="choose card" onSubmit={(event) => { event.preventDefault(); void run(async () => { const { session } = await call<{ session: string }>('chat.open', { with: chosen }); onClose(); go(`chats/${session}`); }); }}>
    <h2>{t('chats.whom')}</h2>{data && others.length === 0 && <p className="quiet">{t('chats.nobody')}</p>}
    {others.map((member) => <label key={member.address} className="row is-person"><Avatar who={member} /><span><strong>{called(member)}</strong><span>{t(member.here ? 'member.here' : 'member.away')}</span></span><input type="checkbox" checked={chosen.includes(member.address)} onChange={() => setChosen((all) => all.includes(member.address) ? all.filter((one) => one !== member.address) : [...all, member.address])} /></label>)}
    <Reason code={error} /><p className="actions"><button className="button is-main" disabled={!chosen.length || doing}>{t('chats.start')}</button><button type="button" className="button is-quiet" onClick={onClose}>{t('close')}</button></p>
  </form>;
}

function Talking({ session, chat, onChange }: { session: string; chat: Chat | undefined; onChange: () => void }) {
  const { t, language } = useWords(); const { doing, error, run } = useDoing();
  const { data, error: gone, again } = use<Conversation>('chat.messages', { session }, (event) => (event.type === 'chat' && event.session === session) || event.type === 'members');
  const [text, setText] = useState(''); const [voice, setVoice] = useState<Awaited<ReturnType<typeof recorder>> | null>(null); const [more, setMore] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null); const picker = useRef<HTMLInputElement>(null); const end = useRef<HTMLDivElement>(null);
  const count = data?.messages.length ?? 0;
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [count]);
  useEffect(() => { const box = field.current; if (box) { box.style.height = 'auto'; box.style.height = `${Math.min(box.scrollHeight, 160)}px`; } }, [text]);
  useEffect(() => () => voice?.cancel(), [voice]);
  const days = useMemo(() => { const all: { day: string; messages: Message[] }[] = []; for (const message of data?.messages ?? []) { const name = day(message.at, language); if (all.at(-1)?.day !== name) all.push({ day: name, messages: [] }); all.at(-1)?.messages.push(message); } return all; }, [data, language]);
  const send = () => { const body = text.trim(); if (!body) return; setText(''); void run(() => call('chat.send', { session, text: body })).then((sent) => { if (!sent) setText(body); void again(); }); };
  const attach = (file: Blob, kind: 'voice' | 'image' | 'file', name = '') => void run(async () => { const seed = await plant(file); await call('chat.attach', { session, upload: seed.upload, kind, type: seed.type, name }); await again(); });
  const record = () => void run(async () => { if (voice) { const sound = await voice.stop(); setVoice(null); attach(sound, 'voice'); } else setVoice(await recorder()); });
  const people = data?.with ?? chat?.with ?? [];
  if (gone === 'no_chat') return <section className="talk"><Up to="chats" /><Empty text={t('error.no_chat')} /></section>;
  return <section className="talk card" aria-label={names(people)}>
    <header><a className="up is-side" href="#/chats" aria-label={t('rail.chats')}><Icon name="up" /></a>{people[0] && <a className="talk-who" href={`#/profile/${people[0].address}`}><Avatar who={people[0]} /><span><strong>{names(people)}</strong><span>{people.length === 1 ? t(people[0].here ? 'member.here' : 'member.away') : t('chat.count', { count: people.length + 1 })}</span></span></a>}
      {people.length > 0 && <button type="button" className="link" onClick={() => go(`call/${people.map((one) => one.address).join('+')}`)}>{t('profile.call')}</button>}<button type="button" className="round" aria-label={t('chat.more')} aria-expanded={more} onClick={() => setMore(!more)}><Icon name="settings" /></button></header>
    {more && chat && <div className="talk-more"><button type="button" className="link" onClick={() => void run(() => call('chat.prefs', { session, muted_until: chat.muted_until * 1000 > Date.now() ? 0 : 4_102_444_800 })).then(onChange)}>{t(chat.muted_until * 1000 > Date.now() ? 'chat.unmute' : 'chat.mute')}</button>
      <button type="button" className="link" onClick={() => void run(async () => { await call('chat.prefs', { session, unread: true }); onChange(); go('chats'); })}>{t('chat.mark')}</button>
      <button type="button" className="link is-danger" onClick={() => void run(async () => { await call('chat.delete', { session }); onChange(); go('chats'); })}>{t('chat.delete')}</button></div>}
    <div className="talk-said" role="log" aria-live="polite">{!data && <Waiting label={t('feed.reading')} />}
      {data && count === 0 && <p className="quiet">{t('chat.begin')}</p>}
      {days.map((one) => <section key={one.day}><h2>{one.day}</h2>{one.messages.map((message) => <div key={message.id} className={`said${message.mine ? ' is-mine' : ''}${message.waiting ? ' is-waiting' : ''}`}>
        {people.length > 1 && !message.mine && <span className="said-who">{called(people.find((who) => who.address === message.sender) ?? { address: message.sender, name: null, about: '', avatar: null })}</span>}
        {message.kind === 'text' ? <p>{message.text}</p> : <Shown media={{ type: message.kind === 'voice' ? 'audio/webm' : message.type, width: 0, height: 0, name: message.text, bytes: message.bytes }} path={messageOf(session, message.id)} />}
        <time>{moment(message.at, language)}{message.waiting ? ` ${t('chat.waiting')}` : ''}</time></div>)}</section>)}
      <div ref={end} /></div>
    <Reason code={error} />
    <form className="talk-bar" onSubmit={(event) => { event.preventDefault(); send(); }}>
      <button type="button" className="round" aria-label={t('chat.add')} onClick={() => picker.current?.click()}><Icon name="add" /></button><input ref={picker} type="file" hidden onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) attach(file, file.type.startsWith('image/') ? 'image' : 'file', file.name); }} />
      {voice ? <p className="talk-voice" role="status">{t('chat.recording')}<button type="button" className="link" onClick={() => { voice.cancel(); setVoice(null); }}>{t('cancel')}</button></p>
        : <textarea ref={field} rows={1} value={text} placeholder={t('chat.placeholder')} aria-label={t('chat.placeholder')} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !window.matchMedia('(pointer: coarse)').matches) { event.preventDefault(); send(); } }} />}
      {text.trim() ? <button className="round" disabled={doing} aria-label={t('chat.send')}><Icon name="send" /></button> : <button type="button" className="link" disabled={doing} onClick={record}>{t(voice ? 'chat.sendVoice' : 'chat.voice')}</button>}
    </form>
  </section>;
}

/** A call this phone makes to `to`, or answers when `ringing` names its session. */
export function Calling({ to, answer, onOver }: { to: string[]; answer?: { session: string; video: boolean }; onOver: () => void }) {
  const { t } = useWords(); const members = use<{ members: Member[] }>('members');
  const [talk, setTalk] = useState<Talk | null>(null); const [failed, setFailed] = useState<string | null>(null); const started = useRef(false);
  const people: Party[] = to.map((address) => members.data?.members.find((member) => member.address === address) ?? { address, name: null, about: '', avatar: null, here: false });
  const begin = (video: boolean) => { if (started.current) return; started.current = true;
    void (async () => { try { const session = answer?.session ?? (await call<{ session: string }>('call.start', { with: to, video })).session; const made = new Talk(session, !answer, video); setTalk(made); await made.begin(); } catch (reason) { started.current = false; setFailed((reason as { code?: string }).code ?? 'error'); } })(); };
  useEffect(() => { keepListening(true); return () => keepListening(false); }, []);
  useEffect(() => () => { void talk?.end(); }, [talk]);
  if (!canTalk()) return <div className="calling"><p>{t('call.cannot')}</p><button type="button" className="button" onClick={onOver}>{t('close')}</button></div>;
  if (!talk) return <div className="calling"><div className="calling-people">{people.map((who) => <Avatar key={who.address} who={who} big />)}</div><h1>{names(people)}</h1>
    <p>{failed ? '' : answer ? t(answer.video ? 'call.ringsVideo' : 'call.rings') : t('call.ask')}</p><Reason code={failed} />
    <p className="actions">{answer ? <button type="button" className="button is-main" onClick={() => begin(answer.video)}>{t('call.answer')}</button> : <><button type="button" className="button is-main" onClick={() => begin(false)}>{t('call.sound')}</button><button type="button" className="button" onClick={() => begin(true)}>{t('call.picture')}</button></>}
      <button type="button" className={`button${answer ? ' is-danger' : ' is-quiet'}`} onClick={() => { if (answer) void call('call.say', { session: answer.session, word: 'no' }).then(() => call('call.end', { session: answer.session })).catch(() => undefined); onOver(); }}>{t(answer ? 'call.decline' : 'close')}</button></p></div>;
  return <InCall talk={talk} people={people} onOver={onOver} />;
}

function Picture({ canvas, own = false }: { canvas: HTMLCanvasElement; own?: boolean }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => { place.current?.replaceChildren(canvas); }, [canvas]);
  return <div ref={place} className={own ? 'calling-own' : 'calling-picture'} />;
}

function InCall({ talk, people, onOver }: { talk: Talk; people: Party[]; onOver: () => void }) {
  const { t } = useWords(); const state = useSyncExternalStore(talk.watch, () => talk.state); const [since, setSince] = useState(0);
  useEffect(() => { if (state.state !== 'talking') return; const began = Date.now(); const tick = window.setInterval(() => setSince(Math.floor((Date.now() - began) / 1000)), 1000); return () => window.clearInterval(tick); }, [state.state]);
  useEffect(() => { if (state.state !== 'over') return; const wait = window.setTimeout(onOver, state.why === null ? 0 : 2200); return () => window.clearTimeout(wait); }, [state.state, state.why, onOver]);
  const pictures = [...talk.others.values()].filter((other) => other.canvas.width > 0 && other.canvas.width !== 300);
  return <div className={`calling is-${state.state}`}>
    {pictures.length > 0 ? <div className="calling-pictures">{pictures.map((other, i) => <Picture key={i} canvas={other.canvas} />)}</div> : <div className="calling-people">{people.map((who) => <Avatar key={who.address} who={who} big />)}</div>}
    {state.picture && <Picture canvas={talk.own} own />}
    <h1>{names(people)}</h1>
    <p role="status">{state.state === 'ringing' ? t('call.ringing') : state.state === 'talking' ? `${Math.floor(since / 60)}:${String(since % 60).padStart(2, '0')}${state.quiet.length ? ` ${t('call.quiet')}` : ''}` : t(state.why === 'no' ? 'call.no' : state.why === 'silence' ? 'call.silence' : state.why === 'microphone' ? 'call.microphone' : 'call.over')}</p>
    {state.state !== 'over' && <p className="actions">{state.state === 'talking' && <><button type="button" className="button" aria-pressed={state.muted} onClick={() => talk.mute(!state.muted)}>{t(state.muted ? 'call.unmute' : 'call.mute')}</button><button type="button" className="button" aria-pressed={state.picture} onClick={() => void talk.show(!state.picture)}>{t(state.picture ? 'call.hide' : 'call.show')}</button></>}<button type="button" className="button is-danger" onClick={() => void talk.end()}>{t('call.end')}</button></p>}
  </div>;
}
