import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { ACTS, LANDS, HEALED, LETS_FLY, SHOWS, DECK, juggled, plays } from '../../src/soon/acts.ts';
import { Arena } from '../../src/soon/arena.ts';
import { along, flight, STAYS, Throws } from '../../src/soon/cards.ts';
import { Company } from '../../src/soon/company.ts';
import { ANEW, ASTRAY, bends, COSTS, Duelist, FAR_SIGHT, FOCUS, FORGETS, MOVES, over, POINT, pointOf, REACH, RESTS, SLIPS, SOON, STROKES, STRONG, TUGS, WHOLE } from '../../src/soon/duel.ts';
import { FACES } from '../../src/soon/face.ts';
import { read } from '../../src/soon/figure.ts';
import { MANNERS, REACHES, Walker } from '../../src/soon/gait.ts';
import { Land } from '../../src/soon/land.ts';
import { chance, unit, sub } from '../../src/soon/math.ts';
import { CELL } from '../../src/soon/plan.ts';
import { LOW, Raisings, STANDS, TALL } from '../../src/soon/raise.ts';
import { BLOWS, MOST_RAISED, read as heard, write as said } from '../../src/soon/state.ts';

const root = fileURLToPath(new URL('../../', import.meta.url)); const NAMES = ['lubo', 'bordo', 'green', 'white'];
const heads = Object.fromEntries(NAMES.map((name) => { const raw = gunzipSync(readFileSync(`${root}src/soon/figures/${name}.gz`)); return [name, read(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)).head]; }));
const walkerOf = (name) => new Walker(heads[name], MANNERS[name], 5, FACES[name]);
const plain = { who: 1, air: false, held: false, x: 30, y: 0, z: 0, yaw: 0, speed: 0, leaps: 0, deeds: 0, act: null, gifts: [] };

test('what the game says fits behind what was said before it, and an older page reads on as if it were not there', () => {
  const blows = BLOWS.map((kind, i) => ({ n: 250 + i, kind, ago: 0.2 * i, to: i ? '0xabcdef0123456789' : null, from: [1, 20, -3], at: [100, 12, 40], bend: -0.5 })); const stuck = Array.from({ length: 8 }, (_, i) => ({ x: 0.1 * i, y: 0.5, turn: i * 0.5, behind: i % 2 === 0, ago: i * 3 })); const raised = Array.from({ length: MOST_RAISED }, (_, i) => ({ c: i - 30, r: 400 - i, high: 20 + (i % 20), ago: i }));
  const bytes = said({ ...plain, gifts: [{ n: 3, to: '0xabcdef0123456789', coins: 20 }], duel: { life: 37, round: 4, carries: 2, tries: 3, blows, stuck, raised }, writes: '0x0102030405060708' }); assert.ok(bytes.length <= 1024, `${bytes.length} bytes go through the app`); const back = heard(bytes);
  assert.equal(back.duel.life, 37); assert.equal(back.duel.round, 4); assert.equal(back.duel.carries, 2); assert.equal(back.duel.tries, 3); assert.equal(back.writes, '0x0102030405060708'); assert.equal(back.gifts.length, 1); assert.deepEqual(back.duel.blows.map((one) => one.kind), BLOWS); assert.equal(back.duel.stuck.length, 8); assert.equal(back.duel.raised.length, MOST_RAISED); assert.ok(Math.abs(back.duel.raised[5].high - 25) < 0.3); assert.equal(back.duel.raised[5].c, -25);
  assert.ok(Math.abs(back.duel.blows[2].ago - 0.4) < 0.05); assert.ok(back.duel.blows[1].at.every((v, i) => Math.abs(v - [100, 12, 40][i]) < 0.5)); const old = heard(said(plain)); assert.ok(old && !old.duel && !old.writes); assert.ok(heard(bytes.subarray(0, bytes.length - 3)), 'what is cut off is no reason to see nobody');
});

