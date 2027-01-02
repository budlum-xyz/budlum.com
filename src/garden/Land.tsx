/**
 * The game: the world of cubes and flowers, and whoever is there. What lies
 * over its ground is up to this user: the lots of a group, side by side where
 * everybody arrives, and the land all wallets of the testnet share. It is one
 * world, and a layer that opens or shuts leads nowhere else.
 *
 * There is no server in it. Each of them says where they are to the devices of
 * the others, on the land to those near by alone, and those walk them about; a
 * chat is one of the garden or of the land, a call as well, and what somebody
 * gives is given there first.
 *
 * What stands over the world are the tabs of the garden, as panes: those that
 * come out of the book on the left, and those that have to do with one person
 * beside that person, wherever they go. Of each there is one place, and what
 * was opened last lies in it; under a chat there is room for its call.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { layersRow } from '../own/cells.ts';
import { Duo, Sign } from '../own/Sign.tsx';
import { useLook, writeLook } from '../look/look';
import { Coins } from '../soon/coin.ts';
import { Company, type Guests, type Lane } from '../soon/company.ts';
import { Homes } from '../soon/homes.ts';
import { Layers as Lots } from '../soon/layers.ts';
import { Plots } from '../soon/plots.ts';
import { stands } from '../soon/door.ts';
import { readSought, type Lot, type Spot } from '../soon/lots.ts';
import { Panel, type Says, type Words } from '../soon/panel.ts';
import { nameFrom } from '../soon/recipe.ts';
import { coinsOf, shortOf } from '../soon/state.ts';
import { world, type World } from '../soon/world.ts';
import styles from '../soon/world.css?inline';
import type { Key } from './l10n';
import en from './l10n/en/soon.json';
import tr from './l10n/tr-TR/soon.json';
import { call, isLanded, isLively } from './local';
import { freshNow, hearNow, hexOf, holdNow, LAND, LEFT, LOT, sayNow, WEARS } from './now.ts';
import { Carry } from './carry.ts';
import { landOf, type Land as Out, type Look } from './out.ts';
import { called, useGarden, useMe, useMembers } from './People';
import type { Wish } from './plays.ts';
import { hear, use, useSession } from './session';
import { TabPlace, type Box } from './Tab';
import { close, layLand, leaveLand, nameOf, open, pair, parts, type Layers, type Plan, type Tab } from './tabs';
import type { Chat, Member } from './types';
import { useUpdate } from './update';
import { onGiven } from './Wallet';
import { count, short, useWords } from './words';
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

/** Which of the four this user is, or one of their own, as long as the page is open: what the app keeps comes first. */
let chosen: Look = null;
/** The name the app has for each of those this user made, and what they are made of. */
type Mine = readonly (readonly [id: string, look: unknown])[];
/** So long after the last other one was chosen the app is told: whoever turns through them has not chosen yet. */
const CHOSEN = 1800;
/** How often the app is told on which lot this user is while they stay there, and how often it is looked. */
const STAYS = 9000; const MOVES = 350;
/** So long the world waits at most until it is known where everybody stands, and so soon that is asked again once something there is another. */ const KNOWS = 3000; const STAND = 3000;
type Props = { layers: Layers; /** They came to play, and wanted this to be open there, or to go there. */ wish: Wish | null; onWish: () => void; tabs: readonly Tab[]; plan: Plan; writes: boolean; show: (tab: Tab) => ReactNode };
/** Which of the tabs that came out of one button are seen: the last, and under it the call. */
function seen(tabs: readonly Tab[], beside: boolean): { main: Tab | null; call: Tab | null } { const own = tabs.filter((tab) => (tab.by === 'q') === beside); const last = own.filter((tab) => tab.kind !== 'call').at(-1) ?? null; return { main: last, call: own.find((tab) => tab.kind === 'call') ?? null }; }
/** Where somebody wanted to go before it was there: to a lot of the land, or to somebody; and to speak with them. */
type Goal = { to: Spot | string; talk?: boolean };
/** What whoever is made of this is called. */
const calledAs = (look: unknown): string => { const { name } = (look ?? {}) as { name?: unknown }; return typeof name === 'string' ? nameFrom(name) : ''; };
const plainOf = (text: string) => text.trim().toLocaleLowerCase('tr');

