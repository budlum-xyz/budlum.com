/**
 * The signs of the brand, measured from its own drawings on a paper of a
 * hundred: what is closed has a line round it, the sparkle and what is cut
 * from it has that line outside its edge, so that the edge keeps its arcs.
 * Pressed, the five large ones are the same drawing in flat planes, the way
 * the stones of the second drawing are to those of the first.
 */
import { curves, type P } from './shapes.ts';

export type Sign = {
  /** Closed outlines, filled and with a line round them, those behind first. */ body?: readonly string[];
  /** Lines that end. */ line?: readonly string[];
  /** Filled as it is, without a line. */ full?: string;
  /** The line stands outside the edge. */ outside?: boolean;
  /** How thick the line is. */ wide?: number;
};
const K = 0.5522847498; const RAD = Math.PI / 180;
const n = (v: number) => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? '0' : String(r); };
const turned = (points: readonly P[], degrees: number, x: number, y: number, size = 1): P[] => { const [c, s] = [Math.cos(degrees * RAD) * size, Math.sin(degrees * RAD) * size]; return points.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]); };

/** A box with round corners about the middle: above left, above right, below right, below left. */
function box(w: number, h: number, r: number | readonly [number, number, number, number]): P[] {
  const [a, b, c, d] = typeof r === 'number' ? [r, r, r, r] : r; const x = w / 2; const y = h / 2; const out: P[] = [[-x + a, -y]];
  const to = (px: number, py: number) => { const [qx, qy] = out[out.length - 1]; out.push([qx + (px - qx) / 3, qy + (py - qy) / 3], [px - (px - qx) / 3, py - (py - qy) / 3], [px, py]); };
  const round = (one: P, two: P, end: P) => { out.push(one, two, end); };
  to(x - b, -y); round([x - b + b * K, -y], [x, -y + b - b * K], [x, -y + b]); to(x, y - c); round([x, y - c + c * K], [x - c + c * K, y], [x - c, y]);
  to(-x + d, y); round([-x + d - d * K, y], [-x, y - d + d * K], [-x, y - d]); to(-x, -y + a); round([-x, -y + a - a * K], [-x + a - a * K, -y], [-x + a, -y]);
  return out;
}
const place = (points: readonly P[], degrees = 0, x = 50, y = 50, size = 1) => curves(turned(points, degrees, x, y, size));

