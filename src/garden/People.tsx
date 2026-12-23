/** Who is in the garden, how someone comes in, and what a member says of themselves. */
import { useEffect, useRef, useState } from 'react';
import { call } from './local';
import { Add, Avatar, called, Empty, Gear, Press, Reason, Shell, Someone, Trouble, useDoing, Waiting, type Standing } from './bits';
import { ring } from './Call';
import { close, open } from './columns';
import { Stream, useNew } from './Feed';
import { plant, type Seed } from './media';
import { Code } from './Outside';
import { changed, refreshStatus, use, useSession } from './session';
import type { Invite as Ticket, Member, Posts } from './types';
import { short, useWords } from './words';

/** Whether somebody is here now, and how this phone reaches theirs. */
export function useWhere(): (who: Member) => string {
  const { t } = useWords();
  return (who) => (who.you ? t('member.you') : !who.here ? t('member.away') : who.way ? t(`member.${who.way}`) : t('member.here'));
}

/** The fifth button: this user's own page, and what they are called is changed where it stands. */
export function Me({ column, one }: Standing) {
  const { t } = useWords(); const [editing, setEditing] = useState(false); const garden = useSession().status?.garden; const choices = useNew();
  const head = ({ member, posts, more }: Posts) => member && <>
    <header className="person"><Press icon="gear" label={t('column.settings')} onClick={() => open('settings')} /><Avatar who={member} size="big" /><Press icon="pencil" className={editing ? 'is-lying' : ''} label={t('me.edit')} on={editing} onClick={() => setEditing(!editing)} /></header>
    {editing ? <Edit member={member} onDone={() => setEditing(false)} /> : <>
      <p className={`person-name${member.growing ? ' is-growing' : ''}`}><strong>{member.name ?? short(member.address)}</strong>{member.growing && <span role="status">{t('post.growing')}</span>}<span>{t('me.posts', { count: `${posts.length}${more ? '+' : ''}` })}</span><button type="button" onClick={() => open('people')}>{t('me.people', { count: garden?.members ?? 1 })}</button></p>
      {member.about ? <p className="about">{member.about}</p> : !member.name && <button type="button" className="about" onClick={() => setEditing(true)}>{t('me.first')}</button>}</>}</>;
  return <Shell {...{ column, one }} label={t('column.me')} add={<Add label={t('write.new')} choices={choices} />}><Stream method="profile" head={head} empty={<p className="quiet is-middle">{t('me.none')}</p>} /></Shell>;
}

/** What this member wants to be called, written into the page itself. */
function Edit({ member, onDone }: { member: Pick<Member, 'name' | 'about' | 'avatar' | 'address'>; onDone: () => void }) {
  const { t } = useWords(); const { doing, error, run } = useDoing();
  const [name, setName] = useState(member.name ?? ''); const [about, setAbout] = useState(member.about); const [picture, setPicture] = useState<{ url: string; seed: Seed | null } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const choose = (file: File | undefined) => { if (!file) return; const url = URL.createObjectURL(file); setPicture({ url, seed: null }); void run(async () => { const seed = await plant(file); setPicture({ url, seed }); }); };
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);
  const save = () => void run(async () => {
    await call('profile.set', { name: name.trim(), about: about.trim(), media: picture?.seed ? [picture.seed] : [], ...(member.avatar && !picture ? { keep_avatar: member.avatar } : {}) });
    await refreshStatus(); onDone();
  });
  return <form className="edit" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !doing) save(); }}>
    <label className="paper-field"><span>{t('me.name')}</span><input value={name} maxLength={48} autoComplete="nickname" required autoFocus onChange={(event) => setName(event.target.value)} /></label>
    <label className="paper-field"><span>{t('me.about')}</span><textarea value={about} rows={3} maxLength={280} onChange={(event) => setAbout(event.target.value)} /></label>
    <input ref={picker} type="file" accept="image/*" hidden onChange={(event) => choose(event.target.files?.[0])} />
    <p className="actions is-middle"><button type="button" className="button" onClick={() => picker.current?.click()}>{picture && <img className="edit-face" src={picture.url} alt="" />}{t('me.picture')}</button><button className="button is-main" disabled={doing || !name.trim() || (picture !== null && !picture.seed)}>{t(doing ? 'working' : 'save')}</button></p>
    <p className="quiet is-middle">{t('me.note')}</p><Reason code={error} />
  </form>;
}

