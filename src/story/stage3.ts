/**
 * Everything of the first page that has a volume, and the ground it stands on,
 * painted by the graphics card for the place one has scrolled to. It comes
 * after the page: until then, and wherever there is no such card, the page is
 * the drawings as they are.
 */
import { curve } from '../own/time.ts';
import type { Cells } from '../own/cells.ts';
import { Cubes, type Hole } from '../own/ground.ts';
import { clamp, ease, mix } from '../soon/math.ts';
import { program, show, whole, WHOLE, type GL, type Program } from '../soon/gl.ts';
import { FLAT, GROUND, Sheet } from './sheet.ts';
import { shadesOf, type Shades } from './shades.ts';
import { grounds, LONG, piece, TIMES, upperRows, type Where } from './times.ts';
import { World } from './world3.ts';
import { art } from './art.ts';
import { tonesOf, type Place } from './above3.ts';
import type { Three, Tones } from './stones3.ts';

export type Holes = (size: Cells) => readonly Hole[];
export type Wants = { /** What the page writes on the ground, in rows of the upper one and of the lower one. */ upper: Holes; lower: Holes; /** What stands still on the screen while the grounds move. */ standing: Holes; /** Those of them over which nothing may lie, whatever else is on the screen. */ clear: Holes };
/** What the rest of the page needs to know about a picture. */
export type Shown = { s: number; t: number; size: Cells; where: Where; /** How long the world has been there, and how much of it may be seen. */ world: { since: number; stays: number; /** Half of it as it is seen, in cubes. */ across: number } };
/** Something that is painted here. */
export type Act = { /** Before the world is painted: it may hide this. */ behind?: boolean; /** It puts its new colours on by itself, whenever this says that it is there. */ wears?: (shown: Shown) => boolean; /** Before anything of a picture is painted. */ before?: (shown: Shown) => void; paint: (shown: Shown, stage: Stage3) => void };
/** A change of colours: when it began and where, and what the stones wore until then. `pace` is how long its front needs for one point of the page, in seconds. */
export type Turn = { from: number; x: number; y: number; pace: number; tones: Tones };

const SEED = { wide: 7, phone: 21 } as const; /** How far the eye is from the page, in heights of it. */ export const EYE = 3.4; /** So long one place needs for its new colours, and the front to get to the other end of the page. */ export const GOES = 0.36; const CROSSES = 0.62; /** When nobody has touched the page for so many seconds it breathes in fewer pictures, and then it rests until somebody does. */ const RESTS = [20, 90] as const;
/** The light behind the small land, from its middle out: as it is in his picture on black, and as the coloured page has it. */
const SUN = { dark: { way: [0.86, 0.848, 0.812, 0.72, 0.573, 0.425, 0.312, 0.224, 0.159, 0.101, 0.056, 0.024, 0.008, 0], shape: [2048.7, 991.8, 1013, 1024], tall: 0.143 }, colored: { way: Array.from({ length: 14 }, (_, i) => { const r = i / 13; return r < 0.36 ? 1 - (0.564 * r) / 0.36 : 0.436 * (1 - (r - 0.36) / 0.64); }), shape: [2049, 989, 1100, 820], tall: 0 } } as const;
const BACK = `${GROUND} in vec2 at; out vec4 colour; void main() { vec2 p = vec2(at.x + 1., 1. - at.y) * .5 * uWide; colour = vec4(ground(p), 1.); }`;
/** The page in the colours it had. It goes cube by cube, from the place on which one pressed. */
const VEIL = `in vec2 at; out vec4 colour; uniform sampler2D uSeen; uniform vec2 uPage; uniform vec4 uFrom; uniform vec2 uCell;
void main() { vec2 p = vec2(at.x + 1., 1. - at.y) * .5 * uPage; vec2 c = (floor(p / uCell) + .5) * uCell; float u = clamp((uFrom.z - length(c - uFrom.xy) * uFrom.w) / ${GOES.toFixed(2)}, 0., 1.); float a = .5 + .5 * cos(3.14159 * u); if (a < .004) discard; colour = vec4(texture(uSeen, at * .5 + .5).rgb * a, a); }`;

