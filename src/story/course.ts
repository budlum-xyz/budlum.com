/**
 * The way of the land. Seen from above it is half a circle: it begins on the
 * right near to us, is far away in the middle, and ends on the left as near
 * as it began. It always looks to the middle of that circle; so it starts as
 * he drew it, looks at us half way, and looks to the other side in the end.
 */
import type { Cells } from '../own/cells.ts';
import { upright } from '../own/place.ts';
import { curve } from '../own/time.ts';
import { clamp, mix } from '../soon/math.ts';
import { part, TIMES } from './times.ts';

/** Where its middle is across the screen, and how high it is there, in parts of the screen, at each of the five moments of the design: on a wide page, and on one that is held upright. */
const WIDE = { x: [0.86, 0.71, 0.5, 0.28, 0.14], high: [0.76, 0.52, 0.47, 0.53, 0.76] } as const; const HELD = { x: [1.02, 0.78, 0.5, 0.22, -0.02], high: [0.5, 0.36, 0.32, 0.37, 0.5] } as const;
/** When it is at each of them: it starts late, for it is heavy, and stops early. */ const WHEN = [0, 0.27, 0.5, 0.74, 1] as const;
/** Its tips are so far apart, measured from its middle to one of them. */ const TALL = 1.91; const TURN = (34.5 * Math.PI) / 180; const NOD = (11.07 * Math.PI) / 180;
/** A smooth way through five points: it stands at both ends. */
function through(points: readonly number[], u: number): number {
  let i = 0; while (i < 3 && u >= WHEN[i + 1]) i += 1; const a = WHEN[i]; const b = WHEN[i + 1]; const long = b - a; const v = clamp((u - a) / long); const slope = (k: number) => (k <= 0 || k >= 4 ? 0 : (points[k + 1] - points[k - 1]) / (WHEN[k + 1] - WHEN[k - 1])); const [p, q, m, n] = [points[i], points[i + 1], slope(i) * long, slope(i + 1) * long]; const v2 = v * v; const v3 = v2 * v;
  return p * (2 * v3 - 3 * v2 + 1) + m * (v3 - 2 * v2 + v) + q * (3 * v2 - 2 * v3) + n * (v3 - v2);
}
export type Course = { x: number; y: number; large: number; yaw: number; pitch: number; /** How much of its way is behind it. */ u: number; lifts: number };
/** It stands a moment at either end, so that what is said can be read. */ export const STANDS = 0.13;
/** Where the land is after so much scrolling. */
export function courseOf(s: number, size: Cells): Course {
  const { width, height, rows, phone } = size; /** It never reaches into the first row. */ const most = 1 - 6.6 / rows;
  const all = part(s, TIMES.land); const u = clamp((all - STANDS) / (1 - 2 * STANDS)); const at = phone || upright(size) ? HELD : WIDE; const comes = curve('o', clamp((s - TIMES.leaves[0] - 0.14) / (TIMES.leaves[1] - TIMES.leaves[0] - 0.14))); /** In the end it goes up with the ground it is over, and out to the left. */ const leaves = part(s, TIMES.empties); const o = clamp(leaves / 0.64); const out = o * o * (3 - 2 * o);
  const large = (Math.min(most, through(at.high, u)) * height) / TALL; const half = large * 0.95; const x = through(at.x, u) * width + (1 - comes) * (width * (1 - at.x[0]) + half * 1.15) - out * (width * at.x[4] + half * 1.2); const moves = u > 0 && u < 1 ? Math.sin(Math.PI * u) : 0;
  return { x, y: height * (0.5 - leaves), large, yaw: mix(-TURN, TURN, 0.5 - 0.5 * Math.cos(Math.PI * u)) - (1 - comes) * 0.2 + out * 0.16, pitch: NOD * (1 - 0.35 * moves), u, lifts: moves };
}
