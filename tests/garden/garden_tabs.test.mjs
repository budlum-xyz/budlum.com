/** The tabs: two at most are seen, a button closes all that came out of it, and an arrow uncovers the one behind. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { BEGIN, FIRST, HOME, KINDS, closed, opened, plan, pressed, read, seen, write } from '../../src/garden/tabs.ts';

const names = (tabs) => tabs.map((tab) => tab.kind + (tab.rest ? `=${tab.rest}` : ''));
const shown = (tabs) => { const { l, r } = seen(tabs); return [l?.kind ?? null, r?.kind ?? null]; };
const chat = (rest) => ({ kind: 'chat', rest }); const list = { kind: 'chats', rest: '' };

test('garden_no_more_than_two_tabs_are_seen', () => {
  let tabs = pressed([], 'd'); assert.deepEqual(shown(tabs), ['chats', null], 'the first stands beside its button');
  tabs = opened(tabs, chat('1'), list); assert.deepEqual(shown(tabs), ['chats', 'chat']);
  tabs = pressed(tabs, 's'); tabs = pressed(tabs, 'q'); assert.equal(tabs.length, 4);
  // Four are open, the two that came last are seen, and the others lie behind them.
  const { l, r } = seen(tabs); assert.deepEqual(new Set([l.kind, r.kind]), new Set(['wallet', 'search']));
});

test('garden_arrow_closes_a_tab_and_the_one_behind_is_there', () => {
  let tabs = pressed([], 'd'); for (const next of ['1', '2']) tabs = opened(tabs, chat(next), list); tabs = pressed(tabs, 's');
  const before = seen(tabs); const behind = tabs.filter((tab) => tab.side === before.last.side).at(-2);
  tabs = closed(tabs, before.last); assert.ok(!names(tabs).includes('wallet'), 'it is closed, not folded'); assert.deepEqual(seen(tabs)[before.last.side], behind, 'the one it lay on is there again');
  // One after another they all go, and two are seen as long as there are two.
  while (tabs.length) { const { l, r, last } = seen(tabs); if (tabs.length > 1) assert.ok(l && r, names(tabs).join(' ')); tabs = closed(tabs, last); }
  assert.deepEqual(shown(tabs), [null, null]);
});

test('garden_button_closes_all_that_came_out_of_it', () => {
  let tabs = pressed([], 'd'); for (const next of ['1', '2', '3']) tabs = opened(tabs, chat(next), list);
  // A member reached from a chat belongs to the same button, however far the way led; what another button opened does not.
  tabs = opened(tabs, { kind: 'member', rest: '0xab' }, chat('3')); assert.equal(tabs.at(-1).by, 'd'); tabs = pressed(tabs, 's'); assert.equal(tabs.length, 6);
  tabs = pressed(tabs, 'd'); assert.deepEqual(names(tabs), ['wallet']); assert.deepEqual(pressed(tabs, 's'), []);
  // The next press opens it from the beginning.
  assert.deepEqual(names(pressed([], 'd')), ['chats']);
});

test('garden_each_button_opens_its_own_first_tab', () => {
  for (const [by, kind] of Object.entries(FIRST)) { const [tab] = pressed([], by); assert.equal(tab.kind, kind); assert.equal(HOME[kind], by); }
  // What is opened in a garden belongs to the button of the gardens, and comes beside it.
  const words = opened(BEGIN, { kind: 'words', rest: '3' }, { kind: 'garden', rest: '' }); assert.equal(words.at(-1).by, 'b'); assert.equal(words.at(-1).side, 'l'); assert.deepEqual(shown(words), ['words', 'garden']); assert.deepEqual(pressed(words, 'b'), []);
});

test('garden_begins_with_the_gardens_and_the_one_that_was_open', () => {
  // There is no first page: a garden is a group, and stands in a tab like everything else.
  for (const hash of ['', '#', '#paired=abc']) assert.deepEqual(shown(read(hash)), ['gardens', 'garden'], hash); assert.deepEqual(read('#/'), [], 'and all of it can be closed');
});

test('garden_tabs_are_the_address_of_the_page', () => {
  let tabs = pressed([], 'd'); tabs = opened(tabs, chat('0xab/1'), list); assert.deepEqual(read(write(tabs)), tabs); assert.match(write(tabs), /^#\/l\.d\.chats\/r\.d\.chat=0xab%2F1$/);
  // Without a place and a button each says where it goes by itself.
  assert.deepEqual(read('#/wallet/chats'), read(write(read('#/wallet/chats')))); assert.deepEqual(shown(read('#/wallet/chats')), ['wallet', 'chats']);
  // What it does not know, says twice or cannot read opens nothing.
  assert.deepEqual(names(read('#/pinned/wallet/wallet/chat=%E0%A4%A/x.d.chats/l.z.chats/<b>')), ['wallet']);
  for (const kind of KINDS) assert.equal(read(`#/${kind}`)[0].kind, kind);
});

test('garden_tabs_stand_on_whole_cells_at_every_size', () => {
  for (let width = 320; width <= 3440; width += 20) for (const height of [568, 844, 900, 1440]) {
    const one = plan(width, height); const where = `${width} by ${height}: ${JSON.stringify(one)}`;
    // The cells fit the window: none is cut at an edge, and none is drawn out by more than a little.
    assert.ok(Math.abs(one.cell * one.columns - width) < 1e-6 && Math.abs(one.row * one.rows - height) < 1e-6, where); assert.ok(one.columns % 2 === 0, where); assert.ok(one.cell >= 20 && one.cell <= 55 && Math.abs(one.row / one.cell - 1) < 0.05, where);
    // Every edge of a tab is a line of the grid. One that stands alone may be half a cell off, to stand in the middle.
    for (const value of [one.left, one.right, one.wide, one.top, one.tall]) assert.ok(Number.isInteger(value), where); assert.ok(Number.isInteger(one.middle * 2), where);
    if (one.phone) { assert.deepEqual([one.one, one.wide, one.left], [true, one.columns, 0]); continue; }
    // The buttons have the four columns on the left, and two tabs do not touch.
    assert.ok(one.left >= 4 && one.right + one.wide <= one.columns && one.top + one.tall <= one.rows, where); if (!one.one) assert.ok(one.right - one.left - one.wide >= 1 && one.wide >= 16, where);
  }
  // The page of the design is sixty-four cells wide; a tab is twenty of them, and there are two between the tabs.
  const design = plan(3840, 2160); assert.deepEqual([design.columns, design.rows, design.cell].map(Math.round), [128, 72, 30], 'on a very large window the cells stay small');
  const page = plan(1440, 900); assert.deepEqual([page.columns, page.left, page.right, page.wide, page.middle], [64, 11, 33, 20, 22]);
});