export default function Land({ layers, wish, onWish, tabs, plan, writes, show }: Props) {
  const { t, language } = useWords(); const { status } = useSession(); const me = useMe(); const { group } = layers; const land = status?.land ?? null; /** The land while it is open, by the number of its chain. */ const out = layers.net && land ? land.chain_id : null; const gathers = layers.garden; const members = useMembers(group); const met = useMembers(land?.chain_id ?? ''); const line = useGarden(group); const look = useLook(); const update = useUpdate(); const words: Words & typeof en = language === 'tr-TR' ? tr : en;
  const [wears, setWears] = useState({ ground: look.ground as string, hue: look.hue }); const place = useRef<HTMLDivElement>(null); const pane = useRef<HTMLDivElement>(null); const [own, setOwn] = useState<World | null>(null); const made = useRef<World | null>(null); const panel = useRef<Panel | null>(null); const [aside, setAside] = useState(false);
  /* Where there is no room for both, as on a phone, the pane that was opened last is seen, and a call before anything else. */ const wide = plan.columns * plan.cell; const behind = plan.phone || wide < plan.cell * 5 + GROUPS + BESIDE + 36 ? (tabs.some((tab) => tab.by !== 'q' && tab.kind === 'call') || tabs.at(-1)?.by !== 'q' ? 'beside' : 'left') : null;
  const said = (event: { type: string }) => event.type === 'chats'; const ours = use<{ chats: Chat[] }>(gathers ? 'chats' : null, { garden: group }, said); const theirs = use<{ chats: Chat[] }>(out ? 'chats' : null, { garden: out }, said); const [whose, setWhose] = useState<string | null>(null); const left = seen(tabs, false); const beside = seen(tabs, true);
  /** What the land says, for as long as it is open. */ const net = useMemo(() => (out ? landOf(words.example, (changed) => hear((event) => { if (event.type === 'lots' && (!event.garden || event.garden === out)) changed(); })) : null), [out, words]);
  /* Everybody begins on their own lot, and goes along with it when the land opens over their garden: so it is asked where those are before the world has the land. It is not waited for for long. */
  const [asked, setAsked] = useState<Out | null>(null); const named = useMemo(() => [...new Set([...(me ? [me] : []), ...(gathers ? members.keys() : [])])], [me, gathers, [...members.keys()].join(' ')]);
  useEffect(() => { if (!net) { setAsked(null); return; } let here = true; const asks = () => net.knows(named).catch(() => undefined); void Promise.race([asks(), new Promise((done) => { window.setTimeout(done, KNOWS); })]).then(() => { if (here) setAsked(net); }); let waits = 0; const deaf = hear((event) => { if (event.type !== 'lots' || waits) return; waits = window.setTimeout(() => { waits = 0; void asks(); }, STAND); }); return () => { here = false; window.clearTimeout(waits); deaf(); }; }, [net, named]);
  // What the world asks of the page is asked now and not when it was made.
  /* How far to the left the pane beside somebody may go: not over the other one, and not over the book. */ const free = (left.main || left.call) && behind === null ? plan.cell * 5 + GROUPS + 12 : 4 * plan.cell + 8; const least = free + BESIDE + 12 > wide ? 12 : free; const news_ = { members, met, ours: ours.data?.chats ?? [], theirs: theirs.data?.chats ?? [], tabs, whose, least, layers, out, net, status, land, update }; const now = useRef(news_); now.current = news_; const talk = useRef<(id: string) => void>(nothing); /** The chat was asked for with a key: the hands go on there. */ const writesNext = useRef(false);
  /** In which garden one speaks with somebody: in the group they share, and otherwise out on the land. Nobody is behind an example. */
  const where = (id: string) => (gathers && members.has(id) ? group : out && !net?.example(id) ? out : null);
  talk.current = (id) => {
    const garden = where(id); if (!garden) return; const had = (garden === out ? now.current.theirs : now.current.ours).find((chat) => chat.with.length === 1 && chat.with[0].address === id); const mine = tabs.filter((tab) => tab.by === 'q'); if (whose === id && mine.length) return;
    // Whoever is in a call beside somebody keeps it: nobody comes in between.
    if (mine.some((tab) => tab.kind === 'call')) return; setWhose(id); if (mine.length) close(...mine); open('chat', pair(garden, had ? had.session : `@${id}`), null, 'q');
  };
  /* The same key closes the pane again while it is about them. */ const talks = useRef<(id: string) => void>(nothing); talks.current = (id) => { const mine = tabs.filter((tab) => tab.by === 'q'); if (mine.length && follows === id && !mine.some((tab) => tab.kind === 'call')) { writesNext.current = false; close(...mine); } else talk.current(id); };

  /* What this user looks like is kept by the app, and so the world waits for it: nobody is somebody else for a moment. */ const kept = use<{ worn: Look; made: Mine }>(isLanded() ? 'made' : null, {}); /** It waits once: what opens later comes into the world that is there. */ const begun = useRef(false); if ((!isLanded() || kept.data !== null || kept.error !== null) && (!net || asked !== null)) begun.current = true; const ready = begun.current; if (chosen === null && kept.data) chosen = kept.data.worn; /** Those this user made, as the app has them; and what others are made of, by its name. */ const mine = useRef<Mine>([]); const known = useRef(new Map<string, unknown>()); /** What those who were heard of here look like, as they say themselves. */ const wears_ = useRef<ReadonlyMap<string, Look>>(new Map()); useEffect(() => { if (!kept.data) return; mine.current = kept.data.made ?? []; made.current?.own(); }, [kept.data]); if (!mine.current.length && kept.data?.made?.length) mine.current = kept.data.made; const [making, setMaking] = useState(false);
  /** Those of the garden and those near on the land are heard of on two ways, and each has its own who say on whom others do not hear. */ const ways = useRef<Partial<Record<Lane, Carry>>>({}); /** Who was heard, and when: whoever only writes is heard as well. */ const heard = useRef(new Map<string, number>());

  useEffect(() => {
    const host = place.current; if (!host || !me || !ready) return; const shade = host.shadowRoot ?? host.attachShadow({ mode: 'open' }); const style = document.createElement('style'); style.textContent = styles; const root = document.createElement('div'); root.className = 'soon'; shade.replaceChildren(style, root); let side: 1 | -1 = 1; let wearing = 0; const over = new AbortController();
    const guests: Guests = {
      Company, Coins, Layers: Lots, Plots, Homes, me, who: chosen ?? 0, made: () => mine.current, makes: setMaking,
      keep: async (before, look_) => { const { name } = await call<{ name: string }>('made.keep', { ...(before && { before }), look: look_ }).catch(() => { throw new Error(says('This could not be kept. Is the Garden app still open?')); }); const at = mine.current.findIndex(([id]) => id === before); mine.current = at < 0 ? [...mine.current.filter(([id]) => id !== name), [name, look_]] : mine.current.map((one, i) => (i === at ? [name, look_] as const : one)); known.current.set(name, look_); return name; },
      // Whoever walks here says what they are made of themself, and everybody on the land has said it on its chain.
      recipe: async (id) => { for (let round = 0; round < 3; round++) { if (known.current.has(id)) return known.current.get(id); const said = await call<{ looks: Record<string, unknown> }>('land.looks', { names: [id] }).catch(() => null); const one = said?.looks[id]; if (one) { known.current.set(id, one); return one; } await new Promise((done) => { window.setTimeout(done, 600); }); } return known.current.get(id); },
      chose: (who) => { chosen = who; window.clearTimeout(wearing); if (isLanded()) wearing = window.setTimeout(() => { void call('made.wear', { worn: who }).catch(() => undefined); }, CHOSEN); }, look: writeLook(look), looks: (ground, hue) => setWears({ ground, hue }),
      // Among those of a group everybody has the name they are called there. Out on the land it is the one of their character, or the beginning of their address.
      nameOf: (id) => { const { layers: lies, members: all, met: near, net: far } = now.current; const one = lies.garden ? all.get(id) : undefined; if (one) return called(one); const nick = near.get(id)?.nick; if (nick) return nick; /* Whoever is here says themselves who they are, before their lot does. */ const look_ = wears_.current.get(id); return (look_ === undefined ? far?.nameOf(id) || near.get(id)?.name : calledAs(known.current.get(`${look_}`))) || short(id); },
      hidden: (id) => { const { members: all, met: near, net: far } = now.current; return (all.get(id)?.blocked || near.get(id)?.blocked || far?.hidden(id)) === true; },
      say: (state, lane) => ways.current[lane]?.say(state), often: () => Object.values(ways.current).some((way) => way.busy), many: () => Math.max(now.current.layers.garden ? now.current.members.size : 0, now.current.out ? now.current.met.size : 0), talks: (id) => { writesNext.current = true; talks.current(id); }, count: (n) => count(n, language), writes: () => { const at = [now.current.layers.garden ? group_() : null, now.current.out].map((garden) => garden && writesNow(garden)).find(Boolean); return at ? hexOf(at) : null; }, calls: () => now.current.layers.garden && callsNow(group_()),
      // The pane stands at the side of whoever it is about, on whichever there is room.
      at: (x, y, large, seen_) => {
        const box = pane.current; if (!box) return; if (!seen_ || box.classList.contains('is-low')) { box.classList.add('is-docked'); box.style.removeProperty('transform'); return; } box.classList.remove('is-docked'); const [w, h] = [box.offsetWidth, box.offsetHeight]; const gap = Math.max(26, 17 * large); /* This user stands in the middle: the pane is on the other side of whoever it is about, and does not go to and fro while they pass. */ if (x > window.innerWidth * 0.54) side = 1; else if (x < window.innerWidth * 0.46) side = -1;
        const left_ = Math.max(now.current.least, Math.min(window.innerWidth - w - 12, side > 0 ? x + gap : x - gap - w)); const top = Math.max(12, Math.min(window.innerHeight - h - 12, y - h * 0.62)); box.dataset.side = side > 0 ? 'r' : 'l'; box.style.transform = `translate(${Math.round(left_)}px, ${Math.round(top)}px)`; box.style.setProperty('--tail', `${Math.max(18, Math.min(h - 18, y - top)).toFixed(0)}px`);
      },
    }; const group_ = () => now.current.layers.group;
    const says = (word: string) => (word.startsWith(LONG) ? t('land.long') : WORDS[word] ? t(WORDS[word]) : (words.maker as Record<string, string>)[word] ?? word); const one = world(root, guests, says, () => (isLanded() ? null : { text: words.olderMake, ...(now.current.update && { href: now.current.update.file }) })); made.current = one;
    const keys = new Panel({ asks: (layer, on) => asks.current(layer, on), picks: (id) => layLand({ ...now.current.layers, group: id, garden: true }), seeks: (text) => seeks.current(text), shows: setAside }, words, over.signal); panel.current = keys; root.append(keys.root); one.over(keys.root, keys.dark); stands(keys.root); window.addEventListener('resize', () => stands(keys.root), { signal: over.signal });
    const lets = [holdNow(), onGiven((to, bud) => { one.give(to, coinsOf(bud)); })]; setOwn(one);
    return () => { over.abort(); window.clearTimeout(wearing); made.current = null; panel.current = null; setOwn(null); one.end(); lets.forEach((let_) => let_()); };
  }, [me, ready]);

  // Those of the group say where they are to all of it, and those on the land to whoever is near.
  useEffect(() => { if (!own || !me || !gathers) return; return speaks('garden', group, own, me, ways.current, heard.current, (id) => now.current.members.has(id), (short_) => ids(now.current.members).get(short_) ?? null); }, [own, me, gathers, group]);
  useEffect(() => { if (!own || !me || !out) return; return speaks('net', out, own, me, ways.current, heard.current, () => true, (short_) => ids(now.current.met).get(short_) ?? now.current.net?.short(short_) ?? null); }, [own, me, out]);
  useEffect(() => { const garden = gathers ? group : out; if (!own || !garden) return; writesFrom(garden); return () => writesFrom(null); }, [own, gathers, group, out]);
  /* Somebody is here and is not seen in the game: the app looks who is here when it is asked, and not while a page only plays. */
  useEffect(() => { if (!own || !gathers) return; let anew = Date.now(); const watch = window.setInterval(() => { const at = Date.now(); const all = [...now.current.members.values()].filter((one) => one.address !== me && one.here && !one.blocked && at - (heard.current.get(one.address) ?? 0) > LOOKS * 2); if (!all.length || document.visibilityState === 'hidden') return; void call('members', { garden: group }).catch(() => undefined); if (at - anew > ANEW && !now.current.tabs.some((tab) => tab.kind === 'call')) { anew = at; freshNow(); } }, LOOKS); return () => window.clearInterval(watch); }, [own, gathers, group, me]);
  /* The app is told on which lot of the land this user is: it leads to those who are near there. */
  useEffect(() => {
    if (!own || !out) return; let last = ''; let at = 0; const says = () => { const spot = own.spot(); if (!spot) return; const name = `${spot.x} ${spot.y}`; if (name === last && Date.now() - at < STAYS) return; const bytes = new Uint8Array(8); const view = new DataView(bytes.buffer); view.setInt32(0, spot.x); view.setInt32(4, spot.y); if (sayNow(LOT, out, bytes)) { last = name; at = Date.now(); } };
    const timer = window.setInterval(says, MOVES); says(); return () => { window.clearInterval(timer); sayNow(LEFT, out); };
  }, [own, out]);

  /** What those of the group were last seen to look like, and what they look like now. */ const addresses = useMemo(() => [...members.keys()], [[...members.keys()].join(' ')]); const { data: seen_ } = use<{ looks: Record<string, [Look, unknown]> }>(gathers && isLanded() && addresses.length ? 'made.of' : null, { addresses }, (event) => event.type === 'lots' || event.type === 'members'); const [worn, setWorn] = useState<ReadonlyMap<string, Look>>(new Map()); wears_.current = worn;
  useEffect(() => hearNow(WEARS, (body) => { if (body.length < 41) return; const who = hexOf(body.subarray(0, 32)); let says: unknown; try { says = JSON.parse(new TextDecoder().decode(body.subarray(40))); } catch { return; } const look_: Look = typeof says === 'number' ? says : hexOf(body.subarray(32, 40)).slice(2); if (typeof look_ === 'string') known.current.set(look_, says); setWorn((had) => (had.get(who) === look_ ? had : new Map(had).set(who, look_))); }), []);
  for (const look_ of Object.values(seen_?.looks ?? {})) if (typeof look_[0] === 'string' && look_[1]) known.current.set(look_[0], look_[1]); const gathered = gathers ? [...members.values()].map((one, n): Lot => ({ address: one.address, x: 0, y: 0, role: 'validator', name: called(one), look: worn.get(one.address) ?? seen_?.looks[one.address]?.[0] ?? null, seat: one.seat ?? n, ...(one.blocked && { hidden: true }) })) : null; const lotsKey = JSON.stringify(gathered); const lots = useMemo(() => gathered, [lotsKey]);

  // A layer opens or shuts: the world stays the same, and so does whoever walks in it.
  useEffect(() => { own?.layers(lots && lots.length ? lots : gathers ? [] : null, asked === net ? net : null); }, [own, lots, gathers, net, asked]);
  const goal = useRef<Goal | null>(null); const goes = useRef<(to: Goal) => Promise<boolean>>(async () => false);
  goes.current = async ({ to, talk: talks_ }) => {
    const one = made.current; const { net: far, members: all, layers: lies } = now.current; if (!one) return false; if (typeof to !== 'string') return one.goes(to); if (!far) return lies.garden && all.has(to) && one.goes(to);
    const lot = await far.find(to).catch(() => null); if (!lot && lies.garden && all.has(to)) return one.goes(to); if (!lot || !one.goes({ x: lot.x, y: lot.y })) return false; /** Whoever came to write writes: the field is ready as soon as the chat is there. */ if (talks_) window.setTimeout(() => { writesNext.current = true; talk.current(to); }, 2600); return true;
  };
  useEffect(() => { const to = goal.current; if (!own || !net || !to) return; goal.current = null; void goes.current(to); }, [own, net]);

  /** Whoever wants the land open and does not carry the testnet is asked what the garden asks there. */ const wants = useRef(false);
  const opens = (to: Goal | null): Says => { const { land: there, status: says } = now.current; if (!isLanded()) return { text: words.older, ...(update && { href: update.file }) }; goal.current = to; if (!there) { wants.current = true; if (says?.testnet.serve) return { text: words.waits }; /* The question stands where the layers were. */ open('blocks', 'budlum', null, 'd'); panel.current?.show(false); return null; } layLand({ ...now.current.layers, net: true }); return null; };
  const asks = useRef<(layer: 'garden' | 'net', on: boolean) => Says>(() => null); asks.current = (layer, on) => {
    const lies = now.current.layers; if (layer === 'net') { wants.current = false; if (on) return opens(null); layLand({ ...lies, net: false }); return null; }
    if (!on) { layLand({ ...lies, garden: false }); return null; } const all = now.current.status?.gardens ?? []; const first = all.find((one) => one.chain_id === (lies.group || now.current.status?.current)) ?? all[0]; if (!first) return { text: t('gardens.new'), does: () => { leaveLand(); } }; layLand({ ...lies, group: first.chain_id, garden: true }); return null;
  };
  const seeks = useRef<(text: string) => Promise<Says>>(async () => null); seeks.current = async (text) => {
    const to = readSought(text); const { layers: lies, members: all, net: far } = now.current; if (!to) return { text: lies.garden && !far ? words.noName : words.noPlace };
    if ('spot' in to) { if (far) { made.current?.goes(to.spot); return null; } /* In a garden there are no places that could be written down. */ if (lies.garden) return { text: words.noName }; return opens({ to: to.spot }); }
    if ('name' in to) { const name = plainOf(to.name); const ones = lies.garden ? [...all.values()] : []; const one = ones.find((who) => plainOf(called(who)) === name) ?? ones.find((who) => plainOf(called(who)).startsWith(name)); if (!one) return { text: lies.garden ? words.noName : words.noAddress }; return (await goes.current({ to: one.address })) ? null : { text: words.noName }; }
    if (lies.garden && !far && !all.has(to.address)) return { text: words.noName }; if (!lies.garden && !far) return opens({ to: to.address }); return (await goes.current({ to: to.address })) ? null : { text: words.noAddress };
  };
  useEffect(() => { if (land && wants.current) { wants.current = false; close({ kind: 'blocks', rest: 'budlum' }); layLand({ ...now.current.layers, net: true }); } }, [land?.chain_id]);
  /* What somebody came with is done once the world is there. */ useEffect(() => { if (!own || !wish) return; onWish(); if (wish.make) { own.makes(); return; } const to = wish.to === undefined ? null : { to: wish.to, talk: wish.talk }; if (wish.layer !== 'net') return; if (net) { if (to) void goes.current(to); } else { const says = opens(to); if (says) panel.current?.show(true); } }, [own, wish]);
  const groups = (status?.gardens ?? []).map(({ chain_id: id, name }) => ({ id, name })); const groupsKey = JSON.stringify(groups); useEffect(() => { panel.current?.tell({ net: out !== null, garden: gathers, groups, group }); }, [own, out, gathers, group, groupsKey]);

  // Whom the pane is about, when the way back leads to it: its tabs say so.
  const all = [...(ours.data?.chats ?? []), ...(theirs.data?.chats ?? [])]; const told = tabs.filter((tab) => tab.by === 'q').map(({ kind, rest }) => { const what = parts(rest)[1]; return kind === 'person' ? what : kind !== 'chat' ? null : what.startsWith('@') ? what.slice(1) : (all.find((chat) => chat.session === what && chat.with.length === 1)?.with[0].address ?? null); }).filter(Boolean).at(-1) ?? whose; const follows = beside.main || beside.call ? told : null;
  useEffect(() => { own?.follow(follows); if (!follows) pane.current?.classList.add('is-docked'); }, [own, follows]);

  useEffect(() => { if (!writesNext.current || beside.main?.kind !== 'chat') return; let frame = 0; let left_ = 90; const looks = () => { const field = pane.current?.querySelector('textarea'); if (field) { writesNext.current = false; field.focus({ preventScroll: true }); } else if ((left_ -= 1)) frame = requestAnimationFrame(looks); else writesNext.current = false; }; looks(); return () => cancelAnimationFrame(frame); }, [beside.main && nameOf(beside.main)]);

  const paned = (tab: Tab) => { const box = { ...BARE, wide: plan.phone ? plan.columns - 2 : Math.max(9, Math.round(372 / plan.cell)), tall: plan.tall }; return <TabPlace key={nameOf(tab)} value={{ tab, slot: 'm', plan, box, open: (kind, rest = '') => open(kind, rest, tab), close: () => close(tab), onMove: nothing, moves: false, writes, floats: true }}>{show(tab)}</TabPlace>; };
  /* The book stands right under the layers, and only while there is somebody to speak with. */ const on = tabs.some((tab) => tab.by !== 'q'); const about = beside.main ? parts(beside.main.rest)[1] : ''; const news = (gathers ? line?.unread ?? 0 : 0) + (out ? land?.news ?? 0 : 0);
  const book = () => { const mine = tabs.filter((tab) => tab.by !== 'q'); const hidden = behind === 'left' && mine.length > 0; if (mine.length) close(...mine); if (!mine.length || hidden) { if (out) open('talks', '', null, 'd'); else open('group', group, null, 'd'); } };
  return <div className={`play${plan.phone ? ' is-phone' : ''}${aside ? ' is-layers' : ''}${making ? ' is-making' : ''}`} data-ground={wears.ground} style={{ '--hue': wears.hue } as CSSProperties} role="group" aria-label={t('land.name', { garden: gathers ? line?.name ?? '' : words.net })}>
    <div ref={place} className="play-world" data-pane={left.main || left.call || beside.main || beside.call ? '' : undefined} />
    <button type="button" className="press play-leave" aria-label={t('land.leave')} title={t('land.leave')} onClick={leaveLand}><Sign name="fold" size={23} /></button>
    {!isLively() && <p className="play-old" role="status">{t('land.old')}</p>}
    {(gathers || out) && <button type="button" className="key play-book" style={{ '--x': 2, '--y': layersRow(plan.rows) + 3 } as CSSProperties} aria-label={news ? `${words.book}, ${t('chat.unread', { count: news })}` : words.book} title={words.book} aria-expanded={on} onClick={book}><span className="key-sign"><Duo name="book" on={on} size={plan.phone ? 24 : 26} />{news > 0 && !on && <svg className="ribbon" viewBox="0 0 16 34" aria-hidden="true"><path d="M0 0H16V34L8 26.6L0 34Z" /></svg>}</span></button>}
    {(left.main || left.call) && <div className={`play-pane is-left${left.call ? ' has-call' : ''}${behind === 'left' && (beside.main || beside.call) ? ' is-behind' : ''}`}>{left.main && paned(left.main)}{left.call && paned(left.call)}</div>}
    {(beside.main || beside.call) && <div ref={pane} className={`play-pane is-beside${beside.call ? ' has-call' : ''}${plan.phone ? ' is-low is-docked' : ''}${behind === 'beside' && (left.main || left.call) ? ' is-behind' : ''}`} data-about={about}>{beside.main && paned(beside.main)}{beside.call && paned(beside.call)}</div>}
  </div>;
}

