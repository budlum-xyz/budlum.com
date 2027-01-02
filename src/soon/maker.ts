/**
 * Somebody makes a character of their own. Nothing else opens for it: whoever
 * they walk with turns round, comes forward, and is a book nobody has painted.
 * A name stands beside it, and everything on it is touched where it is. A page
 * is pulled out of the top and falls as a strip of hair; an eye becomes another
 * eye; an arm or a leg shows how thick and how long it can be; and the pencil
 * gives a colour to whatever was touched last.
 *
 * While a hand holds something that is where the hand is, whatever else moves.
 * As soon as it lets go it falls as it was thrown, and can be caught again on
 * its way. Nobody has to wait for anything here.
 */
import { written, BLANK, isBlank, LETTERS, MOST, nameFrom, readRecipe, type Painted, type Recipe, type Size, type Strip } from './recipe.ts';
import type { Cast } from './cast.ts';
import { hexOf, inkOf, type RGB } from './dye.ts';
import { amid, drape, Falling, Hair, PAGES, pulled, stripOf, sunk, type Lock, type Skin } from './hair.ts';
import type { Walker } from './gait.ts';
import { outlineOf } from './hollow.ts';
import { ARM, BONE, LEG } from './limb.ts';
import { main } from './look.ts';
import { dressOf } from './made.ts';
import { after, clamp, dot, ease, inverse, mix, moved, put, RAD, scaled, smooth, sub, TAU, turnOnly, turnY, type M34, type V3 } from './math.ts';
import { circle, draw, duo, tag, turned } from './menu.ts';
import { Shades } from './shades.ts';
import { CUBE, PETALS } from './shapes.ts';
import { Stand, type Aim, type Seen } from './stand.ts';
import { Spring } from './time.ts';
import type { Wardrobe } from './wardrobe.ts';
import styles from './maker.css?inline';

/** What the world lends to whoever makes somebody in it. */
export type Bench = {
  readonly place: HTMLElement; readonly canvas: HTMLElement; readonly words: (word: string) => string; readonly calm: () => boolean; readonly cast: Cast; readonly wardrobe: Wardrobe;
  /** Who stands there now, and which one that is. */ readonly walker: () => Walker; readonly who: () => number;
  /** Another one stands there at once, where the one before stood. */ readonly becomes: (i: number) => void;
  /** Keeps one of them: a new one, or what became of `before`. Its name. */ readonly keep: (before: string | null, look: unknown) => Promise<string>;
  /** Written over the world in the colour that can be read there. */ readonly over: (...all: HTMLElement[]) => void;
  /** They are done, and this is who they are from now on. Nothing where they made nobody. */ readonly done: (i: number | null) => void;
};
/** Where somebody looks: at all of it, down on the pages, or at the cover. */
type Stance = 'all' | 'head' | 'cover';
/** What is under a hand: the end of a strip, hair that hangs, a page that can be pulled, where the head is, and the rest of a book. */
type Hit = { what: 'end' | 'hair' | 'page' | 'head' | 'eye' | 'cover' | 'limb'; /** Which strip. */ strip?: number; /** Where on the pages. */ page?: readonly [x: number, z: number]; /** Where that is, in the measure of the book. */ at: V3 } | null;
/** One of those who are made here: who, what they are made of, and as what they are kept. */
type Slot = { readonly i: number; recipe: Recipe; kept: string | null };
/** A strip in somebody's hand. `off` is how far its end was from the hand when it was taken: it comes there at once, but not with a jump. */
type Held = { /** Which one it was, or a new one. */ strip: number | null; x: number; z: number; /** The plane it is moved in goes through here; and how far along the look that is now, for where the book is before it a hand is on the book. */ through: V3; deep: number | null; off: V3; from: Lock | null; since: number; to: V3; v: V3; lock: Lock; long: number; late: [number, number, number]; slow: [number, number, number] };
type Hand = { id: number; touch: boolean; x: number; y: number; from: readonly [number, number]; moved: number; at: number; hit: Hit; held: Held | null; /** It was put down where no page could be seen yet: one is taken as soon as there is. */ waits: boolean; turns: boolean };

/** So long a mouse rests over something before one looks there, from each stance to the next; and so long nobody has to have touched the head, or the cover, before all of it is seen again. In seconds. */
const DWELLS: Record<Stance, Partial<Record<Stance, number>>> = { all: { head: 0.1, cover: 0.14 }, head: { cover: 0.5 }, cover: { head: 0.16 } }; const RESTS = 4; /** As much of that one picture is, at most. */ const GLANCE = 0.25;
/** A touch that went no further than this is a press. In points of the screen. */ const STILL = 7;
/** Pushed back so far, a strip is a page again; and a new one is none before it is this long. In the measure of the book. */ const BACK = 2; const NEW = 1.1;
/** How long a strip can be, and how much further a hand can go, which it follows less and less. */ const FULL = 26; const SPARE = 1.6;
/** So long after the last change the app is asked to keep it. */ const KEEPS = 5;
const PARTS: Record<Painted, string> = { hair: 'Hair', cover: 'Cover', lid: 'Eyelids', limb: 'Arms and legs' }; /** So close beside them nobody is seen. */ const BESIDE = 36; const THICKS = ['Thin', 'Medium', 'Thick'] as const; const LONGS = ['Short', 'Medium', 'Long'] as const;
/** How far before a cover the end of a strip is that a hand holds on it. */ const HANGS = 1.25;
/** How high the pages are, and how far to both sides and through them one can take hold of one. */ const WIDE = [-6.8, 7] as const; const DEEP = 2.1;

/** The colour our ring has there, as it is kept. */ const ours = (hue: number): RGB => { const [r, g, b] = main(hue); return [r * 255, g * 255, b * 255]; };

