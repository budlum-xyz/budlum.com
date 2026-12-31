/**
 * The game of a group: the world of cubes and flowers, and everybody of the
 * group who is there. There is no server in it. Each of them says where they
 * are to the devices of the others, and those walk them about; a chat is the
 * one of the garden, a call is one of the garden, and what somebody gives is
 * given in the garden first.
 *
 * What stands over the world are the tabs of the garden, as panes: those that
 * come out of the book on the left, and those that have to do with one person
 * beside that person, wherever they go. Of each there is one place, and what
 * was opened last lies in it; under a chat there is room for its call.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Duo, Sign } from '../own/Sign.tsx';
import { useLook, writeLook } from '../look/look';
import { Coins } from '../soon/coin.ts';
import { Company, type Guests } from '../soon/company.ts';
import { coinsOf, shortOf } from '../soon/state.ts';
import { world, type World } from '../soon/world.ts';
import styles from '../soon/world.css?inline';
import type { Key } from './l10n';
import { call, isLively } from './local';
import { freshNow, hearNow, hexOf, holdNow, LAND, LEFT, sayNow } from './now.ts';
import { Carry } from './carry.ts';
import { called, useGarden, useMe, useMembers } from './People';
import { use } from './session';
import { TabPlace, type Box } from './Tab';
import { close, leaveLand, nameOf, open, pair, parts, type Plan, type Tab } from './tabs';
import type { Chat, Member } from './types';
import { onGiven } from './Wallet';
import { count, useWords } from './words';
import { callsNow, writesFrom, writesNow } from './writes';

/** What is written on the world itself, and what the page calls it. */
const WORDS: Record<string, Key> = {
  Lubo: 'land.lubo', Ebysa: 'land.bordo', Stella: 'land.green', 'Black Book': 'land.white', Choose: 'land.choose', Close: 'close', 'Who walks': 'land.who', 'From where you see': 'land.sees', Colours: 'land.colours', 'Another floor': 'land.floor', 'Another sky': 'land.sky', 'The ring of colours': 'land.ring', 'Colour of the world': 'land.hue', 'See with their own eyes': 'land.eyes', 'See them from behind': 'land.behind', 'See them from the front': 'land.front', TAP: 'land.tap', Life: 'land.life', 'Hold a card': 'land.card', CARD: 'land.throws', CHAT: 'land.talk', FREE: 'land.free', ROLL: 'land.roll', LOOK: 'land.look', Roll: 'land.rolls', 'Speak with whoever is beside you': 'land.speak',
  'This place needs WebGL 2, and this browser does not have it.': 'land.missing', 'This place could not be loaded.': 'land.lost', 'Try again': 'again',
};
const LONG = 'A garden of cubes';
const BARE: Box = { column: 0, row: 0, wide: 0, tall: 0, set: null, edges: { l: false, r: false, low: false } };
const nothing = () => undefined;
/** So often it is looked whether somebody is here who is not seen in the game, and so often the way is opened anew for them. */
const LOOKS = 6000; const ANEW = 24_000;
/** How wide the two panes are, as garden.css has them: the group's on the left, and the one beside somebody. */
const GROUPS = 372; const BESIDE = 336;

/** Whom this user chose last, as long as the page is open. Before that everybody is one of the four by their address, so that not all of a group look the same. */
let chosen: number | null = null; const born = (address: string) => (parseInt(address.replace(/^0x/, '').slice(6, 8), 16) || 0) % 4;
type Props = { garden: string; tabs: readonly Tab[]; plan: Plan; writes: boolean; show: (tab: Tab) => ReactNode };
/** Which of the tabs that came out of one button are seen: the last, and under it the call. */
function seen(tabs: readonly Tab[], beside: boolean): { main: Tab | null; call: Tab | null } { const own = tabs.filter((tab) => (tab.by === 'q') === beside); const last = own.filter((tab) => tab.kind !== 'call').at(-1) ?? null; return { main: last, call: own.find((tab) => tab.kind === 'call') ?? null }; }

