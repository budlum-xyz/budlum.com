/** The tabs: two at most are seen, a button closes all that came out of it, and an arrow uncovers the one behind. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { drawOut, frames, highTo, LEAST_HIGH, leastOf } from '../../src/garden/columns.ts';
import { FIRST, HOME, KINDS, OWNERS, apart, closed, columnsOf, halves, nameOf, opened, pair, parts, plan, pressed, put, read, stays, write } from '../../src/garden/tabs.ts';

const names = (tabs) => tabs.map(nameOf);
/** What stands on a wide screen: the last two, the newest on the right. */
const shown = (tabs) => names(tabs.slice(-2));
const chat = (rest) => ({ kind: 'chat', rest }); const list = { kind: 'chats', rest: '' };

test('garden_newest_tab_is_on_the_right_and_the_one_before_it_on_the_left', () => {
  let tabs = pressed([], 'd'); assert.deepEqual(shown(tabs), ['chats']);
  tabs = opened(tabs, chat('1'), list); assert.deepEqual(shown(tabs), ['chats', 'chat=1']);
  tabs = pressed(tabs, 's'); assert.deepEqual(shown(tabs), ['chat=1', 'wallet']); tabs = pressed(tabs, 'q'); assert.deepEqual(shown(tabs), ['wallet', 'search']);
  // What is behind them is still there, in the order it came.
  assert.deepEqual(names(tabs), ['chats', 'chat=1', 'wallet', 'search']);
  // Opened again it comes to the front; there is only one of it.
  tabs = opened(tabs, { kind: 'wallet', rest: '' }); assert.deepEqual(names(tabs), ['chats', 'chat=1', 'search', 'wallet']);
});

test('garden_what_is_opened_out_of_a_tab_stands_beside_it', () => {
  // One chat after another out of the same list: the list stays, and the chat beside it is another one.
  let tabs = pressed([], 'd'); for (const next of ['1', '2', '3']) tabs = opened(tabs, chat(next), list); assert.deepEqual(names(tabs), ['chats', 'chat=3']);
  tabs = opened(tabs, { kind: 'person', rest: '0xab' }, chat('3')); assert.deepEqual(names(tabs), ['chats', 'chat=3', 'person=0xab']);
  tabs = opened(tabs, chat('1'), list); assert.deepEqual(names(tabs), ['chats', 'chat=1'], 'what came out of the other one goes with it');
});

test('garden_arrow_closes_a_tab_and_the_one_behind_is_there', () => {
  let tabs = pressed([], 'd'); tabs = opened(tabs, chat('1'), list); tabs = pressed(tabs, 's'); assert.deepEqual(shown(tabs), ['chat=1', 'wallet']);
  // The right one goes: what was on the left is on the right again, and the hidden one on the left.
  tabs = closed(tabs, { kind: 'wallet', rest: '' }); assert.deepEqual(shown(tabs), ['chats', 'chat=1']);
  // The left one goes: the right one stays where it is.
  assert.deepEqual(shown(closed(tabs, list)), ['chat=1']);
  while (tabs.length) tabs = closed(tabs, tabs.at(-1)); assert.deepEqual(tabs, []);
});

test('garden_button_closes_all_that_came_out_of_it', () => {
  let tabs = pressed([], 'd'); tabs = opened(tabs, chat('1'), list);
  // Somebody reached from a chat belongs to the same button, however far the way led; what another button opened does not.
  tabs = opened(tabs, { kind: 'person', rest: '0xab' }, chat('1')); assert.equal(tabs.at(-1).by, 'd'); tabs = opened(tabs, { kind: 'wallet', rest: '' }, { kind: 'person', rest: '0xab' }); assert.equal(tabs.at(-1).by, 'd', 'the wallet as well, when it was reached from there');
  tabs = pressed(tabs, 'b'); tabs = pressed(tabs, 'd'); assert.deepEqual(names(tabs), ['mix']); assert.deepEqual(pressed(tabs, 'b'), []);
  // The next press opens it from the beginning.
  assert.deepEqual(names(pressed([], 'd')), ['chats']);
});

