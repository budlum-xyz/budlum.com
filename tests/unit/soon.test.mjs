import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { ACTS, CALM, DEEDS, DOZES, FOLDS, HOLDS, KISSED, KNOCKS, LEANS, LETS_GO, Mood, PERCH, ROLL, SMELLS, TWIRLS } from '../../src/soon/acts.ts';
import { aim, bent, petalsOf, Rig, SHUT } from '../../src/soon/blossom.ts';
import { body as coinOf, reach, WIDE } from '../../src/soon/coin.ts';
import { Care, NEAR, suits, WITH } from '../../src/soon/care.ts';
import { Company } from '../../src/soon/company.ts';
import { Cubes } from '../../src/soon/cubes.ts';
import { Face, FACES, MIENS, PARTS } from '../../src/soon/face.ts';
import { marked, plan, read } from '../../src/soon/figure.ts';
import { DASH, HEAVEN, LETS, MANNERS, REACHES, RUN, STRAIGHT, Streak, WALK, Walker } from '../../src/soon/gait.ts';
import { Keys } from '../../src/soon/keys.ts';
import { Arm, ARM, BENDS, BONE, BONES, LEG, Leg } from '../../src/soon/limb.ts';
import { Land } from '../../src/soon/land.ts';
import { Stir } from '../../src/soon/light.ts';
import { degreesOf, FIRST, floorOf, following, GROUNDS, hueAt, inkOf, kindsOf, lookOf, petals, RING, skyOf, STEP } from '../../src/soon/look.ts';
import { chance, put, RAD, still } from '../../src/soon/math.ts';
import { Meadow, tintsOfBed } from '../../src/soon/meadow.ts';
import { away, BED, bedOf, CELL, middle, PERIOD, PLACES, placed, REST, SPAN, sparkle, TIP, turned } from '../../src/soon/plan.ts';
import { hands, Meet, meets, spots } from '../../src/soon/meet.ts';
import { HEART, LEAF, PETAL } from '../../src/soon/shapes.ts';
import { MOON } from '../../src/soon/sky.ts';
import { coinsOf, read as heard, shortOf, write as said } from '../../src/soon/state.ts';
import { BEHIND, Sharp, STEPS } from '../../src/soon/sharp.ts';
import { Spring, Track } from '../../src/soon/time.ts';
import { Town } from '../../src/soon/towers.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const NAMES = ['lubo', 'bordo', 'green', 'white'];
const shapes = new Map();
const shapeOf = (name) => { if (!shapes.has(name)) { const raw = gunzipSync(readFileSync(`${root}src/soon/figures/${name}.gz`)); shapes.set(name, read(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))); } return shapes.get(name); };
const walkerOf = (name) => new Walker(shapeOf(name).head, MANNERS[name], 5, FACES[name]);
const bone = (walker, name) => walker.bones.subarray(BONE[name] * 12, BONE[name] * 12 + 12);
const world = (walker, p) => { const [c, s] = [Math.cos(walker.yaw), Math.sin(walker.yaw)]; return [walker.x + p[0] * c + p[2] * s, walker.y + p[1], walker.z - p[0] * s + p[2] * c]; };
const go = (walker, seconds, want, each) => { for (let i = 0; i < seconds * 60; i++) { walker.step(1 / 60, typeof want === 'function' ? want(i / 60) : want); each?.(i / 60); } };

test('each of the four is whole: every point has a bone, a place on its picture and a face it belongs to', () => {
  for (const name of NAMES) {
    const { head, place, on, bone: bones, ink, order } = shapeOf(name); assert.equal(place.length, head.v * 3); assert.equal(on.length, head.v * 2); assert.equal(ink.length, head.v * 4); assert.equal(order.length, head.i); assert.equal(head.i % 3, 0);
    assert.equal(Math.max(...order.reduce((most, i) => { most[0] = Math.max(most[0], i); return most; }, [0])), head.v - 1, name); const kinds = new Set(); for (let i = 0; i < head.v; i++) { assert.ok(bones[i * 4] < BONES && bones[i * 4 + 1] < BONES); kinds.add(bones[i * 4 + 3]); }
    assert.ok([0, 1, 2, 4].every((kind) => kinds.has(kind)), `${name}: limbs, book, layer and pages`); for (const file of [`${name}.webp`, `${name}-small.webp`]) assert.ok(existsSync(`${root}src/soon/figures/${file}`));
  }
});

test('a foot that stands on the floor stays where it is, however fast somebody goes', () => {
  for (const name of NAMES) for (const speed of [14, WALK, RUN, DASH]) {
    const walker = walkerOf(name); const was = [null, null];
    go(walker, 5, { x: 0, z: speed }, (t) => walker.feet.forEach((foot, i) => { const at = world(walker, put(bone(walker, `foot${foot.side}`), walker.build.joints[`ball${foot.side}`])); if (t > 1 && foot.down) { was[i] ??= at; assert.ok(Math.hypot(at[0] - was[i][0], at[2] - was[i][2]) < 0.45, `${name} slides at ${speed}`); } else was[i] = null; if (t > 1) assert.ok(at[1] - walker.build.joints[`ball${foot.side}`][1] > -0.12, `${name} goes through the floor`); }));
    assert.ok(Math.abs(walker.speed - speed) < 0.5); assert.ok(walker.z > speed * 4);
  }
});

/** The bones of each limb, from what it hangs on to its end, and how far one of them is turned against another, in degrees. */
const limbs = (walker) => { const at = (i) => walker.bones.subarray(i * 12, i * 12 + 12); const some = (first, n) => Array.from({ length: n }, (_, i) => at(first + i)); return { legL: [at(BONE.body), ...some(BONE.legL, LEG - 1), at(BONE.footL)], legR: [at(BONE.body), ...some(BONE.legR, LEG - 1), at(BONE.footR)], armB: [at(BONE.body), ...some(BONE.armB, ARM)], armS: [at(BONE.rootS), ...some(BONE.armS, ARM)] }; };
const apart = (a, b) => { const axis = (m, k) => { const v = [m[k], m[k + 4], m[k + 8]]; const l = Math.hypot(...v); return v.map((x) => x / l); }; let sum = 0; for (let k = 0; k < 3; k++) { const other = axis(b, k); sum += axis(a, k).reduce((all, x, i) => all + x * other[i], 0); } return Math.acos(Math.max(-1, Math.min(1, (sum - 1) / 2))) / RAD; };
/** What only one of the four ever does. */
const ONLY = { rope: 'bordo', pen: 'green', claw: 'white', kneel: 'white', fist: 'lubo', twin: 'lubo', lift: 'lubo', bound: 'lubo' };
/** Looks at somebody in everything they do: on their way, turning, in the air, and in every act. */
const everything = (name, see) => {
  const ways = { stands: { x: 0, z: 0 }, walks: { x: 0, z: WALK }, runs: { x: 0, z: RUN }, dashes: { x: 0, z: DASH }, turns: (t) => ({ x: Math.sin(t * 2.2) * RUN, z: Math.cos(t * 2.2) * RUN }), stops: (t) => ({ x: 0, z: t % 1.5 < 0.9 ? RUN : 0 }), jumps: (t) => ({ x: 0, z: t % 4 < 2 ? RUN : 0, leap: t % 1.3 < 0.02, held: true }), flies: (t) => ({ x: 0, z: WALK, leap: t < 3 && (t * 2.4) % 1 < 0.04, held: true }) };
  for (const [way, want] of Object.entries(ways)) { const walker = walkerOf(name); go(walker, 5, want, (t) => see(walker, way, t)); } for (const act of Object.keys(ACTS)) { if ((ONLY[act] ?? name) !== name) continue; const walker = walkerOf(name); go(walker, 0.5, { x: 0, z: 0 }); if (act === 'pet') { const { side, ahead, top } = walker.grasp(15); walker.touch = [side, Math.min(top, 15), ahead]; } walker.do(act); go(walker, Math.min(ACTS[act].long, 11), { x: 0, z: 0 }, (t) => see(walker, act, t)); }
};

test('as long as nobody moves everything is where it is drawn, to the last point, and every point of a limb hangs on two bones that are neighbours', () => {
  for (const name of NAMES) {
    const { head, bone: tied } = shapeOf(name); const bones = new Float32Array(BONES * 12); for (let i = 0; i < BONES; i++) bones.set(still(), i * 12); const none = Object.fromEntries(BENDS.map((key) => [key, 0])); new Arm(head.lines.armB, -1).put(bones, still(), none); new Arm(head.lines.armS, 1).put(bones, still(), none); new Leg(head.lines.legL, 'L').put(bones, still(), still(), -0.14); new Leg(head.lines.legR, 'R').put(bones, still(), still(), 0.14);
    for (let i = 0; i < BONES; i++) still().forEach((v, k) => assert.ok(Math.abs(bones[i * 12 + k] - v) < 1e-3, `${name}: bone ${i}`)); const soft = new Set(); for (let i = 0; i < head.v; i++) { if (tied[i * 4 + 3] !== 0) continue; const [one, two] = [tied[i * 4], tied[i * 4 + 1]]; assert.ok(two < BONES); assert.ok(two === one + 1 || one === BONE.body || one === BONE.rootS || one === two, `${name}: ${one} and ${two}`); soft.add(two); } assert.ok(soft.size > 30, `${name}: ${soft.size} bones carry something`);
  }
});

test('whatever they do the book is stiff, and what is silicone bends along its whole length: nowhere all at once, a leg least of all where it leaves the book, and all of it stays as long as it is', () => {
  for (const name of NAMES) {
    const way = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    everything(name, (walker, does, t) => {
      const body = bone(walker, 'body'); const says = `${name} ${does} ${t.toFixed(2)}`; for (let r = 0; r < 3; r++) for (let k = 0; k <= r; k++) assert.ok(Math.abs(body[r] * body[k] + body[r + 4] * body[k + 4] + body[r + 8] * body[k + 8] - (r === k ? 1 : 0)) < 1e-5, `${says}: a book is as wide and as high as it is`);
      for (const [limb, chain] of Object.entries(limbs(walker))) {
        const leg = limb.startsWith('leg'); const line = walker.build.lines[limb]; for (let i = 1; i < chain.length; i++) { const turns = apart(chain[i - 1], chain[i]); assert.ok(turns < (leg && does !== 'stops' && i <= 3 ? 62 : 86), `${says}: ${limb} ${i} by ${turns.toFixed(0)}`); if (leg && i <= 3 && ['walks', 'runs', 'dashes', 'turns'].includes(does)) assert.ok(turns < 42, `${says}: ${limb} ${i} by ${turns.toFixed(0)}`); }
        const at = line.at.map((p, i) => put(chain[Math.min(i, chain.length - 1)], p)); let whole = 0; for (let i = 1; i < at.length; i++) whole += way(at[i], at[i - 1]); const give = whole / line.long; /* Only what Lubo has in one arm runs into the other when he strikes. */ assert.ok(leg ? give > 0.84 && give < 1.22 : does === 'fist' ? give > 0.02 && give < 1.5 : give > 0.9 && give < 1.12, `${says}: ${limb} is ${give.toFixed(2)} of what it is`);
      }
    });
  }
});

test('an arm waves with its middle: where it leaves the book it stays, and each part of it goes further than the one before', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); go(walker, 0.5, { x: 0, z: 0 }); walker.do('hello'); const seen = []; go(walker, 1.5, { x: 0, z: 0 }, (t) => { if (t > 0.6) seen.push(limbs(walker).armS.map((one) => one.slice())); }); const goes = Array.from({ length: ARM }, (_, k) => { let most = 0; for (const a of seen) for (const b of seen) most = Math.max(most, apart(a[k + 1], b[k + 1])); return most; });
    assert.ok(goes[0] < 6 && goes[1] < 15, `${name}: its shoulder, ${goes[0].toFixed(0)} and ${goes[1].toFixed(0)}`); assert.ok(goes[ARM - 1] > 90, `${name}: its hand, ${goes[ARM - 1].toFixed(0)}`); for (let k = 1; k < ARM; k++) assert.ok(goes[k] > goes[k - 1] - 1 && goes[k] - goes[k - 1] < 36, `${name}: ${goes.map((v) => v.toFixed(0)).join(' ')}`);
  }
});

test('the layer in the middle stays straight, and of a bare book the pages behind it open more than those before it when somebody runs', () => {
  for (const name of NAMES) {
    const most = (speed) => { const walker = walkerOf(name); const seen = { front: 0, back: 0, lean: 0 }; go(walker, 4, { x: 0, z: speed }, (t) => { if (t < 1) return; const [front, back] = walker.opens; seen.front = Math.max(seen.front, front / RAD); seen.back = Math.max(seen.back, back / RAD); seen.lean = Math.max(seen.lean, Math.acos(Math.min(1, bone(walker, 'body')[5])) / RAD); }); return seen; };
    const [stands, walks, runs] = [most(0), most(WALK), most(RUN)]; assert.ok(walks.front < 6 && walks.back < 6, `${name}: walking they open a little, ${walks.front.toFixed(1)} and ${walks.back.toFixed(1)}`); assert.ok(walks.lean < 8 && runs.lean < 17, `${name}: ${walks.lean.toFixed(1)} and ${runs.lean.toFixed(1)}`);
    if (name === 'lubo') { assert.ok(walks.back > stands.back); assert.ok(runs.back > runs.front * 1.8, `${name}: ${runs.back.toFixed(1)} and ${runs.front.toFixed(1)}`); assert.ok(runs.back > walks.back * 2); }
  }
});

test('hair holds the pages: whoever has some opens a little in front and never behind, and Lubo opens little as well, whatever they do', () => {
  for (const name of NAMES) {
    const most = { front: 0, back: 0 }; const see = (walker) => { const [front, back] = walker.opens; assert.ok(front >= 0 && back >= 0); most.front = Math.max(most.front, front / RAD); most.back = Math.max(most.back, back / RAD); const { pages } = walker; [front, back].forEach((cover, k) => { const [inner, outer] = pages.subarray(k * 4, k * 4 + 2); assert.ok(inner >= 0 && inner <= outer + 1e-6 && outer <= cover + 1e-6, `${name}: a page lies under its cover`); }); };
    const jumps = walkerOf(name); go(jumps, 12, (t) => ({ x: 0, z: t % 4 < 2 ? DASH : 0, leap: (t * 1.7) % 1 < 0.03, held: t % 3 > 2 }), () => see(jumps)); for (const act of Object.keys(ACTS)) { const walker = walkerOf(name); walker.do(act); go(walker, 4, { x: 0, z: 0 }, () => see(walker)); } const hit = walkerOf(name); hit.bump(0, 1, 1.2); go(hit, 2, { x: 0, z: 0 }, () => see(hit));
    const jump = walkerOf(name); let wide = 0; go(jump, 2, (t) => ({ x: 0, z: 0, leap: t > 0.3 && t < 0.32 }), () => { wide = Math.max(wide, ...jump.opens); }); assert.ok(wide / RAD < 6, `${name}: in a jump ${(wide / RAD).toFixed(1)}`);
    if (name === 'lubo') assert.ok(most.front <= 8 && most.back <= 17 && most.back > 9, `${most.front} ${most.back}`); else { assert.ok(most.front <= 3.4 && most.front > 1.5, `${name}: ${most.front}`); assert.equal(most.back, 0, name); }
  }
});