/** The arcs of the sparkle: a tip, then ten twelfths inwards to the next tip. `reach` is from the middle to a tip. */
function sparkle(reach: number, tips: readonly number[], x = 50, y = 50, turn = 0): string {
  const s = reach / 12; const at = (a: number, b: number, i: number): P => { const w = (i * 90 + turn) * RAD; return [x + (a * Math.cos(w) - b * Math.sin(w)) * s, y + (a * Math.sin(w) + b * Math.cos(w)) * s]; };
  const out: P[] = []; const first = tips[0];
  out.push(at(-1, -11, first));
  tips.forEach((tip, k) => {
    out.push(at(-1, -11 - K, tip), at(-K, -12, tip), at(0, -12, tip), at(K, -12, tip), at(1, -11 - K, tip), at(1, -11, tip));
    const next = tips[(k + 1) % tips.length]; const gap = (next - tip + 4) % 4 || 4;
    if (gap === 1) out.push(at(1, -11 + 10 * K, tip), at(11 - 10 * K, -1, tip), at(11, -1, tip));
    // Where an arm is missing, its edge goes straight to the next one.
    else if (gap === 2) { const [p, q] = [at(1, -11, tip), at(-1, -11, next)]; out.push([p[0] + (q[0] - p[0]) / 3, p[1] + (q[1] - p[1]) / 3], [q[0] - (q[0] - p[0]) / 3, q[1] - (q[1] - p[1]) / 3], q); }
  });
  return curves(out);
}
/** A straight way through points, with its corners round. */
function way(points: readonly P[], radius: number | readonly number[], closed = true): string {
  let d = ''; const many = points.length; const r = (i: number) => (typeof radius === 'number' ? radius : radius[i % radius.length]);
  points.forEach((p, i) => {
    if (!closed && (i === 0 || i === many - 1)) { d += `${i ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`; return; }
    const a = points[(i + many - 1) % many]; const b = points[(i + 1) % many]; const [la, lb] = [Math.hypot(a[0] - p[0], a[1] - p[1]), Math.hypot(b[0] - p[0], b[1] - p[1])];
    const cos = ((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / (la * lb); const half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2; const cut = Math.min(r(i) / Math.tan(half), la / 2, lb / 2); const real = cut * Math.tan(half);
    const from: P = [p[0] + ((a[0] - p[0]) / la) * cut, p[1] + ((a[1] - p[1]) / la) * cut]; const to: P = [p[0] + ((b[0] - p[0]) / lb) * cut, p[1] + ((b[1] - p[1]) / lb) * cut];
    // The handles of an arc of less than a half turn.
    const k = (4 / 3) * Math.tan((Math.PI - 2 * half) / 4) * real; const h = (one: P, end: P, length: number): P => { const l = Math.hypot(end[0] - one[0], end[1] - one[1]) || 1; return [one[0] + ((end[0] - one[0]) / l) * length, one[1] + ((end[1] - one[1]) / l) * length]; };
    const [c1, c2] = [h(from, p, k), h(to, p, k)]; d += `${i ? 'L' : 'M'}${n(from[0])} ${n(from[1])}`; if (real > 0.01) d += `C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(to[0])} ${n(to[1])}`;
  });
  return closed ? `${d}Z` : d;
}
const circle = (x: number, y: number, r: number) => place(box(2 * r, 2 * r, r), 0, x, y);
const TEETH = way([0, 1, 2, 3, 4, 5].flatMap((i) => turned([[-11.3, -25.9], [-11.3, -41.6], [11.3, -41.6], [11.3, -25.9]], i * 60, 50, 50)), [0.8, 6.8, 6.8, 0.8]);

const LENS = place(box(69.6, 69.6, 20), 31, 50, 45.6); const NEEDLE = 'M31.3 73.8L19.4 93.5';
const JUG = 'M22 7H71C72.8 7 73.6 7.9 73.6 9.6V46.6C73.6 50.4 71.8 52 68.6 52H31.4C28.2 52 26.4 50.4 26.4 46.6V17.4L20.2 10C18.9 8.2 19.6 7 22 7Z';
const FOOT = 'M28.4 52H71.6C77.6 53 80.9 56.9 81.4 62.4L83.6 89.8C83.7 92.2 82.4 93.4 80.2 93.4H19.8C17.6 93.4 16.3 92.2 16.4 89.8L18.6 62.4C19.1 56.9 22.4 53 28.4 52Z';
const PORT = 'M23 12H50V65H19V16C19 13.4 20.4 12 23 12Z'; const PORT2 = 'M50 12H77C79.6 12 81 13.4 81 16V65H50Z'; const PLUG = place(box(85.4, 23.5, 6), 0, 50, 76.75);
const SPINE = 'M22 7V93C15.6 92 12 88.2 12 82V18C12 11.8 15.6 8 22 7Z'; const COVER = 'M22 7H77C83.6 7 88 11.4 88 18V82C88 88.6 83.6 93 77 93H22Z';
/** The ring of the eye, its two ends, and the tail of the word: they meet it in the arcs of the sparkle. */
const EYE = 'M20.2 51.2C18.2 51 17.2 49.6 18 48C18.5 47 19.6 46.8 21 46.5C27.6 45 33 41.6 37.8 36.9C41.4 33.4 45.2 31.6 50 31.6C54.8 31.6 58.6 33.4 62.2 36.9C67 41.6 72.4 45 79 46.5C80.4 46.8 81.5 47 82 48C82.8 49.6 81.8 51 79.8 51.2';
const LID = `${EYE}C73 52.5 67.2 56 62.2 60.9C58.6 64.4 54.8 66.2 50 66.2C45.2 66.2 41.4 64.4 37.8 60.9C32.8 56 27 52.5 20.2 51.2Z`;
const HOLE = circle(50, 48.9, 13.1);
const SHUT = 'M20.4 46.6H36.9C36.9 47.4 36.8 48.1 36.8 48.9C36.8 56.2 42.7 62.1 50 62.1C57.3 62.1 63.2 56.2 63.2 48.9C63.2 48.1 63.1 47.4 63.1 46.6H79.6C81.4 46.6 82.4 47.6 82.2 49C82 50.4 81 51 79.8 51.2C73 52.5 67.2 56 62.2 60.9C58.6 64.4 54.8 66.2 50 66.2C45.2 66.2 41.4 64.4 37.8 60.9C32.8 56 27 52.5 20.2 51.2C19 51 18 50.4 17.8 49C17.6 47.6 18.6 46.6 20.4 46.6Z';
const WORD = 'M51 22.6C63.6 22.6 73.8 32.8 73.8 45.4C73.8 58 63.6 68.2 51 68.2C48.2 68.2 46.2 67.9 43.6 67.1C35.8 64.6 26.8 64.9 19.6 67.4C17.4 68.1 15.4 67.2 14.7 65.4C14.1 63.7 14.7 62.2 16.4 60.9C23.4 55.4 27.6 47.6 29.4 39.6C31.7 29.6 40.6 22.6 51 22.6Z';
const SPARK = 'M50 2C52.2 2 54 3.8 54 6C54 30.3 69.7 46 94 46C96.2 46 98 47.8 98 50C98 52.2 96.2 54 94 54C69.7 54 54 69.7 54 94C54 96.2 52.2 98 50 98C47.8 98 46 96.2 46 94C46 69.7 30.3 54 6 54C3.8 54 2 52.2 2 50C2 47.8 3.8 46 6 46C30.3 46 46 30.3 46 6C46 3.8 47.8 2 50 2Z';

/** The arrow that sends: half a sparkle, and the arm it leaves on. */
function arrow(r: number): string {
  const t = r / 12; const e = 11 * t; const f = (a: number, b: number): P => [50 + a, 50 + b]; const right = sparkle(r, [0, 1, 2]);
  const back = [f(-t, e - (e - t) / 3), f(-t, t + (e - t) / 3), f(-t, t), f(-5 * t, t), f(-e + 3 * t, t), f(-e, t), f(-e - t * K, t), f(-12 * t, t * K), f(-12 * t, 0), f(-12 * t, -t * K), f(-e - t * K, -t), f(-e, -t), f(-e + 3 * t, -t), f(-5 * t, -t), f(-t, -t), f(-t, -t - (e - t) / 3), f(-t, -e + (e - t) / 3), f(-t, -e)];
  let d = right.slice(0, right.lastIndexOf('C')); for (let i = 0; i + 2 < back.length; i += 3) d += `C${back.slice(i, i + 3).map((p) => `${n(p[0])} ${n(p[1])}`).join(' ')}`;
  return `${d}Z`;
}

const MADE = {
  /* The five of the rail. */
  sparkle: { body: [sparkle(43, [0, 1, 2, 3])], outside: true, wide: 4 },
  lens: { body: [LENS], line: [NEEDLE], wide: 4 },
  blender: { body: [JUG, FOOT], wide: 4 },
  usb: { body: [PORT, PORT2, PLUG], wide: 4 },
  book: { body: [SPINE, COVER], wide: 4 },
  /* What is cut from the sparkle. */
  cross: { body: [sparkle(43, [0, 1, 2, 3], 50, 50, 45)], outside: true, wide: 4 },
  next: { body: [sparkle(43, [0, 1, 2], 38, 50)], outside: true, wide: 4 },
  send: { body: [arrow(43)], outside: true, wide: 4 },
  tip: { line: ['M38 14C38.4 33.4 50.6 45.7 70 46.2C72.2 46.2 74 47.8 74 50C74 52.2 72.2 53.8 70 53.8C50.6 54.3 38.4 66.6 38 86'], wide: 5 },
  swap: { line: ['M47.4 8.4C40 24.6 29.4 32.4 12.4 36.6C7.6 37.6 7.6 42.6 12.4 43.8C29.4 47.8 40 55.6 47.4 71', 'M53.6 26C61 42.2 71.6 50 88.6 54.2C93.4 55.2 93.4 60.2 88.6 61.4C71.6 65.4 61 73.2 53.6 88.6'], wide: 4 },
  /* His eye, the word with its tail, and the lid: the same eye without its upper half. */
  eye: { full: `${LID}${HOLE}` },
  shut: { full: SHUT },
  word: { full: `${WORD}${circle(50.2, 45.4, 14.2)}` },
  /* The small ones. */
  bell: { body: ['M39.8 82C39.8 87.8 44.3 91.6 50 91.6C55.7 91.6 60.2 87.8 60.2 82Z', 'M50 9.4C63.4 9.4 76.9 20.4 76.9 41V44C76.9 51 78.6 54.8 84.2 58.4C89.6 61.9 91.6 65.8 91.6 70.6C91.6 77 86.8 82 80 82H20C13.2 82 8.4 77 8.4 70.6C8.4 65.8 10.4 61.9 15.8 58.4C21.4 54.8 23.1 51 23.1 44V41C23.1 20.4 36.6 9.4 50 9.4Z'], wide: 4 },
  gear: { body: [TEETH, circle(50, 50, 18.6)], wide: 4 },
  pencil: { body: [curves(turned([[-15.4, 24], [-15.4, 10], [-15.4, -26], [-15.4, -34], [-15.4, -36.8], [-13.2, -39], [-10.4, -39], [-4, -39], [4, -39], [10.4, -39], [13.2, -39], [15.4, -36.8], [15.4, -34], [15.4, -26], [15.4, 10], [15.4, 24], [15.4, 27.4], [12.2, 32], [6.2, 36.2], [0.6, 39.8], [-4.2, 40.6], [-8, 37.2], [-13, 32.8], [-15.4, 27.4], [-15.4, 24]], 31.9, 50, 50))], wide: 4 },
  page: { body: ['M64 7H24C17.4 7 12 12.4 12 19V81C12 87.6 17.4 93 24 93H76C82.6 93 88 87.6 88 81V35.5Z', 'M64 7V23.5C64 30.1 69.4 35.5 76 35.5H88Z'], wide: 4 },
  copy: { body: ['M69.4 29C75.4 28 78 34.6 78 42.6V70C78 81 70.4 88 60 88H42C33.6 88 27.6 83.6 30.6 79', place(box(53, 63, 17), 0, 42.4, 47.4)], wide: 4 },
  shovel: { body: ['M32 42H68C71.3 42 73 43.7 73 47V65C73 77.7 62.7 88 50 88C37.3 88 27 77.7 27 65V47C27 43.7 28.7 42 32 42Z'], line: ['M50 42V13', 'M38.4 13H61.6'], wide: 4 },
  pin: { body: ['M30.4 51V30C30.4 24.6 34 21.6 39 21.6H64.4C69.4 21.6 73 24.6 73 30V51C77.8 51 80 54 80 58.4V63.4C80 67.8 77.8 70 73.4 70H30C25.6 70 23 67.8 23 63.4V58.4C23 54 25.6 51 30.4 51Z'], line: ['M51.4 70V86.4'], wide: 4 },
  take: { body: [place(box(39.4, 39.4, 12), 0, 26.7, 26.7), place(box(39.4, 39.4, 12), 0, 73.3, 26.7), place(box(39.4, 39.4, 12), 0, 26.7, 73.3), ...[[62.4, 62.4], [84.2, 62.4], [62.4, 84.2], [84.2, 84.2]].map(([x, y]) => place(box(17.6, 17.6, 5.4), 0, x, y))], wide: 4 },
  clock: { body: [place(box(76, 76, 23))], line: ['M49.6 29V59L63.4 46.4'], wide: 4 },
  /* The triangle above each of his columns. */
  fold: { body: [way([[50, 17], [97, 72], [3, 72]], 8)], wide: 4 },
  /* The ribbon in a book: something new was said. */
  ribbon: { full: 'M0 0H16V34L8 26.6L0 34Z' },
} satisfies Record<string, Sign>;
export type SignName = keyof typeof MADE;

export const SIGNS: Record<SignName, Sign> = MADE;
export const SPARK_PATH = SPARK;
export { sparkle as sparklePath, box as boxPoints, place as placed };
