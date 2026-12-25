/**
 * What is shared in a garden travels as a video of QR symbols, and here it
 * can be seen as one: nine symbols at a time, each in a colour of its own.
 * They are those the phone sealed and sent, read from the app a little ahead,
 * and nothing of them is kept.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { film, type Symbol } from './local';
import { merge, ninefold, show, TOGETHER } from './scene';
import { useWords } from './words';

/** How long one picture of nine stands. */
const FRAME_MS = 180;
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
    const step = () => {
      if (over) return;
      const some: Symbol[] = []; for (let i = next; i < Math.min(total, next + TOGETHER); i++) { const symbol = ahead.get(i); if (!symbol) break; some.push(symbol); }
      if (some.length && canvas.current && (some.length === TOGETHER || next + some.length >= total)) {
        const scene = merge(some); if (scene) show(canvas.current, scene); setAt([next + some.length, total]);
        // A short one is kept while it turns; of a long one only what is ahead.
        if (total > 96) for (let i = next; i < next + some.length; i++) ahead.delete(i);
        next += some.length;
        if (next >= total) { next = 0; if (total > 96) fetched = 0; }
      }
      if (ahead.size < 48 && fetched < total) void more();
    };
    void more().then(step); const timer = window.setInterval(step, FRAME_MS);
    return () => { over = true; window.clearInterval(timer); };
  }, [key]);
  return <figure className="film"><canvas ref={canvas} className="scene" role="img" aria-label={t('film.label')} />{(away || at) && <figcaption>{away ? t('media.away') : `${at?.[0]} / ${at?.[1]}`}</figcaption>}</figure>;
}

/**
 * A message on its way: nine symbols in one picture, before it can be read.
 * What is long travels as nine and more, and those are shown as soon as they
 * are here. A few words are one symbol; they are shown as nine of their own.
 */
export const Passing = memo(function Passing({ text, of }: { text: string; of: FilmOf | null }) {
  const canvas = useRef<HTMLCanvasElement>(null); const key = of ? JSON.stringify(of) : null;
  useEffect(() => {
    let over = false; if (canvas.current) show(canvas.current, ninefold(new TextEncoder().encode(text).subarray(0, 900)), 2);
    if (key) void film(JSON.parse(key) as FilmOf, 0).then(({ symbols }) => { const scene = symbols.length < TOGETHER ? null : merge(symbols); if (!over && canvas.current && scene) show(canvas.current, scene, 2); }, () => undefined);
    return () => { over = true; };
  }, [text, key]);
  return <canvas ref={canvas} className="scene is-passing" aria-hidden="true" />;
});