test('whoever keeps to one way becomes faster and faster by themselves, and begins again at a walk once they turn by more than a quarter', () => {
  const streak = new Streak(); const run = (seconds, way, holds) => { let fast = 0; for (let i = 0; i < seconds * 60; i++) fast = streak.step(1 / 60, way, holds); return fast; }; const QUARTER = Math.PI / 2;
  assert.equal(run(0.25, 0), WALK, 'nobody has to press anything for it, and it begins at a walk'); const soon = run(0.3, 0); assert.ok(soon > WALK && soon < RUN); assert.equal(run(0.4, 0), RUN); const some = run(1.4, 0); assert.ok(some > RUN && some < DASH); assert.ok(run(3, 0) > DASH - 0.1); assert.ok(run(0.1, QUARTER) > DASH - 0.1, 'a quarter to the side is still kept'); assert.ok(run(2, 0) > DASH - 0.1); assert.ok(run(0.1, -QUARTER) > DASH - 0.1); run(2, 0); assert.equal(run(0.1, 100 * RAD), WALK, 'more than that is another way'); assert.ok(run(5.2, 100 * RAD) > DASH - 0.1, 'and it begins again');
  assert.ok(run(LETS - 0.05, null) > DASH - 0.1, 'from one key to the next nobody has stopped'); assert.ok(run(0.1, 100 * RAD) > DASH - 0.1); run(LETS + 0.05, null); assert.equal(run(0.1, 100 * RAD), WALK, 'but whoever stops has'); run(6, 0); assert.equal(run(0.1, Math.PI), WALK, 'and nobody is fast who runs to and fro'); run(6, 0); assert.ok(run(1.2, QUARTER) > DASH - 0.1); assert.ok(run(0.1, 2 * QUARTER) > DASH - 0.1, 'one quarter after another');
  const steps = new Streak(); const gears = []; for (let i = 0; i < 400; i++) { steps.step(1 / 60, 0); if (steps.gear !== gears.at(-1)) gears.push(steps.gear); } assert.deepEqual(gears, [0, 1, 2, 3], 'one step after another');
  for (const often of [15, 30, 60, 144]) { const one = new Streak(); for (let i = 0; i < 6 * often; i++) one.step(1 / often, 0); assert.ok(one.step(1 / often, (100 * Math.PI) / 180) <= WALK, `a turn of more than a quarter breaks it, at ${often} pictures a second as well`); }
  assert.ok(STRAIGHT >= QUARTER && STRAIGHT < QUARTER * 1.05); for (const side of [-1, 1]) { const one = new Streak(); let fast = 0; const on = (seconds, way) => { for (let i = 0; i < seconds * 60; i++) fast = one.step(1 / 60, way(i / 60)); return fast; }; on(5, () => 0); let least = DASH; on(12, (t) => { least = Math.min(least, fast); return side * 1.5 * t; }); assert.ok(Math.min(least, fast) > DASH - 0.1, 'a long curve is no turn'); } run(5, Math.PI - 0.02); assert.ok(run(0.1, -Math.PI + 0.02) > DASH - 0.1, 'round the back it is the same way'); run(0.1, 0); assert.equal(run(3, 0, true), WALK, 'nobody becomes faster in the air');
  const walker = walkerOf('lubo'); go(walker, 3, { x: 0, z: DASH }); assert.ok(Math.abs(walker.speed - DASH) < 0.5); go(walker, 1, { x: 0, z: RUN }); assert.ok(Math.abs(walker.speed - RUN) < 0.5);
});

const OVER = ['roll', 'flip', 'back', 'star', 'dive'];
/** The eight corners of the book, in the world. */ const cornersOf = (walker) => { const { book } = walker.build; const body = bone(walker, 'body'); return book.x.flatMap((x) => book.y.flatMap((y) => [book.back, book.front].map((z) => world(walker, put(body, [x, y, z]))))); };
/** Somebody runs, or stands, and the key is pressed at `at` for the first time and then as often as `again` says so. */ const tumbling = (walker, seconds, want, again, see) => { const names = []; let was = null; go(walker, seconds, want, (t) => { if (again(t, walker)) walker.rolls(); see?.(t); const { acts } = walker; if (acts !== was || (acts && walker.since < 1 / 120)) names.push(acts); was = acts; }); return names.filter((name) => OVER.includes(name)); };

test('whoever runs, leaps or rolls on and on becomes slower, and has it all back after a rest', () => {
  for (const name of NAMES) {
    const runs = (fast, seconds) => { const walker = walkerOf(name); let felt = null; go(walker, seconds, { x: 0, z: fast }, (t) => { if (felt === null && t > 3 && walker.speed < fast * 0.97) felt = t; }); return { walker, felt }; };
    const long = 1 / MANNERS[name].tires; assert.equal(long, name === 'white' ? 2 : 1, 'the black book lasts twice as long'); const run = runs(RUN, 50 * long); assert.ok(run.felt > 25 * long, `${name} runs for ${run.felt} s`); assert.ok(run.walker.speed > RUN * 0.6 && run.walker.speed < RUN * 0.7, `${name} ${run.walker.speed}`); const dash = runs(DASH, 40 * long); assert.ok(dash.felt > 8.5 * long && dash.felt < 14 * long, `${name} dashes for ${dash.felt} s`); assert.ok(dash.walker.speed < RUN * 0.7);
    const spent = run.walker; let whole = null; assert.ok(spent.tired > 0.95); assert.equal(spent.rolls(), false, 'there is nothing left to roll with'); go(spent, 10, { x: 0, z: 0 }, (t) => { if (whole === null && spent.tired < 0.05) whole = t; }); assert.ok(whole > 5.5 && whole < 9, `${name} rests for ${whole} s`); go(spent, 1.5, { x: 0, z: RUN }); assert.ok(Math.abs(spent.speed - RUN) < 0.5, 'and is as before');
    const walks = walkerOf(name); go(walks, 30, { x: 0, z: WALK }); assert.ok(walks.tired < 0.01, 'nobody becomes tired of walking'); const told = walkerOf(name); go(told, 40, { x: 0, z: DASH, told: true }); assert.ok(Math.abs(told.speed - DASH) < 1, 'somebody else goes as fast as their own page says');
    const leaps = walkerOf(name); const tops = []; let top = 0; go(leaps, 26 * long, (t) => ({ x: 0, z: 0, leap: !leaps.air && Math.round(t * 60) % 6 === 0 }), () => { top = Math.max(top, leaps.y); if (leaps.landed) { tops.push(top); top = 0; } }); for (let i = 1; i < 8; i++) assert.ok(tops[i] > tops[0] - 1, `${name} leap ${i}: ${tops[i]}`); assert.ok(tops.at(-1) < tops[0] * 0.85, `${name} ${tops.at(-1)} after ${tops[0]}`);
  }
});

test('one press is one roll: it takes them further than their feet would, and they run on as fast as before', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); go(walker, 1.5, { x: 0, z: RUN }); const from = walker.z; let end = null; const did = tumbling(walker, 3, { x: 0, z: RUN }, (t) => t < 1 / 120, () => { if (end === null && !walker.tumbles) end = walker.z; }); assert.deepEqual(did, ['roll'], name); assert.ok(end - from > RUN * ROLL.goes * 1.1 && end - from < 130, `${name} ${end - from}`); assert.ok(Math.abs(walker.speed - RUN) < 1); assert.ok(Math.abs(walker.x) < 0.5, 'straight ahead');
    const slow = walkerOf(name); go(slow, 1.5, { x: 0, z: WALK * 0.5 }); const was = slow.z; slow.rolls(); go(slow, 1.2, { x: 0, z: WALK * 0.5 }); assert.ok(slow.z - was > WALK * 1.2 * 1.5, `${name}: further than at a walk`); assert.ok(slow.z - was < end - from, `${name}: less from a slow walk`); assert.equal(slow.acts, null);
    const mashed = walkerOf(name); go(mashed, 1.5, { x: 0, z: RUN }); const often = tumbling(mashed, 0.55, { x: 0, z: RUN }, () => true); assert.deepEqual(often, ['roll'], 'whoever presses on and on does not begin anew in the middle of it');
    const stands = walkerOf(name); go(stands, 0.5, { x: 0, z: 0 }); assert.deepEqual(tumbling(stands, 3, { x: 0, z: 0 }, (t) => t < 1 / 120), ['star'], 'on one spot there is nowhere to roll to'); assert.ok(Math.hypot(stands.x, stands.z) < 12, `${name} ${stands.x} ${stands.z}`); assert.ok(stands.feet.every((f) => f.down));
  }
});

test('pressed again at the end of a roll it becomes a somersault, and then one backward; much too early or too late it is none', () => {
  for (const name of NAMES) {
    const late = (at) => { const walker = walkerOf(name); go(walker, 1.5, { x: 0, z: RUN }); let pressed = 0; return tumbling(walker, 6, { x: 0, z: RUN }, (t, w) => { if (pressed === 0) { pressed = 1; return true; } if (pressed < 3 && w.tumbles && w.since > at && !w.pressed_) { w.pressed_ = w.acts; pressed++; return true; } if (w.pressed_ !== w.acts) w.pressed_ = null; return false; }); };
    assert.deepEqual(late(0.72), ['roll', 'flip', 'back'], name); assert.deepEqual(late(0.66), ['roll', 'flip', 'back'], `${name}: a little too early is kept`); assert.deepEqual(late(0.15), ['roll'], `${name}: much too early is not`);
    const again = walkerOf(name); go(again, 1.5, { x: 0, z: RUN }); assert.deepEqual(tumbling(again, 4, { x: 0, z: RUN }, (t) => t < 1 / 120 || Math.abs(t - 2.5) < 1 / 120), ['roll', 'roll'], `${name}: after a while it begins with a roll again`);
  }
});

test('in the air the key sends them down head first, and they roll on without a stop; close to the floor it waits for it', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); go(walker, 1.5, { x: 0, z: RUN }); go(walker, 0.34, (t) => ({ x: 0, z: RUN, leap: t < 0.02, held: true })); assert.ok(walker.air && walker.y > 15, `${name} ${walker.y}`); let least = 1e9; let falls = 0; let was = walker.y; const did = tumbling(walker, 2, { x: 0, z: RUN }, (t) => t < 1 / 120, () => { if (walker.tumbles) least = Math.min(least, walker.speed); falls = Math.max(falls, (was - walker.y) * 60); was = walker.y; }); assert.deepEqual(did, ['dive', 'roll'], name); assert.ok(falls > 100, `${name} falls ${falls}`); assert.ok(!walker.air && walker.acts === null && Math.abs(walker.speed - RUN) < 1);
    const low = walkerOf(name); go(low, 1.5, { x: 0, z: RUN }); low.step(1 / 60, { x: 0, z: RUN, leap: true }); let down = false; for (let i = 0; i < 90 && !down; i++) { const { y } = low; low.step(1 / 60, { x: 0, z: RUN }); down = low.air && low.y < y && low.y < 8; } assert.ok(down && low.air, name); assert.deepEqual(tumbling(low, 2, { x: 0, z: RUN }, (t) => t < 1 / 120), ['roll'], `${name}: from so low nobody dives`);
  }
});

test('they are books: over their edges they go, no corner of them is ever in the ground, and at the end they stand on their feet', () => {
  const grounds = { flat: null, stairs: (z) => 3.8 * Math.floor(z / 12), down: (z) => -3.8 * Math.floor(z / 12), hill: (z) => 10 * Math.sin(z * 0.04) };
  for (const [kind, high] of Object.entries(grounds)) for (const name of NAMES) for (const act of OVER) for (const fast of act === 'star' ? [0] : [RUN, DASH]) {
    const walker = walkerOf(name); const at = (z) => high?.(z) ?? 0; if (high) walker.floors = (_, z) => at(z); let touched = 0; let turned = 0; const stood = [0, 0]; const step = (t, want) => { if (high) walker.base = at(walker.z); walker.step(1 / 60, want); }; const what = `${name} ${act} ${kind} ${fast}`;
    if (high) { walker.base = at(0); walker.y = walker.base; } for (let i = 0; i < 90; i++) step(i, { x: 0, z: fast }); if (act === 'dive') for (let i = 0; i < 24; i++) step(i, { x: 0, z: fast, leap: i === 0, held: true }); walker.do(act); assert.equal(walker.acts, act, what);
    for (let i = 0; i < 200; i++) { step(i, { x: 0, z: i < 60 ? fast : 0 }); const corners = cornersOf(walker).map((p) => p[1] - at(p[2])); assert.ok(Math.min(...corners) > -0.05, `${what} ${i}: ${Math.min(...corners)}`); if (Math.min(...corners) < 0.3) touched++; const body = bone(walker, 'body'); if (body[5] < -0.8) turned++; if (i >= (high ? 120 : 180)) walker.feet.forEach((f, k) => { if (f.down) stood[k]++; }); }
    assert.ok(turned > 3, `${what} is over once: ${turned}`); if (act === 'roll' || act === 'dive') assert.ok(touched > 9, `${what} lies on the ground: ${touched}`); else if (!high) assert.equal(touched, 0, `${what} is free of it`); assert.equal(walker.acts, null, what); assert.ok(stood.every((n) => n > (high ? 0 : 19)), `${what} stands: ${stood}`); assert.ok(!walker.air && bone(walker, 'body')[5] > 0.97, what);
  }
});

test('nobody rolls against a wall: where there is no room they go over backward, and where there is none at all they turn on the spot', () => {
  for (const name of NAMES) for (const [front, behind, does] of [[25, -400, 'back'], [25, -25, 'star'], [400, -400, 'roll']]) { const walker = walkerOf(name); walker.floors = (_, z) => (z > front || z < behind ? 40 : 0); go(walker, 0.4, { x: 0, z: 14 }); walker.rolls(); assert.equal(walker.acts, does, `${name} ${front}`); go(walker, 1.6, { x: 0, z: 0 }, () => assert.ok(walker.z < front && walker.z > behind, `${name} ${does} ${walker.z}`)); }
});

test('the arm at the open side goes along the layer and never leaves it, and the other one stays below', () => {
  for (const name of NAMES) { const walker = walkerOf(name); const { book, joints } = walker.build; go(walker, 6, (t) => ({ x: 0, z: RUN, leap: Math.floor(t) % 2 === 1 && t % 1 < 0.02, held: true }), () => { const slide = bone(walker, 'rootS'); const at = joints.shoulderS[1] + slide[7] - bone(walker, 'body')[7]; assert.ok(at > book.sily[0] - 3 && at < book.sily[1] + 3, name); }); assert.ok(joints.shoulderB[1] <= book.y[0] + 1, `${name}: it comes out below`); assert.ok(joints.shoulderS[0] > 0 && joints.shoulderB[0] < 0, `${name}: the spine is on the other side`); }
});

test('somebody who jumps bends first, comes down again, and is pressed when they land', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); let high = 0; let landed = 0; let left = 0; let press = 0; go(walker, 3, (t) => ({ x: 0, z: 0, leap: t > 0.5 && t < 0.52 }), () => { high = Math.max(high, walker.y); landed += walker.landed ? 1 : 0; left += walker.left ? 1 : 0; press = Math.max(press, walker.press.x); });
    assert.equal(left, 1); assert.equal(landed, 1); assert.ok(high > 12 && high < 45, `${name}: ${high.toFixed(1)}`); assert.equal(walker.y, 0); assert.equal(walker.air, false); assert.ok(press > 0.25, `${name}: the layer gives`); assert.ok(Math.abs(walker.press.x) < 0.05, 'and comes back');
  }
});

test('whoever becomes another in the air goes on as fast and as high', () => {
  const walker = walkerOf('lubo'); go(walker, 1.4, (t) => ({ x: 0, z: RUN, leap: t > 1 && t < 1.02 })); assert.ok(walker.air); const other = walkerOf('white'); other.follow(walker); assert.deepEqual([other.x, other.y, other.z, other.speed, other.air], [walker.x, walker.y, walker.z, walker.speed, true]); let landed = 0; go(other, 2, { x: 0, z: 0 }, () => { landed += other.landed ? 1 : 0; }); assert.equal(landed, 1);
});

test('whoever becomes another while they go goes on with the same step', () => {
  for (const speed of [WALK, RUN, DASH]) for (const n of [125, 131, 140]) { const walker = walkerOf('lubo'); for (let i = 0; i < n; i++) walker.step(1 / 60, { x: 0, z: speed }); const other = walkerOf('bordo'); other.follow(walker); const was = other.phase; assert.equal(was, walker.phase); other.step(1 / 60, { x: 0, z: speed }); const on = (other.phase - was + 1) % 1; assert.ok(on > 0 && on < 0.08, `${speed.toFixed(0)} after ${n}: ${was.toFixed(3)} and then ${other.phase.toFixed(3)}`); }
});

test('whoever takes over in the air hangs there as the one before did, from the first picture on', () => {
  const walker = walkerOf('lubo'); go(walker, 1.3, (t) => ({ x: 0, z: RUN, leap: t > 1 && t < 1.02 })); assert.ok(walker.air); const other = walkerOf('lubo'); const stands = Float32Array.from(other.bones); other.follow(walker); const far = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0); assert.ok(far(stands, walker.bones) > 3); assert.ok(far(other.bones, walker.bones) < 0.6, `${far(other.bones, walker.bones)}`);
});

test('a flower is the one of the garden: four, eight or sixteen petals in rings, open and shut', () => {
  assert.deepEqual([4, 8, 16].map((n) => petalsOf(n).length), [4, 8, 16]); assert.deepEqual([...new Set(petalsOf(8).map((one) => one.lift))], [32, 14]); assert.deepEqual([...new Set(petalsOf(16).map((one) => one.lift))], [40, 30, 18, 8]); assert.equal(bent(24, 0), SHUT); assert.equal(bent(24, 1), 24);
  assert.equal(PETAL.long, 130.11); assert.ok(HEART.length > 40 && LEAF.length > 20);
  const stand = { x: 0, z: 0, yaw: 0, s: 0.07, stem: 205, bend: 0, rx: 14, ry: 0 }; const rig = new Rig({ n: 8, tint: 'white' }, stand); assert.equal(rig.pose(0).bends[0], 32); rig.gone().grow(0, stand); assert.equal(rig.pose(0).up, 0); const grown = rig.pose(3); assert.equal(grown.up, 1); assert.ok(Math.abs(grown.bends[0] - 32) < 0.01); const land = rig.hop(4, CELL, 0, { high: 6 }); assert.ok(rig.pose(4.3).lift > 3); assert.ok(Math.abs(rig.pose(land).lift) < 0.01); assert.equal(rig.pose(land).x, CELL);
  const [up, side] = aim(10, 10, 0, 0); assert.ok(Math.abs(up) < 1e-9); assert.ok(Math.abs(side - 45) < 1e-9);
});

