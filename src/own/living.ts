/**
 * What the flowers of a garden do. They come up one after another, stand
 * open while their person is there and close into themselves when they have
 * gone, turn to one another and talk, and follow the voices of a call. It
 * knows the time it is given and nothing else, so the page and the design
 * file show the same movements.
 */
import type { Layers } from './land.ts';
import { stands, type Being, type Stand } from './meadow.ts';
import { chance, clamp, ease, mix } from './shapes.ts';

export type Person = { id: string; here: boolean };
/** How long each takes, in milliseconds. */
export const LONG = { layer: 520, apart: 240, flower: 1300, next: 110, open: 1150, move: 900, turn: 700, talk: [2600, 5200], rest: [1600, 4200] } as const;
/** When all three layers lie on one another. */
export const LAID = LONG.layer + 2 * LONG.apart;

/** The layers at `time` after the garden began to grow. */
export const laid = (time: number): Layers => ({ stone: clamp(time / LONG.layer), soil: clamp((time - LONG.apart) / LONG.layer), grass: clamp((time - 2 * LONG.apart) / LONG.layer) });
/** How far a petal bends inwards while something is said, 0 to 1: words, and pauses between them. */
export const said = (time: number) => clamp(0.55 + 0.45 * Math.sin(time * 0.0132) + 0.35 * Math.sin(time * 0.0291 + 1.3)) * clamp(0.62 + 0.9 * Math.sin(time * 0.0031 + 0.6));

type Move = { from: number; to: number; since: number; long: number };
const at = (move: Move, now: number) => mix(move.from, move.to, ease((now - move.since) / move.long));
const go = (move: Move, to: number, now: number, long: number): Move => (move.to === to ? move : { from: at(move, now), to, since: now, long });
const still = (value: number): Move => ({ from: value, to: value, since: 0, long: 1 });

type Mind = { id: string; phase: number; born: number; open: Move; side: Move; nod: Move; lean: Move; place: Record<'x' | 'y' | 'size' | 'tall' | 'turn', Move>; stand: Stand; leaves: number | null };
type Talk = { one: string; two: string; until: number; since: number };