export class Maker {
  private readonly bench: Bench; private readonly stand: Stand; private readonly hair: Hair; private readonly slots: Slot[]; private nth: number; private readonly off = new AbortController();
  /** Everybody it is about, and whoever stands there. */ private get slot(): Slot { return this.slots[this.nth]; } private locks: Lock[] = []; private falls: { strip: number; way: Falling }[] = []; private sinks: { lock: Lock; k: number }[] = []; private fresh = false; /** How long the last skin took to make. */ private cost = 0; private skips = false;
  private stance: Stance = 'all'; private asked: { stance: Stance; at: number } | null = null; /** How long nobody has done anything by now. */ private rest = 0; /** What was touched last, and what of it is chosen: an eye, or the limbs. */ private part: Painted = 'cover'; private chosen: 'lid' | 'limb' | null = null; private hand: Hand | null = null; private mouse: readonly [number, number] | null = null; private hover: Hit = null; /** The page a mouse is over comes up a little. */ private readonly nub = { x: 0, z: 0, up: new Spring(0, 260, 22) }; private open = false;
  /** How far they are turned while they become another, how tall they still are of what they were, and how far somebody has gone round them. */ private readonly turn = new Spring(0); private becomes: number | null = null; private readonly tall = new Spring(1, 300, 21); /** How far hair hangs out over the side what belongs to them stands on. */ private readonly beside = new Spring(0); private readonly round = [new Spring(0), new Spring(0)] as const;
  private paints: Record<Painted, RGB> = { hair: [255, 255, 255], cover: [255, 255, 255], lid: [255, 255, 255], limb: [255, 255, 255] }; private painted = true; private t = 0; private changed = 0; private keeping: Promise<unknown> = Promise.resolve(); private seen: Seen | null = null; private box = { wide: 1, high: 1, left: 0, top: 0 }; /** From the book into the world, and back; and the same of who stands there. */ private out: M34 = moved(0, 0, 0); private into: M34 = moved(0, 0, 0); private root: M34 = moved(0, 0, 0);
  /** They are on their way out: the world goes on, and only the eye still comes home. */ private leaves_ = false; gone = false; private readonly from: { yaw: number };
  private readonly side: HTMLElement; private readonly name: HTMLInputElement; private readonly pencil: HTMLButtonElement; private readonly palette: HTMLElement; private readonly ring: HTMLElement; private readonly shades: Shades; private readonly sizes: HTMLElement; private readonly cubes: Record<'thick' | 'long', HTMLButtonElement[]>; private readonly turns_: readonly [HTMLButtonElement, HTMLButtonElement]; private readonly lines: SVGElement; private readonly says: HTMLElement; private readonly parts: HTMLButtonElement[]; private readonly all: HTMLElement[];

