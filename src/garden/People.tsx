/** Who is in the garden, how someone comes in, and what a member says of themselves. */
import { useEffect, useRef, useState } from 'react';
import { call } from './local';
import { called, Copy, Empty, Field1, Gear, Panel, Person, Press, Reason, Title, Trouble, useDoing, Waiting, type Choice } from './bits';
import { ring } from './Call';
import { New, Stream } from './Feed';
import { WRITTEN } from './l10n';
import { linkOf } from './link';
import { plant, type Seed } from './media';
import { useHere } from './Nest';
import { Code } from './Outside';
import { changed, refreshStatus, use, useSession } from './session';
import type { Invite as Ticket, Member, Posts } from './types';
import { useWords } from './words';

/** The button U: this user's own page, as his app has it: the picture in the middle, the gear and the pencil at its sides. */
export function Me() {
  const { t } = useWords(); const here = useHere(); const [editing, setEditing] = useState(false);
  const head = ({ member }: Posts) => member && <div className="who">
    <span className="who-face"><Press icon="gear" label={t('tab.settings')} onClick={() => here.open('settings')} /><Person who={member} size={3} /><Press icon="pencil" label={t('me.edit')} on={editing} onClick={() => setEditing(!editing)} /></span>
    {editing ? <Edit member={member} onDone={() => setEditing(false)} /> : <button type="button" className={`who-name${member.growing ? ' is-growing' : ''}`} onClick={() => setEditing(true)}><strong>{member.name ?? t('me.name')}</strong>{member.about && <span>{member.about}</span>}</button>}</div>;
  return <><div className="open"><Stream method="profile" head={head} empty={null} /></div><New /></>;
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
    <input className="edit-name" value={name} maxLength={48} autoComplete="nickname" required autoFocus placeholder={t('me.name')} aria-label={t('me.name')} onChange={(event) => setName(event.target.value)} />
    <input value={about} maxLength={280} placeholder={t('me.about')} aria-label={t('me.about')} onChange={(event) => setAbout(event.target.value)} />
    <input ref={picker} type="file" accept="image/*" hidden onChange={(event) => choose(event.target.files?.[0])} />
    <p className="actions"><button type="button" className="button" onClick={() => picker.current?.click()}>{picture && <img className="edit-face" src={picture.url} alt="" />}{t('me.picture')}</button><button className="button is-lit" disabled={doing || !name.trim() || (picture !== null && !picture.seed)}>{t('save')}</button></p>
    <Reason code={error} /></form>;
}

/** Somebody else's page: at the sides of their picture stand the two ways to reach them. */
export function OneMember({ address }: { address: string }) {
  const { t } = useWords(); const here = useHere(); const { doing, error, run } = useDoing(); const [naming, setNaming] = useState(false);
  const write = () => void run(async () => { const { session } = await call<{ session: string }>('chat.open', { with: [address] }); here.open('chat', session); });
  const block = (on: boolean) => void run(async () => { await call(on ? 'block' : 'unblock', { address }); changed('members'); changed('chats'); });
  const head = ({ member }: Posts) => { if (!member) return null; const more: Choice[] = [{ icon: 'eye', label: t('call.picture'), on: () => ring([address], true, here.tab) }, { icon: 'pencil', label: t('chat.nick'), on: () => setNaming(true) }, { icon: member.blocked ? 'eye' : 'shut', label: t(member.blocked ? 'chat.unblock' : 'chat.block'), danger: !member.blocked, on: () => block(!member.blocked) }];
    return <div className="who"><span className="who-more"><Gear label={t('member.more')} choices={member.blocked ? more.slice(2) : more} /></span>
      <span className="who-face">{!member.blocked && <Press icon="bell" label={t('call.sound')} onClick={() => ring([address], false, here.tab)} />}<Person who={member} size={3} />{!member.blocked && <Press icon="word" size={1.6} label={t('member.write')} disabled={doing} onClick={write} />}</span>
      {naming ? <Nick who={member} onDone={() => setNaming(false)} /> : <p className="who-name"><strong>{called(member)}</strong>{(member.nick && member.name) || member.about ? <span>{member.nick && member.name ? member.name : member.about}</span> : null}</p>}
      {member.blocked && <p className="actions"><button type="button" className="button" disabled={doing} onClick={() => block(false)}>{t('chat.unblock')}</button></p>}<Reason code={error} /></div>; };
  return <div className="open"><Stream method="profile" params={{ address }} head={head} empty={null} /></div>;
}

