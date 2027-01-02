/** The docs: what is on the map, what a word leads to, and where everything stands. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { ALL, find, most, placeOf, plain, plan, sourceOf, SUBJECTS } from '../../src/lib/docs.ts';
import { spoken } from '../../src/lib/docs-words.ts';
import { bare, brings, partsOf, saidOf, TOLD } from '../../src/lib/told.ts';

// A page brings the English words, and the Turkish ones when somebody reads them.
assert.deepEqual(Object.keys(TOLD), ['en']); await brings('tr-TR'); await brings('en');

const root = new URL('../../', import.meta.url);
const words = async (language) => JSON.parse(await readFile(new URL(`src/garden/l10n/${language}/strings.json`, root), 'utf8'));
const [en, tr] = await Promise.all(['en', 'tr-TR'].map(words)); const all = SUBJECTS.flatMap((one) => [{ ...one, of: null }, ...(one.docs ?? []).map((doc) => ({ ...doc, of: one.id }))]);
const inEnglish = (name) => [en[`docs.${name}`], tr[`docs.${name}`]]; const inTurkish = (name) => [tr[`docs.${name}`], en[`docs.${name}`]];
/** A file of the protocol: under its docs, or from the top where it begins with a slash. */
const kept = (file) => new URL(file.startsWith('/') ? `protocol${file}` : `protocol/docs/${file}`, root);

test('every document of the map is one of the protocol, and has a name in both languages', async () => {
  assert.equal(new Set(ALL).size, ALL.length, 'no name is given twice'); assert.deepEqual(ALL, all.map(({ id }) => id));
  for (const { id, file, docs, whole, of } of all) {
    const source = sourceOf(id); assert.ok(source || docs, `${id} is taken from somewhere`); if (source) await access(kept(source.split('#')[0])); const [turkish, at] = TOLD['tr-TR'][id].whole?.split('#') ?? []; if (turkish) assert.ok(!at || spoken(await readFile(kept(turkish), 'utf8')).heads.split(' ').includes(at), `${id}: ${at}`); assert.equal(TOLD.en[id].whole, undefined); if (file) assert.ok(source.startsWith(file)); else if (source) assert.ok(source.startsWith(sourceOf(of)), `${id} is a part of what its heading has`);
    for (const name of whole ? [id, `${id}.whole`] : [id]) for (const said of inEnglish(name)) assert.ok(said?.trim() && said.length <= 22, `${name}: ${said}`);
  }
  for (const { id, docs } of SUBJECTS) { assert.ok(!docs || docs.length > 1, `${id} has more than one`); assert.deepEqual(placeOf(id), { head: id, doc: docs ? null : id }); for (const doc of docs ?? []) assert.deepEqual(placeOf(doc.id), { head: id, doc: doc.id }); } assert.equal(placeOf('zebra'), undefined); assert.equal(sourceOf('zebra'), undefined);
});

test('each of them says in both languages what it is: a sentence with one word in the colour, and little more', () => {
  for (const [language, told] of Object.entries(TOLD)) {
    assert.deepEqual(Object.keys(told).sort(), [...ALL].sort(), language);
    for (const { id, docs } of all) {
      const { say, text, rows = [] } = told[id]; const where = `${language}, ${id}`; const lines = say.split('\n'); assert.ok(lines.length <= 2 && lines.every((line) => bare(line).length <= 32), `${where}: ${say}`); assert.equal(say.split('*').length, 3, `${where}: one word in the colour`); assert.doesNotMatch(say, /[.]\*?$/m, `${where}: no full stop`);
      const long = text.map(bare).join(' ').length; assert.ok(long <= (docs ? 260 : 440), `${where}: ${long} letters`); for (const one of text) assert.match(bare(one), /[.]$/, where); assert.ok(text.length || rows.length || docs, `${where} says something`);
      for (const { to } of text.flatMap(partsOf)) if (to) assert.ok(to.startsWith('#') ? placeOf(to.slice(1)) : /^\/[a-z]/.test(to), `${where} leads to ${to}`);
    }
  }
  // What is a number in one language is the same number in the other.
  const numbers = ({ text, rows = [] }) => [...text, ...rows.flat()].join(' ').match(/\d[\d.,]*/g)?.map((one) => one.replace(/[.,]/g, '')).sort() ?? []; for (const id of ALL) assert.deepEqual(numbers(TOLD.en[id]), numbers(TOLD['tr-TR'][id]), id);
});

