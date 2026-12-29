/** Everybody one speaks with: the groups, and one by one. And how a group begins: it is founded, or one is invited into it. */
import { useEffect, useMemo, useState } from 'react';
import { pageHref } from '../metadata';
import { Meadow } from '../own/Meadow.tsx';
import { Code, Copy, Field, Nothing, Row, Waits } from './bits';
import { call, LocalError } from './local';
import { isGame } from './game';
import { gardenName, linkOf } from './link';
import { called, Face, flowerOf, GroupFace, useGarden, useKnown, useMe, useRunning } from './People';
import { thisDevice } from './device';
import { fileFor, loadRelease, newer } from './release';
import { refreshStatus, use, useEach, useSession } from './session';
import { Cut, Press, Tab, useHere } from './Tab';
import { instead, pair, type Named } from './tabs';
import type { Chat, GardenLine, Invite as Ticket, Last } from './types';
import { moment, useReason, useWords } from './words';

type Entry = { key: string; at: number; pinned: boolean; news: number } & ({ line: GardenLine } | { garden: string; chat: Chat });
/** What was said last, in few words. */
function useLast() { const { t } = useWords(); return (last: Last | null | undefined, from?: string | null) => { if (!last) return ''; if (last.kind === 'text' && isGame(last.text)) return from ? t('chat.plays', { name: from }) : last.text.slice(2); if (last.kind !== 'text') return from ? t(`chats.${last.kind}`, { name: from }) : t(`chat.${last.kind}`); return from ? `${from}: ${last.text}` : last.text; }; }
/** Whether a chat says nothing for a while. */
export const muted = (until: number | undefined) => (until ?? 0) > Date.now();
/** In how many places something new was said: the ribbon in the book. */
export function useNews(): number { const { status } = useSession(); return (status?.gardens ?? []).reduce((sum, line) => sum + (muted(line.muted_until) ? 0 : line.unread ? 1 : 0) + (line.news ?? 0), 0); }

/** What Budlum itself has to say: a newer app lies on the site. */
function useUpdate(): { version: string; file: string } | null {
  const { status } = useSession(); const [found, setFound] = useState<{ version: string; file: string } | null>(null); useEffect(() => { let here = true; void loadRelease(pageHref()).then((release) => { const mine = fileFor(release, thisDevice()); if (here && mine) setFound({ version: mine.version, file: pageHref(`garden/${mine.file}`) }); }); return () => { here = false; }; }, []);
  return found && status?.version && newer(found.version, status.version) ? found : null;
}

export function Chats({ chosen, onPlay }: { /** The tab beside this one, so that its line is marked. */ chosen: Named | null; /** They came to play: then only the groups stand here, and each leads into its game. */ onPlay?: (garden: string) => void }) {
  const { t, language } = useWords(); const here = useHere(); const last = useLast(); const { status } = useSession(); const running = useRunning(); const { data, error, again } = useEach<{ chats: Chat[] }>('chats', running, {}, (event) => event.type === 'chats' || event.type === 'chat'); const known = useKnown(); const reason = useReason(); const update = useUpdate();
  const all = useMemo<Entry[]>(() => {
    const groups: Entry[] = (status?.gardens ?? []).map((line) => ({ key: line.chain_id, at: line.said?.at ?? 0, pinned: false, news: muted(line.muted_until) ? 0 : line.unread ?? 0, line })); const chats: Entry[] = [...data].flatMap(([garden, answer]) => answer.chats.map((chat) => ({ key: chat.session, at: chat.last?.at ?? 0, pinned: chat.pinned, news: muted(chat.muted_until) ? 0 : chat.unread || Number(chat.marked), garden, chat })));
    return [...groups.filter((one) => !onPlay || ('line' in one && one.line.runs !== false && one.line.state === 'open')), ...(onPlay ? [] : chats)].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
  }, [status, data, onPlay]);
  return <Tab name={t(onPlay ? 'land.which' : 'tab.chats')} signs={<Press sign="plus" label={t('gardens.new')} onClick={() => here.open('found')} />}>
    {error && !all.length ? <Nothing again={t('again')} onAgain={() => again()}>{reason(error)}</Nothing> : <ul className="rows">{all.map((one) => {
      if ('line' in one) { const { line } = one; const from = line.said && !line.said.mine && line.said.from ? called(known.get(line.said.from.address) ?? line.said.from) : null; const waits = line.runs !== false && line.state !== 'open'; return <Row key={one.key} face={<GroupFace garden={line} />} title={line.name} line={waits ? t(line.state === 'joining' ? 'enter.joining' : 'enter.starting') : line.said ? last(line.said, from) : line.runs === false ? t('gardens.asleep') : t('gardens.people', { count: line.members ?? line.people?.length ?? 1 })} time={line.said ? moment(line.said.at, language, t) : undefined} news={one.news} newsLabel={t('chat.unread', { count: one.news })} chosen={chosen?.kind === 'group' && chosen.rest === line.chain_id} onClick={() => (onPlay ? onPlay(line.chain_id) : here.open('group', line.chain_id))} />; }
      const { chat, garden } = one; const other = chat.with[0]; const who = other ? known.get(other.address) ?? other : null; const rest = pair(garden, chat.session); return <Row key={one.key} face={who && <Face who={who} />} title={chat.with.map((person) => called(known.get(person.address) ?? person)).join(', ')} line={last(chat.last)} time={chat.last ? moment(chat.last.at, language, t) : undefined} news={one.news} newsLabel={t('chat.unread', { count: one.news })} chosen={chosen?.kind === 'chat' && chosen.rest === rest} onClick={() => here.open('chat', rest)} />;
    })}{update && !onPlay && <Row face={<GroupFace garden={{ chain_id: 'budlum', name: 'Budlum' }} className="is-budlum" />} title="Budlum" line={t('chats.update', { version: update.version })} file={update.file} />}</ul>}</Tab>;
}

