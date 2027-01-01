/**
 * What somebody does with what is round them while nobody tells them anything.
 * They go to a flower that stands near, or one that has come along hops to
 * them. They stroke it, and it bows to the hand; or they smell at it, dance
 * with it, kiss it, or it sits on their head for a while: what it is depends on
 * the flower, and is never twice the same. Or there is a wall: then they go and lean against it, as books do, and
 * knock at it until its cubes flower. As soon as somebody wants to go on it is
 * over, and the flower goes on with what it did.
 */
import { KISSED, KISSES, KNOCKS, PERCH, SMELLS, SNIFFS, strokes, sways, TWIRLS } from './acts.ts';
import type { Walker, Want } from './gait.ts';
import { around, clamp, long, RAD, smooth, times, type V3 } from './math.ts';
import type { Mind, Tends } from './meadow.ts';
import { SIZE, STAND } from './flowers.ts';
import { CELL } from './plan.ts';
import type { Tower, Town } from './towers.ts';

/** How far they turn away from whoever watches them, so that one sees their face and their knees, and the flower beside them with a hand on it: the best way first. */
const ASIDE = [-0.6, -0.42, -0.78, -0.25, -0.95] as const;
/** The same for whoever has their face in a flower, or dances with one: then one sees both of them from the side. */ const FROM: Record<With, readonly number[]> = { pet: ASIDE, sniff: [-0.92, -1.15, 0.92, -0.7], kiss: [-0.88, -1.1, 0.88, -0.66], waltz: [-0.95, -1.2, 0.95, -0.7], crown: [-0.55, -0.35, 0.55, -0.8] };
/** So far they go for a flower at the most, and so fast; and so long it may take until they are there. */
const FAR = 26; const FAST = 16; const LONG = 6;
/** How high a flower's head is over the floor, and how far from its middle a hand lies on it, as on a ball: in the measure of the drawing. How far down on their side of it the hand is, in radians, and how far it goes, in the measure of an arm. */
const TALL = 190; const BALL = 108; const LEANS = 0.42; const WAY = 0.13;
/** How near a wall has to be, how far from it they stand, and how far beside them and how high their hand is on it. */
export const NEAR = 40; const GAP = 10.4; const BESIDE = 13; const HAND = 29;
/** What they do with a flower, and how far its head is from their face then. */
export const WITH = ['pet', 'sniff', 'waltz', 'kiss', 'crown'] as const; export type With = (typeof WITH)[number]; const GAPS = { sniff: 2.4, kiss: 1.1 } as const; const isWith = (one: string | null): one is With => WITH.includes(one as With);
/** What suits a flower: a small one is kissed, or sits on their head; one with many petals smells best; and it takes a tall one to dance. */
export function suits(n: 4 | 8 | 16, size: number): Record<With, number> { const small = size < SIZE * 0.97; return { pet: 1, sniff: n === 4 ? 0.5 : n === 8 ? 1 : 1.7, waltz: small ? 0.45 : n === 16 ? 0.9 : 1.4, kiss: n === 4 ? 1.5 : small ? 1.1 : 0.5, crown: n === 16 ? 0.25 : small ? 1.5 : 0.7 }; }
type Visit = { does: With | 'lean'; /** How long its stem was, and how far it has come with what it does by itself. */ stem: number; told: number; /** Where they stand for it, and which way they look. */ x: number; z: number; yaw: number; since: number; /** Where it comes to, if it is the flower that comes. */ to: readonly [number, number] | null; /** When they crouched. */ from: number | null; laughs: boolean; /** Where on which wall they knock, and how often they have. */ wall: Tower | null; u: number; knocked: number; one: Mind | null; /** Which way it shows its face. */ faces: number };
const VISIT = { stem: 0, told: 0, to: null, from: null, laughs: false, wall: null, u: 0, knocked: 0, one: null, faces: 0 } as const;