test('a number that is told is one the protocol says', async () => {
  const held = [
    ['numbers', '45261', 'TESTNET.md', 'Chain id `45261`'], ['numbers', '3 seconds', 'TESTNET.md', '| Slot | 3 s'], ['numbers', 'every 5 blocks', 'TESTNET.md', '| Checkpoint | every 5 blocks |'], ['numbers', '15 to 30 seconds', '/README.md', 'about 15 to 30 s'], ['numbers', '1,000 BUD', 'TESTNET.md', '| Minimum validator stake | 1,000 BUD in either lane |'], ['numbers', '100 million BUD', 'TESTNET.md', '| Supply | 100M BUD fixed'], ['numbers', 'none', 'TESTNET.md', '| Block reward | none'],
    ['finality', '15 to 30 seconds', '/README.md', 'about 15 to 30 s'], ['validators', '1,000 BUD', 'TESTNET.md', '1,000 BUD in either lane'], ['shared', '30 percent', 'SHARED_SECURITY.md', '| `max_restaked_share_ppm` | `300_000` |'], ['delegation', '20 percent', 'DELEGATION.md', '200,000 ppm (20 percent)'], ['delegation', 'no fixed yield', 'DELEGATION.md', 'There is no fixed yield'], ['node', 'every hour', 'OPERATIONS.md', '`backup_interval_secs` = 3600'], ['node', 'last 24', 'OPERATIONS.md', '`backup_retention_count` = 24'],
    ['execution', '10 percent', 'EXECUTION.md', '`10%` of base fee burned'], ['limits', '60 million', 'EXECUTION_LIMITS.md', '| Maximum block gas | `60,000,000` |'], ['limits', '15 million', 'EXECUTION_LIMITS.md', '| Maximum single-transaction gas | `15,000,000` |'], ['limits', '512 KiB', 'EXECUTION_LIMITS.md', '| Maximum contract / module bytecode | `512 KiB` |'], ['limits', '8 deep', 'EXECUTION_LIMITS.md', '| Maximum cross-environment call depth | `8` |'], ['proofs', '128 bits', 'pq/RECURSION_PLAN.md', 'at least 128 provable bits'], ['levels', 'four of a committee of five', 'AI_VERIFICATION_LAYER.md', '(`n = 5, k = 4`'],
    ['standards', 'eight at most', 'STANDARDS.md', 'at most eight per hub address'], ['testnet', '72 hours', 'TESTNET.md', 'at least 72 hours ahead'], ['faucet', '100 BUD', 'TESTNET.md', '100 BUD per grant'], ['faucet', '1,000,000 units', 'TESTNET.md', '1 BUD = 1,000,000 units'], ['alone', 'eight validators in lane A', 'TESTNET.md', 'eight lane A validators, eight lane B validators, four PoA authorities, four BFT validators and at least one PoW miner'],
    // What is not open yet, and what is not done yet, is said as well.
    ['shared', 'Still closed on the testnet', 'SHARED_SECURITY.md', 'enabled only on devnet'], ['objects', 'Still closed on the testnet', 'OBJECT_LAYER.md', 'object_layer_is_closed_on_testnet'], ['apps', 'Still closed on the testnet', 'APP_BINDING.md', 'closed on public testnet'], ['parallel', 'Still closed on the testnet', 'PARALLEL_EXECUTION.md', 'closed at launch'], ['what', 'no mainnet', '/README.md', 'There is no mainnet'], ['security', 'no independent audit', 'TESTNET.md', 'No independent audit yet'],
  ];
  const flat = (text) => text.replace(/\s+/g, ' '); for (const [id, told, file, said] of held) { const { text, rows = [] } = TOLD.en[id]; assert.ok([...text.map(bare), ...rows.flat()].join(' ').includes(told), `${id} tells: ${told}`); assert.ok(flat(await readFile(kept(file), 'utf8')).includes(said), `${file} no longer says: ${said}. What ${id} tells has to be looked at again.`); }
});

