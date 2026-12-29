/**
 * What somebody does with what is round them while nobody tells them anything.
 * They go to a flower that stands near, or one that has come along hops to
 * them; they crouch, lay a hand on its head and stroke it, and it bows to the
 * hand. Or there is a wall: then they go and lean against it, as books do, and
 * knock at it until its cubes flower. As soon as somebody wants to go on it is
 * over, and the flower goes on with what it did.
 */
import { KNOCKS, strokes } from './acts.ts';
import type { Walker, Want } from './gait.ts';
import { around, clamp, long, smooth, times, type V3 } from './math.ts';
import type { Meadow, Mind } from './meadow.ts';
import { CELL } from './plan.ts';
import type { Tower, Town } from './towers.ts';

/** How far they turn away from whoever watches them, so that one sees their face and their knees, and the flower beside them with a hand on it: the best way first. */
const ASIDE = [-0.6, -0.42, -0.78, -0.25, -0.95] as const;
/** So far they go for a flower at the most, and so fast; and so long it may take until they are there. */
const FAR = 26; const FAST = 16; const LONG = 6;
/** How high a flower's head is over the floor, and how far from its middle a hand lies on it, as on a ball: in the measure of the drawing. How far down on their side of it the hand is, in radians, and how far it goes, in the measure of an arm. */
const TALL = 190; const BALL = 108; const LEANS = 0.42; const WAY = 0.13;
/** How near a wall has to be, how far from it they stand, and how far beside them and how high their hand is on it. */
export const NEAR = 40; const GAP = 10.4; const BESIDE = 13; const HAND = 29;
type Visit = { does: 'pet' | 'lean'; /** Where they stand for it, and which way they look. */ x: number; z: number; yaw: number; since: number; /** Where it comes to, if it is the flower that comes. */ to: readonly [number, number] | null; /** When they crouched. */ from: number | null; laughs: boolean; /** Where on which wall they knock, and how often they have. */ wall: Tower | null; u: number; knocked: number; one: Mind | null };
const VISIT = { to: null, from: null, laughs: false, wall: null, u: 0, knocked: 0, one: null } as const;

