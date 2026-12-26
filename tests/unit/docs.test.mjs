/** The docs: what is on the map, what a word leads to, and where everything stands. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { find, most, plain, plan, SUBJECTS, subjectOf } from '../../src/lib/docs.ts';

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
