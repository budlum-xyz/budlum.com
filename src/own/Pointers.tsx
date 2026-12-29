/** The page's own pointer, for a page of React: what it does stands in pointing.ts. */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { point } from './pointing.ts';

/** The system's pointer waits until the ring rests, in milliseconds: nobody sees it before that, and the whole page is reckoned anew for it. */
const RESTS = 160;
export function Pointers() {
  const { ground, ink, hue } = useLook(); const place = useRef<HTMLDivElement>(null); const own = useRef<ReturnType<typeof point> | null>(null); const worn = useRef(false);
  useEffect(() => { const made = place.current ? point(place.current) : null; own.current = made; return () => { made?.end(); own.current = null; }; }, []);
  useEffect(() => { if (!worn.current) { worn.current = true; return; } const wait = window.setTimeout(() => own.current?.wear(), RESTS); return () => window.clearTimeout(wait); }, [ground, ink, hue]);
  return <div ref={place} className="pointer" aria-hidden="true" data-kind="point" />;
}
