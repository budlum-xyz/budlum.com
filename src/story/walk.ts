/** How the flower gets from one cube to another: only over cubes on which nothing stands. It is the walk it has on budlum.xyz. */
export type Place = { x: number; y: number };

type Free = (place: Place) => boolean;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** The cubes on the straight line between two, without the first. */
export function between(a: Place, b: Place): Place[] { const many = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)); return Array.from({ length: many }, (_, i) => ({ x: a.x + Math.round(((b.x - a.x) * (i + 1)) / many), y: a.y + Math.round(((b.y - a.y) * (i + 1)) / many) })); }
/** The shortest way, cube by cube; `null` where there is none within `far`. */
export function wayTo(from: Place, to: Place, free: Free, far = 60): Place[] | null {
  if (from.x === to.x && from.y === to.y) return []; if (!free(to)) return null; const wide = far * 2 + 1; const at = (x: number, y: number) => (y - from.y + far) * wide + (x - from.x + far); const came = new Int32Array(wide * wide).fill(-1); const queue: Place[] = [from]; came[at(from.x, from.y)] = 0;
  for (let i = 0; i < queue.length; i++) {
    const now = queue[i];
    for (let k = 0; k < STEPS.length; k++) {
      const [dx, dy] = STEPS[k]; const next = { x: now.x + dx, y: now.y + dy }; if (Math.abs(next.x - from.x) > far || Math.abs(next.y - from.y) > far) continue; const key = at(next.x, next.y); if (came[key] !== -1 || !free(next)) continue; if (dx && dy && !free({ x: now.x + dx, y: now.y }) && !free({ x: now.x, y: now.y + dy })) continue; came[key] = k + 1;
      if (next.x === to.x && next.y === to.y) { const out: Place[] = []; let { x, y } = next; while (x !== from.x || y !== from.y) { out.push({ x, y }); const [a, b] = STEPS[came[at(x, y)] - 1]; x -= a; y -= b; } return out.reverse(); }
      queue.push(next);
    }
  }
  return null;
}
/** The same way in hops of at most `long` cubes, each straight and over nobody. */
export function hops(from: Place, way: readonly Place[], free: Free, long = 5): Place[] {
  const out: Place[] = []; let at = from; let i = 0;
  while (i < way.length) { let k = Math.min(way.length - 1, i + long - 1); while (k > i && !between(at, way[k]).every(free)) k -= 1; at = way[k]; out.push(at); i = k + 1; } return out;
}
/** A free cube near `to`: beside it and a little under it, so that the flower looks up to it and does not hide it. `room` says whether it can be seen there, `hides` how many it would stand in front of. */
export function near(to: Place, from: Place, free: Free, room: Free, hides: (place: Place) => number = () => 0): Place | null {
  let best: Place | null = null; let least = Infinity;
  for (let dy = -4; dy <= 1; dy++) for (let dx = -5; dx <= 5; dx++) { const d = Math.hypot(dx, dy * 1.2); if (d < 2.6 || d > 5.4 || Math.abs(dx) < 2) continue; const place = { x: to.x + dx, y: to.y + dy }; if (!free(place) || !room(place)) continue; const cost = Math.hypot(place.x - from.x, place.y - from.y) + Math.abs(d - 3.6) * 1.4 + (dy > -1 ? 2 : 0) + hides(place) * 1.6; if (cost < least) { least = cost; best = place; } }
  return best;
}
/** The nearest free cube to a place, going round it. */
export function nearest(to: Place, free: Free, far = 24): Place | null { for (let ring = 0; ring <= far; ring++) { let best: Place | null = null; let least = Infinity; for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue; const place = { x: to.x + dx, y: to.y + dy }; const d = Math.hypot(dx, dy); if (d < least && free(place)) { least = d; best = place; } } if (best) return best; } return null; }