export class Living {
  private minds = new Map<string, Mind>(); private next = chance(5); private talk: Talk | null = null; private quietUntil = 0; private began = false;
  /** Everybody who is in the garden now. `grown` puts them there at once. */
  set(people: readonly Person[], now: number, grown: boolean, first = 0) {
    const places = stands(people.length); const ids = new Set(people.map((one) => one.id));
    // Whoever left the garden for good closes, and is gone from the ground after it.
    for (const mind of this.minds.values()) if (!ids.has(mind.id) && mind.leaves === null) mind.leaves = now;
    people.forEach((one, i) => {
      const stand = places[i]; const known = this.minds.get(one.id); const open = one.here ? 1 : 0;
      if (known && known.leaves === null) { for (const key of ['x', 'y', 'size', 'tall', 'turn'] as const) known.place[key] = go(known.place[key], stand[key], now, LONG.move); known.stand = stand; known.open = go(known.open, open, now, LONG.open); return; }
      const late = grown ? -1e6 : now + first + i * LONG.next;
      this.minds.set(one.id, { id: one.id, phase: this.next() * 1000, born: late, open: still(open), side: still(stand.side), nod: still(stand.nod), lean: still(0), stand, leaves: null, place: { x: still(stand.x), y: still(stand.y), size: still(stand.size), tall: still(stand.tall), turn: still(stand.turn) } });
    });
    if (!this.began) { this.began = true; this.quietUntil = now + first + people.length * LONG.next + LONG.flower + 500; }
  }
  /** Two who stand near each other begin to talk, or have done. */
  private chat(now: number) {
    if (this.talk && now < this.talk.until) return;
    if (this.talk) { this.talk = null; this.quietUntil = now + mix(LONG.rest[0], LONG.rest[1], this.next()); return; }
    if (now < this.quietUntil) return;
    const awake = [...this.minds.values()].filter((one) => one.leaves === null && one.open.to === 1 && now - one.born > LONG.flower); if (awake.length < 2) { this.quietUntil = now + 1500; return; }
    const one = awake[Math.floor(this.next() * awake.length)]; const near = awake.filter((two) => two !== one).sort((a, b) => Math.hypot(a.stand.x - one.stand.x, (a.stand.y - one.stand.y) * 1.6) - Math.hypot(b.stand.x - one.stand.x, (b.stand.y - one.stand.y) * 1.6)); const two = near[Math.floor(this.next() * Math.min(3, near.length))];
    this.talk = { one: one.id, two: two.id, since: now, until: now + mix(LONG.talk[0], LONG.talk[1], this.next()) };
  }
  /** Everybody as they are at `now`. `voices` gives how loud each speaks, in a call; `look` is where a pointer is, on the paper of the drawing. */
  beings(now: number, { voices, look, talks = true }: { voices?: readonly number[]; look?: { x: number; y: number } | null; talks?: boolean } = {}): Being[] {
    if (voices) this.talk = null; else if (talks) this.chat(now); const out: Being[] = []; const all = [...this.minds.values()];
    all.forEach((mind, i) => {
      const { stand } = mind; let side = stand.side; let nod = stand.nod; let lean = 0; let speaks = 0; const talk = this.talk; const partner = talk && (talk.one === mind.id ? talk.two : talk.two === mind.id ? talk.one : null); const other = partner ? this.minds.get(partner) : voices && all.length > 1 ? all[(i + 1) % all.length] : undefined;
      if (other && mind.open.to === 1) {
        const dx = other.stand.x - stand.x; const way = Math.abs(dx) < 60 ? 0 : Math.sign(dx); side = way * 38 + (way ? 0 : stand.side); lean = way * 0.09; nod = other.stand.y < stand.y - 60 ? 14 : 4;
        if (voices) speaks = clamp(voices[i] ?? 0) * 0.9;
        // They take turns: each says something for a second and a bit.
        else if (talk) { const turn = Math.floor((now - talk.since) / 1500) % 2 === 0; if (turn === (talk.one === mind.id)) speaks = said(now - talk.since + mind.phase) * clamp((now - talk.since - 350) / 300); else nod += 5 * Math.sin((now - talk.since) * 0.006); }
      } else if (look && mind.open.to === 1) { side = clamp(((look.x - stand.x) / 1500) * 44, -40, 40); nod = clamp(((stand.y - stand.tall * stand.size - look.y) / 1300) * 26, -6, 26); }
      mind.side = go(mind.side, side, now, LONG.turn); mind.lean = go(mind.lean, lean, now, LONG.turn); if (Math.abs(mind.nod.to - nod) > 3 || mind.nod.to === stand.nod || nod === stand.nod) mind.nod = go(mind.nod, nod, now, LONG.turn);
      const breath = Math.sin(now / 1450 + mind.phase); const awake = at(mind.open, now); let grown = clamp((now - mind.born) / LONG.flower); let open = awake * (1 - 0.3 * speaks);
      if (mind.leaves !== null) { const gone = (now - mind.leaves) / LONG.open; open *= 1 - ease(gone); grown = 1 - clamp((gone - 0.85) / 0.8); if (grown <= 0) { this.minds.delete(mind.id); return; } }
      out.push({ x: at(mind.place.x, now), y: at(mind.place.y, now), size: at(mind.place.size, now), tall: at(mind.place.tall, now), turn: at(mind.place.turn, now) + 1.6 * breath, side: at(mind.side, now) + 1.8 * Math.sin(now / 1900 + mind.phase * 1.7) * awake, nod: at(mind.nod, now) + breath, lean: at(mind.lean, now) + 0.016 * breath, open, grown });
    });
    return out;
  }
  /** Whether somebody still comes, goes, opens or closes: then every picture counts. */
  busy(now: number): boolean { for (const mind of this.minds.values()) if (mind.leaves !== null || now - mind.born < LONG.flower + 60 || now - mind.open.since < mind.open.long || now - mind.place.x.since < mind.place.x.long) return true; return false; }
  /** Whose flower stands at a place of the paper. */
  hit(x: number, y: number, now: number): string | null { const list = [...this.minds.values()].sort((a, b) => b.stand.y - a.stand.y); for (const mind of list) { const s = at(mind.place.size, now); if (Math.hypot(x - at(mind.place.x, now), y - (at(mind.place.y, now) - at(mind.place.tall, now) * s)) < s * 0.95) return mind.id; } return null; }
}
