/**
 * What stands on the upper ground: both arms of stones with the small land
 * between them, and after them the land with its flowers. They are his
 * drawings, and lie where he laid them. Nothing leaves its place but the
 * stones of the two hands, and those come back to it.
 */
import { curve } from '../own/time.ts';
import { clamp, mix } from '../soon/math.ts';
import type { GL } from '../soon/gl.ts';
import { Land, loadLand, turned, type Pose } from './land3.ts';
import { BLACK, loadStones, Stones, WHITE, type Three, type Tones } from './stones3.ts';
import { ARMS, HANDS, held, LIGHT, passes, type Held } from './hands.ts';
import { Glass } from './glass.ts';
import { GOES, type Shown, type Stage3 } from './stage3.ts';
import { part, piece, TIMES } from './times.ts';
import { courseOf } from './course.ts';

/** Where the picture of the first page lies on the screen while nothing has been scrolled: its corner, and how large one of the 4096 parts of its width is. */
export type Place = { left: number; top: number; unit: number };
/** From a point of the stones' drawing to one of the picture, and the middle of the small land in it. */
export const STONE = 1.3787; export const STONE_AT = [108 - 655.36 * STONE, 282] as const; const PLOT = { x: 2051.4, y: 940.2, large: 212.1 } as const;
/** How far from a stone the mouse is still felt, and how far the smallest and the largest turn to it. */
const FEELS = 130; const TURNS = [0.3, 0.12] as const;
type Body = { yaw: number; pitch: number; vy: number; vp: number; heavy: number };
const quaternion = (yaw: number, pitch: number, roll: number): readonly [number, number, number, number] => { const [a, b, c] = [yaw / 2, pitch / 2, roll / 2]; const [sy, cy, sp, cp, sr, cr] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)]; return [sp * cy * cr + cp * sy * sr, cp * sy * cr - sp * cy * sr, cp * cy * sr + sp * sy * cr, cp * cy * cr - sp * sy * sr]; };

export class Above {
  private readonly gl: GL; private stones: Stones | null = null; private plot: Land | null = null; private land: Land | null = null; private bodies: Body[] = []; private place: Place = { left: 0, top: 0, unit: 1 }; private before = 0; private held: readonly (Held | null)[] = []; private down: readonly number[] = []; private readonly nod = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
  /** How everything on the land leaned in the last moments: the newest first. */ private readonly leans = new Float32Array(16); private lean = { x: 0, y: 0, vx: 0, vy: 0 }; private last = { yaw: 0, x: 0, u: 0 }; private shifted = 0; /** Where the mouse is on the page, or nothing. */ pointer: { x: number; y: number } | null = null;
  constructor(gl: GL) { this.gl = gl; this.glass = new Glass(gl); } private readonly glass: Glass; /** How much light the small flowers give: most on black, a little on a colour, and none on white. */ private glow = -1; /** How quickly the land goes by, in widths of the page a second. */ private fast = 0; /** How many cubes it has gone since the ground felt it. */ private steps = 0;
  /** The stones and the small land first: they take the place of a picture that is there. */
  async comes(whole: () => Promise<void>) { const [cut, plot] = await Promise.all([loadStones(), loadLand('plot')]); const stones = new Stones(this.gl, cut); const small = new Land(this.gl, plot); await whole(); this.stones = stones; this.plot = small; this.bodies = cut.head.stones.map(([, , , wide, high]) => ({ yaw: 0, pitch: 0, vy: 0, vp: 0, heavy: clamp((Math.sqrt(wide * high) - 40) / 180) })); this.held = HANDS(cut.head.stones); this.down = ARMS(cut.head.stones); }
  async follows(whole: () => Promise<void>) { const made = new Land(this.gl, await loadLand('land')); await whole(); this.land = made; }
  /** Whether something of it is on the screen. */
  there({ s }: Shown) { return Boolean(this.stones && this.plot) && s < TIMES.empties[1]; }
  lies(place: Place) { this.place = place; }

  /** How much of its new colour a stone has: that goes from stone to stone, away from the place on which one pressed, and a large one needs longer. */
  private worn(i: number, t: number, left: number, top: number, k: number, { turn }: Stage3): number { if (!turn || !this.stones) return 1; const [, x, y] = this.stones.head.stones[i]; const far = Math.hypot(left + STONE_AT[0] * this.place.unit + x * k - turn.x, top + STONE_AT[1] * this.place.unit + y * k - turn.y); return clamp((t - turn.from - far * turn.pace) / (GOES * mix(1, 1.9, this.bodies[i].heavy))); }
  /** Every stone turns a little to the mouse where it lies: a small one at once, a large one later. */
  private feel(dt: number, up: number, still: boolean) {
    const { stones, place, pointer } = this; if (!stones) return; const k = place.unit * STONE; const x = pointer && !still ? (pointer.x - place.left) / k - STONE_AT[0] / STONE : 0; const y = pointer && !still ? (pointer.y + up - place.top) / k - STONE_AT[1] / STONE : 0;
    stones.head.stones.forEach(([, sx, sy, wide, high], i) => {
      const body = this.bodies[i]; let yaw = 0; let pitch = 0;
      if (pointer && !still) { const dx = x - sx; const dy = y - sy; const far = Math.hypot(dx, dy); const near = clamp(1 - Math.max(0, far - Math.min(wide, high) * 0.25) / FEELS); if (near > 0) { const most = mix(TURNS[0], TURNS[1], body.heavy) * near * near * (3 - 2 * near); const d = Math.max(far, Math.min(wide, high) * 0.34); yaw = (dx / d) * most; pitch = (dy / d) * most; } }
      const pull = mix(150, 46, body.heavy); const hold = 2 * Math.sqrt(pull) * 0.78; body.vy += ((yaw - body.yaw) * pull - body.vy * hold) * dt; body.vp += ((pitch - body.pitch) * pull - body.vp * hold) * dt; body.yaw += body.vy * dt; body.pitch += body.vp * dt;
    });
  }

