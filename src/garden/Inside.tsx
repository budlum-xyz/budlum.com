/** The page once it is with the user's app: the ground, one's own flower, the five buttons, and the tabs they open. */
import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { Ground } from '../own/Ground.tsx';
import { writeHoles } from '../own/ground.ts';
import { Pointers } from '../own/Pointers.tsx';
import { Light, Thinks } from '../own/Sign.tsx';
import { About, OnePerson } from './About';
import { Calls, OneCall, rung } from './Call';
import { Begin, Chats, Found, Invite, Join, Talks, useNews } from './Chats';
import { Group, OneChat } from './Converse';
import { call } from './local';
import { Blocks, Edit, Keys, Me, Restore, Settings, Space, type Looks } from './Me';
import { Lists, Mix, OneList, Pick, Words, Write } from './Mix';
import { Nest } from './Nest';
import { Own } from './Own';
import { Picture, useRatio } from './Picture';
import { Everybody } from './People';
import { Rail, useMoving } from './Rail';
import { Search } from './Search';
import { useSession } from './session';
import type { Wish } from './plays';
import { close, enterLand, forgetLand, forward, halves, layersOf, open, pair, parts, usePlan, useTabs, widened, type Plan, type Tab } from './tabs';
import type { Ringing } from './types';
import { Wallet } from './Wallet';
import { answerScans } from '../scan/bridge';
import { useWords } from './words';

/** The world is large, and most pages never lead into it. */
const Land = lazy(() => import('./Land'));
type Props = Looks & { /** They came to play: with this layer open, and perhaps to somewhere on it. */ plays: Wish | null; invite: string | null; onInvite: () => void; onPlayed: () => void; chat: string | null };
const BEGIN: readonly Tab[] = [{ kind: 'begin', rest: '', by: 'd' }]; const NONE: readonly Tab[] = [];