/** Somebody else's page. */
export function OneMember({ column, one }: Standing) {
  const { t } = useWords(); const where = useWhere(); const { doing, error, run } = useDoing(); const address = column.rest; const [naming, setNaming] = useState(false); const [sure, setSure] = useState(false);
  const write = () => void run(async () => { const { session } = await call<{ session: string }>('chat.open', { with: [address] }); open('chat', session); });
  const block = (on: boolean) => void run(async () => { await call(on ? 'block' : 'unblock', { address }); setSure(false); changed('members'); changed('chats'); });
  const head = ({ member }: Posts) => member && <>
    <header className="person"><Gear label={t('member.more')} choices={[{ label: t('chat.nick'), on: () => setNaming(true) }, { label: t(member.blocked ? 'chat.unblock' : 'chat.block'), danger: !member.blocked, on: () => (member.blocked ? block(false) : setSure(true)) }]} /><Avatar who={member} size="big" /><Press icon="word" label={t('member.write')} disabled={doing || member.blocked} onClick={write} /></header>
    {naming ? <Nick who={member} onDone={() => setNaming(false)} /> : <p className="person-name"><strong>{called(member)}</strong>{member.nick && member.name && <span>{member.name}</span>}<span>{where(member)}</span></p>}
    {member.about && <p className="about">{member.about}</p>}
    {sure ? <div className="sure"><p>{t('chat.blockSure')}</p><p className="actions is-middle"><button type="button" className="button is-danger" disabled={doing} onClick={() => block(true)}>{t('chat.block')}</button><button type="button" className="button" onClick={() => setSure(false)}>{t('cancel')}</button></p></div>
      : member.blocked ? <p className="quiet is-middle">{t('chat.blocked')}</p>
        : <p className="actions is-middle"><button type="button" className="button" disabled={doing} onClick={write}>{t('member.write')}</button><button type="button" className="button" onClick={() => ring([address], false)}>{t('call.sound')}</button><button type="button" className="button" onClick={() => ring([address], true)}>{t('call.picture')}</button></p>}
    <Reason code={error} /></>;
  return <Shell {...{ column, one }} label={t('column.member')}><Stream method="profile" params={{ address }} head={head} empty={<p className="quiet is-middle">{t('member.none')}</p>} /></Shell>;
}

/** A name for somebody, on this phone alone. */
export function Nick({ who, onDone }: { who: { address: string; name?: string | null; nick?: string | null }; onDone: () => void }) {
  const { t } = useWords(); const { doing, error, run } = useDoing(); const [name, setName] = useState(who.nick ?? '');
  return <form className="ask nick" onSubmit={(event) => { event.preventDefault(); void run(async () => { await call('nick', { address: who.address, name: name.trim() }); onDone(); }); }}>
    <div className="bar"><input value={name} maxLength={48} autoFocus placeholder={who.name ?? t('chat.nick')} aria-label={t('chat.nick')} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onDone(); } }} /><Press type="submit" icon="send" className="bar-send" disabled={doing} label={t('save')} /></div>
    <p className="quiet is-middle">{t('chat.nickNote')}</p><Reason code={error} /></form>;
}

