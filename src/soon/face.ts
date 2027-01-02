/**
 * What a face says. Of an eye only two things ever move: its lids, which open
 * and shut, and the hollow in its middle, which is drawn aside a little in the
 * soft eye when somebody looks elsewhere. The eye itself never becomes larger
 * or smaller, and is never bent. The inside of each eye, its hollow and the
 * colours of its lids are cut out of the drawings of the four; how an eye
 * stands out of the cover is in hollow.ts. A mouth opens a little; brows and
 * cheeks stay as they are drawn.
 */
import { clamp, mix, smooth } from './math.ts';
import { Spring } from './time.ts';

/** The parts of a face, in the order the painter counts them. The right is the right as one looks at it. */
export const PARTS = ['eyeR', 'eyeL', 'mouth', 'browR', 'browL', 'cheekR', 'cheekL'] as const; export type Part = (typeof PARTS)[number];
/** Where a part lies on the cover: from left to right and from below to above, in the measure of the drawing. */
export type Box = readonly [left: number, low: number, right: number, high: number];
/** One eye: the middle of its picture and how far that reaches, how wide and high it is inside, where its hollow is at rest, and how far its lids are shut as it is drawn. */
export type Eye = { box: readonly [x: number, y: number, wide: number, high: number]; inner: readonly [wide: number, high: number]; hollow: readonly [x: number, y: number]; rest: readonly [up: number, low: number]; /** How the edge of its upper and its lower lid lean. */ lean: readonly [up: number, low: number] };
type RGB = readonly [number, number, number];
export type Drawn = Partial<Record<Part, Box>> & {
  readonly paper: readonly [number, number]; /** How far round a part its line reaches. */ readonly more?: number; readonly tile: number; readonly eyes: readonly [right: Eye | null, left: Eye]; /** How large the picture of a hollow is, and how far it can go from its place. */ readonly hollow: readonly [wide: number, high: number]; readonly roam: readonly [x: number, y: number];
  /** The edge of a lid is a roof, as high as this, or straight; how wide its line is, and how far both are shut in the look of love. */ readonly lid: { roof: number; line: number; love: readonly [up: number, low: number]; /** How far each of them can go. Where the edges are roofs they meet at both sides first, and what is left between them is the brand's sparkle: such an eye is never shut further than that. */ most?: number }; readonly white: RGB; readonly skin: RGB; readonly dark: RGB; readonly ink: RGB };
