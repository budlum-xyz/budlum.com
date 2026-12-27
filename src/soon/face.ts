/**
 * What a face says. Nothing is drawn for it: the eyes, the brows, the cheeks
 * and the mouth are those of the drawings, and all that can happen to them is
 * what can happen to something soft that lies on a cover. They are pressed
 * flat, pulled long, bent and moved, and the paper round them goes along.
 */
import { clamp, mix, RAD } from './math.ts';
import { Spring } from './time.ts';

/** The parts of a face, in the order the painter counts them. The right is the right as one looks at it. */
export const PARTS = ['eyeR', 'eyeL', 'mouth', 'browR', 'browL', 'cheekR', 'cheekL'] as const; export type Part = (typeof PARTS)[number];
/** Where a part lies on the cover: from left to right and from below to above, in the measure of the drawing. */
export type Box = readonly [left: number, low: number, right: number, high: number];
/** The parts a face has, and a place on its cover where there is nothing but paper. */
export type Drawn = Partial<Record<Part, Box>> & { readonly paper: readonly [number, number]; /** How far round a part its line reaches. */ readonly more?: number };
export const FACES: Record<string, Drawn> = {
  lubo: { paper: [0.4, 2.2], eyeR: [2.63, -1.2, 4.37, 5.24], eyeL: [-3.51, -1.37, -1.85, 5.07], mouth: [-1.3, -1.86, 1.92, 0.12], browR: [3.47, 4.15, 4.67, 5.7], browL: [-3.85, 4.01, -2.66, 5.5] },
  bordo: { paper: [0.1, -4.4], eyeR: [1.86, -7.06, 4.39, -1.99], eyeL: [-4.25, -7.19, -1.72, -2.13], mouth: [-1.19, -7.86, 1.52, -6.04], browR: [3.07, -1.89, 4.15, -0.55], browL: [-4.32, -2.14, -3.27, -0.82], cheekR: [4.8, -7.6, 6.21, -6.19], cheekL: [-5.78, -8.12, -4.37, -6.7] },
  green: { paper: [-0.1, -2.2], eyeR: [1.8, -4.34, 5.1, -1.01], eyeL: [-5.28, -4.47, -1.96, -1.15], mouth: [-1.62, -5.14, 1.45, -3.35], browR: [2.49, -0.63, 4.42, 0.34], browL: [-4.55, -0.75, -2.75, 0.27] },
  white: { paper: [-1.4, 4.3], more: 0.1, eyeL: [-4.29, 1.6, -2.46, 6.7], mouth: [-1.77, 1.05, 1.03, 2.75] },
};
/** What a loose piece of the face belongs to: lashes and lids go with their eye. */
export function partOf(face: Drawn, [left, low, right, high]: Box): number {
  const [x, y] = [(left + right) / 2, (low + high) / 2]; for (const name of ['eyeR', 'eyeL'] as const) { const eye = face[name]; if (eye && Math.abs(left - eye[0]) < 0.12 && Math.abs(right - eye[2]) < 0.12 && y > eye[1] && y < eye[3]) return PARTS.indexOf(name) + 1; } const inside = (box: Box | undefined, more = 0.02) => !!box && x > box[0] - more && x < box[2] + more && y > box[1] - 0.02 && y < box[3] + 0.02;
  for (const name of ['browR', 'browL', 'cheekR', 'cheekL', 'mouth', 'eyeR', 'eyeL'] as const) if (inside(face[name])) return PARTS.indexOf(name) + 1;
  for (const name of ['eyeR', 'eyeL'] as const) if (inside(face[name], 0.9)) return PARTS.indexOf(name) + 1; return 0;
}

/** Everything a face can do. One is as it is drawn; what is added is in parts of its own size. */
export type Mien = { /** How far the eyes are open, how wide, how their line bends, and where they look. */ open: number; wide: number; arc: number; x: number; y: number; /** How far the left eye is shut by itself. */ wink: number;
  /** The mouth: how wide, how tall, how its ends go up, where it goes and how it leans. */ mouth: number; tall: number; smile: number; mx: number; my: number; lean: number;
  /** The brows: up, their inner ends up, and one more than the other. */ brow: number; worry: number; doubt: number; cheek: number };
