/**
 * A call between members' phones: two streams of QR symbols, one each way. It
 * stands in a tab beside the others, and goes on while another lies over it;
 * closing its tab, or all that came out of its button, ends it.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Meadow } from '../own/Meadow';
import { call } from './local';
import { called, clock, Person, Press, Reason, Top, useMembers } from './bits';
import { useHere } from './Nest';
import { keepListening, useEvents, useSession } from './session';
import { close, open, type Tab } from './tabs';
import { canShare, canTalk, Talk } from './talk';
import type { Party } from './types';
import { useWords } from './words';

type Ring = { with: string[]; video: boolean; /** Set when somebody else rings. */ session?: string; talk: Talk | null; failed: string | null };
let now: Ring | null = null; const watchers = new Set<() => void>();
const set = (next: Ring | null) => { now = next; watchers.forEach((watch) => watch()); };
const useRing = () => useSyncExternalStore((watch) => { watchers.add(watch); return () => { watchers.delete(watch); }; }, () => now, () => null);

/** Call `with`: the call opens beside the tab it was made in. */
export function ring(who: string[], video: boolean, from: Tab | null) {
  if (!now) { set({ with: who, video, talk: null, failed: null }); if (canTalk()) void begin(); }
  open('call', '', from);
}
async function begin() {
  const mine = now; if (!mine || mine.talk) return;
  try {
    const id = mine.session ?? (await call<{ session: string }>('call.start', { with: mine.with, video: mine.video })).session;
    if (now !== mine) { void call('call.end', { session: id }).catch(() => undefined); return; }
    const talk = new Talk(id, !mine.session, mine.video); set({ ...mine, talk, failed: null }); await talk.begin();
  } catch (reason) { if (now) set({ ...now, talk: null, failed: (reason as { code?: string }).code ?? 'error' }); }
}
/** End it, or say no to it. */
function hang() {
  const { talk, session } = now ?? {}; set(null);
  if (talk) void talk.end(); else if (session) void call('call.say', { session, word: 'no' }).then(() => call('call.end', { session })).catch(() => undefined);
}

/** Who rings is let in here, whichever tab is open; and a call whose tab is gone is over. */
export function Calls({ tabs }: { tabs: Tab[] }) {
  const mine = useRing(); const me = useSession().status?.address; const stood = useRef(false); const stands = tabs.some((tab) => tab.kind === 'call'); const on = mine !== null;
  useEvents((event) => { if (event.type === 'ring' && event.session && event.from && !now) { set({ session: event.session, with: (event.with ?? [event.from]).filter((one) => one !== me), video: event.video === true, talk: null, failed: null }); open('call'); } });
  useEffect(() => { if (stands) { stood.current = true; if (!now) close({ kind: 'call', rest: '' }); } else if (stood.current) { stood.current = false; if (now) hang(); } }, [stands]);
  useEffect(() => { if (!on) return; keepListening(true); return () => keepListening(false); }, [on]);
  return null;
}

/** A canvas of the call itself, put where the page wants it. */
function Seen({ canvas, className, label }: { canvas: HTMLCanvasElement; className: string; label: string }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => { place.current?.replaceChildren(canvas); }, [canvas]);
  return <div ref={place} className={className} role="img" aria-label={label} />;
}
const quiet: Talk['state'] = { state: 'ringing', why: null, muted: false, picture: null, quiet: [], since: 0 };
export function OneCall() {
  const { t } = useWords(); const here = useHere(); const mine = useRing(); const members = useMembers(); const me = useSession().status?.address ?? ''; const talk = mine?.talk ?? null;
  const state = useSyncExternalStore((watch) => talk?.watch(watch) ?? (() => undefined), () => talk?.state ?? quiet, () => quiet); const [, tick] = useState(0); const talking = state.state === 'talking';
  useEffect(() => { if (!talking) return; const timer = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(timer); }, [talking]);
  // It is said why it ended, and then the tab is gone.
  useEffect(() => { if (state.state !== 'over') return; const wait = window.setTimeout(() => { if (now?.talk === talk) { set(null); close({ kind: 'call', rest: '' }); } }, state.why === null ? 0 : 2200); return () => window.clearTimeout(wait); }, [state.state, state.why, talk]);
  if (!mine) return null;
  const people: Party[] = mine.with.map((address) => members.get(address) ?? { address }); const names = people.map(called).join(', '); const others = talk ? [...talk.others] : []; const shown = others.find(([, other]) => other.pictured); const nameOf = (address: string) => called(people.find((who) => who.address === address) ?? { address });
  const sub = !canTalk() ? t('call.cannot') : mine.failed ? '' : state.state === 'over' ? t(state.why === 'no' ? 'call.no' : state.why === 'silence' ? 'call.silence' : state.why === 'microphone' ? 'call.microphone' : 'call.over') : talking ? clock(Math.max(0, Math.floor((Date.now() - state.since) / 1000))) : t(mine.session && !talk ? 'call.rings' : 'call.ringing');
  const flowers = [...mine.with.map((id) => ({ id, here: talking || mine.session !== undefined })), { id: me, here: talking || mine.session === undefined }];
  // The flowers speak: their petals follow how loud each voice is.
  const voices = talking && talk ? () => [...mine.with.map((id) => talk.others.get(id)?.level ?? 0), talk.level] : undefined;
  const share = () => { if (state.picture === 'screen') void talk?.show(null); else void talk?.show('screen'); }; const rings = mine.session !== undefined && !talk;
  // What can be done stands beside the name, as in a chat: nothing lies over the picture, and nothing at its foot.
  return <div className="panel is-full is-call">
    <Top who={people[0]} title={names} sub={sub} over={shown !== undefined} onTitle={people.length === 1 ? () => here.open('member', people[0].address) : undefined}>
      {rings && canTalk() && <Press icon="bell" lit label={t('call.answer')} onClick={() => void begin()} />}
      {talking && talk && <><Press icon="bell" lit={!state.muted} label={t(state.muted ? 'call.unmute' : 'call.mute')} onClick={() => talk.mute(!state.muted)} />
        <Press icon={state.picture === 'face' ? 'eye' : 'shut'} lit={state.picture === 'face'} label={t(state.picture === 'face' ? 'call.hide' : 'call.show')} onClick={() => void talk.show(state.picture === 'face' ? null : 'face')} />
        {canShare() && <Press icon="copy" lit={state.picture === 'screen'} label={t(state.picture === 'screen' ? 'call.unshare' : 'call.share')} onClick={share} />}</>}
      <Press icon="cross" danger label={t(rings ? 'call.decline' : 'call.end')} onClick={() => { hang(); close({ kind: 'call', rest: '' }); }} /></Top>
    <div className={`stage${shown ? ' is-shown' : ''}`}>
      {shown ? <Seen canvas={shown[1].canvas} className={`stage-picture${shown[1].screen ? ' is-screen' : ''}`} label={nameOf(shown[0])} /> : <Meadow people={flowers} voices={voices} className="stage-garden" />}
      {shown?.[1].screen && people[0] && <span className="stage-who"><Person who={people[0]} /></span>}
      {state.picture && talk && <Seen canvas={talk.own} className={`stage-own is-${state.picture}`} label={t('call.ownPicture')} />}
      <Reason code={mine.failed} />
    </div></div>;
}
