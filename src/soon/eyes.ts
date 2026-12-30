/** From where one sees the world: over the shoulder of whoever walks, with their own eyes, or from before them. */
import { around, clamp, ease, lens, joined, mix, put, RAD, seen, smooth, times, type V3 } from './math.ts';
import type { Walker } from './gait.ts';
import { HIGH, type Watch } from './sky.ts';

export const VIEWS = ['eyes', 'behind', 'front'] as const; export type View = (typeof VIEWS)[number];
/** How far away, how high the place is that is looked at, how wide one sees, and how far one looks up of oneself. */
type Way = { far: number; high: number; wide: number; up: number };
const WAYS: Record<View, { wide: Way; tall: Way }> = {
  eyes: { wide: { far: 0, high: 37, wide: 66, up: 4 }, tall: { far: 0, high: 37, wide: 76, up: 5 } },
  behind: { wide: { far: 156, high: 49, wide: 51, up: 0.5 }, tall: { far: 176, high: 56, wide: 60, up: 0 } },
  front: { wide: { far: 118, high: 29.5, wide: 44, up: -2.5 }, tall: { far: 136, high: 31, wide: 54, up: -3 } },
};
/** While somebody comes one looks at the large sparkle alone, as wide as this. */
const FIRST = 50;
export class Eyes {
  yaw = 0; pitch = WAYS.behind.wide.up * RAD; view: View = 'behind'; private far = 158; private high = 50; private wide = 50; /** How much of the way it is to their own eyes. */ own = 0; private near = 1; private at: V3 = [0, 39, 0]; private quiet = 9; private turn: number | null = null; private tip: number | null = null; private slow = 5; tall = false; /** Up in the air one looks down on it all by oneself. */ private down = 0; /** How high the floor is that they are over: it goes up and down more slowly than the feet do. */ private under = 0; private shake = 0; /** How much of the way behind somebody is free. */ private room = 1; /** Something that is to be read lies on the floor before it: then it keeps its distance. */ reads = false;
  private way() { return WAYS[this.view][this.tall ? 'tall' : 'wide']; }
  /** Somebody turns their head: both in radians. */
  look(side: number, up: number) { this.yaw = around(this.yaw + side); const most = this.view === 'eyes' ? 86 : 82; this.pitch = clamp(this.pitch + up, (this.view === 'eyes' ? -78 : -64) * RAD, most * RAD); this.quiet = 0; this.turn = null; this.tip = null; }
  zoom(by: number) { this.near = clamp(this.near * by, 0.42, 1.8); }
  /** Goes over to another view, on the shortest way. */
  go(view: View, walker: Walker) { if (view === this.view) return; const before = this.view; this.view = view; this.near = 1; this.tip = this.way().up * RAD; this.slow = 5; this.turn = view === 'front' ? around(walker.yaw + Math.PI) : before === 'front' ? walker.yaw : null; if (view === 'eyes' && this.turn === null) this.turn = walker.yaw; this.quiet = 9; }
  /** Looks at the large sparkle, and nothing else. */
  arrive() { this.yaw = 0; this.pitch = HIGH * RAD; this.wide = FIRST; }
  /** And now down to the floor, where somebody lands. */
  lower() { this.tip = this.way().up * RAD; this.slow = 2.5; }
  /** The floor was hit. */
  jolt(hard: number) { this.shake = Math.min(2.2, this.shake + hard); }
  /** Puts it at once where it would come to. */
  settle(walker: Walker, aspect: number) { this.tall = aspect < 0.8; const way = this.way(); this.far = way.far; this.high = way.high; this.wide = way.wide; this.pitch = way.up * RAD; this.own = this.view === 'eyes' ? 1 : 0; this.under = walker.base; this.at = [walker.x, this.under + this.high, walker.z]; }
  step(dt: number, t: number, walker: Walker, aspect: number, waits = false, still = false, comes = false, clear: (a: V3, b: V3) => number = () => 1, land: (x: number, z: number) => number = () => 0): Watch & { fov: number } {
    this.tall = aspect < 0.8; const way = this.way(); this.quiet += dt; const soft = ease(4.6, dt); this.under += ((comes ? 0 : walker.base) - this.under) * ease(5.4, dt); const y = comes ? 0 : walker.y - this.under; const flies = smooth(30, 150, y); const [bx, bz, lies] = walker.lies; /* Whoever lies on the floor is seen from over them. */ const floor = still ? 0 : lies; /* And whoever crouches from nearer. */ const { crouches } = walker;
    // Whoever stands and does something is looked at from nearer.
    const close = comes || still || this.reads ? 0 : smooth(1.4, 4.2, walker.rest) * (this.view === 'behind' ? 0.24 : 0.08); this.far += (way.far * (this.view === 'eyes' ? 1 : this.near) * (1 + 0.42 * flies + 0.10 * smooth(100, 168, walker.speed)) * (1 - close) * (1 - 0.2 * floor) * (1 - 0.32 * crouches) - this.far) * ease(close > 0 && walker.rest > 0 ? 1.5 : 4.6, dt); this.high += (way.high * (1 - close * 0.3) * (1 - 0.62 * floor) * (1 - 0.2 * crouches) - this.high) * soft; if (!waits) this.wide += (way.wide + 5 * smooth(40, 96, walker.speed) + (still ? 0 : 8 * smooth(100, 168, walker.speed)) + 7 * flies - this.wide) * ease(2.6, dt); this.own += ((this.view === 'eyes' ? 1 : 0) - this.own) * ease(this.view === 'eyes' ? 5.5 : 7, dt); if (this.own > 0.995 && this.view === 'eyes') this.own = 1;
    if (this.turn !== null) { const off = around(this.turn - this.yaw); this.yaw = around(this.yaw + off * ease(5, dt)); if (Math.abs(off) < 0.01) this.turn = null; } if (this.tip !== null && !waits) { this.pitch += (this.tip - this.pitch) * ease(this.slow, dt); if (Math.abs(this.tip - this.pitch) < 0.004) { this.tip = null; this.slow = 5; } }
    // The higher they fly, the more of the garden there is to be seen under them.
    const goal_ = this.view === 'eyes' ? -20 * flies + 40 * floor : -27 * flies - 15 * floor; this.down += (goal_ - this.down) * ease(floor > 0 ? 3.4 : 1.6, dt); const pitch = clamp(this.pitch + this.down * RAD * smooth(60 * RAD, 10 * RAD, this.pitch), -78 * RAD, 86 * RAD);
    // It comes along behind by itself, once nobody turns it.
    if (this.view !== 'eyes' && this.turn === null && this.quiet > 1.1 && walker.speed > 8 && !walker.strolls) { const off = around(walker.yaw + (this.view === 'front' ? Math.PI : 0) - this.yaw); if (Math.abs(off) < 2.2) this.yaw = around(this.yaw + off * ease(1.15 * clamp(walker.speed / 60, 0.35, 1), dt)); }
    const { yaw } = this; const f: V3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]; const r: V3 = [-Math.cos(yaw), 0, Math.sin(yaw)]; const u: V3 = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
    // Their own eyes are on the front of the book, and go with it.
    const { book } = walker.build; const face = put(walker.bones.subarray(0, 12), [0, book.y[0] + (book.y[1] - book.y[0]) * 0.6, book.front + 1.5]); const [c, s] = [Math.cos(walker.yaw), Math.sin(walker.yaw)]; const own: V3 = [walker.x + face[0] * c + face[2] * s, walker.y + face[1], walker.z - face[0] * s + face[2] * c];
    const lag = ease(13, dt); const goal: V3 = [mix(walker.x, bx, 0.8), this.under + this.high + Math.min(y, 40) * 0.6 + Math.max(0, y - 40) * 0.96, mix(walker.z, bz, 0.8)]; this.at = [mix(this.at[0], goal[0], lag), mix(this.at[1], goal[1], ease(8, dt)), mix(this.at[2], goal[2], lag)];
    // How high it stands follows how far one looks down; looking up it stays low, so that there is nothing but sky.
    const low = clamp(5 * RAD - pitch, -9 * RAD, 74 * RAD); const over_ = (far: number): V3 => { const [x, z] = [this.at[0] - Math.sin(yaw) * Math.cos(low) * far, this.at[2] - Math.cos(yaw) * Math.cos(low) * far]; return [x, Math.max(land(x, z) + 5, this.at[1] + Math.sin(low) * far), z]; }; const back = over_(this.far); /* It does not stand behind a wall. */ const room = this.view === 'eyes' ? 1 : clear(this.at, back); this.room += (room - this.room) * ease(room < this.room ? 16 : 2.6, dt); const far = this.far * this.room; this.shake *= Math.exp(-9 * dt); const jolt = still ? 0 : this.shake * 1.1 * Math.sin(t * 55); const stands = over_(far); const over: V3 = [stands[0], stands[1] + jolt, stands[2]]; const k = this.own * this.own * (3 - 2 * this.own); const eye: V3 = [mix(over[0], own[0], k), mix(over[1], own[1], k), mix(over[2], own[2], k)];
    const fov = this.wide * RAD; const half = Math.tan(fov / 2); const view = joined(lens(fov, aspect, 1.2, 4600), seen(eye, r, u, times(f, -1))); return { view, eye, across: times(r, half * aspect), upward: times(u, half), ahead: f, pixel: 0, fov };
  }
}