test('a cube that was drawn out of the floor can be stood on, is in the way, and goes back after a minute', () => {
  const all = new Raisings(); const land = new Land(); land.raised = all; let t = 0; const goes = (seconds) => { for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; all.step(t, 1 / 60); } land.begin(t, t, 0, 0); }; const whole = TALL * CELL; all.draw(t, 2, 3, 99); goes(3); const [x, z] = [2.5 * CELL, 3.5 * CELL]; assert.ok(Math.abs(all.top(2, 3) - whole) < 0.5 && whole <= REACHES && whole > REACHES - CELL, 'never higher than two leaps lead, and of whole cubes');
  assert.ok(Math.abs(land.floor(x, z, whole + 1) - whole) < 0.5); assert.equal(land.floor(x, z, 0), 0, 'nobody is on top of it from below'); const hit = land.hit(x + CELL / 2 + 3, z, 0, 8); assert.ok(hit && hit.x >= x + CELL / 2 + 7.9); assert.equal(land.hit(x + 3, z, whole, 8), null); assert.ok(land.inside(x, 10, z) && !land.inside(x + CELL, 10, z + 3 * CELL));
  const eye = [x, 60, z - 100]; const seen = land.seen(eye, unit(sub([x, 20, z], eye)), 500); assert.deepEqual([seen?.c, seen?.r], [2, 3]); assert.equal(all.told(t).length, 1); goes(STANDS + 3); assert.equal(all.size, 0); assert.equal(land.top(2, 3), 0);
  /* Somebody else draws the same one further out, and says so themselves from then on; and whoever stands in the middle of one gets out of it. */ all.draw(t, 5, 5, 15, 'theirs'); goes(2); all.draw(t, 5, 5, 30); goes(2); assert.equal(all.told(t).length, 1); assert.ok(Math.abs(all.told(t)[0].high - Math.round(30 / CELL) * CELL) < 0.1); const out = land.hit(5.5 * CELL, 5.5 * CELL, 0, 7); assert.ok(Math.hypot(out.x - 5.5 * CELL, out.z - 5.5 * CELL) > CELL / 2 + 6); goes(STANDS + 3);
  for (let i = 0; i < MOST_RAISED + 9; i++) { all.draw(t, i, 0, 20); goes(0.05); } goes(2); assert.ok(all.told(t).length <= MOST_RAISED);
});

test('a card flies in a bow to where it was thrown, stays there, and is gone after thirty seconds', () => {
  const from = [0, 20, 0]; const at = [0, 1, 120]; const one = flight('0xaa', 3, from, at, 0.6, 0); const half = along(one, 0.5); assert.ok(Math.abs(half[0]) > 8, 'to one side'); assert.ok(along(one, 1).every((v, i) => Math.abs(v - at[i]) < 1e-6)); assert.ok(along(flight('0xaa', 4, from, at, -0.6, 0), 0.5)[0] * half[0] < 0, 'and to the other');
  const throws = new Throws(); throws.add(one); throws.add(flight('0xaa', 3, from, at, 0.6, 0.1)); assert.equal(throws.many, 1, 'the same one is there once'); let lands = 0; let t = 0; const goes = (seconds, meets = () => false) => { for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; throws.step(t, (p) => p[1] < 0, meets, () => { lands += 1; }); } }; goes(3); assert.equal(lands, 1); assert.equal(throws.many, 1); goes(STAYS + 2); assert.equal(throws.many, 0); throws.add(flight('0xaa', 9, from, at, 0, t)); goes(1, () => true); assert.equal(throws.many, 0, 'whoever is hit has it'); let looks = 0; throws.add(flight('0xbb', 1, [-4e6, 1000, 0], [4e6, 1000, 0], 0, t - 1.5)); goes(0.1, () => { looks += 1; return false; }); assert.ok(looks < 1000, 'and nobody can keep a page busy with one'); assert.equal(throws.many, 0);
});

test('the cards go from one hand to the other, all of them, and back', () => {
  const start = juggled(0); const mid = juggled(3.1); const end = juggled(SHOWS + 0.6); for (let i = 0; i < DECK; i++) { assert.equal(start.at(i), 0); assert.equal(mid.at(i), 1); assert.equal(end.at(i), 0); } let most = 0; for (let t = 0; t < SHOWS; t += 0.02) { const { at } = juggled(t); most = Math.max(most, Array.from({ length: DECK }, (_, i) => at(i)).filter((u) => u > 0 && u < 1).length); } assert.ok(most >= 3 && most < DECK, `${most} are in the air at once`);
  let tricks = 0; let many = 0; for (let t = 0; t < 40; t += 0.05) { const one = plays(t); if (one.trick !== null) tricks += 1; many = Math.max(many, one.many); } assert.ok(tricks > 40 && many === 5, 'whoever has lost lays cards down and does the trick as well');
});

