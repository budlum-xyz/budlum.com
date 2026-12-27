/** A canvas as large as its place, in the pixels of the screen, and its brush in the measure of the page. */
export function fit(canvas: HTMLCanvasElement, width: number, height: number, most = 2): CanvasRenderingContext2D | null {
  const ratio = Math.min(most, window.devicePixelRatio || 1); const [w, h] = [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const brush = canvas.getContext('2d'); brush?.setTransform(ratio, 0, 0, ratio, 0, 0); return brush;
}
export const calm = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The time everything here is counted in: seconds. */
export const seconds = () => performance.now() / 1000;
