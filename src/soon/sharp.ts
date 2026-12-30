/**
 * How sharp the pictures of the world are. Where they take too long they are
 * painted with fewer points, if that helps. It does not everywhere: a phone
 * that saves its power shows thirty a second however small they are, and there
 * they stay sharp. And where there is time again they become sharp again, one
 * step after another; how long that waits grows with every time it was too much.
 */

/** Of the points each way there are so many: every step has about a quarter less of them to paint than the one before. The last two are for a card that is so slow that the world itself would fall behind the time. */
export const STEPS = [1, 0.86, 0.74, 0.64, 0.55, 0.47, 0.38, 0.3] as const; /** The last one before those two. */ const FAIR = 5;
/** In seconds: so long a picture may take, and so long it should once something was done about it. */
const LONG = 0.024; const AIM = 0.014; /** Of a picture that takes longer than this the world only goes on by as much: everybody becomes slow. */ export const BEHIND = 0.05;
/** So long they are looked at before anything is said about them, and how many of them there have to be. */
const LOOK = 1; const FEW = 6;
/** So long it waits before it tries to be sharper, at first and at the most. */
const WAITS = 4; const MOST = 240;

export class Sharp {
  /** What comes first has everything else to do as well: it begins to look a little later. */ private at = 0; private took: number[] = []; private time = -2; private slow = 0; private quick = 0; private waits = WAITS;
  /** Which step it was before the last change, and how long a picture took there; and how long one takes where fewer points are of no use. */ private was: { at: number; took: number } | null = null; private vain = 0;
  /** How many points there are each way, one being all of them. */
  get now(): number { return STEPS[this.at]; }
  /** One more picture, so many seconds after the last one. */
  step(since: number) {
    // Nobody looked, or everything stood still: that was no picture.
    if (since > 1) { this.took = []; this.time = Math.min(0, this.time); return; } this.time += since; if (this.time <= 0) return; this.took.push(since); if (this.time < LOOK || this.took.length < FEW) return;
    // Those that took longest had something else in their way: a tenth of them do not count.
    const all = this.took.sort((a, b) => a - b); const some = all.slice(0, all.length - Math.ceil(all.length / 10)); const took = some.reduce((sum, one) => sum + one, 0) / some.length; const { was, time } = this; this.took = []; this.time = 0; this.was = null;
    if (was && this.at > was.at && took > was.took * 0.85) { this.at = was.at; this.vain = was.took; this.slow = 0; return; }
    if (took <= LONG) { this.slow = 0; this.vain = 0; this.quick += time; if (this.at && this.quick > this.waits) { this.quick = 0; this.was = { at: this.at, took }; this.at -= 1; } return; }
    this.quick = 0; if (was && this.at < was.at) { this.at = was.at; this.waits = Math.min(MOST, this.waits * 2); return; }
    this.slow += 1; if (this.slow < 2 || this.at === STEPS.length - 1 || (this.at >= FAIR && took <= BEHIND) || took < this.vain * 1.3) return;
    // As many steps at once as it needs, if all of the time goes into its points.
    const aim = this.now * Math.sqrt(AIM / took); const least = this.now * Math.sqrt(BEHIND / took); let to = this.at + 1; while (to < STEPS.length - 1 && STEPS[to] > (to < FAIR ? aim : least)) to += 1; this.was = { at: this.at, took }; this.at = to; this.slow = 0; this.waits = Math.min(MOST, this.waits * 2);
  }
}