/** Everybody's whole address by its beginning, looked up anew when somebody is not among them. */
const ids = (() => { const all = new WeakMap<ReadonlyMap<string, Member>, Map<string, string>>(); return (members: ReadonlyMap<string, Member>) => { const had = all.get(members); if (had) return had; const made = new Map([...members.keys()].map((id) => [shortOf(id), id])); all.set(members, made); return made; }; })();

/** Say where this user is on one of the two ways, and hear of the others there, also of those this device has no way to. What comes back ends it: then nobody is there any more who was heard of on this way alone. */
function speaks(lane: Lane, garden: string, own: World, me: string, ways: Partial<Record<Lane, Carry>>, heard: Map<string, number>, of: (id: string) => boolean, find: (short: string) => string | null): () => void {
  const here = new Set<string>(); const elsewhere = (id: string) => lane === 'garden' ? false : ways.garden !== undefined && heard.has(`garden ${id}`);
  const carry = new Carry(me, { hear: (id, state) => { if (!of(id)) return; here.add(id); heard.set(id, Date.now()); heard.set(`${lane} ${id}`, Date.now()); own.hear(id, state); }, left: (id) => { here.delete(id); heard.delete(`${lane} ${id}`); if (!elsewhere(id)) own.left(id); }, find, say: (body) => { sayNow(LAND, garden, body); } }); ways[lane] = carry;
  const outs = new Set<string>(); const lets = [hearNow(LAND, (body, from) => { if (from !== garden || body.length < 32) return; const id = hexOf(body.subarray(0, 32)); if (body.length > 32) { outs.delete(id); carry.came(id, body.subarray(32)); return; } /* They are in the game, and too far away for this user to be told where. */ if (!of(id)) return; if (here.has(id)) carry.gone(id); outs.add(id); own.out(id); }), hearNow(LEFT, (body, from) => { if (from === garden && body.length >= 32) { const id = hexOf(body.subarray(0, 32)); if (outs.delete(id)) own.left(id); carry.gone(id); } })];
  return () => { lets.forEach((let_) => let_()); carry.end(); delete ways[lane]; sayNow(LEFT, garden); for (const id of here) { heard.delete(`${lane} ${id}`); own.left(id); } for (const id of outs) own.left(id); };
}
