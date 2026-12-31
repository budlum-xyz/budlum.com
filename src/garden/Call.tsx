/**
 * A call between phones: codes going both ways, and no server that hears
 * them. On the page those who speak are their flowers. They grow when somebody
 * is there, open and close with what is said, turn to whoever says it, and are
 * gone when it is over. The call goes on while its tab waits behind others;
 * closing the tab, or all that came out of its button, ends it.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Stand } from '../own/living.ts';
import { Meadow, type Scene } from '../own/Meadow.tsx';
import { Duo, Sign } from '../own/Sign.tsx';
import { clock } from './bits';
import { Live } from './Codes';
import { call } from './local';
import { called, Face, flowerOf, GroupFace, useGarden, useMembers, useMe } from './People';
import { keepListening, useEvents } from './session';
import { Cut, Press, Tab, useHere } from './Tab';
import { close, open, pair, type Tab as OneTab } from './tabs';
import { canShare, canTalk, RINGS, Talk, type Frame } from './talk';
import type { Party, Ringing } from './types';
import { useReason, useWords } from './words';
import { callsIn } from './writes';

type Ring = { garden: string; with: string[]; video: boolean; group: boolean; /** Set when somebody else rings. */ session?: string; from?: string; /** Since when they do, and who is known to wait there. */ since?: number; there?: string[]; talk: Talk | null; failed: string | null };
let now: Ring | null = null; let self = ''; let members: ReadonlyMap<string, unknown> = new Map(); const watchers = new Set<() => void>();
const set = (next: Ring | null) => { now = next; watchers.forEach((watch) => watch()); };
const useRing = () => useSyncExternalStore((watch) => { watchers.add(watch); return () => { watchers.delete(watch); }; }, () => now, () => null);
const TAB = { kind: 'call', rest: '' } as const;

/** The app takes eight into one session, and one of them is here. Whoever calls more holds as many sessions as that takes, of about one size: a call of two is something else than one of a group. */
const EIGHT = 7; export const MOST_CALLED = 28;
const split = (all: readonly string[]) => { const n = Math.max(1, Math.ceil(all.length / EIGHT)); return Array.from({ length: n }, (_, i) => all.filter((_one, at) => at % n === i)); };
/** One that could not begin or is over is in nobody's way. */
const past = (one: Ring | null) => !!one && (one.failed !== null || one.talk?.state.state === 'over');

/** Call somebody, or everybody of a group who is there. The tab is opened by whoever asks for it. */
export async function startCall(what: { garden: string; with: string[]; video: boolean; group: boolean }): Promise<void> { if ((now && !past(now)) || !what.with.length) return; set({ ...what, with: what.with.slice(0, MOST_CALLED), talk: null, failed: null }); if (canTalk()) void begin(); }
/** The first session that stands waits so long for the others: what comes about later is let go of, and rings for nobody. */
const TOGETHER = 4000;
function starts(ring: Ring): Promise<{ ids: string[]; many: number }> {
  const parts = split(ring.with); return new Promise((done, fails) => {
    const ids: string[] = []; let many = 0; let open_ = parts.length; let over = false; let wait = 0; /* Whoever hangs up meanwhile waits for none of them. */ const looks = () => { if (now !== ring) goes(); }; const goes = () => { if (over) return; over = true; watchers.delete(looks); window.clearTimeout(wait); done({ ids, many }); };
    watchers.add(looks); for (const some of parts) call<{ session: string }>('call.start', { garden: ring.garden, with: some, video: ring.video, group: ring.group }).then(({ session }) => {
      open_ -= 1; if (over) { void call('call.end', { garden: ring.garden, session }).catch(() => undefined); return; }
      ids.push(session); many += some.length; if (!open_ || now !== ring) goes(); else wait ||= window.setTimeout(goes, TOGETHER);
    }, (reason: unknown) => { open_ -= 1; if (over || open_) return; if (ids.length) goes(); else { over = true; watchers.delete(looks); fails(reason as Error); } });
  });
}
async function begin() {
  const mine = now; if (!mine || mine.talk) return;
  try {
    // Whom one session does not reach another may: only when none of them came about is it no call.
    const { ids, many } = mine.session ? { ids: [mine.session], many: mine.with.length } : await starts(mine);
    if (now !== mine) { for (const session of ids) void call('call.end', { garden: mine.garden, session }).catch(() => undefined); return; }
    const talk = new Talk(mine.garden, ids, !mine.session, mine.video, self, many, (id) => members.has(id)); set({ ...mine, talk, failed: null }); await talk.begin(); gathers();
  } catch (reason) { const one = now; if (one && (one === mine || (one.garden === mine.garden && one.with === mine.with))) { set({ ...one, talk: null, failed: (reason as { code?: string }).code ?? 'error' }); void one.talk?.end(); } }
}
/** End it, or say no to it. */
function hang() { const { talk, session, garden, group } = now ?? {}; set(null); if (group && !talk) for (const one of alsoOf(garden)) says(one, 'no'); if (talk) void talk.end(); else if (session) void call('call.say', { garden, session, word: 'no' }).then(() => call('call.end', { garden, session })).catch(() => undefined); }

