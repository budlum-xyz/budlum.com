/**
 * A stand-in for the Garden app, for the browser tests: the same paths, the
 * same frames and the same refusals, over a garden kept in memory. Three
 * people are in it, and what the page does changes it the way the app would.
 *
 * `POST /control` moves it from outside, which the app has no path for:
 * {"mode"} is ready, empty, slow, broken or gone; {"event"} is told to every
 * page that listens; {"reset"} starts over, with {"turkish"} in the words of
 * the design file's frames; {"asks"} has the phone ask its user first, and
 * {"says"} is what they answer, yes or no; {"crowd"} lets so many more in, and
 * {"extreme"} makes everything as long and as much as the app allows it to
 * be. `GET /asked` names the methods the
 * page called. garden/tests/shapes.mjs holds the answers against those
 * of the app itself, and runs without a package of its own.
 */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { qr } from '../../src/garden/qr.ts';

export const SECRET = 'gArdEn_tEst_sEcrEt_0123456789abcdefghijklmn'.slice(0, 43);
export const PORT = 47613;
const hex = (text) => createHash('sha256').update(text).digest('hex');
const at = Date.UTC(2026, 11, 23, 8, 30);
const minute = 60_000;

/** The garden of the design file (2273:1080), in place of a photograph. */
const picture = readFileSync(new URL('./picture.webp', import.meta.url));
const media = (name, more = {}) => ({ object: hex(name), type: 'image/webp', width: 1200, height: 900, name, bytes: picture.length, ...more });

/** The symbols something would travel as: as many as it takes, and no two alike, as those of something sealed are. */
const packed = (modules) => { const side = modules.length; const out = Buffer.alloc(1 + Math.ceil((side * side) / 8)); out[0] = side; modules.flat().forEach((dark, i) => { if (dark) out[1 + (i >> 3)] |= 128 >> (i & 7); }); return out; };
const symbol = (text) => packed(qr(text));
const FILM = 27; const sealed = (of, long = 4) => Array.from({ length: long }, (_, i) => hex(`${of} ${i}`)).join('');
const film = (of, from, total = FILM) => { const count = Buffer.alloc(8); count.writeBigUInt64BE(BigInt(total)); return Buffer.concat([count, ...Array.from({ length: Math.max(0, total - from) }, (_, i) => symbol(sealed(`${of} ${from + i}`)))]); };

const person = (name, about, you = false, more = {}) => ({ address: `0x${hex(name)}`, name, nick: null, about, avatar: null, you, here: true, way: you ? null : 'near', ...more });
export function garden() {
  const rosa = person('Rosa', 'Tomatoes, mostly', true); const milo = person('Milo', 'Night shifts and bread', false, { way: 'relay' }); const ines = person('Ines', 'I fix bicycles in the yard'); const theo = person('Theo', '', false, { here: false, way: null });
  const post = (id, author, title, text, ago, more = {}) => ({ id, object: hex(`post ${id}`), author, mine: author.you, at: at - ago * minute, title, text, media: [], lists: [], marks: { sum: 0, count: 0, mine: 0 }, words: 0, ...more });
  const word = (id, of, author, text, ago, to = null) => ({ id, of, author, mine: author.you, at: at - ago * minute, to, text });
  const chain = '0x4741a704d7446604'; const second = '0x4741b815e8557715'; const chat = `0x${hex('rosa and milo')}`; const other = `0x${hex('rosa and ines')}`;
  const message = (sender, seq, text, ago, more = {}) => ({ id: `${sender.address.slice(2)}-${seq}`, sender: sender.address, mine: sender.you, at: at - ago * minute, kind: 'text', text, type: '', bytes: 0, to: null, waiting: false, ...more });
  return {
    rosa, milo, ines, theo, crowd: [], chain, chat, other, name: 'Kiraz Street', open: true, serve: true,
    // A second garden, kept only: this phone is no validator of it until its user says so.
    second: { chain: second, name: 'The workshop', serve: false, open: true, posts: [post(2, milo, '', 'The saw is sharp again.', 700)] }, current: chain, number: 20, asks: false, asked: null,
    posts: [
      post(5, ines, '', 'Who has the long ladder? I need it on Sunday morning and will bring it back before noon.', 12, { marks: { sum: 5, count: 2, mine: 0 } }),
      post(3, milo, 'The path', 'Stones for the path arrived. Two hours of carrying, if four of us come.', 95, { media: [media('stones.webp')], marks: { sum: 11, count: 3, mine: 3 }, words: 3 }),
      post(1, rosa, 'The first tomatoes are ripe', 'Come and take some before Saturday, the basket is by the gate.', 260, { lists: [6], marks: { sum: 8, count: 2, mine: 0 }, words: 1 }),
    ],
    words: [word(7, 3, ines, 'I can come at nine, and I bring the cart.', 80), word(8, 3, rosa, 'Then two hours are enough.', 74, 7), word(9, 3, milo, 'Coffee is on me', 70, 7), word(10, 1, milo, 'May I have one?', 200)],
    lists: [{ id: 6, name: 'Path', posts: [1] }], blocked: new Set(),
    chats: [
      { session: other, with: [ines], unread: 1, muted_until: 0, marked: false, pinned: false, messages: [message(ines, 0, 'Found the ladder, never mind', 4)] },
      { session: chat, with: [milo], unread: 0, muted_until: 0, marked: false, pinned: true, messages: [message(rosa, 0, 'Are you coming tomorrow?', 61), message(milo, 0, 'Yes, at nine. Shall I bring the wheelbarrow?', 58), message(rosa, 1, 'Please. And the gloves.', 57, { to: `${milo.address.slice(2)}-0` }), message(milo, 1, 'Done. Ines is coming too.', 55)] },
    ],
    settings: { start_on_boot: true, testnet: true, quota_bytes: 536_870_912, wifi_only: false, theme: null, language: null },
    uploads: new Map(), objects: new Map([[hex('stones.webp'), ['image/webp', picture]]]),
  };
}

