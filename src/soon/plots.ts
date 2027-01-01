/**
 * The lots, as places of the ground. Whoever has one has their sign lying in
 * the middle of the clearing, one cube high and as wide as there is room: a
 * cube for a wallet, the flower of four petals for a validator, the wide one
 * for a developer, as on budlum.xyz. It is made of the cubes of the floor, and
 * it is the only thing that says somebody lives there; where nobody does the
 * clearing is as plain as ever.
 *
 * A lot comes cube by cube: each flies in from where the lot was, sinks into
 * the floor as far as its upper side, and the floor lifts it to where it
 * belongs. It goes on the same way back. However often somebody changes their
 * mind meanwhile, every cube goes on from where it is.
 */
import type { Cell, Moment, Plan, Shown, Spot } from './land.ts';
import type { Role } from './lots.ts';
import { clamp, mix, noted, smooth, unit } from './math.ts';
import { CELL, PERIOD } from './plan.ts';

/** The three signs, cube for cube: the brand's cube and its two flowers, as the design file draws them, on as many cubes of the floor. */
export const SIGNS_OF: Record<Role, readonly string[]> = {
  person: ['.##########.', '############', '############', '############', '############', '############', '############', '############', '############', '############', '############', '.##########.'],
  validator: ['###..........###', '#####......#####', '######....######', '.#####....#####.', '.######..######.', '..#####..#####..', '....###..###....', '................', '................', '....###..###....', '..#####..#####..', '.######..######.', '.#####....#####.', '######....######', '#####......#####', '###..........###'],
  developer: ['........##........', '.......####.......', '...###.####.###...', '...############...', '...############...', '....##########....', '..##############..', '.#######..#######.', '.#######..#######.', '..##############..', '....##########....', '...############...', '...############...', '...###.####.###...', '.......####.......', '........##........'],
};
/** What every cube of a sign is from the middle of its lot: how many cubes to each side, and how far it is from there. */
type Piece = { c: number; r: number; d: number; dice: number };
const PIECES = Object.fromEntries(Object.entries(SIGNS_OF).map(([role, rows]) => { const [tall, wide] = [rows.length, rows[0].length]; const out: Piece[] = []; rows.forEach((row, j) => { [...row].forEach((one, i) => { if (one === '#') { const [c, r] = [i - wide / 2, j - tall / 2]; out.push({ c, r, d: Math.hypot(c + 0.5, r + 0.5) / 9.5, dice: noted(i, j, 611) }); } }); }); return [role, out]; })) as unknown as Record<Role, readonly Piece[]>;
/** How much of the light of an open cube lies on all of a filled one. */ const FILLED = 1;
/** How far a sign reaches from the middle of its lot, in cubes. */ export const REACHES = 10;
/** How long a lot takes to come, in seconds; how much of that its cubes come one after another; and how far away they are first. */ const LONG = 1.15; const AFTER = 0.52; const AWAY = 300;
/** Further than this from whoever looks the cubes of a lot do not fly: they get up where they lie. */ const SEEN = 900; /** And so far away they are there at once. */ const UNSEEN = 180 * CELL;

/** In which clearing of the painted world a lot lies. */
export type Lies = { readonly i: number; readonly j: number };
export type Plotted = Lies & { readonly address: string; readonly role: Role };

/** One lot. */
export class Plot implements Spot {
  readonly name = 'plot'; readonly c: number; readonly r: number; readonly round = REACHES; readonly i: number; readonly j: number; readonly address: string; readonly role: Role; readonly haste = 1e3; live: Int32Array | undefined;
  /** How much of it is there, from nothing to one, and how much there is to be; where it comes from and goes to. */ there = 0; goal = 1; way: readonly [x: number, z: number] = [0, 1]; /** It waits so long before it begins. */ waits = 0; private readonly pieces: readonly Piece[]; private readonly all: Int32Array; private readonly lot: Uint8Array; private near = true; /** Nothing of it flies. */ calm = false;
  constructor({ i, j, address, role }: Plotted) { this.i = i; this.j = j; this.address = address; this.role = role; this.c = i * PERIOD; this.r = j * PERIOD; this.pieces = PIECES[role]; this.all = Int32Array.from(this.pieces.flatMap((one) => [this.c + one.c, this.r + one.r])); this.lot = new Uint8Array(REACHES * REACHES * 4); for (const one of this.pieces) this.lot[(one.r + REACHES) * REACHES * 2 + one.c + REACHES] = 1; this.live = this.all; }
  private has(c: number, r: number): boolean { const [x, z] = [c - this.c + REACHES, r - this.r + REACHES]; return x >= 0 && z >= 0 && x < REACHES * 2 && z < REACHES * 2 && this.lot[z * REACHES * 2 + x] > 0; }
  /** How far one cube of it is on its way: one is where it belongs. */
  private at(piece: Piece): number { return clamp((this.there - AFTER * clamp(piece.d * 0.8 + piece.dice * 0.2)) / (1 - AFTER)); }
  lies(c: number, r: number): number | null { return this.goal > 0 && this.there >= 1 && this.has(c, r) ? 1 : null; }
  goes(_c: number, _r: number, i: number): number { return this.at(this.pieces[i]) >= 1 ? CELL : 0; }
  look(c: number, r: number, high: number, out: Cell) { if (high < 0.4 || !this.has(c, r)) return; /* As a cube of that page is filled. */ out.open = 1; out.flower = 0; out.kind = 0; out.glow = FILLED * smooth(0, 1, high / CELL); }
  /** It goes on for a moment. Says whether there is nothing more of it. */
  step({ dt }: Moment) { if (this.waits > 0) { this.waits -= dt; return; } if (this.there === this.goal) { if (this.live && this.there === 1) this.live = undefined; return; } this.live = this.all; const by = this.calm ? 1 : dt / LONG; this.there = this.goal > this.there ? Math.min(1, this.there + by) : Math.max(0, this.there - by); }
  get gone(): boolean { return this.goal === 0 && this.there === 0; }
  /** Whoever looks is so far away. */
  seen(x: number, z: number) { this.near = Math.hypot((this.c * CELL) - x, (this.r * CELL) - z) < SEEN; }
  shows(_now: Moment, into: Shown) {
    if (this.there <= 0 || this.there >= 1 || this.calm || !this.near) return; const [wx, wz] = this.way; for (const piece of this.pieces) {
      const u = this.at(piece); if (u <= 0 || u >= 1) continue; const { c, r, dice } = piece; const far = AWAY * (0.7 + 0.6 * dice); const k = 1 - (1 - u) ** 2.2; const aside = (dice - 0.5) * 90; const [x1, z1] = [(this.c + c + 0.5) * CELL, (this.r + r + 0.5) * CELL]; const [x0, z0] = [x1 + wx * far - wz * aside, z1 + wz * far + wx * aside];
      into.loose.push({ at: [mix(x0, x1, k), mix(60 + 120 * dice, -CELL / 2, u * u) + 46 * Math.sin(Math.PI * u) * (1 - u), mix(z0, z1, k)], size: CELL * smooth(0, 0.18, u), axis: unit([dice - 0.5, 0.3, 0.5 - dice * dice]), turn: (1 - k) * (2 + 3 * dice), kind: 0, open: smooth(0.1, 0.5, u), glow: 0.3, made: 0 });
    }
  }
}

