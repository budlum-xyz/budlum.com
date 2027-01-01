/**
 * From where one looks at somebody who is being made. It begins where the eye
 * of the world is just then and ends there, and in between it is told which
 * place of them is to be seen where in the picture, and how large. So it goes
 * to the head, to the cover and back in one way without a cut, turns round in
 * the middle of it as soon as it is told to, and whatever is under a hand stays
 * under it while everything else comes nearer.
 */
import { clamp, dot, ease, joined, lens, RAD, seen, sub, times, type V3 } from './math.ts';
import type { Watch } from './sky.ts';
import { Spring } from './time.ts';

export type Seen = Watch & { fov: number; yaw: number; pitch: number };
/** A place of the world that is to be at a place of the picture, from nothing in its middle to one at its edge; how much of the world is as high as the picture there; and which way one looks. */
export type Aim = { at: V3; a: number; b: number; high: number; yaw: number; pitch: number; /** How much what is under a hand may pull the picture to it: all of it, where nobody says. */ loose?: number };
type Eye = { at: V3; yaw: number; pitch: number; fov: number };

/** One sees them as through a longer lens than the world: nothing of a face is drawn out. */ const FOV = 34 * RAD;
/** So far what is under a hand may be from where it would be otherwise. */ const ASIDE = [0.22, 0.14] as const;
const ways = (yaw: number, pitch: number): readonly [ahead: V3, right: V3, up: V3] => { const [s, c, e, l] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)]; return [[s * l, e, c * l], [-c, 0, s], [-s * e, l, -c * e]]; };
/** Where a place is in the picture, and how high the picture is there. */
function places({ at, yaw, pitch, fov }: Eye, p: V3, aspect: number): [a: number, b: number, high: number] { const [f, r, u] = ways(yaw, pitch); const v = sub(p, at); const half = Math.tan(fov / 2); const d = Math.max(0.5, dot(v, f)); return [dot(v, r) / (d * half * aspect), dot(v, u) / (d * half), 2 * d * half]; }
/** From where one has to look for that. */
function stood({ at, a, b, high, yaw, pitch }: Aim, fov: number, aspect: number): Eye { const [f, r, u] = ways(yaw, pitch); const d = high / (2 * Math.tan(fov / 2)); const [x, y] = [a * (high / 2) * aspect, b * (high / 2)]; return { at: [0, 1, 2].map((i) => at[i] - f[i] * d - r[i] * x - u[i] * y) as unknown as V3, yaw, pitch, fov }; }
const shown = ({ at, yaw, pitch, fov }: Eye, aspect: number): Seen => { const [f, r, u] = ways(yaw, pitch); const half = Math.tan(fov / 2); return { view: joined(lens(fov, aspect, 1.2, 4600), seen(at, r, u, times(f, -1))), eye: at, across: times(r, half * aspect), upward: times(u, half), ahead: f, pixel: 0, fov, yaw, pitch }; };
/** What the eye of the world sees, with which way that is. */
export const seenOf = (one: Watch & { fov: number }): Seen => ({ ...one, yaw: Math.atan2(one.ahead[0], one.ahead[2]), pitch: Math.asin(clamp(one.ahead[1], -1, 1)) });

