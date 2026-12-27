/** A canvas as large as its place, in the pixels of the screen, and its brush in the measure of the page. */
export function fit(canvas: HTMLCanvasElement, width: number, height: number, most = 2): CanvasRenderingContext2D | null {
  const ratio = Math.min(most, window.devicePixelRatio || 1); const [w, h] = [Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio))];
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const brush = canvas.getContext('2d'); brush?.setTransform(ratio, 0, 0, ratio, 0, 0); return brush;
}
export const calm = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The time everything here is counted in: seconds. */
export const seconds = () => performance.now() / 1000;
/**
 * Where somebody points at the page, told as it happens: the mouse, and a
 * finger as well, from its touch until it is lifted. A finger that moves the
 * page is followed too, which the pointer events alone do not tell.
 */
export function follow(tell: (at: { clientX: number; clientY: number }) => void): () => void {
  const move = (event: PointerEvent) => { if (event.pointerType !== 'touch') tell(event); }; const touch = (event: TouchEvent) => { const one = event.touches[0]; if (one) tell(one); }; const ways = { passive: true, capture: true };
  window.addEventListener('pointermove', move, ways); window.addEventListener('touchstart', touch, ways); window.addEventListener('touchmove', touch, ways);
  return () => { window.removeEventListener('pointermove', move, ways); window.removeEventListener('touchstart', touch, ways); window.removeEventListener('touchmove', touch, ways); };
}
