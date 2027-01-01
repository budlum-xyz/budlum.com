/**
 * Somebody who was made by whoever walks with them. Everything on them comes
 * from the four: the body, its limbs and its mouth from Lubo, the eyes and the
 * brows over them from one of all four, and how thin, wide, short or long a
 * limb may be is how the four have it. What is their own is the hair that was
 * pulled out of the pages, and the colours.
 *
 * Nothing is drawn for them: a recipe says what they are, and this makes the
 * shape of it. Their pictures are those of Lubo, seen in other colours.
 */
import { darker, dyed, hexOf, labOf, LINE, rgbOf, type Lab } from './dye.ts';
import { FACES, type Drawn, type Eye } from './face.ts';
import { dressed, type Dress, type Shape } from './figure.ts';
import { MANNERS, type Manner } from './gait.ts';
import { drape, Hair, type Head, type Skin } from './hair.ts';
import { BONE, LEG } from './limb.ts';
import { add, clamp, long, mix, smooth, sub, type V3 } from './math.ts';
import type { Recipe, Size } from './recipe.ts';

/** How thick limbs are beside Lubo's: as his are, as those of the four are, and as Ebysa's. And how long legs are: as Ebysa's, Lubo's and the Black Book's. */
export const THICK = [1, 1.2, 1.4] as const; export const LONG = [0.876, 1, 1.089] as const;
/** Their place in the numbers of a shape: high enough for hair, and low enough for long legs. */
const MID: V3 = [0.1, -14.6, 0.4]; const HALF = 30.6;

/** The body of Lubo with other limbs. Whatever it is, its feet stand flat and its hands are where they were. */
export function built(shape: Shape, thick: Size, size: Size): Shape {
  const { head, bone } = shape; const k = THICK[thick]; const v = head.v; const j = head.joints; const reach = (LONG[size] - 1) * ((j.ankleL[1] + j.ankleR[1] - j.hipL[1] - j.hipR[1]) / 2);
  const taller = (side: 'L' | 'R') => { const [hip, ankle] = [j[`hip${side}`][1], j[`ankle${side}`][1]]; const more = 1 + reach / (ankle - hip); return (y: number) => (y >= hip ? y : y > ankle ? hip + (y - hip) * more : y + reach); }; const ways = { L: taller('L'), R: taller('R') };
  const place = new Int16Array(v * 3); const now: [number, number, number] = [0, 0, 0]; const legs = [[BONE.legL, 'L', head.lines.legL], [BONE.legR, 'R', head.lines.legR]] as const; const arms = [[BONE.armB, head.lines.armB], [BONE.armS, head.lines.armS]] as const;
  for (let i = 0; i < v; i++) {
    for (let a = 0; a < 3; a++) now[a] = (shape.place[i * 3 + a] / 32767) * head.half + head.mid[a]; const b = bone[i * 4 + 1]; const u = bone[i * 4 + 2] / 255;
    if (bone[i * 4 + 3] === 0) {
      const leg = legs.find(([first]) => b >= first && b <= first + LEG); const arm = arms.find(([first, line]) => b >= first && b < first + line.parts.length);
      if (leg) {
        const [first, side, line] = leg; const at = b - first; const way = ways[side];
        if (at >= LEG) { /* A foot is wider, and as high as it was. */ const ankle = j[`ankle${side}`]; const wide = mix(1, k, 0.75); now[0] = ankle[0] + (now[0] - ankle[0]) * wide; now[2] = ankle[2] + (now[2] - ankle[2]) * wide; now[1] = way(now[1]); }
        else { const c = add(line.at[at], [line.parts[at][0] * u, line.parts[at][1] * u, line.parts[at][2] * u]); const wide = mix(1, k, smooth(-0.4, 1.4, at + u) * 0.25 + 0.75); for (let a = 0; a < 3; a++) now[a] = c[a] + (now[a] - c[a]) * wide; now[1] = way(now[1]); }
      } else if (arm) { const [first, line] = arm; const at = b - first; const n = line.parts.length; const c = add(line.at[at], [line.parts[at][0] * u, line.parts[at][1] * u, line.parts[at][2] * u]); /* A hand grows less than its arm, and where an arm leaves the book there is room for no more. */ const wide = mix(1, k, mix(0.55, 1, smooth(0, 2, at + u)) * mix(1, 0.6, smooth(n - 3.4, n - 1.6, at + u))); for (let a = 0; a < 3; a++) now[a] = c[a] + (now[a] - c[a]) * wide; }
    } for (let a = 0; a < 3; a++) place[i * 3 + a] = Math.round(clamp((now[a] - MID[a]) / HALF, -1, 1) * 32767);
  }
  const moved = (p: V3, side: string): V3 => (side === 'L' || side === 'R' ? [p[0], ways[side](p[1]), p[2]] : p); const joints = Object.fromEntries(Object.entries(j).map(([name, p]) => [name, /^(hip|knee|ankle|ball|heel|toe)/.test(name) ? moved(p, name.at(-1) as string) : p])) as typeof j;
  const laid = (line: typeof head.lines.legL, side: string) => { const at = line.at.map((p) => moved(p, side)); const parts = at.slice(1).map((p, i) => sub(p, at[i])); return { at, parts, long: parts.reduce((sum, p) => sum + long(p), 0) }; };
  return { ...shape, head: { ...head, mid: MID as [number, number, number], half: HALF, sole: head.sole + reach, joints, lines: { ...head.lines, legL: laid(head.lines.legL, 'L'), legR: laid(head.lines.legR, 'R') } }, place, bone: bone.slice() };
}
/** Where hair grows: on the book of this shape. */
export const headOf = ({ head: { book } }: Pick<Shape, 'head'>): Head => ({ x: book.x, top: book.y[1], front: book.front, low: book.y[0] });
/** The hair of somebody, or none. */
export function hairOf(one: Recipe, head: Head, into = new Hair(head)): Skin | null { into.lie(one.hair.map((strip) => drape(strip, head))); return into.skin(); }

