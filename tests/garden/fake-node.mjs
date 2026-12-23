/**
 * A stand-in for the Garden app, for the browser tests: the same paths, the
 * same frames and the same refusals, over a garden kept in memory. Three
 * people are in it, and what the page does changes it the way the app would.
 *
 * `POST /control` moves it from outside, which the app has no path for:
 * {"mode"} is ready, empty, slow, broken or gone; {"event"} is told to every
 * page that listens; {"reset"} starts over. `GET /asked` names the methods
 * the page called. garden/tests/shapes.mjs holds the answers against those
 * of the app itself, and runs without a package of its own.
 */
import { createServer } from 'node:http';
import { createHash, webcrypto } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const SECRET = 'gArdEn_tEst_sEcrEt_0123456789abcdefghijklmn'.slice(0, 43);
export const PORT = 47613;
const hex = (text) => createHash('sha256').update(text).digest('hex');
const at = Date.UTC(2026, 11, 23, 8, 30);
const minute = 60_000;

/** A small drawing in place of a photograph. */
const picture = (colour) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 9"><path fill="${colour}" d="M0 0h12v9H0z"/><path fill="#fbfcfa" d="M6 1l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/></svg>`);
const media = (name, colour, more = {}) => ({ object: hex(name), type: 'image/svg+xml', width: 1200, height: 900, name, bytes: picture(colour).length, ...more });

export function garden() {
  const person = (name, about, you = false) => ({ address: `0x${hex(name)}`, name, about, avatar: null, you, here: true });
  const rosa = person('Rosa', 'Tomatoes, mostly', true); const milo = person('Milo', 'Night shifts and bread'); const ines = person('Ines', 'I fix bicycles in the yard');
  const post = (id, author, text, ago, more = {}) => ({ id, object: hex(`post ${id}`), author, mine: author.you, at: at - ago * minute, text, media: [], lists: [], ...more });
  const chain = '0x4741a704d7446604'; const chat = `0x${hex('rosa and milo')}`; const other = `0x${hex('rosa and ines')}`;
  const message = (sender, seq, text, ago, more = {}) => ({ id: `${sender.address.slice(2)}-${seq}`, sender: sender.address, mine: sender.you, at: at - ago * minute, kind: 'text', text, type: '', bytes: 0, waiting: false, ...more });
  return {
    rosa, milo, ines, chain, chat, other, name: 'Kiraz Street', open: true, number: 9,
    posts: [
      post(5, ines, 'Who has the long ladder? I need it on Sunday morning and will bring it back before noon.', 12),
      post(3, milo, 'Stones for the path arrived. Two hours of carrying, if four of us come.', 95, { media: [media('stones.svg', '#7d8e71')] }),
      post(1, rosa, 'The first tomatoes are ripe. Come and take some before Saturday, the basket is by the gate.', 260, { lists: [6] }),
    ],
    lists: [{ id: 6, name: 'Path', posts: [1] }], pinned: new Set([ines.address]), blocked: new Set(),
    chats: [
      { session: other, with: [ines], unread: 1, muted_until: 0, marked: false, messages: [message(ines, 0, 'Found the ladder, never mind', 4)] },
      { session: chat, with: [milo], unread: 0, muted_until: 0, marked: false, messages: [message(rosa, 0, 'Are you coming tomorrow?', 61), message(milo, 0, 'Yes, at nine. Shall I bring the wheelbarrow?', 58), message(rosa, 1, 'Please. And the gloves.', 57), message(milo, 1, 'Done. Ines is coming too.', 55)] },
    ],
    settings: { start_on_boot: true, testnet: true, quota_bytes: 536_870_912, wifi_only: true },
    browsers: new Map(), uploads: new Map(), objects: new Map([[hex('stones.svg'), ['image/svg+xml', picture('#7d8e71')]]]),
  };
}

const bare = ({ address, name, about, avatar }) => ({ address, name, about, avatar });
const refuse = (code, message = code) => { throw Object.assign(new Error(message), { code }); };