export default function Land({ garden, tabs, plan, writes, show }: Props) {
  const { t, language } = useWords(); const me = useMe(); const members = useMembers(garden); const line = useGarden(garden); const look = useLook(); const [wears, setWears] = useState({ ground: look.ground as string, hue: look.hue }); const place = useRef<HTMLDivElement>(null); const made = useRef<World | null>(null); const pane = useRef<HTMLDivElement>(null);
  /* Where there is no room for both, as on a phone, the pane that was opened last is seen, and a call before anything else. */ const wide = plan.columns * plan.cell; const behind = plan.phone || wide < plan.cell * 5 + GROUPS + BESIDE + 36 ? (tabs.some((tab) => tab.by !== 'q' && tab.kind === 'call') || tabs.at(-1)?.by !== 'q' ? 'beside' : 'left') : null;
  const chats = use<{ chats: Chat[] }>('chats', { garden }, (event) => event.type === 'chats'); const [whose, setWhose] = useState<string | null>(null); const left = seen(tabs, false); const beside = seen(tabs, true);
  // What the world asks of the page is asked now and not when it was made.
  /* How far to the left the pane beside somebody may go: not over the other one, and not over the book. */ const free = (left.main || left.call) && behind === null ? plan.cell * 5 + GROUPS + 12 : (plan.keys.d[0] + 2) * plan.cell + 8; const least = free + BESIDE + 12 > wide ? 12 : free; const now = useRef({ members, chats: chats.data?.chats ?? [], tabs, whose, least }); now.current = { members, chats: chats.data?.chats ?? [], tabs, whose, least }; const talk = useRef<(id: string) => void>(nothing); /** The chat was asked for with a key: the hands go on there. */ const writesNext = useRef(false);
  talk.current = (id) => {
    const had = now.current.chats.find((chat) => chat.with.length === 1 && chat.with[0].address === id); const own = tabs.filter((tab) => tab.by === 'q'); if (whose === id && own.length) return;
    // Whoever is in a call beside somebody keeps it: nobody comes in between.
    if (own.some((tab) => tab.kind === 'call')) return; setWhose(id); if (own.length) close(...own); open('chat', pair(garden, had ? had.session : `@${id}`), null, 'q');
  };
  /* The same key closes the pane again while it is about them. */ const talks = useRef<(id: string) => void>(nothing); talks.current = (id) => { const own = tabs.filter((tab) => tab.by === 'q'); if (own.length && follows === id && !own.some((tab) => tab.kind === 'call')) { writesNext.current = false; close(...own); } else talk.current(id); };

  useEffect(() => {
    const host = place.current; if (!host || !me) return; const shade = host.shadowRoot ?? host.attachShadow({ mode: 'open' }); const style = document.createElement('style'); style.textContent = styles; const root = document.createElement('div'); root.className = 'soon'; shade.replaceChildren(style, root);
    const name = (id: string): Member | undefined => now.current.members.get(id); let side: 1 | -1 = 1;
    const guests: Guests = {
      Company, Coins, me, who: chosen ?? born(me), chose: (who) => { chosen = who; }, look: writeLook(look), nameOf: (id) => { const one = name(id); return one ? called(one) : ''; }, hidden: (id) => name(id)?.blocked === true, looks: (ground, hue) => setWears({ ground, hue }),
      say: (state) => carry.say(state), often: () => carry.busy, many: () => now.current.members.size, talks: (id) => { writesNext.current = true; talks.current(id); }, count: (n) => count(n, language), writes: () => { const at = writesNow(garden); return at && hexOf(at); }, calls: () => callsNow(garden),
      // The pane stands at the side of whoever it is about, on whichever there is room.
      at: (x, y, large, seen_) => {
        const box = pane.current; if (!box) return; if (!seen_ || box.classList.contains('is-low')) { box.classList.add('is-docked'); box.style.removeProperty('transform'); return; } box.classList.remove('is-docked'); const [w, h] = [box.offsetWidth, box.offsetHeight]; const gap = Math.max(26, 17 * large); /* This user stands in the middle: the pane is on the other side of whoever it is about, and does not go to and fro while they pass. */ if (x > window.innerWidth * 0.54) side = 1; else if (x < window.innerWidth * 0.46) side = -1;
        const left_ = Math.max(now.current.least, Math.min(window.innerWidth - w - 12, side > 0 ? x + gap : x - gap - w)); const top = Math.max(12, Math.min(window.innerHeight - h - 12, y - h * 0.62)); box.dataset.side = side > 0 ? 'r' : 'l'; box.style.transform = `translate(${Math.round(left_)}px, ${Math.round(top)}px)`; box.style.setProperty('--tail', `${Math.max(18, Math.min(h - 18, y - top)).toFixed(0)}px`);
      },
    };
    /* Everybody's whole address by its beginning, looked up anew when somebody is not among them. */ let known = new Map<string, string>(); let of_: unknown = null; const find = (short: string) => { const all = now.current.members; if (of_ !== all) { of_ = all; known = new Map([...all.keys()].map((id) => [shortOf(id), id])); } return known.get(short) ?? null; };
    /* Those this device has no way to are heard of through the others. */ const carry = new Carry(me, { hear: (id, state) => { heard.set(id, Date.now()); own.hear(id, state); }, left: (id) => own.left(id), find, say: (body) => { sayNow(LAND, garden, body); } });
    const words = (word: string) => (word.startsWith(LONG) ? t('land.long') : WORDS[word] ? t(WORDS[word]) : word); const own = world(root, guests, words); made.current = own;
    /* Who was heard, and when: whoever only writes is heard as well. */ const heard = new Map<string, number>(); let anew = Date.now(); const watch = window.setInterval(() => { const at = Date.now(); const all = [...now.current.members.values()].filter((one) => one.address !== me && one.here && !one.blocked && at - (heard.get(one.address) ?? 0) > LOOKS * 2); if (!all.length || document.visibilityState === 'hidden') return; /* The app looks who is here when it is asked, and not while a page only plays. */ void call('members', { garden }).catch(() => undefined); if (at - anew > ANEW && !now.current.tabs.some((tab) => tab.kind === 'call')) { anew = at; freshNow(); } }, LOOKS);
    writesFrom(garden); const lets = [() => window.clearInterval(watch), () => writesFrom(null), holdNow(), hearNow(LAND, (body, of) => { if (of !== garden || body.length < 33) return; carry.came(hexOf(body.subarray(0, 32)), body.subarray(32)); }), hearNow(LEFT, (body, of) => { if (of === garden && body.length >= 32) carry.gone(hexOf(body.subarray(0, 32))); }), onGiven((to, bud) => { own.give(to, coinsOf(bud)); })];
    return () => { carry.end(); sayNow(LEFT, garden); made.current = null; own.end(); lets.forEach((let_) => let_()); };
  }, [garden, me]);
  // Whom the pane is about, when the way back leads to it: its tabs say so.
  const told = tabs.filter((tab) => tab.by === 'q').map(({ kind, rest }) => { const what = parts(rest)[1]; return kind === 'person' ? what : kind !== 'chat' ? null : what.startsWith('@') ? what.slice(1) : (chats.data?.chats.find((chat) => chat.session === what && chat.with.length === 1)?.with[0].address ?? null); }).filter(Boolean).at(-1) ?? whose; const follows = beside.main || beside.call ? told : null;
  useEffect(() => { made.current?.follow(follows); if (!follows) pane.current?.classList.add('is-docked'); }, [follows]);

  useEffect(() => { if (!writesNext.current || beside.main?.kind !== 'chat') return; let frame = 0; let left_ = 90; const looks = () => { const field = pane.current?.querySelector('textarea'); if (field) { writesNext.current = false; field.focus({ preventScroll: true }); } else if ((left_ -= 1)) frame = requestAnimationFrame(looks); else writesNext.current = false; }; looks(); return () => cancelAnimationFrame(frame); }, [beside.main && nameOf(beside.main)]);

  const paned = (tab: Tab) => { const box = { ...BARE, wide: plan.phone ? plan.columns - 2 : Math.max(9, Math.round(372 / plan.cell)), tall: plan.tall }; return <TabPlace key={nameOf(tab)} value={{ tab, slot: 'm', plan, box, open: (kind, rest = '') => open(kind, rest, tab), close: () => close(tab), onMove: nothing, moves: false, writes, floats: true }}>{show(tab)}</TabPlace>; };
  const [column, row] = plan.keys.d; const on = tabs.some((tab) => tab.by !== 'q'); const about = beside.main ? parts(beside.main.rest)[1] : ''; const news = line?.unread ?? 0;
  const book = () => { const own = tabs.filter((tab) => tab.by !== 'q'); const hidden = behind === 'left' && own.length > 0; if (own.length) close(...own); if (!own.length || hidden) open('group', garden, null, 'd'); };
  return <div className={`play${plan.phone ? ' is-phone' : ''}`} data-ground={wears.ground} style={{ '--hue': wears.hue } as CSSProperties} role="group" aria-label={t('land.name', { garden: line?.name ?? '' })}>
    <div ref={place} className="play-world" />
    <button type="button" className="press play-leave" aria-label={t('land.leave')} title={t('land.leave')} onClick={leaveLand}><Sign name="fold" size={23} /></button>
    {!isLively() && <p className="play-old" role="status">{t('land.old')}</p>}
    <button type="button" className="key play-book" style={{ '--x': column, '--y': row } as CSSProperties} aria-label={news ? `${t('land.chat')}, ${t('chat.unread', { count: news })}` : t('land.chat')} title={t('land.chat')} aria-expanded={on} onClick={book}><span className="key-sign"><Duo name="book" on={on} size={plan.phone ? 24 : 26} />{news > 0 && !on && <svg className="ribbon" viewBox="0 0 16 34" aria-hidden="true"><path d="M0 0H16V34L8 26.6L0 34Z" /></svg>}</span></button>
    {(left.main || left.call) && <div className={`play-pane is-left${behind === 'left' && (beside.main || beside.call) ? ' is-behind' : ''}`}>{left.main && paned(left.main)}{left.call && paned(left.call)}</div>}
    {(beside.main || beside.call) && <div ref={pane} className={`play-pane is-beside${plan.phone ? ' is-low is-docked' : ''}${behind === 'beside' && (left.main || left.call) ? ' is-behind' : ''}`} data-about={about}>{beside.main && paned(beside.main)}{beside.call && paned(beside.call)}</div>}
  </div>;
}