  paint(shown: Shown, stage: Stage3) {
    const { gl, stones, plot, place } = this; if (!stones || !plot) return; const { s, t, where, size } = shown; const dt = clamp(t - this.before, 0.001, 0.05); this.before = t; const up = where.upper * size.row; const { left, top, unit } = place; const wide = [size.width, size.height] as const; const k = unit * STONE;
    if (top - up + unit * 2460 > 0 && s < TIMES.leaves[1] + 0.02) {
      this.feel(dt, up, stage.still); const { now } = stones; const u = part(s, TIMES.hands); const apart = curve('io', piece(s, 0.05, TIMES.slides[1] - 0.04));
      stones.head.stones.forEach(([, x], i) => { const body = this.bodies[i]; const hand = this.held[i]; const at = hand ? held(hand, u, t, stage.still, apart) : null; const worn = this.worn(i, t, left, top - up, k, stage); const lit = stage.still ? 0 : passes(this.down[i], u); const turn = lit * (x < 2063 ? 1 : -1) * mix(0.3, 0.14, body.heavy); now.set(quaternion(body.yaw + turn + (worn < 1 ? Math.sin(worn * Math.PI) * mix(0.62, 0.3, body.heavy) * (i % 2 ? 1 : -1) : 0) + (at?.yaw ?? 0), body.pitch - lit * 0.07 + (at?.pitch ?? 0), at?.roll ?? 0), i * 4); now[(160 + i) * 4] = at?.x ?? 0; now[(160 + i) * 4 + 1] = at?.y ?? 0; now[(160 + i) * 4 + 2] = worn; now[(320 + i) * 4 + 1] = lit; });
      // Budlum lights up first, its flowers open, and the light goes from there down both arms: so one sees who brings the hands together.
      const glow = stage.dark ? 1 : stage.light ? 0 : 0.55; this.glow = this.glow < 0 ? glow : this.glow + (glow - this.glow) * (1 - Math.exp(-dt * 7)); const shuts = stage.still ? 0 : curve('io', piece(s, 0.1, TIMES.hands[0] + 0.02)); const opens = curve('o', piece(u, LIGHT[0] - 0.05, LIGHT[1])); stage.shines = stage.still ? 0 : opens - 0.45 * shuts * (1 - opens); gl.clear(gl.DEPTH_BUFFER_BIT); const [sx, sy] = [left + STONE_AT[0] * unit, top - up + STONE_AT[1] * unit]; stones.paint(sx, sy, k, wide, stage.tones, t, stage.turn?.tones);
      const aim = this.pointer && !stage.still ? { yaw: clamp((this.pointer.x - (left + PLOT.x * unit)) / size.width, -0.5, 0.5) * 0.34, pitch: clamp((this.pointer.y + up - (top + PLOT.y * unit)) / size.height, -0.5, 0.5) * 0.2 } : { yaw: 0, pitch: 0 }; const { nod } = this; nod.vy += ((aim.yaw - nod.yaw) * 60 - nod.vy * 12) * dt; nod.vp += ((aim.pitch - nod.pitch) * 60 - nod.vp * 12) * dt; nod.yaw += nod.vy * dt; nod.pitch += nod.vp * dt;
      const breath = stage.still ? 0 : 0.012; const [x, y, large] = [left + PLOT.x * unit, top - up + PLOT.y * unit, PLOT.large * unit]; const touch = this.pointer && !stage.still ? this.over(plot, x, y, large, this.pointer) : undefined;
      gl.clear(gl.DEPTH_BUFFER_BIT); plot.paint({ yaw: plot.drawn.yaw + nod.yaw, pitch: plot.drawn.pitch + nod.pitch, x, y, large, wide, eye: 1e6, time: t, leans: null, lean: [-nod.vy * 0.1, nod.vp * 0.1], breath: breath + 0.05 * (opens > 0 && opens < 1 ? Math.sin(opens * Math.PI) : 0), touch, opens: mix(1, 0.16, shuts * (1 - opens)), glow: this.glow * mix(1, 0.2, shuts * (1 - opens)) + 0.5 * opens } satisfies Pose);
      gl.clear(gl.DEPTH_BUFFER_BIT); stones.hangs(sx, sy, k, wide, t, this.pulled(plot, stones, large / k));
    }
    if (this.land && s > TIMES.leaves[0] + 0.1 && s < TIMES.empties[1]) this.goes(shown, stage, dt);
  }
  /** How far the small land has taken the end of each vine with it while it nods. */
  private pulled(plot: Land, stones: Stones, large: number): Float32Array {
    const { nod, ends } = this; const { way, drawn } = plot; const [a, b] = [turned(drawn.yaw, drawn.pitch), turned(drawn.yaw + nod.yaw, drawn.pitch + nod.pitch)]; const middle = [(PLOT.x - STONE_AT[0]) / STONE, (PLOT.y - STONE_AT[1]) / STONE];
    stones.ends.forEach(([x, y], i) => { const px = (x - middle[0]) / large; const py = (middle[1] - y) / large; const z = -0.24; const u = (px - way[2] * z) / way[0]; const v = (py - way[3] * u - way[5] * z) / way[4]; const at = (m: Float32Array, k: number) => m[k] * u + m[3 + k] * v + m[6 + k] * z; ends[i * 2] = (at(b, 0) - at(a, 0)) * large; ends[i * 2 + 1] = -(at(b, 1) - at(a, 1)) * large; }); return ends;
  } private readonly ends = new Float32Array(12);
  /** Where on a land the mouse is, as the land has it. */
  private over(land: Land, x: number, y: number, large: number, at: { x: number; y: number }): Pose['touch'] { const { way } = land; const px = (at.x - x) / large; const py = (y - at.y) / large; const a = px / way[0]; const b = (py - way[3] * a) / way[4]; return Math.abs(a) < 1.1 && Math.abs(b) < 1.2 ? [a - (way[1] * b) / way[0], b, 0.24, 0.9] : undefined; }

