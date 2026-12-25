/** Faces on a canvas, for what is large or moves. */
import type { Face } from './solid.ts';
import type { Tone } from './tones.ts';

export type Colours = Record<Tone, string>;
/** The outlines of a face that stays the same are read once. */
const outlines = new WeakMap<Face, Path2D>();
const outline = (face: Face) => { let known = outlines.get(face); if (!known) { known = new Path2D(face.d); outlines.set(face, known); } return known; };

export function paint(brush: CanvasRenderingContext2D, faces: readonly Face[], colours: Colours, alpha = 1) {
  brush.lineCap = 'round'; brush.lineJoin = 'round';
  for (const face of faces) {
    const shape = outline(face); brush.globalAlpha = alpha * (face.glow ?? 1);
    if (face.fill) {
      if ('tone' in face.fill) brush.fillStyle = colours[face.fill.tone];
      else { const { from, to, stops } = face.fill; const wash = brush.createLinearGradient(from[0], from[1], to[0], to[1]); for (const stop of stops) wash.addColorStop(Math.min(1, Math.max(0, stop.at)), colours[stop.tone]); brush.fillStyle = wash; }
      brush.fill(shape);
    }
    if (face.line) { brush.strokeStyle = colours[face.line.tone]; brush.lineWidth = face.line.width; brush.stroke(shape); }
  }
  brush.globalAlpha = 1;
}
/** A canvas as large as its place, in the pixels of the screen, and its brush in the measure of the page. */
export function fit(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
  const ratio = Math.min(2, window.devicePixelRatio || 1); const [w, h] = [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const brush = canvas.getContext('2d'); brush?.setTransform(ratio, 0, 0, ratio, 0, 0); return brush;
}
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
