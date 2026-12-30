/**
 * The same clock for everybody. What the ground does by itself follows from it,
 * so that all of those who walk there see the same without telling each other.
 */
import { clamp, mix } from './math.ts';

/** In seconds. It begins anew every other day, so that three bytes are enough to say it. */
export const ROUNDS = 2 ** 24 / 100;
export class Clock {
  /** How far it is ahead of the one of this machine. */ private off = 0; private readonly now: () => number;
  constructor(now: () => number = () => Date.now() / 1000) { this.now = now; }
  get time(): number { const t = (this.now() + this.off) % ROUNDS; return t < 0 ? t + ROUNDS : t; }
  /** Somebody whose clock counts for all says what time it is. A little at a time nobody notices. */
  hear(time: number, dt = 1) { let d = time - this.time; if (d > ROUNDS / 2) d -= ROUNDS; else if (d < -ROUNDS / 2) d += ROUNDS; this.off += Math.abs(d) > 3 ? d : d * mix(0.02, 0.2, clamp(dt)); }
}
