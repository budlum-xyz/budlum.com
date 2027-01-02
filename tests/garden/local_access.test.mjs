import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { approvalIntent, askedBy, call, come, content, forget, hello, landOf, loopbackPermissionState, newKey, pairingIntent, pairingLink, reachesApp, symbolsOf, takeFragment, takesOf, walletOf } from '../../src/garden/local.ts';
import { linkOf } from '../../src/garden/link.ts';

const releaseSource = await readFile(new URL('../../src/garden/release.ts', import.meta.url), 'utf8');
const session = await readFile(new URL('../../src/garden/session.ts', import.meta.url), 'utf8');
const body = (name, exported = 'export ') => session.slice(session.indexOf(`\n${exported}async function ${name}(`)).split('\n}')[0];

test('garden_loopback_permission_query_is_safe_on_older_browsers', async () => {
  assert.equal(await loopbackPermissionState(undefined), 'unsupported');
  assert.equal(await loopbackPermissionState({ query: async () => ({ state: 'granted' }) }), 'granted');
  assert.equal(await loopbackPermissionState({ query: async () => { throw new TypeError('unknown permission'); } }), 'unsupported');
});

test('garden_does_not_probe_loopback_on_page_load_before_permission', () => {
  assert.match(releaseSource, /if \(await permission\(\) !== 'granted'\) return downloadState\(release, null\)/);
  assert.match(releaseSource, /permission: \(\) => Promise<LoopbackPermission> = loopbackPermissionState/);
  // Opened by the app or by a browser it knows, the page asks what the
  // browser would do before it reaches for the app; and so it does whenever
  // somebody comes back to it.
  assert.doesNotMatch(body('begin'), /enter\(|hello\(/); assert.match(body('begin'), /await look\(\)/);
  const look = body('look', '');
  assert.ok(look.indexOf('await loopbackPermissionState()') > 0);
  assert.match(look, /permission === 'denied'\) set\(\{ phase: 'blocked' \}\);\s*else if \(permission === 'prompt'\) set\(\{ phase: 'asking' \}\);\s*else await enter\(\)/);
});

test('garden_connect_starts_request_from_user_click_before_permission_query', () => {
  // The browser asks the user at the request the click made, not at a later one.
  const enter = body('enter');
  assert.ok(enter.indexOf('await hello()') > 0 && enter.indexOf('await hello()') < enter.indexOf('await loopbackPermissionState()'));
});

test('garden_fragment_is_read_once_and_leaves_no_secret_behind', () => {
  const secret = 'S'.repeat(43); const invite = 'I'.repeat(300); const chat = `0x${'c'.repeat(64)}`;
  const open = (hash) => { const left = []; const opened = takeFragment({ hash, pathname: '/garden/', search: '' }, { replaceState: (_state, _title, address) => left.push(address) }); return { ...opened, left }; };
  assert.deepEqual(open(`#paired=${secret}&invite=${invite}&chat=${chat}`), { paired: true, invite, chat, left: ['/garden/'] });
  // An invite alone stays: whoever installs the app first comes back to it.
  assert.deepEqual(open(`#invite=${invite}`), { paired: false, invite, chat: null, left: [] });
  assert.deepEqual(open('#paired=short'), { paired: false, invite: null, chat: null, left: ['/garden/'] });
  assert.deepEqual(open('#invite=<script>'), { paired: false, invite: null, chat: null, left: [] });
  assert.deepEqual(open('#/feed'), { paired: false, invite: null, chat: null, left: [] });
  // What nobody can read is no invite, and keeps nothing from beginning.
  for (const broken of ['#%', '#%E0%A4%A', '#%zz&paired=']) assert.deepEqual(open(broken), { paired: false, invite: null, chat: null, left: [] });
  // The twelve letters of a short invite stand alone, in whatever case they were typed; letters that look like others are none.
  assert.deepEqual(open('#7KQF-3MZX-9TPA'), { paired: false, invite: '7KQF-3MZX-9TPA', chat: null, left: [] });
  assert.equal(open('#7kqf-3mzx-9tpa').invite, '7KQF-3MZX-9TPA'); assert.equal(open(`#paired=${secret}&invite=7KQF-3MZX-9TPA`).invite, '7KQF-3MZX-9TPA');
  for (const none of ['#7KQF-3MZX', '#7KQF-3MZX-9TPI', '#7KQF3MZX9TPA', '#7KQF-3MZX-9TPA-7KQF']) assert.equal(open(none).invite, null, none);
  assert.match(pairingIntent(invite), new RegExp(`^intent://pair\\?invite=${invite}#Intent;scheme=budlum-garden;package=com\\.budlum\\.garden;`));
  forget();
});

test('garden_a_link_to_the_app_carries_a_digest_and_no_key', async () => {
  const [one, two] = [await newKey(), await newKey()]; assert.match(one, /^[A-Za-z0-9_-]{43}$/); assert.notEqual(one, two); assert.equal(pairingLink(null), 'budlum-garden://pair'); assert.equal(pairingLink('7KQF-3MZX-9TPA', one), `budlum-garden://pair?invite=7KQF-3MZX-9TPA&page=${one}`); assert.equal(pairingLink(null, one), `budlum-garden://pair?page=${one}`);
  // The key itself is shown to the app alone, and what it hashes to is what the link said.
  const original = globalThis.fetch; let shown = ''; globalThis.fetch = async (url, init) => { shown = `${new URL(url).pathname} ${init.headers.Authorization}`; return new Response(null, { status: 204 }); }; try { assert.equal(await come(), 'waits'); } finally { globalThis.fetch = original; } const key = /^\/v1\/come Page ([A-Za-z0-9_-]{43})$/.exec(shown)?.[1]; assert.ok(key); assert.equal(createHash('sha256').update(key).digest('base64url'), two); forget();
  const agents = { chrome: 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36', firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', safari: 'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15' }; assert.deepEqual(Object.values(agents).map(reachesApp), [true, true, false]);
});

test('garden_what_has_just_come_is_not_let_go_of_for_its_size', async () => {
  const [originalFetch, make, revoke] = [globalThis.fetch, URL.createObjectURL, URL.revokeObjectURL]; const gone = []; const answers = new Map();
  globalThis.fetch = (url) => new Promise((answer) => { answers.set(new URL(url).pathname, (size) => answer({ ok: true, blob: async () => ({ size, path: new URL(url).pathname }) })); });
  takeFragment({ hash: `#paired=${'A'.repeat(43)}`, pathname: '/garden/', search: '' }, { replaceState: () => {} });
  URL.createObjectURL = ({ path }) => `blob:${path}`; URL.revokeObjectURL = (url) => gone.push(url); const mib = 1024 * 1024;
  try {
    const [large, later] = [content('/large'), content('/later')]; answers.get('/later')(100 * mib); await later;
    // The first one asked for is the oldest when it comes, and together they are too much.
    answers.get('/large')(200 * mib); assert.equal(await large, 'blob:/large'); await new Promise((soon) => { setTimeout(soon, 0); }); assert.deepEqual(gone, []);
    const next = content('/next'); answers.get('/next')(mib); await next; await new Promise((soon) => { setTimeout(soon, 0); }); assert.deepEqual(gone, ['blob:/large']);
    // One that is still on its way is not let go of for what the others weigh: it would come as an address that is over.
    const slow = content('/slow'); for (const path of ['/one', '/two']) { const one = content(path); answers.get(path)(200 * mib); await one; }
    answers.get('/slow')(mib); assert.equal(await slow, 'blob:/slow'); await new Promise((soon) => { setTimeout(soon, 0); }); assert.deepEqual(gone, ['blob:/large', 'blob:/later', 'blob:/next', 'blob:/one']);
  } finally { forget(); Object.assign(URL, { createObjectURL: make, revokeObjectURL: revoke }); globalThis.fetch = originalFetch; }
});

test('garden_loopback_fetches_declare_loopback_target_space', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return new Response(JSON.stringify({ app: 'budlum-garden', version: '1.0.0', result: { ok: true } }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  };
  try {
    assert.equal((await hello())?.app, 'budlum-garden');
    takeFragment({ hash: `#paired=${'A'.repeat(43)}`, pathname: '/garden/', search: '' }, { replaceState: () => {} });
    assert.deepEqual(await call('status'), { ok: true });
    assert.equal(requests.length, 2);
    for (const request of requests) {
      assert.match(request.url, /^http:\/\/127\.0\.0\.1:47613\/v1\//);
      assert.equal(request.init.targetAddressSpace, 'loopback');
    }
  } finally {
    forget();
    globalThis.fetch = originalFetch;
  }
});

test('garden_symbols_are_read_as_the_app_packs_them', () => {
  // garden/ffi/src/film.rs, packed(): a side, then a bit for each module, the first one highest.
  const symbol = (side, first) => { const out = new Uint8Array(1 + Math.ceil((side * side) / 8)); out[0] = side; out[1] = first; return out; };
  const both = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 2, ...symbol(21, 0b10100000), ...symbol(25, 0b01000000)]);
  const found = symbolsOf(both, 8);
  assert.deepEqual(found.map((one) => [one.side, one.bits.length, one.bits[0]]), [[21, 56, 0b10100000], [25, 79, 0b01000000]]);
  // What is cut or is no symbol is not one.
  assert.equal(symbolsOf(both.subarray(0, 40), 8).length, 0);
  assert.equal(symbolsOf(new Uint8Array([5, 1, 2])).length, 0);
});