/** Everything begins with one of the two. */
export function Begin() {
  const { t } = useWords(); const here = useHere(); const me = useMe() ?? 'me'; const { plan } = here;
  return <Tab name={t('gardens.new')} title={null} asks className="is-begin"><div className="begin-flower"><Meadow people={[{ ...flowerOf({ address: me }), here: false }]} grows shadow={false} scene={(width, height) => ({ stands: [{ x: width / 2, y: height, s: plan.phone ? 0.36 : 0.42, stem: 150, bend: 0, rx: 58, ry: 0, leafAt: 0.5 }] })} /></div><Cut /><div className="begin-ways"><button type="button" className="button" onClick={() => here.open('found')}>{t('gardens.found')}</button><button type="button" className="button is-line" onClick={() => here.open('join')}>{t('gardens.invited')}</button></div></Tab>;
}
/** A group is founded with a name and nothing else. */
export function Found() {
  const { t } = useWords(); const here = useHere(); const reason = useReason(); const [name, setName] = useState(''); const [busy, setBusy] = useState(false); const [wrong, setWrong] = useState<string | null>(null);
  const found = async () => { if (!name.trim() || busy) return; setBusy(true); setWrong(null); try { const { chain_id: id } = await call<{ chain_id: string }>('garden.found', { name: name.trim() }); await refreshStatus(); instead(here.tab, 'group', id); } catch (error) { setWrong(error instanceof LocalError ? error.code : 'error'); setBusy(false); } };
  return <Tab name={t('gardens.new')}><div className="found"><span className="found-name"><GroupFace garden={{ chain_id: name.trim() || 'b', name: name.trim() || 'b' }} size={60} /><Field label={t('found.name')} placeholder={t('found.name')} value={name} onChange={setName} max={48} focus onEnter={() => void found()} /></span>{wrong && <p className="wrong" role="alert">{reason(wrong)}</p>}
    <p className="ends"><button type="button" className="link" onClick={() => here.open('join')}>{t('gardens.invited')}</button><button type="button" className="button" disabled={!name.trim() || busy} onClick={() => void found()}>{busy ? <Waits /> : t('found.found')}</button></p></div></Tab>;
}
/** An invite is a link or its twelve letters. */
const inviteOf = (text: string) => { const bare = text.trim().replace(/^.*#(?:invite=)?/, '').trim(); return /^[0-9A-Za-z]{4}-?[0-9A-Za-z]{4}-?[0-9A-Za-z]{4}$/.test(bare) ? bare.toUpperCase().replace(/^(.{4})-?(.{4})-?(.{4})$/, '$1-$2-$3') : bare; };
export function Join({ invite, onUsed }: { invite: string | null; onUsed: () => void }) {
  const { t } = useWords(); const here = useHere(); const reason = useReason(); const [link, setLink] = useState(''); const [busy, setBusy] = useState(false); const [wrong, setWrong] = useState<string | null>(null); const given = invite ?? inviteOf(link); const name = given ? gardenName(given) : null; useEffect(() => { setWrong(null); }, [link, invite]);
  const join = async () => { if (!given || busy) return; setBusy(true); setWrong(null); try { const { chain_id: id } = await call<{ chain_id: string }>('garden.join', { invite: given }); onUsed(); await refreshStatus(); instead(here.tab, 'group', id); } catch (error) { setWrong(error instanceof LocalError ? error.code : 'error'); setBusy(false); } };
  return <Tab name={t('tab.invite')}><div className="join">{!invite && <Field label={t('found.link')} placeholder={t('found.link')} value={link} onChange={setLink} mode="url" focus onEnter={() => void join()} />}
    {given && <><GroupFace garden={{ chain_id: name ?? given, name: name ?? '?' }} size={75} /><strong className="join-name">{name ?? t('join.title')}</strong></>}{wrong && <p className="wrong" role="alert">{reason(wrong)}</p>}
    <button type="button" className="button is-wide" disabled={!given || busy} onClick={() => void join()}>{busy ? <Waits>{t('join.joining')}</Waits> : t('join.join')}</button><button type="button" className="link is-quiet" onClick={() => { onUsed(); here.close(); }}>{t('join.not')}</button></div></Tab>;
}
/** The way in for somebody else: a code for their phone, and the link of it. */
export function Invite({ garden }: { garden: string }) {
  const { t } = useWords(); const reason = useReason(); const { plan } = useHere(); const line = useGarden(garden); const { data, error, again } = use<Ticket>('garden.invite', { garden }); const link = data ? linkOf(data) : null; const side = plan.phone ? 176 : 210;
  return <Tab name={t('tab.invite')}><div className="invite">{link ? <><Code text={link.whole} size={side} label={t('invite.code')} /><Copy text={link.whole} shown={link.shown} label={line?.name ?? t('tab.invite')} /></> : error ? <Nothing again={t('again')} onAgain={() => void again()}>{reason(error)}</Nothing> : <Waits />}</div></Tab>;
}