/** What the app answers to `method`. `tell` sends an event to the pages. */
export function answer(g, method, params, tell = () => {}) {
  const people = () => [g.rosa, g.milo, g.ines].slice(0, g.alone ? 1 : 3);
  const member = (who) => ({ ...who, blocked: g.blocked.has(who.address), pinned: g.pinned.has(who.address) });
  const find = (address) => people().find((who) => who.address === address) ?? refuse('no_member');
  const page = (posts) => ({ posts: posts.map((post) => ({ ...post, author: bare(post.author) })), more: false, unread: 0 });
  const summary = (chat) => { const last = chat.messages.at(-1); return { session: chat.session, with: chat.with, last: last ? { at: last.at, kind: last.kind, text: last.text, mine: last.mine } : null, unread: chat.unread, waiting: 0, muted_until: chat.muted_until, marked: chat.marked }; };
  const talk = (session) => g.chats.find((chat) => chat.session === session) ?? refuse('no_chat');
  const say = (chat, more) => { chat.messages.push({ id: `${g.rosa.address.slice(2)}-${chat.messages.length + 100}`, sender: g.rosa.address, mine: true, at: at + chat.messages.length * minute, kind: 'text', text: '', type: '', bytes: 0, waiting: false, ...more }); tell({ type: 'chat', session: chat.session }); return {}; };
  switch (method) {
    case 'status': return {
      version: '1.0.0', address: g.rosa.address, testnet: { state: 'not_open', retry_at: null }, gardens: g.open ? [{ chain_id: g.chain, name: g.name }] : [], current: g.open ? g.chain : null,
      garden: g.open ? { state: 'open', height: 34, here: people().length - 1, members: people().length, join_refused: null, me: bare(g.rosa) } : null, paused: null, trouble: null,
    };
    case 'feed': return { ...page(g.posts.filter((post) => !g.blocked.has(post.author.address))), pending: [] };
    case 'search': { const q = String(params.q ?? '').toLowerCase(); return { q, ...page(g.posts.filter((post) => post.text.toLowerCase().includes(q))), members: people().filter((who) => who.name?.toLowerCase().includes(q)).map(member) }; }
    case 'pinned': return { members: people().filter((who) => g.pinned.has(who.address)).map(member), ...page(g.posts.filter((post) => g.pinned.has(post.author.address))) };
    case 'profile': { const who = find(params.address ?? g.rosa.address); return { member: { ...member(who), member: true }, ...page(g.posts.filter((post) => post.author.address === who.address)) }; }
    case 'members': return { members: people().map(member) };
    case 'post': g.posts.unshift({ id: g.number += 1, object: hex(`post ${g.number}`), author: g.rosa, mine: true, at, text: params.text ?? '', media: (params.media ?? []).map((one) => { const [type, bytes] = g.uploads.get(one.upload) ?? refuse('bad_request'); const object = hex(one.upload); g.objects.set(object, [one.type || type, bytes]); return { object, type: one.type, width: one.width, height: one.height, name: one.name ?? '', bytes: bytes.length }; }), lists: [] }); tell({ type: 'posts' }); return {};
    case 'post.holders': return { have: people().length, of: people().length };
    case 'post.remove': g.posts = g.posts.filter((post) => post.id !== params.id); tell({ type: 'posts' }); return {};
    case 'lists': return { lists: g.lists.map((list) => ({ id: list.id, name: list.name, count: list.posts.length, posts: list.posts, cover: null })), growing: [] };
    case 'list': { const list = g.lists.find((one) => one.id === params.id) ?? refuse('no_list'); return page(g.posts.filter((post) => list.posts.includes(post.id))); }
    case 'list.create': g.lists.push({ id: g.number += 1, name: params.name, posts: [] }); tell({ type: 'lists' }); return {};
    case 'list.add': case 'list.remove': { const list = g.lists.find((one) => one.id === params.list) ?? refuse('no_list'); const post = g.posts.find((one) => one.id === params.post) ?? refuse('no_post'); const add = method === 'list.add'; list.posts = add ? [...list.posts, post.id] : list.posts.filter((id) => id !== post.id); post.lists = add ? [...post.lists, list.id] : post.lists.filter((id) => id !== list.id); tell({ type: 'lists' }); tell({ type: 'posts' }); return {}; }
    case 'pin': g.pinned.add(params.address); return {};
    case 'unpin': g.pinned.delete(params.address); return {};
    case 'block': g.blocked.add(params.address); return {};
    case 'unblock': g.blocked.delete(params.address); return {};
    case 'profile.set': g.rosa.name = params.name; g.rosa.about = params.about; tell({ type: 'members' }); return {};
    case 'chats': return { chats: g.chats.map(summary) };
    case 'chat.open': { const key = `0x${hex(params.with.join(' '))}`; let chat = g.chats.find((one) => one.with.map((who) => who.address).join(' ') === params.with.join(' ')); if (!chat) { chat = { session: key, with: params.with.map(find), unread: 0, muted_until: 0, marked: false, messages: [] }; g.chats.unshift(chat); tell({ type: 'chats' }); } return { session: chat.session }; }
    case 'chat.messages': { const chat = talk(params.session); if (chat.unread || chat.marked) { chat.unread = 0; chat.marked = false; tell({ type: 'chats' }); } return { session: chat.session, with: chat.with, messages: chat.messages }; }
    case 'chat.send': return say(talk(params.session), { text: params.text });
    case 'chat.attach': { const [, bytes] = g.uploads.get(params.upload) ?? refuse('bad_request'); const chat = talk(params.session); say(chat, { kind: params.kind, text: params.name ?? '', type: params.type, bytes: bytes.length }); g.objects.set(`${chat.session}/${chat.messages.at(-1).id}`, [params.type, bytes]); return {}; }
    case 'chat.prefs': { const chat = talk(params.session); if (params.unread !== undefined) chat.marked = params.unread; if (params.muted_until !== undefined) chat.muted_until = params.muted_until; tell({ type: 'chats' }); return { session: chat.session, muted_until: chat.muted_until, unread: chat.marked }; }
    case 'chat.delete': g.chats = g.chats.filter((chat) => chat.session !== params.session); tell({ type: 'chats' }); return {};
    case 'garden.found': g.open = true; g.alone = true; g.name = params.name; g.posts = []; g.chats = []; g.lists = []; g.pinned = new Set(); tell({ type: 'status' }); return { chain_id: g.chain, name: g.name };
    case 'garden.join': g.open = true; g.alone = false; tell({ type: 'status' }); return { chain_id: g.chain, name: g.name, joining: true };
    case 'garden.open': return { current: g.chain };
    case 'garden.leave': g.open = false; tell({ type: 'status' }); return {};
    case 'garden.invite': return { invite: INVITE, expires_at: Math.floor(at / 1000) + 7 * 86_400, uses: 8 };
    case 'settings': return { ...g.settings, browsers: [...g.browsers].map(([id, one]) => ({ id, name: one.name, since: Math.floor(at / 1000) })) };
    case 'settings.set': Object.assign(g.settings, params); return { ...g.settings };
    case 'data': return { quota_bytes: g.settings.quota_bytes, used_bytes: 2_735_625 };
    case 'data.quota': g.settings.quota_bytes = params.bytes; return { quota_bytes: params.bytes, used_bytes: 2_735_625 };
    case 'node': return { height: 34, here: people().length - 1, members: people().length, records: 7, blocks: [34, 33, 32].map((number, i) => ({ number, at: at - (12 + i) * minute, hash: `0x${hex(`block ${number}`)}`, producer: bare(people()[i % people().length]), transactions: 1 })) };
    case 'wallet': return { address: g.rosa.address, balance: null };
    case 'wallet.words': return { words: Array.from({ length: 24 }, (_, i) => `word${i + 1}`), checked: true };
    case 'testnet': return { state: 'not_open', retry_at: null, serve: g.settings.testnet, chain_id: 45261 };
    case 'testnet.set': g.settings.testnet = params.serve; return { serve: params.serve };
    case 'browser.remember': { const id = hex(params.key).slice(0, 16); g.browsers.set(id, { key: params.key, name: params.name }); return { browser: id }; }
    case 'browser.forget': g.browsers.delete(params.id); return {};
    // A call with a mirror: what this phone sends is what it hears and sees.
    case 'call.start': g.call = { session: `0x${hex(`call ${g.number += 1}`)}`, frames: [{ from: g.milo.address, word: 'here' }] }; return { session: g.call.session };
    case 'call.say': g.call ??= { session: params.session, frames: [] }; return {};
    case 'call.push': g.call?.frames.push({ from: g.milo.address, media: params.media }); return {};
    case 'call.next': return { frames: g.call?.frames.splice(0, 32) ?? [] };
    case 'call.end': g.call = null; return {};
    default: return refuse('unknown_method', method);
  }
}

