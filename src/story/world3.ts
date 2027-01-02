/** The world as it is painted: every cube of it, who lives there, what goes from one to another, and the light that the face gives. */
import { clamp, chance } from '../soon/math.ts';
import { curve } from '../own/time.ts';
import { PIECE, SOLID } from './sheet.ts';
import { ART, LARGE, paperOf } from './art.ts';
import { face, spotOf, WALLETS, way, WOKEN, type Spot } from './face.ts';
import { gather, globe, POSE, type Globe } from './world.ts';

/** A cube that opens for a moment, as it does under the pointer. */
type Bloom = { from: number; part: number; hold: number };
type Sent = { way: number[]; to: number; from: number; pace: number; told: boolean };
const PACE = 0.046; const MOST = 3;
/** How open a petal is `u` seconds after it began, and how large. */
const lightOf = (u: number, { part, hold }: Bloom): readonly [number, number] => (u < 0 ? [0, 0.2] : u < 0.36 + hold ? [part * clamp(u / 0.12), 0.2 + 0.8 * curve('b', u / 0.36)] : [part * (1 - curve('s', (u - 0.36 - hold) / 0.6)), 1 - 0.6 * curve('io', (u - 0.5 - hold) / 0.5)]);

/** How far the light of a cube reaches over its neighbours, as it does in the drawing: the cube itself, blurred by half of one. */
const REACHES = 2.1; const blurred = (d: number) => { const f = (x: number) => { const t = 1 / (1 + 0.47047 * Math.abs(x)); return Math.sign(x) * (1 - (0.3480242 * t - 0.0958798 * t * t + 0.7478556 * t * t * t) * Math.exp(-x * x)); }; return (f((d + 0.5) / 0.7071) - f((d - 0.5) / 0.7071)) / 2; };

