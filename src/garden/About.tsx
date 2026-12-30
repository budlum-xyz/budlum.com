/** Behind a group and behind somebody: who is there, what one can do with them, and what this phone does for them. */
import { useMemo, useRef, useState } from 'react';
import type { Rig } from '../own/living.ts';
import { Meadow } from '../own/Meadow.tsx';
import { Sign } from '../own/Sign.tsx';
import type { SignName } from '../own/signs.ts';
import { Field, Line, Nothing, Twice, Waits } from './bits';
import { startCall } from './Call';
import { muted } from './Chats';
import { call } from './local';
import { called, Face, flowerOf, useGarden, useKnown, useMembers } from './People';
import { refreshStatus, changed, use, useEach, useSession } from './session';
import { Cut, Press, Tab, useHere } from './Tab';
import { close, pair } from './tabs';
import { canTalk } from './talk';
import type { Chat, Member, Posts } from './types';
import { payee } from './Wallet';
import { useReason, useWords } from './words';

/** As good as for ever: the app keeps a time. */
const ALWAYS = 4_102_444_800_000;

export function About({ garden }: { garden: string }) {
  const { t } = useWords(); const here = useHere(); const line = useGarden(garden); const members = useMembers(garden); const [wrong, setWrong] = useState<string | null>(null); const reason = useReason(); const run = (what: Promise<unknown>) => { setWrong(null); return what.then(refreshStatus).catch((error: { code?: string }) => setWrong(error.code ?? 'error')); };
  const list = [...members.values()].sort((a, b) => Number(b.you) - Number(a.you) || Number(b.here) - Number(a.here) || called(a).localeCompare(called(b))); if (!line) return <Tab name={t('tab.group')}><Nothing>{t('error.no_garden')}</Nothing></Tab>; const still = muted(line.muted_until);
  return <Tab name={line.name} signs={<Press sign="plus" label={t('tab.invite')} onClick={() => here.open('invite', garden)} />}>
    <div className="lines">{list.length ? list.map((one) => <Line key={one.address} face={<Face who={one} size={28} />} label={called(one)} value={one.you ? t('member.you') : one.here ? undefined : t('member.away')} go={!one.you} onClick={one.you ? undefined : () => here.open('person', pair(garden, one.address))} />) : <Waits />}</div>
    <div className="lines"><Line sign="power" label={t('gardens.serve')} on={line.serve} onClick={() => void run(call('garden.serve', { chain_id: garden, serve: !line.serve }))} /><Line sign="bell" label={t('chat.quiet')} on={still} onClick={() => void run(call('talk.prefs', { garden, muted_until: still ? 0 : ALWAYS }))} />
      {wrong && <p className="wrong" role="alert">{reason(wrong)}</p>}<Twice label={t('gardens.leave')} sure={t('sure')} note={t('gardens.leaveSure')} onYes={() => run(call('garden.leave', { chain_id: garden }).then(() => close({ kind: 'group', rest: garden }, { kind: 'about', rest: garden }, { kind: 'invite', rest: garden })))} /></div></Tab>;
}

