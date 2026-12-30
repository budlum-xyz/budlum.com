/** Everybody in the game sees everybody, whoever has a way to whom: src/garden/carry.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { apart, Carry, MOST } from '../../src/garden/carry.ts';
import { chance } from '../../src/soon/math.ts';
import { lean, read, shortOf, write } from '../../src/soon/state.ts';

const idOf = (n) => `0x${createHash('sha256').update(`member ${n}`).digest('hex')}`;
const still = { who: 0, air: false, held: false, x: 0, y: 0, z: 0, yaw: 0, speed: 0, leaps: 0, deeds: 0, act: null, gifts: [], clock: 12 };
const blows = Array.from({ length: 2 }, (_, n) => ({ n, kind: 'card', ago: 0.2, to: null, from: [1, 2, 3], at: [4, 5, 6], bend: 0 }));
const duel = { life: 40, round: 0, carries: 0, tries: 0, blows, stuck: [], raised: Array.from({ length: 60 }, (_, c) => ({ c, r: 0, high: 5, ago: 1 })) };

/**
 * A garden of pages: `ways` says who has a way to whom. Each app hands on the
 * last thing its page said, as garden/ffi/src/lane.rs has it, and it takes a
 * while until that is there.
 */
function game(many, ways, { late = () => 40, walks = () => true, old = () => false, seed = 7 } = {}) {
  let t = 1000; const luck = chance(seed); const post = []; let bytes = 0; let longest = 0; const finds = new Map(Array.from({ length: many }, (_, n) => [shortOf(idOf(n)), idOf(n)]));
  const pages = Array.from({ length: many }, (_, n) => {
    const page = { n, sees: new Map(), left: [], next: luck() * 100, here: true, hidden: false, x: 0 };
    page.carry = new Carry(idOf(n), { hear: (id, state) => page.sees.set(id, { at: t, state: read(state) }), left: (id) => { page.sees.delete(id); page.left.push(id); }, find: (short) => finds.get(short) ?? null, say: (body) => page.says(body) }, () => t, () => 1.8e12 + t + n * 777);
    page.says = (body) => { page.last = body.slice(); longest = Math.max(longest, body.length); for (const to of ways(n)) { bytes += body.length; post.push({ at: t + late(n, to) * (0.8 + luck() * 0.4), to, from: n, body: body.slice() }); } };
    return page;
  });
  const run = (ms) => {
    const end = t + ms;
    for (; t < end; t += 10) {
      const now = []; for (let i = post.length - 1; i >= 0; i--) if (post[i].at <= t) { now.push(post[i]); post[i] = post[post.length - 1]; post.pop(); }
      now.sort((a, b) => a.at - b.at); for (const { to, from, body } of now) { const page = pages[to]; if (!page.here || !ways(from).includes(to)) continue; if (body === 'left') page.carry.gone(idOf(from)); else if (old(to)) page.sees.set(idOf(from), { at: t, state: read(body) }); else page.carry.came(idOf(from), body); }
      for (const page of pages) {
        // The app says again what a page behind another one said last, as lane.rs has it.
        if (page.here && page.hidden && page.last && t % 3000 < 10) page.says(page.last);
        if (!page.here || page.hidden || t < page.next) continue; const goes = walks(page.n); page.next = t + (goes || (!old(page.n) && page.carry.busy) ? 100 : 400); if (goes) page.x = t / 100; const state = write({ ...still, x: page.x, speed: goes ? 60 : 0, ...(page.fights && { duel }) }); if (old(page.n)) page.says(state); else page.carry.say(state);
      }
    }
  };
  const goes = (n) => { pages[n].here = false; pages[n].carry.end(); for (const to of ways(n)) post.push({ at: t + 20, to, from: n, body: 'left' }); };
  return { pages, run, goes, now: () => t, sent: () => { const was = bytes; bytes = 0; return was; }, longest: () => longest };
}
const see = (page, all) => all.filter((other) => other.here && other !== page && !page.sees.has(idOf(other.n))).length;