  /** `made` are those this user has made already, `front` is who stands there first: nobody of them means a new one. */
  constructor(bench: Bench, made: readonly number[], front: number | null, seen: Seen) {
    this.bench = bench; const { words, place, canvas, cast, wardrobe } = bench; const { signal } = this.off; this.hair = new Hair(wardrobe.head); this.from = { yaw: seen.yaw };
    this.slots = made.flatMap((i) => { const recipe = readRecipe(cast.look(i)); return recipe ? [{ i, recipe, kept: JSON.stringify(written(recipe)) }] : []; }); if (front === null || !this.slots.some((one) => one.i === front)) { this.slots.push({ i: cast.begins(written(BLANK)), recipe: BLANK, kept: null }); this.nth = this.slots.length - 1; } else this.nth = this.slots.findIndex((one) => one.i === front);
    this.stand = new Stand(seen); const press = (more: Record<string, string>, act: () => void, ...kids: Node[]) => { const one = tag('button', { type: 'button', ...more }, ...kids); one.addEventListener('click', (event) => { act(); if (event.detail > 0) one.blur(); }); return one; };
    this.name = tag('input', { type: 'text', class: 'maker-name', name: 'character', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', maxlength: `${LETTERS * 2}`, placeholder: words('Name'), 'aria-label': words('Name of your character') }); this.name.addEventListener('input', () => this.change({ name: nameFrom(this.name.value) })); this.name.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); this.name.blur(); } });
    this.pencil = press({ class: 'maker-pencil', 'aria-expanded': 'false' }, () => this.opens(!this.open), duo('pencil')); this.ring = circle(words('Our colours'), () => this.hue, (hue) => this.ink(inkOf(ours(hue)))); this.ring.hidden = false; this.shades = new Shades(words, (ink) => this.ink(ink)); this.palette = tag('div', { class: 'maker-palette', role: 'group', 'aria-label': words('Colours') }, this.ring, this.shades.root); this.palette.inert = true;
    const row = (of: 'thick' | 'long', label: string, all: readonly string[]) => { const cubes = all.map((one, i) => press({ class: 'maker-cube', role: 'radio', 'aria-checked': 'false', 'aria-label': words(one), title: `${words(label)}: ${words(one).toLocaleLowerCase()}` }, () => this.limbs(of, i as Size), draw('svg', { viewBox: `0 0 ${CUBE} ${CUBE}`, 'aria-hidden': 'true' }, draw('path', { d: PETALS })))); cubes.forEach((one, i) => one.addEventListener('keydown', (event) => { const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0; if (!step) return; event.preventDefault(); event.stopPropagation(); const next = clamp(i + step, 0, 2) as Size; this.limbs(of, next); cubes[next].focus(); })); return [cubes, tag('div', { class: 'maker-row', role: 'radiogroup', 'aria-label': words(label) }, ...cubes)] as const; };
    const [thick, thicks] = row('thick', 'Thickness of arms and legs', THICKS); const [long, longs] = row('long', 'Length of legs', LONGS); this.cubes = { thick, long }; this.sizes = tag('div', { class: 'maker-sizes' }, thicks, longs); this.sizes.inert = true; this.says = tag('p', { class: 'maker-says', role: 'status' });
    this.side = tag('div', { class: 'maker-side' }, this.name, this.pencil, this.sizes, this.palette, this.says); this.turns_ = [press({ class: 'maker-turn is-left', 'aria-label': words('The one before'), title: words('The one before') }, () => this.goes(-1), duo('tip')), press({ class: 'maker-turn is-right', 'aria-label': words('The next one'), title: words('The next one') }, () => this.goes(1), duo('tip'))];
    this.lines = draw('svg', { class: 'maker-lines', 'aria-hidden': 'true' }, draw('path', {}), draw('path', {})); /* For whoever works with the keys: what a hand touches on the book itself. */ this.parts = (['hair', 'cover', 'lid', 'limb'] as const).map((part) => press({ class: 'maker-part', 'data-part': part, 'aria-label': part === 'lid' ? words('Other eyes') : words(PARTS[part]) }, () => this.touches(part)));
    const style = document.createElement('style'); style.textContent = styles; this.all = [style, this.lines as unknown as HTMLElement, ...this.parts, this.side, ...this.turns_]; canvas.after(...this.all); bench.over(this.side, ...this.turns_); place.dataset.makes = '';
    canvas.addEventListener('pointerdown', (event) => this.down(event), { signal }); addEventListener('pointermove', (event) => this.move(event), { signal }); for (const over of ['pointerup', 'pointercancel'] as const) addEventListener(over, (event) => this.up(event, over === 'pointerup'), { signal }); canvas.addEventListener('pointerleave', () => { this.mouse = null; }, { signal });
    addEventListener('keydown', (event) => { if (event.defaultPrevented) return; if (event.key === 'Escape') { event.preventDefault(); if (this.open) { this.opens(false); this.pencil.focus(); } else this.leaves(); } const [target] = event.composedPath(); if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && this.slots.length > 1 && !(target instanceof Element && target.closest('input, [role="slider"], [role="radio"]'))) { event.preventDefault(); this.goes(event.key === 'ArrowLeft' ? -1 : 1); } }, { signal, capture: true });
    for (const name of ['visibilitychange', 'pagehide'] as const) (name === 'pagehide' ? window : document).addEventListener(name, () => { if (name === 'pagehide' || document.hidden) void this.keeps(); }, { signal });
    this.shows(); for (const one of this.slots) void cast.fetch(one.i).catch(() => undefined);
  }
  /** Who is to stand there, as soon as they can. */
  get front(): number { return this.slot.i; }
  /** Whether it is this one who stands there, and not somebody who still turns into them. */
  private get here(): boolean { return this.bench.who() === this.front && this.bench.cast.one(this.front) !== null && this.becomes === null; }
  private get hue(): number { const [r, g, b] = hexOf(this.slot.recipe.inks[this.part]).map((v) => v / 255); const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)]; if (high - low < 1e-3) return 96; const k = high - low; const h = high === r ? ((g - b) / k + 6) % 6 : high === g ? (b - r) / k + 2 : (r - g) / k + 4; return ((Math.round((h * 60) / 12) * 12) % 360 + 360) % 360; }

  /* What becomes of them. */
  private change(more: Partial<Recipe>) { const { slot, bench } = this; slot.recipe = { ...slot.recipe, ...more }; bench.cast.says(slot.i, written(slot.recipe)); this.changed = this.t || 1e-3; this.say(''); this.tells(); }
  private ink(ink: string) { if (this.slot.recipe.inks[this.part] === ink) return; if (this.stance === 'cover') this.rest = 0; this.change({ inks: { ...this.slot.recipe.inks, [this.part]: ink } }); }
  /** Other eyes, or other limbs: whoever stands there has them at once. */
  private remakes(more: Partial<Recipe>) { const { bench } = this; this.change(more); const one = bench.cast.one(this.front); if (!one || bench.who() !== this.front) return; const before = bench.walker().build.top; one.becomes(this.slot.recipe, this.grown ? this.skin : one.skin); this.painted = false; bench.cast.tells(this.front); bench.becomes(this.front); if (!bench.calm()) this.tall.x *= before / bench.walker().build.top; }
  private limbs(of: 'thick' | 'long', size: Size) { if (this.slot.recipe[of] !== size) this.remakes({ [of]: size }); this.picks('limb'); }
  private eyes() { this.remakes({ eye: ((this.slot.recipe.eye + 1) % 4) as Recipe['eye'] }); this.bench.walker().face.opens(); this.picks('lid'); }
  /** Something of them is meant from now on. */
  private picks(part: Painted) { this.part = part; this.chosen = part === 'lid' || part === 'limb' ? part : null; this.tells(); }
  /** The same as a hand does on the book. */
  private touches(part: Painted) { if (part === 'lid') this.eyes(); else this.picks(part); this.looks(part === 'hair' ? 'head' : part === 'limb' ? 'all' : 'cover'); }
  /** The pencil is taken, or put down. */
  private opens(open: boolean) { this.open = open; this.pencil.setAttribute('aria-expanded', `${open}`); this.palette.inert = !open; this.side.classList.toggle('is-open', open); if (open) { this.looks(this.part === 'hair' ? 'head' : this.part === 'limb' ? 'all' : 'cover'); this.shades.tell(this.slot.recipe.inks[this.part]); this.ring.style.animation = 'none'; } this.tells(); }
  private say(text: string) { if (this.says.textContent !== text) this.says.textContent = text; }
  /** Everything beside them says what is so now. */
  private tells() {
    const { recipe } = this.slot; const { words } = this.bench; const label = `${words('Pencil')}: ${words(PARTS[this.part]).toLocaleLowerCase()}`; this.pencil.setAttribute('aria-label', label); this.pencil.title = label; const ink = recipe.inks[this.part]; if (this.open) this.shades.tell(ink); this.ring.classList.toggle('is-ours', inkOf(ours(this.hue)) === ink); turned(this.ring, this.hue);
    for (const of of ['thick', 'long'] as const) this.cubes[of].forEach((one, i) => { one.setAttribute('aria-checked', `${recipe[of] === i}`); one.tabIndex = recipe[of] === i ? 0 : -1; }); const limbs = this.chosen === 'limb'; this.sizes.inert = !limbs; this.side.classList.toggle('is-limbs', limbs); this.lines.classList.toggle('is-there', this.chosen === 'lid'); for (const one of this.turns_) one.hidden = this.slots.length < 2;
  }
  /** Whoever stands in front now is shown with everything that is theirs. */
  private shows() { const { slot } = this; this.locks = slot.recipe.hair.map((strip) => drape(strip, this.bench.wardrobe.head)); this.falls = []; this.sinks = []; this.hair.lie(this.locks); this.grown = false; this.fresh = false; this.hand = null; this.chosen = null; this.part = 'cover'; this.painted = true; for (const part of Object.keys(PARTS) as Painted[]) this.paints[part] = hexOf(slot.recipe.inks[part]); this.name.value = slot.recipe.name; this.tells(); }
  /** All of them is another: the one before, or the next. It turns round once, and whoever it is when its back is seen is another already. Pressed again on the way, it goes on from there. */
  private goes(way: 1 | -1) {
    const many = this.slots.length; if (many < 2 || this.leaves_) return; this.settles(); void this.keeps(); this.nth = (this.nth + way + many) % many; const i = this.front; this.stance = 'all'; this.asked = null; this.shows(); this.becomes = i; void this.bench.cast.fetch(i).catch(() => undefined); if (this.bench.calm()) this.turn.set(0); else this.turn.x -= way * TAU;
  }
  /** Whatever still falls lies where it will, and whatever is in a hand is let go. */
  private settles() { if (this.hand?.held) this.lets(this.hand.held); this.hand = null; for (const { way } of this.falls) this.hair.lay(way.to); this.falls = []; this.sinks = []; this.nub.up.set(0); this.grows(); }

  /** Everybody who was touched is kept by the app, and whoever is only a blank book is not. */
  private keeps(): Promise<boolean> {
    const { bench } = this; this.changed = 0; const made = this.keeping.then(async () => { let fine = true; for (const slot of this.slots) { const look = written(slot.recipe); const text = JSON.stringify(look); if (text === slot.kept || (slot.kept === null && isBlank(slot.recipe))) continue; try { const id = await bench.keep(bench.cast.id(slot.i), look); bench.cast.kept(slot.i, id, look); slot.kept = text; } catch (why) { fine = false; this.say(why instanceof Error && why.message ? why.message : bench.words('This could not be kept. Is the Garden app still open?')); } } return fine; }); this.keeping = made.catch(() => undefined); return made;
  }
  /** They go on with whoever stands in front. A blank book that nobody touched was never there, and they are who they were. */
  leaves() {
    if (this.leaves_) return; this.leaves_ = true; this.settles(); const { bench, slot } = this; for (const one of this.all) if (one.tagName !== 'STYLE') { one.inert = true; one.classList.add('is-gone'); } delete bench.place.dataset.makes; const worn = slot.kept !== null || !isBlank(slot.recipe) ? slot.i : null; if (this.becomes !== null && worn !== null) { this.becomes = null; if (bench.cast.figures[worn]) bench.becomes(worn); } const one = worn === null ? null : bench.cast.one(worn); if (one && worn !== null) { if (one.becomes(slot.recipe)) { bench.cast.tells(worn); bench.becomes(worn); } } this.turn.set(0);
    bench.done(worn); void this.keeps().then(() => { if (worn !== null && bench.cast.id(worn)) bench.done(worn); }); setTimeout(() => this.ends(), 400);
  }
  /** Whether something would stand between them and whoever makes them, or somebody so close beside them that it could not be told who is being made. */
  hides(x: number, z: number, room: number): boolean { const seen = this.seen; if (!seen || this.leaves_) return false; const walker = this.bench.walker(); const [dx, dz] = [walker.x - seen.eye[0], walker.z - seen.eye[2]]; const far = Math.hypot(dx, dz) || 1; const [px, pz] = [x - seen.eye[0], z - seen.eye[2]]; const along = (px * dx + pz * dz) / far; return (room > 6 && Math.hypot(px - dx, pz - dz) < BESIDE) || (along < far - 6 && (along < far * 0.4 || Math.abs(px * dz - pz * dx) / far < 11 + room)); }
  /** Those who came to nothing, by their number. */
  get blanks(): number[] { return this.slots.filter((one) => one.kept === null && isBlank(one.recipe)).map((one) => one.i); }
  /** Those who stand in the row from now on. */
  get made(): number[] { return this.slots.filter((one) => one.kept !== null || !isBlank(one.recipe)).map((one) => one.i); }
  ends() { this.off.abort(); for (const one of this.all) one.remove(); delete this.bench.place.dataset.makes; }

  /* Where somebody looks. */
  private looks(stance: Stance, hit: Hit = null) { this.rest = 0; this.asked = null; if (this.stance === stance) return; this.stance = stance; if (stance !== 'all' && !this.chosen) { this.part = stance === 'head' ? 'hair' : 'cover'; } this.stand.holds(hit ? put(this.out, hit.at) : null); this.tells(); }
  private aim(walker: Walker, aspect: number): Aim {
    const tall = aspect < 0.8; const { book, top } = walker.build; const yaw = this.from.yaw; const at = (x: number, y: number, z: number): V3 => put(this.stands_, [x, y, z]); const open = this.open && tall; const aside = tall ? 0 : clamp((1.55 - aspect) * 0.3);
    if (this.stance === 'head') { const long = this.hand?.held?.long ?? 0; return { at: at(0, book.y[1], 0), a: open ? -0.42 : tall ? -0.1 : -0.03 - aside, b: 0.1, high: Math.max(36, (open ? 27 : 31) / aspect) + 0.55 * Math.max(0, long - 12), yaw, pitch: -31 * RAD, ...(tall && { loose: 0.4 }) }; }
    if (this.stance === 'cover') return { at: at(0.1, (book.y[0] + book.y[1]) / 2 + 0.6, book.front), a: tall ? -0.36 : -0.04 - aside, b: 0.03, high: Math.max(34, 25.5 / aspect), yaw, pitch: -3.5 * RAD, ...(tall && { loose: 0.1 }) };
    return { at: at(0, top * 0.5, 0), a: tall ? -0.27 : -0.04 - aside, b: tall ? 0.06 : 0.02, high: Math.max(top * 1.36, 46 / aspect), yaw, pitch: -2.5 * RAD };
  }
  private stands_: M34 = moved(0, 0, 0);
  /** One looks at them from here now. `home` is where the world itself would be seen from. */
  sees(dt: number, home: Seen, aspect: number, clear: (a: V3, b: V3) => number): Seen {
    const walker = this.bench.walker(); this.box = { ...this.box, wide: innerWidth, high: innerHeight }; if (this.leaves_) { const seen = this.stand.goes(dt, home, aspect); if (this.stand.near(home)) this.gone = true; this.seen = seen; return seen; }
    const [side, up] = this.round.map((one) => (this.hand?.turns ? one.soft(dt, one.aim, 30) : one.soft(dt, one.aim, one.aim === 0 ? 5 : 16))); const aim = this.aim(walker, aspect); return (this.seen = this.stand.step(dt, { ...aim, yaw: aim.yaw + side, pitch: clamp(aim.pitch + up, -78 * RAD, 20 * RAD) }, aspect, this.bench.calm(), clear));
  }
  /** They stand as they are seen here: turned while they become another, and as tall as they are by now. */
  rooted(walker: Walker, turn = 0): M34 { const k = this.tall.x; return after(moved(walker.x, walker.y, walker.z), after(turnY(walker.yaw + turn + this.turn.x), scaled(1 + (1 - k) * 0.4, k, 1 + (1 - k) * 0.4))); }
  /** At what their eyes look: at whatever the hand does. */
  get gaze(): readonly [number, number] { const at = this.hand ? ([this.hand.x, this.hand.y] as const) : this.mouse; if (!at || !this.seen || this.chosen === 'lid') return [0, 0]; const [x, y] = this.onto([0, 2.5, 2.7]); return [clamp((at[0] - x) / 260, -0.75, 0.75), clamp((y - at[1]) / 300, -0.5, 0.6)]; }

  /* What is where: from the book to the screen, and from a hand to the book. */
  private onto(p: V3): [x: number, y: number, depth: number] { const [x, y, z] = put(this.out, p); const v = (this.seen as Seen).view; const w = v[3] * x + v[7] * y + v[11] * z + v[15]; return [((v[0] * x + v[4] * y + v[8] * z + v[12]) / w * 0.5 + 0.5) * innerWidth, (0.5 - ((v[1] * x + v[5] * y + v[9] * z + v[13]) / w) * 0.5) * innerHeight, w]; }
  /** From where one looks, and which way that is, in the measure of the book. */
  private ray(x: number, y: number): { eye: V3; way: V3; ahead: V3 } { const s = this.seen as Seen; const [u, v] = [(x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2]; const d = [0, 1, 2].map((i) => s.ahead[i] + s.across[i] * u + s.upward[i] * v) as unknown as V3; return { eye: put(this.into, s.eye), way: turnOnly(this.into, d), ahead: turnOnly(this.into, s.ahead) }; }
  /** Where a hand is on a plane that faces whoever looks, and goes through a place of the book: or on the book, where that is before it. */
  private reaches(x: number, y: number, through: V3, held: Held | null = null, dt = 0): V3 {
    const { eye, way, ahead } = this.ray(x, y); let k = dot(sub(through, eye), ahead) / (dot(way, ahead) || 1e-6); const { x: [left, right], top, front, low } = this.bench.wardrobe.head; let [a, b] = [0, Infinity]; for (const [i, lo, hi] of [[0, left - HANGS, right + HANGS], [1, low - 3, top + 0.6], [2, -front - HANGS, front + HANGS]] as const) { if (Math.abs(way[i]) < 1e-6) { if (eye[i] < lo || eye[i] > hi) b = -1; continue; } const [p, q] = [(lo - eye[i]) / way[i], (hi - eye[i]) / way[i]]; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); } if (a > 0 && a < b) k = Math.min(k, a);
    /* The look is one line: whatever becomes of how far that is, the end is under the hand. */ if (held) { held.deep = held.deep === null ? k : mix(held.deep, k, ease(24, dt)); k = held.deep; } return [eye[0] + way[0] * k, eye[1] + way[1] * k, eye[2] + way[2] * k];
  }
  /** So many points of the screen one measure of the book has where that is. */
  private large(p: V3): number { return innerHeight / (2 * Math.tan((this.seen as Seen).fov / 2) * Math.max(1, this.onto(p)[2])); }
  private hit(x: number, y: number, touch: boolean): Hit {
    if (!this.here || !this.seen) return null; const { head } = this.bench.wardrobe; const [left, right] = head.x; const { top, front, low } = head; const { eye, way } = this.ray(x, y); const near = touch ? 32 : 20;
    /** Whether the book is before a place. */ const behind = (p: V3) => { let [a, b] = [0, 0.985]; const d = sub(p, eye); for (const [k, lo, hi] of [[0, left, right], [1, low, top], [2, -front, front]] as const) { if (Math.abs(d[k]) < 1e-6) { if (eye[k] < lo || eye[k] > hi) return false; continue; } const [p0, p1] = [(lo - eye[k]) / d[k], (hi - eye[k]) / d[k]]; a = Math.max(a, Math.min(p0, p1)); b = Math.min(b, Math.max(p0, p1)); } return a < b; };
    const px = this.large([0, top, 0]); let best: Hit = null; let least = near; this.locks.forEach((lock, strip) => { const at = this.now(strip) ?? lock; const end = [...at.at.subarray((at.n - 1) * 3, at.n * 3)] as unknown as V3; const [ex, ey] = this.onto(end); const far = Math.hypot(ex - x, ey - y); if (far < least && !behind(end)) { least = far; best = { what: 'end', strip, at: end }; } }); if (best) return best;
    // On the pages: where one looks at them from above.
    if (eye[1] > top + 2) { const k = (top - eye[1]) / (way[1] || -1e-6); const [hx, hz] = [eye[0] + way[0] * k, eye[2] + way[2] * k]; const more = (touch ? 20 : 8) / px; /* The edge of the cover before them is a page as well: nobody has to hit it that well. */ if (k > 0 && hx > WIDE[0] - more && hx < WIDE[1] + more && hz > -DEEP - 0.5 - more && hz < front + 0.9 + more) { const z = PAGES.reduce((a, b) => (Math.abs(b / 10 - hz) < Math.abs(a / 10 - hz) ? b : a)) / 10; const page = [clamp(hx, ...WIDE), z] as const; return { what: 'page', page, at: [page[0], top, page[1]] }; } }
    least = 1.5 * px; this.locks.forEach((lock, strip) => { for (let i = 6; i < lock.n; i += 2) { const p = [lock.at[i * 3], lock.at[i * 3 + 1], lock.at[i * 3 + 2]] as const; const [qx, qy] = this.onto(p); const far = Math.hypot(qx - x, qy - y); if (far < least && !behind(p)) { least = far; best = { what: 'hair', strip, at: p }; } } }); if (best) return best;
    // On the cover, and on what it looks with.
    let [a, b] = [0, Infinity]; let face: 'front' | 'other' = 'other'; for (const [k, lo, hi] of [[0, left, right], [1, low, top], [2, -front, front]] as const) { if (Math.abs(way[k]) < 1e-6) continue; const [p0, p1] = [(lo - eye[k]) / way[k], (hi - eye[k]) / way[k]]; const first = Math.min(p0, p1); if (first > a) { a = first; face = k === 2 && eye[2] > 0 ? 'front' : 'other'; } b = Math.min(b, Math.max(p0, p1)); }
    if (a > 0 && a < b) { const at: V3 = [eye[0] + way[0] * a, eye[1] + way[1] * a, eye[2] + way[2] * a]; /* Seen from before, the top of the cover leads to the pages. */ if (this.stance !== 'head' && at[1] > top - (touch ? 3.2 : 2.3)) return { what: 'head', at: [at[0], top, 0] }; if (face === 'front') for (const one of this.face.eyes) { if (!one) continue; const more = (touch ? 12 : 4) / px; if (((at[0] - one.box[0]) / (one.inner[0] + more)) ** 2 + ((at[1] - one.box[1]) / (one.inner[1] + more)) ** 2 < 1.25) return { what: 'eye', at }; } return { what: 'cover', at }; }
    const [lx, ly] = this.onto([left - 1, top, 0]); const [rx, ry] = this.onto([right + 1, top, 0]); if (x > Math.min(lx, rx) - near && x < Math.max(lx, rx) + near && y < Math.max(ly, ry) + near && y > Math.min(ly, ry) - Math.max(near * 2, 5.5 * px)) return { what: 'head', at: [clamp(((x - lx) / (rx - lx || 1)) * (right - left + 2) + left - 1, left, right), top, 0] };
    for (const p of this.lines_()) { const far = this.apart(x, y, p); if (far < Math.max(near * 0.8, 2.1 * px)) return { what: 'limb', at: [0, low, 0] }; } return null;
  }
  private get face() { return this.bench.cast.face(this.front); }
  /** How far a hand is from a limb, on the screen. */
  private apart(x: number, y: number, all: readonly (readonly [number, number])[]): number { let least = Infinity; for (let i = 0; i + 1 < all.length; i++) { const [[ax, ay], [bx, by]] = [all[i], all[i + 1]]; const [dx, dy] = [bx - ax, by - ay]; const k = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)); least = Math.min(least, Math.hypot(ax + dx * k - x, ay + dy * k - y)); } return least; }
  private lines_(): [number, number][][] {
    const { bones, build } = this.bench.walker(); const s = this.seen as Seen; const on = (p: V3): [number, number] => { const [x, y, z] = put(this.root, p); const v = s.view; const w = v[3] * x + v[7] * y + v[11] * z + v[15]; return [((v[0] * x + v[4] * y + v[8] * z + v[12]) / w * 0.5 + 0.5) * innerWidth, (0.5 - ((v[1] * x + v[5] * y + v[9] * z + v[13]) / w) * 0.5) * innerHeight]; };
    return ([['legL', BONE.legL, LEG], ['legR', BONE.legR, LEG], ['armB', BONE.armB, ARM], ['armS', BONE.armS, ARM]] as const).map(([name, first, many]) => { const { at } = build.lines[name]; return at.map((p, i) => { const b = first + Math.min(i, many - 1); return on(put(bones.subarray(b * 12, b * 12 + 12), p)); }); });
  }

  /* Hands. */
  private down(event: PointerEvent) {
    if (this.leaves_ || this.hand || (event.pointerType === 'mouse' && event.button !== 0)) return; const [x, y] = [event.clientX, event.clientY]; const touch = event.pointerType === 'touch'; const active = (this.bench.place.getRootNode() as Document | ShadowRoot).activeElement; if (active instanceof HTMLElement) active.blur(); try { this.bench.canvas.setPointerCapture(event.pointerId); } catch { /* It is gone already. */ }
    const hit = this.hit(x, y, touch); const hand: Hand = { id: event.pointerId, touch, x, y, from: [x, y], moved: 0, at: this.t, hit, held: null, waits: false, turns: false }; this.hand = hand; this.nub.up.aim = 0; if (!hit) { hand.turns = true; return; }
    if (hit.what === 'end' || hit.what === 'hair') { this.takes(hand, hit); this.looks('head', hit); this.picks('hair'); return; } if (hit.what === 'page' && this.stand.calm) { this.takes(hand, hit); this.picks('hair'); this.rest = 0; return; }
    if (hit.what === 'page' || hit.what === 'head') { hand.waits = true; this.looks('head', hit); this.picks('hair'); return; } if (hit.what === 'cover' || hit.what === 'eye') { this.looks('cover', hit); return; }
  }
  private move(event: PointerEvent) {
    const [x, y] = [event.clientX, event.clientY]; const { hand } = this; if (event.pointerType === 'mouse') { const over = event.composedPath()[0] === this.bench.canvas || hand?.id === event.pointerId; this.mouse = over ? [x, y] : null; } if (!hand || hand.id !== event.pointerId) { if (event.pointerType === 'mouse' && this.mouse) this.passes(x, y); return; }
    const [dx, dy] = [x - hand.x, y - hand.y]; hand.x = x; hand.y = y; hand.moved += Math.hypot(dx, dy); if (hand.held || hand.waits) return; /* What is no pull goes round them. */ if (!hand.turns && hand.moved > STILL) hand.turns = true; if (hand.turns) { const k = 3.4 / Math.max(420, Math.min(innerWidth, innerHeight * 1.2)); this.round[0].aim -= dx * k; this.round[1].aim = clamp(this.round[1].aim - dy * k * 0.7, -0.9, 0.4); this.rest = 0; }
  }
  private up(event: PointerEvent, done: boolean) {
    const { hand } = this; if (!hand || hand.id !== event.pointerId) return; this.hand = null; this.rest = 0; /* A machine may be slower than a hand: what it did since the last picture counts as well. */ if (hand.held) { this.holds(clamp((performance.now() - this.stepped) / 1000, 1e-3, 1), hand, hand.held); this.lets(hand.held); return; } if (!done || hand.turns || hand.moved > STILL * 1.6) return; const { hit } = hand;
    if (!hit) { if (this.open) this.opens(false); this.chosen = null; this.tells(); return; } if (hit.what === 'eye') this.eyes(); else if (hit.what === 'cover') this.picks('cover'); else if (hit.what === 'limb') { this.looks('all'); this.picks('limb'); }
  }
  /** A mouse goes over them and presses nothing. */
  private passes(x: number, y: number) {
    const hit = this.hit(x, y, false); this.hover = hit; const wants: Stance | null = !hit || hit.what === 'limb' ? null : hit.what === 'cover' || hit.what === 'eye' ? 'cover' : hit.what === 'hair' ? (this.stance === 'all' ? 'cover' : this.stance) : 'head'; if (!wants || wants === this.stance) this.asked = null; else if (this.asked?.stance !== wants) this.asked = { stance: wants, at: this.t };
    if (hit?.what === 'page' && hit.page && this.stance === 'head') { const [px, pz] = hit.page; if (this.nub.up.x < 0.05) { this.nub.x = px; this.nub.z = pz; } this.nub.up.aim = 1; this.nub.x = mix(this.nub.x, px, 0.5); this.nub.z = pz; } else this.nub.up.aim = 0;
    const kind = hit && hit.what !== 'head' ? 'press' : 'point'; const { dataset } = this.bench.place; if (dataset.cursor !== kind) dataset.cursor = kind;
  }
  /** The strip as it is in this moment, while it falls. */
  private now(strip: number): Lock | null { return this.falls.find((one) => one.strip === strip)?.way.lock ?? null; }
  /** Somebody takes hold of a strip, or of a page. */
  private takes(hand: Hand, hit: NonNullable<Hit>) {
    const { recipe } = this.slot; const { head } = this.bench.wardrobe; this.nub.up.set(0); if (hit.strip === undefined) { if (recipe.hair.length >= MOST || !hit.page) return; const [x, z] = hit.page; const at: V3 = [x, head.top, z]; const to = this.reaches(hand.x, hand.y, at); const { lock, long } = pulled(x, z, to, [0, 0, 0], head); hand.held = { strip: null, x, z, through: at, deep: null, off: [0, 0, 0], from: null, since: this.t, to, v: [0, 0, 0], lock, long, late: [0, 0, 0], slow: [0, 0, 0] }; this.fresh = true; return; }
    const { strip } = hit; const lock = this.now(strip) ?? this.locks[strip]; const falls = this.falls.findIndex((one) => one.strip === strip); if (falls >= 0) this.falls.splice(falls, 1); else this.hair.lift(lock); const end = [...lock.at.subarray((lock.n - 1) * 3, lock.n * 3)] as unknown as V3; const at = this.reaches(hand.x, hand.y, end); const [x, z] = [recipe.hair[strip][0] / 10, recipe.hair[strip][1] / 10];
    hand.held = { strip, x, z, through: end, deep: null, off: sub(end, at), from: lock, since: this.t, to: end, v: [0, 0, 0], lock, long: recipe.hair[strip][4] / 10, late: [0, 0, 0], slow: [0, 0, 0] }; this.fresh = true;
  }
  /** It is where the hand is. */
  private holds(dt: number, hand: Hand, held: Held) {
    const { head } = this.bench.wardrobe; const at = this.reaches(hand.x, hand.y, held.through, held, dt); const left = Math.exp(-(this.t - held.since) / (hand.hit?.what === 'hair' ? 1e6 : 0.11)); let to: V3 = [at[0] + held.off[0] * left, Math.max(-38, at[1] + held.off[1] * left), at[2] + held.off[2] * left]; const root: V3 = [held.x, head.top, held.z];
    /* What is between the page and the hand comes after it. */ const late = this.bench.calm() ? ([0, 0, 0] as V3) : held.late; let made = pulled(held.x, held.z, to, late, head); for (let i = 0; i < 2 && made.long > FULL; i++) { const over = made.long - FULL; const k = (FULL + SPARE * (1 - Math.exp(-over / 9))) / made.long; to = [mix(root[0], to[0], k), mix(root[1], to[1], k), mix(root[2], to[2], k)]; made = pulled(held.x, held.z, to, late, head); }
    const step = Math.max(dt, 1e-3); held.v = [0, 1, 2].map((i) => mix(held.v[i], (to[i] - held.to[i]) / step, ease(22, step))) as unknown as V3; held.late.forEach((v, i) => { const pull = -clamp(held.v[i], -90, 90) * 0.035; held.slow[i] += ((pull - v) * 190 - held.slow[i] * 17) * Math.min(step, 0.03); held.late[i] += held.slow[i] * Math.min(step, 0.03); }); const moved_ = Math.hypot(...sub(to, held.to)) > 0.004 || Math.hypot(...held.slow) > 0.05; held.to = to; held.long = Math.min(made.long, FULL); const k = held.from ? smooth(0, 0.13, this.t - held.since) : 1; held.lock = held.from && k < 1 ? amid(held.from, made.lock, k) : made.lock; if (moved_ || k < 1) this.fresh = true;
  }
  /** It is let go: it falls to where it will lie, or goes back into its page. */
  private lets(held: Held) {
    const { recipe } = this.slot; const { head } = this.bench.wardrobe; const hair = [...recipe.hair]; const strip: Strip | null = held.long < (held.strip === null ? NEW : BACK) ? null : stripOf(held.x, held.z, held.to, held.long); this.fresh = true;
    if (!strip) { if (held.long > 0.3 && !this.bench.calm()) this.sinks.push({ lock: held.lock, k: 1 }); if (held.strip !== null) { hair.splice(held.strip, 1); this.locks.splice(held.strip, 1); for (const one of this.falls) if (one.strip > held.strip) one.strip -= 1; this.change({ hair }); } return; }
    const to = drape(strip, head); const n = held.strip ?? hair.length; hair[n] = strip; this.locks[n] = to; this.change({ hair }); if (this.bench.calm()) { this.hair.lay(to); return; } this.falls.push({ strip: n, way: new Falling(held.lock, to, head, held.v) });
  }
  /** The hair is made anew out of whatever lies, falls and is held. */
  private grows() { const started = performance.now(); const { head } = this.bench.wardrobe; const held = [...(this.hand?.held ? [this.hand.held.lock] : []), ...this.falls.map((one) => one.way.lock), ...this.sinks.map((one) => sunk(one.lock, one.k))]; if (this.nub.up.x > 0.03) { const { x, z, up } = this.nub; held.push(pulled(x, z, [x, head.top + 1.25 * up.x, z + 0.25 * up.x], [0, 0, 0], head).lock); } this.skin = this.hair.skin(held); this.grown = true; this.bench.cast.figures[this.front]?.grow(this.skin); this.fresh = false; this.cost = mix(this.cost, performance.now() - started, 0.4); }
  private names = true; /** When the last picture was made. */ private stepped = 0;
  /** What grows on whoever stands in front, once it was made here. */ private skin: Skin | null = null; private grown = false;

  /** Everything of it goes on. What waits for a hand waits as long as a clock says, however slowly the pictures come; but nobody is given up on before they have seen some of them. */
  step(dt: number) {
    this.stepped = performance.now(); const t = this.stepped / 1000; this.rest += Math.min(t - this.t, GLANCE); this.t = t; const { bench, hand } = this; const walker = bench.walker(); this.tall.step(dt, 1); this.turn.soft(dt, 0, 8.6); if (this.leaves_) return;
    /* Seen from behind they are somebody else already. */ if (this.becomes !== null && Math.abs(this.turn.x) < TAU * 0.55 && bench.cast.figures[this.becomes]) { bench.becomes(this.becomes); this.becomes = null; this.painted = false; } this.stands_ = after(moved(walker.x, walker.base, walker.z), turnY(this.from.yaw + Math.PI)); this.root = this.rooted(walker); this.out = after(after(this.root, walker.bones.slice(0, 12)), moved(0, -this.sole, 0)); this.into = inverse(this.out); if (!this.seen) return;
    if (this.here) {
      if (hand?.waits && this.stand.calm && t - hand.at > 0.12) { hand.waits = false; const { head } = bench.wardrobe; const hit = this.hit(hand.x, hand.y, true); const at = this.reaches(hand.x, hand.y, [0, head.top, 0]); const page = hit?.page ?? ([clamp(at[0], ...WIDE), clamp(PAGES[3] / 10, -DEEP, DEEP)] as const); hand.hit = { what: 'page', page, at: [page[0], head.top, page[1]] }; this.takes(hand, hand.hit); }
      if (hand?.held) this.holds(dt, hand, hand.held); if (this.falls.length) { const there = this.falls.filter((one) => one.way.step(dt)); for (const one of there) this.hair.lay(one.way.to); this.falls = this.falls.filter((one) => !there.includes(one)); this.fresh = true; } if (this.sinks.length) { for (const one of this.sinks) one.k -= dt / 0.11; this.sinks = this.sinks.filter((one) => one.k > 0); this.fresh = true; }
      const { up } = this.nub; const was = up.x; up.step(dt); if (!this.mouse || hand) up.aim = 0; if ((Math.abs(up.x - was) > 0.004 || (up.x > 0.05 && this.hover?.what === 'page')) && !(this.cost > 9 && this.slot.recipe.hair.length > 3)) this.fresh = true; /* Where the hand is faster than the machine every second picture has it. */ if (this.fresh && !(this.cost > 13 && (this.skips = !this.skips))) this.grows(); this.paint(dt);
    }
    /* The first thing is a name. A finger would have the keys of the phone over everything. */ if (this.names && this.here && !walker.air) { this.names = false; if (!hand && !this.slot.recipe.name && matchMedia('(any-pointer: fine)').matches) this.name.focus({ preventScroll: true }); }
    if (this.mouse && !hand) { const hit = this.hit(...this.mouse, false); this.hover = hit; const on = hit && hit.what !== 'limb'; if (on && (this.stance === 'head' ? hit.what !== 'cover' && hit.what !== 'eye' : this.stance === 'cover')) this.rest = 0; if (this.asked && t - this.asked.at > (DWELLS[this.stance][this.asked.stance] ?? 0.2)) { if (hit) this.looks(this.asked.stance, hit); this.asked = null; } }
    if (this.stance !== 'all' && (hand || !this.stand.calm)) this.rest = 0; /* When nobody does anything any more all of them is seen again, from where it was at first. */ if (!hand && this.rest > RESTS) { for (const one of this.round) one.aim = 0; if (this.stance !== 'all') this.looks('all'); } if (this.changed && t - this.changed > KEEPS && !hand) void this.keeps(); this.lays(dt);
    /* What is looked at, once it is. */ const at = this.stand.calm ? this.stance : ''; const { dataset } = bench.place; if (dataset.makes !== at) dataset.makes = at;
  }
  private get sole(): number { const { head } = this.bench.wardrobe; return head.low - this.bench.walker().build.book.y[0]; }
  /** A colour goes over into the next one, as wet paint does. */
  private paint(dt: number) { const { inks } = this.slot.recipe; let goes = !this.painted; const k = this.bench.calm() ? 1 : ease(24, dt); for (const part of Object.keys(PARTS) as Painted[]) { const to = hexOf(inks[part]); const at = this.paints[part]; if (at.every((v, i) => v === to[i])) continue; goes = true; this.paints[part] = at.every((v, i) => Math.abs(v - to[i]) < 0.6) ? to : [mix(at[0], to[0], k), mix(at[1], to[1], k), mix(at[2], to[2], k)]; } if (!goes) return; this.painted = true; const shown = Object.fromEntries((Object.keys(PARTS) as Painted[]).map((part) => [part, inkOf(this.paints[part])])) as Recipe['inks']; this.bench.cast.figures[this.front]?.wear(dressOf({ ...this.slot.recipe, inks: shown }, this.bench.wardrobe.brows)); }

  /** What stands beside them is where they are. */
  private lays(dt: number) {
    /* It does not leap with them. */ const walker = this.bench.walker(); const lift = walker.y - walker.base; this.out[7] -= lift; this.root[7] -= lift;
    const [w, h] = [innerWidth, innerHeight]; const { head } = this.bench.wardrobe; const tall = w / h < 0.8; const corner = (x: number, z: number) => this.onto([x, 2, z])[0]; const book = Math.max(...[head.x[0], head.x[1]].flatMap((x) => [corner(x, head.front), corner(x, -head.front)])); /* Hair at their side has its place as well. What is in a hand or still falls waits for it. */ if (!this.hand?.held && !this.falls.length) { let out = 0; const wide = this.large([0, 0, 0]); for (const { at, of, n } of this.locks) for (let i = 8; i < n; i += 3) if (at[i * 3 + 1] > -8 && at[i * 3 + 1] < 8) out = Math.max(out, (this.onto([at[i * 3], at[i * 3 + 1], at[i * 3 + 2]])[0] + of[i * 4] * wide - book) / wide); this.beside.aim = Math.min(out, 6); } const edge = book + this.beside.soft(dt, this.beside.aim, this.bench.calm() ? 60 : 7) * this.large([0, 0, 0]); const [, eyes] = this.onto([0, 4.4, head.front]); const gap = tall ? 14 : 26; const { side } = this; const least = tall ? 126 : Math.max(250, this.open ? side.offsetWidth : 0);
    const x = clamp(edge + gap, 12, Math.max(12, w - least - 12)); const room = w - x - 12; /* Where the character needs all there is the name waits until there is room again. */ side.classList.toggle('is-near', edge + gap > w - least + 20 && this.stance === 'head'); const high = side.offsetHeight; const y = clamp(eyes - 24, 12, Math.max(12, h - high - 12)); side.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; side.style.setProperty('--room', `${Math.round(Math.min(room, 290))}px`);
    const s = this.seen as Seen; const feet = (() => { const v = s.view; const [px, py, pz] = put(this.root, [0, 2, 0]); const q = v[3] * px + v[7] * py + v[11] * pz + v[15]; return [((v[0] * px + v[4] * py + v[8] * pz + v[12]) / q * 0.5 + 0.5) * w, (0.5 - ((v[1] * px + v[5] * py + v[9] * pz + v[13]) / q) * 0.5) * h]; })(); /* Beside the feet, and where only the book is seen beside its arms. */ const large = this.large([0, 0, 0]); const aside = Math.max(tall ? 62 : 104, large * mix(7.6, 13.6, smooth(1.15, 1.6, (large * Math.max(walker.build.top * 1.36, (46 * h) / w)) / h))) + 28; const low = clamp(feet[1] - 40, 80, h - (tall ? 92 : 84)); this.turns_.forEach((one, i) => { const at = clamp(feet[0] + (i ? aside : -aside), 36, w - 36); one.style.transform = `translate(${(at - 28).toFixed(1)}px, ${(low - 28).toFixed(1)}px)`; });
    if (this.chosen === 'lid') this.outlines(); const where = { hair: [0, head.top + 1, 0], cover: [0, -5, head.front], lid: [0, 3.4, head.front], limb: [0, head.low - 6, 0] } as const; for (const one of this.parts) { const [px, py] = this.onto(where[one.dataset.part as Painted]); one.style.transform = `translate(${Math.round(px - 22)}px, ${Math.round(py - 22)}px)`; } this.out[7] += lift; this.root[7] += lift;
  }
  /** A line round each eye, a little outside of it. */
  private outlines() {
    const { face } = this; const { front } = this.bench.wardrobe.head; const [r, g, b] = this.paints.cover; this.lines.style.setProperty('--line', 0.3 * r + 0.59 * g + 0.11 * b > 128 ? '#1d2119' : '#fbfcfa'); [...this.lines.children].forEach((path, k) => { const eye = face.eyes[k]; if (!eye) { path.setAttribute('d', ''); return; } const d = outlineOf(face, k).map(([x, y]) => { const l = Math.hypot(x, y) || 1; const [px, py] = this.onto([eye.box[0] + x * (1 + 0.34 / l), eye.box[1] + y * (1 + 0.34 / l), front + 0.1]); return `${px.toFixed(1)} ${py.toFixed(1)}`; }); path.setAttribute('d', `M${d.join('L')}Z`); });
  }
}
