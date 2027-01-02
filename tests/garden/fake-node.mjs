/**
 * A stand-in for the Garden app, for the browser tests: the same paths, the
 * same frames and the same refusals, over a phone kept in memory. It is in
 * two groups with a few people in them, and what the page does changes them
 * the way the app would.
 *
 * `POST /control` moves it from outside, which the app has no path for:
 * {"mode"} is ready, empty, slow, broken or gone; {"event"} is told to every
 * page that listens; {"reset"} starts over, with {"turkish"} in the words of
 * the design file's frames; {"asks"} has the phone ask its user first, and
 * {"says"} is what they answer, yes or no; {"crowd"} lets so many more in, and
 * {"extreme"} makes everything as long and as much as the app allows it to
 * be. {"older"} lets so many posts have been shared before all others, the
 * oldest twenty of them and more in a list; {"cut"} loses every page and lets
 * Milo say so much that no page is told of; and {"gives": "up"} has whoever
 * rings not wait any longer. {"walks"} has somebody near on the land come by,
 * {"wears"} says what one of the group looks like, and {"testnet"} whether the
 * phone carries the testnet. {"sends"} has somebody out on the land send a
 * picture, a voice and a film. `GET /asked` names the
 * methods the page called, `GET /taken` what it took out of chats, `GET /stood` on which lots of the land its user said
 * they were, and `GET /made` which characters they made. garden/tests/shapes.mjs
 * holds the answers against those of the app itself, and runs without a
 * package of its own.
 */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { write as stateOf } from '../../src/soon/state.ts';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { qr } from '../../src/garden/qr.ts';

export const SECRET = 'gArdEn_tEst_sEcrEt_0123456789abcdefghijklmn'.slice(0, 43);
export const PORT = 47613;
/** The version of the app this stands in for: the one in the tree, so that what lies on the site is never newer. */
const VERSION = /^gardenVersion=(\S+)/m.exec(readFileSync(new URL('../../garden/android/gradle.properties', import.meta.url), 'utf8'))[1];
/** When all of it is: half past nine in the morning where the design file was drawn. */
export const NOW = Date.UTC(2026, 11, 23, 6, 30);
const hex = (text) => createHash('sha256').update(text).digest('hex');
const minute = 60_000;

/** Two of his own pictures: the stones of the first page, and a bed of flowers. */
const stones = readFileSync(new URL('./stones.webp', import.meta.url)); const bed = readFileSync(new URL('./bed.webp', import.meta.url)); const plan = Buffer.alloc(2_202_010, '%PDF-1.7 a plan ');

/** The symbols something would travel as: as many as it takes, and no two alike, as those of something sealed are. */
const packed = (modules) => { const side = modules.length; const out = Buffer.alloc(1 + Math.ceil((side * side) / 8)); out[0] = side; modules.flat().forEach((dark, i) => { if (dark) out[1 + (i >> 3)] |= 128 >> (i & 7); }); return out; };
const symbol = (text) => packed(qr(text));
const FILM = 27; const sealed = (of, long = 4) => Array.from({ length: long }, (_, i) => hex(`${of} ${i}`)).join('');
const film = (of, from, total = FILM) => { const count = Buffer.alloc(8); count.writeBigUInt64BE(BigInt(total)); return Buffer.concat([count, ...Array.from({ length: Math.max(0, total - from) }, (_, i) => symbol(sealed(`${of} ${from + i}`)))]); };