test('a word leads to what is called so in either language, with its marks or without', () => {
  const ids = (text, said) => find(text, said).map(({ id }) => id);
  assert.deepEqual(ids('sec', inEnglish), ['security', 'policy', 'shared']); assert.deepEqual(ids('g\u00fcven', inTurkish), ['security', 'policy', 'shared']); assert.deepEqual(ids('GUVEN', inTurkish), ids('g\u00fcven', inTurkish));
  // The other language is understood as well, and so is the name of a file.
  assert.ok(ids('a\u011flar', inEnglish).includes('networks')); assert.ok(ids('validator', inTurkish).includes('guide')); assert.deepEqual(ids('rpc', inEnglish).sort(), ['aptos', 'gateways', 'solana']); assert.equal(plain('I\u015e\u0131k \u0130zmir'), 'isik izmir');
  // Several words narrow it down, and what is nowhere is not made up.
  assert.deepEqual(ids('validator guide', inEnglish), ['guide']); assert.deepEqual(ids('zebra', inEnglish), []); assert.deepEqual(ids('  ', inEnglish), []);
  for (const kind of ['phone', 'middle', 'wide']) assert.ok(find('e', inEnglish, most(kind)).length <= most(kind));
});

test('a document says what it speaks of: its headings as GitHub calls them, and its words by how often they are said', () => {
  const { heads, words } = spoken(['# A `node` of its own', '', 'Keys, keys and [more keys](https://example.org/anchor). A key is a key.', '', '```sh', '# no heading at all', 'fenced fenced fenced', '```', '## 1. Keys & backups', '## What it is <!-- claim:X-01 -->', '## 1. Keys & backups', '<!--', '## hidden hidden', '-->', 'Said once.', 'stake '.repeat(8), ...Array.from({ length: 90 }, (_, i) => `n${i}`)].join('\n'));
  assert.deepEqual(heads.split(' '), ['a-node-of-its-own', '1-keys--backups', 'what-it-is-', '1-keys--backups-1']);
  // What is said once is no subject, and neither is what stands between fences or is not to be seen.
  assert.deepEqual(words, ['stake', 'keys', 'backups key', '']);
});

test('where little is called so, the documents that speak of it follow, each at the heading where it does', async () => {
  const files = all.filter(({ file, at }) => file && !at).map(({ file }) => file); const speech = Object.fromEntries(await Promise.all(files.map(async (file) => [file, spoken(await readFile(kept(file), 'utf8'))]))); const told = saidOf(ALL);
  const leads = (text, said = inEnglish, here = {}) => find(text, said, most('wide'), speech, here).map(({ id, at }) => (at ? `${id}#${at}` : id)); const ids = (text, said, here) => leads(text, said, here).map((one) => one.split('#')[0]);
  // What is called so stays first, and alone where it is enough.
  for (const [text, said] of [['sec', inEnglish], ['g\u00fcven', inTurkish], ['valid', inEnglish], ['rpc', inEnglish]]) assert.deepEqual(leads(text, said), find(text, said).map(({ id }) => id)); assert.equal(ids('solana')[0], 'solana'); assert.ok(ids('solana').length <= 3);
  // What nothing is called is said by some of them.
  assert.deepEqual(find('slashing', inEnglish), []); assert.deepEqual(leads('slashing').slice(0, 2).sort(), ['delegation#5-slashing', 'shared#slashing']); assert.equal(leads('backup')[0], 'node#2-backups'); assert.ok(ids('key').length <= 5);
  // In another form, in other words and in the other language.
  assert.deepEqual(leads('backups'), leads('backup')); assert.ok(ids('staking').includes('delegation')); assert.deepEqual(leads('penalty'), leads('slash')); assert.deepEqual(leads('yedek', inTurkish), leads('backup')); assert.deepEqual(leads('\u00f6d\u00fcl', inTurkish), leads('reward'));
  // A whole question is one too, and a word that is nowhere does not stand in its way.
  assert.equal(ids('how to run a node')[0], 'node'); assert.equal(ids('validat\u00f6r nas\u0131l olunur', inTurkish)[0], 'validators'); assert.equal(leads('delegation rewards')[0], 'delegation#4-rewards'); assert.deepEqual(leads('zebra'), []); assert.deepEqual(leads('zebra node'), leads('node'));
  // What can be read here comes before what only its document says, and keeps the heading that was found in it.
  assert.equal(ids('audit', inEnglish, told)[0], 'security'); assert.deepEqual(ids('vault', inEnglish, told), ['bridge', 'networks']); assert.equal(ids('fiyat', inTurkish, told)[0], 'storing'); assert.ok(leads('slashing', inEnglish, told).includes('delegation#5-slashing')); assert.equal(leads('backup', inEnglish, told)[0], 'node#2-backups'); assert.deepEqual(ids('zebra', inEnglish, told), []); for (const id of ALL) assert.ok(told[id].heads, id);
  // Every other word leads to one that the documents say.
  for (const pair of inEnglish('words').flatMap((list) => list.split(', '))) { const [from, to, more] = pair.split(' '); assert.ok(from && to && !more, pair); assert.ok(Object.values(speech).some(({ heads, words }) => [heads.replace(/-/g, ' '), ...words].some((some) => ` ${some}`.includes(` ${to}`))), pair); }
});