/** One thing that can be done with somebody: a sign with its word. */
const Do = ({ sign, label, onClick }: { sign: SignName; label: string; onClick: () => void }) => <button type="button" className="do" onClick={onClick}><Sign name={sign} size={25} /><span>{label}</span></button>;
export function OnePerson({ garden, address }: { garden: string; address: string }) {
  const { t } = useWords(); const here = useHere(); const reason = useReason(); const { status } = useSession(); const known = useKnown(); const members = useMembers(garden); const lines = status?.gardens ?? []; const one: Member | undefined = members.get(address) ?? known.get(address); const where = lines.filter((line) => line.people?.some((who) => who.address === address)); const names = where.map((line) => line.name).join(', ');
  const { data } = useEach<{ chats: Chat[] }>('chats', [garden], {}, (event) => event.type === 'chats' || event.type === 'chat'); const chat = data.get(garden)?.chats.find((each) => each.with.length === 1 && each.with[0].address === address); const profile = use<Posts>('profile', { garden, address }, (event) => event.type === 'members'); const theirs = profile.data?.member ?? one; const [naming, setNaming] = useState(false); const [nick, setNick] = useState(''); const [wrong, setWrong] = useState<string | null>(null); const run = (what: Promise<unknown>) => { setWrong(null); return what.then(() => { changed('members'); changed('chats'); return refreshStatus(); }).catch((error: { code?: string }) => setWrong(error.code ?? 'error')); };
  const greets = useRef(false); const act = useMemo(() => (find: (id: string) => Rig | undefined, at: number) => { if (greets.current) return; greets.current = true; find(address)?.wave(at + 1.9); }, [address]); if (!one || !theirs) return <Tab name={t('tab.person')} title={null}>{profile.error ? <Nothing>{reason(profile.error)}</Nothing> : <Waits />}</Tab>;
  const write = () => void (chat ? Promise.resolve({ session: chat.session }) : call<{ session: string }>('chat.open', { garden, with: [address] })).then(({ session }) => here.open('chat', pair(garden, session))).catch((error: { code?: string }) => setWrong(error.code ?? 'error')); const save = () => { setNaming(false); void run(call('nick', { garden, address, name: nick.trim() })); };
  return <Tab name={called(one)} title={null}>
    <div className="person-flower"><Meadow people={[flowerOf({ address, here: one.here })]} shadow={false} grows act={act} scene={(width, height) => ({ stands: [{ x: width / 2, y: height, s: here.plan.phone ? 0.343 : 0.475, stem: 200, bend: 4, rx: 12, ry: -14 }] })} label={called(one)} /></div><Cut />
    <div className="person-words">{naming ? <Field label={t('chat.nick')} value={nick} onChange={setNick} max={48} focus placeholder={one.name ?? ''} onEnter={save} end={<Press sign="send" label={t('save')} size={20} onClick={save} />} /> : <span className="person-name"><strong>{called(one)}</strong>{!one.you && <Press sign="pencil" label={t('chat.nick')} size={17} onClick={() => { setNick(one.nick ?? ''); setNaming(true); }} />}</span>}{one.nick && !naming && one.name && <span>{one.name}</span>}{theirs.about && <p>{theirs.about}</p>}<span>{one.here ? names : [t('member.away'), names].filter(Boolean).join(', ')}</span></div>
    {!one.you && <><div className="doings"><Do sign="word" label={t('member.write')} onClick={write} />{canTalk() && <Do sign="phone" label={t('call.sound')} onClick={() => void startCall({ garden, with: [address], video: false, group: false }).then(() => here.open('call'))} />}<Do sign="send" label={t('wallet.send')} onClick={() => { payee(address); here.open('wallet'); }} /></div>
      <div className="lines">{chat && <><Line sign="bell" label={t('chat.quiet')} on={muted(chat.muted_until)} onClick={() => void run(call('chat.prefs', { garden, session: chat.session, muted_until: muted(chat.muted_until) ? 0 : ALWAYS }))} /><Line sign="pin" label={t('chat.pin')} on={chat.pinned} onClick={() => void run(call('chat.prefs', { garden, session: chat.session, pinned: !chat.pinned }))} /></>}
        {theirs.blocked ? <Line label={t('chat.unblock')} onClick={() => void run(call('unblock', { garden, address }))} /> : <Twice label={t('chat.block')} sure={t('sure')} onYes={() => run(call('block', { garden, address }))} />}{chat && <Twice label={t('chat.delete')} sure={t('sure')} onYes={() => run(call('chat.delete', { garden, session: chat.session }).then(() => close({ kind: 'chat', rest: pair(garden, chat.session) })))} />}</div></>}{wrong && <p className="wrong" role="alert">{reason(wrong)}</p>}</Tab>;
}