export const FACES: Record<string, Drawn> = {
  lubo: { paper: [0.4, 2.2], eyeR: [2.63, -1.2, 4.37, 5.24], eyeL: [-3.51, -1.37, -1.85, 5.07], mouth: [-1.3, -1.86, 1.92, 0.12], browR: [3.47, 4.15, 4.67, 5.7], browL: [-3.85, 4.01, -2.66, 5.5], tile: 0, hollow: [0.282, 1.016], roam: [0.29, 1.08], lid: { roof: 0.72, line: 0.052, love: [0.785, 0.785], most: 0.785 }, white: [255, 232, 178], skin: [255, 208, 101], dark: [255, 203, 90], ink: [255, 178, 6],
    eyes: [{ box: [3.456, 2.033, 0.947, 3.414], inner: [0.796, 3.171], hollow: [3.507, 1.96], rest: [0, 0], lean: [0, 0] }, { box: [-2.689, 1.848, 0.954, 3.408], inner: [0.801, 3.165], hollow: [-2.66, 1.83], rest: [0.785, 0.785], lean: [0, 0] }] },
  bordo: { paper: [0.1, -4.4], eyeR: [1.86, -7.06, 4.39, -1.99], eyeL: [-4.25, -7.19, -1.72, -2.13], mouth: [-1.19, -7.86, 1.52, -6.04], browR: [3.07, -1.89, 4.15, -0.55], browL: [-4.32, -2.14, -3.27, -0.82], cheekR: [4.8, -7.6, 6.21, -6.19], cheekL: [-5.78, -8.12, -4.37, -6.7], tile: 1, hollow: [0.51, 0.897], roam: [0.36, 0.76], lid: { roof: 0, line: 0.085, love: [0.46, 0.30] }, white: [243, 228, 231], skin: [226, 140, 156], dark: [212, 122, 141], ink: [208, 118, 138],
    eyes: [{ box: [3.119, -4.529, 1.434, 2.693], inner: [1.11, 2.371], hollow: [3.134, -4.49], rest: [0.235, 0.115], lean: [0.12, 0.17] }, { box: [-2.998, -4.647, 1.445, 2.683], inner: [1.12, 2.361], hollow: [-3.05, -4.67], rest: [0.235, 0.115], lean: [-0.12, -0.17] }] },
  green: { paper: [-0.1, -2.2], eyeR: [1.8, -4.34, 5.1, -1.01], eyeL: [-5.28, -4.47, -1.96, -1.15], mouth: [-1.62, -5.14, 1.45, -3.35], browR: [2.49, -0.63, 4.42, 0.34], browL: [-4.55, -0.75, -2.75, 0.27], tile: 2, hollow: [0.474, 0.481], roam: [0.56, 0.54], lid: { roof: 0, line: 0.11, love: [0.42, 0.34] }, white: [254, 244, 235], skin: [255, 184, 122], dark: [250, 164, 92], ink: [244, 128, 34],
    eyes: [{ box: [3.435, -2.656, 1.846, 1.768], inner: [1.466, 1.466], hollow: [3.42, -2.686], rest: [0.10, 0.165], lean: [-0.03, 0] }, { box: [-3.645, -2.788, 1.846, 1.762], inner: [1.466, 1.466], hollow: [-3.62, -2.81], rest: [0.10, 0.165], lean: [0.03, 0] }] },
  white: { paper: [-1.4, 4.3], more: 0.1, eyeL: [-4.29, 1.6, -2.46, 6.7], mouth: [-1.77, 1.05, 1.03, 2.75], tile: 3, hollow: [0.327, 1.035], roam: [0.29, 0.74], lid: { roof: 0, line: 0.075, love: [0.48, 0.32] }, white: [224, 232, 253], skin: [190, 206, 250], dark: [172, 191, 245], ink: [166, 186, 243],
    eyes: [null, { box: [-3.41, 4.169, 1.087, 2.749], inner: [0.841, 2.463], hollow: [-3.27, 4.318], rest: [0.15, 0.155], lean: [0.10, -0.10] }] },
};
/** What a loose piece of the face belongs to: lashes and lids go with their eye. */
export function partOf(face: Drawn, [left, low, right, high]: Box): number {
  const [x, y] = [(left + right) / 2, (low + high) / 2]; for (const name of ['eyeR', 'eyeL'] as const) { const eye = face[name]; if (eye && Math.abs(left - eye[0]) < 0.12 && Math.abs(right - eye[2]) < 0.12 && y > eye[1] && y < eye[3]) return PARTS.indexOf(name) + 1; } const inside = (box: Box | undefined, more = 0.02) => !!box && x > box[0] - more && x < box[2] + more && y > box[1] - 0.02 && y < box[3] + 0.02;
  for (const name of ['browR', 'browL', 'cheekR', 'cheekL', 'mouth', 'eyeR', 'eyeL'] as const) if (inside(face[name])) return PARTS.indexOf(name) + 1;
  for (const name of ['eyeR', 'eyeL'] as const) if (inside(face[name], 0.9)) return PARTS.indexOf(name) + 1; return 0;
}