/** The same garden for whoever reads Turkish, as the frames of the design file show it. */
const TURKISH = {
  'Kiraz Street': 'Kiraz Soka\u011f\u0131', Rosa: 'Elif', Milo: 'Kerem', Ines: 'Defne', Theo: 'Umut', 'Tomatoes, mostly': 'Daha \u00e7ok domates', 'Night shifts and bread': 'Gece vardiyas\u0131 ve ekmek', 'I fix bicycles in the yard': 'Avluda bisiklet tamir ederim',
  'Who has the long ladder? I need it on Sunday morning and will bring it back before noon.': 'Uzun merdiven kimde? Pazar sabah\u0131 laz\u0131m, \u00f6\u011fleden \u00f6nce geri getiririm.',
  'The path': 'Bah\u00e7e yolu', 'Stones for the path arrived. Two hours of carrying, if four of us come.': 'Yolun ta\u015flar\u0131 geldi. D\u00f6rt ki\u015fi gelirsek iki saatte ta\u015f\u0131r\u0131z.',
  'The first tomatoes are ripe': '\u0130lk domatesler oldu', 'Come and take some before Saturday, the basket is by the gate.': 'Cumartesiden \u00f6nce gelip biraz al\u0131n, sepet kap\u0131n\u0131n yan\u0131nda.',
  'I can come at nine, and I bring the cart.': 'Dokuzda gelirim, el arabas\u0131n\u0131 da getiririm.', 'Then two hours are enough.': 'O zaman iki saat yeter.', 'Coffee is on me': 'Kahveler benden', 'May I have one?': 'Bir tane alabilir miyim?', Path: 'Bah\u00e7e yolu',
  'The workshop': 'At\u00f6lye', 'The saw is sharp again.': 'Testere yine keskin.',
  'Found the ladder, never mind': 'Merdiveni buldum, sa\u011f olun', 'Are you coming tomorrow?': 'Yar\u0131n geliyor musun?', 'Yes, at nine. Shall I bring the wheelbarrow?': 'Evet, dokuzda. El arabas\u0131n\u0131 getireyim mi?', 'Please. And the gloves.': 'Getir. Eldivenleri de.', 'Done. Ines is coming too.': 'Tamam. Defne de geliyor.',
};
function inTurkish(value, seen = new Set()) {
  if (typeof value === 'string') return TURKISH[value] ?? value;
  if (!value || typeof value !== 'object' || value instanceof Map || value instanceof Set || Buffer.isBuffer(value) || seen.has(value)) return value;
  seen.add(value); for (const key of Object.keys(value)) value[key] = inTurkish(value[key], seen);
  return value;
}