const guest = (more = {}) => ({ x: 0, z: 0, y: 0, eye: 37, seen: null, far: 150, eyeAt: [0, -150], ahead: 0, sky: 0, speed: 0, way: [0, 0], rest: 2, ...more });
const live = (meadow, from, seconds, who, each) => { let t = from; for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; const one = who(t - from); meadow.step(t, 1 / 60, one); each?.(t, one); } return t; };
const everybody = (meadow) => meadow['minds']; const garden = (taken = () => false) => { const meadow = new Meadow(new Cubes(), new Stir(), 700, taken); meadow.begin(1, 0, 0, 0); return meadow; };
const roamers = (meadow) => everybody(meadow).filter((one) => one.roams && !one.leaving); const bits = (list) => [...list].reduce((n, v) => n + v.toString(2).replaceAll('0', '').length, 0);

test('nobody walks through the ground or over it: up and down small steps, over what is flat, and onto a cube that rises, their feet are on it', () => {
  for (const name of NAMES) { const walker = walkerOf(name); const high = (x, z) => (z < 40 ? 0 : z < 160 ? Math.floor((z - 40) / 12 + 1) * CELL : z < 190 ? 10 * CELL : z < 310 ? (10 - Math.floor((z - 190) / 12) - 1) * CELL : 0); walker.floors = high; walker.place(0, 0, 0); let [off, in_, n] = [0, 0, 0]; go(walker, 9.5, () => { walker.base = Math.max(high(0, walker.z + 3), high(0, walker.z - 3)); return { x: 0, z: WALK }; }, () => { for (const f of walker.feet) if (f.down && !walker.air) { n += 1; const under = Math.max(high(f.x, f.z - 3), high(f.x, f.z + 3)); if (f.on - under > 1.2) off += 1; if (under - f.on > CELL + 1.2) in_ += 1; } }); assert.ok(walker.z > 330, `${name} got to ${walker.z.toFixed(0)}`); assert.ok(off / n < 0.03 && in_ / n < 0.03, `${name}: ${off} over it and ${in_} in it of ${n}`); }
  const walker = walkerOf('lubo'); let up = 0; walker.floors = () => up; walker.place(0, 0, 0); go(walker, 4, () => { up = Math.min(30, up + 0.2); walker.base = up; return { x: 0, z: 0 }; }, () => { assert.ok(Math.abs(walker.y - up) < 0.6); }); assert.ok(!walker.air);
});
test('the floor lies flat where nothing is the matter, and somebody walks over a garden as over everything else', () => {
  for (const one of [...BED, ...PLACES]) assert.ok(!('high' in one)); const land = new Land(); land.begin(1, 1, 0, 0); for (let r = -40; r <= 40; r += 5) for (let c = -40; c <= 40; c += 5) { assert.equal(land.top(c, r), 0); assert.ok(land.whole(c, r)); } land.gather(0, 0, () => true); assert.equal(land.cubes, 0, 'and no cube of it has sides'); assert.ok(land.many < 1100, `${land.many} pieces`);
  const floor = readFileSync(`${root}src/soon/cubes.ts`, 'utf8'); assert.match(floor, /vec4\(p\.x, aHow\.w \+ \.05, p\.y, 1\.\)/, 'and what is written on it lies on it');
  const walker = walkerOf('lubo'); const [x, z] = middle(0, 0); walker.place(x, z - SPAN, 0); go(walker, 9, { x: 0, z: WALK }, () => { assert.equal(walker.y, 0); });
});

test('where a cube is higher the ground has a side, somebody stands on it, and it never leaps', () => {
  let goal = 0; const live = Int32Array.from([0, 0]); const spot = { name: 'one', c: 0, r: 0, round: 6, lies: () => 0, live, goes: () => goal }; const land = new Land(null, () => [spot]); let t = 0; const next = () => { t += 1 / 60; land.begin(t, t, 0, 0); }; next(); assert.equal(land.top(0, 0), 0); goal = 30; let was = 0; let most = 0; for (let i = 0; i < 240; i++) { next(); const now = land.top(0, 0); most = Math.max(most, now); assert.ok(Math.abs(now - was) <= 100 / 60, `${now - was}`); was = now; } assert.ok(most < 33, `${most}`); assert.ok(Math.abs(was - 30) < 0.02); assert.equal(land.top(1, 0), 0); const [x, z] = [CELL / 2, CELL / 2]; assert.ok(Math.abs(land.floor(x, z, 30) - 30) < 0.02); assert.ok(land.hit(x + CELL, z, 0, 5)); land.gather(0, 0, () => true); assert.ok(land.cubes > 0);
});

test('a garden is the sparkle in cubes, the same on both sides, and the few flowers in it have room', () => {
  assert.ok(Math.abs(sparkle(1, 0)) < 1e-9 && Math.abs(sparkle(0, -1)) < 1e-9); assert.ok(sparkle(0, 0) < -0.4 && sparkle(0.6, 0.6) > 0.2); const at = new Map(BED.map((one) => [`${one.x} ${one.z}`, one])); for (const { x, z, deep } of BED) { assert.equal(at.get(`${-1 - x} ${z}`)?.deep, deep); assert.equal(at.get(`${z} ${x}`)?.deep, deep); }
  assert.ok(PLACES.length >= 7 && PLACES.length <= 10, `${PLACES.length}`); assert.deepEqual([...new Set(PLACES.map((one) => one.row))].sort(), [0, 1, 2]); for (const one of PLACES) { assert.ok(at.get(`${one.x} ${one.z}`)?.deep > 1); const near = PLACES.filter((two) => two !== one).map((two) => Math.hypot(one.x - two.x, one.z - two.z)); assert.ok(Math.min(...near) >= 2.2, 'their heads do not touch'); assert.ok(Math.min(...near) < 7, 'and nobody stands alone'); }
});

test('gardens lie on the floor like the petals of a cube, in flower, and between four of them one can walk through', () => {
  for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const [a, b, c, d] = turned(i, j); assert.equal(Math.abs(a * d - b * c), 1); const [x, z] = placed(i, j, 0, 0); assert.deepEqual(bedOf(x, z), [i, j]); assert.ok(away(...middle(i, j)) < -30); assert.ok(away(i * SPAN, j * SPAN) > 100, 'a place is free'); assert.ok(away((i + 0.5) * SPAN, j * SPAN) > 2.5 * CELL, 'and so are its gates'); }
  let [open, blooms, closed] = [0, 0, 0]; for (let r = 0; r < PERIOD; r++) for (let c = 0; c < PERIOD; c++) { const [much, flower, kind] = REST.subarray((r * PERIOD + c) * 3, (r * PERIOD + c) * 3 + 3); assert.ok([0, 0.32, 0.62, 1].some((one) => Math.abs(one - much) < 1e-6)); assert.ok([0, 0.55, 1].some((one) => Math.abs(one - flower) < 1e-6)); assert.ok([0, 1, 2, 3].includes(kind)); if (flower) { blooms += 1; assert.ok(away((c + 0.5) * CELL, (r + 0.5) * CELL) < 0, 'nothing flowers outside of a garden by itself'); } else if (much) open += 1; else closed += 1; }
  assert.ok(blooms > 20 && open > 150 && closed > open * 2, `${blooms} ${open} ${closed}`);
});

test('under the star stands the name of the brand, upright and built of cubes, and one reads it from where one arrives', () => {
  for (const narrow of [false, true]) {
    const [name, bud, heart] = new Town(narrow).first; assert.deepEqual([name.name, bud.name, heart.name], ['budlum', 'bud', 'heart']); assert.equal(name.x, 0); assert.ok(name.z > 1500 && MOON[2] > 0.9); assert.equal(name.size, CELL, 'its cubes are those of the floor'); for (const one of [bud, heart]) assert.ok(Math.abs(one.size / CELL - 3) < 1e-9 && Math.abs(one.deep / CELL - Math.round(one.deep / CELL)) < 1e-9, 'and so are those the others are made of'); assert.ok(name.rows * name.size > 2.9 * 52, 'as high as a house'); assert.ok(name.along[0] === -1, 'its left as one reads it is where x is more');
    const solid = (c) => Array.from({ length: name.rows }, (_, r) => name.grid[r * name.cols + c]).filter(Boolean).length; const columns = Array.from({ length: name.cols }, (_, c) => solid(c)); assert.equal(columns[0], name.rows, 'the stem of the b'); assert.equal(columns.at(-1), name.rows, 'and that of the m'); assert.equal(columns.join(' ').split(/(?:\b0 ){3,}/).length, 6, 'six letters');
    const far = new Town(narrow).round(0, name.z + 2000, 4000).filter((one) => one !== name && one.z > name.z && one.z < name.z + 5000 && Math.abs(one.x) < one.z * 0.4); assert.equal(far.length, 0, 'behind it there is only the sky');
    // His wall reaches further than his face on every side, and the face stands as high as it always did.
    assert.deepEqual([bud.cols, bud.rows], [30, 17]); assert.match(readFileSync(`${root}src/soon/towers.ts`, 'utf8'), /high: 17, left: 9, top: 6/);
    // Both of the others can be seen from there as soon as one turns round, one to each side.
    assert.ok(bud.x > 600 && heart.x < -600); const wide = Math.atan((name.cols * name.size) / 2 / name.z) * 2; assert.ok(wide < (narrow ? 0.48 : 0.84) && wide > 0.3, `${wide}`);
  }
});

test('nobody walks through a wall: they fall over before it, can stand under it, and no flower grows in it', () => {
  const town = new Town(false); const [name] = town.first; const at = (col, off) => [name.x + name.along[0] * (col * name.size - name.wide), name.z + off]; const front = -name.deep / 2; const [x, z] = at(1.5, front - 3); const hit = town.hit(x, z, 0, 10); assert.ok(hit); assert.equal(hit.wall, name); assert.ok(hit.from[1] < -0.99 && Math.abs(hit.z - (name.z + front - 10)) < 1e-6); assert.equal(town.hit(hit.x, hit.z - 0.01, 0, 10), null);
  assert.equal(town.hit(...at(33, 0), 0, 10), null, 'between two letters there is a way'); assert.equal(town.hit(x, z, name.rows * name.size + 1, 10), null, 'and over them'); assert.equal(town.hit(0, 0, 0, 10), null); assert.ok(town.taken(...at(1.5, 0)) && !town.taken(0, 0));
  assert.equal(town.free([0, 40, 0], [0, 60, -150]), 1); assert.ok(town.free([x, 40, name.z - 60], [x, 40, name.z + 60]) < 0.5, 'and the eye does not stand behind one'); const close = town.free([x, 40, name.z + front - 10], [x, 40, name.z + front + 146]); assert.ok(close * 156 < 10, `nor in one: ${close}`);
  const walker = walkerOf('green'); walker.place(x, name.z - 160, 0); let thrown = 0; go(walker, 3, { x: 0, z: RUN }, () => { const wall = town.hit(walker.x, walker.z, walker.y, 10); if (!wall) return; const fast = walker.speed; walker.x = wall.x; walker.z = wall.z; if (fast > WALK) { thrown += 1; walker.bump(wall.from[0], wall.from[1], fast / RUN); } assert.ok(walker.z <= name.z + front - 9.99); }); assert.equal(thrown, 1); assert.equal(walker.acts, 'fall');
});

test('whatever comes down goes through the floor like a wave, and out again', () => {
  const stir = new Stir(); stir.wave(0, 0, 4, 1); let [near, far] = [0, 0]; for (let t = 4; t < 6.4; t += 1 / 60) { stir.step(t); near = Math.max(near, stir.heave(12, 0)); far = Math.max(far, stir.heave(60, 0)); } assert.ok(near > far && far > 0.2, `${near} ${far}`); assert.equal(stir.heave(12, 0), 0); stir.wave(0, 0, 7, 1); stir.clear(); stir.step(7.1); assert.equal(stir.heave(2, 0), 0);
});

test('the crosses in the cubes open where somebody steps, flower where a flower stands, and shut again behind them', () => {
  const cubes = new Cubes(); const at = (c, r) => [...cubes.now.subarray((r * 128 + c) * 4, (r * 128 + c) * 4 + 4)]; cubes.step(CELL * 3.5, CELL * 2.5, 0); cubes.read(0.3); assert.ok(at(3, 2)[0] > 200); assert.equal(at(4, 2)[0], 0); cubes.read(3); assert.deepEqual(at(3, 2), [0, 0, 0, 0]);
  cubes.keep(CELL * 5.5, CELL * 5.5, 4, 3); cubes.read(5.5); assert.deepEqual(at(5, 5).slice(2), [255, 4]); cubes.step(CELL * 5.5, CELL * 5.5, 6); cubes.read(60); assert.equal(at(5, 5)[2], 255, 'it flowers as long as somebody stands on it'); cubes.leave(CELL * 5.5, CELL * 5.5, 61); cubes.read(64); assert.deepEqual(at(5, 5), [0, 0, 0, 0]);
  const wave = new Cubes(); wave.wave(0.5, 0.5, 0, 6); const open = (t) => { wave.read(t); let n = 0; for (let i = 0; i < wave.now.length; i += 4) n += wave.now[i] ? 1 : 0; return n; }; assert.ok(open(0.05) < open(0.3)); assert.equal(open(3), 0);
});

test('the card hears of the cubes only when one of them is another than before', () => {
  const cubes = new Cubes(); cubes.keep(CELL * 2.5, CELL * 2.5, 0, 1); cubes.read(0.2); assert.equal(cubes.fresh, true); cubes.read(5); cubes.fresh = false; for (let t = 5; t < 7; t += 1 / 60) cubes.read(t); assert.equal(cubes.fresh, false, 'a flower stands there and nothing changes'); cubes.step(CELL * 9.5, CELL * 2.5, 7); cubes.read(7.1); assert.equal(cubes.fresh, true); cubes.read(12); cubes.fresh = false; cubes.read(12.1); assert.equal(cubes.fresh, false);
});

test('pictures have fewer points only where that helps, and all of them again where there is time again', () => {
  const live = (takes, seconds) => { const sharp = new Sharp(); let t = 0; let low = 1; let changes = 0; let last = 1; while (t < seconds) { const since = takes(sharp.now, t); t += since; sharp.step(since); low = Math.min(low, sharp.now); if (sharp.now !== last) { changes += 1; last = sharp.now; } } return { now: sharp.now, low, changes }; }; const shown = (needs) => Math.ceil((needs - 0.0001) * 60) / 60;
  assert.deepEqual(live(() => 1 / 60, 60), { now: 1, low: 1, changes: 0 }); assert.deepEqual(live((_, t) => (Math.floor(t / 2) === Math.floor((t + 1 / 60) / 2) ? 1 / 60 : 0.3), 120), { now: 1, low: 1, changes: 0 }, 'one long picture now and then is no reason');
  const saves = live(() => 1 / 30, 600); assert.equal(saves.now, 1, 'a phone that saves its power shows thirty a second either way'); assert.equal(saves.changes, 2, 'and it is tried once'); assert.equal(live((_, t) => (t > 5 && t < 10 ? 0.05 : 1 / 60), 30).now, 1);
  const busy = live((sharp, t) => shown((t > 5 && t < 15 ? 0.045 : 0.009) * sharp * sharp), 60); assert.ok(busy.low < 0.6, 'a card with too much to do gets less'); assert.equal(busy.now, 1, 'and all of it again afterwards');
  const slow = live((sharp) => shown(0.03 * sharp * sharp), 600); assert.ok(slow.now > 0.6 && slow.now < 0.8, `${slow.now}`); assert.ok(slow.changes < 20, `${slow.changes} changes in ten minutes`); assert.equal(live((sharp) => 0.1 + 0.5 * sharp * sharp, 30).now, STEPS.at(-1), 'also where a picture takes half a second');
  assert.equal(live((sharp) => shown(0.15 * sharp * sharp), 60).low, 0.47, 'nobody sees the two coarsest where the world keeps up without them'); const weak = live((sharp) => 0.3 * sharp * sharp, 60); assert.ok(weak.now < 0.47 && 0.3 * weak.now ** 2 <= BEHIND, `${weak.now}: where it would fall behind, they keep it in time`);
});