const CALM: Mien = { open: 1, wide: 1, arc: 0, x: 0, y: 0, wink: 0, mouth: 1, tall: 1, smile: 0, mx: 0, my: 0, lean: 0, brow: 0, worry: 0, doubt: 0, cheek: 1 };
export const MIENS = {
  calm: {},
  glad: { mouth: 1.1, tall: 1.14, smile: 0.1, brow: 0.25, cheek: 1.08 },
  laugh: { open: 0.15, wide: 1.12, arc: -0.34, mouth: 1.24, tall: 1.72, my: -0.12, brow: 0.7, cheek: 1.3 },
  surprise: { open: 1.17, wide: 1.1, mouth: 0.64, tall: 2.1, my: -0.34, brow: 1.15, worry: 0.1, cheek: 0.9 },
  wonder: { open: 1.12, wide: 1.06, y: 0.1, mouth: 0.72, tall: 1.34, my: -0.05, brow: 0.8, cheek: 1.1 },
  will: { open: 0.8, wide: 1.03, mouth: 1.08, tall: 0.84, brow: -0.35, worry: -0.42 },
  joy: { open: 1.06, wide: 1.04, mouth: 1.22, tall: 1.62, my: -0.14, smile: 0.12, brow: 0.8, cheek: 1.2 },
  fright: { open: 1.2, wide: 1.06, mouth: 1.2, tall: 1.86, smile: -0.32, my: -0.2, brow: 0.9, worry: 0.75 },
  shut: { open: 0.07, wide: 1.14, arc: 0.1, mouth: 0.92, tall: 0.62, brow: -0.6, worry: -0.2 },
  sleep: { open: 0.075, wide: 1.05, arc: 0.2, mouth: 0.62, tall: 0.72, brow: -0.2 },
  yawn: { open: 0.09, wide: 1.08, arc: -0.12, mouth: 0.86, tall: 2.5, my: -0.55, brow: 0.7, worry: 0.3 },
  love: { open: 0.42, wide: 1.1, arc: -0.26, mouth: 1.12, tall: 1.3, smile: 0.14, brow: 0.6, worry: 0.3, cheek: 1.62 },
  think: { open: 0.92, x: 0.2, y: 0.12, mouth: 0.66, tall: 0.7, mx: 0.26, lean: 0.16, brow: 0.35, doubt: 0.8 },
  dizzy: { open: 0.52, wide: 1.06, mouth: 0.94, tall: 0.9, smile: -0.3, brow: 0.5, worry: 0.7 },
  wink: { wink: 1, open: 1.04, mouth: 1.16, tall: 1.3, lean: 0.1, smile: 0.12, brow: 0.5, doubt: 0.3, cheek: 1.24 },
} satisfies Record<string, Partial<Mien>>;
export type MienName = keyof typeof MIENS; const KEYS = Object.keys(CALM) as (keyof Mien)[];

export class Face {
  private readonly at = Object.fromEntries(KEYS.map((key) => [key, new Spring(CALM[key], key === 'open' || key === 'wink' ? 420 : 250, key === 'open' || key === 'wink' ? 34 : 21)])) as Record<keyof Mien, Spring>;
  now: MienName = 'calm'; /** How much it speaks, and how much its mouth trembles. */ talks = 0; private talk = new Spring(0, 120, 18); private time = 0; /** Where it looks besides. */ gaze: [number, number] = [0, 0];
  /** For each part: how it is pulled and where it goes; and how it leans and bends, and whether it does anything at all. */ readonly pull = new Float32Array(PARTS.length * 4).fill(1); readonly bend = new Float32Array(PARTS.length * 4);
  private put(i: number, wide: number, tall: number, x: number, y: number, lean = 0, arc = 0) { const off = Math.abs(wide - 1) + Math.abs(tall - 1) + (Math.abs(x) + Math.abs(y)) * 0.7 + Math.abs(arc) + Math.abs(lean) > 0.014 ? 1 : 0; this.pull.set([wide, tall, x, y], i * 4); this.bend.set([lean, arc, 0, off], i * 4); }
  step(dt: number, mien: MienName, blink: number, how = 1) {
    this.now = mien; this.time += dt; const goal: Partial<Mien> = MIENS[mien]; const v = {} as Mien; for (const key of KEYS) v[key] = this.at[key].step(dt, mix(CALM[key], goal[key] ?? CALM[key], how));
    const { time, gaze } = this; const say = this.talk.step(dt, this.talks); const chat = say * (0.5 + 0.5 * Math.sin(time * 23) * Math.sin(time * 9.1 + 1)); const shake = mien === 'laugh' ? 0.16 * Math.sin(time * 38) : mien === 'fright' ? 0.1 * Math.sin(time * 52) : 0; const swim = mien === 'dizzy' ? Math.sin(time * 5.4) : 0;
    ([1, -1] as const).forEach((side, i) => { const shut = clamp(Math.max(blink, side < 0 ? v.wink : 0)); this.put(i, v.wide * (1 + 0.1 * shut), Math.max(0.055, v.open * (1 - shut * 0.94) + swim * side * 0.2), v.x + gaze[0], v.y + gaze[1], swim * side * 0.12, v.arc + shut * (side < 0 && v.wink > 0.3 ? -0.3 : 0.06)); });
    this.put(2, v.mouth * (1 - 0.12 * chat), Math.max(0.3, v.tall * (1 + 0.62 * chat + shake)), v.mx + gaze[0] * 0.5, v.my - 0.16 * chat + gaze[1] * 0.3, v.lean + swim * 0.1, v.smile);
    ([1, -1] as const).forEach((side, i) => this.put(3 + i, 1, 1, gaze[0] * 0.6, v.brow * 0.62 + v.doubt * (side > 0 ? 0.55 : -0.2) + gaze[1] * 0.6 + shake * 0.4, -side * v.worry * 24 * RAD)); for (const i of [5, 6]) this.put(i, v.cheek, v.cheek, 0, 0.1 * (v.cheek - 1));
    // Eyes and mouth are holes in one cover: they close together, or the cover between them would be pulled across the one that stays open.
    if (this.bend[3] + this.bend[7] + this.bend[11] > 0) for (const i of [0, 1, 2]) this.bend[i * 4 + 3] = 1;
  }
}
/** The places of the parts, middle and half their size, as the painter wants them. What a face does not have lies where nothing is. */
export const places = (face: Drawn): Float32Array => new Float32Array(PARTS.flatMap((name) => { const box = face[name]; return box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, (box[2] - box[0]) / 2, (box[3] - box[1]) / 2] : [0, 900, 0.01, 0.01]; }));
