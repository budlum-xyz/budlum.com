/**
 * Everybody who was made, as the world has them. It comes with the first of
 * them: where nobody is but the four, nothing of it is fetched. Many may have
 * the same body, and all of them have the pictures of Lubo; what is made for
 * each is their hair and their eyes, and that is done for one after another, so
 * that nobody's picture stands still for a crowd that comes.
 */
import browsUrl from './art/own.webp?url';
import { FACES, type Drawn } from './face.ts';
import { shapeFrom, type Easels, type Figure, type Shape } from './figure.ts';
import type { Manner } from './gait.ts';
import { picture } from './gl.ts';
import { Hair, type Skin } from './hair.ts';
import { built, dressOf, faceOf, hairOf, headOf, mannerOf } from './made.ts';
import { closed, opened, sent } from './picture.ts';
import type { Recipe } from './recipe.ts';

/** What all of them are made with. */
export class Wardrobe {
  readonly lubo: Figure; private readonly shape: Shape; readonly brows: WebGLTexture; private readonly bodies = new Map<string, Figure>(); private readonly hair: Hair; /** Where hair grows on them. */ readonly head: ReturnType<typeof headOf>;
  private constructor(lubo: Figure, shape: Shape, brows: WebGLTexture) { this.lubo = lubo; this.shape = shape; this.brows = brows; this.head = headOf(shape); this.hair = new Hair(this.head); }
  static async open({ gl }: Easels, lubo: Figure, url: string): Promise<Wardrobe> { const [shape, brows] = await Promise.all([shapeFrom(url), sent(browsUrl).then((one) => opened(gl, one))]); const made = new Wardrobe(lubo, shape, picture(gl, brows, { small: false })); closed(brows); return made; }
  /** A body of this thickness and length, with these eyes. */
  body({ thick, long, eye }: Pick<Recipe, 'thick' | 'long' | 'eye'>): { figure: Figure; face: Drawn } { const key = `${thick} ${long}`; const face = faceOf(eye); const had = this.bodies.get(key); const figure = this.lubo.another(had ?? built(this.shape, thick, long), face, FACES.lubo); if (!had) this.bodies.set(key, figure); return { figure, face }; }
  skin(one: Recipe): Skin | null { return one.hair.length ? hairOf(one, this.head, this.hair) : null; }
}

/** Somebody who was made. */
export class Somebody {
  recipe: Recipe; figure: Figure; face: Drawn; manner: Manner; skin: Skin | null; private readonly wardrobe: Wardrobe;
  constructor(wardrobe: Wardrobe, recipe: Recipe) { this.wardrobe = wardrobe; this.recipe = recipe; const { figure, face } = wardrobe.body(recipe); this.figure = figure; this.face = face; this.skin = wardrobe.skin(recipe); figure.wear(dressOf(recipe, wardrobe.brows)); figure.grow(this.skin); this.manner = mannerOf(recipe, this.skin); }
  /** They are another from now on. `skin` is their hair, where somebody has it already. Says whether whoever walks as them has to begin anew: with other legs, or with other eyes. */
  becomes(recipe: Recipe, skin?: Skin | null): boolean {
    const was = this.recipe; const { wardrobe } = this; this.recipe = recipe; const other = was.thick !== recipe.thick || was.long !== recipe.long || was.eye !== recipe.eye; const cut = was.hair !== recipe.hair || skin !== undefined; if (cut) this.skin = skin === undefined ? wardrobe.skin(recipe) : skin;
    if (other) { const { figure, face } = wardrobe.body(recipe); this.figure.end(); this.figure = figure; this.face = face; } if (other || cut) this.figure.grow(this.skin); this.figure.wear(dressOf(recipe, wardrobe.brows)); this.manner = mannerOf(recipe, this.skin); return other || (!was.hair.length) !== (!recipe.hair.length);
  }
  end() { this.figure.end(); }
}
