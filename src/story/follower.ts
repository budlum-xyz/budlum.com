/**
 * The flower that comes along. It is the one of Garden, with everything it
 * does there: it looks after the pointer, is stroked, wriggles and jumps. Here
 * it follows as well, from cube to cube, as on budlum.xyz, and never sets its
 * foot on the heart or on what is written. It is painted on a small paper of
 * its own, and that lies where it stands.
 */
import { flowerColours } from '../own/colour.ts';
import { draw, shine, type Colours, type Kind } from '../own/flower.ts';
import { grain } from '../own/grain.ts';
import { Flowers, type Pointer, type Stand } from '../own/living.ts';
import { fit } from '../own/paint.ts';
import { hops, near, nearest, wayTo, type Place } from './walk.ts';

/** The paper it is painted on, and where its foot is on it. */
const PAPER = { width: 220, height: 232, x: 110, y: 208 }; const ID = 'own';
/** What it stands on: how large a cube is and where the middle of the ground is on the page, and which cubes it may not use. */
export type Laid = readonly [x: number, y: number, width: number, height: number];
export interface Field {
  frame: { cell: number; /** How high a cube is: a hair more or less than it is wide. */ row: number; cx: number; cy: number; width: number; height: number } | null; camera: { x: number; v: number; z: number; moving: boolean }; /** It may be shown at once. */ ready: boolean;
  free(place: Place): boolean; used(place: Place): boolean; cubeAt(place: Place): boolean; middleOf(place: Place): readonly [number, number]; at(px: number, py: number): Place; seen(): { left: number; right: number; low: number; high: number };
  wave(place: Place, t: number, far?: number): void; bloom(x: number, y: number, t: number, part?: number, hold?: number, over?: boolean): void; stand(place: Place | null, t: number): void;
}
export class Follower {
  private readonly flowers = new Flowers(false); private colours: Colours | null = null; private noise: CanvasPattern | null = null; private at: Place | null = null; private todo: Place[] = []; private lands = 0; private asked = 0; private drawn = 0; private pointer: Pointer | null = null; private sees: Pointer | null = null; private kind: Kind = { n: 8, tint: 'white' }; private hidden = false;
  readonly canvas = document.createElement('canvas'); private readonly land: Field; /** Nothing may move. */ quiet = false; /** Where it stands when nobody points at anything. */ home: Place = { x: 9, y: -5 };
  /** Where its foot is on the page, and how large it is seen: for whoever has to know. */ seen: { x: number; y: number; k: number } | null = null;
  constructor(land: Field) { this.land = land; }
  dress() { this.colours = flowerColours(); this.noise = null; this.drawn = 0; }
  /** Something else has the page: it goes until that is over. */
  sleep(sleeps: boolean, t: number) { if (sleeps === this.sleeps) return; this.sleeps = sleeps; if (sleeps && !this.hidden) this.hide(t); this.asked = t + 0.5; } private sleeps = false;
  be(kind: Kind) { if (kind.n === this.kind.n && kind.tint === this.kind.tint) return; this.kind = kind; if (this.at) { this.flowers.set([], [], performance.now() / 1000, { grown: true }); this.lay(performance.now() / 1000, true); } }
  /** The cubes have another size: it stands where it stood, as large as they are now. */
  sized(t: number) { this.todo = []; this.pointer = null; this.sees = null; if (this.at && !this.hidden) this.lay(t, true); }
  /** From the page to the land's own measure, in which the flower keeps its place while the land moves. */
  private toLand(px: number, py: number): [number, number] { const { frame, camera } = this.land; if (!frame) return [0, 0]; return [(px - frame.cx) / camera.z + camera.x * frame.cell, (py - frame.cy) / camera.z + camera.v * frame.cell]; }
  private foot({ x, y }: Place): [number, number] { const { cell = 30, row = cell } = this.land.frame ?? {}; return [(x + 0.5) * cell, (-y - 0.42) * row]; }
  private stand(place: Place): Stand { const cell = this.land.frame?.cell ?? 30; const [x, y] = this.foot(place); return { x, y, s: 0.0116 * cell, stem: 195, bend: 12, rx: 8, ry: 26 }; }
  private lay(t: number, grown = false) { if (this.at) this.flowers.set([{ id: ID, kind: this.kind, here: true }], [this.stand(this.at)], t, { grown }); }
  /** The cubes it hides now, from its foot up. */
  hidesNow({ x, y }: Place): boolean { const { at } = this; return !this.hidden && at !== null && Math.abs(x - at.x) <= 1 && y >= at.y && y <= at.y + 4; }
  private readonly free = (place: Place) => this.land.free(place);
  /** Whether the whole of it is on the page there, and nothing of the page behind it. */
  private readonly room = (place: Place) => { const { frame } = this.land; if (!frame) return false; const [a, b] = this.land.middleOf(place); const u = frame.cell * this.land.camera.z; return a > u * 2 && a < frame.width - u * 2 && b > u * 5 && b < frame.height - u * 1.2 && this.bare(place); };
  /** Whether nothing of the page is behind it there. */
  private readonly bare = (place: Place) => { for (let dy = 0; dy <= 4; dy++) for (let dx = -1; dx <= 2; dx++) if (this.land.used({ x: place.x + dx, y: place.y + dy })) return false; return true; };
  /** How many wallets its leaves and its head would hide there. */
  private readonly hides = (place: Place) => { let many = 0; for (let dy = 0; dy <= 3; dy++) for (let dx = -1; dx <= 1; dx++) if (this.land.cubeAt({ x: place.x + dx, y: place.y + dy })) many += 1; return many; };
  /** The nearest place for it: where it hides nobody, or else where it only stands on nobody. */
  private spot(to: Place, far: number): Place | null { const fits = (place: Place) => this.free(place) && this.room(place); return nearest(to, (place) => fits(place) && this.hides(place) === 0, Math.min(far, 14)) ?? nearest(to, fits, far); }
  move(px: number, py: number, t: number) { const had = this.pointer; const dt = had ? Math.max(0.008, t - had.at) : 1; const [x, y] = this.toLand(px, py); const speed = had ? Math.hypot(x - had.x, y - had.y) / dt : 0; this.sees = { x: px, y: py, speed: 0, at: t }; this.pointer = { x, y, speed: had ? had.speed * 0.6 + speed * 0.4 : 0, at: t }; }
  /** Where it stands when nobody points at anything: at home where the land begins, and elsewhere a little to the left of what one looks at. */
  private here(): Place { const { x, v } = this.land.camera; return Math.hypot(x, v) < 12 ? this.home : { x: Math.round(x) - 7, y: -Math.round(v) - 4 }; }
  /** It stays where it is until then. */
  waits(t: number) { this.asked = Math.max(this.asked, t); }
  /** There is no place for it. It looks again when the page or the land is another one, or after a while. */
  private loses(t: number) { if (!this.hidden) this.hide(t); const { x, v, z } = this.land.camera; this.lost = { x, v, z }; this.asked = t + 4; }
  /** The page needs other cubes than before. */
  looks(t: number) { if (!this.lost) return; this.lost = null; this.asked = t + 0.25; } private lost: { x: number; v: number; z: number } | null = null;
  /** Whether its head or its leaves are there. A finger is broader than a pointer. */
  over(px: number, py: number, t: number, finger = false): boolean { if (this.quiet || this.hidden || !this.flowers.size) return false; const [x, y] = this.toLand(px, py); const far = finger ? 14 : 0; return [[0, 0], [far, 0], [-far, 0], [0, far], [0, -far]].some(([a, b]) => this.flowers.hit(x + a, y + b, t) !== null); }
  /** Somebody pressed there: it hops and laughs. */
  press(t: number, now = false) { const rig = this.flowers.find(ID); if (rig && (now || rig.until < t)) { const land = rig.hop(t, 0, 0, { high: 40 }); rig.laugh(land + 0.4); this.lands = land + 1.2; } }
  /** A hand lies on it. It leans into it, closes its petals a little, and the ground round it feels it; when it has been stroked for a while it laughs. */
  private hand: { x: number; y: number; far: number; next: number; since: number } | null = null;
  stroke(px: number, py: number, t: number) {
    const [x, y] = this.toLand(px, py); this.sees = { x: px, y: py, speed: 0, at: t }; const rig = this.flowers.find(ID); if (!rig) return; const { hand } = this; if (!hand) { this.hand = { x, y, far: 0, next: t, since: t }; this.todo = []; this.pointer = { x, y, speed: 0, at: t }; rig.open(t, 0.66, { st: 0.006, d: 0.3, e: 's' }); return; }
    const [dx, dy] = [x - hand.x, y - hand.y]; const far = Math.hypot(dx, dy); hand.x = x; hand.y = y; hand.far += far; /** It is stroked, however fast the hand goes. */ this.pointer = { x, y, speed: 40, at: t }; if (far < 0.6 || t < hand.next || rig.until > t + 0.5) return; hand.next = t + 0.2; const side = Math.max(-1, Math.min(1, dx / 7)); rig.lean(t, 0.2, side * 8, 's').lean(t + 0.24, 0.36, 0, 's'); rig.leaf(t, 0.18, 9 * side + 5, 9 * side - 5, 's').leaf(t + 0.2, 0.34, 0, 0, 's'); rig.press(t, 0.14, 1.03, 0.965, 's').press(t + 0.15, 0.24, 1, 1, 's'); if (hand.far > 46 && this.at) { hand.far = 0; this.land.wave(this.at, t, 2.3); }
  }
  /** The hand is gone. */
  lets(t: number, /** It was only a touch. */ short = false) { const { hand } = this; if (!hand) return; this.hand = null; const rig = this.flowers.find(ID); if (!rig) return; rig.open(t, 1, { st: 0.014, d: 0.42 }); if (short) { this.press(t, true); return; } if (t - hand.since > 0.5) rig.laugh(t + 0.1); this.lands = t + 1; }
  get held() { return this.hand !== null; }
  /** Where it goes next, when it has nothing else to do. */
  private think(t: number) {
    const { land } = this; if (this.sleeps || this.hand) return; const { lost } = this; if (lost && (lost.x !== land.camera.x || lost.v !== land.camera.v || lost.z !== land.camera.z)) this.looks(t); if (land.camera.moving) { this.asked = t + 0.35; return; } if (t < this.asked) return; this.lost = null; this.asked = t + 0.25; const box = land.seen(); const at = this.at;
    const wants = this.sees && t - this.sees.at < 9 ? land.at(this.sees.x, this.sees.y) : null;
    if (!at || at.x < box.left - 1 || at.x > box.right + 1 || at.y < box.low - 1 || at.y > box.high + 5) {
      // The land went on without it: it comes in from the side it was left on.
      const to = this.spot(wants ?? this.here(), 30); if (!to) { this.loses(t); return; } const edge = at ? { x: Math.max(box.left - 2, Math.min(box.right + 2, at.x)), y: Math.max(box.low - 3, Math.min(box.high + 3, at.y)) } : null;
      if (!edge || !this.flowers.size) { this.at = to; this.hidden = false; this.lay(t); this.land.stand(to, t + 0.5); this.lands = t + 1.2; return; }
      const from = nearest(edge, this.free, 6); if (!from) return; this.at = from; this.lay(t, true); this.go(to, t); return;
    }
    if (!this.todo.length && (!this.free(at) || !this.room(at))) { const to = this.spot(at, 30); if (!to) this.loses(t); else if (this.hidden) this.at = to; else this.go(to, t, true); return; }
    if (this.hidden) { this.hidden = false; this.lay(t); this.land.stand(at, t + 0.4); this.lands = t + 1.2; return; }
    if (!wants || !this.sees) return; const far = Math.hypot(wants.x - at.x, wants.y - at.y); const rests = t - this.sees.at > 0.28; if (far < 6.5 || (!rests && far < 15)) return; const to = near(wants, at, this.free, this.room, this.hides); if (to && Math.hypot(to.x - at.x, to.y - at.y) > 2) this.go(to, t);
  }
  /** On its way it goes round whoever stands there, and round whatever is open on the page. Where there is no way it stays, unless it has to leave. */
  private go(to: Place, t: number, over = false) {
    const { at } = this; if (!at) return; const known = new Map<number, boolean>(); /** Whoever is on the page stays on it. */ const fits = this.room(at) ? this.room : this.bare; const open = (place: Place) => { const key = place.x * 100_003 + place.y; let had = known.get(key); if (had === undefined) { had = this.free(place) && fits(place); known.set(key, had); } return had; };
    const way = wayTo(at, to, open); this.todo = way ? hops(at, way, open) : over ? [to] : []; if (!way && !over) { this.asked = t + 1.4; return; } this.lands = Math.min(this.lands, t);
  }
  /** Nothing may move: it is simply there, and somewhere else as soon as the page needs its place or the land lies elsewhere. Whether it still waits until the hands are gone. */
  private rests(t: number): boolean {
    const { land, at, moved } = this; if (this.sleeps || !land.ready) return false; const { x, v, z } = land.camera; if (moved.x !== x || moved.v !== v || moved.z !== z) { this.moved = { x, v, z, t: at ? t : -9 }; this.lost = null; }
    const stands = at !== null && this.free(at) && this.bare(at); if (stands && !this.hidden && this.room(at)) return false; if (this.lost) return false; if ((stands || this.hidden) && t - this.moved.t < 0.3) return true;
    const box = land.seen(); const to = this.spot(at && at.x > box.left && at.x < box.right && at.y > box.low && at.y < box.high ? at : this.here(), 24); if (!to) { this.loses(t); return false; } this.at = to; this.hidden = false; this.lay(t, true); land.stand(to, -9); return false;
  } private moved = { x: NaN, v: NaN, z: NaN, t: -9 };
  private hide(t: number) { this.hidden = true; this.todo = []; this.land.stand(null, t); if (this.flowers.size) this.flowers.set([], [], t, { grown: this.quiet, hurry: 0.55 }); }
  /** What it does between the last picture and this one. Whether every picture counts. */
  step(t: number): boolean {
    let waits = false; if (this.quiet) waits = this.rests(t); else this.think(t);
    const rig = this.flowers.find(ID); if (rig && this.todo.length && t >= this.lands && rig.until < t + 0.24) {
      const next = this.todo.shift(); if (next && this.at) { if (!this.free(next) || (this.todo.length && !this.bare(next))) this.todo = []; else { const [x, y] = this.foot(next); const [dx, dy] = [x - rig.x.end, y - rig.y.end]; const cell = this.land.frame?.cell ?? 30; this.land.stand(null, t + 0.1); const land = rig.hop(t, dx, dy, { high: Math.min(cell * 1.7, cell * 0.5 + Math.hypot(dx, dy) * 0.24) }); this.at = next; this.lands = land + 0.05; this.land.bloom(next.x, next.y, land - 0.02, 1, 0.1, true); if (!this.todo.length) { rig.look(land + 0.2, 0.4, 8, 26); const stands = next; window.setTimeout(() => { if (this.at === stands && !this.hidden) this.land.stand(stands, performance.now() / 1000); }, Math.max(0, (land - t) * 1000)); } } }
    }
    const { pointer } = this; this.flowers.step(t, { pointer: this.quiet || !pointer || this.todo.length ? null : pointer, plays: t > this.lands + 0.4 }); return waits || this.flowers.busy(t) || this.todo.length > 0 || t < this.lands;
  }
  private pose: { x: number; y: number; lift: number } | null = null;
  /** The land is about to rest: it breathes less and less, so that it does not jump when there is only a picture now and then. */ calms = false; private breath = 1;
  /** It is painted on its small paper. A picture that shows only its breath can wait. Whether there is another one now. */
  paint(t: number, busy: boolean): boolean {
    const { canvas, colours, land } = this; if (!land.frame || !colours) return false; if (!busy && t - this.drawn < 0.032) return false; const wants = this.calms ? 0 : 1; this.breath += (wants - this.breath) * (1 - Math.exp(-Math.min(0.1, t - this.drawn) / 0.7)); if (Math.abs(wants - this.breath) < 0.004) this.breath = wants; const [one] = this.flowers.poses(t, this.quiet, this.breath); const had = this.pose !== null; if (!one) { this.pose = null; this.seen = null; return had; }
    this.drawn = t; const brush = fit(canvas, PAPER.width, PAPER.height, 2); if (!brush) return false; this.pose = { x: one.x, y: one.y, lift: one.pose.lift * one.s }; this.noise ??= grain(brush); brush.clearRect(0, 0, PAPER.width, PAPER.height); brush.translate(PAPER.x, PAPER.y); shine(brush, one.pose, one.s, colours.shine); draw(brush, one.pose, one.s, colours, this.noise); return true;
  }
  /** Where the paper lies on the land, as large as the land is seen. */
  box(): Laid | null { const { pose, land } = this; const { frame, camera } = land; if (!pose || !frame) return null; const z = camera.z; const x = (pose.x - camera.x * frame.cell) * z + frame.cx; const y = (pose.y - pose.lift - camera.v * frame.cell) * z + frame.cy; this.seen = { x, y, k: z }; return [x - PAPER.x * z, y - PAPER.y * z, PAPER.width * z, PAPER.height * z]; }
}
