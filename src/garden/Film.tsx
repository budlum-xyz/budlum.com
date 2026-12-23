/**
 * What is shared in a garden travels as a video of QR symbols, and here it
 * can be seen as one. The symbols are those the phone sealed and sent, read
 * from the app a few seconds ahead, and nothing of them is kept.
 */
import { useEffect, useRef, useState } from 'react';
import { film, type Symbol } from './local';
import { useWords } from './words';

/** The white a symbol needs around itself to be read, in modules. */
const QUIET = 4;
/** How long one symbol stands. */
const FRAME_MS = 125;

/** Draw one symbol, a module to a pixel: the page makes it larger. */
export function paint(canvas: HTMLCanvasElement, symbol: Symbol) {
  const side = symbol.side + QUIET * 2; const brush = canvas.getContext('2d');
  if (!brush) return;
  if (canvas.width !== side) { canvas.width = side; canvas.height = side; }
  const picture = brush.createImageData(side, side); const dots = new Uint32Array(picture.data.buffer);
  // Budlum's own black and white, as bytes in memory: alpha, blue, green, red.
  dots.fill(0xfffafcfb);
  for (let i = 0; i < symbol.side * symbol.side; i++) {
    if (symbol.bits[i >> 3] & (128 >> (i & 7))) dots[(Math.floor(i / symbol.side) + QUIET) * side + (i % symbol.side) + QUIET] = 0xff050706;
  }
  brush.putImageData(picture, 0, 0);
}

export type FilmOf = { object: string } | { session: string; message: string };

export function Film({ of }: { of: FilmOf }) {
  const { t } = useWords(); const canvas = useRef<HTMLCanvasElement>(null); const [at, setAt] = useState<[number, number] | null>(null); const [away, setAway] = useState(false);
  const key = JSON.stringify(of);
  useEffect(() => {
    let over = false; let next = 0; let total = 0; let fetched = 0; let busy = false; const ahead = new Map<number, Symbol>();
    setAt(null); setAway(false);
    const more = async () => {
      if (busy) return;
      busy = true;
      try {
        const answer = await film(JSON.parse(key) as FilmOf, fetched);
        total = answer.total; answer.symbols.forEach((symbol, i) => ahead.set(fetched + i, symbol)); fetched += answer.symbols.length;
        if (!answer.symbols.length) fetched = total;
      } catch { if (!over) setAway(true); over = true; } finally { busy = false; }
    };
    const show = () => {
      if (over) return;
      const symbol = ahead.get(next);
      if (symbol && canvas.current) {
        paint(canvas.current, symbol); setAt([next + 1, total]);
        // A short one is kept while it turns; of a long one only what is ahead.
        if (total > 96) ahead.delete(next);
        next += 1;
        if (next >= total) { next = 0; if (total > 96) fetched = 0; }
      }
      if (ahead.size < 24 && fetched < total) void more();
    };
    void more().then(show); const timer = window.setInterval(show, FRAME_MS);
    return () => { over = true; window.clearInterval(timer); };
  }, [key]);
  return <figure className="film">
    <canvas ref={canvas} role="img" aria-label={t('film.label')} />
    <figcaption>{away ? t('media.away') : <><span>{t('film.text')}</span>{at && <span className="film-count">{at[0]} / {at[1]}</span>}</>}</figcaption>
  </figure>;
}
