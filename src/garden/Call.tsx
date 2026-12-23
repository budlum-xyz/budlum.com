/** A call between members' phones: two streams of QR symbols, one each way, and what they say. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { call } from './local';
import { Avatar, called, clock, Press, Reason } from './bits';
import { Icon } from './Icon';
import { keepListening, use, useEvents, useSession } from './session';
import { canTalk, Talk } from './talk';
import type { Member, Party } from './types';
import { useWords } from './words';

type Ring = { with: string[]; video: boolean; session?: string };
let ringing: Ring | null = null;
const watchers = new Set<() => void>();
const set = (next: Ring | null) => { ringing = next; watchers.forEach((watch) => watch()); };
/** Call `with`: the call stands over the columns until it is over. */
export const ring = (who: string[], video: boolean) => { if (!ringing) set({ with: who, video }); };

/** Where a call stands, whichever column it was made in and whoever makes it. */
export function Calls() {
  const now = useSyncExternalStore((watch) => { watchers.add(watch); return () => watchers.delete(watch); }, () => ringing, () => null); const me = useSession().status?.address;
  useEvents((event) => { if (event.type === 'ring' && event.session && event.from && !ringing) set({ session: event.session, with: (event.with ?? [event.from]).filter((one) => one !== me), video: event.video === true }); });
  const over = useCallback(() => set(null), []);
  return now && <Calling key={now.session ?? now.with.join()} ring={now} onOver={over} />;
}

function Calling({ ring: { with: to, video, session }, onOver }: { ring: Ring; onOver: () => void }) {
  const { t } = useWords(); const members = use<{ members: Member[] }>('members'); const dialog = useRef<HTMLDialogElement>(null);
  const [talk, setTalk] = useState<Talk | null>(null); const [failed, setFailed] = useState<string | null>(null); const started = useRef(false);
  const people: Party[] = to.map((address) => members.data?.members.find((member) => member.address === address) ?? { address }); const names = people.map(called).join(', ');
  const begin = useCallback(async () => {
    if (started.current) return; started.current = true;
    try { const id = session ?? (await call<{ session: string }>('call.start', { with: to, video })).session; const made = new Talk(id, !session, video); setTalk(made); await made.begin(); } catch (reason) { started.current = false; setFailed((reason as { code?: string }).code ?? 'error'); }
  }, [session, to, video]);
  useEffect(() => { const box = dialog.current; if (box && !box.open) box.showModal(); return () => box?.close(); }, []);
  useEffect(() => { keepListening(true); return () => keepListening(false); }, []);
  useEffect(() => () => { void talk?.end(); }, [talk]);
  // Who calls has asked for it already; who is called is asked.
  useEffect(() => { if (!session && canTalk()) void begin(); }, [session, begin]);
  const refuse = () => { if (session && !talk) void call('call.say', { session, word: 'no' }).then(() => call('call.end', { session })).catch(() => undefined); onOver(); };
  return <dialog ref={dialog} className="calling" aria-label={t('call.with', { name: names })} onCancel={(event) => { event.preventDefault(); if (talk) void talk.end(); else refuse(); }}>
    {talk ? <InCall talk={talk} people={people} names={names} onOver={onOver} /> : <>
      <div className="calling-faces">{people.map((who) => <Avatar key={who.address} who={who} size="big" />)}</div><h2>{names}</h2>
      <p role="status">{!canTalk() ? t('call.cannot') : session ? t(video ? 'call.ringsVideo' : 'call.rings') : failed ? '' : t('call.ringing')}</p><Reason code={failed} />
      <p className="calling-keys">{session && canTalk() && <button type="button" className="call-key is-main" onClick={() => void begin()}><Icon name="sparkle" full /><span>{t('call.answer')}</span></button>}<button type="button" className="call-key" onClick={refuse}><Icon name="cross" full /><span>{t(session ? 'call.decline' : 'close')}</span></button></p></>}
  </dialog>;
}

/** A canvas of the call itself, put where the page wants it. */
function Seen({ canvas, className, label }: { canvas: HTMLCanvasElement; className: string; label: string }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => { place.current?.replaceChildren(canvas); }, [canvas]);
  return <div ref={place} className={className} role="img" aria-label={label} />;
}

function InCall({ talk, people, names, onOver }: { talk: Talk; people: Party[]; names: string; onOver: () => void }) {
  const { t } = useWords(); const state = useSyncExternalStore(talk.watch, () => talk.state); const [since, setSince] = useState(0);
  useEffect(() => { if (state.state !== 'talking') return; const began = Date.now(); const tick = window.setInterval(() => setSince(Math.floor((Date.now() - began) / 1000)), 1000); return () => window.clearInterval(tick); }, [state.state]);
  useEffect(() => { if (state.state !== 'over') return; const wait = window.setTimeout(onOver, state.why === null ? 0 : 2200); return () => window.clearTimeout(wait); }, [state.state, state.why, onOver]);
  const others = [...talk.others]; const pictures = others.filter(([, other]) => other.pictured);
  const called_ = (address: string) => called(people.find((who) => who.address === address) ?? { address });
  return <>
    {pictures.length > 0 ? <div className="calling-pictures">{pictures.map(([address, other]) => <Seen key={address} canvas={other.canvas} className="calling-picture" label={called_(address)} />)}</div> : <div className="calling-faces">{people.map((who) => <Avatar key={who.address} who={who} size="big" />)}</div>}
    <h2>{names}</h2>
    <p role="status">{state.state === 'ringing' ? t('call.ringing') : state.state === 'talking' ? `${clock(since)}${state.quiet.length ? ` ${t('call.quiet')}` : ''}` : t(state.why === 'no' ? 'call.no' : state.why === 'silence' ? 'call.silence' : state.why === 'microphone' ? 'call.microphone' : 'call.over')}</p>
    {state.state === 'talking' && <div className="calling-scenes">{others.map(([address, other]) => <figure key={address}><Seen canvas={other.scene} className="scene" label={t('call.theirSymbol', { name: called_(address) })} /><figcaption>{called_(address)}</figcaption></figure>)}<figure><Seen canvas={talk.scene} className="scene" label={t('call.ownSymbol')} /><figcaption>{t('member.you')}</figcaption></figure></div>}
    {state.picture && <Seen canvas={talk.own} className="calling-own" label={t('call.ownPicture')} />}
    {state.state !== 'over' && <p className="calling-keys">{state.state === 'talking' && <><Press icon="bell" className="call-key" full={!state.muted} label={t(state.muted ? 'call.unmute' : 'call.mute')} onClick={() => talk.mute(!state.muted)}><span>{t(state.muted ? 'call.unmute' : 'call.mute')}</span></Press><Press icon="eye" className="call-key" full={state.picture} label={t(state.picture ? 'call.hide' : 'call.show')} onClick={() => void talk.show(!state.picture)}><span>{t(state.picture ? 'call.hide' : 'call.show')}</span></Press></>}<Press icon="cross" className="call-key is-end" full label={t('call.end')} onClick={() => void talk.end()}><span>{t('call.end')}</span></Press></p>}
  </>;
}