/** Who rang while another call went on, since when, and who is there: they may still wait when that one is over. */
type Later = { garden: string; ring: Parameters<typeof rung>[1]; since: number; there: string[] };
const later: Later[] = []; let looksLater = false; const isLate = (since: number) => Date.now() - since >= RINGS;
/** Let go of a call that rings, with a word or without one. */
const says = ({ garden, ring }: Later, word?: 'no') => void (word ? call('call.say', { garden, session: ring.session, word }) : Promise.resolve()).catch(() => undefined).then(() => call('call.end', { garden, session: ring.session })).catch(() => undefined);
/** Whether the whole group is called: an app from before does not say so. */
const ofGroup = (ring: Later['ring'], me: string | null) => ring.group || ring.with.filter((one) => one !== me).length > 1;
/** Take out what else rings in this group: there is one call in each, and whoever is in it hears all of them. */
const alsoOf = (garden: string | undefined) => { const some = later.filter((one) => one.garden === garden && ofGroup(one.ring, self)); for (const one of some) later.splice(later.indexOf(one), 1); return some; };
/** Whoever else called the group this user is in the call of, at the same time or later, is in the same call. */
function gathers() { const { talk, group, garden } = now ?? {}; if (!talk || !group || past(now)) return; for (const one of alsoOf(garden)) { if (isLate(one.since)) says(one); else talk.joins(one.ring.session, one.ring.from); } }
/** Ring for whoever still waits, the first of them first. What they said meanwhile tells whether they do. */
async function ringsLater(me: string | null) {
  // One of them is asked about at a time, so they ring in their order.
  if (looksLater) return; looksLater = true;
  try { while (!now && later.length) {
    const one = later.shift(); if (!one) return; const { garden, ring, since } = one; const there = new Set(one.there); const gone = () => call('call.end', { garden, session: ring.session }).catch(() => undefined);
    if (isLate(since)) { void gone(); continue; } const said = await call<{ frames: Frame[] }>('call.next', { garden, session: ring.session }).catch(() => null);
    /* The app has no answer at this moment. */ if (!said) { later.unshift(one); await new Promise((wait) => { window.setTimeout(wait, 1000); }); continue; }
    waitsStill(there, said.frames); if (!there.size || isLate(since)) { void gone(); continue; } if (now) { later.unshift({ ...one, there: [...there] }); return; }
    rung(garden, ring, me, since, [...there]);
  } } finally { looksLater = false; }
}
/** Who is there after these words. */
function waitsStill(there: Set<string>, frames: Pick<Frame, 'from' | 'word'>[]) { for (const { from, word } of frames) { if (word === 'here') there.add(from); if (word === 'bye' || word === 'no') there.delete(from); } }

