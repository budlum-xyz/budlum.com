/**
 * Everybody who can walk here has a number on this page. The four have the
 * first ones. Whoever was made by somebody gets the next as soon as they are
 * seen or stand in the row, and keeps it: the number leads to their body, their
 * face and how they move. What they are made of is known by its name to the app,
 * and is asked for once.
 *
 * The four come one after another, each when somebody wants them, and what the
 * others are made with comes with the first of them.
 */
import type { Kin } from './duel.ts';
import { FACES, type Drawn } from './face.ts';
import { Figure, type Easels } from './figure.ts';
import luboShape from './figures/lubo.gz?url'; import luboSmall from './figures/lubo-small.webp?url'; import luboBig from './figures/lubo.webp?url';
import bordoShape from './figures/bordo.gz?url'; import bordoSmall from './figures/bordo-small.webp?url'; import bordoBig from './figures/bordo.webp?url';
import greenShape from './figures/green.gz?url'; import greenSmall from './figures/green-small.webp?url'; import greenBig from './figures/green.webp?url';
import whiteShape from './figures/white.gz?url'; import whiteSmall from './figures/white-small.webp?url'; import whiteBig from './figures/white.webp?url';
import { MANNERS, Walker, type Manner } from './gait.ts';
import { OWN, type State } from './state.ts';
import type { Somebody, Wardrobe } from './wardrobe.ts';

export const WHO = [
  { key: 'lubo', label: 'Lubo', wide: 8, url: { shape: luboShape, small: luboSmall, big: luboBig } }, { key: 'bordo', label: 'Ebysa', wide: 12, url: { shape: bordoShape, small: bordoSmall, big: bordoBig } },
  { key: 'green', label: 'Stella', wide: 14, url: { shape: greenShape, small: greenSmall, big: greenBig } }, { key: 'white', label: 'Black Book', wide: 10, url: { shape: whiteShape, small: whiteSmall, big: whiteBig } },
] as const satisfies readonly { key: Kin; label: string; wide: number; url: { shape: string; small: string; big: string } }[];
/** Somebody who was made, by the name the app has for what they are made of: `id` is nothing until it has kept them. */
type Made = { id: string | null; look: unknown; one: Somebody | null; coming: Promise<Figure | undefined> | null; /** When somebody asked for what they are made of, in seconds, and when it may be asked again. */ asked: number; again: number; /** When somebody saw them last. */ seen: number; /** They stand in this user's own row, and stay. */ own: boolean };
/** Who of them somebody is not told at once stands there as Lubo after so long, and so long after it did not come it is asked for again. In seconds. */
const WAITS = 2.5; const AGAIN = 6;
/** So many who were made have a body here; whoever was not seen for longest gives theirs back first. */
const MOST = 110;

export class Cast {
  readonly figures: (Figure | undefined)[] = []; readonly idle: (Walker | undefined)[] = []; private easels: Easels | null = null; private readonly coming: (Promise<Figure | undefined> | undefined)[] = []; private readonly made = new Map<number, Made>(); private readonly numbers = new Map<string, number>(); private last: number = OWN - 1; private wardrobe: Promise<Wardrobe> | null = null; /** One after another: nobody's picture stands still for a crowd. */ private line: Promise<unknown> = Promise.resolve();
  /** What somebody is made of, by its name, for whoever can be asked. */ private readonly asks: ((id: string) => Promise<unknown>) | null; private readonly now: () => number;
  constructor(now: () => number, asks: ((id: string) => Promise<unknown>) | null = null) { this.now = now; this.asks = asks; }

  /** Which of the four somebody is, or nobody of them: what only the four can do is theirs. */
  key(i: number): Kin | null { return WHO[i]?.key ?? null; }
  label(i: number): string { const it = this.made.get(i); const { name } = (it?.look ?? {}) as { name?: unknown }; return WHO[i]?.label ?? it?.one?.recipe.name ?? (typeof name === 'string' ? name.slice(0, 24) : ''); }
  /** How far beside them comes up what they feel. */
  wide(i: number): number { return WHO[i]?.wide ?? (this.made.get(i)?.one?.skin ? 11 : 8); }
  face(i: number): Drawn { const key = this.key(i); return key ? FACES[key] : this.made.get(i)?.one?.face ?? FACES.lubo; }
  manner(i: number): Manner { const key = this.key(i); return key ? MANNERS[key] : this.made.get(i)?.one?.manner ?? MANNERS.lubo; }
  one(i: number): Somebody | null { return this.made.get(i)?.one ?? null; }
  /** The name the app has for them. */
  id(i: number): string | null { return this.made.get(i)?.id ?? null; }
  /** How the others are told who somebody is. Nothing of somebody who is not kept yet. */
  told(i: number): Pick<State, 'who' | 'made'> | null { if (i < OWN) return { who: i }; const id = this.id(i); return id ? { who: OWN, made: id } : null; }
  /** Somebody to walk, who goes on from where another was. Nothing while their body is not here. */
  walks(i: number, seed: number, was?: Walker | null): Walker | null { const figure = this.figures[i]; if (!figure) return null; const made = new Walker(figure.head, this.manner(i), seed, this.face(i)); if (was) made.follow(was); return made; }

