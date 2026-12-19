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
  { id: '0x' + '01'.repeat(32), author: ada, author_name: 'ada.bud', text: 'First light on the garden.', availability: 'readable', time: 1_766_000_000 },
  { id: '0x' + '02'.repeat(32), author: me, text: 'A photo of the seedlings.', file: { name: 'seedlings.jpg', size: 482_113 }, availability: 'readable', time: 1_766_003_600 },
  { id: '0x' + '03'.repeat(32), author: ada, author_name: 'ada.bud', availability: 'unreachable', time: 1_766_007_200 },
];
const fixtures = {
  status: { version: '1.0.0', testnet: { state: 'validator' }, gardens: [{ chain_id: '0x4741000000000a11', name: 'the garden', members: 2 }], current: '0x4741000000000a11' },
  wallet: { address: me },
  'wallet.words': { words: Array.from({ length: 24 }, (_, i) => `word${i + 1}`) },
  node: { height: 1284, peers: 1, chain: '0x4741000000000a11', relay: true },
  settings: { start_on_boot: true, testnet: true },
  feed: posts,
  chats: [{ session: '0x' + '0c'.repeat(32), with: [ada], names: ['ada.bud'], waiting: false }],
  'chat.next': [{ from: ada, text: 'Are you coming tomorrow', seq: 0, mine: false }, { from: me, text: 'Yes, at nine', seq: 0, mine: true }],
  'garden.members': [{ address: me, you: true, blocked: false }, { address: ada, name: 'ada.bud', you: false, blocked: false }],
  search: [posts[0]],
  lists: [{ folder: '0x' + '0f'.repeat(32), name: 'Seeds', posts: [posts[1].id] }],
  pinned: [posts[0]],
  profile: { address: me, posts: [posts[1]] },
  data: { used_bytes: 12_582_912, quota_bytes: 536_870_912, readable: 41, unreachable: 2, lost: 0 },
};
const empties = { feed: [], chats: [], search: [], lists: [], pinned: [], 'garden.members': [fixtures['garden.members'][0]], status: { ...fixtures.status, gardens: [], current: undefined } };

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
    const table = mode === 'empty' && method in empties ? empties : fixtures;
    response.writeHead(200, headers(origin)).end(JSON.stringify({ result: table[method] ?? {} }));
  }, mode === 'loading' && body.includes('"status"') === false ? 60_000 : delayMs));
});
const sockets = new WebSocketServer({ server, path: '/v1/events', verifyClient: ({ origin }) => allowed(origin) });
sockets.on('connection', (socket) => socket.once('message', (data) => { if (JSON.parse(String(data)).secret !== SECRET) socket.close(4001); }));
server.listen(PORT, '127.0.0.1');
