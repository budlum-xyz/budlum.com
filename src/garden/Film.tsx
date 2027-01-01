/**
 * The film of the app, at the end of the page before a garden: in the language
 * the page is read in. It has no sound. Nothing of it is fetched before
 * somebody comes near, it plays while it is seen, and whoever stops it has
 * stopped it. Where nothing may move by itself it waits to be started.
 */
import { useEffect, useRef, useState } from 'react';
import { calm } from '../own/paint';
import filmEn from './film/garden-en.mp4';
import filmTr from './film/garden-tr.mp4';
import firstEn from './film/garden-en.webp';
import firstTr from './film/garden-tr.webp';
import type { Language } from './l10n';
import { useWords } from './words';

const FILMS: Record<Language, { film: string; first: string }> = { en: { film: filmEn, first: firstEn }, 'tr-TR': { film: filmTr, first: firstTr } };

export function Film() {
  const { t, language } = useWords(); const place = useRef<HTMLDivElement>(null); const [near, setNear] = useState(false);
  useEffect(() => {
    const box = place.current; if (!box || near) return; const watched = new IntersectionObserver((looks) => { if (looks.some((one) => one.isIntersecting)) setNear(true); }, { rootMargin: '200px 0px' }); watched.observe(box); return () => watched.disconnect();
  }, [near]);
  useEffect(() => {
    const film = place.current?.querySelector('video'); if (!film || !near || calm()) return; let seen = false; let stopped = false;
    // A pause while it is seen is somebody's own; the one that comes when it is left is not.
    const paused = () => { if (seen && !film.ended && document.visibilityState === 'visible') stopped = true; }; const played = () => { stopped = false; };
    const watched = new IntersectionObserver((looks) => { const now = looks[looks.length - 1].isIntersecting; if (now === seen) return; seen = now; if (!now) film.pause(); else if (!stopped) film.play().catch(() => undefined); }, { threshold: 0.35 });
    film.addEventListener('pause', paused); film.addEventListener('play', played); watched.observe(film);
    return () => { watched.disconnect(); film.removeEventListener('pause', paused); film.removeEventListener('play', played); };
  }, [near, language]);
  const { film, first } = FILMS[language];
  return <div ref={place} className="film" data-hole="">{near && <video key={language} src={film} poster={first} aria-label={t('entry.film')} controls muted loop playsInline preload="metadata" />}</div>;
}