test('one can stand on whatever is built of cubes, and from below nobody is on top of it', () => {
  const town = new Town(false); const [name] = town.first; let high = 0; let steps = 0; for (let col = 0; col < name.wide * 2 / name.size; col++) for (let row = 1; row <= name.rows; row++) { const [x, z] = [name.x + name.along[0] * (col * name.size - name.wide + name.size / 2), name.z]; const floor = town.floor(x, z, row * name.size, 1); if (floor > 0) { steps += 1; high = Math.max(high, floor); assert.ok(floor <= row * name.size + 1.01); assert.ok([0, -1, 1].some((i) => town.inside(x + i * name.size, floor - name.size / 2, z)), 'there is a cube under them, or under one side of their feet'); const under = town.under(x, z, floor); assert.equal(under?.wall, name); assert.equal(town.under(x, z, floor + 9), null); } } assert.ok(steps > 40 && high > name.size * 4, `${steps} ${high}`); assert.equal(town.floor(name.x, name.z - 600, 50, 1), 0); assert.ok(name.size <= REACHES, 'and two leaps lead onto it');
});

/** Hands without a page: what the window and the world would hear is said to them. */
async function handsOf(gripping = null) {
  const heard = new Map(); const was = globalThis.addEventListener; const page = globalThis.document; const wide = [globalThis.innerWidth, globalThis.innerHeight]; const on = (name, does) => { heard.set(name, [...(heard.get(name) ?? []), does]); }; const thing = { /* The world itself never shows a menu; the rest of the page only as long as somebody looks round. */ addEventListener: (name, does) => on(name === 'contextmenu' ? 'menu here' : name, does), setPointerCapture: () => undefined, offsetParent: null, getBoundingClientRect: () => ({ left: 0, top: 0, width: 9, height: 9 }), classList: { add: () => undefined, remove: () => undefined, contains: () => false }, style: { removeProperty: () => undefined, setProperty: () => undefined } };
  globalThis.addEventListener = on; globalThis.document = { addEventListener: () => undefined }; globalThis.Element ??= class {}; globalThis.innerWidth = 1000; globalThis.innerHeight = 600; const { Hands } = await import('../../src/soon/hands.ts'); const hands = new Hands(thing, { ...thing, addEventListener: () => undefined }, thing); hands.gripping = gripping;
  const say = (name, more) => { const event = { stopped: false, preventDefault() { this.stopped = true; }, composedPath: () => [null], timeStamp: 1e5, ctrlKey: false, ...more }; for (const does of heard.get(name) ?? []) does(event); return event; };
  /** A second button makes no sound of its own: a mouse only says that something moved. */ let buttons = 0; const mouse = { at: [0, 0], to(x, y, more = {}) { this.at = [x, y]; say('pointermove', { pointerType: 'mouse', pointerId: 1, button: -1, buttons, clientX: x, clientY: y, ...more }); }, down(button = 0, more = {}) { const first = !buttons; buttons |= button ? 2 : 1; return say(first ? 'pointerdown' : 'pointermove', { pointerType: 'mouse', pointerId: 1, button, buttons, clientX: this.at[0], clientY: this.at[1], ...more }); }, up(button = 0) { buttons &= ~(button ? 2 : 1); return say(buttons ? 'pointermove' : 'pointerup', { pointerType: 'mouse', pointerId: 1, button, buttons, clientX: this.at[0], clientY: this.at[1] }); } };
  const finger = (name, id, x, y) => say(name, { pointerType: 'touch', pointerId: id, button: 0, buttons: 1, clientX: x, clientY: y }); return { hands, say, mouse, finger, key: (name, code, timeStamp, repeat = false) => say(name, { code, timeStamp, repeat }), ends: () => { globalThis.addEventListener = was; globalThis.document = page; [globalThis.innerWidth, globalThis.innerHeight] = wide; } };
}
const waits = (ms) => new Promise((done) => { setTimeout(done, ms); });

test('a key that is held is pressed once, whatever the system makes of it: one press is one roll', async () => {
  const { hands, key, ends } = await handsOf();
  try {
    key('keydown', 'KeyE', 1000); for (let t = 1500; t < 3000; t += 30) key('keydown', 'KeyE', t, true); /* Some let go of it and press it again. */ for (let t = 3000; t < 4500; t += 33) { key('keyup', 'KeyE', t); key('keydown', 'KeyE', t + 1); } const first = hands.read(); assert.equal(first.rolls, 1); assert.equal(first.pulls, 0, 'and it has no card any more'); assert.equal(first.card, false); assert.equal(hands.read().rolls, 0); key('keyup', 'KeyE', 5000);
    for (let i = 0; i < 5; i++) { key('keydown', 'KeyE', 5100 + i * 160); key('keyup', 'KeyE', 5170 + i * 160); } assert.equal(hands.read().rolls, 5); assert.equal(hands.read().talk, false); key('keydown', 'KeyC', 7000); key('keydown', 'KeyC', 7500, true); assert.equal(hands.read().talk, true); assert.equal(hands.read().talk, false); const f = key('keydown', 'KeyF', 8000); assert.equal(f.stopped, false, 'that one means nothing'); assert.equal(hands.read().talk, false); /* And neither does the one that was for what only they can do: a click is for that. */ const q = key('keydown', 'KeyQ', 8100); assert.equal(q.stopped, false); const none = hands.read(); assert.deepEqual([none.pulls, none.card, none.key], [0, false, false]); assert.deepEqual([...hands.held], ['talk']); key('keyup', 'KeyQ', 9000); assert.deepEqual(hands.read().shots, []); hands.roll(); assert.equal(hands.read().rolls, 1, 'and the button of a phone is the same key');
  } finally { ends(); }
});

test('the right button of a mouse is the hand, and the left one looks round, both at once if need be', async () => {
  const { hands, mouse, say, ends } = await handsOf();
  try {
    mouse.to(300, 200); mouse.down(2); let now = hands.read(); assert.deepEqual([now.pulls, now.card, now.aim, now.grip], [1, true, [300, 200], null]); assert.deepEqual(hands.buttons, ['card']); mouse.to(420, 240); now = hands.read(); assert.deepEqual([now.side, now.up, now.pulls, now.aim, now.shots], [0, 0, 0, [420, 240], []], 'nothing turns, and nothing flies yet');
    assert.equal(say('contextmenu', {}).stopped, true, 'and no menu comes up for it'); mouse.down(); assert.deepEqual(hands.buttons, ['card', 'look']); mouse.to(470, 240); now = hands.read(); assert.ok(now.side > 0.1); assert.equal(now.card, true, 'the card stays in the hand'); mouse.up(); mouse.up(2); now = hands.read(); assert.deepEqual([now.card, now.shots, now.taps], [false, [[470, 240]], []], 'it flies to where it was let go'); assert.deepEqual(hands.read().shots, []);
    mouse.down(2); mouse.up(2); now = hands.read(); assert.deepEqual([now.pulls, now.card, now.key, now.shots, now.taps], [1, false, false, [[470, 240]], []], 'and a click is one as well'); assert.equal(say('contextmenu', {}).stopped, true, 'nor when it is let go'); mouse.down(); assert.deepEqual(hands.buttons, ['look']); mouse.to(470, 300); now = hands.read(); assert.deepEqual([now.pulls, now.card, now.aim], [0, false, [470, 300]]); assert.ok(now.up > 0.1); mouse.up(); now = hands.read(); assert.deepEqual([now.aim, now.shots], [null, []]); assert.equal(say('contextmenu', { timeStamp: 2e5 }).stopped, false, 'elsewhere a page keeps its menu');
    /* A mouse with one button, and a trackpad. */ mouse.down(0, { ctrlKey: true }); mouse.to(520, 300); now = hands.read(); assert.deepEqual([now.side, now.pulls, now.card], [0, 1, true]); mouse.up(); assert.deepEqual(hands.read().shots, [[520, 300]]); for (let i = 0; i < 5; i++) { mouse.down(2); mouse.up(2); } now = hands.read(); assert.equal(now.pulls, 5, 'every press is one pull'); assert.equal(now.shots.length, 5, 'and one card');
    mouse.down(2); hands.read(); say('blur', {}); now = hands.read(); assert.deepEqual([now.card, now.shots], [false, []], 'whoever looks away throws nothing');
  } finally { ends(); }
});

test('a press on the floor takes hold of it, and says of every place where it was, the first one as well, and that it was let go', async () => {
  const { hands, mouse, finger, ends } = await handsOf((x, y) => y > 300);
  try {
    mouse.to(200, 400); mouse.down(2); let now = hands.read(); assert.deepEqual([now.grip, now.trail, now.lets, now.card, now.pulls, now.aim], [[200, 400], [[200, 400]], false, false, 0, null]); mouse.to(230, 410); mouse.to(260, 420); mouse.to(300, 280); now = hands.read(); assert.deepEqual([now.grip, now.trail, now.lets], [[300, 280], [[230, 410], [260, 420], [300, 280]], false], 'wherever it goes from there'); assert.equal(now.side, 0); now = hands.read(); assert.deepEqual([now.grip, now.trail], [[300, 280], []]);
    mouse.up(2); now = hands.read(); assert.deepEqual([now.grip, now.lets, now.shots, now.taps], [null, true, [], []]); assert.equal(hands.read().lets, false); mouse.to(200, 400); mouse.down(2); mouse.up(2); now = hands.read(); assert.deepEqual([now.grip, now.trail, now.lets, now.taps], [null, [[200, 400]], true, []], 'however short it was'); assert.deepEqual([now.pulls, now.shots], [1, [[200, 400]]], 'and a click is a card, on the floor as well'); mouse.down(2); await waits(260); mouse.up(2); now = hands.read(); assert.deepEqual([now.pulls, now.shots], [0, []], 'but not whatever is longer than that'); mouse.to(200, 100); mouse.down(2); now = hands.read(); assert.deepEqual([now.grip, now.card], [null, true], 'and over the floor it is a card'); mouse.up(2); hands.read();
    /* A finger takes hold of it after a while. */ finger('pointerdown', 5, 700, 400); for (let i = 0; i < 6; i++) { assert.equal(hands.read().grip, null); await waits(10); } await waits(180); now = hands.read(); assert.deepEqual([now.grip, now.trail], [[700, 400], [[700, 400]]]); finger('pointermove', 5, 740, 420); now = hands.read(); assert.deepEqual([now.trail, now.side], [[[740, 420]], 0]); finger('pointerup', 5, 740, 420); now = hands.read(); assert.deepEqual([now.grip, now.lets, now.taps], [null, true, []]);
  } finally { ends(); }
});

test('with a card in one hand the other finger shows where it goes: it flies when either of them is lifted', async () => {
  const { hands, finger, ends } = await handsOf();
  try {
    hands.card(true); finger('pointerdown', 7, 600, 200); let now = hands.read(); assert.deepEqual([now.pulls, now.card, now.aim, now.shots, now.held], [1, true, [600, 200], [], false]); finger('pointermove', 7, 640, 220); now = hands.read(); assert.deepEqual([now.aim, now.side], [[640, 220], 0]); finger('pointerup', 7, 640, 220); now = hands.read(); assert.deepEqual([now.shots, now.card, now.aim, now.leap], [[[640, 220]], true, null, false]); finger('pointerdown', 8, 500, 200); hands.card(false); now = hands.read(); assert.deepEqual([now.shots, now.card, now.aim], [[[500, 200]], false, null]); finger('pointerup', 8, 500, 200); assert.deepEqual(hands.read().shots, []);
    /* Without one it looks round, and two come nearer. */ finger('pointerdown', 7, 600, 200); finger('pointermove', 7, 660, 200); assert.ok(hands.read().side > 0.1); finger('pointerdown', 8, 760, 200); finger('pointermove', 8, 860, 200); assert.ok(hands.read().near < 0.7);
  } finally { ends(); }
});

test('the keys are words that lie on the floor, and go when somebody knows them', () => {
  assert.equal(new Keys(false, undefined, true).list.length, 14, 'and one to speak where there are others'); { const [w] = new Keys(false).list; const moved_ = new Keys(false, undefined, true); moved_.lies(3, -2); const [there] = moved_.list; assert.ok(Math.abs(there.x - w.x - 3 * CELL) < 1e-9 && Math.abs(there.z - w.z + 2 * CELL) < 1e-9, 'they lie where somebody arrives'); } for (const touch of [false, true]) { const keys = new Keys(touch); keys.shown = true; const none = new Set(); for (let i = 0; i < 90; i++) keys.step(1 / 60, none, true, () => undefined); const { list } = keys; assert.equal(list.length, touch ? 3 : 12); for (const one of list) { assert.ok(one.there > 0.9 && one.wide > 0 && one.long > 0); assert.ok(!('high' in one)); } keys.shown = false; for (let i = 0; i < 90; i++) keys.step(1 / 60, none, true, () => undefined); assert.ok(keys.list.every((one) => one.there < 0.05)); }
});

test('the first friends come up right beside whoever arrives, each on a cube of its own that flowers under it', () => {
  const meadow = garden(); meadow.calm = true; const t = live(meadow, 1, 6, () => guest({ seen: Math.PI })); const all = roamers(meadow); assert.ok(all.length >= 5 && all.length <= 8, `${all.length}`); for (const { rig, on } of all) { assert.ok(Math.hypot(rig.x.end, rig.z.end) < 60); assert.ok(on && Math.abs(on[0] - rig.x.end) < 1e-6); }
  for (const one of all) for (const two of all) if (one !== two) assert.ok(Math.hypot(one.rig.x.end - two.rig.x.end, one.rig.z.end - two.rig.z.end) > CELL - 0.01, 'never two on one cube'); meadow.cubes.read(t); let blooms = 0; for (let i = 2; i < meadow.cubes.now.length; i += 4) blooms += meadow.cubes.now[i] === 255 ? 1 : 0; assert.equal(blooms, all.length);
});

test('flowers stand in the gardens, always the same ones, and every one of them that is in sight is alive', () => {
  const [x, z] = middle(0, 0); const names = () => { const meadow = garden(); live(meadow, 1, 6, () => guest({ x: x - 40, z: z - 40 })); return everybody(meadow).filter((one) => !one.roams && one.bed).map(({ bed, place, rig }) => [bed.i, bed.j, place, rig.kind.n, rig.kind.tint].join()); }; const [one, two] = [names(), names()]; assert.ok(one.length > 90); assert.ok(one.filter((name) => two.includes(name)).length > one.length * 0.97);
  const meadow = garden(); let t = live(meadow, 1, 7, () => guest({ x: x - 40, z: z - 40 })); const beds = meadow.round(x - 40, z - 40); let there = 0; for (const bed of beds) for (let k = 0; k < PLACES.length; k++) { if (Math.hypot(bed.at[k * 2] - x + 40, bed.at[k * 2 + 1] - z + 40) > meadow.reach - 10) continue; there += 1; assert.ok(bed.gone[k >> 5] >>> (k & 31) & 1, 'nobody is only a picture'); } assert.ok(there > 90);
  // Each of them breathes and does something of its own, the furthest as well, and none of them hops.
  const far = everybody(meadow).filter((mind) => !mind.roams && Math.hypot(mind.rig.x.end - x, mind.rig.z.end - z) > 300); const did = new Set(); live(meadow, t, 20, () => guest({ x: x - 40, z: z - 40 }), (now) => far.forEach((mind) => { if (mind.rig.busy(now)) did.add(mind); assert.ok(Math.abs(mind.rig.lift.at(now)) < 1e-6); })); assert.ok(did.size > far.length * 0.95, `${did.size} of ${far.length}`);
  t = live(meadow, t + 20, 16, (u) => guest({ x: x + u * RUN, z, speed: RUN, way: [RUN, 0], rest: 0 }), () => assert.ok(meadow.size <= meadow.most + 16)); assert.equal(meadow.round(x, z).filter((bed) => Math.hypot(bed.x - x, bed.z - z) < 200).reduce((n, bed) => n + bits(bed.gone), 0), 0, 'and they are home again when nobody is there');
});

test('it is quiet: one hops after another, low, and nobody does it for nothing', () => {
  const meadow = garden(); const up = new Set(); let [hops, most, high] = [0, 0, 0]; const see = (now) => { let n = 0; for (const mind of everybody(meadow)) { const lift = mind.rig.lift.at(now); high = Math.max(high, lift); if (lift > 0.5) { n += 1; if (!up.has(mind)) { up.add(mind); hops += 1; } } else up.delete(mind); } most = Math.max(most, n); };
  let t = live(meadow, 1, 30, (u) => guest({ seen: Math.PI, rest: u }), see); assert.ok(most <= 1, `${most} at once`); assert.ok(hops < 30, `${hops} in half a minute`); hops = 0; t = live(meadow, t, 10, (u) => guest({ z: u * WALK, speed: WALK, way: [0, WALK], rest: 0, seen: Math.PI, eyeAt: [0, u * WALK - 150] }), see); assert.ok(most <= 3 && hops < 30, `${most} ${hops}`); assert.ok(hops > 4, 'but they come along'); assert.ok(high < 9, `${high}`);
});