const KEYS = ['lubo', 'bordo', 'green', 'white'] as const; /** How much of the page is seen through the clear part of each design, where its lids are open. */ const OPEN = [0.5, 0.75, 0.85, 0.53] as const;
/** An eye at another place, and seen in a mirror where somebody has only the other one. */
const eyeAt = (eye: Eye, [x, y]: readonly [number, number], turned: boolean): Eye => ({ ...eye, box: [x, y, eye.box[2], eye.box[3]], hollow: [x + (eye.hollow[0] - eye.box[0]) * (turned ? -1 : 1), y + eye.hollow[1] - eye.box[1]], lean: turned ? [-eye.lean[0], -eye.lean[1]] : eye.lean });
/** Their face: the eyes of one of the four, where Lubo has his. His mouth is theirs. */
export function faceOf(of: Recipe['eye']): Drawn {
  const [lubo, one] = [FACES.lubo, FACES[KEYS[of]]]; const homes = lubo.eyes.map((eye) => [(eye as Eye).box[0], (eye as Eye).box[1]] as const); const [right, left] = one.eyes;
  return { ...lubo, tile: one.tile, hollow: one.hollow, roam: one.roam, lid: one.lid, white: one.white, skin: one.skin, dark: one.dark, ink: one.ink, eyes: [eyeAt(right ?? left, homes[0], !right), eyeAt(left, homes[1], false)] };
}

const paper = (c: Lab): number[] => [...c];
/** Everything on them that has a colour. */
export function dressOf(one: Recipe, brows: WebGLTexture | null): Dress {
  const inks = { hair: labOf(hexOf(one.inks.hair)), cover: labOf(hexOf(one.inks.cover)), lid: labOf(hexOf(one.inks.lid)), limb: labOf(hexOf(one.inks.limb)) }; const own = FACES[KEYS[one.eye]]; const skin = labOf(own.skin as [number, number, number]); const lid = hexOf(one.inks.lid); const open = OPEN[one.eye];
  return dressed({ cover: paper(inks.cover), limb: paper(inks.limb), hair: paper(inks.hair), lid: paper(inks.lid), line: paper(darker(inks.hair, LINE)), skin: paper(skin), brows, tile: one.eye, eyes: [lid.map((v) => v + (255 - v) * open), lid, rgbOf(dyed(labOf(own.dark as [number, number, number]), skin, inks.lid)), rgbOf(dyed(labOf(own.ink as [number, number, number]), skin, inks.lid))] });
}
/** How they move. Who has hair holds their pages together, as the others do; whoever has none is as light as Lubo is, and their pages come open a little when they leap. */
export function mannerOf(one: Recipe, skin: Skin | null): Manner {
  const { lubo, green } = MANNERS; const broad = lubo.broad * mix(1, THICK[one.thick], 0.75); const palm = lubo.palm * mix(1, THICK[one.thick], 0.6); if (!skin) return { ...lubo, broad, palm }; let [behind, veil] = [lubo.behind, 0]; for (let i = 0; i < skin.v; i++) { behind = Math.max(behind, -skin.place[i * 3 + 2]); veil = Math.max(veil, Math.abs(skin.place[i * 3]) - 7.4); }
  return { ...lubo, opens: green.opens, raised: veil > 0.6 ? green.raised : lubo.raised, slides: veil > 0.6 ? green.slides : lubo.slides, behind: Math.min(behind, 6), veil: clamp(veil, 0, 3), broad, palm };
}