test('garden_three_of_whom_two_cannot_reach_each_other_all_see_each_other', () => {
  const ways = [[1], [0, 2], [1]]; const { pages, run, goes, now } = game(3, (n) => ways[n]); run(3000);
  for (const page of pages) assert.equal(see(page, pages), 0, `${page.n} misses somebody`);
  // They walk on, and are seen where they are: not half a second ago.
  for (let i = 0; i < 100; i++) { run(50); for (const [a, b] of [[0, 2], [2, 0]]) { const late = pages[b].x - pages[a].sees.get(idOf(b)).state.x; assert.ok(late < 4, `${late * 100} ms`); assert.ok(now() - pages[a].sees.get(idOf(b)).at < 400); } }
  // Whoever leaves is gone for both, also for whom they had no way to, and does not come back.
  goes(2); run(400); assert.ok(!pages[1].sees.has(idOf(2)) && !pages[0].sees.has(idOf(2))); run(6000); assert.ok(!pages[0].sees.has(idOf(2)) && pages[0].sees.has(idOf(1))); assert.equal(pages[0].left.length, 1);
});

test('garden_whoever_stands_between_two_carries_them_also_when_they_stand_still_or_look_elsewhere', () => {
  const ways = [[1], [0, 2], [1]]; const { pages, run, now } = game(3, (n) => ways[n], { walks: (n) => n !== 1 }); run(3000); let worst = 0; for (let i = 0; i < 60; i++) { run(50); worst = Math.max(worst, now() - pages[0].sees.get(idOf(2)).at); } assert.ok(worst < 350, `${worst} ms`);
  pages[1].hidden = true; run(1000); worst = 0; for (let i = 0; i < 100; i++) { run(50); worst = Math.max(worst, now() - pages[0].sees.get(idOf(2)).at); } assert.ok(worst < 400, `${worst} ms`); assert.ok(pages[2].sees.has(idOf(0)));
});

test('garden_among_those_who_all_hear_each_other_nobody_is_carried', () => {
  const others = (n) => [0, 1, 2, 3, 4].filter((one) => one !== n); const { run, sent } = game(5, others); run(3000); sent(); run(5000); const each = sent() / (5 * 4 * 5 * 10); const alone = write({ ...still, speed: 60 }).length;
  assert.ok(each < alone + 14, `${each} bytes for ${alone}`);
});

test('garden_a_way_that_is_lost_takes_nobody_out_of_the_game', () => {
  let cut = false; const { pages, run } = game(3, (n) => [0, 1, 2].filter((one) => one !== n && !(cut && n !== 1 && one !== 1))); run(3000); cut = true; run(9000);
  // The app says so when nothing was heard for ten seconds.
  pages[0].carry.gone(idOf(2)); assert.equal(pages[0].left.length, 0); run(3000); assert.equal(see(pages[0], pages), 0); assert.equal(see(pages[2], pages), 0); cut = false; run(3000); assert.equal(see(pages[0], pages), 0);
});

test('garden_whose_page_is_behind_another_one_is_still_there_for_everybody', () => {
  // Five in a row, over ways as slow as they get: the last one looks elsewhere, and the first one is told every three seconds that they are there.
  const { pages, run, now } = game(5, (n) => [n - 1, n + 1].filter((one) => one >= 0 && one < 5), { late: () => 300 }); run(6000); pages[4].hidden = true; run(3000); let worst = 0;
  for (let i = 0; i < 300; i++) { run(100); for (const page of pages.slice(0, 4)) worst = Math.max(worst, now() - page.sees.get(idOf(4)).at); } assert.ok(worst < 8000, `${worst} ms`); assert.ok(pages.every((page) => !page.left.length));
  // Back again they are followed as before.
  pages[4].hidden = false; run(3000); assert.ok(pages[4].x - pages[0].sees.get(idOf(4)).state.x < 25);
});
test('garden_word_of_somebody_who_is_gone_does_not_go_round_for_ever', () => {
  // Eight in a ring with slow ways: one falls silent, and nobody says that they left.
  const { pages, run, now } = game(8, (n) => [(n + 1) % 8, (n + 7) % 8], { late: () => 400 }); run(8000); pages[0].here = false; run(9000); const last = pages.slice(1).map((page) => page.sees.get(idOf(0)).at); run(20000); pages.slice(1).forEach((page, i) => assert.equal(page.sees.get(idOf(0)).at, last[i])); assert.ok(now() > 30000);
});
test('garden_a_state_that_ends_like_word_of_others_is_a_state', () => { const odd = write({ ...still, writes: '0x0000000000000020', clock: 101429.76 }); assert.ok(read(odd)); assert.deepEqual(apart(odd).state, odd); assert.equal(apart(odd).behind, null); });