/** What the whole page has to say: the phone is away, or it rests. */
function Notice({ plan, children }: { plan: Plan; children: string }) {
  const hole = plan.phone ? [4, 1, plan.columns - 8, 2] as const : [Math.floor(plan.columns / 2) - 10, plan.rows - 3, 20, 2] as const;
  return <p className="away" role="status" data-hole={writeHoles([hole])} style={{ left: `calc(var(--c) * ${hole[0]})`, top: `calc(var(--r) * ${hole[1]})`, width: `calc(var(--c) * ${hole[2]})`, height: `calc(var(--r) * ${hole[3]})` }}><Thinks size={17} /><span>{children}</span></p>;
}
export function Inside(props: Props) { return <Everybody><Stands {...props} /></Everybody>; }
function Stands({ invite, plays, onInvite, onPlayed, chat, ...looks }: Props) {
  const { status, live } = useSession(); const { t } = useWords(); const page = usePlan(); const all = useTabs(); const { land, inside } = useMemo(() => halves(all), [all]); const layers = useMemo(() => (land ? layersOf(land.rest) : null), [land?.rest]); const game = layers !== null && (layers.group === '' || (status?.gardens.some((line) => line.chain_id === layers.group) ?? false)) ? layers : null; const named = useMemo(() => (game ? inside : halves(all).page), [all, game, inside]); const ratio = useRatio(named.at(-1)); const alone = named.length < 2; const plan = useMemo(() => (ratio === null ? page : widened(page, ratio, alone)), [page, ratio, alone]); const { moves, writes, onMove } = useMoving(plan.phone); const news = useNews();
  // A notification of the app opened the page: at a chat of any garden, at what a whole group says, or while somebody rings.
  const opened = useRef(false);
  useEffect(() => { if (!chat || opened.current || !status) return; opened.current = true; void call<{ chain_id: string | null; group: boolean; ring: Ringing | null }>('chat.where', { session: chat }).then(({ chain_id: id, group, ring }) => { if (!id) return; if (ring) rung(id, ring, status.address); else open(group ? 'group' : 'chat', group ? id : pair(id, chat)); }).catch(() => undefined); }, [chat, status]);
  const astray = land !== null && status !== null && game === null; useEffect(() => { if (astray) forgetLand(); }, [astray]);
  // Without a group there is one to found or to come into.
  useEffect(() => answerScans(), []); const bare = status !== null && status.gardens.length === 0; const tabs = named.length ? named : bare ? BEGIN : NONE; useEffect(() => { if (invite) forward('join'); }, [invite]); /* Whoever comes to play is led into the world as they wanted it. Their own group is the one that was open last; whoever has none begins one first, and is led there then. */ const mine = status?.gardens.find((line) => line.chain_id === status.current) ?? status?.gardens[0]; const goes = plays !== null && status !== null && (plays.layer === 'net' || mine !== undefined) && !game; useEffect(() => { if (goes && plays) enterLand({ group: mine?.chain_id ?? '', garden: plays.layer === 'garden', net: plays.layer === 'net' }); }, [goes]); const last = named.at(-1);
  // The last tab goes with a key, where nothing else took it.
  useEffect(() => { const key = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && last && !document.querySelector('dialog[open]')) close(last); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [last]);
  useEffect(() => { const title = document.title.replace(/^\(\d+\) /, ''); document.title = news ? `(${news}) ${title}` : title; return () => { document.title = title; }; }, [news]);
  const notice = !live ? t('away') : status?.paused ? t(`paused.${status.paused}` as 'paused.battery') : null; const chosen = tabs.at(-1) ?? null;
  const show = useMemo(() => ({ kind, rest }: Tab) => {
    const [garden, what] = parts(rest);
    switch (kind) {
      case 'wallet': return <Wallet />; case 'search': return <Search />; case 'mix': return <Mix />; case 'lists': return <Lists />; case 'list': return <OneList garden={garden} id={Number(what)} />; case 'pick': return <Pick garden={garden} id={Number(what)} />; case 'words': return <Words garden={garden} id={Number(what)} />; case 'write': return <Write />;
      case 'me': return <Me />; case 'edit': return <Edit />; case 'settings': return <Settings {...looks} />; case 'keys': return <Keys />; case 'restore': return <Restore />; case 'space': return <Space />; case 'blocks': return <Blocks garden={rest} />;
      case 'chats': return <Chats chosen={chosen} />; case 'talks': return <Talks group={game?.garden ? game.group : null} land={game && !game.net ? null : status?.land?.chain_id ?? null} />; case 'group': return <Group garden={rest} />; case 'about': return <About garden={rest} />; case 'invite': return <Invite garden={rest} />; case 'begin': return <Begin />; case 'found': return <Found />; case 'join': return <Join invite={invite} onUsed={onInvite} />; case 'chat': return <OneChat garden={garden} session={what} />; case 'person': return <OnePerson garden={garden} address={what} />; case 'call': return <OneCall />; case 'picture': return <Picture rest={rest} />; case 'land': return null;
    }
  }, [looks.language, looks.putOn, invite, onInvite, chosen, game, status?.land?.chain_id]);
  if (game) return <div className={`inside is-playing${plan.phone ? ' is-phone' : ''}${writes ? ' is-writing' : ''}`}><Pointers /><Light /><Calls tabs={all} /><main id="main-content" tabIndex={-1}><h1 className="garden-sr">Garden</h1><Suspense fallback={<div className="play-waits"><Thinks size={26} /></div>}><Land layers={game} wish={plays} onWish={onPlayed} tabs={named} plan={page} writes={writes} show={show} /></Suspense></main>{notice && <p className="play-old" role="status">{notice}</p>}</div>;
  return <div className={`inside${plan.phone ? ' is-phone' : ''}${moves ? ' is-moving' : ''}${writes ? ' is-writing' : ''}`}><Ground /><Pointers /><Light />
    {status && <Own address={status.address} plan={plan} tabs={tabs} />}<Calls tabs={all} /><Rail tabs={tabs} plan={plan} news={news} away={moves || (plan.phone && writes)} named={bare} />
    <main id="main-content" tabIndex={-1}><h1 className="garden-sr">Garden</h1><Nest tabs={tabs} plan={plan} moves={moves} writes={writes} onMove={onMove} show={show} /></main>{notice && <Notice plan={plan}>{notice}</Notice>}</div>;
}
