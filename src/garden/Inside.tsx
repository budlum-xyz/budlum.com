/** The page once it is with the user's app: the icons of the page "bud", and the columns they open. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { call } from './local';
import { Folded, Reason, useDoing } from './bits';
import { Calls } from './Call';
import { Chats, OneChat } from './Chats';
import { fold, home, open, toggle, useColumns, type Column, type Kind, type Seen } from './columns';
import { Drawing } from './Drawing';
import { Feed, Island, Lists, OneList, Search } from './Feed';
import { Icon, type IconName } from './Icon';
import { gardenName } from './Outside';
import { Invite, Me, OneMember, People } from './People';
import { Found, Gardens, NodeColumn, Settings, Wallet, type Looks } from './Phone';
import { forgetAnswers, refreshStatus, use, useSession } from './session';
import type { Chat } from './types';
import { Said } from './Said';
import { Look, Write } from './Write';
import { useReason, useWords } from './words';

/** The five icons, in the two groups the design has them in: on a phone the first stand above and the others below. */
const FIRST: { icon: IconName; kind: Kind }[] = [{ icon: 'sparkle', kind: 'wallet' }, { icon: 'search', kind: 'search' }];
const SECOND: { icon: IconName; kind: Kind }[] = [{ icon: 'lists', kind: 'lists' }, { icon: 'share', kind: 'me' }, { icon: 'chats', kind: 'chats' }];

type Props = Looks & { invite: string | null; onInvite: () => void; chat: string | null };

function Rail({ seen, waiting }: { seen: Seen; waiting: number }) {
  const { t } = useWords();
  const key = ({ icon, kind }: { icon: IconName; kind: Kind }) => {
    const on = seen.columns.some((one) => one.kind === kind && !one.folded); const name = t(`column.${kind}`);
    return <button key={kind} type="button" className={`rail-key is-${icon}${on ? ' is-on' : ''}`} aria-label={name} title={name} aria-expanded={on} onClick={() => toggle(kind, seen)}><Icon name={icon} full={SECOND.some((one) => one.icon === icon) && !on} />{kind === 'chats' && waiting > 0 && <b className="news" aria-label={t('chat.unread', { count: waiting })}>{waiting}</b>}</button>;
  };
  return <nav className="rail" aria-label={t('rail')}><div className="rail-first">{FIRST.map(key)}</div><div className="rail-second">{SECOND.map(key)}</div></nav>;
}