/** All the lots round whoever walks. */
export class Plots {
  private all: Plot[] = []; /** Something of the ground is another one from now on: from which cube to which. */ changed: (from: readonly [number, number, number, number]) => void = () => undefined;
  readonly plan: Plan = (c0, r0, c1, r1) => this.all.filter((one) => one.c + REACHES > c0 && one.c - REACHES < c1 && one.r + REACHES > r0 && one.r - REACHES < r1);
  get many() { return this.all.length; }
  /** Who lives in a clearing. */
  at(i: number, j: number): Plot | null { return this.all.find((one) => one.i === i && one.j === j && one.goal > 0) ?? null; }
  /** Where somebody lives, in the painted world. */
  of(address: string): Plot | null { return this.all.find((one) => one.address === address && one.goal > 0) ?? null; }
  private tells(one: Plot) { this.changed([one.c - REACHES, one.r - REACHES, one.c + REACHES, one.r + REACHES]); }
  /** These are there from now on, and no others. Those that lie elsewhere than before go there; `x` and `z` are where somebody stands who sees it. */
  set(homes: readonly Plotted[], x: number, z: number, { calm = false, at = false }: { /** Nothing flies. */ calm?: boolean; /** All of it is there at once, for nobody saw how it was. */ at?: boolean } = {}) {
    const next = new Map(homes.map((one) => [`${one.i} ${one.j}`, one])); const was = new Map(this.all.filter((one) => one.goal > 0).map((one) => [one.address, one])); const waits = (one: Lies) => Math.min(0.8, Math.hypot(one.i * PERIOD * CELL - x, one.j * PERIOD * CELL - z) / 1900);
    const to = new Map(homes.map((one) => [one.address, one])); for (const one of this.all) { const had = next.get(`${one.i} ${one.j}`); if (had && had.address === one.address && had.role === one.role) { if (one.goal === 0) { one.goal = 1; one.calm = calm; one.waits = 0; } next.delete(`${one.i} ${one.j}`); continue; } if (one.goal === 0) continue; one.goal = 0; one.calm = calm; one.waits = calm ? 0 : waits(one) * 0.4; const goes = to.get(one.address); const [dx, dz] = goes ? [goes.i - one.i, goes.j - one.j] : [one.i * PERIOD * CELL - x, one.j * PERIOD * CELL - z]; const l = Math.hypot(dx, dz); one.way = l > 0.01 ? [dx / l, dz / l] : [0, 1]; if (at) one.there = 0; this.tells(one); }
    for (const home of next.values()) { const one = new Plot(home); const had = was.get(home.address); const [dx, dz] = had && (had.i !== home.i || had.j !== home.j) ? [had.i - home.i, had.j - home.j] : [home.i * PERIOD * CELL - x, home.j * PERIOD * CELL - z]; const l = Math.hypot(dx, dz); one.way = l > 0.01 ? [dx / l, dz / l] : [0, 1]; one.calm = calm; one.waits = calm || at ? 0 : waits(home); if (at) { one.there = 1; one.live = undefined; } this.all.push(one); this.tells(one); }
    if (at) this.all = this.all.filter((one) => !one.gone);
  }
  /** Those that went are gone, and what nobody sees is at once as it is to be. */
  step(x: number, z: number) { let left = false; for (const one of this.all) { one.seen(x, z); if (one.there !== one.goal && Math.hypot(one.c * CELL - x, one.r * CELL - z) > UNSEEN) { one.there = one.goal; one.live = undefined; this.tells(one); } if (one.gone) left = true; } if (!left) return; const gone = this.all.filter((one) => one.gone); this.all = this.all.filter((one) => !one.gone); gone.forEach((one) => { this.tells(one); }); }
  /** The middle of the world is so many clearings further on. */
  clear() { this.all = []; }
}