test('they gather round whoever stands still, look at them, and never stand in the way of whoever watches', () => {
  const meadow = garden(); const [x, z] = [SPAN, SPAN]; const looks = (more = {}) => guest({ x, z, seen: Math.PI, eyeAt: [x, z - 150], ...more }); let t = live(meadow, 1, 4, (u) => guest({ x: (x * u) / 4, z: (z * u) / 4, seen: Math.PI, eyeAt: [(x * u) / 4, (z * u) / 4 - 150], speed: 90, way: [64, 64], rest: 0 })); t = live(meadow, t, 18, (u) => looks({ rest: u })); assert.ok(meadow.along >= 4 && meadow.along <= meadow.crowd + 2, `${meadow.along}`);
  assert.equal(roamers(meadow).filter(({ rig }) => { const [dx, dz] = [rig.x.end - x, rig.z.end - z]; return dz < -14 && Math.abs(dx) < 8; }).length, 0); const turned_ = roamers(meadow).filter(({ rig, see }) => { const to = Math.atan2(x - rig.x.end, z - 80 - rig.z.end); const sees = rig.yaw.end + (see[1].x * Math.PI) / 180; return Math.cos(to - sees) > 0.5; }).length; assert.ok(turned_ > meadow.along * 0.7, `${turned_} of ${meadow.along} look`);
  t = live(meadow, t, 9, (u) => looks({ z: z + u * WALK, speed: WALK, way: [0, WALK], rest: 0, eyeAt: [x, z + u * WALK - 150] })); t = live(meadow, t, 9, () => looks({ z: z + 9 * WALK, eyeAt: [x, z + 9 * WALK - 150] })); assert.ok(meadow.close(x, z + 9 * WALK, 80) >= 3, 'and they come along'); t = live(meadow, t, 14, (u) => looks({ z: z + 9 * WALK + u * RUN, speed: RUN, way: [0, RUN], rest: 0, eyeAt: [x, z + 9 * WALK + u * RUN - 150] })); t = live(meadow, t, 12, (u) => looks({ z: z + 9 * WALK + 14 * RUN, rest: u, eyeAt: [x, z + 9 * WALK + 14 * RUN - 150] })); assert.ok(meadow.along >= 3, `whoever stops has company again: ${meadow.along}`);
});

test('nobody stands in a wall, and new ones come up where something fell', () => {
  const taken = (x) => x > 12; const meadow = garden(taken); const t = live(meadow, 1, 14, () => guest({ seen: Math.PI })); for (const { rig } of roamers(meadow)) assert.ok(!taken(rig.x.end)); for (const bed of meadow.round(0, 0)) if (bed.x > 100) assert.equal(bits(bed.never), PLACES.length);
  const other = garden(); const before = other.along; other.sprout(1.2, 90, 60, 7); assert.equal(other.along, before + 7); for (const { rig } of roamers(other).slice(-7)) assert.ok(Math.hypot(rig.x.end - 90, rig.z.end - 60) < 30); assert.ok(t > 0);
});

test('two never have one cube, however they are thrown about, and there are never too many of them', () => {
  const meadow = garden(); let t = live(meadow, 1, 5, () => guest({ seen: Math.PI })); const apart = () => { const all = roamers(meadow); for (const one of all) for (const two of all) if (one !== two) assert.ok(Math.hypot(one.rig.x.end - two.rig.x.end, one.rig.z.end - two.rig.z.end) > CELL * 0.85); };
  for (let i = 0; i < 14; i++) { meadow.landed(t, 0, 0, 1.2); apart(); meadow.sprout(t, 60 + i, 70, 7); apart(); t = live(meadow, t, 3, () => guest({ seen: Math.PI })); apart(); } t = live(meadow, t, 12, () => guest({ seen: Math.PI })); assert.ok(meadow.along <= meadow.crowd + 3, `${meadow.along}`);
  // The floor is made again, and still flowers where somebody stands.
  meadow.calm = true; t = live(meadow, t, 3, () => guest({ seen: Math.PI })); const cubes = new Cubes(); meadow.lie(cubes, t); cubes.read(t + 2); let blooms = 0; for (let i = 2; i < cubes.now.length; i += 4) blooms += cubes.now[i] === 255 ? 1 : 0; assert.equal(blooms, roamers(meadow).length);
});

test('whoever walks through them takes the flowers along, and they stand up again', () => {
  const meadow = garden(); meadow.calm = true; const [mx, mz] = middle(0, 0); let t = live(meadow, 1, 4, () => guest({ x: mx - 30, z: mz - 30 })); const one = everybody(meadow).find((mind) => !mind.roams); const leans = () => Math.hypot(one.push[0].x, one.push[1].x); assert.ok(leans() < 5); const [x, z] = [one.rig.x.end, one.rig.z.end]; t = live(meadow, t, 0.5, () => guest({ x: x + 4, z, speed: WALK, way: [-WALK, 0], rest: 0 })); assert.ok(leans() > 24, `${leans()}`); live(meadow, t, 2, () => guest({ x: x + 60, z })); assert.ok(leans() < 4, `${leans()}`);
});

test('whoever lands makes those who stand near duck, and nobody is thrown about', () => {
  const meadow = garden(); const t = live(meadow, 1, 4, () => guest()); meadow.calm = true; const now_ = t + 3; live(meadow, t, 3, () => guest()); meadow.landed(now_, 0, 0, 1); let [low, lifted] = [1, 0]; live(meadow, now_, 1, () => guest(), (now) => { for (const { rig, roams } of everybody(meadow)) { const pose = rig.pose(now); low = Math.min(low, pose.high); if (!roams) lifted = Math.max(lifted, pose.lift); } }); assert.ok(low < 0.98 && low > 0.8, `${low}`); assert.equal(lifted, 0);
});

test('nobody who is not seen keeps anything that is over', () => {
  const meadow = garden(); const bed = { add() { assert.fail('nobody is seen'); } }; const none = [0, 0, 0, 0]; live(meadow, 1, 40, () => guest(), (t) => meadow.give(bed, t, false, none, none, () => false)); assert.ok(meadow.size >= 12); for (const { rig } of everybody(meadow)) for (const track of rig['line']) assert.ok(track['parts'].length < 60, `${track['parts'].length}`);
});

test('nobody flies: whoever jumps jumps once more in the air, with a clap of their covers, and then comes down', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); let high = 0; let claps = 0; let last = 0; let ups = 0; let landed = 0; go(walker, 1.6, (t) => ({ x: 0, z: WALK, held: t > 0.5, leap: t > 0.5 && t < 1.4 && (t * 6) % 1 < 0.1 }), () => { high = Math.max(high, walker.y); claps = Math.max(claps, walker.claps); if (walker.rise > last + 60) ups += 1; last = walker.rise; landed += walker.landed ? 1 : 0; });
    assert.equal(claps, 1, `${name}: once from the floor and once more`); assert.ok(high > REACHES + 4 && high < HEAVEN + 2, `${name}: ${high.toFixed(0)}`); go(walker, 2.4, { x: 0, z: 0 }, () => { landed += walker.landed ? 1 : 0; }); assert.ok(landed >= 1); assert.equal(walker.y, 0); assert.equal(walker.claps, 0); void ups;
    // Something they stand on is their floor, and beside it they fall.
    walker.base = REACHES; walker.y = REACHES + 1; go(walker, 0.6, { x: 0, z: 0 }); assert.equal(walker.y, REACHES); assert.equal(walker.air, false); walker.base = 0; go(walker, 1.6, { x: 0, z: 0 }); assert.equal(walker.y, 0);
  }
});

/** Where a joint of a limb is in the world. They are counted from where it leaves the book, and the last one is its hand or its ankle. */
const jointOf = (walker, key, k) => world(walker, put(limbs(walker)[key][k], walker.build.lines[key].at[k])); const lastOf = (walker, key) => walker.build.lines[key].at.length - 1;

/** How far something leaps that is at four places one after another: how much further it goes in the middle than just before and just after, or how far there and back again. */
const leapOf = (four) => { const [a, b, c] = [1, 2, 3].map((k) => four[k].map((v, i) => v - four[k - 1][i])); const [x, y, z] = [a, b, c].map((v) => Math.hypot(...v)); const back = -a.reduce((all, v, i) => all + v * b[i], 0) / (x * y || 1); return Math.max(y - Math.max(x, z), 2 * back * Math.min(x, y)); };

test('on the floor nothing leaps from one picture to the next: no hand, no knee and no foot goes much further at once than just before and just after, or there and back', () => {
  assert.ok(leapOf([[0], [0], [6], [6]]) > 5 && leapOf([[0], [6], [0], [0]]) > 5); assert.ok(leapOf([-1, 0, 1, 2].map((i) => [10 * Math.cos(i / 5)])) < 0.5);
  for (const name of NAMES) {
    let had = []; let way_ = '';
    everything(name, (walker, way, t) => {
      if (['fall', 'trip', 'jumps', 'flies'].includes(way)) return; if (way !== way_) { had = []; way_ = way; } had.push(['armB', 'armS', 'legL', 'legR'].flatMap((key) => { const n = lastOf(walker, key); return [jointOf(walker, key, Math.round(n / 2)), jointOf(walker, key, n)]; })); if (had.length > 4) had.shift(); if (had.length < 4) return;
      had[0].forEach((_, i) => { const far = leapOf(had.map((all) => all[i])); assert.ok(far < 2.4, `${name} ${way} ${t.toFixed(2)}: ${i} leaps ${far.toFixed(1)}`); });
    });
  }
});
test('whatever time it is, an act says of everything where it is', () => {
  for (const [act, { long, hold, thrown, hands }] of Object.entries(ACTS)) for (let t = 0; t < Math.min(long, 45); t += 1 / 90) for (const said of [hold?.(t), thrown?.(t, 31.2), hands?.(t)]) for (const [key, v] of Object.entries(said ?? {})) for (const one of [v].flat(3)) assert.ok(one === undefined || Number.isFinite(one), `${act} ${t.toFixed(2)}: ${key} is ${one}`);
});
test('the black book falls on both its knees, and whoever sits has their hands on the floor, where they stay', () => {
  const white = walkerOf('white'); go(white, 0.5, { x: 0, z: 0 }); white.do('kneel'); go(white, 2.4, { x: 0, z: 0 }, (t) => { if (t < 0.7) return; for (const key of ['legL', 'legR']) { const low = Math.min(...[2, 3, 4, 5].map((k) => jointOf(white, key, k)[1])); assert.ok(low < 7.5, `${key} is ${low.toFixed(1)} above the floor at ${t.toFixed(2)}`); } });
  for (const name of NAMES) { const walker = walkerOf(name); go(walker, 0.5, { x: 0, z: 0 }); walker.do('sit'); const lay = {}; go(walker, 9, { x: 0, z: 0 }, (t) => { if (t < 1.6) return; for (const key of ['armB', 'armS']) { const p = jointOf(walker, key, lastOf(walker, key)); lay[key] ??= p; assert.ok(p[1] > 1 && p[1] < 4, `${name}: ${key} is ${p[1].toFixed(1)} above the floor at ${t.toFixed(2)}`); const far = Math.hypot(...p.map((v, a) => v - lay[key][a])); assert.ok(far < 1.6, `${name}: ${key} has gone ${far.toFixed(1)} at ${t.toFixed(2)}`); } }); }
});
test('whoever reads looks down at the page, and goes on to the next line', () => {
  for (const name of NAMES) { const walker = walkerOf(name); go(walker, 0.5, { x: 0, z: 0 }); walker.do('read'); const k = FACES[name].eyes.findIndex(Boolean); const eye = FACES[name].eyes[k]; const lines = []; go(walker, 2, { x: 0, z: 0 }, (t) => { if ([0.85, 1.4, 1.95].some((at) => Math.abs(t - at) < 0.005)) lines.push((walker.face.hollows[k * 2 + 1] - eye.hollow[1]) / FACES[name].roam[1]); }); assert.equal(lines.length, 3); assert.ok(lines[0] < -0.1 && lines[1] < lines[0] - 0.1 && lines[2] < lines[1] - 0.1 && lines[2] > -1, `${name}: ${lines.map((v) => v.toFixed(2))}`); }
});
test('a lid takes a moment to shut and longer to open, and Lubo opens an eye before it winks with it', () => {
  for (const name of ['bordo', 'green', 'white']) { const face = new Face(FACES[name]); face.settle(); const k = FACES[name].eyes.findIndex(Boolean) * 4; const rest = face.lids[k]; const until = (blink, there) => { let n = 0; do { face.step(1 / 120, 'calm', blink); n++; } while (!there((face.lids[k] - rest) / (1 - rest)) && n < 120); return n; }; const shuts = until(1, (u) => u > 0.5); for (let i = 0; i < 60; i++) face.step(1 / 120, 'calm', 1); const opens = until(0, (u) => u < 0.5); assert.ok(shuts > 1 && shuts < 12 && opens > 1.5 * shuts && opens < 30, `${name}: ${shuts} and ${opens}`); }
  const lubo = walkerOf('lubo'); go(lubo, 0.5, { x: 0, z: 0 }); lubo.do('wink'); let open = 1; let shut = 0; go(lubo, 0.9, { x: 0, z: 0 }, (t) => { const up = lubo.face.lids[4]; if (t < 0.32) open = Math.min(open, up); else shut = Math.max(shut, up); }); assert.ok(open < 0.5 && shut > 0.75 && shut < 1, `${open} and ${shut}`);
});
test('every act begins and ends in the way they stand, and shows only signs that are drawn', () => {
  const drawn = ['flower', 'shut', 'more', 'key', 'book', 'clock', 'bell', 'eye', 'word', 'pencil', 'heart', 'sparkle', 'stars'];
  for (const [name, act] of Object.entries(ACTS)) {
    const long = Math.min(act.long, 11); for (const t of act.stays ? [0] : [0, long]) { for (const key of HOLDS) assert.ok(Math.abs(act.hold(t)[key] ?? 0) < 0.6, `${name}: ${key} at ${t}`); const thrown = act.thrown?.(t, 31); if (thrown) { assert.ok(Math.abs(thrown.tip) < 0.1 && Math.abs(thrown.y - 31) < 0.1 && Math.abs(thrown.z) < 0.1, `${name}: it stands at ${t}`); for (const foot of thrown.feet) for (const v of foot) assert.ok(Math.abs(v) < 0.1, `${name}: on its feet at ${t}`); } }
    for (let t = 0; t < long; t += 0.02) { const hold = act.hold(t); assert.ok(act.mien(t) in MIENS, name); assert.ok((hold.front ?? 0) < 60 && (hold.back ?? 0) < 60, name); } for (const [at, sign] of act.signs ?? []) { assert.ok(drawn.includes(sign)); assert.ok(at < long); }
  }
  for (const name of NAMES) for (const act of Object.keys(ACTS)) { const walker = walkerOf(name); go(walker, 0.5, { x: 0, z: 0 }); walker.do(act); const said = []; go(walker, Math.min(ACTS[act].long, 11) + 0.2, { x: 0, z: 0 }, () => { said.push(...walker.says); for (const v of walker.bones) assert.ok(Number.isFinite(v)); }); assert.equal(said.length > 0, !!ACTS[act].signs, `${act} shows its sign`); assert.equal(walker.acts, ACTS[act].stays ? act : null); go(walker, 0.4, { x: 0, z: WALK }); if (ACTS[act].stays && (ACTS[act].binds || ACTS[act].moves)) { assert.equal(walker.acts, act, `${act}: nobody walks out of it`); walker.stop(); go(walker, 0.8, { x: 0, z: 0 }); } assert.equal(walker.acts, null, `${act}: whoever walks on does nothing else`); }
});

/** How low the book comes: the lowest of its corners over the floor. */
const lowest = (walker) => { const { book } = walker.build; let low = Infinity; for (const x of book.x) for (const y of book.y) for (const z of [book.back, book.front]) low = Math.min(low, put(bone(walker, 'body'), [x, y, z])[1] + walker.y); return low; };

