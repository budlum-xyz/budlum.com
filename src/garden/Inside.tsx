/** The page once it is with the user's app: the rail of the page "bud", and the screen it opens. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from './local';
import { Avatar, go, Reason, useDoing, useRoute } from './bits';
import { Calling, Chats } from './Chats';
import { Drawing } from './Drawing';
import { Feed, Lists, Pinned, Search, Share } from './Feed';
import { Icon, type IconName } from './Icon';
import type { Language } from './l10n';
import { gardenName } from './Outside';
import { Edit, Invite, Members, Profile } from './People';
import { Data, Found, Gardens, NodeScreen, Settings, Testnet, Wallet } from './Phone';
import type { Theme } from './screens';
import { forgetAnswers, refreshStatus, use, useEvents, useSession } from './session';
import type { Chat } from './types';
import { useReason, useWords } from './words';

const RAIL: IconName[] = ['feed', 'search', 'pinned', 'lists', 'share', 'chats'];
type Props = { theme: Theme; setTheme: (theme: Theme) => void; language: Language; setLanguage: (language: Language) => void; invite: string | null; onInvite: () => void; chat: string | null };

export function Inside({ theme, setTheme, language, setLanguage, invite, onInvite, chat }: Props) {
  const { status, live } = useSession(); const { t } = useWords(); const [screen, rest] = useRoute(); const garden = status?.garden;
  const [ring, setRing] = useState<{ session: string; from: string; with: string[]; video: boolean } | null>(null);
  const chats = use<{ chats: Chat[] }>(garden?.state === 'open' ? 'chats' : null, {}, (event) => event.type === 'chats' || event.type === 'chat');
  const waiting = chats.data?.chats.reduce((sum, one) => sum + (one.unread > 0 || one.marked ? 1 : 0), 0) ?? 0;
  useEvents((event) => { if (event.type === 'ring' && event.session && event.from) setRing({ session: event.session, from: event.from, with: event.with ?? [event.from], video: event.video === true }); });
  // A notification of the app opened the page at its chat.
  const opened = useRef(false);
  useEffect(() => { if (chat && !opened.current && garden?.state === 'open') { opened.current = true; go(`chats/${chat}`); } }, [chat, garden?.state]);
  useEffect(() => { window.scrollTo(0, 0); document.getElementById('main-content')?.focus({ preventScroll: true }); }, [screen, rest]);
  const over = useCallback(() => { setRing(null); if (window.location.hash.startsWith('#/call/')) window.history.back(); }, []);

  if (invite) return <main id="main-content" tabIndex={-1} className="inside"><Join invite={invite} onDone={onInvite} /></main>;
  if (!status?.current) return <main id="main-content" tabIndex={-1} className="inside">{screen === 'settings' ? <Settings {...{ theme, setTheme, language, setLanguage }} /> : <Found first />}</main>;
  if (garden && garden.state !== 'open') return <main id="main-content" tabIndex={-1} className="inside">{screen === 'gardens' ? <Gardens /> : <Entering />}</main>;

  const me = garden?.me;
  const shown = screen === 'search' ? <Search /> : screen === 'pinned' ? <Pinned /> : screen === 'lists' ? <Lists id={rest} /> : screen === 'share' ? <Share />
    : screen === 'chats' ? <Chats session={rest} /> : screen === 'members' ? <Members /> : screen === 'invite' ? <Invite /> : screen === 'profile' ? <Profile address={rest} />
      : screen === 'gardens' ? <Gardens /> : screen === 'settings' ? <Settings {...{ theme, setTheme, language, setLanguage }} /> : screen === 'data' ? <Data /> : screen === 'node' ? <NodeScreen />
        : screen === 'wallet' ? <Wallet /> : screen === 'testnet' ? <Testnet /> : screen === 'call' ? <Calling to={rest.split('+')} onOver={over} /> : <Feed />;
  return <>
    <nav className="rail" aria-label={t('rail')}>{RAIL.map((name) => { const here = screen === name; return <a key={name} href={`#/${name}`} aria-label={t(`rail.${name}` as 'rail.feed')} title={t(`rail.${name}` as 'rail.feed')} aria-current={here ? 'page' : undefined}><Icon name={name} open={here} />{name === 'chats' && waiting > 0 && <b aria-label={t('chat.unread', { count: waiting })}>{waiting}</b>}</a>; })}
      {me && <a className="rail-me" href="#/profile" aria-label={t('profile')} title={t('profile')} aria-current={screen === 'profile' && !rest ? 'page' : undefined}><Avatar who={me} /></a>}</nav>
    <main id="main-content" tabIndex={-1} className={`inside is-${screen}`}>
      {!live && <p className="away" role="status">{t('away')}</p>}
      {live && status.paused && <p className="away" role="status">{t(`paused.${status.paused}` as 'paused.battery')}</p>}
      {me && me.name === null && screen === 'feed' && <NameFirst />}
      {shown}
    </main>
    {ring && <div className="over"><Calling to={ring.with.filter((one) => one !== status.address)} answer={ring} onOver={over} /></div>}
  </>;
}

/** The garden is on its way: the node starts, or the members' chain is being read and the invite taken. */
function Entering() {
  const { t } = useWords(); const { status } = useSession(); const reason = useReason(); const garden = status?.garden; const name = status?.gardens.find((one) => one.chain_id === status.current)?.name ?? '';
  const joining = garden?.state === 'joining';
  return <div className="column entering"><Drawing grass={joining} flowers={[]} /><h1 className="screen-name">{name}</h1>
    {garden?.join_refused ? <p role="alert">{reason(garden.join_refused)}</p> : <p role="status">{t(joining ? 'enter.joining' : 'enter.starting')}</p>}
    {joining && !garden.join_refused && <p className="quiet">{t(garden.here ? 'enter.reading' : 'enter.looking')}</p>}
    {status?.trouble && <p className="trouble" role="alert">{t('enter.trouble')}<code>{status.trouble}</code></p>}
    <p className="actions"><a className="link" href="#/gardens">{t('gardens')}</a></p></div>;
}

/** An invite that was opened: whose garden it is, and whether to go in. */
function Join({ invite, onDone }: { invite: string; onDone: () => void }) {
  const { t } = useWords(); const { doing, error, run } = useDoing(); const name = gardenName(invite);
  const done = () => { onDone(); go('feed'); };
  return <div className="column entering"><Drawing flowers={[{ open: true }, { open: true }, { open: false, bud: true }]} /><h1 className="screen-name">{name ?? t('join.unreadable')}</h1><p>{t('join.text')}</p><Reason code={error} />
    <p className="actions">{name && <button type="button" className="button is-main" disabled={doing} onClick={() => void run(async () => { await call('garden.join', { invite }); forgetAnswers(); await refreshStatus(); done(); })}>{t(doing ? 'join.joining' : 'join.join')}</button>}<button type="button" className="button is-quiet" onClick={done}>{t('join.not')}</button></p></div>;
}

/** A member without a name is asked for one where the others would see it. */
function NameFirst() {
  const { t } = useWords(); const { status } = useSession(); const [open, setOpen] = useState(false); const me = status?.garden?.me;
  if (!me) return null;
  return <p className="name-first card"><span>{t('name.first')}</span><button type="button" className="button" onClick={() => setOpen(true)}>{t('name.give')}</button>{open && <Edit member={me} onClose={() => setOpen(false)} />}</p>;
}