test('garden_each_button_opens_its_own_first_tab', () => {
  assert.deepEqual(Object.keys(FIRST), [...OWNERS]);
  for (const [by, kind] of Object.entries(FIRST)) { const [tab] = pressed([], by); assert.equal(tab.kind, kind); assert.equal(HOME[kind], by); }
  // B is the mix, U is oneself, and the groups are in D with everybody one speaks with.
  assert.deepEqual([FIRST.b, FIRST.u, FIRST.d, HOME.group], ['mix', 'me', 'chats', 'd']);
});

test('garden_begins_bare', () => { for (const hash of ['', '#', '#/', '#paired=abc', '#invite=abc']) assert.deepEqual(read(hash), [], hash); });

test('garden_tabs_are_the_address_of_the_page', () => {
  let tabs = pressed([], 'd'); tabs = opened(tabs, chat(pair('0xab', '0x1/2')), list); assert.deepEqual(read(write(tabs)), tabs); assert.equal(write(tabs), '#/d.chats/d.chat=0xab.0x1%2F2'); assert.deepEqual(parts('0xab.0x1/2'), ['0xab', '0x1/2']);
  // Without a button each belongs to its own.
  assert.deepEqual(read('#/wallet/chats'), read(write(read('#/wallet/chats'))));
  // What it does not know, says twice or cannot read opens nothing.
  assert.deepEqual(names(read('#/pinned/wallet/wallet/chat=%E0%A4%A/x.chats/<b>')), ['wallet']);
  for (const kind of KINDS) assert.equal(read(`#/${kind}`)[0].kind, kind);
  // Nobody goes further back than twelve.
  assert.equal(read(`#/${Array.from({ length: 30 }, (_, i) => `chat=${i}`).join('/')}`).length, 12);
});

test('garden_tabs_stand_on_whole_cells_at_every_size', () => {
  for (let width = 320; width <= 3440; width += 20) for (const height of [568, 844, 900, 1440]) {
    const one = plan(width, height); const where = `${width} by ${height}: ${JSON.stringify(one)}`;
    // The cells fit the window: none is cut at an edge, and none is drawn out by more than a little.
    assert.ok(Math.abs(one.cell * one.columns - width) < 1e-6 && Math.abs(one.row * one.rows - height) < 1e-6, where); assert.ok(one.columns % 2 === 0, where); assert.ok(one.cell >= 17 && one.cell <= 39 && Math.abs(one.row / one.cell - 1) < 0.05, where);
    // Every edge of a tab and of a button is a line of the grid.
    for (const value of [one.left, one.right, one.wide, one.top, one.tall, ...Object.values(one.keys).flat()]) assert.ok(Number.isInteger(value), where);
    assert.ok(one.right + one.wide <= one.columns && one.top + one.tall <= one.rows, where);
    // No button stands on another one, or on a tab.
    const keys = Object.values(one.keys); for (const [i, [c, r]] of keys.entries()) { assert.ok(c >= 0 && r >= 0 && c + 2 <= one.columns && r + 2 <= one.rows, where); for (const [x, y] of keys.slice(i + 1)) assert.ok(Math.abs(c - x) >= 2 || Math.abs(r - y) >= 2, where); }
    if (one.phone) { assert.deepEqual([one.one, one.wide, one.left], [true, one.columns - 2, 1]); assert.ok(one.top >= one.keys.s[1] + 2 && one.top + one.tall <= one.keys.b[1], where); continue; }
    assert.ok(one.left >= 7, where); if (!one.one) { assert.ok(one.right - one.left - one.wide === 2 && one.wide * one.cell >= 356, where); }
  }
  // The page of the design: sixty-four cells, two tabs of eighteen with two between them.
  const design = plan(1920, 1080); assert.deepEqual([design.columns, design.rows, design.cell, design.left, design.right, design.wide], [64, 36, 30, 13, 33, 18]);
  // A phone of the design: eighteen cells, and B, U and D with one between them in the middle below.
  const phone = plan(390, 845); assert.deepEqual([phone.columns, phone.rows, phone.keys.b[0], phone.keys.u[0], phone.keys.d[0]], [18, 39, 5, 8, 11]);
});