test('the life of each is their own, and each of the four has something that holds them back', () => {
  const book = new Duelist(); assert.equal(book.hurt(COSTS.card, 'white'), 'hit'); assert.equal(book.hurt(COSTS.strike, 'white'), 'kneels'); assert.equal(book.hurt(1, 'white'), 'hit'); assert.equal(book.life, WHOLE - 6); assert.equal(book.heal(RESTS), true); assert.equal(book.life, WHOLE - 2); assert.equal(book.heal(STROKES), true); assert.equal(book.heal(STROKES), false, 'nobody has more than a whole life'); assert.equal(book.hurt(99, 'white'), 'lost'); assert.equal(book.life, 0); assert.equal(book.heal(4), false); book.anew(3); assert.equal(book.life, WHOLE);
  const lubo = new Duelist(); assert.deepEqual(Array.from({ length: 8 }, () => lubo.moved()), [false, false, false, true, false, false, false, true]); assert.equal(MOVES, 4); lubo.moved(2); assert.equal(lubo.moved(2), true, 'his second blow with the large hand');
  const ebysa = new Duelist(); assert.ok(ebysa.ropeFree(0)); ebysa.roped(10); assert.ok(!ebysa.ropeFree(39) && ebysa.ropeFree(41)); assert.deepEqual([over([40]), over([40, 0]), over([40, 3]), over([0, 0, 8]), over([0, 0])], [false, true, false, true, true]);
  assert.deepEqual([COSTS.card, COSTS.fist, COSTS.pen, COSTS.strike, COSTS.claw * ACTS.claw.long > 0 && COSTS.claw * 6, COSTS.rope].map((v) => v / 4), [1, 1, 0.5, 0.25, 3, 2]); assert.equal(LANDS.claw.length, 6);
});

/** Two pages that hear each other, without a world to look at. */
function pair(kins, apart = 60) {
  const thing = () => ({ style: { setProperty: () => undefined }, dataset: {}, classList: { toggle: () => undefined }, setAttribute: () => undefined, append: () => undefined, remove: () => undefined }); globalThis.document = { createElement: thing, createElementNS: thing };
  const ids = ['0a', '0b'].map((one) => `0x${one.repeat(32)}`); const luck = chance(3); const nothing = { cubes: { wave: () => undefined, step: () => undefined } }; const signs = { burst: () => undefined, pop: () => undefined }; const town = { floor: () => 0, inside: () => false, taken: () => false, hit: () => null };
  const pages = kins.map((kin, i) => { const walker = walkerOf(kin); walker.place(i * apart, 0, i ? -Math.PI / 2 : Math.PI / 2); const guests = { me: ids[i], hidden: () => false, nameOf: (id) => id, say: (bytes) => { pages[1 - i].company.hear(ids[i], bytes, pages[1 - i].t); } }; const make = (who, was) => { const one = walkerOf(NAMES[who]); if (was) one.follow(was); return one; }; const company = new Company(guests, make); const arena = new Arena(guests, luck, make); company.floor = (x, z, y) => arena.floor(town, x, z, y); return { walker, company, arena, who: NAMES.indexOf(kin), t: i * 3, hand: { shots: [], pulls: 0, card: false, grip: null, trail: [] }, want: { x: 0, z: 0 }, faces: null }; });
  const step = (dt = 1 / 60) => pages.forEach((page) => {
    page.t += dt; const { walker, arena, company, t } = page; const other = company.list[0]; if (other?.walker) other.box = [500, 300, 60, 200]; const eye = [walker.x, 40, walker.z - 90]; const now = { t, dt, there: true, still: true, walker, who: page.who, hand: page.hand, look: { across: [0.6, 0, 0], upward: [0, 0.5, -0.1], ahead: unit([0, -0.35, 1]), eye }, company, town, meadow: { stands: () => false }, ground: nothing, signs, eyes: { jolt: () => undefined }, faces: () => undefined, twirls: () => undefined }; page.now = now; arena.presses(now); page.hand.shots = []; page.hand.pulls = 0; walker.base = arena.floor(town, walker.x, walker.z, walker.y); walker.step(dt, arena.wants(now, page.want) ?? page.want); company.step(dt, t, walker); arena.step(now); company.tell(t, walker, page.who, false, false, { duel: arena.told(t, walker) });
  });
  const goes = (seconds, each) => { for (let i = 0; i < seconds * 60; i++) { step(); each?.(); } }; globalThis.innerWidth = 1000; globalThis.innerHeight = 600; goes(1); return { pages, goes, ids };
}
const holds = (page, on) => { if (on && !page.hand.card) page.hand.pulls = 1; page.hand.card = on; };

