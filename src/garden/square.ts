/** The square one lays over a picture of oneself: where it may be, and how it is drawn at its corners. */
/** The square, in parts of the picture's shorter side: where its middle is, and how wide it is. */
export type Square = { x: number; y: number; side: number };
/** The least it can be. */
export const LEAST = 0.12;
export const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
/** Never larger than the picture, and never outside of it. `w` and `h` are the picture's sides, the shorter one is one. */
export function held({ x, y, side }: Square, w: number, h: number): Square { const s = clamp(side, LEAST, 1); return { side: s, x: clamp(x, s / 2, w - s / 2), y: clamp(y, s / 2, h - s / 2) }; }
/** A corner goes to a place, and the one across from it stays. */
export function cornered(now: Square, [cx, cy]: readonly [number, number], x: number, y: number, w: number, h: number): Square { const [ax, ay] = [now.x - (cx * now.side) / 2, now.y - (cy * now.side) / 2]; const side = clamp(Math.max((x - ax) * cx, (y - ay) * cy), LEAST, Math.min(cx > 0 ? w - ax : ax, cy > 0 ? h - ay : ay, 1)); return { side, x: ax + (cx * side) / 2, y: ay + (cy * side) / 2 }; }