export class Stage3 {
  private readonly canvas: HTMLCanvasElement; private readonly gl: GL; private readonly host: HTMLElement; private readonly sheet: Sheet; private readonly back: Program; private readonly tell: (shown: Shown) => void; /** How many cubes the screen has, and how large they are. */ private readonly measure: () => Cells; readonly still: boolean;
  private size_: Cells; private fine = 1; private frame = 0; private last = 0; private before = 0; private gone = false; private s = 0; private aim = 0; private shown: Shown | null = null;
  private readonly upper = new Cubes(SEED.wide); /** The ground on which the page ends. */ readonly lower = new Cubes(SEED.wide + 4); /** Cubes of it that are something else just now, and those of them that have left their place. */ private lifted = new Set<number>(); left = new Set<number>(); private flat = new Float32Array(0); private wants: Wants; private key = ''; /** How many rows the page goes down for the hands. */ private first = 12;
  private world: World; private glows: { sheet: WebGLTexture; world: World } | null = null; private small: WebGLTexture; private pointer = { x: 0, y: 0, in: false }; private look = { x: 0, y: 0 }; /** How much light is in the middle of the empty screen. */ private warm = 0;
  private shades: Shades; private ground = 'dark'; tones!: Tones; /** The colours are changing. */ turn: Turn | null = null; private veil: Program; private seen: WebGLTexture | null = null; /** Where the picture of the first page lies. */ private place: Place = { left: 0, top: 0, unit: 1 }; /** How much stronger than always the light behind the small land is. */ shines = 0; /** When it began to come up in the page, if it is still on its way: here it goes on from there. */ dawns: number | null = null;
  /** Everything else that is painted here, in its order. */ readonly acts: Act[] = [];