/** Everything as long and as much as the app allows it to be, without a place to break a line at. */
function extreme(g) {
  const long = (letters, start = 'W') => (start + 'Mg\u0131\u011f\u0130W'.repeat(Math.ceil(letters / 6))).slice(0, letters); g.name = long(48); g.rosa.about = long(280, 'A'); g.rosa.name = long(48, 'R'); g.milo.name = long(48, 'M'); g.ines.name = 'I';
  const [ladder, path_] = g.posts; ladder.text = long(5000, 'L'); path_.title = long(120, 'P'); path_.marks = { sum: 4_000_000, count: 1_000_000, mine: 4 }; path_.words = 123_456; g.lists[0].name = long(48, 'S'); g.words[0].text = long(4000, 'V');
  for (const chat of g.chats) { chat.unread = 12_345; chat.messages.push({ ...chat.messages[0], id: `${chat.messages[0].id}9`, mine: false, sender: chat.with[0].address, text: long(4000, 'T') }, { ...chat.messages[0], id: `${chat.messages[0].id}8`, mine: true, sender: g.rosa.address, text: '\ud83c\udf3c' }); }
  g.balance = 9_007_199_254_740_991; g.lists.push(...Array.from({ length: 40 }, (_, i) => ({ id: 600 + i, name: `${i}`, posts: [] })));
}

const bare = ({ address, name, nick, about, avatar }) => ({ address, name, nick, about, avatar });
const refuse = (code, message = code) => { throw Object.assign(new Error(message), { code }); };

/** What only the user may do, while the test has the phone ask: one yes is good for one call, as garden/ffi/src/yes.rs has it. */
const GUARDED = ['wallet.words', 'wallet.restore', 'wallet.send', 'testnet.exit'];
function confirmed(g, method, params) {
  if (!g.asks || !GUARDED.includes(method)) return;
  const same = g.asked?.what === JSON.stringify([method, params]); const said = same ? g.asked.said : null;
  if (said) g.asked = null; else if (!same) g.asked = { what: JSON.stringify([method, params]), said: null };
  if (said === 'no') refuse('auth_refused'); if (said !== 'yes') refuse('auth_required');
}