export function Inside({ invite, onInvite, chat, ...looks }: Props) {
  const { status, live } = useSession(); const { t } = useWords(); const seen = useColumns(); const garden = status?.garden; const ready = garden?.state === 'open';
  const chats = use<{ chats: Chat[] }>(ready ? 'chats' : null, {}, (event) => event.type === 'chats' || event.type === 'chat');
  const waiting = chats.data?.chats.reduce((sum, one) => sum + (one.unread > 0 || one.marked ? 1 : 0), 0) ?? 0;
  // A notification of the app opened the page at its chat.
  const opened = useRef(false);
  useEffect(() => { if (chat && !opened.current && ready) { opened.current = true; open('chat', chat); } }, [chat, ready]);

  const notice = !live ? t('away') : status?.paused ? t(`paused.${status.paused}` as 'paused.battery') : null;
  const alone = (children: ReactNode) => <main id="main-content" tabIndex={-1} className="alone">{children}</main>;
  if (invite) return alone(<Join invite={invite} onDone={onInvite} />);
  if (!status?.current) return alone(<Found first />);
  if (garden && !ready) return alone(<Entering looks={looks} />);

  const show = (column: Column) => {
    const at = { column, one: seen.one }; const key = `${column.kind} ${column.rest}`;
    switch (column.kind) {
      case 'wallet': return <Wallet key={key} {...at} />; case 'node': return <NodeColumn key={key} {...at} />; case 'member': return <OneMember key={key} {...at} />; case 'words': return <Said key={key} {...at} />;
      case 'chat': return <OneChat key={key} {...at} />; case 'draft': return <Look key={key} {...at} />; case 'feed': return <Feed key={key} {...at} />; case 'search': return <Search key={key} {...at} />;
      case 'lists': return <Lists key={key} {...at} />; case 'list': return <OneList key={key} {...at} />; case 'chats': return <Chats key={key} {...at} />; case 'me': return <Me key={key} {...at} />;
      case 'people': return <People key={key} {...at} />; case 'invite': return <Invite key={key} {...at} />; case 'gardens': return <Gardens key={key} {...at} />; case 'settings': return <Settings key={key} {...at} {...looks} />; case 'write': return <Write key={key} {...at} />;
    }
  };
  const standing = seen.columns.filter((column) => !column.folded); const newest = seen.newest;
  return <>
    <Rail seen={seen} waiting={waiting} />
    {seen.one && <div className="tabs">{seen.columns.map((column) => (column.folded ? <Folded key={`${column.kind} ${column.rest}`} column={column} /> : <button key={`${column.kind} ${column.rest}`} type="button" className="press fold" aria-label={t('column.fold', { name: t(`column.${column.kind}`) })} onClick={() => fold(column)}><Icon name="fold" /></button>))}</div>}
    <main id="main-content" tabIndex={-1} className={`columns${seen.one ? ' is-one' : ''}`}>
      {notice && <p className="away" role="status">{notice}</p>}
      <h1 className="garden-sr">{status.gardens.find((one) => one.chain_id === status.current)?.name ?? 'Garden'}{newest ? `, ${t(`column.${newest.kind}`)}` : ''}</h1>
      {seen.columns.map((column) => (column.folded ? (seen.one ? null : <Folded key={`${column.kind} ${column.rest}`} column={column} />) : show(column)))}
      {standing.length === 0 && <div className="bare"><Island whole /><button type="button" className="button" onClick={home}>{t('column.feed')}</button></div>}
    </main>
    <Calls />
  </>;
}

/** The garden is on its way: the node starts, or the members' chain is being read and the invite taken. */
function Entering({ looks }: { looks: Looks }) {
  const { t } = useWords(); const { status } = useSession(); const reason = useReason(); const garden = status?.garden; const name = status?.gardens.find((one) => one.chain_id === status.current)?.name ?? ''; const [others, setOthers] = useState(false);
  const joining = garden?.state === 'joining';
  if (others) return <Settings column={{ kind: 'settings', rest: '', folded: false }} one {...looks} />;
  return <div className="entering"><Drawing grass={joining} flowers={[]} /><h2>{name}</h2>
    {garden?.join_refused ? <p role="alert">{reason(garden.join_refused)}</p> : <p role="status">{t(joining ? 'enter.joining' : 'enter.starting')}</p>}
    {joining && !garden.join_refused && <p className="quiet">{t(garden.here ? 'enter.reading' : 'enter.looking')}</p>}
    {status?.trouble && <p className="trouble" role="alert">{t('enter.trouble')}<code>{status.trouble}</code></p>}
    <p className="actions is-middle"><button type="button" className="link" onClick={() => setOthers(true)}>{t('column.settings')}</button></p></div>;
}

/** An invite that was opened: whose garden it is, and whether to go in. */
function Join({ invite, onDone }: { invite: string; onDone: () => void }) {
  const { t } = useWords(); const { doing, error, run } = useDoing(); const name = gardenName(invite);
  return <div className="entering"><Drawing flowers={[{ open: true }, { open: true }, { open: false, bud: true }]} /><h2>{name ?? t('join.unreadable')}</h2><p>{t('join.text')}</p><Reason code={error} />
    <p className="actions is-middle">{name && <button type="button" className="button is-main" disabled={doing} onClick={() => void run(async () => { await call('garden.join', { invite }); forgetAnswers(); await refreshStatus(); onDone(); })}>{t(doing ? 'join.joining' : 'join.join')}</button>}<button type="button" className="button" onClick={onDone}>{t('join.not')}</button></p></div>;
}