  /** The land goes its half circle: near on the right, far in the middle where it looks at us, near on the left. */
  private goes(shown: Shown, stage: Stage3, dt: number) {
    const { land, gl } = this; if (!land) return; const { s, t, size } = shown; const at = courseOf(s, size); const yaw = at.yaw; const speed = (yaw - this.last.yaw) / dt; const going = (at.x - this.last.x) / size.width / dt; this.last = { yaw, x: at.x, u: at.u };
    // What is light comes after: it leans against the way it is carried and swings out when the land stands.
    const { lean } = this; const aimX = clamp(-speed * 0.34 - going * 0.5, -0.9, 0.9); const aimY = clamp(at.lifts * 0.3, -0.4, 0.4); lean.vx += ((aimX - lean.x) * 42 - lean.vx * 6.4) * dt; lean.vy += ((aimY - lean.y) * 42 - lean.vy * 6.4) * dt; lean.x += lean.vx * dt; lean.y += lean.vy * dt; this.shifted += dt; if (this.shifted > 0.05) { this.shifted = 0; this.leans.copyWithin(2, 0, 14); } this.leans[0] = stage.still ? 0 : lean.x; this.leans[1] = stage.still ? 0 : lean.y; if (stage.still) this.leans.fill(0);
    const touch = this.pointer && !stage.still ? this.over(land, at.x, at.y, at.large, this.pointer) : undefined; gl.clear(gl.DEPTH_BUFFER_BIT); land.paint({ yaw, pitch: at.pitch, x: at.x, y: at.y + (stage.still ? 0 : Math.sin(t * 0.9) * size.row * 0.05), large: at.large, wide: [size.width, size.height], eye: size.height * 5, time: t, lean: [0, 0], leans: this.leans, breath: stage.still ? 0 : 0.03, touch, leak: [0.62 * at.lifts ** 3, (at.u - 0.5) * 1.7] } satisfies Pose);
    // The ground under it feels it go by, and most of all where it leaves.
    const leaves = s > TIMES.empties[0]; this.steps += Math.abs(going) * dt * size.columns; if (!stage.still && (this.fast > 0.05 || leaves) && this.steps > (leaves ? 2.2 : 3.4)) { this.steps = 0; stage.feels(at.x, at.y, (at.large / size.cell) * (leaves ? 1.25 : 0.98), leaves ? 0.62 : 0.34); }
    // Where it goes by quickly its tips break the light, as at the edge of a lens.
    this.fast += (clamp(Math.abs(going) / 0.9) - this.fast) * (1 - Math.exp(-dt * 9)); const fine = stage.point; if (!stage.still && at.u > 0 && at.u < 1) this.glass.paint(at.x * fine, at.y * fine, at.large * fine, this.fast * 0.075, yaw, stage.dark, stage.wide);
  }
}
/** What the stones wear on a ground. On a colour every tone of them is a step of that colour, from its deepest to almost white. */
export const tonesOf = (ground: string, ramp: readonly Three[]): Tones => (ground === 'light' ? { plan: 1, list: WHITE, near: 0 } : ground === 'colored' ? { plan: 0, list: ramp, near: 0.13 } : { plan: 0, list: BLACK, near: 0 });