/** Whoever is in the design file is the same flower here as there. */
const FLOWER = { Rosa: 1, Milo: 47, Ines: 11, Theo: 10, Lena: 3 };
const person = (name, about, you = false, more = {}) => ({ address: `0x${hex(name in FLOWER ? `${name} ${FLOWER[name]}` : name)}`, name, nick: null, about, avatar: null, you, here: true, way: you ? null : 'near', ...more });
/** A second of somebody's voice, as good as silent. */
const SPOKEN = (() => { const long = 8000; const head = Buffer.alloc(44); head.write('RIFF', 0); head.writeUInt32LE(36 + long, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(8000, 24); head.writeUInt32LE(8000, 28); head.writeUInt16LE(1, 32); head.writeUInt16LE(8, 34); head.write('data', 36); head.writeUInt32LE(long, 40); return Buffer.concat([head, Buffer.from(Array.from({ length: long }, (_, i) => 128 + Math.round(Math.sin(i / 6) * 9)))]); })();
const FIRST = '0x474112a6af0fcbff'; const SECOND = '0x4741e281d7c25bfa'; /** The chain of the testnet, and the land its wallets share. */ export const LAND = '0x4741d2f0a1b2c3d4';
export function garden() {
  const rosa = person('Rosa', 'Tomatoes, mostly', true); const milo = person('Milo', 'Night shifts and bread', false, { way: 'relay' }); const ines = person('Ines', 'I fix bicycles in the yard'); const theo = person('Theo', ''); const lena = person('Lena', 'Pictures of everything');
  const media = (name, bytes, type = 'image/webp', width = 1200, height = 498) => ({ object: hex(name), type, width, height, name, bytes: bytes.length });
  const post = (id, author, text, ago, more = {}) => ({ id, object: hex(`post ${id}`), author, mine: author.you, at: NOW - ago * minute, title: '', text, media: [], lists: [], marks: { sum: 0, count: 0, mine: 0, given: false }, words: 0, ...more });
  const word = (id, of, author, text, ago, to = null) => ({ id, of, author, mine: author.you, at: NOW - ago * minute, to, text });
  const message = (sender, seq, text, ago, more = {}) => ({ id: `${sender.address.slice(2)}-${seq}`, sender: sender.address, mine: sender.you, at: NOW - ago * minute, kind: 'text', text, type: '', bytes: 0, empty: false, object: null, away: false, to: null, waiting: false, ...more });
  const chat = `0x${hex('rosa and milo')}`; const other = `0x${hex('rosa and lena')}`; const all = `0x${hex('all of the street')}`; const both = `0x${hex('all of the workshop')}`;
  const street = {
    chain: FIRST, name: 'Kiraz Street', serve: true, open: true, state: 'open', people: [rosa, milo, ines, theo], height: 48_216, muted_until: 0, unread: 0,
    posts: [
      post(3, ines, 'The stones for the path are here. Two hours of carrying, if four of us come.', 28, { media: [{ ...media('stones.webp', stones), kept: true }], marks: { sum: 7, count: 2, mine: 4, given: true }, words: 3 }),
      post(1, rosa, 'The first tomatoes are ripe. The basket is by the door, come and take some.', 1460, { lists: [6], marks: { sum: 11, count: 3, mine: 0, given: false }, words: 1 }),
    ],
    words: [word(7, 3, milo, 'I am in.', 24), word(8, 3, rosa, 'I have the cart, I bring it.', 21), word(9, 3, theo, 'I bring the tea.', 18), word(10, 1, milo, 'May I have one?', 1400)],
    lists: [{ id: 6, name: 'Garden jobs', posts: [1] }],
    talk: { session: all, messages: [message(theo, 0, 'Who has the long ladder? I need it on Sunday morning.', 41), message(rosa, 0, 'I have it. I bring it tonight.', 33), message(theo, 1, 'Found the ladder, thank you', 6)] },
    chats: [{ session: chat, with: [milo], unread: 0, muted_until: 0, marked: false, pinned: false, messages: [message(milo, 0, 'Are you coming tomorrow?', 32), message(rosa, 1, 'Yes, at nine. Shall I bring the wheelbarrow?', 29), message(milo, 1, 'Please. And the gloves.', 27), message(rosa, 2, 'Fine. Ines is coming too.', 24), message(milo, 2, 'Good, that makes four of us.', 21), message(milo, 3, 'They piled the stones at the start of the path, we begin there.', 18)] }],
  };
  const workshop = {
    chain: SECOND, name: 'The workshop', serve: true, open: true, state: 'open', people: [rosa, theo, lena, milo], height: 1204, muted_until: 0, unread: 1,
    posts: [post(2, theo, 'The plan of the path is done. The stones are laid by it.', 50, { media: [{ ...media('Plan of the path.pdf', plan, 'application/pdf', 0, 0), kept: true }], marks: { sum: 5, count: 2, mine: 2, given: true }, words: 1 })],
    words: [word(11, 2, lena, 'Looks right to me.', 44)], lists: [{ id: 12, name: 'Plans', posts: [2] }, { id: 13, name: 'Recipes', posts: [] }],
    talk: { session: both, messages: [message(lena, 0, 'The saw is sharp again.', 700), message(theo, 5, 'Plan of the path.pdf', 50, { kind: 'file', type: 'application/pdf', bytes: plan.length })] },
    chats: [{ session: other, with: [lena], unread: 0, muted_until: 0, marked: false, pinned: false, messages: [message(lena, 1, 'The pictures came out lovely', 1100)] }],
  };
  /* Who stands where on the land: some of the group, and three nobody here knows. */
  const deniz = person('Deniz', ''); const quiet = person('', '', false, { name: null, here: false, way: null }); quiet.address = `0x${hex('nobody has named me')}`; const pinar = person('P\u0131nar', '', false, { here: false, way: null }); const made = { v: 1, name: 'P\u0131nar' };
  const land = { chain: LAND, name: 'Budlum', serve: true, open: true, state: 'open', people: [rosa, deniz, pinar, quiet], height: 40_216, muted_until: 0, unread: 0, posts: [], words: [], lists: [], talk: { session: `0x${hex('nobody talks to all of them')}`, messages: [] }, chats: [],
    lots: [[rosa, 44, 20, 'v', null, 0, 1], [milo, 46, 20, 'v', null, 1, 0], [theo, 60, -8, 'v', null, null, 0], [deniz, 45, 20, 'v', 'Deniz', 2, 1], [pinar, 44, 22, 'd', 'P\u0131nar', hex('made by pinar').slice(0, 16), 1], [quiet, 42, 20, 'p', null, null, 0]].map(([who, x, y, role, name, look, own]) => [who.address.slice(2), x, y, role, name, look, own]), looks: { [hex('made by pinar').slice(0, 16)]: made } };
  return {
    land, made: [], worn: null, stood: [], deniz, rosa, milo, ines, theo, lena, chain: FIRST, second: SECOND, chat, all, gardens: [street, workshop], current: FIRST, number: 20, asks: false, asked: null, blocked: new Set(), balance: 1_000_000_000,
    settings: { start_on_boot: true, testnet: true, quota_bytes: 536_870_912, wifi_only: false, theme: null, language: null }, uploads: new Map(),
    objects: new Map([[hex('stones.webp'), ['image/webp', stones]], [hex('Plan of the path.pdf'), ['application/pdf', plan]], [`${both}/${theo.address.slice(2)}-5`, ['application/pdf', plan]]]),
  };
}

/** The same phone for whoever reads Turkish, as the frames of the design file show it. */
const TURKISH = {
  'Kiraz Street': 'Kiraz Soka\u011f\u0131', 'The workshop': 'At\u00f6lye', Rosa: 'Elif', Milo: 'Kerem', Ines: 'Defne', Theo: 'Umut', Lena: 'Leyla', 'Tomatoes, mostly': 'Daha \u00e7ok domates', 'Night shifts and bread': 'Gece vardiyas\u0131 ve ekmek', 'I fix bicycles in the yard': 'Avluda bisiklet tamir ederim', 'Pictures of everything': 'Her \u015feyin foto\u011fraf\u0131',
  'The stones for the path are here. Two hours of carrying, if four of us come.': 'Yolun ta\u015flar\u0131 geldi. D\u00f6rt ki\u015fi gelirsek iki saatte ta\u015f\u0131r\u0131z.', 'The first tomatoes are ripe. The basket is by the door, come and take some.': '\u0130lk domatesler oldu. Sepet kap\u0131n\u0131n yan\u0131nda, gelip al\u0131n.', 'The plan of the path is done. The stones are laid by it.': 'Yol plan\u0131 bitti. Ta\u015flar buna g\u00f6re dizilecek.', 'Plan of the path.pdf': 'Yol plan\u0131.pdf',
  'I am in.': 'Ben var\u0131m.', 'I have the cart, I bring it.': 'El arabas\u0131 bende, getiririm.', 'I bring the tea.': '\u00c7ay\u0131 ben getiririm.', 'May I have one?': 'Bir tane alabilir miyim?', 'Looks right to me.': 'Bence tamam.', 'Garden jobs': 'Bah\u00e7e i\u015fleri', Plans: 'At\u00f6lye planlar\u0131', Recipes: 'Tarifler',
  'Who has the long ladder? I need it on Sunday morning.': 'Uzun merdiven kimde? Pazar sabah\u0131 laz\u0131m.', 'I have it. I bring it tonight.': 'Bende. Ak\u015fama b\u0131rak\u0131r\u0131m.', 'Found the ladder, thank you': 'Merdiveni buldum, sa\u011f olun', 'The saw is sharp again.': 'Testere yine keskin.', 'The pictures came out lovely': 'Foto\u011fraflar \u00e7ok g\u00fczel olmu\u015f',
  'Are you coming tomorrow?': 'Yar\u0131n geliyor musun?', 'Yes, at nine. Shall I bring the wheelbarrow?': 'Evet, dokuzda. El arabas\u0131n\u0131 getireyim mi?', 'Please. And the gloves.': 'Getir. Eldivenleri de.', 'Fine. Ines is coming too.': 'Tamam. Defne de geliyor.', 'Good, that makes four of us.': 'G\u00fczel, d\u00f6rt ki\u015fi oluyoruz.', 'They piled the stones at the start of the path, we begin there.': 'Ta\u015flar\u0131 yolun ba\u015f\u0131na y\u0131\u011fd\u0131lar, oradan ba\u015flar\u0131z.',
};
function inTurkish(value, seen = new Set()) {
  if (typeof value === 'string') return TURKISH[value] ?? value;
  if (!value || typeof value !== 'object' || value instanceof Map || value instanceof Set || Buffer.isBuffer(value) || seen.has(value)) return value;
  seen.add(value); for (const key of Object.keys(value)) value[key] = inTurkish(value[key], seen);
  return value;
}

/** Everything as long and as much as the app allows it to be, without a place to break a line at. */
function extreme(g) {
  const long = (letters, start = 'W') => (start + 'Mg\u0131\u011f\u0130W'.repeat(Math.ceil(letters / 6))).slice(0, letters); const [street, workshop] = g.gardens; street.name = long(48); g.rosa.about = long(280, 'A'); g.rosa.name = long(48, 'R'); g.milo.name = long(48, 'M'); g.ines.name = 'I';
  const [stones_, tomatoes] = street.posts; tomatoes.text = long(5000, 'L'); stones_.title = long(120, 'P'); stones_.marks = { sum: 4_000_000, count: 1_000_000, mine: 4, given: true }; stones_.words = 123_456; street.lists[0].name = long(48, 'S'); street.words[0].text = long(4000, 'V');
  for (const chat of [...street.chats, ...workshop.chats]) { chat.unread = 12_345; chat.messages.push({ ...chat.messages[0], id: `${chat.messages[0].id}9`, mine: false, sender: chat.with[0].address, text: long(4000, 'T') }, { ...chat.messages[0], id: `${chat.messages[0].id}8`, mine: true, sender: g.rosa.address, text: '\ud83c\udf3c' }); }
  street.unread = 12_345; g.balance = 9_007_199_254_740_991; street.lists.push(...Array.from({ length: 40 }, (_, i) => ({ id: 600 + i, name: `${i}`, posts: [] })));
}

const bare = ({ address, name, nick, about, avatar }) => ({ address, name, nick, about, avatar });
/** Somebody one speaks with: also whether their phone is there. */
const party = (who) => ({ ...bare(who), you: who.you, here: who.here, way: who.way });
const refuse = (code, message = code) => { throw Object.assign(new Error(message), { code }); };

/** What only the user may do, while the test has the phone ask: one yes is good for one call, as garden/ffi/src/yes.rs has it. */
const GUARDED = ['wallet.words', 'wallet.restore', 'wallet.send', 'testnet.exit'];
function confirmed(g, method, params) {
  if (!g.asks || !GUARDED.includes(method)) return;
  const same = g.asked?.what === JSON.stringify([method, params]); const said = same ? g.asked.said : null;
  if (said) g.asked = null; else if (!same) g.asked = { what: JSON.stringify([method, params]), said: null };
  if (said === 'no') refuse('auth_refused'); if (said !== 'yes') refuse('auth_required');
}

/** A garden's node runs while this phone validates it, or while the page has it open. */
const runs = (g, one) => one.serve || one.chain === g.current;
/** What the app answers to `method`. `tell` sends an event to the pages. */
export function answer(g, method, params, tell = () => {}) {
  confirmed(g, method, params);
  /* An app from before knows nothing of the land, and one that does not carry the testnet neither. */ const out = () => (g.settings.testnet && !/^1\.[0-4]\./.test(g.version ?? VERSION) ? g.land : null);
  const phone = () => g.gardens.filter((one) => one.open); const garden_ = (id) => [...phone(), ...(out() ? [g.land] : [])].find((one) => one.chain === id) ?? refuse('no_garden');
  /** The garden a call is about: the one it names, or the one that is open. It has to run. */
  const at = () => { const one = garden_(params.garden ?? g.current); return runs(g, one) && one.state === 'open' ? one : refuse('no_garden'); };
  const here = (one) => one.people.filter((who) => who.here).length; const say = (what, one) => tell({ ...what, garden: one.chain }); const known = () => [...new Map(phone().flatMap((one) => one.people.map((who) => [who.address, who]))).values()];
  const member = (who) => ({ ...who, blocked: g.blocked.has(who.address) }); /* The how manieth they came to the garden; out on the land nobody has such a number. */ const seated = (one) => (who) => ({ ...member(who), ...(one !== g.land && { seat: one.people.indexOf(who) }) }); const find = (one, address) => one.people.find((who) => who.address === address) ?? refuse('no_member');
  /** As many at once as the app gives, and those after any of them. */
  const page = (all) => { const from = params.after === undefined ? 0 : (all.findIndex((post) => post.id === params.after) + 1 || all.length); return { posts: all.slice(from, from + 30).map((post) => ({ ...post, author: bare(post.author) })), more: all.length > from + 30, unread: 0 }; };
  const last = (messages) => { const one = messages.at(-1); return one ? { at: one.at, kind: one.kind, text: one.text, mine: one.mine } : null; };
  const summary = (chat) => ({ session: chat.session, with: chat.with.map(party), last: last(chat.messages), unread: chat.unread, waiting: 0, muted_until: chat.muted_until, marked: chat.marked, pinned: chat.pinned });
  const testnet = () => ({ state: g.settings.testnet ? 'validator' : 'off', retry_at: null, serve: g.settings.testnet, chain_id: '0x4741d2f0a1b2c3d4', height: 40_216, members: 4, here: 4, month: '2026-12' });
  const chatOf = (one, session) => one.chats.find((chat) => chat.session === session) ?? refuse('no_chat');
  /** Where something is said: a chat of two, or the talk of the whole garden. */
  const placeOf = (one, session) => (one.talk.session === session ? one.talk : chatOf(one, session)); const told = (one, session) => say({ type: one.talk.session === session ? 'talk' : 'chat', session }, one);
  const speak = (one, session, more) => { const place = placeOf(one, session); const other = one.talk === place ? null : place.with[0]; place.messages.push({ id: `${g.rosa.address.slice(2)}-${place.messages.length + 100}`, sender: g.rosa.address, mine: true, at: NOW + place.messages.length * 1000, kind: 'text', text: '', type: '', bytes: 0, empty: false, object: null, away: false, to: null, waiting: g.waits || (other ? !other.here : place === one.talk && one.people.some((who) => !who.here)), ...more }); told(one, session); return {}; };
  switch (method) {
    case 'status': { const now = phone().find((one) => one.chain === g.current); return {
      version: g.version ?? VERSION, address: g.rosa.address, testnet: testnet(), settings: { ...g.settings }, wide: { around: 42, relays: 2, reachable: false }, current: now?.chain ?? null,
      gardens: phone().map((one) => { const on = runs(g, one); const spoken = one.talk.messages.at(-1); return { chain_id: one.chain, name: one.name, serve: one.serve, runs: on, state: on ? one.state : null, members: one.people.length, here: on ? here(one) : null, people: one.people.slice(0, 24).map((who) => ({ address: who.address, here: on && who.here })), news: one.chats.filter((chat) => chat.unread && !chat.muted_until).length, said: spoken ? { ...last(one.talk.messages), from: spoken.mine ? null : bare(one.people.find((who) => who.address === spoken.sender) ?? g.theo) } : null, unread: one.unread, muted_until: one.muted_until, posts: one.posts.length }; }),
      garden: now ? { state: now.state, height: 34, here: here(now) - 1, members: now.people.length, join_refused: null, me: bare(g.rosa) } : null, paused: g.paused ?? null, trouble: null, ...(out() && { land: { chain_id: LAND, month: '2026-12', read: g.land.height, news: g.land.chats.filter((chat) => chat.unread && !chat.muted_until).length } }),
    }; }
    case 'feed': return { ...page(at().posts.filter((post) => !g.blocked.has(post.author.address))), pending: [] };
    case 'search': {
      const one = at(); const q = String(params.q ?? '').toLowerCase(); const of = { video: (post) => post.media.some((each) => each.type.startsWith('video/')), picture: (post) => post.media.some((each) => each.type.startsWith('image/')), words: (post) => post.media.length === 0 }[params.kind] ?? (() => true); const has = (...texts) => q !== '' && texts.join(' ').toLowerCase().includes(q);
      const messages = [...one.talk.messages.map((message) => ({ session: one.talk.session, group: true, with: [], message: { ...message, place: message.id, session: one.talk.session } })), ...one.chats.flatMap((chat) => chat.messages.map((message) => ({ session: chat.session, group: false, with: chat.with.map(party), message: { ...message, place: `${chat.session}/${message.id}`, session: chat.session } })))].filter(({ message }) => has(message.text));
      return { q, ...page(one.posts.filter((post) => of(post) && (!q || has(post.title, post.text, ...post.media.map((each) => each.name))))), members: q ? one.people.filter((who) => has(who.name, who.nick ?? '')).map(seated(one)) : [], messages };
    }
    case 'nick': { const who = known().find((each) => each.address === params.address) ?? refuse('no_member'); who.nick = params.name || null; tell({ type: 'members' }); return { address: params.address, nick: params.name }; }
    case 'mark': { const one = at(); const post = one.posts.find((each) => each.id === params.post) ?? refuse('no_post'); const before = post.marks; const given = params.step > 0 || params.given === true; post.marks = { sum: before.sum - before.mine + params.step, count: before.count - Number(before.given) + Number(given), mine: params.step, given }; say({ type: 'marks', post: post.id }, one); return {}; }
    case 'words': return { words: at().words.filter((word) => word.of === params.post).map(({ of: _, ...word }) => ({ ...word, author: bare(word.author) })), post: page(at().posts.filter((post) => post.id === params.post)).posts[0] ?? null };
    case 'word': { const one = at(); const post = one.posts.find((each) => each.id === params.post) ?? refuse('no_post'); one.words.push({ id: g.number += 1, of: post.id, author: g.rosa, mine: true, at: NOW, to: params.to ?? null, text: params.text }); post.words += 1; say({ type: 'words', post: post.id }, one); say({ type: 'posts' }, one); return {}; }
    case 'profile': { const one = at(); const who = find(one, params.address ?? g.rosa.address); return { member: { ...member(who), member: true, growing: false }, ...page(one.posts.filter((post) => post.author.address === who.address)) }; }
    case 'members': { const one = at(); return { members: one.people.map(seated(one)) }; }
    case 'post': { const one = at(); one.posts.unshift({ id: g.number += 1, object: hex(`post ${g.number}`), author: g.rosa, mine: true, at: NOW, title: params.title ?? '', text: params.text ?? '', marks: { sum: 0, count: 0, mine: 0, given: false }, words: 0, media: (params.media ?? []).map((each) => { const [type, bytes] = g.uploads.get(each.upload) ?? refuse('bad_request'); const object = hex(each.upload); g.objects.set(object, [each.type || type, bytes]); return { object, type: each.type, width: each.width, height: each.height, name: each.name ?? '', bytes: bytes.length }; }), lists: [] }); say({ type: 'posts' }, one); return {}; }
    case 'post.holders': return { have: here(at()), of: at().people.length };
    case 'post.remove': {
      const one = at(); const post = one.posts.find((each) => each.id === params.id); const word = one.words.find((each) => each.id === params.id); if (word) { const under = one.posts.find((each) => each.id === word.of); if (under) under.words -= 1; }
      for (const kind of ['posts', 'words', 'lists']) one[kind] = one[kind].filter((each) => each.id !== params.id); for (const each of post?.media ?? []) { g.objects.delete(each.object); say({ type: 'gone', object: each.object }, one); } for (const type of ['posts', 'words', 'lists']) say({ type }, one); return {}; }
    case 'lists': return { lists: at().lists.map((list) => ({ id: list.id, name: list.name, count: list.posts.length, posts: list.posts, cover: at().posts.find((post) => list.posts.includes(post.id) && post.media[0]?.type.startsWith('image/'))?.media[0] ?? null })), growing: [] };
    case 'list': { const one = at(); const list = one.lists.find((each) => each.id === params.id) ?? refuse('no_list'); return page(one.posts.filter((post) => list.posts.includes(post.id))); }
    case 'list.create': { const one = at(); one.lists.push({ id: g.number += 1, name: params.name, posts: [] }); say({ type: 'lists' }, one); return {}; }
    case 'list.add': case 'list.remove': { const one = at(); const list = one.lists.find((each) => each.id === params.list) ?? refuse('no_list'); const post = one.posts.find((each) => each.id === params.post) ?? refuse('no_post'); const add = method === 'list.add'; list.posts = add ? [...list.posts, post.id] : list.posts.filter((id) => id !== post.id); post.lists = add ? [...post.lists, list.id] : post.lists.filter((id) => id !== list.id); say({ type: 'lists' }, one); say({ type: 'posts' }, one); return {}; }
    case 'block': g.blocked.add(params.address); return {};
    case 'unblock': g.blocked.delete(params.address); return {};
    case 'profile.set': g.rosa.name = params.name; g.rosa.about = params.about; if (params.media?.length) { const [type, bytes] = g.uploads.get(params.media[0].upload) ?? refuse('bad_request'); const object = hex(params.media[0].upload); g.objects.set(object, [params.media[0].type || type, bytes]); g.rosa.avatar = { object, type: params.media[0].type, width: params.media[0].width, height: params.media[0].height, bytes: bytes.length }; } tell({ type: 'members' }); return {};
    case 'chats': return { chats: at().chats.filter((chat) => !chat.with.some((who) => g.blocked.has(who.address))).map(summary) };
    case 'chat.open': { const one = at(); let chat = one.chats.find((each) => each.with.map((who) => who.address).join(' ') === params.with.join(' ')); if (!chat) { chat = { session: `0x${hex(params.with.join(' '))}`, with: params.with.map((address) => find(one, address)), unread: 0, muted_until: 0, marked: false, pinned: false, messages: [] }; one.chats.unshift(chat); say({ type: 'chats' }, one); } return { session: chat.session }; }
    case 'chat.messages': { const one = at(); const chat = chatOf(one, params.session); if (chat.unread || chat.marked) { chat.unread = 0; chat.marked = false; say({ type: 'chats' }, one); } return { session: chat.session, with: chat.with.map(party), messages: chat.messages.map((message) => ({ ...message, place: `${chat.session}/${message.id}`, session: chat.session })) }; }
    case 'talk': { const one = at(); if (one.unread) { one.unread = 0; say({ type: 'chats' }, one); } return { with: one.people.filter((who) => !who.you).map(party), messages: one.talk.messages.map((message) => ({ ...message, place: message.id, session: one.talk.session })), muted_until: one.muted_until }; }
    case 'talk.prefs': { const one = garden_(params.garden ?? g.current); if (params.muted_until !== undefined) one.muted_until = params.muted_until; say({ type: 'chats' }, one); return { muted_until: one.muted_until }; }
    case 'chat.send': return speak(at(), params.group ? at().talk.session : params.session, { text: params.text, to: params.to ?? null });
    case 'chat.unsay': { const one = at(); const place = placeOf(one, params.session); if (!place.messages.some((each) => each.id === params.id && each.mine)) refuse('not_yours'); place.messages = place.messages.filter((each) => each.id !== params.id); told(one, params.session); return {}; }
    case 'chat.attach': { const one = at(); const session = params.group ? one.talk.session : params.session; const [, bytes] = g.uploads.get(params.upload) ?? refuse('bad_request'); speak(one, session, { kind: params.kind, text: params.name ?? '', type: params.type, bytes: bytes.length, empty: params.kind === 'file' && !bytes.length, to: params.to ?? null }); g.objects.set(`${session}/${placeOf(one, session).messages.at(-1).id}`, [params.type, bytes]); return {}; }
    case 'chat.prefs': { const one = at(); const chat = chatOf(one, params.session); if (params.unread !== undefined) chat.marked = params.unread; if (params.muted_until !== undefined) chat.muted_until = params.muted_until; if (params.pinned !== undefined) chat.pinned = params.pinned; say({ type: 'chats' }, one); return { session: chat.session, muted_until: chat.muted_until, unread: chat.marked, pinned: chat.pinned }; }
    case 'chat.delete': { const one = at(); one.chats = one.chats.filter((chat) => chat.session !== params.session); say({ type: 'chats' }, one); return { session: params.session }; }
    case 'chat.where': {
      if (g.ringing?.session === params.session) return { chain_id: g.chain, group: false, ring: g.ringing };
      const group = phone().find((each) => each.chain === params.session); const one = group ?? phone().find((each) => each.chats.some((chat) => chat.session === params.session)); return { chain_id: one?.chain ?? null, group: group !== undefined, ring: null };
    }
    case 'garden.found': { const chain = `0x4741${hex(params.name).slice(0, 12)}`; g.gardens.push({ chain, name: params.name, serve: true, open: true, state: 'open', people: [g.rosa], height: 1, muted_until: 0, unread: 0, posts: [], words: [], lists: [], talk: { session: `0x${hex(`all of ${params.name}`)}`, messages: [] }, chats: [] }); g.current = chain; tell({ type: 'status' }); return { chain_id: chain, name: params.name }; }
    case 'garden.join': { if (params.invite === NOBODYS) refuse('code_unknown'); const one = g.gardens[0]; one.open = true; g.current = one.chain; tell({ type: 'status' }); return { chain_id: one.chain, name: one.name, joining: true }; }
    case 'garden.open': g.current = garden_(params.chain_id).chain; tell({ type: 'status' }); return { current: g.current };
    case 'garden.serve': garden_(params.chain_id).serve = params.serve; tell({ type: 'status' }); return { chain_id: params.chain_id, serve: params.serve };
    case 'garden.leave': { const one = garden_(params.chain_id ?? g.current); one.open = false; if (g.current === one.chain) g.current = phone()[0]?.chain ?? null; tell({ type: 'status' }); return { left: one.chain }; }
    case 'garden.invite': at(); return { invite: INVITE, code: CODE, expires_at: Math.floor(NOW / 1000) + 7 * 86_400, uses: 8 };
    case 'confirm.stop': g.asked = null; return {};
    case 'settings.set': Object.assign(g.settings, params); return answer(g, 'settings', {});
    case 'settings': return { ...g.settings };
    case 'data': return { quota_bytes: g.settings.quota_bytes, used_bytes: 2_735_625 };
    case 'data.quota': g.settings.quota_bytes = params.bytes; return { quota_bytes: params.bytes };
    case 'scan': {
      const what = String(params.what ?? '').replace(/^0x/, ''); const { height } = testnet(); const block = (number) => ({ is: 'block', number, hash: `0x${hex(`open block ${number}`)}`, before: `0x${hex(`open block ${number - 1}`)}`, producer: `0x${hex(`somebody ${number % 7}`)}`, at: NOW - 4000 - (height - number) * 6000, transactions: [{ hash: `0x${hex(`payment ${number}`)}`, from: g.rosa.address, to: `0x${hex('somebody 2')}`, amount: 25_000_000, kind: 'Transfer' }] });
      if (/^\d{1,12}$/.test(what)) return { found: Number(what) <= height ? block(Number(what)) : null };
      if (what === hex('payment 5')) return { found: { is: 'transaction', ...block(5).transactions[0] } };
      return { found: /^[0-9a-f]{64}$/.test(what) ? { is: 'account', address: `0x${what}`, balance: 1_000_000_000 } : null };
    }
    case 'node': { if (params.garden === 'budlum') { const { height } = testnet(); return { height, here: 0, members: 0, records: 0, blocks: Array.from({ length: 32 }, (_, i) => ({ number: height - i, at: NOW - 4000 - i * 6000, hash: `0x${hex(`open block ${height - i}`)}`, producer: { address: i % 5 === 2 ? g.rosa.address : `0x${hex(`somebody ${i % 7}`)}`, name: null, nick: null }, transactions: 0 })) }; } const one = at(); return { height: one.height, here: here(one) - 1, members: one.people.length, records: 7, blocks: Array.from({ length: 32 }, (_, i) => ({ number: one.height - i, at: NOW - 4000 - i * 12_000, hash: `0x${hex(`block ${one.height - i}`)}`, producer: bare(one.people[Number.parseInt(hex(`maker ${one.height - i}`).slice(0, 6), 16) % one.people.length]), transactions: 1 })) }; }
    case 'wallet': return { address: g.rosa.address, balance: g.settings.testnet ? g.balance : null };
    case 'wallet.send': g.balance -= params.amount; return { hash: `0x${hex('sent')}` };
    case 'wallet.words': return { words: Array.from({ length: 24 }, (_, i) => `word${i + 1}`), checked: true };
    case 'wallet.restore': if (!Array.isArray(params.words) || params.words.length !== 24 || params.words.includes('wrong')) refuse('bad_words'); return { restored: true };
    case 'testnet': return testnet();
    case 'testnet.set': g.settings.testnet = params.serve; tell({ type: 'testnet' }); return { serve: params.serve };
    case 'testnet.exit': g.settings.testnet = false; tell({ type: 'testnet' }); return { serve: false };
    case 'land.lots': { const one = out() ?? refuse('testnet_off'); const [[left, low], [right, high]] = [params.from, params.to]; return { lots: one.lots.filter(([, x, y]) => x >= left && x <= right && y >= low && y <= high).map((lot) => (g.blocked.has(`0x${lot[0]}`) ? [...lot.slice(0, 4), null, null, lot[6], true] : lot)), height: one.height }; }
    case 'land.find': { const one = out() ?? refuse('testnet_off'); const asked = params.short ? [String(params.short)] : (params.addresses ?? [params.address ?? '']).map((who) => String(who).replace(/^0x/, '').toLowerCase()); const lots = asked.map((named) => one.lots.find(([address]) => address.startsWith(named))).filter(Boolean); return { lot: lots[0] ?? null, lots }; }
    case 'land.pass': { const one = out() ?? refuse('testnet_off'); const lots = params.places.map(({ whose, at: [x, y], when, proof }) => { if (!/^[0-9a-f]{64}$/.test(whose) || !Number.isSafeInteger(when) || Buffer.from(proof, 'base64').length !== 7380) refuse('bad_request'); if (one.lots.some((lot) => lot[1] === x && lot[2] === y && lot[0] !== whose)) refuse('land_taken'); const lot = [whose, x, y, 'p', null, null, 1]; one.lots.push(lot); return lot; }); say({ type: 'lots' }, one); return { lots }; }
    case 'land.take': { const one = out() ?? refuse('testnet_off'); const [x, y] = params.at; if (x >= -32 && x <= 31 && y >= -18 && y <= 17) refuse('land_ours'); if (one.lots.some((lot) => lot[1] === x && lot[2] === y)) refuse('land_taken'); const lot = one.lots[0]; [lot[1], lot[2], lot[6]] = [x, y, 1]; say({ type: 'lots' }, one); return { lot }; }
    case 'land.looks': { const one = out() ?? refuse('testnet_off'); return { looks: Object.fromEntries((params.names ?? []).filter((name) => one.looks[name]).map((name) => [name, one.looks[name]])) }; }
    case 'made': if (/^1\.[0-4]\./.test(g.version ?? VERSION)) refuse('unknown_method', method); return { made: g.made, worn: g.worn, at: [44, 20], own: true };
    case 'made.keep': { const name = hex(JSON.stringify(params.look)).slice(0, 16); const at_ = g.made.findIndex(([had]) => had === params.before); if (at_ < 0) g.made.push([name, params.look]); else g.made[at_] = [name, params.look]; if (g.worn === params.before && params.before) g.worn = name; g.land.looks[name] = params.look; return { name }; }
    case 'made.wear': { const { worn } = params; if (typeof worn === 'number' ? worn < 0 || worn > 3 : !g.made.some(([name]) => name === worn)) refuse('bad_request', 'worn'); g.worn = worn; const lot = g.land.lots[0]; lot[5] = worn; lot[4] = g.made.find(([name]) => name === worn)?.[1].name ?? null; say({ type: 'lots' }, g.land); return {}; }
    case 'made.of': return { looks: Object.fromEntries((params.addresses ?? []).flatMap((address) => { const lot = g.land.lots.find(([who]) => `0x${who}` === address); const look = g.seen?.[address] ?? lot?.[5]; return look === null || look === undefined ? [] : [[address, [look, typeof look === 'number' ? look : g.land.looks[look]]]]; })) };
    // A call with a mirror: what this phone sends is what it hears and sees.
    case 'land.who': return { people: [...(g.playing ?? [])] };
    case 'call.start': g.call = { session: `0x${hex(`call ${g.number += 1}`)}`, from: params.with[0], frames: params.with.map((from) => ({ from, word: 'here' })) }; return { session: g.call.session };
    case 'call.say': g.call ??= { session: params.session, from: g.milo.address, frames: [] }; return {};
    case 'call.push': { const scene = symbol(sealed(params.media, 2)).toString('base64url'); g.call?.frames.push({ from: g.call.from, media: params.media, scene }); return { scene }; }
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
  const allowed = (origin) => /^http:\/\/(?:127\.0\.0\.1|localhost):(?:8787|5199)$/.test(origin);
  const read = (request) => new Promise((resolve) => { const parts = []; request.on('data', (part) => parts.push(part)); request.on('end', () => resolve(Buffer.concat(parts))); });
  /** Somebody says something: to everybody of the first garden, or to this user alone. */
  const said = (text, group) => { const one = g.gardens[0]; const place = group ? one.talk : one.chats.find((chat) => chat.session === g.chat); const who = group ? g.theo : g.milo; place.messages.push({ id: `${who.address.slice(2)}-${place.messages.length + 50}`, sender: who.address, mine: false, at: NOW + place.messages.length * 1000, kind: 'text', text, type: '', bytes: 0, empty: false, to: null, waiting: false }); if (group) one.unread += 1; else place.unread += 1; tell({ type: group ? 'talk' : 'chat', session: place.session, garden: one.chain }); tell({ type: 'chats', garden: one.chain }); };
  const server = createServer(async (request, response) => {
    const origin = request.headers.origin ?? ''; const { pathname: path } = new URL(request.url, 'http://127.0.0.1');
    const send = (status, body, type = 'application/json') => { response.writeHead(status, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Private-Network': 'true', Vary: 'Origin', 'Content-Type': type, 'Cache-Control': 'no-store' }); response.end(Buffer.isBuffer(body) ? body : body === undefined ? undefined : JSON.stringify(body)); };
    const body = await read(request);
    if (path === '/asked') { send(200, asked); return; } if (path === '/taken') { send(200, g.taken ?? []); return; } if (path === '/stood') { send(200, g.stood); return; } if (path === '/made') { send(200, { made: g.made, worn: g.worn }); return; } if (path === '/listening') { send(200, pages.size); return; }
    if (path === '/uploads') { send(200, [...g.uploads.values()].map(([, bytes]) => bytes.toString('base64'))); return; }
    if (path === '/session') { send(200, { chain: g.chain, second: g.second, chat: g.chat, all: g.all, milo: g.milo.address, rosa: g.rosa.address, theo: g.theo.address, ines: g.ines.address, lena: g.lena.address, deniz: g.deniz.address }); return; }
    if (path === '/control') {
      const next = JSON.parse(body.toString() || '{}');
      if (next.reset) { g = next.turkish ? inTurkish(garden()) : garden(); mode = 'ready'; asked = []; walkers = []; strolls = null; writing = null; calling = null; looks = false; for (const page of pages) page.close(); }
      if (next.mode) mode = next.mode; if (next.walks !== undefined) { strolls = next.walks && { x: next.walks[0], y: next.walks[1] }; if (!strolls) now(2, bytes(LAND), bytes(g.deniz.address)); }
      if (next.wears) { const [who, look] = next.wears; g.seen = { ...g.seen, [g[who].address]: look }; now(9, bytes(g.chain), bytes(g[who].address), Buffer.alloc(8), Buffer.from(JSON.stringify(look))); }
      if (next.closed) { for (const one of g.gardens) one.open = false; g.current = null; }
      if (next.testnet !== undefined) { g.settings.testnet = next.testnet; tell({ type: 'testnet' }); tell({ type: 'status' }); }
      if (next.version) g.version = next.version; if (next.lets) g.lets = next.lets;
      if (next.crowd) { const more = Array.from({ length: next.crowd }, (_, i) => person(`Somebody ${i + 1}`, '', false, i % 3 ? {} : { here: false, way: null })); g.gardens[0].people.push(...more); tell({ type: 'members' }); tell({ type: 'status' }); }
      if (next.extreme) extreme(g);
      if (next.older) { const [one] = g.gardens; const all = Array.from({ length: next.older }, (_, i) => ({ id: 1000 - i, object: hex(`post ${1000 - i}`), author: g.theo, mine: false, at: NOW - (2000 + i) * minute, title: '', text: `Older ${i + 1}`, media: [], lists: [6], marks: { sum: 0, count: 0, mine: 0, given: false }, words: 0 })); one.posts.push(...all); one.lists[0].posts.push(...all.map((post) => post.id)); tell({ type: 'posts', garden: one.chain }); }
      if (next.cut) { for (const page of pages) page.close(); pages.clear(); said(next.cut, false); }
      if (next.gives === 'up') { g.call = { session: `0x${hex('a call of milo')}`, from: g.milo.address, frames: [{ from: g.milo.address, word: 'bye' }] }; g.ringing = null; }
      if (next.waits !== undefined) g.waits = next.waits;
      /* It does what it is asked and does not come to say so, as while it still tries somebody who is away. */ if (next.keeps !== undefined) g.keeps = next.keeps;
      if (next.pictures) { const one = g.gardens[0]; for (let i = 0; i < next.pictures; i++) one.talk.messages.push({ id: `${g.ines.address.slice(2)}-${200 + i}`, sender: g.ines.address, mine: false, at: NOW + i, kind: 'image', text: `far ${i}.webp`, type: 'image/webp', bytes: bed.length, empty: false, object: null, away: true, to: null, waiting: false }); tell({ type: 'talk', session: one.talk.session, garden: one.chain }); }
      if (next.asks !== undefined) g.asks = next.asks;
      if (next.says && g.asked) { g.asked.said = next.says; tell({ type: 'answered' }); }
      if (next.message) said(next.message, false);
      if (next.talk) said(next.talk, true);
      if (next.away) { g[next.away].here = false; tell({ type: 'members' }); }
      if (next.state) { g.gardens[0].state = next.state; tell({ type: 'status' }); }
      if (next.paused !== undefined) { g.paused = next.paused; tell({ type: 'status' }); }
      if (next.ring) { g.ringing = { type: 'ring', session: `0x${hex('a call of milo')}`, from: g.milo.address, with: [g.milo.address, g.rosa.address], video: next.ring === 'video', at: NOW }; if (next.ring !== 'before') tell({ ...g.ringing, garden: g.chain }); }
      if (next.picture) { const one = g.gardens[0]; const [, { talk }] = [0, one]; talk.messages.push({ id: `${g.ines.address.slice(2)}-90`, sender: g.ines.address, mine: false, at: NOW, kind: 'image', text: 'bed.webp', type: 'image/webp', bytes: bed.length, empty: false, object: null, away: false, to: null, waiting: false }); g.objects.set(`${talk.session}/${g.ines.address.slice(2)}-90`, ['image/webp', bed]); tell({ type: 'talk', session: talk.session, garden: one.chain }); }
      /* Deniz, whom nobody in the gardens knows, sends a picture, something they said and a film: all of it stays with them until it is asked for. */ if (next.sends) { const { deniz } = g; const session = `0x${hex(deniz.address)}`; const all = [['image', 'bed.webp', 'image/webp', bed], ['voice', '', 'audio/wav', SPOKEN], ['image', 'walk.webm', 'video/webm', bed]].map(([kind, text, type, body], i) => { const id = `${deniz.address.slice(2)}-${i}`; g.objects.set(`${session}/${id}`, [type, body]); return { id, sender: deniz.address, mine: false, at: NOW + i, kind, text, type, bytes: body.length, empty: false, object: hex(`far ${i}`), away: true, to: null, waiting: false }; }); g.land.chats = [{ session, with: [deniz], unread: 3, muted_until: 0, marked: false, pinned: false, messages: all }]; tell({ type: 'chat', session, garden: LAND }); tell({ type: 'chats', garden: LAND }); }
      if (next.play !== undefined) plays(next.play);
      /* Somebody writes: to everybody, or to this user, as their page says it to all of the group. */ if (next.writes !== undefined) { const session = next.writes?.session; writing = next.writes ? { who: next.writes.who, place: session ? createHash('sha256').update(`writes ${g.chain} ${session.replace(/^0x/, '')}`).digest().subarray(0, 8) : Buffer.alloc(8, 1) } : null; }
      /* Somebody is in the call of the group; and something stands in the talk that this app cannot open. */ if (next.calls !== undefined) calling = next.calls;
      if (next.nothing) { const [one] = g.gardens; one.talk.messages.push({ id: `${g.ines.address.slice(2)}-96`, sender: g.ines.address, mine: false, at: NOW, kind: 'file', text: 'nothing.txt', type: 'text/plain', bytes: 0, empty: true, object: null, away: false, to: null, waiting: false }); tell({ type: 'talk', session: one.talk.session, garden: one.chain }); }
      if (next.later) { const [one] = g.gardens; one.talk.messages.push({ id: `${g.ines.address.slice(2)}-95`, sender: g.ines.address, mine: false, at: NOW, kind: 'later', text: '', type: '', bytes: 0, empty: false, object: null, away: false, to: null, waiting: false }); tell({ type: 'talk', session: one.talk.session, garden: one.chain }); }
      if (next.life) { const one = walkers.find(({ who }) => who === next.life.who); if (one) one.life = next.life.petals; }
      if (next.gives) { const one = walkers.find(({ who }) => who === next.gives.from); if (one) one.gifts = [...(one.gifts ?? []), { n: (one.gifts?.length ?? 0) + 1, to: g.rosa.address, coins: next.gives.coins }]; }
      if (next.event) tell(next.event);
      send(200, {}); return;
    }
    if (mode === 'gone') { request.socket.destroy(); return; }
    if (!allowed(origin) || request.headers.host !== `127.0.0.1:${PORT}`) { response.writeHead(403).end(); return; }
    if (request.method === 'OPTIONS') { send(204); return; }
    if (path === '/v1/hello') { send(200, { app: 'budlum-garden', version: g.version ?? VERSION }); return; }
    // A page that asked for the app comes for its secret: it is let in once it is told so here, and one from before knows no such question.
    if (path === '/v1/come') { if (g.lets === 'old') { send(404, {}); return; } const key = /^Page ([A-Za-z0-9_-]{43})$/.exec(request.headers.authorization ?? '')?.[1]; if (!key || !g.lets) { send(204); return; } g.lets = null; send(200, { secret: SECRET }); return; }
    // A film's element shows its pass and no secret.
    const [bare, pass] = request.url.split('?pass='); if (pass) { const found = g.objects.get(decodeURIComponent(bare.replace(/^\/v1\/(?:object|chat)\//, ''))); if (pass !== hex(`pass ${bare}`)) send(401, {}); else if (found) send(200, found[1], found[0]); else send(404, {}); return; }
    if (request.headers.authorization !== `Bearer ${SECRET}`) { send(401, {}); return; }
    if (path.startsWith('/v1/object/')) { const found = g.objects.get(path.slice(11)); if (found) send(200, found[1], found[0]); else send(404, { error: { code: 'away', message: 'its holders are away' } }); return; }
    if (path.startsWith('/v1/chat/') && g.keeps === 'pictures') return;
    if (path.startsWith('/v1/chat/')) { (g.taken ??= []).push(decodeURIComponent(path.slice(9))); const found = g.objects.get(decodeURIComponent(path.slice(9))); if (found) send(200, found[1], found[0]); else send(404, { error: { code: 'gone', message: 'no such message' } }); return; }
    if (path.startsWith('/v1/film/')) { const [of, which] = path.slice(9).split('/'); const [message, from] = which.includes(':') ? which.split(':') : [null, which]; const text = message && g.gardens.flatMap((one) => [one.talk, ...one.chats]).flatMap((place) => place.messages).find((one) => one.id === decodeURIComponent(message))?.kind === 'text'; send(200, film(message ?? of, Number(from), text ? 1 : FILM), 'application/octet-stream'); return; }
    if (path === '/v1/pass') { send(200, { result: { pass: hex(`pass ${JSON.parse(body.toString()).path}`) } }); return; }
    if (path === '/v1/upload') { const upload = hex(`upload ${g.uploads.size}`).slice(0, 32); g.uploads.set(upload, ['application/octet-stream', body]); send(200, { result: { upload, bytes: body.length } }); return; }
    if (path !== '/v1/call' || request.method !== 'POST') { send(404, {}); return; }
    const { method, params = {} } = JSON.parse(body.toString()); asked.push(method);
    if (mode === 'slow' && method !== 'status') return;
    if (mode === 'broken' && method !== 'status') { send(422, { error: { code: 'slow', message: 'a test' } }); return; }
    if (mode === 'empty' && method !== 'status') { const none = { feed: { posts: [], more: false, unread: 0, pending: [] }, chats: { chats: [] }, lists: { lists: [], growing: [] }, words: { words: [] }, talk: { session: null, with: [], messages: [], muted_until: 0 } }; if (none[method]) { send(200, { result: none[method] }); return; } }
    try { const result = answer(g, method, params, tell); if (g.keeps !== method) send(200, { result }); } catch (error) { send(422, { error: { code: error.code ?? 'error', message: error.message } }); }
  });
  /** The way for what is worth something only now: whoever is called says back what they hear, and some of the group walk about in the game. */
  const lively = new Set(); let walkers = []; let writing = null; let calling = null; let looks = false; const bytes = (hex_) => Buffer.from(hex_.replace(/^0x/, ''), 'hex'); const now = (kind, chain, ...parts) => { for (const page of lively) page.send(Buffer.concat([Buffer.from([kind]), chain, ...parts])); };
  let strolls = null; const steps = setInterval(() => { const chain = bytes(g.chain); if (strolls) { const [i, j] = [-strolls.x, strolls.y + 1]; now(1, bytes(LAND), bytes(g.deniz.address), Buffer.from(stateOf({ who: 2, air: false, held: false, x: 30, y: 0, z: 30, yaw: 2, speed: 0, leaps: 0, deeds: 0, act: null, gifts: [], clock: (Date.now() / 1000) % 86_400, duel: { life: 40, round: 0, carries: 0, tries: 0, blows: [], stuck: [], raised: [] }, site: { of: null, i, j } }))); } const t = performance.now() / 1000; for (const one of walkers) { const [x, z, yaw, speed] = one.at(t); now(1, chain, bytes(g[one.who].address), Buffer.from(stateOf({ who: one.as, air: false, held: false, x, y: 0, z, yaw, speed, leaps: 0, deeds: one.deeds ?? 0, act: null, gifts: one.gifts ?? [], ...(one.life !== undefined ? { duel: { life: one.life, round: 0, carries: 0, tries: 0, blows: [], stuck: [], raised: [] } } : {}) }))); } if (writing) now(1, chain, bytes(g[writing.who].address), Buffer.from([2]), writing.place); if (calling) now(1, chain, bytes(g[calling].address), Buffer.from([3, 1])); }, 100); steps.unref();
  function plays(which) {
    const all = { theo: { who: 'theo', as: 1, at: () => [40, 12, -1.2, 0] }, ines: { who: 'ines', as: 2, at: (t) => { const a = t * 0.4; return [Math.sin(a) * 92, Math.cos(a) * 92, a + Math.PI / 2, 36.8]; } }, milo: { who: 'milo', as: 3, at: () => [-420, 380, 2, 0] } };
    const before = walkers; walkers = which.map((who) => all[who]); for (const one of before) if (!walkers.some(({ who }) => who === one.who)) now(2, bytes(g.chain), bytes(g[one.who].address)); g.playing = new Set([...walkers.map(({ who }) => g[who].address), ...([...(g.playing ?? [])].includes(g.rosa.address) ? [g.rosa.address] : [])]); tell({ type: 'land', garden: g.chain });
  }
  const live = (socket) => {
    socket.once('message', (data) => { if (JSON.parse(String(data)).secret !== SECRET) { socket.close(4001); return; } lively.add(socket); }); socket.on('close', () => { lively.delete(socket); g.playing?.delete(g.rosa.address); });
    socket.on('message', (data, binary) => {
      if (!binary) return; const [kind, chain, body] = [data[0], data.subarray(1, 9), data.subarray(9)]; if (kind === 1 && !chain.equals(bytes(LAND))) { g.playing ??= new Set(); if (!g.playing.has(g.rosa.address)) { g.playing.add(g.rosa.address); tell({ type: 'land', garden: g.chain }); } } if (kind === 2) g.playing?.delete(g.rosa.address); if (kind === 8) g.stood.push(body.length === 8 ? [body.readInt32BE(0), body.readInt32BE(4)] : null); if (kind === 4) looks = body[32] === 1;
      if (kind !== 3 || !g.call) return; const [session, media] = [body.subarray(0, 32), body.subarray(32)]; const scene = looks ? symbol(sealed(media.toString('base64url'), 2)) : Buffer.alloc(0); const long = Buffer.alloc(4); long.writeUInt32BE(media.length); now(3, chain, session, bytes(g.call.from), long, media, scene); if (looks) now(5, chain, session, scene);
    });
  };
  const ways = new Map([['/v1/events', (socket) => { socket.once('message', (data) => { if (JSON.parse(String(data)).secret !== SECRET) { socket.close(4001); return; } pages.add(socket); socket.on('message', (more) => asked.push(JSON.parse(String(more)).seen ? 'seen' : 'unseen')); }); socket.on('close', () => pages.delete(socket)); }], ['/v1/live', live]]); const sockets = new WebSocketServer({ noServer: true });
  server.on('upgrade', (request, socket, head) => { const on = ways.get(request.url); if (!on || !allowed(request.headers.origin ?? '') || mode === 'gone') { socket.destroy(); return; } sockets.handleUpgrade(request, socket, head, on); });
  server.listen(PORT, '127.0.0.1', () => console.log('listening'));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await serve();
