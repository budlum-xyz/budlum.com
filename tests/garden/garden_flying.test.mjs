import assert from 'node:assert/strict';
import test from 'node:test';
import { became } from '../../src/garden/flying.ts';

const flies = (key, text, more = {}) => ({ key, kind: 'text', text, before: new Set(), joined: false, sent: false, failed: null, to: null, file: null, ...more });
const is = (id, text, more = {}) => ({ id, sender: 'rosa', mine: true, at: 0, kind: 'text', text, type: '', bytes: 0, waiting: false, session: 's', ...more });
// Another session of the same two comes first in the chat now: its messages have other names, and stand where they stood.
test('garden_what_was_there_before_is_not_taken_for_what_did_not_go', () => {
  const said = { mine: true, kind: 'text', text: 'Come over', to: null }; const flies = { key: 1, kind: 'text', text: 'Come over', to: null, before: new Set(['0x2/a-0']), file: null };
  assert.deepEqual([...became([flies], [{ ...said, id: 'a-9223372036854775808', place: '0x2/a-0' }])], []);
  assert.equal(became([flies], [{ ...said, id: 'a-1', place: '0x2/a-1' }]).get(1)?.id, '0x2/a-1');
});
const ids = (some, messages) => [...became(some, messages)].map(([key, { id, sure }]) => [key, id, sure]);

test('garden_a_message_is_told_from_one_that_begins_the_same', () => {
  const long = 'x'.repeat(100); const some = [flies(1, `${long}A`, { failed: 'node' }), flies(2, `${long}B`)];
  assert.deepEqual(ids(some, [is('b', `${long}B`)]), [[2, 'b', true]]);
});

test('garden_the_same_words_to_another_message_are_another_answer', () => {
  const some = [flies(1, 'Yes', { to: 'x', failed: 'node' }), flies(2, 'Yes', { to: 'y' })];
  assert.deepEqual(ids(some, [is('b', 'Yes', { to: 'y' })]), [[2, 'b', true]]);
  assert.deepEqual(ids([flies(1, 'Yes')], [is('b', 'Yes')]), [[1, 'b', true]], 'one that answers nothing');
});

test('garden_a_file_is_known_by_the_name_the_app_keeps', () => {
  const file = (key, text) => flies(key, text, { kind: 'file' }); const kept = (id, text) => is(id, text, { kind: 'file' });
  assert.deepEqual(ids([file(1, ' a  b.pdf')], [kept('b', 'a b.pdf')]), [[1, 'b', true]]);
  assert.deepEqual(ids([file(1, 'a.pdf'), file(2, 'a.pdf')], [kept('b', 'a.pdf')]), [[1, 'b', false]], 'two of one name');
  assert.deepEqual(ids([file(1, 'a.pdf')], [is('b', 'a.pdf', { kind: 'file', mine: false })]), []);
});
