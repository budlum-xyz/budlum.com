/** Who is in the garden, how someone comes in, and what a member says of themselves. */
import { useEffect, useRef, useState } from 'react';
import { call } from './local';
import { Avatar, called, Empty, go, Reason, Sheet, Trouble, Up, useDoing, Waiting } from './bits';
import { Drawing } from './Drawing';
import { Icon } from './Icon';
import { plant, type Seed } from './media';
import { Code } from './Outside';
import { Someone, Stream } from './Feed';
import { changed, refreshStatus, use, useSession } from './session';
import type { Invite as Ticket, Member, Posts } from './types';
import { short, useWords } from './words';

export function Members() {
  const { t } = useWords(); const { data, error, again } = use<{ members: Member[] }>('members', {}, (event) => event.type === 'members' || event.type === 'posts');
  if (!data) return error ? <Trouble code={error} onAgain={() => void again()} /> : <Waiting label={t('feed.reading')} />;
  const order = [...data.members].sort((a, b) => Number(b.you) - Number(a.you) || Number(b.here) - Number(a.here) || called(a).localeCompare(called(b)));
  const here = data.members.filter((member) => member.here).length;
  return <div className="column"><Up /><h1 className="garden-sr">{t('members')}</h1>
    <Drawing className="members-drawing" flowers={data.members.slice(0, 16).map((member) => ({ open: member.here, bud: true, label: called(member) }))} />
    <p className="lead">{data.members.length === 1 ? t('island.alone') : here === data.members.length ? t('island.all') : t('island.here', { here, away: data.members.length - here })}</p>
    <ul className="rows">{order.map((member) => <Someone key={member.address} member={member} />)}</ul>
    <p className="actions"><a className="button is-main" href="#/invite">{t('invite')}</a></p>
    <p className="quiet">{t('members.note')}</p>
  </div>;
}

/** An invite: a link and its code. It is made by this member, holds for a while and lets one person in. */
export function Invite() {
  const { t, language } = useWords(); const { status } = useSession(); const { doing, error, run } = useDoing();
  const [ticket, setTicket] = useState<Ticket | null>(null); const [copied, setCopied] = useState(false);
  const make = () => void run(async () => { setCopied(false); setTicket(await call<Ticket>('garden.invite')); });
  const asked = useRef(false);
  useEffect(() => { if (!asked.current) { asked.current = true; make(); } });
  const garden = status?.gardens.find((one) => one.chain_id === status.current)?.name ?? 'Garden';
  const until = ticket ? new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(ticket.expires_at * 1000)) : '';
  const link = ticket ? `https://budlum.com/garden/#invite=${ticket.invite}` : '';
  const share = () => void navigator.share({ title: garden, text: t('invite.text', { garden }), url: link }).catch(() => undefined);
  return <div className="column"><Up to="members" /><h1 className="screen-name">{t('invite.title', { garden })}</h1>
    {ticket ? <><Code text={link} label={t('invite.code')} />
      <p className="actions">{typeof navigator.share === 'function' && <button type="button" className="button is-main" onClick={share}>{t('invite.send')}</button>}
        <button type="button" className="button" onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{t(copied ? 'copied' : 'invite.copy')}</button></p>
      <p className="quiet">{ticket.uses === 1 ? t('invite.once', { until }) : t('invite.times', { uses: ticket.uses, until })}</p>
      <p className="quiet">{t('invite.wifi')}</p><button type="button" className="link" disabled={doing} onClick={make}>{t('invite.another')}</button></>
      : error ? <Trouble code={error} onAgain={make} /> : <Waiting label={t('invite.making')} />}
  </div>;
}

