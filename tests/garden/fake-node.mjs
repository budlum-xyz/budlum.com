/**
 * A stand-in for the Garden app's loopback listener, for the browser tests.
 * It answers the same paths with fixed data and keeps the same refusals: a
 * request without the pairing secret, or from another origin, is refused.
 * `POST /control` switches what it answers; the real listener has no such path.
 */
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';

export const SECRET = 'gArdEn_tEst_sEcrEt_0123456789abcdefghijklmn'.slice(0, 43);
const PORT = 47613;
let mode = 'ready';
let delayMs = 0;

const me = '0x' + 'a1'.repeat(32);
const ada = '0x' + 'b2'.repeat(32);
const posts = [
  { id: 1, object: '0x' + '01'.repeat(32), author: ada, author_name: 'ada.bud', title: 'Roadmap', text: 'First light on the garden.', media_type: 'text/plain', tags: ['garden'] },
  { id: 2, object: '0x' + '02'.repeat(32), author: me, text: 'A photo of the seedlings.', media_type: 'image/jpeg' },
  { id: 3, object: '0x' + '03'.repeat(32), author: ada, author_name: 'ada.bud', available: false },
];
const chain = '0x4741000000000a11';
const session = '0x' + '0c'.repeat(32);
const fixtures = {
  status: { version: '1.0.0', address: me, name: null, testnet: { state: 'validator' }, gardens: [{ chain_id: chain, name: 'the garden' }], current: chain, garden_running: true, paused: null },
  gardens: { gardens: [{ chain_id: chain, name: 'the garden' }], current: chain },
  wallet: { address: me, balance: 110 },
  'wallet.words': { words: Array.from({ length: 24 }, (_, i) => `word${i + 1}`), checked: true },
  testnet: { state: 'validator', serve: true, balance: 110, chain_id: 45261 },
  node: { garden: { blockNumber: 1284, chainId: chain }, blocks: [{ number: 1284, producer: me }, { number: 1283, producer: ada }], peers: 1 },
  settings: { start_on_boot: true, testnet: true, quota_bytes: 536_870_912, wifi_only: true },
  data: { used_bytes: 12_582_912, quota_bytes: 536_870_912 },
  feed: { posts },
  chats: { chats: { sessions: [{ session, parties: [me, ada] }] } },
  members: { members: [{ address: me, you: true, blocked: false }, { address: ada, name: 'ada.bud', you: false, blocked: false }] },
  search: { q: 'light', posts: [posts[0]] },
  lists: { folders: [{ folder: 7, name: 'Seeds', members: [2] }] },
  pinned: { members: [ada], posts: [posts[0]] },
  profile: { posts: [posts[1]] },
  object: { object: posts[0].object, record: {}, placement: { holders: [me, ada] }, may_view: true },
};
const empties = {
  feed: { posts: [] }, chats: { chats: { sessions: [] } }, search: { posts: [] }, lists: { folders: [] }, pinned: { members: [], posts: [] },
  members: { members: [fixtures.members.members[0]] }, gardens: { gardens: [] }, status: { ...fixtures.status, gardens: [], current: null },
};
/** Messages the node delivers once each, then nothing. */
let inbox = [];
const refill = () => { inbox = [{ sender: ada, first_seq: 0, content_hex: Buffer.from('Are you coming tomorrow').toString('hex') }, { sender: me, first_seq: 1, content_hex: Buffer.from('Yes, at nine').toString('hex') }]; };
refill();

const allowed = (origin) => origin === 'http://127.0.0.1:8787' || origin === 'http://localhost:8787';
function headers(origin) {
  return {
    'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Private-Network': 'true', Vary: 'Origin', 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
  };
}

const server = createServer((request, response) => {
  const origin = request.headers.origin ?? '';
  if (request.url === '/control' && request.method === 'POST') {
    let body = '';
    request.on('data', (chunk) => { body += chunk; });
    request.on('end', () => { const next = JSON.parse(body || '{}'); mode = next.mode ?? mode; delayMs = next.delayMs ?? 0; response.end('{}'); });
    return;
  }
  if (!allowed(origin) || !/^127\.0\.0\.1:47613$/.test(request.headers.host ?? '')) { response.writeHead(403).end(); return; }
  if (request.method === 'OPTIONS') { response.writeHead(204, headers(origin)).end(); return; }
  if (request.url === '/v1/hello') { response.writeHead(200, headers(origin)).end(JSON.stringify({ app: 'budlum-garden', version: '1.0.0' })); return; }
  if (request.url !== '/v1/call' || request.method !== 'POST') { response.writeHead(404, headers(origin)).end(); return; }
  if (request.headers.authorization !== `Bearer ${SECRET}`) { response.writeHead(401, headers(origin)).end(); return; }
  let body = '';
  request.on('data', (chunk) => { body += chunk; });
  request.on('end', () => setTimeout(() => {
    const { method } = JSON.parse(body);
    if (mode === 'error' && method !== 'status') { response.writeHead(500, headers(origin)).end(JSON.stringify({ error: { code: 'garden_test_error', message: 'The phone could not answer that.' } })); return; }
    if (mode === 'offline' && method !== 'status') { response.destroy(); return; }
    if (method === 'chat.next') { response.writeHead(200, headers(origin)).end(JSON.stringify({ result: inbox.shift() ?? null })); return; }
    if (method === 'status') refill();
    const table = mode === 'empty' && method in empties ? empties : fixtures;
    response.writeHead(200, headers(origin)).end(JSON.stringify({ result: table[method] ?? {} }));
  }, mode === 'loading' && body.includes('"status"') === false ? 60_000 : delayMs));
});
const sockets = new WebSocketServer({ server, path: '/v1/events', verifyClient: ({ origin }) => allowed(origin) });
sockets.on('connection', (socket) => socket.once('message', (data) => { if (JSON.parse(String(data)).secret !== SECRET) socket.close(4001); }));
server.listen(PORT, '127.0.0.1');