/** Somebody rings: the page is told by the app, or was opened by its notification. */
export function rung(garden: string, ring: Pick<Ringing, 'session' | 'from' | 'with' | 'video' | 'group'>, me: string | null, since = Date.now(), there = [ring.from]) {
  // Two who call each other at the same time are in one call: the one of whoever has the lower address. The other lets go of their own and is in it.
  const both = !!now && !now.session && !now.group && ring.with.length <= 2 && now.garden === garden && now.with[0] === ring.from && now.talk?.state.state !== 'talking' && !past(now); const yields = both && !!me && ring.from < me; const video = now?.video === true;
  if (now && !past(now) && !yields) { if (now.session !== ring.session && !later.some((one) => one.ring.session === ring.session)) later.push({ garden, ring, since, there }); gathers(); return; } const before = now?.talk; const others = ring.with.filter((one) => one !== me);
  set({ garden, session: ring.session, from: ring.from, with: others, group: ofGroup(ring, me), video: yields ? video : ring.video, since, there, talk: null, failed: null }); void before?.end(); open('call'); if (yields) void begin();
}
/** While somebody rings it is heard whether they still wait: one who gave up, or whose phone went away, does not ring on here. */
function useStillRings(ring: Ring | null) {
  const { garden, session, from } = ring ?? {}; const waits = session !== undefined && !ring?.talk;
  useEffect(() => {
    if (!waits || !session) return; const there = new Set(ring?.there ?? (from ? [from] : []));
    const over = () => { if (now?.session !== session || now.talk) return; set(null); close(TAB); void call('call.end', { garden, session }).catch(() => undefined); };
    const timer = window.setInterval(() => void call<{ frames: Frame[] }>('call.next', { garden, session }).then(({ frames }) => { for (const { from: who, word } of frames) { /* It was let in while this was asked: the call hears it itself. */ if (word && now?.session === session && now.talk) { now.talk.hears(who, word); continue; } waitsStill(there, [{ from: who, word }]); if (!there.size) over(); } }).catch(() => undefined), 1000); const late = window.setTimeout(over, Math.max(0, RINGS - (Date.now() - (ring?.since ?? Date.now()))));
    return () => { window.clearInterval(timer); window.clearTimeout(late); };
  }, [waits, garden, session, from]);
}
const quiet: Talk['state'] = { state: 'ringing', why: null, muted: false, picture: null, quiet: [], since: 0 };
const useTalk = (talk: Talk | null) => useSyncExternalStore((watch) => talk?.watch(watch) ?? (() => undefined), () => talk?.state ?? quiet, () => quiet);
/** Who rings is let in here, whichever tab is open; and a call whose tab is gone is over. */
export function Calls({ tabs }: { tabs: readonly OneTab[] }) {
  const mine = useRing(); const me = useMe(); self = me ?? ''; members = useMembers(mine?.garden ?? ''); const stood = useRef(false); const stands = tabs.some((tab) => tab.kind === 'call'); const on = mine !== null; useStillRings(mine);
  useEvents((event) => { if (event.type === 'ring' && event.session && event.from) rung(event.garden ?? '', { session: event.session, from: event.from, with: event.with ?? [event.from], video: event.video === true, group: event.group === true }, me); });
  useEffect(() => { if (stands) { stood.current = true; if (!now) close(TAB); } else if (stood.current) { stood.current = false; if (now) hang(); } }, [stands]);
  useEffect(() => { if (!on) void ringsLater(me); }, [on]);
  useEffect(() => { if (!on) return; keepListening(true); return () => keepListening(false); }, [on]);
  // Whoever comes later finds the call of a group, and joins it.
  const talks = mine?.group && mine.talk && !past(mine) ? mine.garden : null; useEffect(() => { callsIn(talks); return () => callsIn(null); }, [talks]);
  // It is said why it ended, and then the tab is gone, also where it waits behind others and nobody sees it.
  const talk = mine?.talk ?? null; const { state, why } = useTalk(talk); useEffect(() => { if (state !== 'over') return; const wait = window.setTimeout(() => { if (now?.talk === talk) { set(null); close(TAB); } }, why === null || why === 'bye' ? 900 : 2400); return () => window.clearTimeout(wait); }, [state, why, talk]);
  return null;
}

/** Whether this user is in the call of this group, or it rings here. */
/** Whether this user is in any call: there is one at a time. */
export const useInAnyCall = () => { const mine = useRing(); return mine !== null && !past(mine); };
export const useCallOf = (garden: string) => { const mine = useRing(); return mine !== null && mine.group && mine.garden === garden && !past(mine); };

/** A canvas of the call itself, put where the page wants it. */
function Seen({ canvas, className, label, shaped }: { canvas: HTMLCanvasElement; className: string; label: string; /** It has the shape of what it shows, as far as there is room. */ shaped?: boolean }) { const place = useRef<HTMLDivElement>(null); useEffect(() => { place.current?.replaceChildren(canvas); }, [canvas]); return <div ref={place} className={className} role="img" aria-label={label} style={shaped && canvas.width ? { aspectRatio: String(Math.max(0.8, Math.min(1.8, canvas.width / canvas.height))) } : undefined} />; }
/** What somebody shows, which fills the whole screen when it is pressed, and no longer when it is pressed again. */
function Shown({ canvas, name, large, screen, shaped }: { canvas: HTMLCanvasElement; name: string; large: string; screen: boolean; shaped: boolean }) { const button = useRef<HTMLButtonElement>(null); return <button ref={button} type="button" className={`stage-shown${screen ? ' is-screen' : ''}`} aria-label={`${name}: ${large}`} onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void button.current?.requestFullscreen?.().catch(() => undefined); }}><Seen canvas={canvas} className={`stage-picture${screen ? ' is-screen' : ''}`} label={name} shaped={shaped} /></button>; }