test('garden_a_page_from_before_reads_what_it_knows', () => {
  const ways = [[1], [0, 2], [1]]; const { pages, run } = game(3, (n) => ways[n], { old: (n) => n === 0 }); run(3000);
  assert.ok(pages[0].sees.has(idOf(1)) && !pages[0].sees.has(idOf(2))); assert.ok(pages[1].sees.has(idOf(0)) && pages[1].sees.has(idOf(2)));
  assert.deepEqual(pages[0].sees.get(idOf(1)).state.clock, 12); assert.ok(pages[0].sees.get(idOf(1)).state.x > 30);
});

test('garden_nothing_that_is_no_state_is_taken_for_one', () => {
  const heard = []; const carry = new Carry(idOf(0), { hear: (id) => heard.push(id), left: () => undefined, find: () => null, say: () => undefined }, () => 5000); const luck = chance(3); const own = write(still);
  for (let i = 0; i < 4000; i++) { const long = Math.floor(luck() * 120); const body = new Uint8Array(own.length + long); body.set(own); for (let k = own.length; k < body.length; k++) body[k] = Math.floor(luck() * 256); if (long > 4) { body[body.length - 4] = Math.floor(luck() * long); body[body.length - 3] = 0; body[body.length - 2] = 0xc5; body[body.length - 1] = 0x9a; } carry.came(idOf(1), body); }
  // It names nobody the garden knows, and is still heard itself.
  assert.ok(heard.every((id) => id === idOf(1))); assert.ok(carry.many <= 1); assert.equal(apart(own).behind, null);
  const fights = write({ ...still, duel }); assert.ok(lean(fights).length < 120 && read(lean(fights)).duel.blows.length === 2); assert.equal(lean(own), own);
});

test('garden_three_hundred_in_one_game_all_see_each_other', () => {
  // Nobody has a way to more than fifty, and somebody has only three.
  const many = 300; const luck = chance(11); const ways = Array.from({ length: many }, () => new Set()); const join = (a, b) => { if (a !== b && ways[a].size < 50 && ways[b].size < 50) { ways[a].add(b); ways[b].add(a); } };
  for (let n = 1; n < many; n++) for (let i = 0; i < 3; i++) join(n, Math.floor(luck() * n)); for (let i = 0; i < 3000; i++) join(Math.floor(luck() * many), Math.floor(luck() * many)); const lists = ways.map((one) => [...one]);
  const { pages, run, sent, longest, now } = game(many, (n) => lists[n], { walks: (n) => n % 3 === 0, late: () => 60 }); pages[5].fights = true; run(4000); assert.equal(pages.reduce((all, page) => all + see(page, pages), 0), 0);
  sent(); run(3000); const waits = []; for (const page of pages) for (const other of pages) if (other !== page && other.n % 3 === 0) waits.push(other.x - page.sees.get(idOf(other.n)).state.x); waits.sort((a, b) => a - b); const late = (part) => waits[Math.floor(waits.length * part)] * 100;
  assert.ok(late(0.5) < 700 && late(0.95) < 1600, `half within ${late(0.5)} ms, 95 of 100 within ${late(0.95)} ms`); assert.ok(longest() <= MOST); const each = sent() / 3 / many / 1000; assert.ok(each < 400, `${each} kB a second from each`); assert.ok(now() > 0);
  if (process.env.SAY) console.log(late(0.5), late(0.95), each);
});