test('whoever runs into a wall falls over and stands up again: never into the floor, never twice in a row, and sooner when somebody wants to go on', () => {
  for (const name of NAMES) {
    const hits = (hard, want = { x: 0, z: 0 }, room = 1) => { const walker = walkerOf(name); go(walker, 1, { x: 0, z: RUN * hard }); walker.bump(0, -1, hard, room); const out = { walker, act: walker.acts, long: 0, low: Infinity, lies: 0, thuds: 0 }; while (walker.acts && out.long < 12) { walker.step(1 / 60, want); out.long += 1 / 60; out.low = Math.min(out.low, lowest(walker)); out.lies = Math.max(out.lies, walker.lies[2]); out.thuds += walker.thud ? 1 : 0; } return out; };
    const falls = hits(1); assert.equal(falls.act, 'fall'); assert.ok(falls.lies > 0.85, `${name} lies on the floor: ${falls.lies.toFixed(2)}`); assert.ok(falls.low > -0.02 && falls.low < 1.5, `${name}: ${falls.low.toFixed(2)}`); assert.equal(falls.thuds, ACTS.fall.thuds.length); assert.ok(Math.abs(falls.long - ACTS.fall.long) < 0.1);
    const { walker } = falls; go(walker, 0.6, { x: 0, z: 0 }); assert.ok(!walker.down && walker.lies[2] === 0 && walker.feet.every((f) => f.down && f.y === 0)); assert.ok(Math.abs(put(bone(walker, 'body'), [0, walker.high, 0])[1] - walker.high) < 1, `${name} stands as high as before`);
    walker.bump(0, -1, 1); assert.equal(walker.acts, 'bump', 'nobody falls twice in a row'); go(walker, 8, { x: 0, z: 0 }); walker.bump(0, -1, 1); assert.equal(walker.acts, 'fall');
    const trips = hits(0.4); assert.equal(trips.act, 'trip'); assert.ok(trips.low > 1 && trips.lies > 0.4 && trips.lies < 0.8, `${name} sits: ${trips.low.toFixed(1)} ${trips.lies.toFixed(2)}`); assert.equal(hits(1, undefined, 0.5).act, 'trip', 'where there is no room to lie down one sits down'); assert.equal(hits(1, undefined, 0).act, 'bump');
    const quick = hits(1, { x: 0, z: -WALK }); assert.ok(quick.long < falls.long * 0.62 && quick.long > 1.2, `${name}: up after ${quick.long.toFixed(2)}`); go(quick.walker, 0.8, { x: 0, z: -WALK }); assert.ok(quick.walker.speed > 20, 'and it goes on');
    const flies = walkerOf(name); go(flies, 1.2, (t) => ({ x: 0, z: RUN, leap: t > 0.9 && t < 0.92, held: true })); assert.ok(flies.air); flies.bump(0, -1, 1); assert.equal(flies.acts, 'bump'); let then = null; go(flies, 2, { x: 0, z: 0 }, () => { if (flies.landed) then = flies.acts; }); assert.equal(then, 'trip', 'whoever was off the floor slides down the wall and sits');
  }
});

test('whoever sits on the floor stays there until something else is the matter, and is up at once when somebody wants to go on', () => {
  for (const name of NAMES) {
    const walker = walkerOf(name); go(walker, 0.5, { x: 0, z: 0 }); walker.do('sit'); let low = Infinity; go(walker, 5, { x: 0, z: 0 }, () => { low = Math.min(low, lowest(walker)); assert.equal(walker.thud, 0, 'they let themselves down softly'); }); assert.ok(walker.down && walker.lies[2] > 0.4 && low > 1, `${name}: ${walker.lies[2].toFixed(2)} ${low.toFixed(1)}`);
    let long = 0; while (walker.acts && long < 9) { walker.step(1 / 60, { x: 0, z: WALK }); long += 1 / 60; } assert.ok(long < 1, `${name}: up after ${long.toFixed(2)}`); go(walker, 0.8, { x: 0, z: WALK }); assert.ok(walker.speed > 30); const other = walkerOf(name); other.do('sit'); go(other, 4, { x: 0, z: 0 }); other.stop(); go(other, 1.3, { x: 0, z: 0 }); assert.equal(other.acts, null, 'nor do they keep whoever comes after them waiting');
    const third = walkerOf(name); third.bump(0, -1, 1, 0); go(third, 0.3, { x: 0, z: 0 }); third.stop(); third.place(0, 0, 2); third.do('sit'); go(third, 1, { x: 0, z: 0 }); assert.ok(Math.abs(third.yaw - 2) < 0.02, 'nor do they look for a wall they once ran into');
  }
});

/** Somebody in a garden, with whoever stands there. */
const cares = (name, x = 0, z = 0) => { const meadow = garden(); const walker = walkerOf(name); walker.place(x, z, Math.PI); const care = new Care(); const at = { t: live(meadow, 1, 9, () => guest({ x, z, seen: Math.PI, eyeAt: [x, z - 150] })) }; const none = [0, 0, 0, 0]; const bed = { add() {} }; const knocked = []; const step = (want) => { at.t += 1 / 60; const own = care.step(at.t, walker, meadow, (...one) => knocked.push(one)); walker.step(1 / 60, own ?? want ?? { x: 0, z: 0 }); meadow.step(at.t, 1 / 60, guest({ x: walker.x, z: walker.z, seen: Math.PI, eyeAt: [walker.x, walker.z - 150] })); meadow.give(bed, at.t, false, none, none, () => false); return own; }; return { meadow, walker, care, at, step, knocked }; };
/** Where the hand at the open side is, in the world. */
const handOf = (walker) => { const { at } = walker.build.lines.armS; const x = 0.86 * ARM; const k = Math.floor(x); const p = at[k].map((v, i) => v + (at[k + 1][i] - v) * (x - k)); const [a, b] = [k, k + 1].map((i) => put(limbs(walker).armS[i], p)); return world(walker, a.map((v, i) => v + (b[i] - v) * (x - k))); };

test('whoever stands still goes to a flower, crouches and strokes it: a hand lies on its head, it stays for it, and all of that is over when somebody wants to go on', () => {
  for (const name of NAMES) {
    const { meadow, walker, care, at, step } = cares(name); assert.ok(care.begin(at.t, walker, meadow, Math.PI, () => false, 'pet'), `${name} finds one`); const one = meadow['held']; assert.ok(one); let began = null; const far = []; let deep = 0; let low = Infinity; let hearts = 0; const heads = [];
    for (let i = 0; i < 60 * 14 && care.busy; i++) { const own = step(); if (own) assert.ok(own.own && Math.hypot(own.x, own.z) < 17); assert.equal(meadow['held'], care.busy ? one : null); if (walker.acts !== 'pet') continue; began ??= at.t; const t = at.t - began; hearts += walker.says.filter((sign) => sign === 'heart').length; low = Math.min(low, lowest(walker)); if (t < 1.4 || t > 4.2) continue; deep = Math.max(deep, walker.crouches); heads.push(meadow.head.at); far.push(Math.hypot(...handOf(walker).map((v, k) => v - walker.touch[k]))); const ball = 108 * Math.hypot(...meadow.head.up); const off = Math.hypot(...walker.touch.map((v, k) => v - meadow.head.at[k])); assert.ok(off > ball * 0.9 && off < ball + 2, `${name}: on its head, ${off.toFixed(1)} of ${ball.toFixed(1)}`); }
    assert.ok(began !== null && !care.busy, `${name} strokes it`); assert.ok(deep > 0.95 && low > 8, `${name} crouches: ${deep.toFixed(2)} ${low.toFixed(1)}`); assert.ok(Math.max(...far) < 3.4 && far.reduce((a, b) => a + b, 0) / far.length < 1.5, `${name}: its hand is ${Math.max(...far).toFixed(1)} from where it should be`); assert.ok(heads.length > 100 && hearts === 2); assert.equal(walker.touch, null); assert.equal(meadow['held'], null); assert.ok(meadow['minds'].includes(one), 'and it is still there');
    // Again, and somebody presses a key in the middle of it.
    walker.stop(); at.t = live(meadow, at.t, 4, () => guest({ x: walker.x, z: walker.z, seen: Math.PI, eyeAt: [walker.x, walker.z - 150] })); if (!care.begin(at.t, walker, meadow, Math.PI, () => false, 'pet')) continue; for (let i = 0; i < 60 * 9 && walker.acts !== 'pet'; i++) step(); for (let i = 0; i < 90; i++) step(); assert.equal(walker.acts, 'pet'); care.end(at.t, walker, meadow); assert.ok(!care.busy && walker.acts === null && walker.touch === null && meadow['held'] === null); assert.equal(step({ x: 0, z: WALK }), null); for (let i = 0; i < 40; i++) step({ x: 0, z: WALK }); assert.ok(walker.speed > 30 && walker.crouches < 0.25, `${name}: ${walker.crouches.toFixed(2)}`);
  }
});

test('they smell at a flower, dance with it, kiss it, or it sits on their book: face, hands and flower really meet, and afterwards it stands on its cube again', () => {
  for (const name of NAMES) for (const does of WITH.filter((one) => one !== 'pet')) {
    const { meadow, walker, care, at, step } = cares(name); assert.ok(care.begin(at.t, walker, meadow, Math.PI, () => false, does), `${name} ${does}`); if (care['visit'].does !== does) assert.fail(`${name}: there is room for ${does}`); const one = meadow['held']; const says = `${name} ${does}`; let began = null; let ticks = 0; const off = []; const home = [0, 0]; let high = 0; const stem = one.rig.stem.end; const yaws = [];
    for (let i = 0; i < 60 * 14 && care.busy; i++) {
      step(); if (walker.acts !== does || !meadow.head) continue; if (began === null) { began = at.t; home[0] = one.rig.x.end; home[1] = one.rig.z.end; } const t = at.t - began; ticks += 1; const { head } = meadow;
      if (does === 'sniff' || does === 'kiss') { const [from, to] = does === 'sniff' ? [SMELLS[0] + 0.2, SMELLS[1] - 0.1] : [KISSED - 0.05, KISSED + 0.25]; if (t < from || t > to) continue; const { mouth, eyeL } = walker.face.shape; const y = does === 'kiss' ? (mouth[1] + mouth[3]) / 2 : ((mouth[1] + mouth[3]) / 2 + (eyeL[1] + eyeL[3]) / 2) / 2; const p = world(walker, put(bone(walker, 'body'), [(mouth[0] + mouth[2]) / 2, y - walker['sunk'], walker.build.book.front])); const from_ = p.map((v, k) => v - head.at[k]); off.push(Math.hypot(...from_)); }
      if (does === 'waltz' && t > 1.4 && t < TWIRLS - 0.2) { assert.ok(walker.mate && meadow.leaves); for (const hand of [walker.mate.B, walker.mate.S]) off.push(Math.min(...meadow.leaves.map((leaf) => Math.hypot(leaf[0] - hand[0], leaf[2] - hand[2])))); assert.notDeepEqual(walker.mate.B, walker.mate.S); } if (does === 'waltz') yaws.push(one.rig.yaw.at(at.t));
      if (does === 'crown' && t > PERCH.up + 0.4 && t < PERCH.down - 0.1) { const top = walker.cover(0.5, 1, 0).at; high = Math.max(high, meadow.perch.at[1]); off.push(Math.hypot(...meadow.perch.at.map((v, k) => v - top[k]))); }
    }
    assert.ok(ticks > 100 && began !== null && !care.busy, says); if (off.length) assert.ok(Math.max(...off) < (does === 'crown' ? 6.5 : does === 'waltz' ? 0.5 : 5.2), `${says}: ${Math.max(...off).toFixed(1)} apart`); else assert.fail(says); if (does === 'waltz') assert.ok(Math.max(...yaws) - Math.min(...yaws) > 5.5, 'it goes round once'); if (does === 'crown') assert.ok(high > walker.build.book.y[1] - 6, `${says}: ${high.toFixed(1)}`);
    assert.equal(walker.mate, null); assert.equal(meadow.perch, null); assert.equal(meadow['held'], null); at.t = live(meadow, at.t, 1.5, () => guest({ x: walker.x, z: walker.z, seen: Math.PI, eyeAt: [walker.x, walker.z - 150] })); assert.ok(Math.abs(one.rig.stem.end - stem) < 1 && one.rig.lies(at.t), `${says}: it is as long as before, and on the floor`);
    // And in the middle of it somebody walks on.
    const again = cares(name); assert.ok(again.care.begin(again.at.t, again.walker, again.meadow, Math.PI, () => false, does)); const two = again.meadow['held']; for (let i = 0; i < 60 * 9 && again.walker.acts !== does; i++) again.step(); for (let i = 0; i < 150; i++) again.step(); assert.equal(again.walker.acts, does); again.care.end(again.at.t, again.walker, again.meadow); assert.ok(again.walker.acts === null && again.walker.mate === null && again.meadow.perch === null && again.meadow['held'] === null); again.at.t = live(again.meadow, again.at.t, 1.6, () => guest({ x: 90, z: 0 })); assert.ok(two.rig.lies(again.at.t) && Math.abs(two.rig.stem.end - 196) < 40, `${says}: it comes down again`);
  }
});

test('what they do with a flower depends on the flower, and is never what they did last', () => {
  const luck = chance(6); const care = new Care(luck); const mind = (n, s) => ({ rig: { kind: { n }, s: { end: s } } }); const many = {}; let last = null;
  for (let i = 0; i < 600; i++) { const n = [4, 8, 16][i % 3]; const does = care['picks'](mind(n, i % 2 ? 0.05 : 0.062)); assert.notEqual(does, last); care['had'] = [does, last]; last = does; many[`${does} ${n}`] = (many[`${does} ${n}`] ?? 0) + 1; }
  for (const does of WITH) assert.ok([4, 8, 16].some((n) => many[`${does} ${n}`] > 20), does); assert.ok(many['kiss 4'] > many['kiss 16'] && many['sniff 16'] > many['sniff 4'] && many['crown 8'] > many['crown 16']); assert.ok(suits(4, 0.05).crown > suits(4, 0.062).crown);
});

/** Two pages that show the same two, and hear of each other a little later. */
const pair = (names, places, wants, { after = [0, 0], walks = null, ground = () => 0 } = {}) => {
  const pages = [0, 1].map((me) => { const all = [0, 1].map((i) => { const one = walkerOf(names[i]); one.base = ground(...places[i]); one.place(...places[i]); one.y = one.base; return one; }); const other = { id: `0x${1 - me}`, walker: all[1 - me], state: null, meets: null }; return { me, all, other, meet: new Meet(), was: [], acts: [], free: true }; }); const all = []; let t = 0;
  for (let i = 0; i < 60 * 9; i++) { t += 1 / 60;
    for (const page of pages) { const { me, all: [a, b], meet, was } = page; const own = page.all[me]; was.push({ pair: meet.says(t), x: Math.fround(own.x), z: Math.fround(own.z), yaw: own.yaw, speed: own.speed, air: false }); page.seen = [a, b]; }
    for (const page of pages) { const { me, meet, other } = page; const own = page.all[me]; const two = pages[1 - me]; other.state = two.was[Math.max(0, two.was.length - 7)]; const far = walks?.(me, t) ?? null; const hand = { right: 0, ahead: 0, pair: t > 1 + after[me] && t < 1.2 + after[me] ? wants[me] : 0 }; meet.hears(t, hand); const list = [other]; const met = meet.step(t, own, !far, list, ground); own.base = ground(own.x, own.z); own.step(1 / 60, met ?? far ?? { x: 0, z: 0 }); other.walker.base = ground(other.walker.x, other.walker.z); other.walker.step(1 / 60, other.meets ?? { x: 0, z: 0 }); meets(page.all, 1 / 60); page.acts.push([page.all[0].acts, page.all[1].acts]); }
    all.push({ t, pages: pages.map(({ all: both, meet }) => ({ busy: meet.busy, both: both.map((one) => ({ x: one.x, z: one.z, yaw: one.yaw, acts: one.acts, B: one.mate?.B, S: one.mate?.S })) })) }); }
  return { pages, all };
};

test('two who want the same shake hands or hug, at the same places on both pages, whoever they are and however they stood', () => {
  for (const [names, pair_] of [[['lubo', 'white'], 1], [['bordo', 'green'], 2], [['bordo', 'white'], 2], [['white', 'green'], 1]]) for (const b of [[26, 9, 2], [-14, 22, 0.4]]) {
    const { all, pages } = pair(names, [[0, 0, 1], b], [pair_, pair_], { after: [0, 0.5] }); const does = pair_ === 1 ? 'shake' : 'hug'; const says = `${names} ${does}`; const on = all.filter(({ pages: both }) => both.every(({ both: two }) => two.every(({ acts }) => acts === does))); assert.ok(on.length > 60 * 2, `${says}: ${on.length}`);
    for (const { pages: [p, q] } of on) p.both.forEach((one, i) => { const two = q.both[i]; assert.ok(Math.hypot(one.x - two.x, one.z - two.z) < 1 && Math.abs(Math.sin(one.yaw - two.yaw)) < 0.12, `${says}: ${i} stands where it stands`); }); const { both: [a, c] } = on[60].pages[0]; if (does === 'shake') assert.ok(Math.hypot(...a.B.map((v, k) => v - c.B[k])) < 5 && Math.cos(a.yaw - c.yaw) < -0.99, 'hand in hand, face to face'); else assert.ok(a.B && a.S && c.B && c.S && Math.cos(a.yaw - c.yaw) > 0, 'side by side');
    const last = all.at(-1).pages; assert.ok(last.every(({ busy, both }) => !busy && both.every(({ acts, B }) => acts === null && !B)), `${says} is over`); for (const { other } of pages) assert.equal(other.meets, null); assert.equal(pages[0].acts.filter(([one], i, list) => one === does && list[i - 1]?.[0] !== does).length, 1, 'once');
  }
});

