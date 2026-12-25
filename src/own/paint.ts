/** Shapes on a canvas. */
import type { Paint, Shape } from './shapes.ts';

const known = new Map<string, Path2D>();
/** What stays the same is read once; what moves is new in every picture and not kept. */
const outline = (one: Shape, keep: boolean) => { if (!keep) return new Path2D(one.d); let path = known.get(one.d); if (!path) { path = new Path2D(one.d); known.set(one.d, path); } return path; };

export function paint(brush: CanvasRenderingContext2D, shapes: readonly Shape[], colours: Record<Paint, string>, keep = false) {
  brush.lineCap = 'round'; brush.lineJoin = 'round';
  for (const one of shapes) {
    const path = outline(one, keep); brush.globalAlpha = one.alpha ?? 1;
    if (one.line) { brush.strokeStyle = colours[one.line]; brush.lineWidth = one.wide ?? 1; brush.stroke(path); }
    if (!one.fill) continue;
    if (typeof one.fill === 'string') brush.fillStyle = colours[one.fill];
    else { const { from, to, stops } = one.fill; const wash = brush.createLinearGradient(from[0], from[1], to[0], to[1]); for (const [at, name] of stops) wash.addColorStop(at, colours[name]); brush.fillStyle = wash; }
    brush.fill(path, one.holes ? 'evenodd' : 'nonzero');
  }
  brush.globalAlpha = 1;
}
/** A canvas as large as its place, in the pixels of the screen, and its brush in the measure of the page. */
export function fit(canvas: HTMLCanvasElement, width: number, height: number, most = 2): CanvasRenderingContext2D | null {
  const ratio = Math.min(most, window.devicePixelRatio || 1); const [w, h] = [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const brush = canvas.getContext('2d'); brush?.setTransform(ratio, 0, 0, ratio, 0, 0); return brush;
}
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