test('the map stands as he drew it: round the sparkle, one heading with its own round it, and one of these by itself', () => {
  for (const kind of ['phone', 'middle', 'wide']) {
    const inside = ([x, y]) => assert.ok(x > 0 && x < 100 && y > 0 && y < 100, `${kind}: ${x}, ${y}`); const closed = plan(kind); assert.equal(closed.ring.length, SUBJECTS.length); closed.ring.forEach(inside); assert.deepEqual([closed.docs, closed.found, closed.size], [[], [], 1]);
    // They follow one another the way a clock goes, from above.
    const turns = closed.ring.map(([x, y]) => (Math.atan2(x - closed.root[0], closed.root[1] - y) * 180) / Math.PI).map((turn, i) => (i ? (turn + 360) % 360 : turn)); assert.deepEqual([...turns].sort((a, b) => a - b), turns);
    for (const { id, docs } of SUBJECTS) {
      const mine = SUBJECTS.findIndex((one) => one.id === id); const wide = kind === 'wide';
      // One that is read stands on the left, above its words, and what it came from on its right: nothing else is over there.
      const reads = (name, from) => {
        const read = plan(kind, id, null, name); const at = docs ? read.docs[docs.findIndex((one) => one.id === name)] : read.ring[mine]; assert.ok(at[0] < 5 && at[2] === 1 && at[1] < 30, `${kind}, ${name}: ${at}`); const rest = [...(docs ? read.docs : read.ring), ...(docs ? [read.ring[mine]] : [read.root])].filter((one) => one && one !== at); rest.forEach((one) => { inside(one); assert.ok(one[0] > 60, `${kind}, ${name}: ${one}`); });
        assert.equal(rest.length, wide ? (docs ?? SUBJECTS).length : 1); assert.ok(read.root[0] > (docs ? read.ring[mine][0] : 60)); assert.ok(read.size <= from.size); assert.deepEqual(read.found, []); if (docs) assert.equal(read.ring.filter(Boolean).length, 1);
      };
      if (!docs) { reads(id, { size: 1 }); continue; }
      const open = plan(kind, id); open.docs.forEach(inside); assert.equal(open.docs.length, docs.length); assert.equal(new Set(open.docs.map(String)).size, docs.length); const at = open.ring[mine]; inside(at); assert.ok(at[1] > open.root[1], 'below the sparkle'); assert.ok(open.size < 1);
      // Only a wide page has room for the rest beside it: above on the right.
      assert.equal(open.ring.filter(Boolean).length, wide ? SUBJECTS.length : 1); if (wide) assert.ok(open.root[0] > 70 && at[0] < 30); for (const doc of docs) reads(doc.id, open);
    }
    const found = plan(kind, null, most(kind)); assert.equal(found.found.length, most(kind)); assert.ok(found.ring.every((one) => one === null)); assert.ok(found.found[0][1] < found.root[1], 'the best stands above, beside the words');
  }
});