export class Care {
  private visit: Visit | null = null;
  get busy(): boolean { return this.visit !== null; }
  /** Where they would stand for a flower at a place, and which way they would look. */
  private stand(walker: Walker, x: number, z: number, size: number, yaw: number): [number, number] { const { side, ahead } = walker.grasp((TALL + BALL * Math.cos(LEANS)) * size); const far = ahead + BALL * Math.sin(LEANS) * size; const [s, c] = [Math.sin(yaw), Math.cos(yaw)]; return [x - side * c - far * s, z + side * s - far * c]; }
  /** Looks for a flower. `sees` is the way to whoever watches them, and `taken` says where nobody can stand. Nothing happens if there is none. */
  begin(t: number, walker: Walker, meadow: Meadow, sees: number, taken: (x: number, z: number) => boolean): boolean {
    let best: (Visit & { one: Mind }) | null = null; let least = FAR; const near = meadow.idle(t, walker.x, walker.z, 90); /* It is for those who stand as high as they do. */ const even = (x: number, z: number) => Math.abs(meadow.over(x, z) - walker.base) < 1.2; const visit = (one: Mind, x: number, z: number, yaw: number, to: Visit['to']): Visit & { one: Mind } => ({ ...VISIT, does: 'pet', x, z, yaw, since: t, to, one });
    for (const one of near) { const { rig } = one; const [fx, fz] = [rig.x.end, rig.z.end]; if (Math.hypot(fx - walker.x, fz - walker.z) > FAR + 18 || !even(fx, fz)) continue; for (const turned of ASIDE) {
      const yaw = around(sees - turned); const [x, z] = this.stand(walker, fx, fz, rig.s.end, yaw); const [dx, dz] = [x - walker.x, z - walker.z]; const way = Math.hypot(dx, dz); const k = clamp(((fx - walker.x) * dx + (fz - walker.z) * dz) / (way * way || 1)); const past = Math.hypot(fx - walker.x - dx * k, fz - walker.z - dz * k); const crowd = near.reduce((n, two) => n + (two !== one && Math.hypot(two.rig.x.end - x, two.rig.z.end - z) < 9 ? 1 : 0), 0);
      const cost = way + Math.abs(turned - ASIDE[0]) * 9 + (past < 9 ? 12 : 0) + crowd * 6 + (rig.kind.n === 4 ? 6 : 0); if (cost < least && !taken(x, z) && even(x, z)) { least = cost; best = visit(one, x, z, yaw, null); } } }
    // None stands where it could be: then one of those that have come along comes to them.
    if (!best) { const friends = near.filter((one) => one.roams).sort((a, b) => Math.hypot(a.rig.x.end - walker.x, a.rig.z.end - walker.z) - Math.hypot(b.rig.x.end - walker.x, b.rig.z.end - walker.z)); for (const one of friends.slice(0, 3)) for (const turned of ASIDE) { if (best) break; const yaw = around(sees - turned); const [ox, oz] = this.stand(walker, 0, 0, one.rig.s.end, yaw); const [cx, cz] = [(Math.floor((walker.x - ox) / CELL) + 0.5) * CELL, (Math.floor((walker.z - oz) / CELL) + 0.5) * CELL]; if (!meadow.room(cx, cz, one) || !even(cx, cz)) continue; const [x, z] = this.stand(walker, cx, cz, one.rig.s.end, yaw); if (!taken(x, z) && even(x, z)) best = visit(one, x, z, yaw, [cx, cz]); } }
    if (!best) return false; this.visit = best; meadow.hold(best.one, t); /* It shows its face to both of them, and a hand comes to it from the side. */ const back = best.yaw + Math.PI; meadow.faces = back + clamp(around(sees - back), -1.4, 1.4); return true;
  }
  /** Looks for a wall that is near and as wide and as high as they are, and that whoever watches them looks at as well: they stand with their back to it. */
  leans(t: number, walker: Walker, town: Town, sees: number): boolean {
    const found = town.hit(walker.x, walker.z, 0, NEAR); if (!found) return false; const { wall, from: [nx, nz] } = found; const yaw = Math.atan2(nx, nz); if (Math.cos(sees - yaw) < 0.55) return false; const [x, z] = [found.x - nx * (NEAR - GAP), found.z - nz * (NEAR - GAP)];
    const at = (side: number, y: number, room = GAP + 1.5) => { const one = town.hit(x + nz * side, z - nx * side, y, room, 6); return one?.wall === wall ? one : null; }; if (![-7, 0, 7, BESIDE].every((side) => at(side, HAND) && (side === BESIDE || at(side, 46))) || at(0, 0, GAP - 0.5)) return false;
    this.visit = { ...VISIT, does: 'lean', x, z, yaw, since: t, wall, u: at(BESIDE, HAND)?.u ?? 0 }; walker.wallAt = GAP; return true;
  }
  /** Somebody wants something else of them. */
  end(t: number, walker: Walker, meadow: Meadow) { if (!this.visit) return; this.visit = null; walker.touch = null; meadow.hold(null, t); if (walker.acts === 'pet' || walker.acts === 'lean') walker.stop(); }
  /** What they would like to do now, if anything. `knock` lets a wall know about it. */
  step(t: number, walker: Walker, meadow: Meadow, knock: (wall: Tower, u: number, y: number, hard: number) => void): Want | null {
    const { visit } = this; if (!visit) return null; const rests: Want = { x: 0, z: 0, own: true, face: visit.yaw };
    if (visit.from === null) {
      if (t - visit.since > LONG) { this.end(t, walker, meadow); return null; } const [dx, dz] = [visit.x - walker.x, visit.z - walker.z]; const far = Math.hypot(dx, dz); const there = !visit.to || meadow.comes(t, visit.to[0], visit.to[1], [walker.x, walker.z]);
      if (far > 0.3) { const fast = Math.min(FAST, 2 + far * 3.2) / far; return { x: dx * fast, z: dz * fast, own: true }; }
      if (there && walker.speed < 1 && Math.abs(around(visit.yaw - walker.yaw)) < 0.14) { visit.from = t; walker.do(visit.does); } return rests;
    }
    const at = t - visit.from; if (walker.acts !== visit.does) { this.end(t, walker, meadow); return null; }
    if (visit.does === 'lean') { if (visit.wall && at > KNOCKS[visit.knocked]) { knock(visit.wall, visit.u, HAND, visit.knocked % 3 === 2 ? 0.45 : -0.2); visit.knocked += 1; } return rests; }
    // The hand goes over its head as over a ball, towards them, and comes back a little higher. The flower bows to it, and goes along with it. A hand goes no higher than the arm begins: whoever is small strokes it on their side.
    const [on, far, lifts] = strokes(at); const to = [-Math.sin(visit.yaw), 0, -Math.cos(visit.yaw)]; const bow = 7 * smooth(0.3, 1, at) * smooth(5.3, 4.7, at) - 6 * far; meadow.bows = [to[0] * bow, to[2] * bow];
    const { head } = meadow; if (head) { const size = long(head.up); const up = times(head.up, 1 / size); const { top, long: arm } = walker.grasp(0); const ball = BALL * size; const low = clamp((top + walker.y - head.at[1]) / (ball * up[1]), 0.3, 0.98); const down = Math.max(LEANS - (far * WAY * arm) / ball, Math.acos(low)); const [a, b] = [ball * Math.cos(down) + (1.1 * lifts + 3 * (1 - on)), ball * Math.sin(down)]; walker.touch = [0, 1, 2].map((i) => head.at[i] + up[i] * a + to[i] * b) as unknown as V3; }
    if (!visit.laughs && at > 4.7) { visit.laughs = true; meadow.glad(t); } return rests;
  }
}