test('a card that is thrown at somebody costs them one, and stays in their cover on every page', () => {
  const { pages: [a, b], goes } = pair(['green', 'bordo']); holds(a, true); goes(0.3); assert.equal(a.walker.carries, 1); assert.equal(b.company.list[0].walker.carries, 1, 'the others see it in the hand'); a.hand.shots = [[500, 350]]; goes(LETS_FLY[0] + 1.6); assert.equal(b.arena.duel.life, WHOLE - COSTS.card); assert.equal(b.arena.duel.stuck.length, 1); assert.equal(a.company.list[0].state.duel.stuck.length, 1); assert.equal(a.company.list[0].state.duel.life, WHOLE - COSTS.card); assert.equal(a.arena.duel.life, WHOLE); goes(31); assert.equal(b.arena.duel.stuck.length === 0 || b.arena.told(b.t, b.walker).stuck.length === 0, true, 'and after half a minute it is gone');
});
test('a card that is held flies where it is let go, and what was only pressed is a blow', () => {
  const lets = (page, at) => { page.hand.shots = at ? [at] : []; page.hand.card = false; }; { const { pages: [a, b], goes } = pair(['green', 'bordo']); holds(a, true); goes(0.4); lets(a, [500, 350]); goes(LETS_FLY[0] + 1.6); assert.equal(b.arena.duel.life, WHOLE - COSTS.card); assert.equal(a.walker.carries, 0); /* Two of them one after another: the second waits until the hand is free. */ for (let i = 0; i < 2; i++) { holds(a, true); goes(0.27); lets(a, [500, 350]); goes(0.03); } goes(2.4); assert.equal(b.arena.duel.life, WHOLE - 3 * COSTS.card); }
  { const { pages: [a, b], goes } = pair(['green', 'bordo'], 30); holds(a, true); goes(0.1); lets(a, [500, 350]); goes(1.6); assert.equal(b.arena.duel.life, WHOLE - COSTS.pen, 'a blow, and no card'); assert.equal(a.arena.throws.many, 0); } { const { pages: [a, b], goes } = pair(['bordo', 'green'], 90); holds(a, true); goes(4.2); lets(a, [20, 590]); goes(2.6); assert.equal(b.arena.duel.life, WHOLE - COSTS.rope, 'and after four seconds what only they can do'); assert.equal(a.arena.throws.many, 0); }
  { const { pages: [a, b], goes } = pair(['lubo', 'green'], 30); goes(0.1); assert.equal(a.arena.knocks(a.now), true, 'a short press on the floor is one as well'); goes(1.6); assert.equal(b.arena.duel.life, WHOLE - COSTS.fist); const far = pair(['lubo', 'green'], REACH + 30); assert.equal(far.pages[0].arena.knocks(far.pages[0].now), false); assert.equal(far.pages[1].arena.knocks(far.pages[1].now), false); }
});
test('the longer somebody looks at whom they mean, the straighter the card, and a slip is nothing', () => {
  assert.ok(bends(1, 0) > 0.9 && bends(0, 0) > 0.6, 'without it as ever'); assert.ok(bends(1, 1) < 0.05); for (let i = 1; i <= 10; i++) assert.ok(bends(0.5, i / 10) < bends(0.5, (i - 1) / 10)); const thrown = (looks) => { const all = pair(['green', 'bordo'], 120); const [a] = all.pages; holds(a, true); looks(a, all.goes); a.hand.shots = [[500, 350]]; a.hand.card = false; a.hand.aim = null; all.goes(0.3); return Math.abs(a.arena.throws.list.at(-1).bend); }; const on = [500, 350]; const off = [20, 20];
  const quick = thrown((a, goes) => { a.hand.aim = off; goes(1.9); a.hand.aim = on; goes(0.05); }); const long = thrown((a, goes) => { a.hand.aim = on; goes(FOCUS + 0.1); }); const slipped = thrown((a, goes) => { a.hand.aim = on; goes(FOCUS * 0.6); a.hand.aim = off; goes(SLIPS - 0.1); a.hand.aim = on; goes(FOCUS * 0.45); }); assert.ok(quick > 0.55, `${quick}`); assert.ok(long < 0.05, `${long}`); assert.ok(slipped < 0.05, `${slipped}`);
  const { pages: [a], goes } = pair(['green', 'bordo'], 120); a.hand.aim = on; goes(1); const { much, id } = a.arena.focus; assert.ok(much > 0.5 && much < 0.6); assert.equal(id, a.company.list[0].id); a.hand.aim = off; goes(SLIPS - 0.05); assert.equal(a.arena.focus.much, much, 'nothing is lost yet'); goes(0.5); const less = a.arena.focus.much; assert.ok(less < much && less > 0.2, 'and then little by little'); a.hand.aim = null; goes(FORGETS); assert.equal(a.arena.focus, null);
  /* Somebody else is somebody else. */ a.hand.aim = on; goes(1); const { under } = a.company; a.company.under = () => null; goes(0.2); a.company.under = under.bind(a.company); assert.ok(a.arena.focus.much > 0.5); a.arena.another(); goes(1 / 60); assert.ok(a.arena.focus.much < 0.05);
});
test('Stella sees what is far in points, the further the larger, and what is near as it is; and nobody else does', () => {
  for (const kin of ['lubo', 'bordo', 'white']) for (const far of [0, 150, 900]) assert.equal(pointOf(kin, far), 0); let was = 0; for (let far = 0; far < 1200; far += 1) { const now = pointOf('green', far); assert.ok(now >= was, `${far}`); if (now && was && now !== was) assert.equal(now / was, 2, 'small ones lie in large ones'); was = now; } assert.equal(pointOf('green', FAR_SIGHT[0] - 1), 0); assert.ok(pointOf('green', 150) >= POINT / 2); assert.equal(pointOf('green', 250), POINT); assert.ok(POINT >= 1 / 64 && POINT <= 1 / 56); assert.ok(FAR_SIGHT[0] >= 100 && FAR_SIGHT[1] <= 170);
});
test('whoever stands close is struck with a short press, and nobody who stands far away', () => {
  for (const [kin, costs] of [['bordo', 1], ['green', 2], ['white', 1], ['lubo', 4]]) { const { pages: [a, b], goes } = pair([kin, 'green'], 30); holds(a, true); goes(0.1); holds(a, false); goes(1.6); assert.equal(WHOLE - b.arena.duel.life, costs, kin); }
  const { pages: [a, b], goes } = pair(['bordo', 'green'], REACH + 60); holds(a, true); goes(0.1); holds(a, false); goes(1.5); assert.equal(b.arena.duel.life, WHOLE);
});
test('each of the strong ones is as strong as it is, and only who holds for four seconds can do it, wherever they look', () => {
  /* They press on somebody, or beside them, or only let go. */ const strong = (kin, apart, seconds, at = [500, 350], held = 4.2) => { const all = pair([kin, 'green'], apart); const [a] = all.pages; holds(a, true); all.goes(held); if (at) a.hand.shots = [at]; all.goes(0.05); holds(a, false); all.goes(seconds); return all; };
  const rope = strong('bordo', 90, 2.6); assert.equal(rope.pages[1].arena.duel.life, WHOLE - 8); const [a, b] = rope.pages; const far = Math.hypot(a.walker.x - b.walker.x, a.walker.z - b.walker.z); assert.ok(far > 25 && far < 70, `she leaps back: ${far.toFixed(0)}`); assert.equal(a.walker.air, false);
  const claw = strong('white', 120, 5); assert.equal(claw.pages[1].arena.duel.life, WHOLE - 12, 'three cubes of life'); assert.equal(claw.pages[0].walker.acts, 'kneel', 'and then it is on its knees'); for (const at of [null, [20, 590]]) for (const [kin, reach, costs] of [['bordo', STRONG.rope[1] - 6, 8], ['white', STRONG.claw - 20, 12]]) { const all = strong(kin, reach, 5, at); assert.equal(all.pages[1].arena.duel.life, WHOLE - costs, `${kin} ${at}`); }
  for (const kin of ['bordo', 'white']) { const early = strong(kin, 90, 3, null, 3.6); assert.equal(early.pages[1].arena.duel.life, WHOLE, `${kin}: too soon`); } const away = strong('bordo', STRONG.rope[1] + 30, 3, null); assert.equal(away.pages[1].arena.duel.life, WHOLE); assert.equal(away.pages[0].arena.duel.ropeFree(away.pages[0].t), true, 'and what reaches nobody is not used up');
  const fan = strong('green', 80, 3); assert.ok(fan.pages[1].arena.duel.life <= WHOLE - 4 && fan.pages[1].arena.duel.life >= WHOLE - 16);
});
test('every flower does good once, half a cube each, and lying among them a whole one; whoever leaves too early has nothing of it', () => {
  assert.deepEqual(Object.keys(HEALED).sort(), ['crown', 'kiss', 'lie', 'pet', 'sniff', 'waltz']); for (const [does, at] of Object.entries(HEALED)) { assert.ok(at < ACTS[does].long || ACTS[does].stays, does);
    const { pages: [a], goes } = pair(['green', 'bordo'], 90); a.arena.duel.life = WHOLE - 12; a.walker.do(does); goes(at - 0.2); assert.equal(a.arena.duel.life, WHOLE - 12, `${does}: not yet`); goes(0.5); const good = does === 'lie' ? RESTS : STROKES; assert.equal(a.arena.duel.life, WHOLE - 12 + good, does); goes(Math.min(ACTS[does].long, 10) - at); assert.equal(a.arena.duel.life, WHOLE - 12 + good, `${does}: once`); a.walker.stop(); goes(1.5); a.walker.do(does); goes(at + 0.3); assert.equal(a.arena.duel.life, WHOLE - 12 + 2 * good, `${does}: and the next one again`);
    const { pages: [b], goes: on } = pair(['green', 'bordo'], 90); b.arena.duel.life = WHOLE - 12; b.walker.do(does); on(at / 2); b.walker.stop(); on(at); assert.equal(b.arena.duel.life, WHOLE - 12); }
  assert.equal(STROKES, 2); assert.equal(RESTS, 4);
});
test('after every fourth thing he does vines hold Lubo, until he has pulled five times', () => {
  const { pages: [a], goes } = pair(['lubo', 'green'], 80); for (let i = 0; i < 4; i++) { holds(a, true); goes(0.2); a.hand.shots = [[500, 350]]; goes(1); } goes(1.2); assert.equal(a.walker.acts, 'bound'); a.want = { x: 60, z: 0 }; const { x } = a.walker; goes(0.6); assert.ok(Math.abs(a.walker.x - x) < 3, 'he goes nowhere'); a.want = { x: 0, z: 0 }; for (let i = 0; i < TUGS; i++) { assert.equal(a.walker.held, true); a.hand.pulls = 1; goes(0.15); } goes(0.8); assert.equal(a.walker.acts, null); assert.equal(a.walker.held, false);
});
test('nothing but five pulls one after another lets somebody go: not a key that is held, not time, and not pulls with rests between them', () => {
  const { pages: [a, b], goes } = pair(['lubo', 'green'], 80); for (let i = 0; i < 4; i++) { holds(a, true); goes(0.2); a.hand.shots = [[500, 350]]; goes(1); } goes(1.2); assert.equal(a.walker.acts, 'bound'); holds(a, true); goes(25); assert.equal(a.walker.acts, 'bound'); holds(a, false); goes(0.2);
  for (let i = 0; i < TUGS + 3; i++) { a.hand.pulls = 1; goes(SOON + 0.2); } assert.equal(a.walker.acts, 'bound'); assert.equal(a.arena.tries, 0, 'whoever rests begins anew'); assert.equal(b.company.list[0].walker.tries, 0); for (let i = 0; i < TUGS; i++) { a.hand.pulls = 1; goes(0.3); } goes(0.8); assert.equal(a.walker.held, false);
});
test('the black book is on its knees at every second blow, until it has pulled five times', () => {
  const { pages: [a, b], goes, } = pair(['green', 'white'], 60); for (let i = 0; i < 2; i++) { holds(a, true); goes(0.2); a.hand.shots = [[500, 350]]; goes(1.5); } assert.equal(b.walker.acts, 'kneel'); assert.equal(a.company.list[0].walker.acts, 'kneel'); goes(12); assert.equal(b.walker.acts, 'kneel'); for (let i = 0; i < TUGS; i++) { b.hand.pulls = 1; goes(0.2); } goes(0.8); assert.equal(b.walker.acts, null);
});
test('whoever has no life left sits on the floor, crawls, and stands up when the next game begins', () => {
  const { pages: [a, b], goes } = pair(['green', 'white'], 60); b.arena.duel.life = 3; holds(a, true); goes(0.2); a.hand.shots = [[500, 350]]; goes(2); assert.equal(b.arena.duel.life, 0); assert.equal(b.walker.acts, 'lost'); b.want = { x: 60, z: 0, leap: true }; const { x } = b.walker; goes(2); assert.equal(b.walker.acts, 'lost', 'nobody gets up'); const far = b.walker.x - x; assert.ok(far > 8 && far < 45, `it crawls: ${far.toFixed(0)}`); assert.equal(b.walker.y, 0); b.want = { x: 0, z: 0 }; goes(ANEW + 1); assert.equal(b.arena.duel.life, WHOLE); assert.equal(a.arena.duel.life, WHOLE); assert.equal(a.arena.duel.round, b.arena.duel.round); assert.notEqual(b.walker.acts, 'lost');
});
test('Lubo draws cubes out of the floor, as high as he holds them, and everybody can stand on them', () => {
  const { pages: [a, b], goes } = pair(['lubo', 'green'], 200); a.hand.grip = [500, 420]; goes(3); a.hand.grip = null; goes(1); assert.equal(a.arena.raised.size, 1); const [post] = a.arena.raised.list; assert.ok(post.now > 20 && post.now <= REACHES + 0.5, `${post.now}`); assert.equal(b.arena.raised.size, 1, 'on the other page as well'); assert.ok(Math.abs(b.arena.raised.top(post.c, post.r) - post.now) < 1.5); b.walker.place((post.c + 0.5) * CELL, (post.r + 0.5) * CELL, 0); b.walker.y = REACHES + 2; b.walker.air = true; goes(0.8); assert.ok(Math.abs(b.walker.y - b.arena.raised.top(post.c, post.r)) < 1.5);
});
test('Ebysa sees somebody run where nobody does, for a while, and only she does', () => {
  const { pages: [a, b], goes } = pair(['bordo', 'green'], 0); a.walker.place(0, 0, 0); b.walker.place(0, 80, 0); let seen = 0; let ever = false; goes(60, () => { const one = a.company.list[0]; if (one.double) { ever = true; seen += 1 / 60; assert.notEqual(one.seen, one.walker); } assert.equal(b.company.list[0].double, null); }); assert.ok(ever); assert.ok(seen > ASTRAY - 0.5);
});
test('whoever rolls, turns over or dives does it on every page, at the same place and as fast as at home, and is hit there as anybody else', () => {
  for (const kin of ['lubo', 'white']) {
    const { pages: [a, b], goes } = pair([kin, 'green'], 400); const there = b.company.list[0].walker; const seen = { home: [], away: [] }; let [was, wasThere] = [null, null]; let far = 0; const watch = () => { if (a.walker.acts !== was) { was = a.walker.acts; if (was) seen.home.push(was); } if (there.acts !== wasThere) { wasThere = there.acts; if (wasThere) seen.away.push(wasThere); } far = Math.max(far, Math.hypot(there.x - a.walker.x, there.z - a.walker.z)); };
    a.want = { x: 0, z: 108 }; goes(1.2, watch); a.walker.rolls(); goes(0.76, watch); a.walker.rolls(); goes(1.05, watch); a.walker.rolls(); goes(1.6, watch); assert.deepEqual(seen.home, ['roll', 'flip', 'back'], kin); assert.deepEqual(seen.away, seen.home, `${kin} from away`);
    seen.home.length = seen.away.length = 0; a.want = { x: 0, z: 108, leap: true, held: true }; goes(1 / 60, watch); a.want = { x: 0, z: 108, held: true }; goes(0.4, watch); a.walker.rolls(); goes(2, watch); assert.deepEqual(seen.home, ['dive', 'roll'], kin); assert.deepEqual(seen.away, seen.home, `${kin} from away`); assert.ok(far < 70, `${kin} was ${far} away from there`); a.want = { x: 0, z: 0 }; goes(1.5); assert.ok(Math.hypot(there.x - a.walker.x, there.z - a.walker.z) < 6 && there.acts === null && !there.air);
  }
  const { pages: [a, b], goes } = pair(['green', 'lubo']); holds(a, true); goes(0.3); a.hand.shots = [[500, 350]]; let over = false; goes(LETS_FLY[0] + 1.6, () => { if (!b.walker.acts) b.walker.rolls(); if (b.walker.tumbles && b.arena.duel.life < WHOLE) over = true; }); assert.ok(over, 'nobody is safe while they turn over'); assert.equal(b.arena.duel.life, WHOLE - COSTS.card);
});