test('nobody shakes hands alone, with somebody who wants something else, too late, or who is far away; and whoever walks off ends it for both', () => {
  const nothing = (names, places, wants, more) => { const { all } = pair(names, places, wants, more); assert.ok(all.every(({ pages }) => pages.every(({ busy, both }) => !busy && both.every(({ acts }) => acts === null)))); }; const near = [[0, 0, 0], [24, 0, 0]];
  nothing(['lubo', 'white'], near, [1, 0]); nothing(['lubo', 'white'], near, [1, 2]); nothing(['lubo', 'white'], near, [2, 2], { after: [0, 2.2] }); nothing(['lubo', 'white'], [[0, 0, 0], [70, 0, 0]], [1, 1]); nothing(['lubo', 'white'], near, [1, 1], { ground: (x) => (x > 12 ? 20 : 0) });
  const { all } = pair(['green', 'white'], near, [2, 2], { walks: (me, t) => (me === 1 && t > 4 && t < 5 ? { x: 0, z: WALK } : null) }); assert.ok(all.some(({ t, pages }) => t < 4 && pages.every(({ both }) => both.every(({ acts }) => acts === 'hug')))); assert.ok(all.filter(({ t }) => t > 4.35).every(({ pages }) => pages.every(({ busy, both }) => !busy && both.every(({ acts, B }) => acts === null && !B))), 'over at once');
});

test('the places for two are the same from either side, and nobody stands in the other', () => {
  for (const does of ['shake', 'hug']) for (const [A, B] of [['lubo', 'white'], ['bordo', 'green'], ['white', 'bordo']]) for (const b of [[20, 5, 1], [-9, -30, 3], [0.1, 0, -2]]) {
    const [a, c] = [{ x: 0, z: 0, yaw: 0.3 }, { x: b[0], z: b[1], yaw: b[2] }]; const [one, two] = [walkerOf(A), walkerOf(B)]; const [p, q] = spots(does, a, c, one, two); const [r, s] = spots(does, c, a, two, one); assert.deepEqual([p, q], [s, r]); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 10); one.place(p.x, p.z, p.yaw); two.place(q.x, q.z, q.yaw); one.do(does); two.do(does); go(one, 1, { x: 0, z: 0, own: true, face: p.yaw }); go(two, 1, { x: 0, z: 0, own: true, face: q.yaw }); const [m, n] = hands(does, one, two, 1); assert.ok([...m.B, ...n.B].every(Number.isFinite));
  }
});

test('a flower that somebody would like to stroke comes to them, one hop after another, and not through them', () => {
  const meadow = garden(); let t = live(meadow, 1, 9, () => guest({ seen: Math.PI })); const one = roamers(meadow).find(({ rig }) => rig.until < t); assert.ok(one); const [x, z] = [CELL * 2.5, CELL * 1.5]; for (const two of roamers(meadow)) if (two !== one && Math.hypot(two.rig.x.end - x, two.rig.z.end - z) < CELL) two.rig.x.end += 40; meadow.hold(one, t); let there = false; let near = Infinity;
  t = live(meadow, t, 7, () => guest({ seen: Math.PI }), (now) => { there = meadow.comes(now, x, z, [0, 0]); near = Math.min(near, Math.hypot(one.rig.x.at(now), one.rig.z.at(now))); }); assert.ok(there, 'it is there'); assert.ok(Math.hypot(one.rig.x.end - x, one.rig.z.end - z) < 0.5); assert.ok(near > 5, `${near.toFixed(1)}`); live(meadow, t, 3, () => guest({ seen: Math.PI }), () => assert.ok(Math.hypot(one.rig.x.end - x, one.rig.z.end - z) < 0.5, 'and stays')); meadow.hold(null, t + 3); assert.equal(meadow['held'], null);
});

test('whoever stands before a wall leans against it with their back and knocks at it, and never stands in it', () => {
  const town = new Town(false); const [wall] = town.first; const at = (col, off) => [wall.x + wall.along[0] * (col * wall.size - wall.wide), wall.z + off]; const front = -wall.deep / 2; const [x, z] = at(1.5, front - 24); assert.ok(town.hit(x, z, 0, NEAR));
  for (const name of NAMES) {
    const { walker, care, at: now, step, knocked } = cares(name, x, z); assert.equal(care.leans(now.t, walker, town, 0), false, 'not when whoever watches them stands behind the wall'); assert.ok(care.leans(now.t, walker, town, Math.PI), name); let leant = 0; let deep = Infinity; for (let i = 0; i < 60 * 15 && care.busy; i++) { step(); if (walker.acts === 'lean') leant += 1 / 60; const { book } = walker.build; for (const bx of book.x) for (const y of book.y) deep = Math.min(deep, wall.z + front - world(walker, put(bone(walker, 'body'), [bx, y, -walker.manner.behind]))[2]); }
    assert.ok(Math.abs(leant - ACTS.lean.long) < 0.1, `${name}: ${leant.toFixed(1)}`); assert.equal(knocked.length, KNOCKS.length); assert.ok(knocked.every(([one, u, y]) => one === wall && Math.abs(u) <= wall.wide && y > 20 && y < 40)); assert.ok(deep > -0.6 && deep < 1.2, `${name}: it touches the wall, ${deep.toFixed(2)}`);
  }
});

test('whoever stands somewhere mostly just stands there, and never does the same twice', () => {
  const calm = { close: 0, along: 0, flower: false, lean: false, floor: false, falls: false, sky: false, wall: null, glad: false, ran: 0, alone: false }; const stands = (scene, seed, broken = null) => { const mood = new Mood(chance(seed)); const out = []; let rest = 0; for (let t = 0; t < 300; t += 1 / 30) { rest += 1 / 30; if (broken && t % broken < 1 / 30) { rest = 0; mood.reset(); } const one = mood.step({ ...calm, t, rest, ...scene }); if (one) out.push([t, one]); } return out; };
  for (let seed = 1; seed < 40; seed++) for (const [scene, broken] of [[{}, null], [{}, 40], [{ floor: true, lean: true, close: 6, flower: true }, null], [{ close: 6, flower: true }, 50]]) {
    const all = stands(scene, seed, broken); assert.ok(all.length >= 1 && all.length <= 300 / CALM, `${all.length} in five minutes`); all.forEach(([t, one], i) => { if (i) { assert.ok(t - all[i - 1][0] >= CALM - 0.1, `${one} after ${(t - all[i - 1][0]).toFixed(1)}`); if (one !== 'folds' && one !== 'pet') assert.notEqual(one, all[i - 1][1]); } }); if (!Object.keys(scene).length) assert.ok(all[0][0] >= FOLDS - 0.1); if (!broken && !Object.keys(scene).length) assert.equal(all.at(-1)[1], 'folds', 'and in the end they wait, until sleep comes');
  }
  /* Everything else has a reason, and that comes at once. */ const what = (scene, seconds, from = 5) => { const mood = new Mood(chance(9)); const out = []; for (let rest = 0; rest < seconds; rest += 1 / 30) { const one = mood.step({ ...calm, t: rest, rest, ...(rest > from ? scene : {}) }); if (one) out.push(one); } return out; };
  const laughs = what({ fun: true }, 40).filter((one) => ['laugh', 'roar', 'skyward'].includes(one)); assert.ok(laughs.length > 2 && laughs.every((one, i) => one !== laughs[i - 1])); assert.equal(what({ near: 1 }, 12).length, 1); assert.ok(['hello', 'wink'].includes(what({ near: 1 }, 12)[0])); assert.ok(['dance', 'skyward'].includes(what({ won: true }, 12)[0])); assert.equal(what({ shock: true }, 12)[0], 'surprise'); const woken = what({ near: 2 }, 24, 20); assert.ok(woken.length > 1 && ['hello', 'wink'].includes(woken.at(-1)), 'also with crossed arms');
});

test('what they feel like has to do with where they are, and every look has a place where it is worn', () => {
  const calm = { close: 0, along: 0, flower: false, lean: false, floor: false, falls: false, sky: false, wall: null, glad: false, ran: 0, alone: false }; const feels = (scene, seconds = 60) => { const mood = new Mood(chance(4)); const out = []; for (let rest = 0; rest < seconds; rest += 1 / 30) { const one = mood.step({ ...calm, t: rest, rest, ...scene }); if (one) out.push(one); } return out; };
  assert.ok(['love', 'dance'].includes(feels({ wall: 'heart' })[0])); assert.equal(feels({ wall: 'bud', glad: true })[0], 'laugh'); assert.ok(['wonder', 'read', 'write'].includes(feels({ wall: 'budlum' })[0])); assert.equal(feels({ ran: 5 })[0], 'pant'); assert.equal(feels({ sky: true })[0], 'gaze'); assert.equal(feels({ falls: true })[0], 'awe'); assert.ok(['hello', 'love'].includes(feels({ along: 5 })[0]));
  { const glad = (close) => Array.from({ length: 40 }, (_, k) => { const mood = new Mood(chance(k + 1)); const out = []; for (let rest = 0; rest < 120; rest += 1 / 30) { const one = mood.step({ ...calm, close, t: rest, rest }); if (one) out.push(one); } return out.some((one) => ['love', 'dance', 'wink'].includes(one)); }).filter(Boolean).length; assert.ok(glad(9) > 8, `${glad(9)} of 40 are glad among flowers`); assert.equal(glad(0), 0); } assert.ok(feels({}, 150).includes('folds')); assert.deepEqual(ACTS.folds.then.slice(1), ['sleep', ACTS.folds.then[2]]); assert.ok(FOLDS + DOZES > 36 && FOLDS + DOZES < 44, 'and after so long they are sleepy'); assert.deepEqual(feels({ alone: true }), []); assert.equal(feels({ flower: true })[0], 'pet', 'a flower comes before everything else'); assert.ok(!feels({ close: 9 }, 120).includes('pet'), 'and nobody strokes one that is not there'); assert.equal(feels({ lean: true })[0], 'lean'); assert.ok(!feels({ wall: null }).some((one) => ['laugh', 'roar', 'skyward', 'surprise'].includes(one)), 'nobody laughs about nothing'); assert.ok(feels({ floor: true, close: 5 }, 40).includes('lie')); assert.ok(!feels({ floor: true, close: 1 }, 90).includes('lie'), 'nobody lies where no flowers are'); assert.ok(feels({ flower: true, hurt: 0.5 }).filter((one) => one === 'pet').length > feels({ flower: true }).filter((one) => one === 'pet').length, 'flowers do good'); assert.ok(!feels({ floor: true }, 12).includes('sit') && feels({ floor: true }, 40).includes('sit'), 'whoever has stood for long sits down'); assert.ok(!feels({}, 150).some((one) => ['sit', 'lie', 'lean', 'pet', 'fall', 'trip', 'bump'].includes(one))); const mood = new Mood(chance(2)); assert.deepEqual([mood.look(calm, 1), mood.look({ ...calm, wall: 'bud' }, 0), mood.look({ ...calm, close: 6 }, 0), mood.look(calm, 0)], ['love', 'joy', 'joy', null]);
  const worn = new Set([...readFileSync(`${root}src/soon/gait.ts`, 'utf8').matchAll(/'(shut|fright|joy|glad|will|calm)'/g)].map((one) => one[1])); for (const act of Object.values(ACTS)) for (let t = 0; t < Math.min(act.long, 6); t += 0.02) worn.add(act.mien(t)); assert.deepEqual(Object.keys(MIENS).filter((one) => !worn.has(one)), []);
});

test('of an eye only its lids and its hollow ever move: it never becomes larger, and its hollow never leaves it', () => {
  for (const name of NAMES) {
    const shape = shapeOf(name); const drawn = FACES[name]; const bones = shape.bone.slice(); const under = marked({ ...shape, bone: bones }, drawn); const { head } = shape; for (let i = 0; i < head.v; i++) assert.equal(bones[i * 4 + 3] & 7, shape.bone[i * 4 + 3], 'its kind stays');
    for (const [i, part] of PARTS.entries()) { if (!drawn[part]) { assert.equal(under[i * 4 + 1], 900, `${name} has no ${part}`); continue; } const [left, low, right, high] = drawn[part]; assert.ok(left < right && low < high); assert.ok(left > head.book.x[0] && right < head.book.x[1] && low > head.book.y[0] && high < head.book.y[1], `${name}: ${part} lies on the cover`); }
    for (const mien of Object.keys(MIENS)) for (const [x, y] of [[0, 0], [1, 0], [-1, 0.4], [0.3, 1], [0, -1]]) for (const blink of [0, 0.5, 1]) {
      const face = new Face(drawn); face.gaze = [x, y]; for (let i = 0; i < 60; i++) { face.step(1 / 60, mien, blink); drawn.eyes.forEach((eye, k) => { if (!eye) return; const [px, py] = face.hollows.subarray(k * 2, k * 2 + 2); assert.ok(Math.abs(px - eye.box[0]) + drawn.hollow[0] / 2 < eye.inner[0] / 2 + drawn.hollow[0] * 0.3, `${name} ${mien}: a hollow at the side`); assert.ok(Math.abs(py - eye.box[1]) + drawn.hollow[1] / 2 < eye.inner[1] / 2 + drawn.hollow[1] * 0.3, `${name} ${mien}: a hollow above`); }); }
      drawn.eyes.forEach((eye, k) => { if (!eye) return; const [up, low] = face.lids.subarray(k * 4, k * 4 + 2); assert.ok(up >= 0 && up <= 1 && low >= 0 && low <= 1); if (blink === 1 && !drawn.lid.most) assert.ok(up > 0.98 && low > 0.98, `${name}: shut is shut`); if (drawn.lid.most) assert.ok(up + low < 2 * drawn.lid.most + 1e-3, `${name} ${mien}: the sparkle stays between the lids`); }); const [wide, high] = face.mouth; assert.ok(wide >= 0.92 && wide <= 1.05 && high >= 0.86 && high <= 1.15, `${name} ${mien}: a mouth opens a little`);
    }
    // At rest it is as it is drawn.
    const face = new Face(drawn); face.settle(); drawn.eyes.forEach((eye, k) => { if (!eye) return; assert.ok(Math.abs(face.lids[k * 4] - eye.rest[0]) < 1e-3 && Math.abs(face.lids[k * 4 + 1] - eye.rest[1]) < 1e-3); assert.ok(Math.abs(face.hollows[k * 2] - eye.hollow[0]) < 1e-3 && Math.abs(face.hollows[k * 2 + 1] - eye.hollow[1]) < 1e-3); }); assert.ok(Math.abs(face.mouth[0] - 1) < 1e-3 && Math.abs(face.mouth[1] - 1) < 1e-3);
  }
  // Lubo's lids meet at the sides first. What is left between them is a sparkle, and the hollow of the eye fills it.
  const lubo = new Face(FACES.lubo); for (const mien of ['laugh', 'shut', 'sleep', 'yawn', 'love']) { lubo.settle(mien); FACES.lubo.eyes.forEach((eye, k) => { const [up, low] = lubo.lids.subarray(k * 4, k * 4 + 2); const between = eye.inner[1] * (2 - up - low); assert.ok(between > 1.3 && between < 1.45, `${mien}: ${between}`); const middle_ = eye.box[1] + (eye.inner[1] * (low - up)) / 2; assert.ok(Math.abs(lubo.hollows[k * 2 + 1] - middle_) < 0.14, `${mien}: ${lubo.hollows[k * 2 + 1] - middle_}`); }); }
  assert.deepEqual(Object.keys(new Face()).filter((key) => /size|scale|bend|pull/.test(key)), []);
});

test('every ground has its own sky, floor and flowers, and one follows the other', () => {
  const numbers = (one) => (Array.isArray(one) ? one.flatMap(numbers) : typeof one === 'object' ? Object.values(one).flatMap(numbers) : [one]); const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const light = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b); const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  for (const ground of GROUNDS) for (let hue = 0; hue < 360; hue += STEP) { const sky = skyOf(ground, hue); const kinds = kindsOf(ground, hue); assert.equal(kinds.length, 48, 'four colours, each with its petal, its foot and its line'); for (const v of [...numbers(sky), ...kinds]) assert.ok(v >= -1e-9 && v <= 1.0001, `${ground} ${hue}: ${v}`); assert.equal(sky.small.length, RING.length); assert.ok(contrast(inkOf(ground, hue), floorOf(ground, hue).ground) > 4.5, `${ground} ${hue}: what is written on the floor can be read`); }
  assert.deepEqual(GROUNDS.map(following), ['dark', 'colored', 'light']); assert.deepEqual(FIRST, { floor: 'dark', sky: 'dark', hue: 96 }); for (let hue = 0; hue < 360; hue += STEP) assert.equal(hueAt(degreesOf(hue)), hue); for (const floor of GROUNDS) { assert.equal(floorOf(floor, 96).ground[3], 1); assert.equal(petals('white', floor, 96).petal.length, 4); }
  assert.ok(Math.abs(Math.hypot(...MOON) - 1) < 1e-9 && MOON[2] > 0.9 && Math.abs(MOON[0]) < 1e-9, 'it stands straight ahead'); for (let i = 0; i < 9; i++) { assert.notDeepEqual(tintsOfBed(i, 0), tintsOfBed(i + 1, 0), 'no two gardens beside each other are the same'); assert.ok(new Set(tintsOfBed(i, 0)).size === 2, 'and none has more than two colours'); }
});

