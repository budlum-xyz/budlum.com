/** The page's own pointer, for a page of React: what it does stands in pointing.ts. */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { point } from './pointing.ts';

export function Pointers() {
  const { ground, ink, hue } = useLook(); const place = useRef<HTMLDivElement>(null); const own = useRef<ReturnType<typeof point> | null>(null);
  useEffect(() => { const made = place.current ? point(place.current) : null; own.current = made; return () => { made?.end(); own.current = null; }; }, []);
  useEffect(() => { own.current?.wear(); }, [ground, ink, hue]);
  return <div ref={place} className="pointer" aria-hidden="true" data-kind="point" />;
}
