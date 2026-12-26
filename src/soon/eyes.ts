/** From where one sees the world: over the shoulder of whoever walks, with their own eyes, or from before them. */
import { around, clamp, ease, lens, joined, mix, put, RAD, seen, times, type V3 } from './math.ts';
import type { Walker } from './gait.ts';
import type { Watch } from './sky.ts';

export const VIEWS = ['eyes', 'behind', 'front'] as const; export type View = (typeof VIEWS)[number];
/** How far away, how high the place is that is looked at, how wide one sees, and how far one looks down of oneself. */
type Way = { far: number; high: number; wide: number; down: number };
const WAYS: Record<View, { wide: Way; tall: Way }> = {
  eyes: { wide: { far: 0, high: 37, wide: 66, down: -4 }, tall: { far: 0, high: 37, wide: 76, down: -4 } },
  behind: { wide: { far: 148, high: 32, wide: 42, down: -7 }, tall: { far: 172, high: 32, wide: 54, down: -9 } },
  front: { wide: { far: 104, high: 35, wide: 40, down: -4 }, tall: { far: 118, high: 33, wide: 52, down: -5 } },
};
export class Eyes {
  yaw = 0; pitch = WAYS.behind.wide.down * RAD; view: View = 'behind'; private far = 148; private high = 32; private wide = 42; /** How much of the way it is to their own eyes. */ own = 0; private near = 1; private at: V3 = [0, 32, 0]; private quiet = 9; private turn: number | null = null; private tip: number | null = null; private waits = 0; tall = false;
  private way() { return WAYS[this.view][this.tall ? 'tall' : 'wide']; }
  /** Somebody turns their head: both in radians. */
  look(side: number, up: number) { this.yaw = around(this.yaw + side); const most = this.view === 'eyes' ? 84 : 80; this.pitch = clamp(this.pitch + up, (this.view === 'eyes' ? -76 : -58) * RAD, most * RAD); this.quiet = 0; this.turn = null; this.tip = null; this.waits = 0; }
  zoom(by: number) { this.near = clamp(this.near * by, 0.5, 1.75); }
  /** Goes over to another view, on the shortest way. */
  go(view: View, walker: Walker) { if (view === this.view) return; const before = this.view; this.view = view; this.near = 1; this.tip = this.way().down * RAD; this.turn = view === 'front' ? around(walker.yaw + Math.PI) : before === 'front' ? walker.yaw : null; if (view === 'eyes' && this.turn === null) this.turn = walker.yaw; this.quiet = 9; }
  /** Looks up into the sky first, and then down to where somebody lands. */
  arrive() { this.pitch = 44 * RAD; this.waits = 1.15; }
  /** Puts it at once where it would come to. */
  settle(walker: Walker) { const way = this.way(); this.far = way.far; this.high = way.high; this.wide = way.wide; this.own = this.view === 'eyes' ? 1 : 0; this.at = [walker.x, this.high, walker.z]; }
  step(dt: number, walker: Walker, aspect: number): Watch & { fov: number } {
    this.tall = aspect < 0.8; const way = this.way(); this.quiet += dt; if (this.waits > 0) { this.waits -= dt; if (this.waits <= 0) this.tip = way.down * RAD; } const soft = ease(4.6, dt);
    this.far += (way.far * (this.view === 'eyes' ? 1 : this.near) - this.far) * soft; this.high += (way.high - this.high) * soft; this.wide += (way.wide - this.wide) * soft; this.own += ((this.view === 'eyes' ? 1 : 0) - this.own) * ease(this.view === 'eyes' ? 5.5 : 7, dt); if (this.own > 0.995 && this.view === 'eyes') this.own = 1;
    if (this.turn !== null) { const off = around(this.turn - this.yaw); this.yaw = around(this.yaw + off * ease(5, dt)); if (Math.abs(off) < 0.01) this.turn = null; } if (this.tip !== null) { this.pitch += (this.tip - this.pitch) * ease(5, dt); if (Math.abs(this.tip - this.pitch) < 0.004) this.tip = null; }
    // It comes along behind by itself, once nobody turns it.
    if (this.view !== 'eyes' && this.turn === null && this.quiet > 1.1 && walker.speed > 8) { const off = around(walker.yaw + (this.view === 'front' ? Math.PI : 0) - this.yaw); if (Math.abs(off) < 2.2) this.yaw = around(this.yaw + off * ease(1.15 * clamp(walker.speed / 60, 0.35, 1), dt)); }
    const { yaw, pitch } = this; const f: V3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]; const r: V3 = [-Math.cos(yaw), 0, Math.sin(yaw)]; const u: V3 = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
    // Their own eyes are on the front of the book, and go with it.
    const { book } = walker.build; const face = put(walker.bones.subarray(0, 12), [0, book.y[0] + (book.y[1] - book.y[0]) * 0.6, book.front + 1.5]); const [c, s] = [Math.cos(walker.yaw), Math.sin(walker.yaw)]; const own: V3 = [walker.x + face[0] * c + face[2] * s, walker.y + face[1], walker.z - face[0] * s + face[2] * c];
    const lag = ease(13, dt); const goal: V3 = [walker.x, this.high + Math.min(walker.y, 44) * 0.62, walker.z]; this.at = [mix(this.at[0], goal[0], lag), mix(this.at[1], goal[1], ease(9, dt)), mix(this.at[2], goal[2], lag)];
    // How high it stands follows how far one looks down; looking up it stays low, so that there is nothing but sky.
    const low = clamp(5 * RAD - pitch, -9 * RAD, 72 * RAD); const { far } = this; const over: V3 = [this.at[0] - Math.sin(yaw) * Math.cos(low) * far, Math.max(5, this.at[1] + Math.sin(low) * far), this.at[2] - Math.cos(yaw) * Math.cos(low) * far]; const k = this.own * this.own * (3 - 2 * this.own); const eye: V3 = [mix(over[0], own[0], k), mix(over[1], own[1], k), mix(over[2], own[2], k)];
    const fov = this.wide * RAD; const half = Math.tan(fov / 2); const view = joined(lens(fov, aspect, 1.2, 4600), seen(eye, r, u, times(f, -1))); return { view, eye, across: times(r, half * aspect), upward: times(u, half), ahead: f, pixel: 0, fov };
  }
}