/** Everybody in the garden. Opened from the chats, it is where the people of a new one are chosen. */
export function People({ column, one }: Standing) {
  const { t } = useWords(); const where = useWhere(); const { data, error, again } = use<{ members: Member[] }>('members', {}, (event) => event.type === 'members' || event.type === 'posts');
  const choosing = column.rest === 'chat'; const [chosen, setChosen] = useState<string[]>([]); const { doing, error: refused, run } = useDoing(); const [q, setQ] = useState('');
  const order = [...(data?.members ?? [])].filter((who) => (!choosing || (!who.you && !who.blocked)) && called(who).toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))
    .sort((a, b) => Number(b.you) - Number(a.you) || Number(b.here) - Number(a.here) || called(a).localeCompare(called(b)));
  const begin = () => void run(async () => { const { session } = await call<{ session: string }>('chat.open', { with: chosen }); setChosen([]); close('people', 'chat'); open('chat', session); });
  return <Shell {...{ column, one }} label={t(choosing ? 'people.whom' : 'column.people')} add={choosing ? undefined : <Add label={t('invite')} onClick={() => open('invite')} />}>
    <div className="ask"><div className="bar">{chosen.map((address) => { const who = data?.members.find((member) => member.address === address); return who && <button key={address} type="button" className="chip" aria-label={t('people.without', { name: called(who) })} onClick={() => setChosen((all) => all.filter((other) => other !== address))}>{called(who)}</button>; })}
      <input value={q} onChange={(event) => setQ(event.target.value)} placeholder={t(choosing ? 'people.whom' : 'people.find')} aria-label={t(choosing ? 'people.whom' : 'people.find')} />{choosing && <Press icon="send" className="bar-send" disabled={!chosen.length || doing} label={t('chats.start')} onClick={begin} />}</div></div>
    <Reason code={refused} />
    {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} /> : <div className="rows">{order.map((who) => <Someone key={who.address} who={who} line={where(who)} on={choosing ? chosen.includes(who.address) : undefined} onClick={() => (choosing ? setChosen((all) => (all.includes(who.address) ? all.filter((other) => other !== who.address) : [...all, who.address])) : who.you ? open('me') : open('member', who.address))} />)}</div>}
    {data && data.members.length < 2 && <Empty text={t('people.alone')}><button type="button" className="button" onClick={() => open('invite')}>{t('invite')}</button></Empty>}
  </Shell>;
}

/** An invite: a link and its code. It is made by this member and holds for a while. */
export function Invite({ column, one }: Standing) {
  const { t, language } = useWords(); const { status } = useSession(); const { doing, error, run } = useDoing();
  const [ticket, setTicket] = useState<Ticket | null>(null); const [copied, setCopied] = useState(false);
  const make = () => void run(async () => { setCopied(false); setTicket(await call<Ticket>('garden.invite')); });
  const asked = useRef(false);
  useEffect(() => { if (!asked.current) { asked.current = true; make(); } });
  const garden = status?.gardens.find((other) => other.chain_id === status.current)?.name ?? 'Garden';
  const until = ticket ? new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(ticket.expires_at * 1000)) : '';
  const link = ticket ? `https://budlum.com/garden/#invite=${ticket.invite}` : '';
  const send = () => void navigator.share({ title: garden, text: t('invite.text', { garden }), url: link }).catch(() => undefined);
  return <Shell {...{ column, one }} label={t('column.invite')}>
    {ticket ? <div className="invite"><p className="person-name"><strong>{garden}</strong></p><Code text={link} label={t('invite.code')} />
      <p className="actions is-middle">{typeof navigator.share === 'function' && <button type="button" className="button is-main" onClick={send}>{t('invite.send')}</button>}
        <button type="button" className="button" onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{t(copied ? 'copied' : 'invite.copy')}</button></p>
      <p className="quiet is-middle">{t('invite.times', { uses: ticket.uses, until })}</p><p className="quiet is-middle">{t('invite.where')}</p><p className="actions is-middle"><button type="button" className="link" disabled={doing} onClick={make}>{t('invite.another')}</button></p></div>
      : error ? <Trouble code={error} onAgain={make} /> : <Waiting label={t('invite.making')} />}
  </Shell>;
}