export function Profile({ address }: { address: string }) {
  const { t } = useWords(); const { status } = useSession(); const { doing, error, run } = useDoing(); const [editing, setEditing] = useState(false); const [sure, setSure] = useState(false);
  const mine = !address || address === status?.address;
  const head = ({ member }: Posts) => member && <header className="person">
    <div className="person-top">{mine ? <a className="round" href="#/settings" aria-label={t('settings')}><Icon name="settings" /></a> : <span />}<Avatar who={member} big />{mine ? <button type="button" className="round" aria-label={t('profile.edit')} onClick={() => setEditing(true)}><Icon name="edit" /></button> : <span />}</div>
    <h1>{called(member)}</h1><p className="person-address">{short(member.address)}{!mine && ` ${member.here ? t('member.here') : t('member.away')}`}</p>{member.about && <p>{member.about}</p>}
    {!mine && <p className="actions">
      <button type="button" className="button is-main" disabled={doing || member.blocked} onClick={() => void run(async () => { const { session } = await call<{ session: string }>('chat.open', { with: [member.address] }); go(`chats/${session}`); })}>{t('profile.write')}</button>
      <button type="button" className="button" disabled={doing || member.blocked} onClick={() => go(`call/${member.address}`)}>{t('profile.call')}</button>
      <button type="button" className="button" disabled={doing} onClick={() => void run(async () => { await call(member.pinned ? 'unpin' : 'pin', { address: member.address }); changed('members'); })}>{t(member.pinned ? 'profile.unpin' : 'profile.pin')}</button></p>}
    {!mine && (sure && !member.blocked ? <p className="actions"><span className="quiet">{t('profile.blockSure')}</span><button type="button" className="button is-danger" disabled={doing} onClick={() => void run(async () => { await call('block', { address: member.address }); setSure(false); changed('members'); })}>{t(doing ? 'working' : 'profile.block')}</button></p>
      : <button type="button" className={`link${member.blocked ? '' : ' is-danger'}`} disabled={doing} onClick={() => { if (member.blocked) void run(async () => { await call('unblock', { address: member.address }); changed('members'); }); else setSure(true); }}>{t(member.blocked ? 'profile.unblock' : 'profile.block')}</button>)}
    <Reason code={error} />{editing && <Edit member={member} onClose={() => setEditing(false)} />}
  </header>;
  return <div className="column"><Up /><Stream method="profile" params={mine ? {} : { address }} head={head} empty={<Empty text={t(mine ? 'profile.none' : 'profile.noneTheirs')} />} /></div>;
}

/** What this member wants to be called. */
export function Edit({ member, onClose }: { member: Pick<Member, 'name' | 'about' | 'avatar' | 'address'>; onClose: () => void }) {
  const { t } = useWords(); const { doing, error, run } = useDoing();
  const [name, setName] = useState(member.name ?? ''); const [about, setAbout] = useState(member.about); const [picture, setPicture] = useState<{ url: string; seed: Seed | null } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const choose = (file: File | undefined) => { if (!file) return; const url = URL.createObjectURL(file); setPicture({ url, seed: null }); void run(async () => { const seed = await plant(file); setPicture({ url, seed }); }); };
  const save = () => void run(async () => {
    await call('profile.set', { name: name.trim(), about: about.trim(), media: picture?.seed ? [picture.seed] : [], ...(member.avatar && !picture ? { keep_avatar: member.avatar } : {}) });
    await refreshStatus(); onClose();
  });
  return <Sheet title={t('profile.edit')} onClose={onClose}><form onSubmit={(event) => { event.preventDefault(); if (name.trim() && !doing) save(); }}>
    <div className="person-top">{picture ? <span className="avatar is-big"><img src={picture.url} alt="" /></span> : <Avatar who={member} big />}</div>
    <p className="actions"><button type="button" className="button is-quiet" onClick={() => picker.current?.click()}>{t('profile.picture')}</button><input ref={picker} type="file" accept="image/*" hidden onChange={(event) => choose(event.target.files?.[0])} /></p>
    <label className="field"><span>{t('profile.name')}</span><input value={name} maxLength={48} autoComplete="nickname" required onChange={(event) => setName(event.target.value)} /></label>
    <label className="field"><span>{t('profile.about')}</span><textarea value={about} rows={3} maxLength={280} onChange={(event) => setAbout(event.target.value)} /></label>
    <p className="quiet">{t('profile.note')}</p><Reason code={error} />
    <p className="actions"><button className="button is-main" disabled={doing || !name.trim() || (picture !== null && !picture.seed)}>{t(doing ? 'working' : 'save')}</button></p>
  </form></Sheet>;
}