/** A name for somebody, on this phone alone. An empty one gives them back their own. */
export function Nick({ who, onDone }: { who: { address: string; name?: string | null; nick?: string | null }; onDone: () => void }) {
  const { t } = useWords(); const { doing, error, run } = useDoing(); const [name, setName] = useState(who.nick ?? '');
  return <form className="field-line" onSubmit={(event) => { event.preventDefault(); void run(async () => { await call('nick', { address: who.address, name: name.trim() }); onDone(); }); }}>
    <input value={name} maxLength={48} autoFocus placeholder={who.name ?? t('chat.nick')} aria-label={t('chat.nick')} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onDone(); } }} /><Press type="submit" icon="next" size={0.9} className="is-full" disabled={doing} label={t('save')} /><Reason code={error} /></form>;
}

/** Everybody in the garden. Opened from the chats, it is where the people of a new one are chosen. */
export function People({ choosing }: { choosing: boolean }) {
  const { t } = useWords(); const here = useHere(); const { status } = useSession(); const { data, error, again } = use<{ members: Member[] }>('members', {}, (event) => event.type === 'members' || event.type === 'posts');
  const [chosen, setChosen] = useState<string[]>([]); const { doing, error: refused, run } = useDoing(); const [q, setQ] = useState('');
  const some = (data?.members ?? []).filter((who) => !choosing || (!who.you && !who.blocked)); const many = some.length > 11;
  const order = some.filter((who) => called(who).toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())).sort((a, b) => Number(b.you) - Number(a.you) || Number(b.here) - Number(a.here) || called(a).localeCompare(called(b)));
  const begin = (with_: string[]) => void run(async () => { const { session } = await call<{ session: string }>('chat.open', { with: with_ }); setChosen([]); here.instead('chat', session); });
  const garden = status?.gardens.find((one) => one.chain_id === status.current)?.name ?? 'Garden';
  return <Panel top={<><Title title={choosing ? t('people.whom') : garden}>{choosing ? chosen.length > 0 && <Press icon="next" className="is-full" label={t('chats.start')} disabled={doing} onClick={() => begin(chosen)} /> : <Press icon="take" label={t('invite')} onClick={() => here.open('invite')} />}</Title>{many && <Field1 value={q} onChange={setQ} label={t('people.find')} go={t('people.find')} onGo={() => undefined} />}</>}>
    <Reason code={refused} />
    {!data ? error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting /> : <ul className="rows">{order.map((who) => { const on = chosen.includes(who.address);
      return <li key={who.address} className={`row${on ? ' is-on' : ''}`}><button type="button" className="row-main" aria-pressed={choosing ? on : undefined} onClick={() => (choosing ? setChosen((all) => (on ? all.filter((other) => other !== who.address) : [...all, who.address])) : who.you ? here.open('me') : here.open('member', who.address))}><Person who={who} /><span className="row-words"><strong>{who.you ? t('member.you') : called(who)}</strong><span>{who.about || t(who.here ? 'member.here' : 'member.away')}</span></span></button></li>; })}</ul>}
    {data && choosing && some.length === 0 && <Empty text={t('people.alone')}><button type="button" className="button" onClick={() => here.open('invite')}>{t('invite')}</button></Empty>}
  </Panel>;
}

/** An invite: a code for the other phone's camera, and twelve letters that say the same. */
export function Invite() {
  const { t, language } = useWords(); const { status } = useSession(); const { error, run } = useDoing(); const [ticket, setTicket] = useState<Ticket | null>(null);
  const make = () => void run(async () => { setTicket(await call<Ticket>('garden.invite')); });
  const asked = useRef(false);
  useEffect(() => { if (!asked.current) { asked.current = true; make(); } });
  const garden = status?.gardens.find((other) => other.chain_id === status.current)?.name ?? 'Garden'; const link = ticket ? linkOf(ticket) : null;
  const until = ticket ? new Intl.DateTimeFormat(WRITTEN[language], { day: 'numeric', month: 'long' }).format(new Date(ticket.expires_at * 1000)) : '';
  const send = () => { if (link) void navigator.share({ title: garden, text: t('invite.text', { garden }), url: link.whole }).catch(() => undefined); };
  return <Panel top={<Title title={garden}>{link && typeof navigator.share === 'function' && <Press icon="send" label={t('send')} onClick={send} />}</Title>}>
    {link && ticket ? <div className="invite"><Code text={link.whole} label={t('invite.code')} /><Copy text={link.whole} shown={link.shown} label={t('invite.copy')} /><p className="quiet">{t('invite.times', { uses: ticket.uses, until })}</p></div> : error ? <Trouble code={error} onAgain={make} /> : <Waiting />}
  </Panel>;
}
