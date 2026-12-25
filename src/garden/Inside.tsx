/** The page once it is with the user's app: the ground, the five buttons, and the tabs they open. */
import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { Field } from './Field';
import { useLook, writeLook } from '../look/look';
import { Everybody, Washes } from './bits';
import { Calls, OneCall } from './Call';
import { Chats, OneChat } from './Chats';
import { Garden, Lists, OneList, Search } from './Feed';
import { Gardens } from './Gardens';
import { call } from './local';
import { Nest } from './Nest';
import { Invite, Me, OneMember, People } from './People';
import { Blocks, Keys, Settings, Wallet, type Looks } from './Phone';
import { Pointers } from './Pointers';
import { Rail, useMoving } from './Rail';
import { Said } from './Said';
import { forgetAnswers, refreshStatus, use, useSession } from './session';
import { close, forward, open, seen, usePlan, useTabs, type Tab } from './tabs';
import type { Chat } from './types';
import { useWords } from './words';
import { Write } from './Write';

type Props = Looks & { invite: string | null; onInvite: () => void; chat: string | null };

export function Inside({ invite, onInvite, chat, ...looks }: Props) {
  const { status, live } = useSession(); const { t } = useWords(); const plan = usePlan(); const look = useLook(); const tabs = useTabs(); const { moving, writing } = useMoving(plan.phone); const { last } = seen(tabs); const ready = status?.garden?.state === 'open';
  const chats = use<{ chats: Chat[] }>(ready ? 'chats' : null, {}, (event) => event.type === 'chats' || event.type === 'chat');
  const waiting = chats.data?.chats.reduce((sum, one) => sum + (one.unread > 0 || one.marked ? 1 : 0), 0) ?? 0;
  // A notification of the app opened the page at its chat, which may be in another garden than the one that is open.
  const opened = useRef(false);
  useEffect(() => {
    if (!chat || opened.current || !status) return; opened.current = true;
    void (async () => {
      const { chain_id: id } = await call<{ chain_id: string | null }>('chat.where', { session: chat }).catch(() => ({ chain_id: null }));
      if (id && id !== status.current) { await call('garden.open', { chain_id: id }); forgetAnswers(); await refreshStatus(); }
      open('chat', chat);
    })().catch(() => undefined);
  }, [chat, status]);
  // Without a garden there is one to make or to come into: that stands in front, also where one tab is seen at a time.
  const bare = status !== null && status.gardens.length === 0;
  useEffect(() => { if (bare || invite) forward('gardens'); }, [bare, invite]);
  // The last tab goes with a key, where nothing else took it.
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && last && !document.querySelector('dialog[open]')) close(last); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [last]);
  const notice = !live ? t('away') : status?.paused ? t(`paused.${status.paused}` as 'paused.battery') : null;
  const show = useMemo(() => ({ kind, rest }: Tab) => {
    switch (kind) {
      case 'wallet': return <Wallet />; case 'search': return <Search />; case 'gardens': return <Gardens invite={invite} onInvite={onInvite} />; case 'garden': return <Garden />; case 'lists': return <Lists />; case 'list': return <OneList id={Number(rest)} />; case 'me': return <Me />; case 'people': return <People choosing={rest === 'chat'} />;
      case 'member': return <OneMember address={rest} />; case 'invite': return <Invite />; case 'settings': return <Settings {...looks} />; case 'keys': return <Keys />; case 'node': return <Blocks />;
      case 'chats': return <Chats />; case 'chat': return <OneChat session={rest} />; case 'call': return <OneCall />; case 'words': return <Said id={Number(rest)} />; case 'write': return <Write first={rest} />;
    }
  }, [looks, invite, onInvite]);
  const name = status?.gardens.find((one) => one.chain_id === status.current)?.name ?? 'Garden';
  const measure = { '--c': `${plan.cell}px`, '--r': `${plan.row}px`, '--wide': plan.wide, '--top': plan.top, '--tall': plan.tall, '--rows': plan.rows, '--columns': plan.columns } as CSSProperties;
  return <Everybody><Field look={writeLook(look)} plan={plan} /><Pointers /><Washes />
    <div className={`nest${plan.phone ? ' is-phone' : ''}${moving ? ' is-moving' : ''}${writing ? ' is-writing' : ''}`} style={measure} data-bare="">
      <Calls tabs={tabs} />
      <Rail tabs={tabs} waiting={waiting} />
      <main id="main-content" tabIndex={-1}><h1 className="garden-sr">{name}{last ? `, ${t(`tab.${last.kind}`)}` : ''}</h1><Nest tabs={tabs} plan={plan} show={show} /></main>
      {notice && <p className="away" role="status">{notice}</p>}
    </div></Everybody>;
}