/** What the app answers to `method`. `tell` sends an event to the pages. */
export function answer(g, method, params, tell = () => {}) {
  confirmed(g, method, params);
  const everybody = [g.rosa, g.milo, g.ines, g.theo, ...g.crowd]; const away = g.current === g.second.chain; const of = (chain) => (chain === g.second.chain ? [g.rosa, g.milo] : everybody.slice(0, g.alone ? 1 : everybody.length)); const people = () => of(g.current); const posts = () => (away ? g.second.posts : g.posts); const here = () => people().filter((who) => who.here).length;
  const member = (who) => ({ ...who, blocked: g.blocked.has(who.address) });
  const find = (address) => people().find((who) => who.address === address) ?? refuse('no_member');
  const page = (posts) => ({ posts: posts.map((post) => ({ ...post, author: bare(post.author) })), more: false, unread: 0 });
  const summary = (chat) => { const last = chat.messages.at(-1); return { session: chat.session, with: chat.with, last: last ? { at: last.at, kind: last.kind, text: last.text, mine: last.mine } : null, unread: chat.unread, waiting: 0, muted_until: chat.muted_until, marked: chat.marked, pinned: chat.pinned }; };
  const testnet = () => ({ state: g.settings.testnet ? 'validator' : 'off', retry_at: null, serve: g.settings.testnet, chain_id: '0x4741d2f0a1b2c3d4', height: 128, members: 3, here: 2, month: '2026-12' });
  const talk = (session) => g.chats.find((chat) => chat.session === session) ?? refuse('no_chat');
  const say = (chat, more) => { chat.messages.push({ id: `${g.rosa.address.slice(2)}-${chat.messages.length + 100}`, sender: g.rosa.address, mine: true, at: at + chat.messages.length * minute, kind: 'text', text: '', type: '', bytes: 0, to: null, waiting: false, ...more }); tell({ type: 'chat', session: chat.session }); return {}; };
  switch (method) {
    case 'status': return {
      version: '1.2.0', address: g.rosa.address, testnet: testnet(), settings: { ...g.settings }, wide: { around: 42, relays: 2, reachable: false }, current: g.open ? g.current : null,
      gardens: [...(g.open ? [{ chain_id: g.chain, name: g.name, serve: g.serve, news: g.chats.filter((chat) => chat.unread && !g.muted).length }] : []), ...(g.open && g.second.open ? [{ chain_id: g.second.chain, name: g.second.name, serve: g.second.serve, news: 0 }] : [])].map((one) => { const who = of(one.chain_id); const runs = one.serve || one.chain_id === g.current; return { ...one, runs, state: runs ? 'open' : null, members: who.length, here: runs ? who.filter((each) => each.here).length : null, people: who.slice(0, 24).map(({ address, here }) => ({ address, here: runs && here })) }; }),
      garden: g.open ? { state: 'open', height: 34, here: here() - 1, members: people().length, join_refused: null, me: bare(g.rosa) } : null, paused: null, trouble: null,
    };
    case 'feed': return { ...page(posts().filter((post) => !g.blocked.has(post.author.address))), pending: [] };
    case 'search': { const q = String(params.q ?? '').toLowerCase(); const of = { video: (post) => post.media.some((one) => one.type.startsWith('video/')), picture: (post) => post.media.some((one) => one.type.startsWith('image/')), words: (post) => post.media.length === 0 }[params.kind] ?? (() => true); return { q, ...page(g.posts.filter((post) => of(post) && `${post.title} ${post.text}`.toLowerCase().includes(q))), members: q ? people().filter((who) => `${who.name} ${who.nick}`.toLowerCase().includes(q)).map(member) : [] }; }
    case 'nick': find(params.address).nick = params.name || null; tell({ type: 'members' }); return { address: params.address, nick: params.name };
    case 'mark': { const post = g.posts.find((one) => one.id === params.post) ?? refuse('no_post'); const before = post.marks.mine; post.marks = { sum: post.marks.sum - before + params.step, count: post.marks.count - Number(before > 0) + Number(params.step > 0), mine: params.step }; tell({ type: 'marks', post: post.id }); return {}; }
    case 'words': return { words: g.words.filter((word) => word.of === params.post).map(({ of: _, ...word }) => ({ ...word, author: bare(word.author) })) };
    case 'word': { const post = g.posts.find((one) => one.id === params.post) ?? refuse('no_post'); g.words.push({ id: g.number += 1, of: post.id, author: g.rosa, mine: true, at, to: params.to ?? null, text: params.text }); post.words += 1; tell({ type: 'words', post: post.id }); tell({ type: 'posts' }); return {}; }
    case 'profile': { const who = find(params.address ?? g.rosa.address); return { member: { ...member(who), member: true, growing: false }, ...page(g.posts.filter((post) => post.author.address === who.address)) }; }
    case 'members': return { members: people().map(member) };
    case 'post': g.posts.unshift({ id: g.number += 1, object: hex(`post ${g.number}`), author: g.rosa, mine: true, at, title: params.title ?? '', text: params.text ?? '', marks: { sum: 0, count: 0, mine: 0 }, words: 0, media: (params.media ?? []).map((one) => { const [type, bytes] = g.uploads.get(one.upload) ?? refuse('bad_request'); const object = hex(one.upload); g.objects.set(object, [one.type || type, bytes]); return { object, type: one.type, width: one.width, height: one.height, name: one.name ?? '', bytes: bytes.length }; }), lists: [] }); tell({ type: 'posts' }); return {};
    case 'post.holders': return { have: here(), of: people().length };
    case 'post.remove': {
      const post = g.posts.find((one) => one.id === params.id); const word = g.words.find((one) => one.id === params.id); if (word) { const under = g.posts.find((one) => one.id === word.of); if (under) under.words -= 1; }
      g.posts = g.posts.filter((one) => one.id !== params.id); g.words = g.words.filter((one) => one.id !== params.id); g.lists = g.lists.filter((one) => one.id !== params.id);
      for (const one of post?.media ?? []) { g.objects.delete(one.object); tell({ type: 'gone', object: one.object }); } tell({ type: 'posts' }); tell({ type: 'lists' }); return {}; }
    case 'lists': return { lists: g.lists.map((list) => ({ id: list.id, name: list.name, count: list.posts.length, posts: list.posts, cover: null })), growing: [] };
    case 'list': { const list = g.lists.find((one) => one.id === params.id) ?? refuse('no_list'); return page(g.posts.filter((post) => list.posts.includes(post.id))); }
    case 'list.create': g.lists.push({ id: g.number += 1, name: params.name, posts: [] }); tell({ type: 'lists' }); return {};
    case 'list.add': case 'list.remove': { const list = g.lists.find((one) => one.id === params.list) ?? refuse('no_list'); const post = g.posts.find((one) => one.id === params.post) ?? refuse('no_post'); const add = method === 'list.add'; list.posts = add ? [...list.posts, post.id] : list.posts.filter((id) => id !== post.id); post.lists = add ? [...post.lists, list.id] : post.lists.filter((id) => id !== list.id); tell({ type: 'lists' }); tell({ type: 'posts' }); return {}; }
    case 'block': g.blocked.add(params.address); return {};
    case 'unblock': g.blocked.delete(params.address); return {};
    case 'profile.set': g.rosa.name = params.name; g.rosa.about = params.about; tell({ type: 'members' }); return {};
    case 'chats': return { chats: g.chats.map(summary) };
    case 'chat.open': { const key = `0x${hex(params.with.join(' '))}`; let chat = g.chats.find((one) => one.with.map((who) => who.address).join(' ') === params.with.join(' ')); if (!chat) { chat = { session: key, with: params.with.map(find), unread: 0, muted_until: 0, marked: false, pinned: false, messages: [] }; g.chats.unshift(chat); tell({ type: 'chats' }); } return { session: chat.session }; }
    case 'chat.messages': { const chat = talk(params.session); if (chat.unread || chat.marked) { chat.unread = 0; chat.marked = false; tell({ type: 'chats' }); } return { session: chat.session, with: chat.with, messages: chat.messages }; }
    case 'chat.send': return say(talk(params.session), { text: params.text, to: params.to ?? null });
    case 'chat.unsay': { const chat = talk(params.session); if (!chat.messages.some((one) => one.id === params.id && one.mine)) refuse('not_yours'); chat.messages = chat.messages.filter((one) => one.id !== params.id); tell({ type: 'chat', session: chat.session }); return {}; }
    case 'chat.attach': { const [, bytes] = g.uploads.get(params.upload) ?? refuse('bad_request'); const chat = talk(params.session); say(chat, { kind: params.kind, text: params.name ?? '', type: params.type, bytes: bytes.length, to: params.to ?? null }); g.objects.set(`${chat.session}/${chat.messages.at(-1).id}`, [params.type, bytes]); return {}; }
    case 'chat.prefs': { const chat = talk(params.session); if (params.unread !== undefined) chat.marked = params.unread; if (params.muted_until !== undefined) chat.muted_until = params.muted_until; if (params.pinned !== undefined) chat.pinned = params.pinned; tell({ type: 'chats' }); return { session: chat.session, muted_until: chat.muted_until, unread: chat.marked, pinned: chat.pinned }; }
    case 'chat.delete': g.chats = g.chats.filter((chat) => chat.session !== params.session); tell({ type: 'chats' }); return {};
    case 'garden.found': g.open = true; g.alone = true; g.name = params.name; g.current = g.chain; g.second.open = false; g.posts = []; g.chats = []; g.lists = []; g.words = []; tell({ type: 'status' }); return { chain_id: g.chain, name: g.name };
    case 'garden.join': if (params.invite === NOBODYS) refuse('code_unknown'); g.open = true; g.alone = false; g.current = g.chain; tell({ type: 'status' }); return { chain_id: g.chain, name: g.name, joining: true };
    case 'garden.open': g.current = params.chain_id === g.second.chain ? g.second.chain : g.chain; tell({ type: 'status' }); tell({ type: 'posts' }); return { current: g.current };
    case 'garden.serve': { if (params.chain_id === g.second.chain) g.second.serve = params.serve; else g.serve = params.serve; tell({ type: 'status' }); return { chain_id: params.chain_id, serve: params.serve }; }
    case 'chat.where': talk(params.session); return { chain_id: g.chain };
    case 'garden.leave': if ((params.chain_id ?? g.current) === g.second.chain) { g.second.open = false; g.current = g.chain; } else g.open = false; tell({ type: 'status' }); return {};
    case 'garden.invite': return { invite: INVITE, code: CODE, expires_at: Math.floor(at / 1000) + 7 * 86_400, uses: 8 };
    case 'confirm.stop': g.asked = null; return {};
    case 'settings.set': Object.assign(g.settings, params); return answer(g, 'settings', {});
    case 'settings': return { ...g.settings };
    case 'data': return { quota_bytes: g.settings.quota_bytes, used_bytes: 2_735_625 };
    case 'data.quota': g.settings.quota_bytes = params.bytes; return { quota_bytes: params.bytes };
    case 'node': return { height: 34, here: here() - 1, members: people().length, records: 7, blocks: [34, 33, 32].map((number, i) => ({ number, at: at - (12 + i) * minute, hash: `0x${hex(`block ${number}`)}`, producer: bare(people()[i % people().length]), transactions: 1 })) };
    case 'wallet': return { address: g.rosa.address, balance: g.settings.testnet ? g.balance ?? 1_000_000_000 : null };
    case 'wallet.send': return { hash: `0x${hex('sent')}` };
    case 'wallet.words': return { words: Array.from({ length: 24 }, (_, i) => `word${i + 1}`), checked: true };
    case 'testnet': return testnet();
    case 'testnet.set': g.settings.testnet = params.serve; tell({ type: 'testnet' }); return { serve: params.serve };
    case 'testnet.exit': g.settings.testnet = false; tell({ type: 'testnet' }); return { serve: false };
    // A call with a mirror: what this phone sends is what it hears and sees.
    case 'call.start': g.call = { session: `0x${hex(`call ${g.number += 1}`)}`, frames: [{ from: g.milo.address, word: 'here' }] }; return { session: g.call.session };
    case 'call.say': g.call ??= { session: params.session, frames: [] }; return {};
    case 'call.push': { const scene = symbol(sealed(params.media, 2)).toString('base64url'); g.call?.frames.push({ from: g.milo.address, media: params.media, scene }); return { scene }; }
    case 'call.next': return { frames: g.call?.frames.splice(0, 32) ?? [] };
    case 'call.end': g.call = null; return {};
    default: return refuse('unknown_method', method);
  }
}