test('garden_invite_link_is_short', () => {
  const invite = 'I'.repeat(420);
  assert.deepEqual(linkOf({ invite, code: '7KQF-3MZX-9TPA' }), { whole: 'https://budlum.com/g#7KQF-3MZX-9TPA', shown: 'budlum.com/g#7KQF-3MZX-9TPA' });
  // Where no open network can be asked, the link carries all of it, and only its ends are shown.
  const long = linkOf({ invite, code: null }); assert.equal(long.whole, `https://budlum.com/g#invite=${invite}`); assert.ok(long.shown.length < 24);
});

test('garden_page_leads_to_what_the_phone_asks', () => {
  // It names the app by its package, carries nothing, and has no other page to fall back on.
  assert.equal(approvalIntent(), 'intent://yes#Intent;scheme=budlum-garden;package=com.budlum.garden;end');
});

test('garden_wallet_goes_to_the_land_and_carries_nothing_else', () => {
  const asked = 'A'.repeat(22); const address = 'ab'.repeat(32);
  assert.equal(askedBy(`budlum-xyz-${asked}`), asked);
  for (const none of [null, '', '7KQF-3MZX-9TPA', 'I'.repeat(300), `budlum-xyz-${asked}A`, `budlum-xyz-${asked.slice(1)}`, `x-budlum-xyz-${asked}`]) assert.equal(askedBy(none), null, String(none));
  // Which cube the wallet is to stand on may stand behind it, as one reads it there: no cube is called 0.
  assert.deepEqual(takesOf(`budlum-xyz-${asked}-x12y-3`), { at: [11, -3] }); assert.equal(askedBy(`budlum-xyz-${asked}-x12y-3`), asked); assert.equal(takesOf(`budlum-xyz-${asked}`), null);
  for (const none of ['-x0y3', '-x3y0', '-x9999999y1']) assert.equal(takesOf(`budlum-xyz-${asked}${none}`), null, none); for (const none of ['-x12', '-y3', '-x12y', '-cAAAA', '-x1y2-x3y4']) assert.equal(askedBy(`budlum-xyz-${asked}${none}`), null, none);
  // Or what a wallet of that page has signed for its own cube, whole.
  const [said] = JSON.parse(readFileSync(new URL('../../garden/ffi/tests/claims.json', import.meta.url), 'utf8')); const raw = Buffer.alloc(7428); raw.write(said.whose, 0, 'hex'); raw.writeInt32BE(said.at[0], 32); raw.writeInt32BE(said.at[1], 36); raw.writeBigUInt64BE(BigInt(said.when), 40); raw.write(said.proof, 48, 'base64');
  const brings = `budlum-xyz-${asked}-c${raw.toString('base64url')}`; assert.deepEqual(takesOf(brings), { claim: said }); assert.equal(askedBy(brings), asked); assert.match(brings, /^[A-Za-z0-9_-]{16,16384}$/); assert.equal(walletOf(said.whose), `https://budlum.xyz/#wallet/${said.whose}`);
  // The app lets it through as it lets an invite through.
  assert.match(`budlum-xyz-${asked}`, /^[A-Za-z0-9_-]{16,16384}$/);
  assert.equal(landOf(asked, { address: `0x${address}`, balance: 1_250_000 }), `https://budlum.xyz/#garden/${asked}/${address}/1250000`);
  assert.equal(landOf(asked, { address, balance: 0 }), `https://budlum.xyz/#garden/${asked}/${address}/0`);
  for (const balance of [null, -1, 1.5, NaN]) assert.equal(landOf(asked, { address, balance }), `https://budlum.xyz/#garden/${asked}/${address}/-`);
  assert.equal(landOf(asked, { address: 'papatya.bud', balance: 1 }), null);
});
