/** The page's own pointer, for a page of React: what it does stands in pointing.ts. */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { dropCursors, point, POINTER, wearCursors } from './pointing.ts';

/** The system's pointer waits until the ring rests, in milliseconds: nobody sees it before that, and the whole page is reckoned anew for it. */
const RESTS = 160;
export function Pointers() {
  const { ground, ink, hue } = useLook(); const place = useRef<HTMLDivElement>(null); const worn = useRef(false);
  useEffect(() => { if (!window.matchMedia('(any-pointer: fine)').matches) return; if (!worn.current) { worn.current = true; wearCursors(); return; } const wait = window.setTimeout(wearCursors, RESTS); return () => window.clearTimeout(wait); }, [ground, ink, hue]);
  useEffect(() => () => { worn.current = false; dropCursors(); }, []);
  useEffect(() => (place.current ? point(place.current) : undefined), []);
  return <div ref={place} className="pointer" popover="manual" hidden aria-hidden="true" data-kind="point" dangerouslySetInnerHTML={{ __html: POINTER }} />;
}