  /** The number of whoever somebody says they are, or nothing while nobody knows what that one is made of. Whoever nobody knows of is Lubo after a while, as everybody is who chose nobody. */
  number({ who, made }: Pick<State, 'who' | 'made'>): number | null {
    if (who < OWN) return who; if (!made) return 0; const i = this.named(made); const one = this.made.get(i) as Made; const t = this.now(); one.seen = t; if (this.figures[i]) return i; if (!one.coming && t >= one.again) void this.fetch(i).catch(() => undefined); return t - one.asked > WAITS ? 0 : null;
  }
  private named(id: string): number { const had = this.numbers.get(id); if (had !== undefined) return had; const i = this.add({ id, look: undefined, own: false }); this.numbers.set(id, i); return i; }
  private add(one: Pick<Made, 'id' | 'look' | 'own'>): number { this.last += 1; this.made.set(this.last, { ...one, one: null, coming: null, asked: this.now(), again: 0, seen: this.now() }); return this.last; }
  /** Those this user made, in the order they made them: the numbers of them. Whoever is still the same keeps theirs, and whoever is not there any more is nobody's own. */
  owns(all: readonly (readonly [id: string, look: unknown])[]): number[] {
    const had = new Map([...this.made].filter(([, one]) => one.own && one.id).map(([i, one]) => [one.id as string, i])); const now = all.map(([id, look]) => had.get(id) ?? this.add({ id, look, own: true })); for (const [i, one] of this.made) if (one.own && one.id && !now.includes(i)) { one.own = false; } return now;
  }
  /** Somebody who is only just being made. */
  begins(look: unknown): number { return this.add({ id: null, look, own: true }); }
  /** What they are made of, as it was said. */
  look(i: number): unknown { return this.made.get(i)?.look; }
  /** What they are made of is this from now on. */
  says(i: number, look: unknown) { const one = this.made.get(i); if (one) one.look = look; }
  /** They are kept under this name from now on. */
  kept(i: number, id: string, look: unknown) { const one = this.made.get(i); if (one) { one.id = id; one.look = look; } }

  /** What everybody who was made is made with. */
  wears(): Promise<Wardrobe> {
    const { easels } = this; if (!easels) return Promise.reject(new Error('Nobody can be painted now.')); if (this.wardrobe) return this.wardrobe; const made = Promise.all([import('./wardrobe.ts'), this.fetch(0)]).then(async ([{ Wardrobe: Its }, lubo]) => { if (!lubo) throw new Error('He did not come.'); return Its.open(easels, lubo, WHO[0].url.shape); }); this.wardrobe = made; made.catch(() => { if (this.wardrobe === made) setTimeout(() => { if (this.wardrobe === made) this.wardrobe = null; }, 2500); }); return made;
  }
  /** Each is fetched once, however often it is asked for meanwhile; and where one did not come, not again at once. */
  fetch(i: number): Promise<Figure | undefined> {
    const { easels, figures } = this; if (figures[i] || !easels) return Promise.resolve(figures[i]); if (i >= OWN) return this.makes(i); const had = this.coming[i]; if (had) return had; const { url } = WHO[i]; const face = this.face(i); const over = () => { if (this.coming[i] === made) this.coming[i] = undefined; };
    const made: Promise<Figure | undefined> = Figure.load(easels, url, face).then((one) => { if (easels !== this.easels) return undefined; /* The card forgot everything meanwhile. */ figures[i] ??= one; this.idle[i] ??= new Walker(one.head, this.manner(i), 11 + i * 7, face); return figures[i]; }); this.coming[i] = made; made.then(over, () => { setTimeout(over, 2500); }); return made;
  }
  private makes(i: number): Promise<Figure | undefined> {
    const it = this.made.get(i); const { easels } = this; if (!it || !easels) return Promise.resolve(undefined); if (it.coming) return it.coming; it.asked = Math.max(it.asked, this.now() - WAITS * 0.5);
    const made = (async () => {
      const [wardrobe, { readRecipe }] = await Promise.all([this.wears(), import('./recipe.ts')]); if (it.look === undefined && it.id) it.look = await this.asks?.(it.id); const recipe = readRecipe(it.look); if (!recipe) { it.look = undefined; throw new Error('Nobody knows what they are made of.'); }
      const mine = this.line.then(() => new Promise((done) => { setTimeout(done, 0); })); this.line = mine.catch(() => undefined); await mine; if (easels !== this.easels || !this.made.has(i)) return undefined; const { Somebody: One } = await import('./wardrobe.ts'); it.one = new One(wardrobe, recipe); this.tells(i); this.trims(); return this.figures[i];
    })(); it.coming = made; made.then(() => { it.coming = null; }, () => { it.coming = null; it.again = this.now() + AGAIN; }); return made;
  }
  /** What is seen of them is this from now on: after they were made, and after they were made into another. */
  tells(i: number) { const one = this.made.get(i)?.one; if (!one) return; this.figures[i] = one.figure; const was = this.idle[i]; const walker = new Walker(one.figure.head, one.manner, 11 + i * 7, one.face); if (was) walker.follow(was); this.idle[i] = walker; }
  /** Nobody of these is there any more. */
  ends(i: number) { const it = this.made.get(i); if (!it) return; it.one?.end(); this.made.delete(i); if (it.id && this.numbers.get(it.id) === i) this.numbers.delete(it.id); this.figures[i] = undefined; this.idle[i] = undefined; }
  private trims() { const all = [...this.made].filter(([, one]) => one.one && !one.own); if (all.length <= MOST) return; const t = this.now(); all.sort((a, b) => a[1].seen - b[1].seen); for (const [i, one] of all.slice(0, all.length - MOST)) if (t - one.seen > 20) this.ends(i); }

  /** The card is there, and has forgotten whatever it knew. */
  opens(easels: Easels) { this.easels = easels; this.figures.length = 0; this.coming.length = 0; this.wardrobe = null; for (const one of this.made.values()) { if (one.one) one.look = one.look ?? undefined; one.one = null; one.coming = null; one.again = 0; } }
  shuts() { this.easels = null; }
}