/** What a face can do. Lids: at nothing they are as drawn, at one shut, and at minus one as far open as they go. */
export type Mien = { up: number; low: number; /** One eye more than the other. */ more: number; /** One of them alone. */ wink: number; /** How far both are shut as in love. */ love: number; /** Shut, their edge is a roof, or, less than nothing, hangs. */ bend: number; /** Where it looks: to the side and up, as far as a hollow can go. */ x: number; y: number; /** How much its hollows go round by themselves, and how much they tremble. */ swim: number; shake: number; /** How wide and how high the mouth is. */ mouth: number; tall: number };
const CALM: Mien = { up: 0, low: 0, more: 0, wink: 0, love: 0, bend: 0, x: 0, y: 0, swim: 0, shake: 0, mouth: 1, tall: 1 };
export const MIENS = {
  calm: {}, glad: { low: 0.16, mouth: 1.04, tall: 1.08 }, joy: { up: -0.5, low: 0.24, mouth: 1.06, tall: 1.2 }, laugh: { up: 1, low: 1, bend: 1, mouth: 1.06, tall: 1.22 }, love: { love: 1, mouth: 1.05, tall: 1.1 },
  surprise: { up: -1, low: -1, y: 0.1, mouth: 0.84, tall: 1.2 }, wonder: { up: -1, low: -0.5, y: 0.8, mouth: 0.88, tall: 1.08 }, will: { up: 0.3, low: 0.15, y: -0.04, mouth: 1.02, tall: 0.86 }, fright: { up: -1, low: -1, shake: 1, mouth: 1.03, tall: 1.16 },
  shut: { up: 1, low: 1, mouth: 0.94, tall: 0.74 }, sleep: { up: 1, low: 1, bend: -1, mouth: 0.86, tall: 0.82 }, yawn: { up: 1, low: 1, bend: -0.5, mouth: 0.95, tall: 1.28 }, tired: { up: 0.6, low: 0.1, y: -0.2, mouth: 0.94, tall: 0.86 },
  think: { up: 0.22, low: 0.1, more: 0.24, x: 0.62, y: 0.66, mouth: 0.84, tall: 0.86 }, dizzy: { up: 0.2, low: 0.16, swim: 1, mouth: 0.95, tall: 0.92 }, wink: { wink: 1, low: 0.14, mouth: 1.05, tall: 1.12 }, sly: { up: 0.42, low: 0.3, x: 0.5, mouth: 1.04, tall: 0.94 },
} satisfies Record<string, Partial<Mien>>;
export type MienName = keyof typeof MIENS; const KEYS = Object.keys(CALM) as (keyof Mien)[]; const LIDS = new Set<keyof Mien>(['up', 'low', 'wink', 'love', 'more']);
/** Whoever is tired, asleep or in love does with their lids what others do quickly in their own time: as fast as this, and the rest of them at one. */
const HEAVY: Partial<Record<MienName, number>> = { sleep: 0.42, tired: 0.55, yawn: 0.6, love: 0.62, think: 0.8 };
/** A lid falls much faster than it comes up again. The upper one goes first and furthest, and the lower one comes after it. */
const LASH = { shuts: [90, 72], opens: [21, 25] } as const;
/** From how it is drawn towards open or shut. */
const lid = (rest: number, v: number, most: number) => (v < 0 ? rest * (1 + Math.max(-1, v)) : rest + (most - rest) * Math.min(1, v));

