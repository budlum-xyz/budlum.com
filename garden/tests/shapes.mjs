#!/usr/bin/env node
/**
 * The browser tests run against a stand-in for the app. This holds the
 * stand-in against the app itself: each is asked the same, and an answer has
 * the same fields of the same kinds or the difference is named.
 *
 *   node garden/tests/shapes.mjs <secret>
 *
 * It runs on the phone whose garden is open and whose page has the secret,
 * with a post and a chat in it: garden/tests/phones.py calls it there.
 */
import { answer, garden } from '../../tests/garden/fake-node.mjs';

const secret = process.argv[2];
const wrong = [];

/** What is not alike between what the app said and what the stand-in says. */
function compare(app, stand, path) {
  // Nothing on one side says nothing of the kind.
  if (app === null || stand === null) return;
  const kind = (value) => (Array.isArray(value) ? 'array' : typeof value);
  if (kind(app) !== kind(stand)) { wrong.push(`${path}: the app says ${kind(app)}, the stand-in ${kind(stand)}`); return; }
  if (Array.isArray(app)) { if (app.length && stand.length) compare(app[0], stand[0], `${path}[]`); return; }
  if (typeof app !== 'object') return;
  for (const key of new Set([...Object.keys(app), ...Object.keys(stand)])) {
    if (!(key in stand)) wrong.push(`${path}.${key}: the app alone has it`);
    else if (!(key in app)) wrong.push(`${path}.${key}: the stand-in alone has it`);
    else compare(app[key], stand[key], `${path}.${key}`);
  }
}

async function ask(method, params = {}) {
  const response = await fetch('http://127.0.0.1:47613/v1/call', {
    method: 'POST', headers: { Origin: 'http://127.0.0.1:8787', Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ method, params }),
  });
  const said = await response.text();
  if (!response.ok) throw new Error(`${method} answered ${response.status} ${said}`);
  return JSON.parse(said).result;
}

async function until(what, true_, seconds = 60) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) { const value = await true_(); if (value) return value; await new Promise((resolve) => { setTimeout(resolve, 400); }); }
  throw new Error(`not within ${seconds} s: ${what}`);
}

const stand = garden(); let asked = 0;
async function both(method, ours = {}, theirs = ours) { compare(await ask(method, ours), JSON.parse(JSON.stringify(answer(stand, method, theirs))), method); asked += 1; }

const post = (await ask('feed')).posts[0]; const chat = (await ask('chats')).chats[0]; const status = await ask('status');
const name = `Path ${Date.now()}`;
await ask('list.create', { name });
const list = await until('a list of its own', async () => (await ask('lists')).lists.find((one) => one.name === name));
await ask('list.add', { list: list.id, post: post.id });
await until('a post in the list', async () => (await ask('lists')).lists.find((one) => one.id === list.id).count === 1);
await ask('word', { post: post.id, text: 'A word under it' });
const word = await until('a word under it', async () => (await ask('words', { post: post.id })).words.find((one) => one.id && one.text === 'A word under it'));
await ask('word', { post: post.id, to: word.id, text: 'And an answer to it' });
await until('an answer to it', async () => (await ask('words', { post: post.id })).words.some((one) => one.id && one.to === word.id));
await ask('chat.send', { session: chat.session, text: 'Something to answer to' });
const said = (await ask('chat.messages', { session: chat.session })).messages.at(-1);
await ask('chat.send', { session: chat.session, text: 'And the answer', to: said.id });
const other = chat.with[0].address;
await ask('chat.send', { group: true, text: 'Something for everybody' });
await until('what is said to everybody', async () => (await ask('talk')).messages.length > 0);

await both('status'); await both('settings'); await both('settings.set', { start_on_boot: true });
await both('members'); await both('nick', { address: other, name: 'The baker' }, { address: stand.milo.address, name: 'The baker' });
await both('profile'); await both('profile', { address: other }, { address: stand.milo.address });
await both('feed'); await both('feed', { garden: status.current }, { garden: stand.chain }); await both('search', { q: 'a' }); await both('search', { q: '', kind: 'words' });
await both('mark', { post: post.id, step: 3 }, { post: 3, step: 3 }); await both('words', { post: post.id }, { post: 3 });
await both('post.holders', { object: post.object });
await both('lists'); await both('list', { id: list.id }, { id: 6 });
await both('chats'); await both('chat.messages', { session: chat.session }, { session: stand.chat });
await both('talk'); await both('talk.prefs', { garden: status.current, muted_until: 0 }, { garden: stand.chain, muted_until: 0 });
await both('chat.where', { session: chat.session }, { session: stand.chat }); await both('chat.where', { session: status.current }, { session: stand.chain });
await both('chat.prefs', { session: chat.session, muted_until: 0, pinned: true }, { session: stand.chat, muted_until: 0, pinned: true });
await both('garden.invite'); await both('garden.open', { chain_id: status.current }, { chain_id: stand.chain });
await both('data'); await both('data.quota', { bytes: 536_870_912 });
await both('node'); await both('node', { garden: 'budlum' }); await both('wallet'); await both('testnet'); await both('testnet.set', { serve: true });
await ask('chat.prefs', { session: chat.session, pinned: false }); await ask('nick', { address: other, name: '' });
// What the whole garden said stands nowhere else.
if ((await ask('chats')).chats.some((one) => one.last?.text === 'Something for everybody')) wrong.push('chats: what is said to everybody stands among them');

/** The symbols something travels as: a count, and then each with its side before it. */
async function symbols(path) {
  const response = await fetch(`http://127.0.0.1:47613/v1/film/${path}`, { headers: { Origin: 'http://127.0.0.1:8787', Authorization: `Bearer ${secret}` } });
  const bytes = new Uint8Array(await response.arrayBuffer()); let at = 8; let seen = 0;
  while (at < bytes.length) { const side = bytes[at]; if (side < 21 || (side - 21) % 4) break; at += 1 + Math.ceil((side * side) / 8); seen += 1; }
  if (!response.ok || !seen || at !== bytes.length) wrong.push(`film ${path}: ${response.status}, ${seen} symbols, ${at} of ${bytes.length} bytes`);
  asked += 1;
}
await symbols(`${post.object}/0`); await symbols(`${chat.session}/${said.id}:0`);

if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`the stand-in answers like the app: ${asked} calls`);