/** So many stand there: whoever joins after them is heard, and is among the codes and the pictures. */
const STAND = 14;
/** Where they stand when they speak: two face each other, and more of them stand in a half circle with the tall ones behind. */
function speakers(count: number, small: boolean, phone: boolean, rings: boolean) {
  return (width: number, height: number): Scene => {
    /* Above the one who rings stands who it is. */ const s = Math.min((phone ? (small ? 0.18 : rings ? 0.38 : 0.343) : small ? 0.25 : rings ? 0.5 : 0.46) * Math.min(1, 2.7 / Math.max(2, count * 0.82)), rings ? (height - 88) / 372 : height / 440); const stands: Stand[] = Array.from({ length: count }, (_, i) => {
      if (count === 1) return { x: width / 2, y: height, s, stem: 210, bend: 8, rx: 14, ry: -10 }; const u = i / (count - 1); const spread = small ? 0.2 : Math.min(0.68, 0.24 + 0.16 * (count - 1)); const x = 0.5 + (u - 0.5) * spread; const middle = 1 - Math.abs(u - 0.5) * 2;
      const stem = count === 2 ? (small ? 165 : i ? 225 : 250) : 190 + middle * 120 + (i % 2) * 22; return { x: x * width, y: height, s, stem, bend: (0.5 - u) * 32, rx: 12, ry: Math.max(-36, Math.min(36, (0.5 - u) * 70)), leafAt: count > 2 && middle > 0.5 ? 0.3 : 0.42 };
    }); return { stands };
  };
}
export function OneCall() {
  const { t } = useWords(); const reason = useReason(); const here = useHere(); const mine = useRing(); const garden = mine?.garden ?? ''; const members = useMembers(garden); const line = useGarden(garden); const me = useMe() ?? ''; const talk = mine?.talk ?? null; const [coded, setCoded] = useState(false);
  const state = useTalk(talk); const [, tick] = useState(0); const talking = state.state === 'talking';
  useEffect(() => { if (!talking) return; const timer = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(timer); }, [talking]);
  useEffect(() => { talk?.look(coded); return () => talk?.look(false); }, [talk, coded]);
  const rings = mine !== null && mine.session !== undefined && !talk; const others = talk ? [...talk.others] : []; const pictured = others.filter(([, other]) => other.pictured); const screens = pictured.filter(([, other]) => other.screen); const faces = pictured.filter(([, other]) => !other.screen); const shares = screens.length > 0; const shown = screens[0] ?? faces[0]; const over = state.state === 'over'; const here_ = mine ? (rings ? [mine.from ?? mine.with[0]] : talking ? mine.with : []) : []; const crowd = mine?.group ? (rings ? here_ : talking ? others.map(([id]) => id).slice(0, STAND) : []) : here_; const standing = over ? [] : rings ? crowd : [...crowd, me];
  const scene = useMemo(() => speakers(Math.max(standing.length, rings ? 1 : mine?.group ? standing.length : 2), shown !== undefined, here.plan.phone, rings), [standing.length, shown !== undefined, rings, mine?.group, here.plan.phone]);
  if (!mine) return <Tab name={t('tab.call')} title={null}><span /></Tab>;
  const people: Party[] = mine.with.map((address) => members.get(address) ?? { address }); const caller = members.get(mine.from ?? '') ?? people[0]; const group = mine.group && line; const name = group ? line.name : people.map(called).join(', '); const nameOf = (address: string) => called(members.get(address) ?? { address });
  const sub = !canTalk() ? t('call.cannot') : mine.failed ? reason(mine.failed) : over ? t(state.why === 'no' ? 'call.no' : state.why === 'silence' ? 'call.silence' : state.why === 'microphone' ? 'call.microphone' : 'call.over') : talking ? clock(Math.max(0, Math.floor((Date.now() - state.since) / 1000)), 2) : <span className="waits-for">{t('call.ringing')}</span>;
  const end = () => { hang(); close(TAB); }; const levels = talking && talk && !over ? () => standing.map((id) => (id === me ? talk.level : talk.others.get(id)?.level ?? 0)) : undefined; const flowers = <Meadow people={standing.map((address) => flowerOf({ address }))} scene={scene} grows shadow={false} voices={levels} rings={rings} plays={!talking} className="call-flowers" />;
  if (rings) return <Tab name={name} title={null} asks fixed className="is-ringing" foot={<div className="call-answer"><button type="button" className="button is-line" onClick={end}>{t('call.decline')}</button>{canTalk() && <button type="button" className="button" onClick={() => void begin()}>{t('call.answer')}</button>}</div>}><div className="call-from" role="alert"><strong>{group ? line.name : called(caller)}</strong><span>{canTalk() ? (group ? t('call.from', { name: called(caller) }) : t(mine.video ? 'call.ringsPicture' : 'call.rings')) : t('call.cannot')}</span></div><div className="call-stage">{flowers}</div><Cut /></Tab>;
  const face = group ? <GroupFace garden={line} size={30} /> : people[0] && <Face who={people[0]} size={30} />; const own = talk && state.picture === 'face';
  return <Tab name={name} title={name} sub={sub} face={face} fixed onTitle={() => (group ? here.open('group', garden) : people[0] && here.open('person', pair(garden, people[0].address)))} signs={talking && <Press sign={<Duo name="take" on={coded} />} label={t(coded ? 'film.hide' : 'call.codes')} onClick={() => setCoded(!coded)} />}
    foot={<div className="call-signs">
      <button type="button" className="press" aria-label={t(state.muted ? 'call.unmute' : 'call.mute')} title={t(state.muted ? 'call.unmute' : 'call.mute')} aria-pressed={state.muted} disabled={!talking} onClick={() => talk?.mute(!state.muted)}><Sign name="mic" size={24} off={state.muted} /></button>
      <button type="button" className="press" aria-label={t(own ? 'call.hide' : 'call.show')} title={t(own ? 'call.hide' : 'call.show')} aria-pressed={own === true} disabled={!talking} onClick={() => void talk?.show(own ? null : 'face')}><Duo name="camera" on={own === true} size={24} /></button>
      {canShare() && <button type="button" className="press" aria-label={t(state.picture === 'screen' ? 'call.unshare' : 'call.share')} title={t(state.picture === 'screen' ? 'call.unshare' : 'call.share')} aria-pressed={state.picture === 'screen'} disabled={!talking} onClick={() => void talk?.show(state.picture === 'screen' ? null : 'screen')}><Duo name="screen" on={state.picture === 'screen'} size={24} /></button>}
      <button type="button" className="press" aria-label={t('call.end')} title={t('call.end')} onClick={end}><Sign name="cross" size={24} /></button></div>}>
    <div className={`call-stage${shown ? ' has-picture' : ''}${shown?.[1].screen ? ' is-screen' : ''}${coded ? ' is-coded' : ''}`}>
      {coded && talk ? <div className="call-codes">{others.map(([id, other]) => <span key={id}><Live canvas={other.scene.canvas} size={others.length > 1 ? 118 : 168} label={t('film.label')} /><small>{nameOf(id)}</small></span>)}<span><Live canvas={talk.scene.canvas} size={others.length > 1 ? 118 : 168} label={t('film.label')} /><small>{t('member.you')}</small></span></div>
        : <>{shown && <div className="call-picture">{shares && <div className="stage-screens">{screens.map(([id, other]) => <Shown key={id} canvas={other.canvas} name={nameOf(id)} large={t('call.large')} screen shaped={false} />)}</div>}
          {faces.length > 0 && <div className={`stage-faces${shares ? ' is-beside' : faces.length > 1 ? ' is-many' : ''}`}>{faces.map(([id, other]) => <Shown key={id} canvas={other.canvas} name={nameOf(id)} large={t('call.large')} screen={false} shaped={!shares && faces.length === 1} />)}{own && talk && (shares || faces.length > 1) && <Seen canvas={talk.own} className="stage-picture" label={t('call.ownPicture')} />}</div>}
          {own && talk && !(faces.length && (shares || faces.length > 1)) && <Seen canvas={talk.own} className="stage-own" label={t('call.ownPicture')} />}</div>}{!shown && own && talk && <Seen canvas={talk.own} className="stage-own is-alone" label={t('call.ownPicture')} />}{(!shown || shown[1].screen) && flowers}</>}</div><Cut /></Tab>;
}