/** The link form of an invite as far as the page reads it (garden/ffi/src/link.rs). */
export const INVITE = (() => { const name = Buffer.from('Kiraz Street'); return Buffer.concat([Buffer.from([1, 0]), Buffer.alloc(8, 7), Buffer.from([0x80, 0x01]), Buffer.from([name.length]), name, Buffer.alloc(150, 9)]).toString('base64url'); })();

async function serve() {
  const { WebSocketServer } = await import('ws');
  let g = garden(); let mode = 'ready'; let asked = []; const challenges = new Set(); const pages = new Set();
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
      if (next.reset) { g = garden(); mode = 'ready'; asked = []; for (const page of pages) page.close(); }
      if (next.mode) mode = next.mode;
      if (next.closed) g.open = false;
      if (next.message) { const chat = g.chats.find((one) => one.session === g.chat); chat.messages.push({ id: `${g.milo.address.slice(2)}-${chat.messages.length + 50}`, sender: g.milo.address, mine: false, at, kind: 'text', text: next.message, type: '', bytes: 0, waiting: false }); chat.unread += 1; tell({ type: 'chat', session: g.chat }); tell({ type: 'chats' }); }
      if (next.away) { g[next.away].here = false; tell({ type: 'members' }); }
      if (next.event) tell(next.event);
      send(200, {}); return;
    }
    if (mode === 'gone') { request.socket.destroy(); return; }
    if (!allowed(origin) || request.headers.host !== `127.0.0.1:${PORT}`) { response.writeHead(403).end(); return; }
    if (request.method === 'OPTIONS') { send(204); return; }
    if (path === '/v1/hello') { send(200, { app: 'budlum-garden', version: '1.0.0' }); return; }
    if (path === '/v1/resume') {
      const said = JSON.parse(body.toString() || '{}');
      if (!said.browser) { const challenge = hex(String(Math.random())); challenges.add(challenge); send(200, { challenge }); return; }
      const mine = g.browsers.get(said.browser); const fresh = challenges.delete(said.challenge);
      const key = mine && await webcrypto.subtle.importKey('raw', Buffer.from(mine.key, 'hex'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      const signed = key && fresh && await webcrypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, Buffer.from(said.signature, 'base64url'), Buffer.from(`BUDLUM_GARDEN_RESUME_V1|${origin}|${said.challenge}`));
      if (signed) send(200, { secret: SECRET }); else send(401, {});
      return;
    }
    if (request.headers.authorization !== `Bearer ${SECRET}`) { send(401, {}); return; }
    if (path.startsWith('/v1/object/')) { const found = g.objects.get(path.slice(11)); if (found) send(200, found[1], found[0]); else send(404, { error: { code: 'away', message: 'its holders are away' } }); return; }
    if (path.startsWith('/v1/chat/')) { const found = g.objects.get(decodeURIComponent(path.slice(9))); if (found) send(200, found[1], found[0]); else send(404, { error: { code: 'gone', message: 'no such message' } }); return; }
    if (path === '/v1/upload') { const upload = hex(`upload ${g.uploads.size}`).slice(0, 32); g.uploads.set(upload, ['application/octet-stream', body]); send(200, { result: { upload, bytes: body.length } }); return; }
    if (path !== '/v1/call' || request.method !== 'POST') { send(404, {}); return; }
    const { method, params = {} } = JSON.parse(body.toString()); asked.push(method);
    if (mode === 'slow' && method !== 'status') return;
    if (mode === 'broken' && method !== 'status') { send(422, { error: { code: 'slow', message: 'a test' } }); return; }
    if (mode === 'empty' && method !== 'status') { const none = { feed: { posts: [], more: false, unread: 0, pending: [] }, chats: { chats: [] }, lists: { lists: [] }, pinned: { members: [], posts: [], more: false }, profile: { ...answer(g, 'profile', params), posts: [] } }; if (none[method]) { send(200, { result: none[method] }); return; } }
    try { send(200, { result: answer(g, method, params, tell) }); } catch (error) { send(422, { error: { code: error.code ?? 'error', message: error.message } }); }
  });
  const sockets = new WebSocketServer({ server, path: '/v1/events', verifyClient: ({ origin }) => allowed(origin) && mode !== 'gone' });
  sockets.on('connection', (socket) => { socket.once('message', (data) => { if (JSON.parse(String(data)).secret !== SECRET) { socket.close(4001); return; } pages.add(socket); }); socket.on('close', () => pages.delete(socket)); });
  server.listen(PORT, '127.0.0.1', () => console.log('listening'));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await serve();