/** The twelve letters an invite can be said in, and twelve that nobody gave. */
export const CODE = '7KQF-3MZX-9TPA'; export const NOBODYS = 'ZZZZ-ZZZZ-ZZZZ';
/** The link form of an invite as far as the page reads it (garden/ffi/src/link.rs). */
export const INVITE = (() => { const name = Buffer.from('Kiraz Street'); return Buffer.concat([Buffer.from([1, 0]), Buffer.alloc(8, 7), Buffer.from([0x80, 0x01]), Buffer.from([name.length]), name, Buffer.alloc(150, 9)]).toString('base64url'); })();

async function serve() {
  const { WebSocketServer } = await import('ws');
  let g = garden(); let mode = 'ready'; let asked = []; const pages = new Set();
  const tell = (event) => { for (const page of pages) page.send(JSON.stringify(event)); };
  const allowed = (origin) => origin === 'http://127.0.0.1:8787' || origin === 'http://localhost:8787';
  const read = (request) => new Promise((resolve) => { const parts = []; request.on('data', (part) => parts.push(part)); request.on('end', () => resolve(Buffer.concat(parts))); });
  const server = createServer(async (request, response) => {
    const origin = request.headers.origin ?? ''; const { pathname: path } = new URL(request.url, 'http://127.0.0.1');
    const send = (status, body, type = 'application/json') => { response.writeHead(status, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Private-Network': 'true', Vary: 'Origin', 'Content-Type': type, 'Cache-Control': 'no-store' }); response.end(Buffer.isBuffer(body) ? body : body === undefined ? undefined : JSON.stringify(body)); };
    const body = await read(request);
    if (path === '/asked') { send(200, asked); return; }
    if (path === '/session') { send(200, { chat: g.chat, milo: g.milo.address, rosa: g.rosa.address }); return; }
    if (path === '/control') {
      const next = JSON.parse(body.toString() || '{}');
      if (next.reset) { g = next.turkish ? inTurkish(garden()) : garden(); mode = 'ready'; asked = []; for (const page of pages) page.close(); }
      if (next.mode) mode = next.mode;
      if (next.closed) g.open = false;
      if (next.version) g.version = next.version;
      if (next.crowd) { g.crowd = Array.from({ length: next.crowd }, (_, i) => person(`Somebody ${i + 1}`, '', false, i % 3 ? {} : { here: false, way: null })); tell({ type: 'members' }); tell({ type: 'status' }); }
      if (next.extreme) extreme(g);
      if (next.asks !== undefined) g.asks = next.asks;
      if (next.says && g.asked) { g.asked.said = next.says; tell({ type: 'answered' }); }
      if (next.message) { const chat = g.chats.find((one) => one.session === g.chat); chat.messages.push({ id: `${g.milo.address.slice(2)}-${chat.messages.length + 50}`, sender: g.milo.address, mine: false, at, kind: 'text', text: next.message, type: '', bytes: 0, to: null, waiting: false }); chat.unread += 1; tell({ type: 'chat', session: g.chat }); tell({ type: 'chats' }); }
      if (next.away) { g[next.away].here = false; tell({ type: 'members' }); }
      if (next.event) tell(next.event);
      send(200, {}); return;
    }
    if (mode === 'gone') { request.socket.destroy(); return; }
    if (!allowed(origin) || request.headers.host !== `127.0.0.1:${PORT}`) { response.writeHead(403).end(); return; }
    if (request.method === 'OPTIONS') { send(204); return; }
    if (path === '/v1/hello') { send(200, { app: 'budlum-garden', version: g.version ?? '1.2.0' }); return; }
    if (request.headers.authorization !== `Bearer ${SECRET}`) { send(401, {}); return; }
    if (path.startsWith('/v1/object/')) { const found = g.objects.get(path.slice(11)); if (found) send(200, found[1], found[0]); else send(404, { error: { code: 'away', message: 'its holders are away' } }); return; }
    if (path.startsWith('/v1/chat/')) { const found = g.objects.get(decodeURIComponent(path.slice(9))); if (found) send(200, found[1], found[0]); else send(404, { error: { code: 'gone', message: 'no such message' } }); return; }
    if (path.startsWith('/v1/film/')) { const [of, which] = path.slice(9).split('/'); const [message, from] = which.includes(':') ? which.split(':') : [null, which]; const text = message && g.chats.flatMap((chat) => chat.messages).find((one) => one.id === decodeURIComponent(message))?.kind === 'text'; send(200, film(message ?? of, Number(from), text ? 1 : FILM), 'application/octet-stream'); return; }
    if (path === '/v1/upload') { const upload = hex(`upload ${g.uploads.size}`).slice(0, 32); g.uploads.set(upload, ['application/octet-stream', body]); send(200, { result: { upload, bytes: body.length } }); return; }
    if (path !== '/v1/call' || request.method !== 'POST') { send(404, {}); return; }
    const { method, params = {} } = JSON.parse(body.toString()); asked.push(method);
    if (mode === 'slow' && method !== 'status') return;
    if (mode === 'broken' && method !== 'status') { send(422, { error: { code: 'slow', message: 'a test' } }); return; }
    if (mode === 'empty' && method !== 'status') { const none = { feed: { posts: [], more: false, unread: 0, pending: [] }, chats: { chats: [] }, lists: { lists: [], growing: [] }, words: { words: [] }, profile: { ...answer(g, 'profile', params), posts: [] } }; if (none[method]) { send(200, { result: none[method] }); return; } }
    try { send(200, { result: answer(g, method, params, tell) }); } catch (error) { send(422, { error: { code: error.code ?? 'error', message: error.message } }); }
  });
  const sockets = new WebSocketServer({ server, path: '/v1/events', verifyClient: ({ origin }) => allowed(origin) && mode !== 'gone' });
  sockets.on('connection', (socket) => { socket.once('message', (data) => { if (JSON.parse(String(data)).secret !== SECRET) { socket.close(4001); return; } pages.add(socket); }); socket.on('close', () => pages.delete(socket)); });
  server.listen(PORT, '127.0.0.1', () => console.log('listening'));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await serve();
