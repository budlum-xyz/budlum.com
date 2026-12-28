/** The page's own pointer, for a page of React: what it does stands in pointing.ts. */
import { useEffect, useRef } from 'react';
import { useLook } from '../look/look.ts';
import { point, POINTER, wearCursors } from './pointing.ts';

export function Pointers() {
  const { ground, ink, hue } = useLook(); const place = useRef<HTMLDivElement>(null);
  useEffect(() => (window.matchMedia('(any-pointer: fine)').matches ? wearCursors() : undefined), [ground, ink, hue]);
  useEffect(() => (place.current ? point(place.current) : undefined), []);
  return <div ref={place} className="pointer" popover="manual" hidden aria-hidden="true" data-kind="point" dangerouslySetInnerHTML={{ __html: POINTER }} />;
}
