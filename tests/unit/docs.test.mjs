/** The docs: what is on the map, what a word leads to, and where everything stands. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { find, most, plain, plan, SUBJECTS, subjectOf } from '../../src/lib/docs.ts';
import { spoken } from '../../src/lib/docs-words.ts';

const root = new URL('../../', import.meta.url);
const words = async (language) => JSON.parse(await readFile(new URL(`src/garden/l10n/${language}/strings.json`, root), 'utf8'));
const [en, tr] = await Promise.all(['en', 'tr-TR'].map(words)); const all = SUBJECTS.flatMap((one) => [{ ...one, of: null }, ...(one.docs ?? []).map((doc) => ({ ...doc, of: one.id }))]);
const inEnglish = (name) => [en[`docs.${name}`], tr[`docs.${name}`]]; const inTurkish = (name) => [tr[`docs.${name}`], en[`docs.${name}`]];

test('every document of the map is one of the protocol, and has a name in both languages', async () => {
  assert.equal(new Set(all.map(({ id }) => id)).size, all.length, 'no name is given twice');
  for (const { id, file, docs, whole } of all) {
    assert.equal(Boolean(file), !docs, `${id} is a document or has some`); if (file) await access(new URL(`protocol/docs/${file}`, root));
    for (const name of whole ? [id, `${id}.whole`] : [id]) for (const said of inEnglish(name)) assert.ok(said?.trim() && said.length <= 22, `${name}: ${said}`);
  }
  for (const { id, docs } of SUBJECTS) { assert.equal(subjectOf(id)?.id, docs ? id : undefined); assert.ok(!docs || docs.length > 1, `${id} has more than one`); }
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
  const files = all.filter(({ file }) => file).map(({ file }) => file); const speech = Object.fromEntries(await Promise.all(files.map(async (file) => [file, spoken(await readFile(new URL(`protocol/docs/${file}`, root), 'utf8'))])));
  const leads = (text, said = inEnglish) => find(text, said, most('wide'), speech).map(({ id, at }) => (at ? `${id}#${at}` : id)); const ids = (text, said) => leads(text, said).map((one) => one.split('#')[0]);
  // What is called so stays first, and alone where it is enough.
  for (const [text, said] of [['sec', inEnglish], ['g\u00fcven', inTurkish], ['valid', inEnglish], ['rpc', inEnglish]]) assert.deepEqual(leads(text, said), find(text, said).map(({ id }) => id)); assert.equal(ids('solana')[0], 'solana'); assert.ok(ids('solana').length <= 3);
  // What nothing is called is said by some of them.
  assert.deepEqual(find('slashing', inEnglish), []); assert.deepEqual(leads('slashing').slice(0, 2).sort(), ['delegation#5-slashing', 'shared#slashing']); assert.equal(leads('backup')[0], 'node#2-backups'); assert.ok(ids('key').length <= 5);
  // In another form, in other words and in the other language.
  assert.deepEqual(leads('backups'), leads('backup')); assert.ok(ids('staking').includes('delegation')); assert.deepEqual(leads('penalty'), leads('slash')); assert.deepEqual(leads('yedek', inTurkish), leads('backup')); assert.deepEqual(leads('\u00f6d\u00fcl', inTurkish), leads('reward'));
  // A whole question is one too, and a word that is nowhere does not stand in its way.
  assert.equal(ids('how to run a node')[0], 'node'); assert.equal(ids('validat\u00f6r nas\u0131l olunur', inTurkish)[0], 'validators'); assert.equal(leads('delegation rewards')[0], 'delegation#4-rewards'); assert.deepEqual(leads('zebra'), []); assert.deepEqual(leads('zebra node'), leads('node'));
  // Every other word leads to one that the documents say.
  for (const pair of inEnglish('words').flatMap((list) => list.split(', '))) { const [from, to, more] = pair.split(' '); assert.ok(from && to && !more, pair); assert.ok(Object.values(speech).some(({ heads, words }) => [heads.replace(/-/g, ' '), ...words].some((some) => ` ${some}`.includes(` ${to}`))), pair); }
});

test('the map stands as he drew it: round the sparkle, and one heading with its own round it', () => {
  for (const kind of ['phone', 'middle', 'wide']) {
    const inside = ([x, y]) => assert.ok(x > 0 && x < 100 && y > 0 && y < 100, `${kind}: ${x}, ${y}`); const closed = plan(kind); assert.equal(closed.ring.length, SUBJECTS.length); closed.ring.forEach(inside); assert.deepEqual([closed.docs, closed.found, closed.size], [[], [], 1]);
    // They follow one another the way a clock goes, from above.
    const turns = closed.ring.map(([x, y]) => (Math.atan2(x - closed.root[0], closed.root[1] - y) * 180) / Math.PI).map((turn, i) => (i ? (turn + 360) % 360 : turn)); assert.deepEqual([...turns].sort((a, b) => a - b), turns);
    for (const { id, docs } of SUBJECTS) {
      if (!docs) { assert.deepEqual(plan(kind, id), closed, 'one document opens by itself'); continue; }
      const open = plan(kind, id); open.docs.forEach(inside); assert.equal(open.docs.length, docs.length); assert.equal(new Set(open.docs.map(String)).size, docs.length); const at = open.ring[SUBJECTS.findIndex((one) => one.id === id)]; inside(at); assert.ok(at[1] > open.root[1], 'below the sparkle'); assert.ok(open.size < 1);
      // Only a wide page has room for the rest beside it: above on the right.
      assert.equal(open.ring.filter(Boolean).length, kind === 'wide' ? SUBJECTS.length : 1); if (kind === 'wide') assert.ok(open.root[0] > 70 && at[0] < 30);
    }
    const found = plan(kind, null, most(kind)); assert.equal(found.found.length, most(kind)); assert.ok(found.ring.every((one) => one === null)); assert.ok(found.found[0][1] < found.root[1], 'the best stands above, beside the words');
  }
});