/** How much of what a mouth would do it does: it stays the one that is drawn. */
const MOUTH = 0.55;
export class Face {
  private readonly at = Object.fromEntries(KEYS.map((key) => [key, new Spring(CALM[key], key === 'low' ? 330 : LIDS.has(key) ? 420 : key === 'x' || key === 'y' ? 330 : 240, key === 'low' ? 32 : LIDS.has(key) ? 35 : key === 'x' || key === 'y' ? 31 : 22)])) as Record<keyof Mien, Spring>; /** How far each eye is shut for a moment, besides how it looks: its upper and its lower lid. */ private readonly shuts = [0, 0, 0, 0].map(() => new Spring(0));
  now: MienName = 'calm'; /** How much it speaks. */ talks = 0; private talk = new Spring(0, 120, 18); private time = 0; /** Where it looks besides, as far as a hollow can go. */ gaze: [number, number] = [0, 0]; private readonly drawn: Drawn;
  /** For each eye: how far the upper and the lower lid are shut, how their edge is bent, and how much the lower one lies above. */ readonly lids = new Float32Array(8); /** Where the middle of each hollow is. */ readonly hollows = new Float32Array(4); /** How wide and how high the mouth is, and where it goes. */ readonly mouth = new Float32Array([1, 1, 0, 0]);
  /** Where its parts lie. */ get shape(): Drawn { return this.drawn; }
  constructor(drawn: Drawn = FACES.lubo) { this.drawn = drawn; this.step(0, 'calm', 0); }
  /** `blink` is how far both eyes should be shut for now, from nothing to one, and `pace` how quickly they do that: their lids go there by themselves. */
  step(dt: number, mien: MienName, blink: number, pace = 1) {
    this.now = mien; this.time += dt; const goal: Partial<Mien> = MIENS[mien]; const v = {} as Mien; const slow = HEAVY[mien] ?? 1; for (const key of KEYS) v[key] = this.at[key].step(LIDS.has(key) ? dt * slow : dt, goal[key] ?? CALM[key]);
    const { time, gaze, drawn } = this; const say = this.talk.step(dt, this.talks); const chat = say * (0.5 + 0.5 * Math.sin(time * 23) * Math.sin(time * 9.1 + 1));
    drawn.eyes.forEach((eye, i) => {
      if (!eye) return; const side = i ? -1 : 1; const winks = side < 0 || !drawn.eyes[0] ? goal.wink ?? 0 : 0; const [shut, shut_] = [0, 1].map((k) => { const one = this.shuts[i * 2 + k]; const to = Math.max(blink, winks); return clamp(one.soft(dt, to, LASH[to > one.x ? 'shuts' : 'opens'][k] * pace)); });
      const { most = 1 } = drawn.lid; let up = lid(eye.rest[0], v.up + side * v.more, most); let low = lid(eye.rest[1], v.low, most); up = mix(up, drawn.lid.love[0], v.love); low = mix(low, drawn.lid.love[1], v.love); /* The upper lid goes along with where the hollow looks: down with it, and out of its way. */ const sees = clamp(v.y + gaze[1], -1, 1); up = sees < 0 ? mix(up, Math.max(up, most), -0.2 * sees) : up * (1 - 0.6 * sees * smooth(0.6, 0.3, up)); up = mix(up, most, shut); low = mix(low, most, shut_); /* Which way their edge goes, and which of them lies above, changes little by little: whoever blinks at rest must not see one lid leap over the other. */ const bend = drawn.lid.roof ? v.bend : mix(v.bend, mix(-0.15, 0.8, smooth(0.05, 0.55, v.wink)), shut);
      // Eyes that keep a sparkle between their lids say with its place what others say with a bent edge: it lies higher in a laugh, and lower in sleep. The hollow stays where it looks until the lids touch it, and they take it to their middle.
      const closed = drawn.lid.most ? smooth(0.6, 0.99, Math.min(up, low) / most) : 0; const moved = 0.07 * clamp(v.bend, -1, 1) * closed; this.lids.set([clamp(up - moved), clamp(low + moved), bend, drawn.lid.roof ? smooth(-0.15, -0.75, bend) : smooth(0, 0.4, bend)], i * 4);
      // It goes about inside of the eye, and never leaves it.
      const a = time * 7.4 * side; let [x, y] = [v.x + gaze[0] + v.swim * 0.8 * Math.cos(a) + v.shake * 0.12 * Math.sin(time * 61), v.y + gaze[1] - 0.16 * shut + v.swim * 0.7 * Math.sin(a) + v.shake * 0.1 * Math.sin(time * 47 + 1)]; const far = Math.hypot(x, y); if (far > 1) { x /= far; y /= far; } /* And what is seen between shut lids is the middle of it, whole. */ x *= 1 - closed; y = mix(y, (moved * eye.inner[1]) / drawn.roam[1], closed); const [px, py] = [0, 1].map((k) => { const most = (eye.inner[k] - drawn.hollow[k] * 0.72) / 2; return clamp(eye.hollow[k] + [x, y][k] * drawn.roam[k], eye.box[k] - most, eye.box[k] + most); }); this.hollows.set([px, py], i * 2);
    });
    this.mouth.set([clamp(1 + (v.mouth * (1 - 0.05 * chat) - 1) * MOUTH, 0.92, 1.05), clamp(1 + (v.tall * mix(1, 0.86 + 0.36 * chat, say) - 1) * MOUTH + (mien === 'laugh' ? 0.018 * Math.sin(time * 21) : 0), 0.86, 1.15), 0, 0]);
  }
  /** For whoever is seen for the first time: at once as it should be. */
  /** Their lids were down a moment ago, as in a blink, and go up now. */
  opens() { for (const one of this.shuts) { one.x = 0.85; one.v = 0; } }
  settle(mien: MienName = 'calm') { for (let i = 0; i < 60; i++) this.step(0.03, mien, 0); this.time = 0; }
}
/** The places of the parts, middle and half their size, as the painter wants them. What a face does not have lies where nothing is. */
export const places = (face: Drawn): Float32Array => new Float32Array(PARTS.flatMap((name) => { const box = face[name]; return box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, (box[2] - box[0]) / 2, (box[3] - box[1]) / 2] : [0, 900, 0.01, 0.01]; }));
