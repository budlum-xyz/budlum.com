/**
 * The story comes a moment after the page. Whoever has gone down by then, or
 * comes back to where they were, is at the same place of it: nothing that was
 * read jumps away.
 */
import { clamp } from '../soon/math.ts';
import { LONG, TIMES } from './times.ts';

/** So long the page has to rest until its place is noted, in milliseconds: a browser hears that only so often. */ const RESTS = 240; const moment = ([from, to]: readonly [number, number], u = 0.5) => from + (to - from) * u;
/** What is told of each part of the page that is only read. */
const SAME = { 'is-hands': (u: number) => moment(TIMES.hands, 0.1 + 0.85 * u), 'is-land': (u: number) => moment(TIMES.land, u < 0.5 ? 0.04 : 0.96), 'is-world': () => moment(TIMES.world), 'is-heart': () => LONG } as const;
/** Notes how far one is, as `where` says it, wherever one rests: in this entry of the history and nowhere else, so that the page goes on from there when it is loaded again or one comes back to it. */
export function notes(where: () => number | null): () => void {
  let rests = 0; const note = () => { const s = where(); if (s === null) return; try { window.history.replaceState({ ...(window.history.state as object | null), story: Number(s.toFixed(3)) }, ''); } catch { /* Then it begins at its beginning. */ } };
  const scrolls = () => { window.clearTimeout(rests); rests = window.setTimeout(note, RESTS); }; window.addEventListener('scroll', scrolls, { passive: true }); window.addEventListener('pagehide', note); return () => { window.clearTimeout(rests); window.removeEventListener('scroll', scrolls); window.removeEventListener('pagehide', note); };
}
const noted = () => { const s = Number((window.history.state as { story?: number } | null)?.story); return Number.isFinite(s) ? clamp(s, 0, LONG) : 0; };
/** How far one is in the story, in screens, with the page as it is now. */
export function found(stage: HTMLElement): number {
  const [came] = performance.getEntriesByType('navigation'); if (came instanceof PerformanceNavigationTiming && (came.type === 'reload' || came.type === 'back_forward') && window.scrollY > 0) return noted();
  const middle = window.innerHeight / 2; if (window.scrollY < 2) return 0;
  for (const [name, told] of Object.entries(SAME)) { const box = stage.querySelector(`.${name}`)?.getBoundingClientRect(); if (box && box.top <= middle && box.bottom > middle) return told(clamp((middle - box.top) / box.height)); }
  return Math.min(TIMES.slides[1], window.scrollY / window.innerHeight);
}