  constructor(canvas: HTMLCanvasElement, host: HTMLElement, measure: () => Cells, wants: Wants, tell: (shown: Shown) => void, still = false) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance' }); if (!gl) throw new Error('No card.');
    this.canvas = canvas; this.gl = gl; this.host = host; this.measure = measure; this.wants = wants; this.tell = tell; this.still = still; this.sheet = new Sheet(gl); this.back = program(gl, WHOLE, BACK); this.veil = program(gl, WHOLE, VEIL);
    this.shades = shadesOf(host); this.paints(); this.small = art(gl, null, host); this.size_ = measure(); this.world = new World(this.size_.columns, this.size_.rows); this.sized();
  }
  async ready() { await whole(this.gl); }
  get size(): Cells { return this.size_; } get wide(): readonly [number, number] { return [this.canvas.width, this.canvas.height]; } get point() { return this.fine; } get card(): GL { return this.gl; } get colours(): Shades { return this.shades; } get petals(): WebGLTexture { return this.sheet.petals; } get paper(): WebGLTexture { return this.small; } get dark() { return this.ground === 'dark'; } get light() { return this.ground === 'light'; }
  /** Half of the world as it is seen on the page, in cubes. */
  get across(): number { const { radius, near } = this.world.one; const eye = EYE * this.size_.rows; const far = eye + radius - near; return (eye * radius) / Math.sqrt(far * far - radius * radius); }

  // The page.
  sized() {
    const seen = this.measure(); const had = this.size_; const fine = Math.min(2, window.devicePixelRatio || 1); const other = seen.columns !== had.columns || seen.rows !== had.rows; if (!other && seen.width === had.width && seen.height === had.height && seen.row === had.row && fine === this.fine && this.flat.length) return; this.size_ = seen; this.fine = fine; this.turn = null;
    this.canvas.width = Math.round(seen.width * fine); this.canvas.height = Math.round(seen.height * fine); const seed = seen.phone ? SEED.phone : SEED.wide; this.upper.size(seen.columns, upperRows(seen.rows, this.first), seed); this.lower.size(seen.columns, seen.rows, seed + 4); this.flat = new Float32Array((seen.rows + 3) * 2 * seen.columns * FLAT);
    if (other || !this.world) this.world = new World(seen.columns, seen.rows); const { upper, lower } = this; this.world.comes((half, column, row) => (half ? lower.open(row * seen.columns + column) : upper.open((upper.rows - 1 - row) * seen.columns + column))); this.key = ''; this.go();
  }
  /** Where the picture of the first page lies, and how far the page goes down for it. */
  puts(place: Place, first: number) { this.place = place; if (first !== this.first) { this.first = first; this.size_ = { ...this.size_, width: 0 }; this.sized(); } this.go(); }
  asks(wants: Wants) { this.wants = wants; this.key = ''; this.go(); }
  to(s: number, now = false) { this.aim = clamp(s, 0, LONG); if (now || this.still) this.s = this.aim; this.go(); }
  /** Somebody is there. */
  go() { this.touched = performance.now() / 1000; this.next(); } private touched = 0; private naps = 0;
  private next() { if (this.naps) { window.clearTimeout(this.naps); this.naps = 0; } if (!this.frame && !this.gone) this.frame = requestAnimationFrame(this.draw); }
  stop() { this.gone = true; window.clearTimeout(this.naps); cancelAnimationFrame(this.frame); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }

  // The colours.
  private paints() { this.ground = document.documentElement.dataset.ground ?? 'dark'; const { shades } = this; const of = (one: Float32Array): Three => [one[0], one[1], one[2]]; this.tones = tonesOf(this.ground, [shades.grain, shades.stone1, shades.stone2, shades.stone3, shades.stone4, shades.stone5, shades.stone6].map(of)); }
  /** The page has other colours now. They come from the place on which one pressed, if there is one: what the page looked like until then is kept, and goes from there. */
  dress(from: { x: number; y: number } | null = null) {
    const { size_: { width, height } } = this; if (from && !this.still && this.shown) { this.keeps(this.shown); this.turn = { from: performance.now() / 1000, ...from, pace: CROSSES / Math.hypot(Math.max(from.x, width - from.x), Math.max(from.y, height - from.y)), tones: this.tones }; } else this.turn = null;
    this.shades = shadesOf(this.host); this.paints(); this.small = art(this.gl, this.small, this.host); this.go();
  }
  /** What is seen now, but for what changes its colours by itself. */
  private keeps(shown: Shown) { const { gl, canvas } = this; this.paint(shown, true); this.seen ??= gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.seen); gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGB, 0, 0, canvas.width, canvas.height, 0); for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value); }
  private goes(t: number) { const { gl, veil, turn, seen, size_: { width, height, cell, row } } = this; if (!turn || !seen) return; veil.use(); show(gl, 0, seen, veil.at('uSeen')); gl.uniform2f(veil.at('uPage'), width, height); gl.uniform2f(veil.at('uCell'), cell, row); gl.uniform4f(veil.at('uFrom'), turn.x, turn.y, t - turn.from, turn.pace); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  // Hands.
  /** The mouse, or a finger: the cube under it opens, and the world looks that way. */
  points(x: number, y: number, inside: boolean) { this.pointer = { x, y, in: inside }; const t = performance.now() / 1000; const [c, r, cubes] = this.under(x, y); if (inside && cubes) cubes.touch(c, r, t); else { this.upper.leave(t); this.lower.leave(t); } this.go(); }
  pressed(x: number, y: number, far?: number) { const t = performance.now() / 1000; const [c, r, cubes] = this.under(x, y); cubes?.wave(c, r, t, far); this.go(); }
  /** One of the rings in which the ground breathes under a hand that stays. */
  ring(x: number, y: number, n: number) { const t = performance.now() / 1000; const [c, r, cubes] = this.under(x, y); cubes?.ring(c, r, t, (n % 4) + 0.6, 0.86 - (n % 4) * 0.16); if (n % 4 === 0) cubes?.bloom(Math.floor(c), Math.floor(r), t, 1, 0.1, true); this.go(); }
  /** Something heavy went by there: the cubes feel it. */
  feels(x: number, y: number, far: number, part: number) { const t = performance.now() / 1000; const [c, r, cubes] = this.under(x, y); cubes?.wave(c, r, t, far, part); }
  /** Which cube of which ground lies there. */
  private under(x: number, y: number): readonly [number, number, Cubes | null] { const { size_: { cell, row, rows, columns } } = this; const where = grounds(this.s, rows, this.first); const c = x / cell; const r = y / row; if (c < 0 || c >= columns) return [c, r, null]; if (r < rows / 2 - where.above) return [c, r + where.upper, this.upper]; if (r >= rows / 2 - where.below) return [c, r - (rows / 2 - where.below), this.lower]; return [c, r, null]; }
  /** These cubes of the lower ground are the heart now; none of them, and all are back. */
  lifts(all: readonly number[]) { this.lifted = new Set(all); this.left.clear(); }
  /** Whether a cube of the lower ground lies there. */
  lies(column: number, row: number) { const { lower } = this; if (column < 0 || row < 0 || column >= lower.columns || row >= lower.rows) return false; const i = row * lower.columns + column; return !this.lifted.has(i) && lower.there(i, performance.now() / 1000); }

  // Every picture.
  /** The lights of the ground are where the design has them, and the one behind the land goes up with it. */
  private lights(where: Where) { const { gl, shades, place, size_: { width, height, row } } = this; const sun = this.ground === 'dark' ? SUN.dark : SUN.colored; const grows = 1 + this.shines * 0.12; const dawn = this.dawns === null ? 1 : mix(0.15, 1, curve('s', clamp((performance.now() / 1000 - this.dawns) / 3.6))); if (dawn >= 1) this.dawns = null; const strong = shades.sun[3] * dawn * (1 + this.shines * 0.14) * (1 - 0.8 * curve('io', clamp((where.upper - this.first) / 7))); return (one: Program) => {
    gl.uniform3fv(one.at('uGround'), shades.ground.subarray(0, 3)); gl.uniform4fv(one.at('uGlow[0]'), new Float32Array([...shades.glow1, ...shades.glow2, ...shades.glow3, ...shades.glow4])); gl.uniform4f(one.at('uSun'), shades.sun[0], shades.sun[1], shades.sun[2], strong); gl.uniform4f(one.at('uSunShape'), place.left + sun.shape[0] * place.unit, place.top + sun.shape[1] * place.unit - where.upper * row, sun.shape[2] * place.unit * grows, sun.shape[3] * place.unit * grows); gl.uniform1f(one.at('uSunTall'), sun.tall); gl.uniform1fv(one.at('uSunWay[0]'), sun.way);
    if (one === this.back) { gl.uniform4f(one.at('uHeart'), shades.heart[0], shades.heart[1], shades.heart[2], shades.heart[3] * this.warm); const r = this.across * this.size_.cell; gl.uniform4f(one.at('uHeartShape'), width / 2, height / 2, r * mix(2.3, 1.42, where.gathered), r * mix(0.9, 1.42, where.gathered)); /* The light is behind the ground: what lies there already hides it, as the cubes do that are still on their way. */ gl.uniform1f(one.at('uHeartFoot'), (Math.round((this.size_.rows / 2 - where.below) * row * this.fine) + Math.round((this.world.one.rows - 1) * row * this.fine)) / this.fine); } else gl.uniform4f(one.at('uHeart'), 0, 0, 0, 0); gl.uniform2f(one.at(one === this.back ? 'uWide' : 'uPage'), width, height);
  }; }
  /** The cubes of one ground that are on the screen, as the card reads them. */
  private lay(cubes: Cubes, top: number, t: number, bottomless = false): number {
    const { size_: { cell, row, rows, columns }, fine, flat, left } = this; const lifted = cubes === this.lower && this.lifted.size ? this.lifted : null; /** One that is the heart now still keeps the line to its neighbours until it goes. */ const ends = (i: number) => !cubes.there(i, t) || (lifted !== null && left.has(i)); let n = 0; const x = (c: number) => Math.round(c * cell * fine); const y = (r: number) => Math.round(r * row * fine); const first = Math.max(0, Math.floor(-top)); const last = Math.min(cubes.rows - 1, Math.ceil(rows - top));
    for (let r = first; r <= last; r++) for (let c = 0; c < columns; c++) {
      const i = r * columns + c; if (!cubes.there(i, t) || lifted?.has(i)) continue; const lit = cubes.light(i, t); const o = n * FLAT; flat[o] = x(c); flat[o + 1] = y(r); flat[o + 2] = x(c + 1); flat[o + 3] = y(r + 1); flat[o + 4] = cubes.open(i, t); flat[o + 5] = lit?.alpha ?? 0; flat[o + 6] = lit?.size ?? 1; flat[o + 7] = (c === columns - 1 || ends(i + 1) ? 1 : 0) + ((r === cubes.rows - 1 && !bottomless) || (r < cubes.rows - 1 && ends(i + columns)) ? 2 : 0); n += 1;
    }
    return n;
  }
  /** While the first rows of the lower ground are the world only the others lie there, and the few of the last one that no ring needs. These have nobody beside them. */
  private stays(n: number, where: Where): number {
    const { flat, fine, size_: { cell, row }, world: { one } } = this; if (where.gathered <= 0) return n; const few = new Set(one.stays); let m = 0;
    for (let i = 0; i < n; i++) { const r = Math.round(flat[i * FLAT + 1] / row / fine); if (r < one.rows - 1) continue; const last = r < one.rows; if (last && !few.has(Math.round(flat[i * FLAT] / cell / fine))) continue; flat.copyWithin(m * FLAT, i * FLAT, (i + 1) * FLAT); if (last) flat[m * FLAT + 7] = 1; m += 1; }
    return m;
  }
  /** Where the first row stands, and the menu under it, one sees the ground and nothing else: what lies there goes cube by cube, as the cubes do. */
  private clears(lights: (one: Program) => void, t: number, where: Where) {
    const { gl, canvas, back, upper, fine, size_ } = this; const all = this.wants.clear(size_); if (!all.length) return; const { cell, row, columns } = size_; back.use(); lights(back); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.enable(gl.SCISSOR_TEST); const X = (c: number) => Math.round(c * cell * fine); const Y = (r: number) => Math.round((r - where.upper) * row * fine); const thin = Math.max(1, Math.round(fine / 2));
    for (const [c, r, w, h] of all) { const top = Math.floor(r + where.upper + 0.05); const low = Math.ceil(r + h + where.upper - 0.05); for (let x = Math.max(0, c); x < Math.min(columns, c + w); x += 1) { let from = -1; for (let y = top; y <= low; y += 1) { const gone = y < low && !upper.there(y * columns + x, t); if (gone && from < 0) from = y; if (!gone && from >= 0) { const [a, b, d, e] = [X(x) + (x === c ? thin : 0), Y(from) + thin, X(x + 1) - (x === c + w - 1 ? thin : 0), Y(y) - thin]; gl.scissor(a, canvas.height - e, d - a, e - b); gl.drawArrays(gl.TRIANGLES, 0, 3); from = -1; } } } }
    gl.disable(gl.SCISSOR_TEST);
  }
  private holes(t: number, where: Where) {
    const { size_, wants } = this; const by = where.upper; const on = (moved: number) => ([c, r, w, h]: Hole): Hole => { const a = Math.floor(r + moved + 0.05); return [c, a, w, Math.ceil(r + h + moved - 0.05) - a]; }; const standing = wants.standing(size_); const low = size_.rows / 2 - where.below;
    const up = [...wants.upper(size_), ...standing.map(on(by))]; const down = [...wants.lower(size_), ...standing.map(on(-low))]; const key = JSON.stringify([up, down]); if (key === this.key) return; const first = !this.key; this.key = key; this.upper.holes(up, t, first || this.still); this.lower.holes(down, t, first || this.still);
  }
  private readonly draw = (now: number) => {
    this.frame = 0; if (this.gone) return; const { size_, fine, world } = this; const t = now / 1000; const dt = Math.min(0.1, t - this.last || 0.016); this.last = t; const gap = this.aim - this.s; this.s = this.still || Math.abs(gap) < 0.0004 ? this.aim : this.s + gap * ease(Math.abs(gap) > 0.8 ? 14 : 9, dt); const { s } = this; const { rows, row, width, height } = size_;
    const where = grounds(s, rows, this.first); const met = world.since(t); this.warm = where.gathered <= 0 ? 0 : met > 0 ? mix(1, 0.4, curve('o', met / 1.1)) + 0.34 * Math.max(0, 1 - met / 0.5) * Math.min(1, met * 20) : curve('s', clamp(where.gathered / 0.9)); if (s === this.aim) where.upper = Math.round(where.upper * row * fine) / row / fine;
    this.holes(t, where); this.upper.step(t, this.before); this.lower.step(t, this.before); this.upper.dirty.clear(); this.lower.dirty.clear(); this.before = t; if (this.turn && t - this.turn.from > CROSSES + GOES + 0.4) this.turn = null;
    const aimX = this.pointer.in ? clamp((this.pointer.x / width) * 2 - 1, -1, 1) : 0; const aimY = this.pointer.in ? clamp((this.pointer.y / height) * 2 - 1, -1, 1) : 0; this.look.x += (aimX - this.look.x) * ease(3.2, dt); this.look.y += (aimY - this.look.y) * ease(3.2, dt);
    const stays = Math.min(1, piece(s, TIMES.world[0] - 0.02, TIMES.world[0] + 0.02)) * (1 - piece(s, TIMES.opens[0] - 0.12, TIMES.opens[0] + 0.01)); const shown: Shown = { s, t, size: size_, where, world: { since: world.since(t), stays, across: this.across } }; this.shown = shown;
    for (const act of this.acts) act.before?.(shown); this.paint(shown); this.tell(shown); const idle = performance.now() / 1000 - this.touched; if (this.still ? s !== this.aim : idle < RESTS[0]) this.next(); else if (!this.still && idle < RESTS[1]) this.naps = window.setTimeout(() => { this.naps = 0; this.next(); }, 30);
  };
  /** One picture. `bare` leaves out whatever puts its colours on by itself. */
  private paint(shown: Shown, bare = false) {
    const { gl, canvas, shades, size_, fine, sheet, world } = this; const { t, where } = shown; const { rows, columns, row, width, height, phone } = size_; const { stays } = shown.world; let veiled = bare; const veils = () => { if (!veiled) this.goes(t); veiled = true; };
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const lights = this.lights(where); this.back.use(); lights(this.back); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixels = [canvas.width, canvas.height] as const; const low = (rows / 2 - where.below) * row; const upTop = -where.upper * row;
    if (where.above < rows / 2) sheet.ground(shades, this.flat, this.lay(this.upper, -where.upper, t), pixels, Math.round(upTop * fine), fine);
    if (low < height) sheet.ground(shades, this.flat, this.stays(this.lay(this.lower, low / row, t, true), where), pixels, Math.round(low * fine), fine);
    const acts = (behind: boolean) => { for (const act of this.acts) { if (Boolean(act.behind) !== behind) continue; if (act.wears?.(shown)) { if (bare) continue; veils(); } act.paint(shown, this); } }; acts(true); if (shown.s < TIMES.empties[1]) this.clears(lights, t, where);
    if (world.step(t, where.gathered, where.above, where.below, stays, this.still)) {
      const since = world.since(t); const free = clamp(since / 0.9) * stays; const sways = this.still ? 0 : free; const yaw = (this.look.x * 0.4 + Math.sin(t * 0.42) * 0.07 * sways) * free; const pitch = (this.look.y * 0.24 + Math.sin(t * 0.31 + 1) * 0.03 * sways) * free; const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
      // Columns of: first round the upright axis, then nodding.
      const turn = new Float32Array([cy, sp * sy, -cp * sy, 0, cp, sp, sy, -sp * cy, cp * cy]); const lamp = world.lamp(t, stays); const k = phone ? 0.7 : 1;
      if (this.glows?.world !== world) { if (this.glows) gl.deleteTexture(this.glows.sheet); const made = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, made); for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value); this.glows = { sheet: made, world }; }
      gl.bindTexture(gl.TEXTURE_2D, this.glows.sheet); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, world.glows.wide, world.glows.high, 0, gl.RED, gl.UNSIGNED_BYTE, world.glows.data); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      const sees = { wide: [columns, rows] as const, turn, middle: [0, 0, world.one.near - world.one.radius] as const, eye: EYE * rows };
      sheet.way(shades, world.data, world.many, { ...sees, page: [width, height], fine, large: 1, far: where.gathered, glows: this.glows.sheet, ring: 1 / (2 * world.one.rings.length), lamp: [15 * k, 11.7 * k, 0, lamp], back: lights }); sheet.lay(world.pieces, world.flowers, this.small, { ...sees, over: 0.06 });
    }
    acts(false); if (this.turn) veils();
  }
}
