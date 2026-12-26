/** The small white flowers on the land of the first page open when somebody comes, one here and one there. */
import { useEffect, useRef } from 'react';
import { MOST, paintSmall, picture } from '../own/land';
import { calm, fit, seconds } from '../own/paint';

/** How long the first waits, how long until the next, and how long each needs. */
const FIRST = 0.4; const NEXT = 0.19; const OPENS = 0.4;
export function Buds() {
  const place = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = place.current; if (!canvas) return; let frame = 0; let gone = false; let began = 0; let over = false; const quiet = calm(); let layers: [HTMLImageElement, HTMLImageElement] | null = null;
    const paint = () => { frame = 0; if (!layers || gone) return; const { width, height } = canvas.getBoundingClientRect(); const brush = width ? fit(canvas, width, height) : null; if (!brush) return; const t = quiet ? 99 : seconds() - began; brush.clearRect(0, 0, width, height); paintSmall(brush, layers[0], layers[1], width, Array.from({ length: MOST }, (_, i) => t - FIRST - i * NEXT), OPENS); canvas.classList.add('is-there'); over = t > FIRST + MOST * NEXT + OPENS; if (!over) frame = requestAnimationFrame(paint); };
    void Promise.all([picture('grass'), picture('small')]).then((all) => { layers = all as [HTMLImageElement, HTMLImageElement]; began = seconds(); paint(); }).catch(() => undefined);
    const sized = new ResizeObserver(() => { if (over) paint(); }); sized.observe(canvas); return () => { gone = true; cancelAnimationFrame(frame); sized.disconnect(); };
  }, []);
  return <canvas ref={place} className="hero-buds" />;
}