export class Stand {
  private eye: Eye; private was: Eye; private past = 0.016; /** Around what it moves now. */ private about: V3 | null = null; private readonly way = { a: new Spring(), b: new Spring(), high: new Spring(), yaw: new Spring(), pitch: new Spring(), fov: new Spring() }; private hold: { at: V3; a: number | null; b: number } | null = null; private room = 1; private aim: { pitch: number; high: number } | null = null; private leaving = 0;
  constructor(seen: Seen) { this.eye = { at: seen.eye, yaw: seen.yaw, pitch: seen.pitch, fov: seen.fov }; this.was = this.eye; this.way.yaw.set(seen.yaw); this.way.pitch.set(seen.pitch); this.way.fov.set(seen.fov); }
  /** This place stays where it is in the picture, as near as that can be. Nothing for none. */
  holds(at: V3 | null) { this.hold = at && { at, a: null, b: 0 }; }
  /** Whether it has come to where it is to be, so that a page can be seen and taken hold of. */
  get calm(): boolean { const { way, aim } = this; return aim !== null && Math.abs(way.pitch.x - aim.pitch) < 7 * RAD && Math.abs(way.high.x - Math.log(aim.high)) < 0.16; }
  /** It goes on round another place, as fast as it went. */
  private turns(to: V3, aspect: number) { if (this.about && Math.hypot(...sub(to, this.about)) < 0.4) { this.about = to; return; } this.about = to; const [now, then] = [places(this.eye, to, aspect), places(this.was, to, aspect)]; (['a', 'b', 'high'] as const).forEach((name, i) => { const one = this.way[name]; const [x, v] = i === 2 ? [Math.log(now[2]), (Math.log(now[2]) - Math.log(then[2])) / this.past] : [now[i], (now[i] - then[i]) / this.past]; one.x = x; one.v = v; }); }
  private moves(dt: number, to: Aim, fov: number, rate: number, aspect: number, clear?: (a: V3, b: V3) => number): Seen {
    this.turns(to.at, aspect); const { way } = this; way.a.soft(dt, to.a, rate); way.b.soft(dt, to.b, rate); way.high.soft(dt, Math.log(to.high), rate); const off = Math.atan2(Math.sin(to.yaw - way.yaw.x), Math.cos(to.yaw - way.yaw.x)); way.yaw.soft(dt, way.yaw.x + off, rate); way.pitch.soft(dt, to.pitch, rate); way.fov.soft(dt, fov, rate);
    const next = stood({ at: to.at, a: way.a.x, b: way.b.x, high: Math.exp(way.high.x), yaw: way.yaw.x, pitch: way.pitch.x }, way.fov.x, aspect); this.was = this.eye; this.past = Math.max(dt, 1e-3); this.eye = next; if (!clear) return shown(next, aspect);
    /* It does not stand behind a wall. */ const free = clear(to.at, next.at); this.room += (free - this.room) * ease(free < this.room ? 16 : 3, dt); const k = Math.max(0.3, this.room); return shown(k > 0.995 ? next : { ...next, at: [0, 1, 2].map((i) => to.at[i] + (next.at[i] - to.at[i]) * k) as unknown as V3 }, aspect);
  }
  step(dt: number, aim: Aim, aspect: number, still: boolean, clear: (a: V3, b: V3) => number): Seen {
    this.aim = aim; let to = aim; const { hold } = this; if (hold) { const [a, b, high] = places(stood(aim, FOV, aspect), hold.at, aspect); if (hold.a === null) [hold.a, hold.b] = places(this.eye, hold.at, aspect); to = { ...aim, at: hold.at, a: a + clamp(hold.a - a, -ASIDE[0], ASIDE[0]) * (aim.loose ?? 1), b: b + clamp(hold.b - b, -ASIDE[1], ASIDE[1]), high }; } return this.moves(dt, to, FOV, still ? 60 : 6.4, aspect, clear);
  }
  /** Back to where the world is seen from. */
  goes(dt: number, home: Seen, aspect: number): Seen { this.leaving += dt; const at = this.about ?? home.eye; const eye = { at: home.eye, yaw: home.yaw, pitch: home.pitch, fov: home.fov }; const [a, b, high] = places(eye, at, aspect); return this.moves(dt, { at, a, b, high, yaw: home.yaw, pitch: home.pitch }, home.fov, 7.5 + 10 * this.leaving, aspect); }
  near(home: Seen): boolean { return this.leaving > 1.4 || (Math.hypot(...sub(home.eye, this.eye.at)) < 0.8 && Math.abs(home.pitch - this.eye.pitch) < 0.01 && Math.abs(home.fov - this.eye.fov) < 0.01); }
}