export class Care {
  private visit: Visit | null = null;
  /** What they did last, and the time before. */ private had: [With | null, With | null] = [null, null]; private readonly luck: () => number;
  constructor(luck: () => number = () => 0) { this.luck = luck; }
  get busy(): boolean { return this.visit !== null; }
  /** What they do with this one: it depends on the flower, and never is it what they did last. */
  private picks(one: Mind): With { const { kind, s } = one.rig; const all = suits(kind.n, s.end); const list = WITH.filter((with_) => with_ !== this.had[0]).map((with_) => [with_, all[with_] * (with_ === this.had[1] ? 0.35 : 1)] as const); let left = this.luck() * list.reduce((sum, [, v]) => sum + v, 0); for (const [with_, v] of list) { left -= v; if (left <= 0) return with_; } return list[0][0]; }
  /** Where they would stand for a flower at a place, and which way they would look. */
  private stand(walker: Walker, x: number, z: number, size: number, yaw: number, does: With = 'pet'): [number, number] { const { side, ahead: far } = this.apart(walker, size, does); const [s, c] = [Math.sin(yaw), Math.cos(yaw)]; return [x - side * c - far * s, z + side * s - far * c]; }
  /** The same as they see it: how far to their side it is, and how far ahead of them. */
  private apart(walker: Walker, size: number, does: With): { side: number; ahead: number } {
    if (does === 'pet') { const { side, ahead } = walker.grasp((TALL + BALL * Math.cos(LEANS)) * size); return { side, ahead: ahead + BALL * Math.sin(LEANS) * size }; } const { book } = walker.build; const middle = (book.x[0] + book.x[1]) / 2;
    if (does === 'sniff' || does === 'kiss') { const { side, ahead } = this.nears(walker, does); return { side, ahead }; } if (does === 'crown') return { side: middle, ahead: 19 }; return { side: middle, ahead: 10.5 };
  }
  /** Where the middle of its head has to be when they bow over it. */
  private nears(walker: Walker, does: 'sniff' | 'kiss'): { side: number; ahead: number; high: number } { const bow = does === 'sniff' ? SNIFFS : KISSES; const at = walker.brow(bow, does === 'sniff' ? 0.5 : 0); const a = bow.nod * RAD; return { side: at.side, ahead: at.ahead + GAPS[does] * Math.cos(a), high: at.high - GAPS[does] * Math.sin(a) }; }
  /** Looks for a flower. `sees` is the way to whoever watches them, and `taken` says where nobody can stand. Nothing happens if there is none. */
  begin(t: number, walker: Walker, meadow: Tends, sees: number, taken: (x: number, z: number) => boolean, does?: With): boolean {
    let best: (Visit & { one: Mind }) | null = null; let least = FAR; const near = meadow.idle(t, walker.x, walker.z, 90); /* It is for those who stand as high as they do. */ const even = (x: number, z: number) => Math.abs(meadow.over(x, z) - walker.base) < 1.2; const visit = (one: Mind, x: number, z: number, yaw: number, to: Visit['to']): Visit & { one: Mind } => ({ ...VISIT, does: 'pet', x, z, yaw, since: t, to, one });
    for (const one of near) { const { rig } = one; const [fx, fz] = [rig.x.end, rig.z.end]; if (Math.hypot(fx - walker.x, fz - walker.z) > FAR + 18 || !even(fx, fz)) continue; for (const turned of ASIDE) {
      const yaw = around(sees - turned); const [x, z] = this.stand(walker, fx, fz, rig.s.end, yaw); const [dx, dz] = [x - walker.x, z - walker.z]; const way = Math.hypot(dx, dz); const k = clamp(((fx - walker.x) * dx + (fz - walker.z) * dz) / (way * way || 1)); const past = Math.hypot(fx - walker.x - dx * k, fz - walker.z - dz * k); const crowd = near.reduce((n, two) => n + (two !== one && Math.hypot(two.rig.x.end - x, two.rig.z.end - z) < 9 ? 1 : 0), 0);
      const cost = way + Math.abs(turned - ASIDE[0]) * 9 + (past < 9 ? 12 : 0) + crowd * 6 + (rig.kind.n === 4 ? 6 : 0); if (cost < least && !taken(x, z) && even(x, z)) { least = cost; best = visit(one, x, z, yaw, null); } } }
    // None stands where it could be: then one of those that have come along comes to them.
    if (!best) { const friends = near.filter((one) => one.roams).sort((a, b) => Math.hypot(a.rig.x.end - walker.x, a.rig.z.end - walker.z) - Math.hypot(b.rig.x.end - walker.x, b.rig.z.end - walker.z)); for (const one of friends.slice(0, 3)) for (const turned of ASIDE) { if (best) break; const yaw = around(sees - turned); const [ox, oz] = this.stand(walker, 0, 0, one.rig.s.end, yaw); const [cx, cz] = [(Math.floor((walker.x - ox) / CELL) + 0.5) * CELL, (Math.floor((walker.z - oz) / CELL) + 0.5) * CELL]; if (!meadow.room(cx, cz, one) || !even(cx, cz)) continue; const [x, z] = this.stand(walker, cx, cz, one.rig.s.end, yaw); if (!taken(x, z) && even(x, z)) best = visit(one, x, z, yaw, [cx, cz]); } }
    if (!best) return false; { /* Only now they know which one it is, and what they would like to do with it. */ const { rig } = best.one; const wants = does ?? this.picks(best.one); const [fx, fz] = best.to ?? [rig.x.end, rig.z.end]; if (wants !== 'pet') for (const turned of FROM[wants]) { const yaw = around(sees - turned); const [x, z] = this.stand(walker, fx, fz, rig.s.end, yaw, wants); const crowd = near.some((two) => two !== best?.one && Math.hypot(two.rig.x.end - x, two.rig.z.end - z) < 7); if (taken(x, z) || !even(x, z) || crowd) continue; best = { ...best, does: wants, x, z, yaw }; break; } best.stem = rig.stem.end; if (isWith(best.does)) this.had = [best.does, this.had[0]]; } this.visit = best; meadow.hold(best.one, t); /* It shows its face to both of them, and a hand comes to it from the side. */ const back = best.yaw + Math.PI; meadow.faces = back + clamp(around(sees - back), -1.4, 1.4); if (best.does === 'crown') meadow.faces = sees; best.faces = meadow.faces; return true;
  }
  /** Somebody whose life is laid down goes to this one, and does this with it, looking that way: it is the same for whoever watches them. Nothing happens where they cannot stand. */
  tends(t: number, walker: Walker, meadow: Tends, one: Mind, does: With, yaw: number): boolean { const { rig } = one; const [x, z] = this.stand(walker, rig.x.end, rig.z.end, rig.s.end, yaw, does); if (Math.abs(meadow.over(x, z) - meadow.over(rig.x.end, rig.z.end)) > 1.2) return false; this.visit = { ...VISIT, does, x, z, yaw, since: t, one, stem: rig.stem.end }; meadow.hold(one, t); meadow.faces = yaw + Math.PI; this.visit.faces = meadow.faces; return true; }
  /** Looks for a wall that is near and as wide and as high as they are, and that whoever watches them looks at as well: they stand with their back to it. */
  leans(t: number, walker: Walker, town: Town, sees: number): boolean {
    const found = town.hit(walker.x, walker.z, 0, NEAR); if (!found) return false; const { wall, from: [nx, nz] } = found; const yaw = Math.atan2(nx, nz); if (Math.cos(sees - yaw) < 0.55) return false; const [x, z] = [found.x - nx * (NEAR - GAP), found.z - nz * (NEAR - GAP)];
    const at = (side: number, y: number, room = GAP + 1.5) => { const one = town.hit(x + nz * side, z - nx * side, y, room, 6); return one?.wall === wall ? one : null; }; if (![-7, 0, 7, BESIDE].every((side) => at(side, HAND) && (side === BESIDE || at(side, 46))) || at(0, 0, GAP - 0.5)) return false;
    this.visit = { ...VISIT, does: 'lean', x, z, yaw, since: t, wall, u: at(BESIDE, HAND)?.u ?? 0 }; walker.wallAt = GAP; return true;
  }
  /** Somebody wants something else of them. */
  end(t: number, walker: Walker, meadow: Tends) { const { visit } = this; if (!visit) return; this.visit = null; walker.touch = null; if (visit.does === 'waltz') walker.mate = null; meadow.hold(null, t); const { one } = visit; if (one && visit.from !== null && visit.does !== 'pet') { const { rig } = one; if (visit.does !== 'crown') rig.settle(t, STAND); rig.open(t, 1); rig.rises(t, 0.5, visit.stem); } if (walker.acts === visit.does) walker.stop(); }
  /** What they would like to do now, if anything. `knock` lets a wall know about it. */
  step(t: number, walker: Walker, meadow: Tends, knock: (wall: Tower, u: number, y: number, hard: number) => void): Want | null {
    const { visit } = this; if (!visit) return null; const rests: Want = { x: 0, z: 0, own: true, face: visit.yaw };
    if (visit.from === null) {
      if (t - visit.since > LONG) { this.end(t, walker, meadow); return null; } const [dx, dz] = [visit.x - walker.x, visit.z - walker.z]; const far = Math.hypot(dx, dz); const there = !visit.to || meadow.comes(t, visit.to[0], visit.to[1], [walker.x, walker.z]);
      if (far > 0.3) { const fast = Math.min(FAST, 2 + far * 3.2) / far; return { x: dx * fast, z: dz * fast, own: true }; }
      if (there && walker.speed < 1 && walker.stands && Math.abs(around(visit.yaw - walker.yaw)) < 0.14) { visit.from = t; walker.do(visit.does); } return rests;
    }
    const at = t - visit.from; if (walker.acts !== visit.does) { this.end(t, walker, meadow); return null; }
    if (visit.does === 'lean') { if (visit.wall && at > KNOCKS[visit.knocked]) { knock(visit.wall, visit.u, HAND, visit.knocked % 3 === 2 ? 0.45 : -0.2); visit.knocked += 1; } return rests; }
    if (visit.does !== 'pet') { this.shares(t, at, visit, walker, meadow); return rests; }
    // The hand goes over its head as over a ball, towards them, and comes back a little higher. The flower bows to it, and goes along with it. A hand goes no higher than the arm begins: whoever is small strokes it on their side.
    const [on, far, lifts] = strokes(at); const to = [-Math.sin(visit.yaw), 0, -Math.cos(visit.yaw)]; const bow = 7 * smooth(0.3, 1, at) * smooth(5.3, 4.7, at) - 6 * far; meadow.bows = [to[0] * bow, to[2] * bow];
    const { head } = meadow; if (head) { const size = long(head.up); const up = times(head.up, 1 / size); const { top, long: arm } = walker.grasp(0); const ball = BALL * size; const low = clamp((top + walker.y - head.at[1]) / (ball * up[1]), 0.3, 0.98); const down = Math.max(LEANS - (far * WAY * arm) / ball, Math.acos(low)); const [a, b] = [ball * Math.cos(down) + (1.1 * lifts + 3 * (1 - on)), ball * Math.sin(down)]; walker.touch = [0, 1, 2].map((i) => head.at[i] + up[i] * a + to[i] * b) as unknown as V3; }
    if (!visit.laughs && at > 4.7) { visit.laughs = true; meadow.glad(t); } return rests;
  }
  /** What the flower does for its part, and what of it they have to know: where its face is, where its leaves are. */
  private shares(t: number, at: number, visit: Visit, walker: Walker, meadow: Tends) {
    const { one, does } = visit; if (!one) return; const { rig } = one; /* Each thing it does begins once, when its time has come. */ const does_ = (...list: readonly (readonly [at: number, act: () => void])[]) => { while (visit.told < list.length && at > list[visit.told][0]) { list[visit.told][1](); visit.told += 1; } }; const [s, c] = [Math.sin(visit.yaw), Math.cos(visit.yaw)]; const { book } = walker.build;
    if (does === 'sniff' || does === 'kiss') {
      const bow = does === 'sniff' ? SNIFFS : KISSES; const [from, to] = does === 'sniff' ? SMELLS : [KISSED - 0.35, 2.4]; const { high } = this.nears(walker, does); const stem = clamp((high - 0.9 + walker.y - meadow.over(rig.x.end, rig.z.end)) / rig.s.end, visit.stem * 0.8, visit.stem * 2); meadow.lifts = at < to + 0.3 ? bow.nod * smooth(0.2, 0.8, at) + 13 * smooth(0.8, 0.2, at) : 26; const jerk = does === 'sniff' ? smooth(to, to + 0.15, at) * smooth(to + 1.3, to + 0.5, at) : 0; meadow.bows = [s * 7 * jerk, c * 7 * jerk]; meadow.faces = visit.yaw + Math.PI;
      if (does === 'sniff') does_([0.15, () => rig.rises(t, 0.95, stem)], [from + 0.2, () => rig.trembles(t, 1.55)], [to + 0.25, () => rig.laugh(t)], [to + 1.1, () => rig.rises(t, 0.8, visit.stem)]); else does_([0.1, () => rig.rises(t, 0.9, stem)], [KISSED, () => { rig.open(t, 1.32, { st: 0.012, d: 0.3 }); rig.heart.to(t, 0.25, 1.25, 'b'); }], [KISSED + 0.75, () => { rig.laugh(t); }], [KISSED + 1.5, () => { rig.open(t, 1, { d: 0.6, e: 's' }); rig.heart.to(t, 0.5, 1, 's'); rig.rises(t, 0.7, visit.stem); }]); return;
    }
    if (does === 'waltz') {
      const a = sways(at); const far = 17 * a; meadow.bows = [c * far, -s * far]; meadow.lifts = 30; meadow.faces = visit.yaw + Math.PI - 0.35 * a; does_([0.25, () => { rig.rises(t, 0.8, visit.stem * 1.16); rig.leaf(t, 0.7, 58, -58, 'b'); }], [TWIRLS, () => { rig.twirls(t, 1.15); rig.leaf(t, 0.4, 26, -26, 's'); rig.leaf(t + 0.8, 0.35, 58, -58, 'b'); }], [6.35, () => { rig.laugh(t); }], [6.95, () => rig.rises(t, 0.5, visit.stem)]);
      const { leaves } = meadow; if (leaves) { /* It faces them: what is on its one side is on their other. */ const mine = leaves.map((p) => (p[0] - walker.x) * c - (p[2] - walker.z) * s); const [b, o] = mine[0] < mine[1] ? leaves : [leaves[1], leaves[0]]; const over = (p: V3): V3 => [p[0], p[1] + walker.manner.palm * 0.8, p[2]]; walker.mate = { side: 0, B: over(b), S: over(o), look: [0, 0] }; } return;
    }
    /* Up onto the upper edge: it goes with that, and a little less than it leans. */ const u = clamp((at - PERCH.leaves) / (PERCH.up - PERCH.leaves)); const crest = walker.cover(0.5, 1, (book.back - book.front) / 2); const lean = [crest.up[0], crest.up[2]].map((v) => (Math.asin(clamp(v, -1, 1)) / RAD) * 0.6) as [number, number]; meadow.lifts = 13; meadow.faces = visit.faces + (at > PERCH.up + 0.6 && at < PERCH.down - 0.6 ? 0.9 * Math.sin((at - PERCH.up - 0.6) * 1.9) : 0);
    if (at > PERCH.leaves && at < PERCH.down) { const [ux, uy, uz] = crest.up; const more = walker.crown - 0.4; meadow.perch = { at: [crest.at[0] + ux * more, crest.at[1] + uy * more, crest.at[2] + uz * more], how: u, leans: lean }; }
    does_([PERCH.leaves - 0.25, () => { rig.press(t, 0.2, 1.07, 0.8); rig.leaf(t, 0.2, -18, 18); rig.press(t + 0.25, 0.14, 0.94, 1.1, 'o'); rig.leaf(t + 0.25, 0.2, 34, -34, 'o'); }], [PERCH.up - 0.04, () => { rig.press(t, 0.09, 1.08, 0.82, 'o'); rig.press(t + 0.09, 0.16, 0.98, 1.04); rig.press(t + 0.26, 0.2, 1, 1, 's'); rig.leaf(t, 0.14, -14, 14, 'o'); rig.leaf(t + 0.2, 0.4, 0, 0, 's'); }], [PERCH.up + 3.2, () => rig.laugh(t)], [PERCH.down - 0.24, () => { rig.press(t, 0.2, 1.06, 0.84); }], [PERCH.down, () => { meadow.lands(t); }]);
  }
}