const columns = (tabs) => columnsOf(tabs).map((one) => names(one).join('+')); const one = (kind, rest = '') => ({ kind, rest });
test('garden_a_tab_is_put_under_another_and_is_waited_for_there', () => {
  // Of the two that are seen one goes under the other: the next that waits comes beside them, and the column stays on its side.
  let tabs = read('#/d.chats/d.group=a/s.wallet/q.search'); tabs = put(tabs, one('search'), one('wallet'), 1); assert.deepEqual(columns(tabs), ['chats', 'wallet+search', 'group=a']); assert.equal(write(tabs), '#/d.chats/s.wallet/+q.search/d.group=a'); assert.deepEqual(read(write(tabs)), tabs);
  // Over it, and into the column on the other side, as many as one likes.
  assert.deepEqual(columns(put(read('#/d.chats/s.wallet/q.search'), one('search'), one('wallet'), 0)), ['search+wallet', 'chats']); const more = put(tabs, one('search'), one('group', 'a'), 1); assert.deepEqual(columns(more), ['chats', 'wallet', 'group=a+search']); assert.deepEqual(columns(put(more, one('wallet'), one('group', 'a'), 2)), ['chats', 'group=a+search+wallet']);
  // Nothing comes under a tab by itself: what is opened stands beside, and the next one that waits comes only when all of a column is closed.
  const next = opened(tabs, { ...one('mix'), by: 'b' }); assert.deepEqual(columns(next), ['chats', 'wallet+search', 'group=a', 'mix']); const left = stays(tabs, closed(tabs, one('wallet'))); assert.deepEqual(columns(left), ['chats', 'search', 'group=a']); assert.deepEqual(columns(stays(left, closed(left, one('search')))), ['chats', 'group=a']);
  // Beside it again, and a phone has one place for each.
  const last = read('#/d.chats/s.wallet/+q.search'); assert.deepEqual(columns(apart(last, one('search'), 'r')), ['chats', 'wallet', 'search']); assert.deepEqual(columns(apart(last, one('search'), 'l')), ['chats', 'search', 'wallet']); assert.equal(columnsOf(tabs, true).length, 4);
});

test('garden_a_made_column_keeps_its_side_when_the_other_one_is_closed', () => {
  const tabs = read('#/b.mix/d.chats/+d.group=a/s.wallet'); assert.deepEqual(columns(stays(tabs, closed(tabs, one('wallet')))), ['chats+group=a', 'mix']); const many = Array.from({ length: 20 }, (_, i) => one('chat', String(i))).reduce((all, next) => opened(all, { ...next, by: 'd' }), []); assert.ok(many.length <= 12);
});

test('garden_the_game_of_a_group_stands_before_the_page_and_the_page_waits', () => {
  const tabs = read('#/d.group=a/d.land=a/d.group=a/q.chat=a.@0x1/q.person=a.0x1'); const { page, land, inside } = halves(tabs); assert.deepEqual(names(page), ['group=a']); assert.equal(nameOf(land), 'land=a'); assert.deepEqual(names(inside), ['group=a', 'chat=a.@0x1', 'person=a.0x1']); assert.deepEqual(read(write(tabs)), tabs); assert.deepEqual(halves(read('#/d.chats')).inside, []);
});

test('garden_a_column_is_drawn_cube_by_cube_and_the_other_gives_way', () => {
  const wide = plan(1920, 1080); const l = [one('chats')]; const r = [one('group', 'a')]; const now = frames(wide, l, r, new Map()); assert.deepEqual(now, { l: { column: wide.left, wide: wide.wide }, r: { column: wide.right, wide: wide.wide } }); const least = leastOf(wide);
  const more = drawOut(wide, now, 'r', 'l', now.r.column - 5, true); assert.equal(more.over, false); assert.equal(more.frames.r.wide, now.r.wide + 5); assert.ok(more.frames.l.column + more.frames.l.wide + 2 <= more.frames.r.column); assert.equal(more.frames.r.column + more.frames.r.wide, now.r.column + now.r.wide);
  // All the way: it has the page for itself, and the buttons stay free.
  const all = drawOut(wide, now, 'r', 'l', 0, true); assert.equal(all.over, true); assert.equal(all.frames.l, null); assert.ok(all.frames.r.column >= 7); const slim = drawOut(wide, now, 'l', 'r', now.l.column + 1, true); assert.equal(slim.frames.l.wide, least);
  assert.equal(highTo(wide, 3, 20), 17); assert.equal(highTo(wide, 3, 4), LEAST_HIGH); assert.equal(highTo(wide, 3, 999), wide.rows * 3);
});
