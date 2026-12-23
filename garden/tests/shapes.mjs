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
const other = chat.with[0].address;
await ask('pin', { address: other }); stand.pinned.add(stand.milo.address);

await both('status'); await both('feed'); await both('search', { q: 'a' }); await both('pinned'); await both('members'); await both('profile');
await both('profile', { address: other }, { address: stand.milo.address });
await both('post.holders', { id: post.id }, { id: 1 });
await both('lists'); await both('list', { id: list.id }, { id: 6 });
await both('chats'); await both('chat.messages', { session: chat.session }, { session: stand.chat });
await both('chat.prefs', { session: chat.session, muted_until: 0 }, { session: stand.chat, muted_until: 0 });
await both('garden.invite'); await both('garden.open', { chain_id: status.current });
await both('settings'); await both('settings.set', { start_on_boot: true });
await both('data'); await both('data.quota', { bytes: 536_870_912 });
await both('node'); await both('wallet'); await both('testnet'); await both('testnet.set', { serve: true });
await ask('unpin', { address: other });

if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`the stand-in answers like the app: ${asked} calls`);