test('what is written over the world can be read there, at every place of the ring', () => {
  const css = readFileSync(`${root}src/soon/world.css`, 'utf8'); const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); const light = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const hsl = (h, s, l) => { const q = (s / 100) * Math.min(l / 100, 1 - l / 100); return [0, 8, 4].map((n) => { const k = (((n + h / 30) % 12) + 12) % 12; return l / 100 - q * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }); }; const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const [, low, high] = /l < ([\d.]+) \? 'dark' : l > ([\d.]+) \? 'light' : 'colored'/.exec(readFileSync(`${root}src/soon/world.ts`, 'utf8')) ?? []; assert.ok(low && high);
  // The palest and the darkest ground each set of signs may stand on.
  const grounds = { dark: [0, Number(low)], colored: [Number(low), Number(high)], light: [Number(high), 1] };
  for (const [on, range] of Object.entries(grounds)) { const rule = new RegExp(`\\[data-on='${on}'\\] \\{([^}]+)\\}`).exec(css)?.[1] ?? ''; const sign = /--sign: ([^;]+);/.exec(rule)?.[1] ?? ''; for (let hue = 0; hue < 360; hue += STEP) { const parts = /hsl\((?:calc\(var\(--hue\) ([-+]) ([\d.]+)\)|var\(--hue\)) ([\d.]+)% ([\d.]+)%\)/.exec(sign); const colour = parts ? hsl(hue + (parts[2] ? Number(`${parts[1]}${parts[2]}`) : 0), Number(parts[3]), Number(parts[4])) : [1, 3, 5].map((i) => parseInt(sign.slice(i, i + 2), 16) / 255); for (const grey of range) assert.ok(contrast(light(colour), light([grey, grey, grey])) >= 3, `${on} at ${hue}`); } }
});

test('whoever comes from the site brings its colours along', () => {
  assert.deepEqual(lookOf(null), FIRST); assert.deepEqual(lookOf('light-276'), { floor: 'light', sky: 'light', hue: 276 }); assert.deepEqual(lookOf('colored-w'), { floor: 'colored', sky: 'colored', hue: 96 }); for (const word of ['', 'red', 'dark-999', '<b>', 'light-276-x']) assert.deepEqual(lookOf(word), FIRST);
});

test('a track goes on from where it is, and a spring comes to rest', () => {
  const track = new Track(0); track.to(0, 1, 10, 'l'); track.to(0.5, 1, 0, 'l'); assert.ok(Math.abs(track.at(0.5) - 5) < 0.01); assert.equal(track.at(2), 0); assert.equal(track.busy(1), true); assert.equal(track.busy(2), false); const spring = new Spring(0); spring.aim = 1; for (let i = 0; i < 240; i++) spring.step(1 / 60); assert.ok(Math.abs(spring.x - 1) < 0.001);
});

test('no shader steps down from a higher number to a lower one: that is not defined on every card', () => {
  for (const name of ['coin', 'cubes', 'figure', 'flowers', 'light', 'pixels', 'signs', 'sky', 'towers']) for (const [all, from, to] of readFileSync(`${root}src/soon/${name}.ts`, 'utf8').matchAll(/smoothstep\(([^,()]+), ([^,()]+), /g)) { if (/^-?[\d.]+$/.test(from) && /^-?[\d.]+$/.test(to)) assert.ok(Number(from) < Number(to), `${name}: ${all}`); else assert.ok(!(to.startsWith(`${from} - `)), `${name}: ${all}`); }
});

test('one word on the first page leads to the world at /soon/ and nothing else does but the game of a group, which is made of it; no search finds it, and nothing of it is kept', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src', 'public', 'index.html', 'scripts'], { cwd: root, encoding: 'utf8' }).split('\n').filter((name) => /\.(tsx?|mjs|js|css|html|svg|json|txt|xml)$/.test(name) && !name.startsWith('src/soon/')); assert.deepEqual(files.filter((name) => /["'`(/]soon\/?["'`)?#]/.test(readFileSync(root + name, 'utf8').replace(/from '\.\.\/soon\/[a-z]+\.(?:ts|css\?inline)'|className = 'soon'/g, ''))), ['src/components/Foot.tsx']);
  const page = readFileSync(`${root}src/soon/index.html`, 'utf8'); assert.match(page, /<meta name="robots" content="noindex, nofollow" \/>/); assert.match(page, /script-src 'self';/); assert.doesNotMatch(page, /<a\b/);
});

test('nothing here is drawn anew: every picture is one that came out of the design file', () => {
  const pictures = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src/soon'], { cwd: root, encoding: 'utf8' }).split('\n').filter((name) => /\.(webp|png|jpe?g|svg|avif)$/.test(name) && existsSync(root + name)).map((name) => name.replace('src/soon/', '')).sort();
  assert.deepEqual(pictures, [...['cube', 'eyes', 'lines', 'meteor', 'own', 'painting', 'petal', 'signs', 'sparkles', 'star', 'stones', 'valley'].map((name) => `art/${name}.webp`), ...NAMES.toSorted().flatMap((name) => [`figures/${name}-small.webp`, `figures/${name}.webp`]), 'ring.webp']); /* The brows of the four are cut out of their own pictures, for whoever is made with their eyes. */ const code = ['world', 'wardrobe'].map((name) => readFileSync(`${root}src/soon/${name}.ts`, 'utf8')).join(); for (const name of pictures.filter((one) => one.startsWith('art/'))) assert.ok(code.includes(`'./${name}?url'`), `${name} is used`);
});

test('what somebody says of themselves in a shared garden is small, comes out as it went in, and nothing else is taken for it', () => {
  const state = { who: 2, air: true, held: false, x: -1234.5, y: 61.25, z: 987.75, yaw: -2.4, speed: 96.3, leaps: 300, deeds: 7, act: DEEDS.indexOf('give'), gifts: [{ n: 9, to: `0x${'ab'.repeat(32)}`, coins: 3 }] }; const bytes = said(state); assert.ok(bytes.length <= 32, `${bytes.length} bytes`); const back = heard(bytes);
  assert.equal(back.who, 2); assert.equal(back.air, true); assert.equal(back.held, false); assert.equal(back.leaps, 300 & 255); assert.equal(back.deeds, 7); assert.equal(DEEDS[back.act], 'give'); assert.deepEqual(back.gifts, [{ n: 9, to: 'ab'.repeat(8), coins: 3 }]); for (const [key, off] of [['x', 0.01], ['y', 0.02], ['z', 0.01], ['yaw', 0.001], ['speed', 0.01]]) assert.ok(Math.abs(back[key] - state[key]) <= off, key);
  for (const pair of [1, 2]) { const two = heard(said({ ...state, held: true, pair })); assert.equal(two.pair, pair); assert.equal(two.held, true); assert.equal(two.air, true); assert.equal(said({ ...state, pair }).length, bytes.length, 'it takes no room'); } assert.ok(!back.pair);
  // From a page that is newer, cut off, or of somebody who makes it up: it is nothing.
  assert.equal(heard(bytes.slice(0, 20)), null); assert.equal(heard(bytes.slice(0, -1)), null); assert.equal(heard(Uint8Array.from(bytes, (v, i) => (i === 0 ? 2 : v))), null); assert.equal(heard(Uint8Array.from(bytes, (v, i) => (i === 1 ? 4 : v))), null); const nowhere = bytes.slice(); new DataView(nowhere.buffer).setFloat32(10, NaN, true); assert.equal(heard(nowhere), null); assert.equal(heard(said({ ...state, x: Infinity, speed: NaN })).x, 0); assert.equal(shortOf('0xAB12'), 'ab12000000000000');
});

test('one coin is thrown for ten BUD, two for a hundred and three for a thousand', () => {
  assert.deepEqual([0.5, 1, 9, 10, 99, 100, 999, 1000, 9999, 10_000, 5e9].map(coinsOf), [1, 1, 1, 1, 1, 2, 2, 3, 3, 4, 5]);
});

test('a coin is round and whole, a little thick, and the sparkle stands out on both of its sides', () => {
  const data = coinOf(); assert.equal(data.length % 21, 0); const points = Array.from({ length: data.length / 7 }, (_, i) => [...data.subarray(i * 7, i * 7 + 7)]); assert.ok(points.every((p) => p.every(Number.isFinite) && Math.hypot(p[0], p[1]) <= WIDE + 1e-3)); const thick = Math.max(...points.map((p) => p[2])) - Math.min(...points.map((p) => p[2])); assert.ok(thick > WIDE * 0.3 && thick < WIDE * 0.6, `${thick}`);
  for (const side of [1, -1]) { const star = Math.max(...points.filter((p) => p[6] === 1).map((p) => p[2] * side)); const rim = Math.max(...points.filter((p) => p[6] === 0).map((p) => p[2] * side)); assert.ok(star > rim); } assert.ok(Math.abs(reach(0) - 1) < 1e-3 && Math.abs(reach(Math.PI / 2) - 1) < 1e-3); assert.ok(reach(Math.PI / 4) < 0.5);
  // The triangles look outwards: no side of it is missing.
  let volume = 0; for (let i = 0; i < points.length; i += 3) { const [a, b, c] = [points[i], points[i + 1], points[i + 2]]; const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])]; assert.ok(n[0] * a[3] + n[1] * a[4] + n[2] * a[5] >= -1e-6 || Math.hypot(...n) < 1e-6, `${i}`); if (a[6]) continue; volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6; } assert.ok(volume > 0);
});

test('whoever gives lets go in the middle of the throw, and whoever catches leans forward before it comes and stands again after', () => {
  const lean = (act, t) => ACTS[act].hold(t).nod ?? 0; assert.ok(ACTS.give.hold(LETS_GO).swingS > 20); assert.ok(ACTS.give.hold(0.2).swingS < -10); assert.ok(lean('catch', LEANS) > 10); assert.ok(Math.abs(lean('catch', ACTS.catch.long)) < 0.5); assert.ok(ACTS.catch.long > LEANS);
});

test('a second press on the floor does not break off what the first one began', () => {
  const cubes = new Cubes(); const at = (t) => { cubes.read(t); let sum = 0; for (let i = 0; i < cubes.now.length; i += 4) sum += cubes.now[i]; return sum; }; cubes.wave(10, 10, 0, 5); const alone = [0.1, 0.2, 0.3, 0.4, 0.5].map(at); const both = new Cubes(); both.wave(10, 10, 0, 5); both.wave(14, 10, 0.05, 5); const now = (t) => { both.read(t); let sum = 0; for (let i = 0; i < both.now.length; i += 4) sum += both.now[i]; return sum; };
  [0.1, 0.2, 0.3, 0.4, 0.5].forEach((t, i) => assert.ok(now(t) >= alone[i], `${t}`)); both.read(9); assert.ok(both.now.every((v) => v === 0));
});

test('the key to speak leads to whoever stands beside them and to nobody else, and nobody gives to who flies over their head', () => {
  const thing = () => ({ style: { setProperty: () => undefined }, dataset: {}, classList: { toggle: () => undefined }, setAttribute: () => undefined, append: () => undefined, remove: () => undefined }); const was = globalThis.document; globalThis.document = { createElement: thing, createElementNS: thing };
  try {
    const own = walkerOf('lubo'); own.place(0, 0, 0); const company = new Company({ me: '0xaa', hidden: () => false, say: () => undefined }, () => walkerOf('bordo')); const at = (y, air, x = 30) => said({ who: 1, air, held: false, x, y, z: 0, yaw: 0, speed: 0, leaps: 0, deeds: 0, act: null, gifts: [] });
    const other = `0x${'bc'.repeat(32)}`; let t = 0; const live = (seconds, y) => { for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; if (i % 6 === 0) company.hear(other, at(y, y > 0), t); own.step(1 / 60, { x: 0, z: 0 }); company.step(1 / 60, t, own); if (y > 0) { const { walker } = company.one(other); walker.y = y; walker.air = true; } } };
    assert.equal(company.nearest, null); assert.equal(company.by, null); live(1, 190); assert.equal(company.by, null, 'nor spoken with'); assert.equal(company.close(other), false, 'nothing is thrown up there'); const further = `0x${'cd'.repeat(32)}`; company.hear(further, at(0, false, 400), t); company.step(1 / 60, t, own); assert.equal(company.nearest.id, other); live(3, 0); assert.equal(company.nearest.id, other); company.hear(further, at(0, false, 400), t); company.step(1 / 60, t, own); company.left(other); assert.equal(company.nearest.id, further, 'however far that is'); assert.equal(company.by, null, 'nobody is beside them'); live(1, 0); assert.equal(company.by.id, other); assert.ok(company.beside(other) && company.close(other));
    // A leap beside somebody is none away from them.
    let high = 0; own.step(1 / 60, { x: 0, z: 0, leap: true, held: true }); for (let i = 0; i < 90; i++) { t += 1 / 60; own.step(1 / 60, { x: 0, z: 0, held: true }); high = Math.max(high, own.y); company.hear(other, at(0, false), t); company.step(1 / 60, t, own); assert.ok(company.beside(other)); } assert.ok(high > 12, `${high}`);
  } finally { globalThis.document = was; }
});

test('three hundred are all known of, and the nearest of them have a body', () => {
  // A page of nothing: there is only what a name needs.
  const node = () => ({ style: { setProperty() {}, removeProperty() {} }, dataset: {}, className: '', textContent: '', classList: { toggle() {}, add() {}, remove() {} }, append() {}, setAttribute() {}, remove() {} }); globalThis.document ??= { createElement: node, createElementNS: node };
  const idOf = (n) => `0x${n.toString(16).padStart(8, '0').repeat(8)}`; const guests = { me: idOf(999), hidden: () => false, nameOf: (id) => id, say() {}, at() {} }; const company = new Company(guests, () => walkerOf('lubo')); const own = walkerOf('green'); own.place(0, 0, 0); const at = (n) => [(n % 20) * 45 - 440, Math.floor(n / 20) * 45 - 330];
  const says = (n, t, x = at(n)[0], z = at(n)[1]) => company.hear(idOf(n), said({ who: 0, air: false, held: false, x, y: 0, z, yaw: 0, speed: 0, leaps: 0, deeds: 0, act: null, gifts: [] }), t); for (let n = 0; n < 300; n++) says(n, 0); assert.equal(company.many, 300);
  let t = 0; const goes = (seconds) => { for (const end = t + seconds; t < end;) { t += 1 / 60; if (Math.round(t * 60) % 60 === 0) for (let n = 0; n < 300; n++) says(n, t); company.step(1 / 60, t, own); } }; goes(1.5); assert.equal(company.many, 300);
  const near = company.list; assert.ok(near.length >= 36 && near.length < 100, `${near.length}`); const furthest = Math.max(...near.map((one) => Math.hypot(one.state.x, one.state.z))); for (let n = 0; n < 300; n++) { const one = company.one(idOf(n)); const far = Math.hypot(...at(n)); assert.ok(near.includes(one) || far > furthest * 0.88); assert.ok(Math.abs(one.far - far) < 25); if (near.includes(one)) assert.ok(Math.hypot(one.walker.x - one.state.x, one.walker.z - one.state.z) < 12); }
  // Whoever goes elsewhere finds those who are there, standing where they are.
  const last = company.one(idOf(299)); assert.ok(last.out && !last.walker); own.place(...at(299), 0); goes(0.5); assert.ok(!last.out && last.walker); assert.ok(Math.hypot(last.walker.x - at(299)[0], last.walker.z - at(299)[1]) < 25);
  // What somebody did when they were last near is over when they are near again, if they say so.
  const sleeps = company.one(idOf(290)); own.place(...at(290), 0); goes(0.5); sleeps.walker.do('sleep'); assert.equal(sleeps.walker.acts, 'sleep'); own.place(...at(0), 0); goes(0.5); assert.ok(sleeps.out); sleeps.state.deeds = 3; sleeps.hears({ ...sleeps.state, deeds: 3, act: null }, t); own.place(...at(290), 0); t += 0.5; company.step(1 / 60, t, own); assert.ok(!sleeps.out); assert.equal(sleeps.walker.acts, null); assert.equal(company.everyone.length, 300); own.place(...at(299), 0);
  company.follows = idOf(0); goes(0.5); assert.ok(company.list.includes(company.one(idOf(0)))); for (let n = 10; n < 300; n++) company.left(idOf(n)); goes(0.05); assert.equal(company.list.length, 10); assert.ok(company.list.every((one) => one.walker && !one.out));
});