export class World {
  one: Globe; data: Float32Array; many: number; private readonly pose: [Float32Array, Float32Array]; /** Where the cubes of each ring begin, above and below the seam. */ private readonly starts: number[] = [];
  private readonly blooms = new Map<number, Bloom>(); private sent: Sent[] = []; private next = chance(1_453); private nextAt = 0; private blinkAt = 4; private glints = new Map<number, number>();
  /** When the two halves met last, and when they parted. */ private met = -99; private was = 0; readonly wallets: { at: number; flower: boolean }[];
  /** How much light lies where on the world, two points for each cube: round the seam, and from below to above. */ readonly glows: { wide: number; high: number; data: Uint8Array<ArrayBuffer> }; private readonly light: Float32Array; /** The flowers that lie on cubes. */ readonly pieces = new Float32Array(24 * PIECE); flowers = 0;
  constructor(columns: number, rows: number) {
    this.one = globe(columns, rows); const n = this.one.stones.length; this.many = n * 2; this.data = new Float32Array(this.many * SOLID); this.pose = [new Float32Array(n * POSE), new Float32Array(n * POSE)]; let at = 0; for (const many of this.one.rings) { this.starts.push(at); at += many; }
    const high = this.one.rings.length * 4; const wide = Math.max(...this.one.rings) * 2; this.glows = { wide, high, data: new Uint8Array(wide * high) }; this.light = new Float32Array(wide * high);
    this.wallets = WALLETS.map(([round, high, flower]) => ({ at: this.index(spotOf(this.one, round, high)), flower }));
  }
  /** Some of the cubes are open where they come from, and so they come along; on their way they close. */
  private rests: Float32Array = new Float32Array(0);
  comes(open: (half: 0 | 1, column: number, row: number) => number) { const { stones, columns } = this.one; this.rests = new Float32Array(this.many); for (const half of [0, 1] as const) stones.forEach(({ x, row }, i) => { this.rests[half * stones.length + i] = open(half, Math.round(x + columns / 2 - 0.5), row); }); }
  /** Which one a cube is among all of them. */
  index([x, y]: Spot): number { const { rings, stones } = this.one; const ring = y < 0 ? -1 - y : y; const n = rings[ring]; return (y < 0 ? stones.length : 0) + this.starts[ring] + ((((x + n / 2) % n) + n) % n); }
  private bloom(at: number, from: number, part = 1, hold = 0.06) { const had = this.blooms.get(at); if (!had || had.part <= part || had.from < from - 0.5) this.blooms.set(at, { from, part, hold }); }
  /** What was felt where the edges met goes out from there. */
  private meets(t: number) { const { rings, stones } = this.one; this.met = t; stones.forEach(({ ring, to }, i) => { const d = ring + Math.abs(to) * 2.6; const part = 0.95 * (1 - ring / (rings.length * 0.62)); if (part > 0.08) for (const at of [i, i + stones.length]) this.bloom(at, t + 0.02 + d * 0.042, part, 0.02); }); }
  /** Somebody sends somebody something: the cubes between them open one after the other. */
  private sends(t: number) {
    const { wallets, one } = this; const near = WALLETS.map(([round, high], i) => ({ i, round, high })).filter(({ round }) => Math.abs(round) < 0.19); const a = near[Math.floor(this.next() * near.length)]; const others = near.filter((b) => b !== a && Math.hypot((b.round - a.round) * 84, b.high - a.high) > 8); const b = others[Math.floor(this.next() * others.length)]; if (!a || !b) return;
    const cubes = way(one, spotOf(one, a.round, a.high), spotOf(one, b.round, b.high)).map((spot) => this.index(spot)); cubes.forEach((at, i) => this.bloom(at, t + i * PACE, 1, 0.1)); this.sent.push({ way: cubes, to: wallets[b.i].at, from: t, pace: PACE, told: false });
  }
  /**
   * `gathered` is how far the two grounds are on their way, `above` and `below` where their edges lie, and `stays` how much of the face may be there.
   * Returns whether there is anything to be seen.
   */
  step(t: number, gathered: number, above: number, below: number, stays: number, still = false): boolean {
    if (gathered <= 0) { this.was = 0; return false; } const { one, pose, data, blooms } = this; const n = one.stones.length; if (gathered >= 0.985 && this.was < 0.985) { if (still) this.met = -99; else this.meets(t); } this.was = gathered;
    gather(one, gathered, above, 1, pose[0]); gather(one, gathered, below, -1, pose[1]);
    const here = gathered >= 0.985 ? t - this.met : 0; const rim = clamp((gathered - 0.12) / 0.7) * (here ? Math.exp(-here * 2.2) : 1); const many = one.rings.length; const keeps = 1 - curve('io', clamp((gathered - 0.3) / 0.6));
    for (let half = 0; half < 2; half++) for (let i = 0; i < n; i++) { const o = (half * n + i) * SOLID; const p = i * POSE; const from = pose[half]; const { ring, place } = one.stones[i]; for (let k = 0; k < POSE; k++) data[o + k] = from[p + k]; data[o + 9] = keeps > 0 ? (this.rests[half * n + i] ?? 0) * keeps : 0; data[o + 10] = 1; data[o + 11] = 0; data[o + 12] = rim * Math.max(0, 1 - ring / 9) ** 1.6; data[o + 13] = 0; data[o + 14] = place / one.rings[ring]; data[o + 15] = 1 / one.rings[ring]; data[o + 16] = (many + (half ? -1 - ring : ring)) / (2 * many); }
    for (const [at, one_] of blooms) { const u = t - one_.from; if (u > 1.2 + one_.hold) { blooms.delete(at); continue; } const [alpha, size] = lightOf(u, one_); if (alpha < data[at * SOLID + 9]) continue; data[at * SOLID + 9] = alpha; data[at * SOLID + 10] = size; }
    const awake = here > WOKEN && stays >= 1;
    if (awake && !still) { if (t > this.nextAt) { this.nextAt = t + 1.5 + this.next() * 1.3; if (this.sent.length < MOST) this.sends(t); } if (t > this.blinkAt + 0.3) this.blinkAt = t + 2.6 + this.next() * 3.4; }
    this.sent = this.sent.filter((one_) => { const end = one_.from + one_.way.length * one_.pace; if (!one_.told && t >= end) { one_.told = true; this.glints.set(one_.to, t); } return t < end + 0.2; });
    const lives = Math.min(stays, curve('o', (here - 0.7) / 0.6)); this.wallets.forEach(({ at, flower }, i) => { const o = at * SOLID; const glint = t - (this.glints.get(at) ?? -9); const jumps = glint < 0.5 ? 0.16 * Math.sin(clamp(glint / 0.5) * Math.PI) : 0; data[o + 11] = clamp(lives * 1.9 - i * 0.06) * (1 + jumps); data[o + 13] = flower ? 1 : 0; if (glint < 0.9) data[o + 12] = 1 - glint / 0.9; });
    for (const { at, full, flower } of face(here, stays, t - this.blinkAt)) { const o = this.index(at) * SOLID; data[o + 11] = full; data[o + 13] = flower ? 1 : 0; data[o + 9] = 0; }
    this.shines(); return true;
  }
  /** Every cube somebody has gives light to those round it, and on some of them lies a flower. */
  private shines() {
    const { data, light, glows, many } = this; light.fill(0); this.flowers = 0; const { wide, high } = glows; let any = false;
    for (let i = 0; i < many; i++) {
      const o = i * SOLID; const full = Math.min(1.2, data[o + 11]); if (full < 0.02) continue; any = true; const du = data[o + 15]; const cx = (data[o + 14] + du / 2) * wide; const cy = data[o + 16] * high + 1; const each = du * wide; const a = Math.ceil(REACHES * each);
      for (let y = Math.max(0, Math.floor(cy - REACHES * 2)); y <= Math.min(high - 1, Math.ceil(cy + REACHES * 2)); y++) { const fy = blurred((y + 0.5 - cy) / 2); for (let x = Math.floor(cx) - a; x <= Math.floor(cx) + a; x++) { const v = full * fy * blurred((x + 0.5 - cx) / each); const k = y * wide + (((x % wide) + wide) % wide); light[k] = 1 - (1 - light[k]) * (1 - v); } }
      if (data[o + 13] && full > 0.5 && this.flowers < 24) { const p = this.flowers * PIECE; const k = LARGE.validator * clamp((full - 0.5) * 2); for (let j = 0; j < 3; j++) this.pieces[p + j] = data[o + j]; for (let j = 3; j < 9; j++) this.pieces[p + j] = data[o + j] * k; this.pieces.set(paperOf(ART.validator), p + 9); this.pieces[p + 13] = 1; this.flowers += 1; }
    }
    if (any || glows.data.some((v) => v)) for (let i = 0; i < light.length; i++) glows.data[i] = Math.round(light[i] * 255);
  }
  /** How much of its light the face gives. */
  lamp(t: number, stays: number): number { return this.was < 0.985 ? 0 : Math.min(stays, curve('o', (t - this.met - 0.55) / 0.7)); }
  /** Whether both halves are one, and since when. */
  since(t: number): number { return this.was >= 0.985 ? t - this.met : 0; }
}
